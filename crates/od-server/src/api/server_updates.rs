//! Management Server updates, from the web console or Admin Center.
//!
//! The server checks GitHub for a newer release once a day (with random
//! jitter, and never when `OD_UPDATE_CHECK=0`), and admins see it under
//! Settings. How "Update now" works depends on how the server runs:
//!
//! | Deployment | Update now |
//! | --- | --- |
//! | Inside the desktop Admin Center | Update the Admin Center app (it carries the server) |
//! | Docker, with `OD_DOCKER_SELF_UPDATE=1` and the Docker socket mounted | Pulls the new image and replaces the container, rolling back if the new one doesn't become healthy (see [`crate::docker`]) |
//! | Docker otherwise | Shows `docker compose pull && docker compose up -d` |
//! | .deb / .rpm package, server running as root | Downloads the package, verifies it, installs it with dpkg/rpm and restarts |
//! | Raw binary | Downloads the binary, verifies it, swaps it in and restarts |
//!
//! Every download is checked against the release's `SHA256SUMS`, whose
//! signature is checked against the official key first. The directory
//! database is copied before the new version migrates it, and put back if
//! the migration fails ([`crate::db::open_with_rollback`]).

use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use axum::extract::State;
use axum::Json;
use chrono::{DateTime, Utc};
use od_core::release;
use serde::{Deserialize, Serialize};

use crate::auth::Admin;
use crate::error::{ApiError, ApiResult};
use crate::AppState;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Settings {
    /// Check GitHub for new versions once a day.
    pub auto_check: bool,
    /// "stable" or "beta".
    pub channel: String,
}
impl Default for Settings {
    fn default() -> Self {
        Settings { auto_check: true, channel: "stable".into() }
    }
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Latest {
    pub version: String,
    pub notes: Option<String>,
    pub date: Option<String>,
}

#[derive(Default)]
struct Cache {
    checked_at: Option<DateTime<Utc>>,
    latest: Option<Latest>,
    error: Option<String>,
    installing: Option<String>,
}

fn cache() -> &'static Mutex<Cache> {
    static C: OnceLock<Mutex<Cache>> = OnceLock::new();
    C.get_or_init(Default::default)
}

fn settings(s: &AppState) -> Settings {
    s.db.meta_get("server_updates").ok().flatten().and_then(|j| serde_json::from_str(&j).ok()).unwrap_or_default()
}

#[derive(Serialize, Clone, Debug)]
pub struct Deployment {
    /// "desktop", "docker", "package", "binary" or "service".
    pub kind: &'static str,
    pub label: String,
    pub how: String,
    pub command: Option<String>,
    pub can_install: bool,
}

fn exe() -> PathBuf {
    std::env::current_exe().ok().and_then(|p| p.canonicalize().ok()).unwrap_or_default()
}

fn owned_by_package(exe: &Path) -> Option<&'static str> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    let p = exe.to_string_lossy();
    let ok = |cmd: &str, args: &[&str]| std::process::Command::new(cmd).args(args).output().map(|o| o.status.success()).unwrap_or(false);
    if ok("dpkg", &["-S", &p]) {
        Some("deb")
    } else if ok("rpm", &["-qf", &p]) {
        Some("rpm")
    } else {
        None
    }
}

fn is_root() -> bool {
    #[cfg(unix)]
    {
        // SAFETY: geteuid has no preconditions.
        unsafe { libc::geteuid() == 0 }
    }
    #[cfg(not(unix))]
    {
        true
    }
}

fn writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".od-write-test-{}", std::process::id()));
    let ok = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(probe);
    ok
}

/// The release asset with this platform's server binary.
fn binary_asset() -> Option<&'static str> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86_64") => Some("opendirectory-server-linux-x64"),
        ("macos", "aarch64") => Some("opendirectory-server-macos-arm64"),
        ("macos", "x86_64") => Some("opendirectory-server-macos-x64"),
        ("windows", "x86_64") => Some("opendirectory-server-windows-x64.exe"),
        _ => None,
    }
}

