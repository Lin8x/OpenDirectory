//! OpenDirectory Management Server.
//!
//! Holds the directory (users, security groups, OUs), endpoints, Group
//! Policy and remote scripts, and serves the management API used by the
//! Admin Center, the `od` CLI and Endpoint Agents. It runs standalone
//! (`opendirectory-server`) or embedded inside the Admin Center app.

pub mod access;
pub mod api;
pub mod auth;
pub mod backup;
pub mod cloudflare;
pub mod crypto;
pub mod db;
pub mod demo;
pub mod destinations;
pub mod device_backups;
pub mod docker;
pub mod drives;
pub mod error;
pub mod gateway;
pub mod iam;
pub mod netsvc;
pub mod ops;
pub mod pbs;
pub mod rbac;
pub mod reachability;
pub mod recovery;
pub mod relay;
pub mod security;
pub mod service;
pub mod tls;
pub mod vuln;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use anyhow::{Context, Result};
use axum::Router;
use tokio::net::TcpListener;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
/// How often agents check in, in seconds.
pub const CHECKIN_INTERVAL_SECS: u64 = 15;

#[derive(Clone)]
pub struct AppState {
    pub db: db::Db,
    pub sealer: crypto::Sealer,
    pub info: Arc<ServerInfo>,
    /// Failed Admin Center sign-ins per username, for lockout.
    pub login_failures: Arc<std::sync::Mutex<std::collections::HashMap<String, (u32, std::time::Instant)>>>,
    /// Remote shell sessions and agent wake-ups.
    pub hub: Arc<api::shell::Hub>,
    /// DNS and other hosted network services.
    pub services: Arc<netsvc::Services>,
    pub replication: Arc<api::replication::Runtime>,
    /// The Internet Gateway listener for agents outside the LAN.
    pub gateway: Arc<gateway::Runtime>,
    /// Vulnerability data and the scanner.
    pub vuln: Arc<vuln::Runtime>,
    /// Which device backup repositories are in use right now.
    pub backups: Arc<device_backups::Runtime>,
    /// Conditional Access: which machines have proved who they are.
    pub access: Arc<access::Runtime>,
}

/// Facts about this server shown in the Admin Center and enrollment commands.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ServerInfo {
    pub version: &'static str,
    /// URL Endpoint Agents and remote admins use to reach this server.
    pub endpoint_url: String,
    /// SHA-256 fingerprint of the TLS certificate, for pinning.
    pub tls_fingerprint: Option<String>,
    pub data_dir: String,
    /// Hosted inside the desktop Admin Center (it updates with the app).
    pub embedded: bool,
}

#[derive(Clone)]
pub struct ServerConfig {
    pub data_dir: PathBuf,
    /// Address for Endpoint Agents and remote admins (TLS when enabled).
    pub listen: SocketAddr,
    pub tls: bool,
    /// Extra plain-HTTP listener bound to loopback, used by an embedding
    /// Admin Center on the same machine. `None` disables it.
    pub local_listen: Option<SocketAddr>,
    /// Hostname or IP put in enrollment commands. Detected when empty.
    pub public_host: Option<String>,
    /// Folder with the built Admin Center web UI. When set, the server also
    /// serves the Admin Center to browsers (web mode).
    pub web_ui: Option<PathBuf>,
    /// Use this certificate and key (PEM) instead of the self-signed one.
    pub tls_cert: Option<(PathBuf, PathBuf)>,
    /// The web Admin Center from memory instead of a folder: the desktop
    /// Admin Center passes its own embedded UI, so a directory hosted in the
    /// app is also reachable from a browser on another computer.
    pub web_assets: Option<AssetFn>,
}

/// Looks up a web UI file by path (e.g. `assets/index.js`): bytes and MIME type.
pub type AssetFn = Arc<dyn Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync>;

impl Default for ServerConfig {
    fn default() -> Self {
        ServerConfig {
            data_dir: PathBuf::from("data"),
            listen: "0.0.0.0:8443".parse().unwrap(),
            tls: true,
            local_listen: None,
            public_host: None,
            web_ui: None,
            tls_cert: None,
            web_assets: None,
        }
    }
}

