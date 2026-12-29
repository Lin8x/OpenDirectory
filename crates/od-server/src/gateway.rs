//! Internet Gateway: lets Endpoint Agents reach the Management Server from
//! anywhere, not only the local network.
//!
//! It's a second TLS listener (port 8444 by default) that you forward from
//! your router or firewall. It is locked down three ways:
//!
//! 1. **Agent routes only.** The Admin Center API, sign-in and web UI aren't
//!    served here, so the admin surface never faces the internet.
//! 2. **Mutual TLS.** Every enrolled agent gets a device certificate from a
//!    built-in Device Identity CA. Apart from enrollment itself, requests
//!    without a valid, registered device certificate are refused. The
//!    certificate must also belong to the endpoint named in the request's
//!    credentials, so a stolen endpoint secret is useless without the key
//!    that never leaves the device (and the other way around).
//! 3. **Pinned server certificate.** Agents pin the server's fingerprint, as
//!    on the LAN, so no public CA or DNS name is needed.
//!
//! Failed enrollments are rate limited per IP address. Agents keep the LAN
//! address first and fall back to the gateway when it can't be reached.
//!
//! There are several ways to the gateway, and any number can be on at once:
//! a forwarded port, Cloudflare Tunnel, and another tunnel or reverse proxy
//! (both through [`crate::relay`]). A VPN is the fourth way in; it uses the
//! main port inside the VPN, not the gateway.

use std::collections::HashMap;
use std::future::Future;
use std::net::SocketAddr;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::{AddExtension, Next};
use axum::response::{IntoResponse, Response};
use axum::{Extension, Json, Router};
use axum_server::accept::Accept;
use axum_server::tls_rustls::{RustlsAcceptor, RustlsConfig};
use chrono::Utc;
use rcgen::{
    BasicConstraints, CertificateParams, CertificateSigningRequestParams, DistinguishedName, DnType, ExtendedKeyUsagePurpose, IsCa,
    KeyPair, KeyUsagePurpose, SerialNumber,
};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncRead, AsyncWrite};
use tokio_rustls::server::TlsStream;
use tower::Layer;
use uuid::Uuid;

use crate::crypto::sha256_hex;
use crate::AppState;

pub const DEFAULT_PORT: u16 = 8444;
/// Device certificates are valid this long; agents renew 30 days before.
const CERT_DAYS: i64 = 365;

/// Each server has its own. The primary's is in the database; a replica keeps
/// its own next to its replication settings, because its database is a copy.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct GatewayConfig {
    pub enabled: bool,
    /// Port to listen on (all interfaces).
    #[serde(default)]
    pub port: u16,
    /// How agents reach it from outside, e.g. `https://od.example.com:8444`.
    #[serde(default)]
    pub public_url: String,
    #[serde(default)]
    pub cloudflare: Cloudflare,
    /// Another tunnel or a reverse proxy, e.g. `https://od-agents.example.com`.
    #[serde(default)]
    pub tunnel: Way,
    /// This server's address inside a VPN, e.g. `https://100.64.0.5:8443`.
    #[serde(default)]
    pub vpn: Way,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct Way {
    pub enabled: bool,
    #[serde(default)]
    pub url: String,
}

/// The tunnel made in the admin's Cloudflare account. No secret is kept.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct Cloudflare {
    pub enabled: bool,
    #[serde(default)]
    pub hostname: String,
    #[serde(default)]
    pub tunnel_id: String,
}

/// The ways in, in the order agents try them after the local network.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Port,
    Cloudflare,
    Tunnel,
    Vpn,
}

impl Kind {
    pub const ALL: [Kind; 4] = [Kind::Port, Kind::Cloudflare, Kind::Tunnel, Kind::Vpn];
    pub fn id(self) -> &'static str {
        match self {
            Kind::Port => "port",
            Kind::Cloudflare => "cloudflare",
            Kind::Tunnel => "tunnel",
            Kind::Vpn => "vpn",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Kind::Port => "Port forwarding",
            Kind::Cloudflare => "Cloudflare Tunnel",
            Kind::Tunnel => "Other tunnel or reverse proxy",
            Kind::Vpn => "VPN",
        }
    }
}