pub fn deployment(s: &AppState) -> Deployment {
    if s.info.embedded {
        return Deployment {
            kind: "desktop",
            label: "Hosted in the Admin Center app".into(),
            how: "This server runs inside the Admin Center on that computer, so it updates with the app: open Settings → About and updates there.".into(),
            command: None,
            can_install: false,
        };
    }
    if std::env::var_os("OD_IN_CONTAINER").is_some() || Path::new("/.dockerenv").exists() {
        let can = crate::docker::self_update_enabled();
        return Deployment {
            kind: "docker",
            label: "Docker container".into(),
            how: if can {
                "Pulls the new image and replaces this container with the same settings and volumes. If the new container doesn't become healthy, the old one is started again.".into()
            } else {
                "Run the command below where your compose.yaml is. To update from here instead, set OD_DOCKER_SELF_UPDATE=1 and mount /var/run/docker.sock (that gives this container control of Docker, so only do it on a host you trust).".into()
            },
            command: Some("docker compose pull && docker compose up -d".into()),
            can_install: can,
        };
    }
    let exe = exe();
    if let Some(kind) = owned_by_package(&exe) {
        let cmd = if kind == "deb" {
            "sudo apt update && sudo apt install --only-upgrade opendirectory-server"
        } else {
            "sudo dnf upgrade opendirectory-server"
        };
        return Deployment {
            kind: "package",
            label: if kind == "deb" { "Debian package".into() } else { "RPM package".into() },
            how: "Downloads the new package, checks its signature and checksum, installs it, and restarts the service.".into(),
            command: Some(cmd.into()),
            can_install: is_root(),
        };
    }
    let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    let can = binary_asset().is_some() && writable(&dir);
    Deployment {
        kind: if under_service_manager() { "service" } else { "binary" },
        label: if under_service_manager() { "System service".into() } else { "Standalone binary".into() },
        how: "Downloads the new server, checks its signature and checksum, replaces this one and restarts it.".into(),
        command: None,
        can_install: can,
    }
}

fn under_service_manager() -> bool {
    std::env::var_os("INVOCATION_ID").is_some()
        || std::env::var_os("XPC_SERVICE_NAME").is_some_and(|v| v != "0")
        || std::env::args().any(|a| a == "windows-service")
}

// ------------------------------------------------------------ checking

fn manifest_url(channel: &str) -> String {
    match channel {
        "beta" => format!("https://github.com/{}/releases/download/beta-channel/latest.json", release::REPO),
        _ => format!("https://github.com/{}/releases/latest/download/latest.json", release::REPO),
    }
}

fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(concat!("OpenDirectory-Server/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .timeout(Duration::from_secs(120))
        .build()
        .unwrap_or_default()
}

pub async fn check(s: &AppState) -> Result<Option<Latest>, String> {
    let set = settings(s);
    let r = async {
        let m: serde_json::Value = http()
            .get(manifest_url(&set.channel))
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        let version = m["version"].as_str().unwrap_or_default().trim_start_matches('v').to_string();
        Ok::<_, String>((!version.is_empty() && release::is_newer(&version, crate::VERSION)).then(|| Latest {
            version,
            notes: m["notes"].as_str().map(str::to_string),
            date: m["pub_date"].as_str().map(str::to_string),
        }))
    }
    .await;
    let mut c = cache().lock().unwrap_or_else(|e| e.into_inner());
    c.checked_at = Some(Utc::now());
    match &r {
        Ok(l) => {
            c.latest = l.clone();
            c.error = None;
        }
        Err(e) => c.error = Some(e.clone()),
    }
    r
}

/// Daily check (with up to an hour of jitter) while the server runs.
pub fn spawn_checker(s: AppState) {
    if std::env::var("OD_UPDATE_CHECK").is_ok_and(|v| v == "0" || v.eq_ignore_ascii_case("false")) || s.info.embedded {
        return;
    }
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(60 + rand::random::<u64>() % 600)).await;
        loop {
            if settings(&s).auto_check {
                match check(&s).await {
                    Ok(Some(l)) => tracing::info!("Management Server {} is available (this is {})", l.version, crate::VERSION),
                    Ok(None) => {}
                    Err(e) => tracing::debug!("update check failed: {e}"),
                }
            }
            tokio::time::sleep(Duration::from_secs(24 * 3600 + rand::random::<u64>() % 3600)).await;
        }
    });
}