pub struct RunningServer {
    pub info: Arc<ServerInfo>,
    /// Address of the loopback listener, if one was requested.
    pub local_addr: Option<SocketAddr>,
    pub listen_addr: SocketAddr,
    tasks: Vec<tokio::task::JoinHandle<()>>,
    /// The server's own runtime when started with [`start_isolated`]. Every
    /// background task (housekeeping, alerts, sync, LDAP/DNS/DHCP/RADIUS)
    /// runs on it, so stopping it closes the database and releases the ports.
    runtime: Option<tokio::runtime::Runtime>,
}

impl RunningServer {
    /// Wait until the server stops (normally never).
    pub async fn wait(self) {
        for t in self.tasks {
            let _ = t.await;
        }
    }
    /// Stop all listeners and release their ports. With [`start_isolated`],
    /// also every background task, in the background.
    pub fn shutdown(self) {
        let _ = self.stop();
    }
    /// Like [`shutdown`](Self::shutdown); the returned thread finishes once
    /// the server's tasks are gone and its files (the database) are closed.
    /// Windows can't delete open files, so wait for it before erasing the
    /// data directory.
    pub fn stop(self) -> std::thread::JoinHandle<()> {
        for t in self.tasks {
            t.abort();
        }
        let rt = self.runtime;
        std::thread::spawn(move || {
            if let Some(rt) = rt {
                rt.shutdown_timeout(std::time::Duration::from_secs(10));
            }
        })
    }
    pub fn local_url(&self) -> Option<String> {
        self.local_addr.map(|a| format!("http://{a}"))
    }
}

pub fn build_state(data_dir: &std::path::Path, info: ServerInfo) -> Result<AppState> {
    std::fs::create_dir_all(data_dir).with_context(|| format!("create data dir {}", data_dir.display()))?;
    if let Some(kept) = backup::apply_pending(data_dir)? {
        tracing::info!("Restored from backup; the previous data is in {}", kept.display());
    }
    let db = db::open_with_rollback(data_dir, VERSION)?;
    recovery::record_factory_reset(&db, data_dir);
    let sealer = crypto::Sealer::load_or_create(&data_dir.join("master.key"))?;
    Ok(AppState {
        db,
        sealer,
        info: Arc::new(info),
        login_failures: Default::default(),
        hub: Default::default(),
        services: Default::default(),
        replication: Arc::new(api::replication::Runtime::load(data_dir)),
        gateway: Default::default(),
        vuln: Arc::new(vuln::Runtime::load(data_dir)),
        backups: Default::default(),
        access: Default::default(),
    })
}

/// Background work: scheduled backups (checked every minute) and the daily
/// audit log retention chosen at onboarding.
fn spawn_housekeeping(state: AppState) {
    security::spawn_upkeep(state.clone());
    let s3 = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(access::RECHECK).await;
            access::recheck(&s3);
        }
    });
    let s2 = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            // Scheduled backups run on the primary only.
            if !s2.replication.is_replica() {
                api::agent_updates::tick(&s2);
                access::expire_unconfirmed(&s2);
                api::backups::run_due(&s2).await;
                // The demo's endpoints and repositories aren't real.
                if !demo::is_demo(&s2) {
                    device_backups::maintain(&s2).await;
                }
            }
        }
    });
    tokio::spawn(async move {
        loop {
            if let Ok(Some(d)) = state.db.meta_get("audit_retention_days") {
                if let Ok(days) = d.parse::<u32>() {
                    match state.db.prune_audit(days.max(1)) {
                        Ok(n) if n > 0 => tracing::info!("audit retention: removed {n} entries older than {days} days"),
                        Err(e) => tracing::warn!("audit retention: {e:#}"),
                        _ => {}
                    }
                }
            }
            match api::recycle::expire(&state) {
                Ok(n) if n > 0 => tracing::info!("recycle bin: purged {n} expired object(s)"),
                Err(e) => tracing::warn!("recycle bin: {e:#}"),
                _ => {}
            }
            tokio::time::sleep(std::time::Duration::from_secs(24 * 60 * 60)).await;
        }
    });
}

pub fn router(state: AppState) -> Router {
    api::router(state)
}