/// How a request reached this server (a [`Kind`] id).
#[derive(Debug, Clone)]
pub struct Via(pub &'static str);

impl GatewayConfig {
    /// The relay for tunnels runs when one of them is on or being set up.
    pub fn relay_on(&self) -> bool {
        self.cloudflare.enabled || !self.cloudflare.tunnel_id.is_empty() || self.tunnel.enabled
    }
    pub fn is_on(&self, k: Kind) -> bool {
        match k {
            Kind::Port => self.enabled,
            Kind::Cloudflare => self.cloudflare.enabled,
            Kind::Tunnel => self.tunnel.enabled,
            Kind::Vpn => self.vpn.enabled,
        }
    }
    /// The public address, as people write it. Empty when not set.
    pub fn url(&self, k: Kind) -> String {
        match k {
            Kind::Port => self.public_url.clone(),
            Kind::Cloudflare if self.cloudflare.hostname.is_empty() => String::new(),
            Kind::Cloudflare => format!("https://{}", self.cloudflare.hostname),
            Kind::Tunnel => self.tunnel.url.clone(),
            Kind::Vpn => self.vpn.url.clone(),
        }
    }
    /// The address agents use.
    pub fn agent_url(&self, k: Kind) -> String {
        let url = self.url(k);
        match k {
            Kind::Cloudflare | Kind::Tunnel if !url.is_empty() => format!("{}{url}", od_client::tunnel::PREFIX),
            _ => url,
        }
    }
    pub fn save(&self, s: &AppState) -> Result<()> {
        if s.replication.is_replica() {
            s.replication.update(|st| st.gateway = Some(self.clone()));
            return Ok(());
        }
        s.db.meta_set("internet_gateway", &serde_json::to_string(self)?)
    }

    pub fn load(s: &AppState) -> GatewayConfig {
        if s.replication.is_replica() {
            return s.replication.get().gateway.unwrap_or_default().with_port();
        }
        Self::load_primary(s)
    }

    /// The primary's, on any server.
    fn load_primary(s: &AppState) -> GatewayConfig {
        let c: Option<GatewayConfig> = s.db.meta_get("internet_gateway").ok().flatten().and_then(|j| serde_json::from_str(&j).ok());
        c.unwrap_or_default().with_port()
    }

    fn with_port(self) -> GatewayConfig {
        let mut c = self;
        if c.port == 0 {
            c.port = DEFAULT_PORT;
        }
        c
    }
}

/// The running listener, if any, and why it isn't running otherwise.
#[derive(Default)]
pub struct Runtime {
    task: Mutex<Option<tokio::task::JoinHandle<()>>>,
    pub status: Mutex<String>,
    /// The server's TLS certificate and key (PEM), shared with the main listener.
    pub tls: Mutex<Option<(String, String)>>,
    failures: Mutex<HashMap<std::net::IpAddr, (u32, Instant)>>,
    relay_task: Mutex<Option<tokio::task::JoinHandle<()>>>,
    pub relay_status: Mutex<String>,
    pub monitor: crate::reachability::Monitor,
    /// Settings changed: check again now.
    pub changed: tokio::sync::Notify,
    /// Connections the relay opened to the gateway: who is behind each one.
    pub relayed: Mutex<HashMap<SocketAddr, (std::net::IpAddr, Kind)>>,
}

impl Runtime {
    fn set_status(&self, s: impl Into<String>) {
        *self.status.lock().unwrap_or_else(|e| e.into_inner()) = s.into();
    }
    pub fn status(&self) -> String {
        self.status.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

// ------------------------------------------------------------ Device Identity CA

fn to_time(t: chrono::DateTime<Utc>) -> time::OffsetDateTime {
    time::OffsetDateTime::from_unix_timestamp(t.timestamp()).unwrap_or(time::OffsetDateTime::now_utc())
}

fn ca_params() -> CertificateParams {
    let mut p = CertificateParams::default();
    let mut dn = DistinguishedName::new();
    dn.push(DnType::CommonName, "OpenDirectory Device Identity CA");
    dn.push(DnType::OrganizationName, "OpenDirectory");
    p.distinguished_name = dn;
    p.is_ca = IsCa::Ca(BasicConstraints::Constrained(0));
    p.key_usages = vec![KeyUsagePurpose::KeyCertSign, KeyUsagePurpose::CrlSign, KeyUsagePurpose::DigitalSignature];
    p
}

/// The Device Identity CA, created on first use. Its key is sealed with the
/// server's master key and stored in the database.
pub fn device_ca(s: &AppState) -> Result<(rcgen::Certificate, KeyPair, String)> {
    if let (Some(cert_pem), Some(sealed)) = (s.db.meta_get("device_ca_cert")?, s.db.meta_get("device_ca_key")?) {
        let key_pem = String::from_utf8(s.sealer.open(&hex::decode(sealed)?)?)?;
        let kp = KeyPair::from_pem(&key_pem).map_err(|e| anyhow::anyhow!("device CA key: {e}"))?;
        // Re-create the issuer from the stored parameters; the stored PEM is what clients trust.
        let params = CertificateParams::from_ca_cert_pem(&cert_pem).map_err(|e| anyhow::anyhow!("device CA: {e}"))?;
        let cert = params.self_signed(&kp).map_err(|e| anyhow::anyhow!("{e}"))?;
        return Ok((cert, kp, cert_pem));
    }
    let kp = KeyPair::generate().map_err(|e| anyhow::anyhow!("{e}"))?;
    let mut p = ca_params();
    let now = Utc::now();
    p.not_before = to_time(now - chrono::Duration::hours(1));
    p.not_after = to_time(now + chrono::Duration::days(20 * 365));
    let cert = p.self_signed(&kp).map_err(|e| anyhow::anyhow!("{e}"))?;
    let pem = cert.pem();
    s.db.meta_set("device_ca_key", &hex::encode(s.sealer.seal(kp.serialize_pem().as_bytes())?))?;
    s.db.meta_set("device_ca_cert", &pem)?;
    s.db.audit("System", "gateway.device_ca", "Device Identity CA", "Created the CA that issues Endpoint Agent device certificates");
    Ok((cert, kp, pem))
}

/// Sign an agent's CSR. The subject is the endpoint ID, whatever the CSR says.
pub fn issue_device_cert(s: &AppState, endpoint: Uuid, csr_pem: &str) -> Result<(String, String, chrono::DateTime<Utc>)> {
    let (ca, ca_key, ca_pem) = device_ca(s)?;
    let mut csr = CertificateSigningRequestParams::from_pem(csr_pem.trim()).map_err(|e| anyhow::anyhow!("Invalid CSR: {e}"))?;
    let now = Utc::now();
    let not_after = now + chrono::Duration::days(CERT_DAYS);
    let mut serial = [0u8; 16];
    rand::RngCore::fill_bytes(&mut rand::thread_rng(), &mut serial);
    serial[0] &= 0x7f;
    let p = &mut csr.params;
    let mut dn = DistinguishedName::new();
    dn.push(DnType::CommonName, endpoint.to_string());
    dn.push(DnType::OrganizationName, "OpenDirectory Endpoint");
    p.distinguished_name = dn;
    p.subject_alt_names = vec![];
    p.not_before = to_time(now - chrono::Duration::minutes(5));
    p.not_after = to_time(not_after);
    p.serial_number = Some(SerialNumber::from_slice(&serial));
    p.key_usages = vec![KeyUsagePurpose::DigitalSignature];
    p.extended_key_usages = vec![ExtendedKeyUsagePurpose::ClientAuth];
    p.is_ca = IsCa::ExplicitNoCa;
    let c = csr.signed_by(&ca, &ca_key).map_err(|e| anyhow::anyhow!("{e}"))?;
    s.db.add_device_cert(endpoint, &sha256_hex(c.der()), not_after)?;
    Ok((c.pem(), ca_pem, not_after))
}

// ------------------------------------------------------------ listener

/// The device certificate a connection presented (SHA-256 of its DER).
#[derive(Debug, Clone)]
pub struct PeerCert(pub Option<String>);

#[derive(Clone)]
struct MtlsAcceptor {
    inner: RustlsAcceptor,
}

impl<I, S> Accept<I, S> for MtlsAcceptor
where
    I: AsyncRead + AsyncWrite + Unpin + Send + 'static,
    S: Send + 'static,
{
    type Stream = TlsStream<I>;
    type Service = AddExtension<S, PeerCert>;
    type Future = Pin<Box<dyn Future<Output = std::io::Result<(Self::Stream, Self::Service)>> + Send>>;

    fn accept(&self, stream: I, service: S) -> Self::Future {
        let acceptor = self.inner.clone();
        Box::pin(async move {
            let (stream, service) = acceptor.accept(stream, service).await?;
            let fp = stream.get_ref().1.peer_certificates().and_then(|c| c.first()).map(|c| sha256_hex(c.as_ref()));
            Ok((stream, Extension(PeerCert(fp)).layer(service)))
        })
    }
}

fn tls_config(s: &AppState, cert_pem: &str, key_pem: &str) -> Result<Arc<rustls::ServerConfig>> {
    use rustls::pki_types::pem::PemObject;
    use rustls::pki_types::{CertificateDer, PrivateKeyDer};
    let (_, _, ca_pem) = device_ca(s)?;
    let mut roots = rustls::RootCertStore::empty();
    for c in CertificateDer::pem_slice_iter(ca_pem.as_bytes()) {
        roots.add(c?)?;
    }
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    // Unauthenticated clients may connect, so a new device can enroll; the
    // middleware below refuses everything else without a device certificate.
    let verifier = rustls::server::WebPkiClientVerifier::builder_with_provider(Arc::new(roots), provider.clone())
        .allow_unauthenticated()
        .build()
        .context("device certificate verifier")?;
    let chain: Vec<CertificateDer<'static>> = CertificateDer::pem_slice_iter(cert_pem.as_bytes()).collect::<Result<_, _>>()?;
    let key = PrivateKeyDer::from_pem_slice(key_pem.as_bytes()).context("server TLS key")?;
    let mut cfg = rustls::ServerConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()?
        .with_client_cert_verifier(verifier)
        .with_single_cert(chain, key)?;
    cfg.alpn_protocols = vec![b"http/1.1".to_vec()];
    Ok(Arc::new(cfg))
}

/// Start, restart or stop the gateway to match the saved configuration.
pub async fn apply(s: &AppState) {
    let cfg = GatewayConfig::load(s);
    let rt = s.gateway.clone();
    let mut old_stopped = false;
    let old = rt.task.lock().unwrap_or_else(|e| e.into_inner()).take();
    if let Some(t) = old {
        t.abort();
        old_stopped = true;
    }
    let old = rt.relay_task.lock().unwrap_or_else(|e| e.into_inner()).take();
    if let Some(t) = old {
        t.abort();
        old_stopped = true;
    }
    if old_stopped {
        // Give the old listener a moment to release the port.
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    *rt.relay_status.lock().unwrap_or_else(|e| e.into_inner()) = "Off".into();
    if !cfg.enabled && !cfg.relay_on() {
        rt.set_status("Off");
        return;
    }
    let tls_pem = rt.tls.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let Some((cert, key)) = tls_pem else {
        rt.set_status("Needs TLS: the Management Server is running with --insecure-http");
        return;
    };
    let tls = match tls_config(s, &cert, &key) {
        Ok(t) => t,
        Err(e) => {
            rt.set_status(format!("Error: {e:#}"));
            return;
        }
    };
    let addr = if cfg.enabled {
        SocketAddr::from(([0, 0, 0, 0], cfg.port))
    } else {
        // Only the relay on this machine needs it.
        SocketAddr::from(([127, 0, 0, 1], cfg.port))
    };
    let listener = match std::net::TcpListener::bind(addr).and_then(|l| l.set_nonblocking(true).map(|_| l)) {
        Ok(l) => l,
        Err(e) => {
            rt.set_status(format!("Can't listen on port {}: {e}", cfg.port));
            return;
        }
    };
    let app = router(s.clone()).into_make_service_with_connect_info::<SocketAddr>();
    let server = axum_server::from_tcp(listener).acceptor(MtlsAcceptor { inner: RustlsAcceptor::new(RustlsConfig::from_config(tls)) });
    rt.set_status(if cfg.enabled { format!("Listening on port {}", cfg.port) } else { "Off".into() });
    tracing::info!("Internet Gateway listening on {addr} (agents only, mutual TLS)");
    let rt2 = rt.clone();
    let port = cfg.port;
    *rt.task.lock().unwrap_or_else(|e| e.into_inner()) = Some(tokio::spawn(async move {
        if let Err(e) = server.serve(app).await {
            tracing::error!("Internet Gateway stopped: {e}");
            rt2.set_status(format!("Stopped on port {port}: {e}"));
        }
    }));
    if cfg.relay_on() {
        let (status, task) = match crate::relay::start(s, &cert, &key, cfg.port).await {
            Ok(t) => (format!("Listening on port {}", crate::relay::port()), Some(t)),
            Err(e) => (format!("{e:#}"), None),
        };
        *rt.relay_status.lock().unwrap_or_else(|e| e.into_inner()) = status;
        *rt.relay_task.lock().unwrap_or_else(|e| e.into_inner()) = task;
    }
}

/// Only the agent API, behind the device certificate check.
fn router(state: AppState) -> Router {
    crate::api::router(state.clone()).layer(axum::middleware::from_fn_with_state(state, guard))
}

fn deny(status: StatusCode, msg: &str) -> Response {
    (status, Json(serde_json::json!({ "error": msg }))).into_response()
}

async fn guard(State(s): State<AppState>, mut req: Request, next: Next) -> Response {
    // Connections from the relay come from this machine; look up who sent them.
    if let Some(addr) = req.extensions().get::<axum::extract::ConnectInfo<SocketAddr>>().map(|c| c.0) {
        let relayed = s.gateway.relayed.lock().unwrap_or_else(|e| e.into_inner()).get(&addr).copied();
        let via = relayed.map(|(_, k)| k).unwrap_or(Kind::Port);
        if let Some((ip, _)) = relayed {
            req.extensions_mut().insert(axum::extract::ConnectInfo(SocketAddr::new(ip, 0)));
        }
        req.extensions_mut().insert(Via(via.id()));
    }
    let path = req.uri().path().to_string();
    let Some(agent_path) = path.strip_prefix("/api/v1/agent/") else {
        return deny(StatusCode::NOT_FOUND, "The Internet Gateway only serves Endpoint Agents");
    };
    let peer = req.extensions().get::<axum::extract::ConnectInfo<SocketAddr>>().map(|c| c.0.ip());
    let cert = req.extensions().get::<PeerCert>().and_then(|p| p.0.clone());
    // Agent downloads hold no secrets; a new phone fetches the app first.
    if agent_path.starts_with("downloads/") {
        return next.run(req).await;
    }
    if agent_path == "enroll" {
        if let Some(ip) = peer {
            let mut f = s.gateway.failures.lock().unwrap_or_else(|e| e.into_inner());
            f.retain(|_, (_, t)| t.elapsed() < Duration::from_secs(600));
            if f.get(&ip).is_some_and(|(n, _)| *n >= 10) {
                return deny(StatusCode::TOO_MANY_REQUESTS, "Too many failed enrollments from this address; try again in 10 minutes");
            }
        }
        let resp = next.run(req).await;
        if !resp.status().is_success() {
            if let Some(ip) = peer {
                let mut f = s.gateway.failures.lock().unwrap_or_else(|e| e.into_inner());
                let e = f.entry(ip).or_insert((0, Instant::now()));
                e.0 += 1;
                e.1 = Instant::now();
            }
        }
        return resp;
    }
    // Everything else names an endpoint in its credentials.
    let endpoint = req
        .headers()
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|h| h.strip_prefix("Endpoint "))
        .and_then(|c| c.split_once('.'))
        .and_then(|(id, _)| Uuid::parse_str(id).ok());
    let Some(endpoint) = endpoint else { return deny(StatusCode::UNAUTHORIZED, "Sign in required") };
    let owner = match &cert {
        Some(fp) => s.db.device_cert_owner(fp).ok().flatten(),
        None => None,
    };
    match (cert.is_some(), owner) {
        (true, Some(o)) if o == endpoint => next.run(req).await,
        (true, _) => deny(StatusCode::FORBIDDEN, "This device certificate doesn't belong to this endpoint"),
        // A device enrolled over the internet asks for its first certificate.
        (false, _) if agent_path == "device-certificate" && s.db.device_cert_count(endpoint).unwrap_or(1) == 0 => next.run(req).await,
        (false, _) => deny(StatusCode::FORBIDDEN, "A device certificate is required on the Internet Gateway"),
    }
}

// ------------------------------------------------------------ API

#[derive(Serialize)]
pub struct GatewayView {
    #[serde(flatten)]
    config: GatewayConfig,
    status: String,
    tls_fingerprint: Option<String>,
    /// Endpoints that already have a device certificate.
    devices_with_certificates: i64,
    endpoints: i64,
    relay_port: u16,
    relay_status: String,
    /// This server's own address in Tailscale, if it's connected.
    vpn_detected: Option<String>,
    in_container: bool,
    /// Every way in, in the order agents try them.
    ways: Vec<WayView>,
    local_url: String,
    local_endpoints: i64,
    role: &'static str,
    /// Replica servers agents fall back to when this server is down.
    replicas: Vec<ReplicaAddresses>,
}

#[derive(Serialize)]
struct WayView {
    kind: Kind,
    enabled: bool,
    url: String,
    /// What `--server` takes.
    agent_url: String,
    state: crate::reachability::State,
    /// The latest check; also there for a Cloudflare tunnel being set up.
    live: Option<crate::reachability::Live>,
    /// The last time any agent checked in this way.
    last_used: Option<chrono::DateTime<Utc>>,
    /// Endpoints whose last check-in came this way.
    endpoints: i64,
}

/// The same, for the local network and for replica servers.
#[derive(Serialize)]
struct ReplicaAddresses {
    name: String,
    online: bool,
    addresses: Vec<String>,
}

/// Tailscale gives each device an address in 100.64.0.0/10. Asking the system
/// which address it would use to reach Tailscale's own finds ours; nothing is sent.
fn vpn_address(s: &AppState) -> Option<String> {
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("100.100.100.100:53").ok()?;
    let std::net::IpAddr::V4(ip) = sock.local_addr().ok()?.ip() else { return None };
    let o = ip.octets();
    let port = s.info.endpoint_url.rsplit(':').next()?;
    (o[0] == 100 && (64..128).contains(&o[1])).then(|| format!("https://{ip}:{port}"))
}

pub async fn get(State(s): State<AppState>, _a: crate::auth::Admin) -> crate::error::ApiResult<Json<GatewayView>> {
    let config = GatewayConfig::load(&s);
    let used = s.db.last_used_ways()?;
    let endpoints: Vec<_> = s.db.list_endpoints()?.into_iter().filter(|e| e.unenrolled_at.is_none()).collect();
    let count = |via: &str| endpoints.iter().filter(|e| e.connected_via == via).count() as i64;
    let ways = Kind::ALL
        .into_iter()
        .map(|k| {
            let last_used = used.get(k.id()).copied();
            let (state, live) = crate::reachability::state(&s, &config, k, last_used);
            WayView {
                kind: k,
                enabled: config.is_on(k),
                url: config.url(k),
                agent_url: config.agent_url(k),
                state,
                live,
                last_used,
                endpoints: count(k.id()),
            }
        })
        .collect();
    Ok(Json(GatewayView {
        config,
        ways,
        relay_port: crate::relay::port(),
        relay_status: s.gateway.relay_status.lock().unwrap_or_else(|e| e.into_inner()).clone(),
        vpn_detected: vpn_address(&s),
        in_container: std::path::Path::new("/.dockerenv").exists(),
        status: s.gateway.status(),
        tls_fingerprint: s.info.tls_fingerprint.clone(),
        devices_with_certificates: s.db.device_cert_endpoints()?,
        local_url: s.info.endpoint_url.clone(),
        local_endpoints: count("lan"),
        role: if s.replication.is_replica() { "replica" } else { "primary" },
        replicas: crate::api::replication::topology(&s)
            .replicas
            .iter()
            .map(|r| ReplicaAddresses {
                name: r.name.clone(),
                online: r.online(),
                addresses: r.url.iter().cloned().chain(r.addresses.iter().cloned()).collect(),
            })
            .collect(),
        endpoints: endpoints.len() as i64,
    }))
}

pub async fn set(
    State(s): State<AppState>,
    admin: crate::auth::Admin,
    Json(inp): Json<PortInput>,
) -> crate::error::ApiResult<Json<GatewayView>> {
    // Only port forwarding; the other ways keep their settings.
    let mut c = GatewayConfig::load(&s);
    (c.enabled, c.port, c.public_url) = (inp.enabled, inp.port, inp.public_url);
    if c.port == 0 {
        c.port = DEFAULT_PORT;
    }
    if c.port == crate::relay::port() {
        return Err(crate::error::ApiError::bad_request(format!("Port {} is used for tunnels; choose another port", c.port)));
    }
    c.public_url = c.public_url.trim().trim_end_matches('/').to_string();
    if c.enabled {
        check_address(&c.public_url, "https://od.example.com:8444")?;
    }
    c.save(&s)?;
    s.db.audit(
        admin.name(),
        if c.enabled { "gateway.enable" } else { "gateway.disable" },
        &c.public_url,
        &format!("Internet Gateway on port {}", c.port),
    );
    apply(&s).await;
    s.gateway.changed.notify_waiters();
    get(State(s), admin).await
}

#[derive(Deserialize)]
pub struct PortInput {
    enabled: bool,
    #[serde(default)]
    port: u16,
    #[serde(default)]
    public_url: String,
}

/// Addresses end up in commands and enrollment files, so only host and port.
fn check_address(url: &str, example: &str) -> crate::error::ApiResult<()> {
    let bad = |m: String| Err(crate::error::ApiError::bad_request(m));
    let Some(rest) = url.strip_prefix("https://") else { return bad(format!("The address must start with https://, e.g. {example}")) };
    if rest.is_empty() || !rest.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']')) {
        return bad(format!("The address is just the host and port, with no path, e.g. {example}"));
    }
    Ok(())
}

/// Turn Cloudflare Tunnel, another tunnel or the VPN address on or off.
pub async fn set_way(
    State(s): State<AppState>,
    admin: crate::auth::Admin,
    axum::extract::Path(kind): axum::extract::Path<Kind>,
    Json(mut w): Json<Way>,
) -> crate::error::ApiResult<Json<GatewayView>> {
    use crate::error::ApiError;
    w.url = w.url.trim().trim_end_matches('/').to_string();
    let mut c = GatewayConfig::load(&s);
    match kind {
        Kind::Port => return Err(ApiError::bad_request("Use PUT /internet-gateway for port forwarding")),
        Kind::Cloudflare => {
            if w.enabled && c.cloudflare.hostname.is_empty() {
                return Err(ApiError::bad_request("Create the tunnel first"));
            }
            c.cloudflare.enabled = w.enabled;
            if !w.enabled {
                // The tunnel stays in the Cloudflare account; setting up again reuses it.
                c.cloudflare.tunnel_id.clear();
            }
        }
        Kind::Tunnel | Kind::Vpn => {
            if w.enabled {
                check_address(&w.url, if kind == Kind::Vpn { "https://100.64.0.5:8443" } else { "https://od-agents.example.com" })?;
            }
            if kind == Kind::Vpn {
                c.vpn = w;
            } else {
                c.tunnel = w;
            }
        }
    }
    c.save(&s)?;
    let on = c.is_on(kind);
    s.db.audit(admin.name(), if on { "gateway.enable" } else { "gateway.disable" }, &c.url(kind), kind.label());
    if kind != Kind::Vpn {
        apply(&s).await;
    }
    s.gateway.changed.notify_waiters();
    get(State(s), admin).await
}

/// Check one of this server's own addresses now, on a new connection.
pub async fn test(
    State(s): State<AppState>,
    _a: crate::auth::Admin,
    axum::extract::Path(kind): axum::extract::Path<Kind>,
) -> crate::error::ApiResult<Json<Vec<crate::reachability::Check>>> {
    let live = crate::reachability::check_now(&s, kind).await.map_err(|e| crate::error::ApiError::bad_request(format!("{e:#}")))?;
    Ok(Json(live.checks))
}

/// The agent asks for (or renews) its device certificate.
pub async fn agent_certificate(
    State(s): State<AppState>,
    crate::auth::EndpointCaller(auth): crate::auth::EndpointCaller,
    Json(req): Json<od_core::protocol::CertEnrollRequest>,
) -> crate::error::ApiResult<Json<od_core::protocol::CertEnrollResponse>> {
    let (cert_pem, ca_pem, not_after) =
        issue_device_cert(&s, auth.id, &req.csr_pem).map_err(|e| crate::error::ApiError::bad_request(format!("{e:#}")))?;
    Ok(Json(od_core::protocol::CertEnrollResponse { cert_pem, ca_pem, not_after }))
}

/// Addresses this server has outside the local network, in the order to try.
pub fn own_addresses(s: &AppState) -> Vec<String> {
    if s.info.tls_fingerprint.is_none() {
        return vec![];
    }
    addresses(&GatewayConfig::load(s))
}

fn addresses(c: &GatewayConfig) -> Vec<String> {
    Kind::ALL.into_iter().filter(|k| c.is_on(*k)).map(|k| c.agent_url(k)).filter(|u| !u.is_empty()).collect()
}

/// Where agents can reach the domain's servers from outside the local network:
/// the primary's addresses, then each replica's, each with the fingerprint of
/// the server it leads to. Older agents skip the tunnel addresses.
pub fn public_endpoints(s: &AppState) -> Vec<od_core::protocol::ServerEndpoint> {
    let t = crate::api::replication::topology(s);
    let primary_fp = if s.replication.is_replica() { t.primary.and_then(|p| p.fingerprint) } else { s.info.tls_fingerprint.clone() };
    let primary = addresses(&GatewayConfig::load_primary(s)).into_iter().map(|u| (u, primary_fp.clone()));
    let replicas = t.replicas.into_iter().flat_map(|r| r.addresses.into_iter().map(move |u| (u, r.fingerprint.clone())));
    primary
        .chain(replicas)
        .filter(|(_, fp)| fp.is_some())
        .map(|(url, fingerprint)| od_core::protocol::ServerEndpoint { url, fingerprint, primary: false })
        .collect()
}

/// How a request that didn't come through the gateway got here: over the VPN
/// when it was sent to that address, else the local network.
pub fn via_main_port(s: &AppState, host: Option<&str>) -> &'static str {
    let vpn = GatewayConfig::load(s).vpn;
    match host {
        Some(h) if vpn.url.strip_prefix("https://") == Some(h) => Kind::Vpn.id(),
        _ => "lan",
    }
}
