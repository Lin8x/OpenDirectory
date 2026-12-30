//! Installing the agent as an always-on background service:
//! a systemd unit on Linux, a launchd daemon on macOS and a Windows Service
//! on Windows. Each starts at boot, runs as root/SYSTEM before anyone signs
//! in, and is restarted automatically if it stops.
//!
//! The agent is headless: it has no tray icon, window or other UI of its
//! own. It isn't hidden either. It runs under its own service name, lives in
//! the standard program folder, and `opendirectory-agent status` shows it.
//! By default the service runs at low priority (see [`Priority`]) so it
//! yields CPU and disk to whatever the user is doing.

#[allow(unused_imports)]
use anyhow::{bail, Context, Result};
use std::path::PathBuf;

#[cfg_attr(not(windows), allow(dead_code))]
pub const SERVICE_NAME: &str = "OpenDirectoryAgent";
pub const DISPLAY_NAME: &str = "OpenDirectory Endpoint Agent";

/// Scheduling priority for the service.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, clap::ValueEnum)]
pub enum Priority {
    /// Below-normal CPU and I/O priority: the agent yields to the user's apps.
    #[default]
    Low,
    /// The OS default priority.
    Normal,
}

impl Priority {
    fn path() -> PathBuf {
        crate::state::data_dir().join("service-priority")
    }
    /// The priority chosen at install time (low if never set).
    pub fn load() -> Priority {
        match std::fs::read_to_string(Self::path()).map(|s| s.trim().to_string()).as_deref() {
            Ok("normal") => Priority::Normal,
            _ => Priority::Low,
        }
    }
    fn save(self) -> Result<()> {
        std::fs::create_dir_all(crate::state::data_dir())?;
        std::fs::write(Self::path(), self.label())?;
        Ok(())
    }
    pub fn label(self) -> &'static str {
        match self {
            Priority::Low => "low",
            Priority::Normal => "normal",
        }
    }
}

/// Lower this process's own priority. The service managers on Linux and
/// macOS already do this from the unit file; this covers Windows and
/// `opendirectory-agent run` started by hand.
pub fn apply_priority(p: Priority) {
    if p == Priority::Normal {
        return;
    }
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::Threading::{GetCurrentProcess, SetPriorityClass, BELOW_NORMAL_PRIORITY_CLASS};
        SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS);
    }
    #[cfg(unix)]
    {
        // Nice 10 for this process; children (scripts, package managers) inherit it.
        let _ = std::process::Command::new("renice").args(["-n", "10", "-p", &std::process::id().to_string()]).output();
    }
}

pub fn install_path() -> PathBuf {
    if cfg!(windows) {
        PathBuf::from(std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into()))
            .join("OpenDirectory")
            .join("opendirectory-agent.exe")
    } else {
        PathBuf::from("/usr/local/bin/opendirectory-agent")
    }
}

/// Copy the running binary to the standard location (if it isn't there already).
fn copy_self() -> Result<PathBuf> {
    let me = std::env::current_exe()?.canonicalize()?;
    let dest = install_path();
    if dest.exists() && dest.canonicalize().ok() == Some(me.clone()) {
        return Ok(dest);
    }
    std::fs::create_dir_all(dest.parent().unwrap())?;
    // Copy to a temp name then rename, so a running copy can be replaced.
    let tmp = dest.with_extension("new");
    std::fs::copy(&me, &tmp).with_context(|| format!("copy agent to {}", dest.display()))?;
    #[cfg(windows)]
    {
        let _ = std::fs::rename(&dest, dest.with_extension("old"));
    }
    std::fs::rename(&tmp, &dest)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&dest, std::fs::Permissions::from_mode(0o755))?;
    }
    Ok(dest)
}

#[cfg(unix)]
fn require_root() -> Result<()> {
    let out = std::process::Command::new("id").arg("-u").output()?;
    if String::from_utf8_lossy(&out.stdout).trim() != "0" {
        bail!("Run this as root (for example with sudo)");
    }
    Ok(())
}

fn sh(program: &str, args: &[&str]) -> Result<std::process::Output> {
    std::process::Command::new(program).args(args).output().with_context(|| format!("run {program}"))
}

// ---------------------------------------------------------------- tamper checks
//
// The agent checks its own service at startup and every few minutes: a
// deleted or edited definition is restored, a disabled service is turned
// back on, and both are reported as tamper events. A definition written by
// an older agent (after a self-update) is updated silently: the agent keeps
// the hash of what it last wrote, so it can tell the two apart.