/// Serve the built Admin Center for browsers, with strict security headers.
/// Unknown paths fall back to index.html (the UI routes on the URL hash).
pub fn with_web_ui(app: Router, dir: &std::path::Path) -> Router {
    use tower_http::services::{ServeDir, ServeFile};
    app.merge(secure_headers(Router::new().fallback_service(ServeDir::new(dir).fallback(ServeFile::new(dir.join("index.html"))))))
}

/// Serve the web Admin Center from an in-memory asset lookup.
pub fn with_web_assets(app: Router, assets: AssetFn) -> Router {
    use axum::http::{header, StatusCode};
    use axum::response::IntoResponse;
    let ui = Router::new().fallback(move |uri: axum::http::Uri| {
        let assets = assets.clone();
        async move {
            let path = uri.path().trim_start_matches('/');
            let path = if path.is_empty() { "index.html" } else { path };
            if path.starts_with("api/") {
                return StatusCode::NOT_FOUND.into_response();
            }
            match assets(path).or_else(|| assets("index.html")) {
                Some((bytes, mime)) => ([(header::CONTENT_TYPE, mime)], bytes).into_response(),
                None => StatusCode::NOT_FOUND.into_response(),
            }
        }
    });
    app.merge(secure_headers(ui))
}

fn secure_headers(ui: Router) -> Router {
    use axum::http::{header, HeaderValue};
    use tower_http::set_header::SetResponseHeaderLayer;
    ui.layer(SetResponseHeaderLayer::overriding(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static("default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"),
        ))
        .layer(SetResponseHeaderLayer::overriding(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY")))
        .layer(SetResponseHeaderLayer::overriding(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")))
        .layer(SetResponseHeaderLayer::overriding(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer")))
}

fn detect_host() -> String {
    // Find the primary outbound interface address without sending anything.
    std::net::UdpSocket::bind("0.0.0.0:0")
        .and_then(|s| {
            s.connect("192.0.2.1:9")?;
            s.local_addr()
        })
        .map(|a| a.ip().to_string())
        .unwrap_or_else(|_| "localhost".into())
}

/// Start the Management Server on a runtime of its own, for hosting it
/// inside another app (the Admin Center). [`RunningServer::shutdown`] then
/// stops everything it started, not just the listeners.
pub async fn start_isolated(config: ServerConfig) -> Result<RunningServer> {
    let rt = tokio::runtime::Builder::new_multi_thread().enable_all().thread_name("od-server").build()?;
    let mut server = match rt.spawn(start(config)).await {
        Ok(r) => r,
        Err(e) => Err(anyhow::anyhow!("server start panicked: {e}")),
    };
    match &mut server {
        Ok(s) => s.runtime = Some(rt),
        Err(_) => {
            std::thread::spawn(move || rt.shutdown_timeout(std::time::Duration::from_secs(5)));
        }
    }
    server
}

/// Where the Management Server keeps its data unless told otherwise.
pub fn default_data_dir() -> &'static str {
    if cfg!(target_os = "windows") {
        "C:\\ProgramData\\OpenDirectory\\server"
    } else if cfg!(target_os = "macos") {
        "/Library/Application Support/OpenDirectory/server"
    } else {
        "/var/lib/opendirectory"
    }
}

/// Keep other local users out of the data folder, which holds the directory
/// database and its keys. A failure is logged and doesn't stop the server.
fn secure_data_dir(dir: &std::path::Path) {
    let default = std::path::Path::new(default_data_dir());
    match od_core::private_fs::lock_dir(dir, default, &["directory.db", "master.key"], 0o700) {
        Ok(true) => {}
        Ok(false) => tracing::warn!("{} holds other files too, so its permissions were left as they are", dir.display()),
        Err(e) => tracing::warn!("couldn't restrict access to {}: {e}", dir.display()),
    }
}

/// Start the Management Server and return once it is listening.
pub async fn start(config: ServerConfig) -> Result<RunningServer> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    // The Admin Center hosts its directory in the user's own profile.
    if config.local_listen.is_none() {
        secure_data_dir(&config.data_dir);
    }
    std::fs::create_dir_all(&config.data_dir)?;
    let host = config.public_host.clone().unwrap_or_else(detect_host);

    let listener = std::net::TcpListener::bind(config.listen).with_context(|| format!("bind {}", config.listen))?;
    listener.set_nonblocking(true)?;
    let listen_addr = listener.local_addr()?;

    let mut tls_pem = None;
    let (scheme, tls_cfg, fingerprint) = if config.tls {
        let (cfg, fp) = match &config.tls_cert {
            Some((cert, key)) => tls::load_provided(cert, key).await?,
            None => tls::load_or_create(&config.data_dir, &host).await?,
        };
        let (cert, key) = match &config.tls_cert {
            Some((c, k)) => (c.clone(), k.clone()),
            None => (config.data_dir.join("tls-cert.pem"), config.data_dir.join("tls-key.pem")),
        };
        tls_pem = Some((std::fs::read_to_string(cert)?, std::fs::read_to_string(key)?));
        ("https", Some(cfg), Some(fp))
    } else {
        ("http", None, None)
    };

    let info = ServerInfo {
        version: VERSION,
        endpoint_url: format!("{scheme}://{host}:{}", listen_addr.port()),
        tls_fingerprint: fingerprint,
        data_dir: config.data_dir.display().to_string(),
        embedded: config.local_listen.is_some(),
    };
    let state = build_state(&config.data_dir, info)?;
    let info = state.info.clone();
    *state.gateway.tls.lock().unwrap_or_else(|e| e.into_inner()) = tls_pem;
    gateway::apply(&state).await;
    ops::mark_started();
    spawn_housekeeping(state.clone());
    if demo::is_demo(&state) {
        demo::spawn_simulator(state.clone());
    }
    api::integrations::spawn_dispatcher(state.clone());
    api::protection::spawn_monitor(state.clone());
    api::server_updates::spawn_checker(state.clone());
    vuln::spawn(state.clone());
    api::ad_sync::spawn_scheduler(state.clone());
    api::replication::init(&state);
    netsvc::start_all(&state);
    reachability::spawn(state.clone());
    api::replication::spawn_sync(state.clone());
    api::samba::spawn_sync(state.clone());
    let mut app = router(state);
    if let Some(dir) = config.web_ui.as_ref().filter(|d| d.join("index.html").exists()) {
        tracing::info!("Serving the Admin Center web UI from {}", dir.display());
        app = with_web_ui(app, dir);
    } else if let Some(assets) = config.web_assets.clone() {
        tracing::info!("Serving the built-in web Admin Center");
        app = with_web_assets(app, assets);
    }

    let mut tasks = Vec::new();
    let svc = app.clone().into_make_service_with_connect_info::<SocketAddr>();
    match tls_cfg {
        Some(cfg) => {
            let server = axum_server::from_tcp_rustls(listener, cfg);
            tasks.push(tokio::spawn(async move {
                if let Err(e) = server.serve(svc).await {
                    tracing::error!("server stopped: {e}");
                }
            }));
        }
        None => {
            let l = TcpListener::from_std(listener)?;
            tasks.push(tokio::spawn(async move {
                if let Err(e) = axum::serve(l, svc).await {
                    tracing::error!("server stopped: {e}");
                }
            }));
        }
    }

    let mut local_addr = None;
    if let Some(addr) = config.local_listen {
        let l = TcpListener::bind(addr).await.with_context(|| format!("bind {addr}"))?;
        local_addr = Some(l.local_addr()?);
        // Only the app hosting this server uses this listener.
        let svc = app.layer(axum::Extension(access::LocalConsole)).into_make_service_with_connect_info::<SocketAddr>();
        tasks.push(tokio::spawn(async move {
            if let Err(e) = axum::serve(l, svc).await {
                tracing::error!("local listener stopped: {e}");
            }
        }));
    }

    if cfg!(windows) && !listen_addr.ip().is_loopback() {
        let port = listen_addr.port();
        std::thread::spawn(move || {
            if let Err(e) = service::ensure_firewall_rule(port) {
                tracing::warn!(
                    "couldn't open TCP {port} in Windows Defender Firewall ({e:#}); other computers can't reach this Management Server until you run, as Administrator: New-NetFirewallRule -DisplayName \"OpenDirectory Management Server\" -Direction Inbound -Protocol TCP -LocalPort {port} -Action Allow"
                );
            }
        });
    }
    tracing::info!("Management Server {} listening on {} ({})", VERSION, listen_addr, info.endpoint_url);
    Ok(RunningServer { info, local_addr, listen_addr, tasks, runtime: None })
}