// ------------------------------------------------------------ API

#[derive(Serialize)]
pub struct Status {
    current: &'static str,
    latest: Option<Latest>,
    checked_at: Option<DateTime<Utc>>,
    error: Option<String>,
    installing: Option<String>,
    deployment: Deployment,
    settings: Settings,
    update_key_id: &'static str,
    release_key_fingerprint: &'static str,
}

fn status(s: &AppState) -> Status {
    let c = cache().lock().unwrap_or_else(|e| e.into_inner());
    Status {
        current: crate::VERSION,
        latest: c.latest.clone(),
        checked_at: c.checked_at,
        error: c.error.clone(),
        installing: c.installing.clone(),
        deployment: deployment(s),
        settings: settings(s),
        update_key_id: release::UPDATE_KEY_ID,
        release_key_fingerprint: release::RELEASE_KEY_FINGERPRINT,
    }
}

pub async fn get(State(s): State<AppState>, _a: Admin) -> Json<Status> {
    Json(status(&s))
}

pub async fn check_now(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<Status>> {
    check(&s).await.map_err(|e| ApiError::bad_request(format!("Couldn't reach GitHub to check for updates: {e}")))?;
    Ok(Json(status(&s)))
}

pub async fn put_settings(State(s): State<AppState>, a: Admin, Json(set): Json<Settings>) -> ApiResult<Json<Status>> {
    if !matches!(set.channel.as_str(), "stable" | "beta") {
        return Err(ApiError::bad_request("channel must be stable or beta"));
    }
    s.db.meta_set("server_updates", &serde_json::to_string(&set).unwrap_or_default())?;
    s.db.audit(
        a.name(),
        "server.update_settings",
        "Management Server",
        &format!("checks {}, channel {}", if set.auto_check { "daily" } else { "off" }, set.channel),
    );
    Ok(Json(status(&s)))
}

pub async fn install(State(s): State<AppState>, a: Admin) -> ApiResult<Json<Status>> {
    let d = deployment(&s);
    if !d.can_install {
        return Err(ApiError::bad_request(d.how));
    }
    let cached = cache().lock().unwrap_or_else(|e| e.into_inner()).latest.clone();
    let latest = match cached {
        Some(l) => l,
        None => {
            check(&s).await.map_err(ApiError::bad_request)?.ok_or_else(|| ApiError::bad_request("You're already on the newest version."))?
        }
    };
    {
        let mut c = cache().lock().unwrap_or_else(|e| e.into_inner());
        if c.installing.is_some() {
            return Err(ApiError::bad_request("An update is already being installed."));
        }
        c.installing = Some(latest.version.clone());
    }
    s.db.audit(a.name(), "server.update", "Management Server", &format!("{} to {}", crate::VERSION, latest.version));
    let st = s.clone();
    tokio::spawn(async move {
        let r = run_install(&st, d.kind, &latest.version).await;
        let mut c = cache().lock().unwrap_or_else(|e| e.into_inner());
        c.installing = None;
        if let Err(e) = r {
            tracing::error!("server update failed: {e}");
            c.error = Some(e.clone());
            st.db.audit("system", "server.update_failed", "Management Server", &e);
        }
    });
    Ok(Json(status(&s)))
}

async fn run_install(s: &AppState, kind: &str, version: &str) -> Result<(), String> {
    // A copy of the database first, so it can be restored whatever happens.
    let data = PathBuf::from(&s.info.data_dir);
    let snap = data.join("pre-update").join(format!("directory-{}.db", crate::VERSION));
    let bytes = s.db.snapshot().map_err(|e| format!("Couldn't save the database before updating: {e:#}"))?;
    if let Some(d) = snap.parent() {
        let _ = std::fs::create_dir_all(d);
    }
    crate::crypto::write_private(&snap, &bytes).map_err(|e| e.to_string())?;

    match kind {
        "docker" => crate::docker::self_update(version).await,
        "package" => {
            let (asset, cmd, args): (String, &str, Vec<&str>) = if owned_by_package(&exe()) == Some("deb") {
                ("opendirectory-server-linux-amd64.deb".into(), "dpkg", vec!["-i"])
            } else {
                ("opendirectory-server-linux-x86_64.rpm".into(), "rpm", vec!["-U", "--replacepkgs"])
            };
            let data = fetch_verified(version, &asset).await?;
            let file = std::env::temp_dir().join(&asset);
            std::fs::write(&file, data).map_err(|e| e.to_string())?;
            let out = tokio::process::Command::new(cmd).args(&args).arg(&file).output().await.map_err(|e| e.to_string())?;
            let _ = std::fs::remove_file(&file);
            if !out.status.success() {
                return Err(format!("{cmd} failed: {}", String::from_utf8_lossy(&out.stderr).trim()));
            }
            restart();
            Ok(())
        }
        _ => {
            let asset = binary_asset().ok_or("No prebuilt server for this platform.")?;
            let data = fetch_verified(version, asset).await?;
            let exe = exe();
            let new = exe.with_extension("new");
            std::fs::write(&new, &data).map_err(|e| e.to_string())?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&new, std::fs::Permissions::from_mode(0o755));
            }
            let old = exe.with_extension("old");
            let _ = std::fs::remove_file(&old);
            std::fs::rename(&exe, &old).map_err(|e| e.to_string())?;
            if let Err(e) = std::fs::rename(&new, &exe) {
                let _ = std::fs::rename(&old, &exe);
                return Err(format!("Couldn't replace the server binary: {e}. Nothing was changed."));
            }
            restart();
            Ok(())
        }
    }
}