use od_core::protection::{kind, TamperReport};

/// Set by the Windows service handler when Windows is shutting down.
#[cfg_attr(not(windows), allow(dead_code))]
static SHUTTING_DOWN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg_attr(not(windows), allow(dead_code))]
fn set_shutting_down() {
    SHUTTING_DOWN.store(true, std::sync::atomic::Ordering::SeqCst);
}

/// The computer is shutting down or restarting (rather than someone stopping the service).
pub fn shutting_down() -> bool {
    if SHUTTING_DOWN.load(std::sync::atomic::Ordering::SeqCst) {
        return true;
    }
    #[cfg(target_os = "linux")]
    {
        // "stopping" while systemd shuts the system down or reboots.
        if let Ok(o) = sh("systemctl", &["is-system-running"]) {
            return String::from_utf8_lossy(&o.stdout).trim() == "stopping";
        }
    }
    false
}

/// Whether [`shutting_down`] can tell a shutdown from a service stop here.
/// launchd stops daemons the same way for both, so on macOS a stop is
/// noticed at the next start instead (see `protection::on_start`).
pub fn can_tell_shutdown() -> bool {
    cfg!(any(target_os = "linux", windows))
}

#[cfg_attr(windows, allow(dead_code))]
fn definition_hash_path() -> PathBuf {
    crate::state::data_dir().join("service-definition.sha256")
}