/// Exit so the service manager starts the new version, or start it
/// ourselves when nothing supervises this process.
fn restart() {
    tracing::info!("Restarting into the updated Management Server");
    if !under_service_manager() {
        let args: Vec<String> = std::env::args().skip(1).collect();
        if let Err(e) = std::process::Command::new(exe()).args(&args).spawn() {
            tracing::error!("couldn't start the new version: {e}");
            return;
        }
    }
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_millis(500));
        // Non-zero, so systemd, launchd and the Windows SCM restart us.
        std::process::exit(75);
    });
}

pub(crate) async fn fetch_verified(version: &str, asset: &str) -> Result<Vec<u8>, String> {
    let get = |url: String| async move {
        let r = http().get(&url).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| format!("{url}: {e}"))?;
        r.bytes().await.map(|b| b.to_vec()).map_err(|e| e.to_string())
    };
    let sums = get(release::asset_url(version, "SHA256SUMS")).await?;
    let sig = get(release::asset_url(version, "SHA256SUMS.sig")).await?;
    release::verify_signature(&sums, &String::from_utf8_lossy(&sig)).map_err(|e| format!("SHA256SUMS: {e} Nothing was installed."))?;
    let want = release::checksum_for(&String::from_utf8_lossy(&sums), asset).ok_or_else(|| format!("{asset} isn't in this release"))?;
    let data = get(release::asset_url(version, asset)).await?;
    let got = crate::crypto::sha256_hex(&data);
    if got != want {
        return Err(format!("{asset} doesn't match the signed checksum. Nothing was installed."));
    }
    Ok(data)
}