#[cfg_attr(windows, allow(dead_code))]
fn sha256(text: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(text.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

/// Kinds already reported and still unresolved, so a problem the agent
/// can't fix isn't reported again every few minutes.
static REPORTED: std::sync::Mutex<Vec<&'static str>> = std::sync::Mutex::new(Vec::new());

fn once(out: &mut Vec<TamperReport>, problem: bool, k: &'static str, detail: String) {
    let mut seen = REPORTED.lock().unwrap_or_else(|e| e.into_inner());
    if !problem {
        seen.retain(|x| *x != k);
    } else if !seen.contains(&k) {
        seen.push(k);
        out.push(TamperReport::now(k, detail));
    }
}

/// Restore a service definition file to `want`. Returns a detail for the
/// tamper report when the file was deleted or edited by someone else.
#[cfg_attr(windows, allow(dead_code))]
fn restore_definition(path: &str, want: &str) -> Option<String> {
    let cur = std::fs::read_to_string(path).ok();
    let known = std::fs::read_to_string(definition_hash_path()).ok().map(|h| h.trim().to_string());
    if cur.is_none() && known.is_none() {
        return None; // never installed as a service
    }
    let mut tampered = None;
    if cur.as_deref() != Some(want) {
        tampered = match (&cur, &known) {
            (None, _) => Some(format!("{path} was deleted; the agent restored it")),
            (Some(c), Some(k)) if sha256(c) != *k => Some(format!("{path} was edited; the agent restored it")),
            _ => None, // written by an older agent (or before hashes were kept)
        };
        if std::fs::write(path, want).is_ok() {
            tracing::info!("Updated the service definition in {path}");
            #[cfg(target_os = "linux")]
            let _ = sh("systemctl", &["daemon-reload"]);
        }
    }
    let _ = std::fs::write(definition_hash_path(), sha256(want));
    tampered
}

// ---------------------------------------------------------------- Linux
#[cfg(target_os = "linux")]
const UNIT_PATH: &str = "/etc/systemd/system/opendirectory-agent.service";

#[cfg(target_os = "linux")]
fn unit_text(bin: &std::path::Path, p: Priority) -> String {
    // Low priority: nice 10, a small CPU and I/O share when the system is
    // busy (full speed when it's idle), and the lowest best-effort disk I/O priority.
    let tuning = match p {
        Priority::Low => "Nice=10\nCPUWeight=20\nIOWeight=20\nIOSchedulingClass=best-effort\nIOSchedulingPriority=7\n",
        Priority::Normal => "",
    };
    format!(
        "[Unit]\nDescription={DISPLAY_NAME}\nDocumentation=https://github.com/Lin8x/OpenDirectory\nAfter=network-online.target\nWants=network-online.target\nStartLimitIntervalSec=0\n\n\
         [Service]\nType=simple\nExecStart={} run\nRestart=always\nRestartSec=5\n{tuning}\n[Install]\nWantedBy=multi-user.target\n",
        bin.display()
    )
}

/// Keep the unit file current (after a self-update) and intact, and the
/// service enabled. Returns tamper events for what someone else changed.
#[cfg(target_os = "linux")]
pub fn check_integrity() -> Vec<TamperReport> {
    let mut out = vec![];
    let tampered = restore_definition(UNIT_PATH, &unit_text(&install_path(), Priority::load()));
    once(&mut out, tampered.is_some(), kind::SERVICE_MODIFIED, tampered.unwrap_or_default());
    if installed() {
        let state = sh("systemctl", &["is-enabled", "opendirectory-agent.service"])
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default();
        let off = !state.is_empty() && !state.starts_with("enabled");
        if off {
            let _ = sh("systemctl", &["enable", "opendirectory-agent.service"]);
        }
        once(&mut out, off, kind::SERVICE_DISABLED, format!("The service was {state}; the agent enabled it again"));
    }
    out
}

#[cfg(target_os = "linux")]
pub fn installed() -> bool {
    std::path::Path::new(UNIT_PATH).exists()
}

#[cfg(target_os = "linux")]
pub fn install(p: Priority) -> Result<()> {
    require_root()?;
    let bin = copy_self()?;
    p.save()?;
    std::fs::write(UNIT_PATH, unit_text(&bin, p))?;
    sh("systemctl", &["daemon-reload"])?;
    let o = sh("systemctl", &["enable", "--now", "opendirectory-agent.service"])?;
    if !o.status.success() {
        bail!("systemctl enable failed: {}", String::from_utf8_lossy(&o.stderr));
    }
    let _ = sh("systemctl", &["restart", "opendirectory-agent.service"]);
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn uninstall() -> Result<()> {
    require_root()?;
    let _ = std::fs::remove_file(definition_hash_path());
    let _ = sh("systemctl", &["disable", "--now", "opendirectory-agent.service"]);
    let _ = std::fs::remove_file(UNIT_PATH);
    let _ = sh("systemctl", &["daemon-reload"]);
    let _ = std::fs::remove_file(install_path());
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn status() -> String {
    sh("systemctl", &["is-active", "opendirectory-agent.service"])
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|_| "unknown".into())
}

// ---------------------------------------------------------------- macOS
#[cfg(target_os = "macos")]
const PLIST_PATH: &str = "/Library/LaunchDaemons/dev.opendirectory.agent.plist";

#[cfg(target_os = "macos")]
fn plist_text(bin: &std::path::Path, p: Priority) -> String {
    // Background: launchd throttles CPU and disk I/O when the Mac is busy.
    let tuning = match p {
        Priority::Low => "  <key>ProcessType</key><string>Background</string>\n  <key>LowPriorityIO</key><true/>\n  <key>Nice</key><integer>10</integer>\n",
        Priority::Normal => "",
    };
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>dev.opendirectory.agent</string>
  <key>ProgramArguments</key><array><string>{}</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>/Library/Logs/OpenDirectory/agent.log</string>
  <key>StandardErrorPath</key><string>/Library/Logs/OpenDirectory/agent.log</string>
{tuning}</dict>
</plist>
"#,
        bin.display()
    )
}

/// Keep the launchd definition current (after a self-update) and intact,
/// and the daemon enabled. New settings apply the next time launchd loads it.
#[cfg(target_os = "macos")]
pub fn check_integrity() -> Vec<TamperReport> {
    let mut out = vec![];
    let tampered = restore_definition(PLIST_PATH, &plist_text(&install_path(), Priority::load()));
    once(&mut out, tampered.is_some(), kind::SERVICE_MODIFIED, tampered.unwrap_or_default());
    if installed() {
        // `launchctl disable` survives reboots and stops launchd from starting it.
        let disabled = sh("launchctl", &["print-disabled", "system"])
            .map(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .lines()
                    .any(|l| l.contains("\"dev.opendirectory.agent\"") && (l.contains("=> disabled") || l.contains("=> true")))
            })
            .unwrap_or(false);
        if disabled {
            let _ = sh("launchctl", &["enable", "system/dev.opendirectory.agent"]);
        }
        once(&mut out, disabled, kind::SERVICE_DISABLED, "The launchd daemon was disabled; the agent enabled it again".into());
    }
    out
}

#[cfg(target_os = "macos")]
pub fn installed() -> bool {
    std::path::Path::new(PLIST_PATH).exists()
}

#[cfg(target_os = "macos")]
pub fn install(p: Priority) -> Result<()> {
    require_root()?;
    let bin = copy_self()?;
    p.save()?;
    std::fs::create_dir_all("/Library/Logs/OpenDirectory")?;
    let plist = plist_text(&bin, p);
    let _ = sh("launchctl", &["bootout", "system", PLIST_PATH]);
    std::fs::write(PLIST_PATH, plist)?;
    let o = sh("launchctl", &["bootstrap", "system", PLIST_PATH])?;
    if !o.status.success() {
        bail!("launchctl bootstrap failed: {}", String::from_utf8_lossy(&o.stderr));
    }
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn uninstall() -> Result<()> {
    require_root()?;
    let _ = std::fs::remove_file(definition_hash_path());
    let _ = sh("launchctl", &["bootout", "system", PLIST_PATH]);
    let _ = std::fs::remove_file(PLIST_PATH);
    let _ = std::fs::remove_file(install_path());
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn status() -> String {
    match sh("launchctl", &["print", "system/dev.opendirectory.agent"]) {
        Ok(o) if o.status.success() => {
            let s = String::from_utf8_lossy(&o.stdout);
            if s.contains("state = running") {
                "active".into()
            } else {
                "loaded".into()
            }
        }
        _ => "not installed".into(),
    }
}

// ---------------------------------------------------------------- Windows
/// Keep the service set to start automatically, with restart on failure.
#[cfg(windows)]
pub fn check_integrity() -> Vec<TamperReport> {
    let mut out = vec![];
    if !installed() {
        return out;
    }
    let config = sh("sc.exe", &["qc", SERVICE_NAME]).map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
    let start = config.lines().find(|l| l.contains("START_TYPE")).map(|l| l.trim().to_string()).unwrap_or_default();
    let off = start.contains("DISABLED") || start.contains("DEMAND_START");
    if off {
        let _ = sh("sc.exe", &["config", SERVICE_NAME, "start=", "auto"]);
        set_recovery();
    }
    once(
        &mut out,
        off,
        kind::SERVICE_DISABLED,
        format!("The service's startup type was changed ({start}); the agent set it back to Automatic"),
    );
    out
}

#[cfg(windows)]
pub fn installed() -> bool {
    use windows_service::service::ServiceAccess;
    use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};
    ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)
        .and_then(|m| m.open_service(SERVICE_NAME, ServiceAccess::QUERY_STATUS))
        .is_ok()
}

/// Restart the agent whenever it stops unexpectedly, including when it
/// exits with an error rather than crashing.
#[cfg(windows)]
fn set_recovery() {
    let _ = sh("sc.exe", &["failure", SERVICE_NAME, "reset=", "86400", "actions=", "restart/5000/restart/5000/restart/30000"]);
    let _ = sh("sc.exe", &["failureflag", SERVICE_NAME, "1"]);
}

#[cfg(windows)]
pub fn install(p: Priority) -> Result<()> {
    use std::ffi::OsString;
    use windows_service::service::{ServiceAccess, ServiceErrorControl, ServiceInfo, ServiceStartType, ServiceType};
    use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};

    let bin = copy_self()?;
    p.save()?;
    let mgr = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT | ServiceManagerAccess::CREATE_SERVICE)
        .context("Open the Service Control Manager (run this from an elevated prompt)")?;
    if let Ok(existing) = mgr.open_service(SERVICE_NAME, ServiceAccess::STOP | ServiceAccess::DELETE | ServiceAccess::QUERY_STATUS) {
        let _ = existing.stop();
        std::thread::sleep(std::time::Duration::from_secs(2));
        existing.delete()?;
        drop(existing);
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
    let info = ServiceInfo {
        name: OsString::from(SERVICE_NAME),
        display_name: OsString::from(DISPLAY_NAME),
        service_type: ServiceType::OWN_PROCESS,
        start_type: ServiceStartType::AutoStart,
        error_control: ServiceErrorControl::Normal,
        executable_path: bin,
        launch_arguments: vec![OsString::from("service")],
        dependencies: vec![],
        account_name: None, // LocalSystem
        account_password: None,
    };
    let svc = mgr.create_service(&info, ServiceAccess::CHANGE_CONFIG | ServiceAccess::START)?;
    svc.set_description("Keeps this computer managed by OpenDirectory: inventory, Group Policy, sign-in accounts and remote scripts.")?;
    // Restart automatically if the agent ever exits unexpectedly.
    set_recovery();
    svc.start::<&str>(&[])?;
    Ok(())
}

#[cfg(windows)]
pub fn uninstall() -> Result<()> {
    use windows_service::service::ServiceAccess;
    use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};
    let mgr = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT)?;
    if let Ok(svc) = mgr.open_service(SERVICE_NAME, ServiceAccess::STOP | ServiceAccess::DELETE) {
        let _ = svc.stop();
        std::thread::sleep(std::time::Duration::from_secs(2));
        svc.delete()?;
    }
    Ok(())
}

#[cfg(windows)]
pub fn status() -> String {
    use windows_service::service::{ServiceAccess, ServiceState};
    use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};
    let Ok(mgr) = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT) else { return "unknown".into() };
    match mgr.open_service(SERVICE_NAME, ServiceAccess::QUERY_STATUS).and_then(|s| s.query_status()) {
        Ok(st) if st.current_state == ServiceState::Running => "active".into(),
        Ok(st) => format!("{:?}", st.current_state).to_lowercase(),
        Err(_) => "not installed".into(),
    }
}

/// Entry point when started by the Windows Service Control Manager.
#[cfg(windows)]
pub mod win {
    use std::ffi::OsString;
    use std::sync::{Arc, OnceLock};
    use std::time::Duration;

    use anyhow::Result;
    use tokio::sync::watch;
    use windows_service::service::{ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus, ServiceType};
    use windows_service::service_control_handler::{self, ServiceControlHandlerResult, ServiceStatusHandle};
    use windows_service::{define_windows_service, service_dispatcher};

    use super::SERVICE_NAME;

    define_windows_service!(ffi_service_main, service_main);

    pub fn run_dispatcher() -> Result<()> {
        service_dispatcher::start(SERVICE_NAME, ffi_service_main)?;
        Ok(())
    }

    fn service_main(_args: Vec<OsString>) {
        if let Err(e) = run_service() {
            tracing::error!("service failed: {e:#}");
        }
    }

    fn run_service() -> Result<()> {
        let (tx, rx) = watch::channel(false);
        let set = |state: ServiceState, accept: ServiceControlAccept, wait: Duration| ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: state,
            controls_accepted: accept,
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: wait,
            process_id: None,
        };
        // Finishing what it's doing can take a while. Without "stopping",
        // Windows and PowerShell report after 2 seconds that it didn't stop.
        let handle: Arc<OnceLock<ServiceStatusHandle>> = Arc::default();
        let stopping = {
            let handle = handle.clone();
            move || {
                if let Some(h) = handle.get() {
                    let _ = h.set_service_status(set(ServiceState::StopPending, ServiceControlAccept::empty(), Duration::from_secs(60)));
                }
            }
        };
        let handler = move |event| match event {
            ServiceControl::Shutdown => {
                super::set_shutting_down();
                stopping();
                let _ = tx.send(true);
                ServiceControlHandlerResult::NoError
            }
            ServiceControl::Stop => {
                stopping();
                let _ = tx.send(true);
                ServiceControlHandlerResult::NoError
            }
            ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
            _ => ServiceControlHandlerResult::NotImplemented,
        };
        let status = service_control_handler::register(SERVICE_NAME, handler)?;
        let _ = handle.set(status);
        status.set_service_status(set(
            ServiceState::Running,
            ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN,
            Duration::ZERO,
        ))?;
        crate::service::apply_priority(crate::service::Priority::load());
        let rt = crate::runtime()?;
        let restart = rt.block_on(crate::agent::run(rx)).unwrap_or_else(|e| {
            tracing::error!("{e:#}");
            true
        });
        if restart {
            // Exit without reporting "stopped" so the recovery actions restart us.
            std::process::exit(1);
        }
        status.set_service_status(set(ServiceState::Stopped, ServiceControlAccept::empty(), Duration::ZERO))?;
        Ok(())
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn check_integrity() -> Vec<TamperReport> {
    vec![]
}
#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn installed() -> bool {
    false
}
#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn install(_p: Priority) -> Result<()> {
    bail!("Installing as a service isn't supported on this OS yet; use `opendirectory-agent run`")
}
#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn uninstall() -> Result<()> {
    Ok(())
}
#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn status() -> String {
    "unsupported".into()
}
