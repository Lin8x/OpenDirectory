//! In-app updates for the Admin Center, for every way it can be installed.
//!
//! The app first works out how it was installed ([`detect`]), then updates
//! the way that install method expects:
//!
//! | Installed with                         | How "Update now" works                                         |
//! | -------------------------------------- | -------------------------------------------------------------- |
//! | .msi, setup .exe, .dmg, AppImage, .deb, .rpm, Homebrew cask, winget | Tauri's updater: downloads the signed bundle, checks its minisign signature, installs (PolicyKit prompt for .deb/.rpm) and relaunches |
//! | Portable .zip (Windows), tarball (Linux) | Downloads the new archive, checks it against the signed `SHA256SUMS`, swaps the binary and relaunches |
//! | Arch package from the release          | Same checks, then `pkexec pacman -U` |
//! | Scoop, Chocolatey                      | Quits, runs `scoop update` / `choco upgrade` (elevated), reopens |
//! | AUR, Nix                               | Opens a terminal with the AUR helper / `nix profile upgrade` |
//! | Flatpak                                | The Flatpak portal's update monitor, then restarts into the new version |
//! | Snap                                   | Opens the app's page in the software store (snaps also refresh on their own) |
//!
//! Every download is verified before anything is installed: Tauri bundles by
//! their own minisign signatures, everything else through `SHA256SUMS`, whose
//! minisign signature (`SHA256SUMS.sig`) is checked against the same key built
//! into the app. Nothing identifying is sent with update checks.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::UpdaterExt;
use tokio::sync::Mutex;

use od_core::release::{RELEASE_KEY_FINGERPRINT, REPO, UPDATE_KEY_ID};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Method {
    /// Tauri's own updater (installers, AppImage, .deb, .rpm, Homebrew cask).
    Bundle,
    WindowsPortable,
    LinuxTarball,
    Pacman,
    Aur,
    Nix,
    Flatpak,
    Snap,
    Scoop,
    Chocolatey,
    /// Built from source: update with git.
    Source,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallInfo {
    pub method: Method,
    /// "Windows Installer (.msi)", "Flatpak", ...
    pub label: String,
    /// What "Update now" will do, in a sentence.
    pub how: String,
    /// The equivalent command, for people who prefer to run it themselves.
    pub command: Option<String>,
    pub update_key_id: &'static str,
    pub release_key_fingerprint: &'static str,
    /// Whether this build is code-signed by the OS vendor (Apple, Microsoft).
    pub os_code_signed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateMeta {
    pub version: String,
    pub current: String,
    pub notes: Option<String>,
    pub date: Option<String>,
    /// True once the update is downloaded and verified, waiting to install.
    pub downloaded: bool,
}

#[derive(Clone, Serialize)]
#[serde(tag = "event", content = "data", rename_all = "snake_case")]
pub enum Progress {
    /// Bytes so far and the total, when known.
    Downloading {
        done: u64,
        total: Option<u64>,
    },
    Verifying,
    Installing,
    /// A line of output from a package manager.
    Log {
        line: String,
    },
    Done {
        restart: bool,
        message: Option<String>,
    },
}

#[derive(Default)]
pub struct Updates {
    pending: Mutex<Option<Pending>>,
}

struct Pending {
    update: Option<tauri_plugin_updater::Update>,
    bytes: Option<Vec<u8>>,
    meta: UpdateMeta,
}

// ------------------------------------------------------------ detection

fn exe() -> PathBuf {
    std::env::current_exe().ok().and_then(|p| p.canonicalize().ok()).unwrap_or_default()
}

fn has(cmd: &str) -> bool {
    which(cmd).is_some()
}

fn which(cmd: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).find_map(|d| {
        let p = d.join(cmd);
        if p.is_file() {
            return Some(p);
        }
        if cfg!(windows) {
            for ext in ["exe", "cmd", "bat", "ps1"] {
                let p = d.join(format!("{cmd}.{ext}"));
                if p.is_file() {
                    return Some(p);
                }
            }
        }
        None
    })
}

fn output(cmd: &str, args: &[&str]) -> Option<String> {
    let o = std::process::Command::new(cmd).args(args).output().ok()?;
    o.status.success().then(|| String::from_utf8_lossy(&o.stdout).trim().to_string())
}

pub fn detect() -> InstallInfo {
    let exe = exe();
    let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    let path = exe.to_string_lossy().to_lowercase().replace('\\', "/");
    let (method, label) = if std::env::var_os("FLATPAK_ID").is_some() || Path::new("/.flatpak-info").exists() {
        (Method::Flatpak, "Flatpak".to_string())
    } else if std::env::var_os("SNAP").is_some() {
        (Method::Snap, "Snap".to_string())
    } else if std::env::var_os("APPIMAGE").is_some() {
        (Method::Bundle, "AppImage".to_string())
    } else if path.starts_with("/nix/store/") {
        (Method::Nix, "Nix".to_string())
    } else if path.contains("/scoop/apps/") {
        (Method::Scoop, "Scoop".to_string())
    } else if dir.join(".portable").exists() {
        (Method::WindowsPortable, "Portable .zip".to_string())
    } else if dir.join(".tarball").exists() {
        (Method::LinuxTarball, "Tarball (.tar.gz)".to_string())
    } else if cfg!(windows) && chocolatey_installed() {
        (Method::Chocolatey, "Chocolatey".to_string())
    } else if cfg!(target_os = "linux") && has("pacman") && output("pacman", &["-Qqo", &exe.to_string_lossy()]).is_some() {
        let owner = output("pacman", &["-Qqo", &exe.to_string_lossy()]).unwrap_or_default();
        if owner.ends_with("-bin") || owner.ends_with("-git") {
            (Method::Aur, format!("AUR ({owner})"))
        } else {
            (Method::Pacman, "Arch Linux package".to_string())
        }
    } else {
        bundle_method()
    };
    let (how, command) = describe(method);
    InstallInfo {
        method,
        label,
        how,
        command,
        update_key_id: UPDATE_KEY_ID,
        release_key_fingerprint: RELEASE_KEY_FINGERPRINT,
        os_code_signed: false,
    }
}

fn chocolatey_installed() -> bool {
    let root = std::env::var_os("ChocolateyInstall").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\ProgramData\chocolatey"));
    root.join("lib").join("opendirectory").exists()
}

fn bundle_method() -> (Method, String) {
    use tauri::utils::config::BundleType;
    match tauri::utils::platform::bundle_type() {
        Some(BundleType::Msi) => (Method::Bundle, "Windows Installer (.msi)".into()),
        Some(BundleType::Nsis) => (Method::Bundle, "Setup (.exe)".into()),
        Some(BundleType::App) | Some(BundleType::Dmg) => {
            let brew = has("brew") && output("brew", &["list", "--cask", "opendirectory"]).is_some();
            (Method::Bundle, if brew { "Homebrew cask".into() } else { "Disk image (.dmg)".into() })
        }
        Some(BundleType::AppImage) => (Method::Bundle, "AppImage".into()),
        Some(BundleType::Deb) => (Method::Bundle, "Debian package (.deb)".into()),
        Some(BundleType::Rpm) => (Method::Bundle, "RPM package (.rpm)".into()),
        _ => (Method::Source, "Built from source".into()),
    }
}

fn describe(m: Method) -> (String, Option<String>) {
    let s = |a: &str, b: Option<&str>| (a.to_string(), b.map(str::to_string));
    match m {
        Method::Bundle => s("Downloads the signed update, checks its signature, installs it and restarts the app.", None),
        Method::WindowsPortable | Method::LinuxTarball => {
            s("Downloads the new version, checks it against the signed checksums, replaces this copy and restarts.", None)
        }
        Method::Pacman => s(
            "Downloads the new package, checks it against the signed checksums, and installs it with pacman (asks for your password).",
            None,
        ),
        Method::Aur => s("Opens a terminal that updates the package with your AUR helper.", Some("yay -S opendirectory-admin-center-bin")),
        Method::Nix => s("Opens a terminal that upgrades your Nix profile.", Some("nix profile upgrade --all")),
        Method::Flatpak => {
            s("Asks Flatpak to update the app, then restarts into the new version.", Some("flatpak update io.github.lin8x.OpenDirectory"))
        }
        Method::Snap => s(
            "Snaps update on their own several times a day. Update now opens the app in your software store.",
            Some("sudo snap refresh opendirectory-admin-center"),
        ),
        Method::Scoop => s("Closes the app, runs Scoop's update and opens the new version.", Some("scoop update opendirectory")),
        Method::Chocolatey => s(
            "Closes the app, runs Chocolatey's upgrade (asks for administrator approval) and opens the new version.",
            Some("choco upgrade opendirectory -y"),
        ),
        Method::Source => {
            s("This copy was built from source. Pull the latest code and rebuild it.", Some("git pull && ./scripts/build.sh admin-center"))
        }
    }
}

// ------------------------------------------------------------ checking

/// `latest.json` for the channel: stable is GitHub's latest release, beta is
/// the rolling `beta-channel` release (newest of beta and stable).
fn manifest_url(channel: &str) -> String {
    match channel {
        "beta" => format!("https://github.com/{REPO}/releases/download/beta-channel/latest.json"),
        _ => format!("https://github.com/{REPO}/releases/latest/download/latest.json"),
    }
}

fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("OpenDirectory-AdminCenter/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_install_info() -> InstallInfo {
    detect()
}

#[tauri::command]
pub async fn update_check(app: AppHandle, state: State<'_, Arc<Updates>>, channel: String) -> Result<Option<UpdateMeta>, String> {
    let current = app.package_info().version.to_string();
    let info = detect();
    let url: tauri::Url = manifest_url(&channel).parse().map_err(|e: url::ParseError| e.to_string())?;
    if info.method == Method::Bundle {
        let updater = app.updater_builder().endpoints(vec![url]).map_err(|e| e.to_string())?.build().map_err(|e| e.to_string())?;
        let Some(u) = updater.check().await.map_err(|e| e.to_string())? else {
            *state.pending.lock().await = None;
            return Ok(None);
        };
        let meta = UpdateMeta {
            version: u.version.clone(),
            current,
            notes: u.body.clone(),
            date: u.date.map(|d| d.to_string()),
            downloaded: false,
        };
        *state.pending.lock().await = Some(Pending { update: Some(u), bytes: None, meta: meta.clone() });
        return Ok(Some(meta));
    }
    // Every other method reads the same manifest for the version and notes.
    let m: serde_json::Value = http()?
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let version = m["version"].as_str().unwrap_or_default().trim_start_matches('v').to_string();
    if version.is_empty() || !od_core::release::is_newer(&version, &current) {
        *state.pending.lock().await = None;
        return Ok(None);
    }
    let meta = UpdateMeta {
        version,
        current,
        notes: m["notes"].as_str().map(str::to_string),
        date: m["pub_date"].as_str().map(str::to_string),
        downloaded: false,
    };
    *state.pending.lock().await = Some(Pending { update: None, bytes: None, meta: meta.clone() });
    Ok(Some(meta))
}

/// Downloads and verifies the pending update without installing it, for
/// "download automatically, then ask before installing".
#[tauri::command]
pub async fn update_download(state: State<'_, Arc<Updates>>, on_progress: Channel<Progress>) -> Result<UpdateMeta, String> {
    let mut guard = state.pending.lock().await;
    let p = guard.as_mut().ok_or("Check for updates first.")?;
    if let (Some(u), None) = (&p.update, &p.bytes) {
        let mut done = 0u64;
        let bytes = u
            .download(
                |chunk, total| {
                    done += chunk as u64;
                    let _ = on_progress.send(Progress::Downloading { done, total });
                },
                || {
                    let _ = on_progress.send(Progress::Verifying);
                },
            )
            .await
            .map_err(|e| e.to_string())?;
        p.bytes = Some(bytes);
        p.meta.downloaded = true;
    }
    Ok(p.meta.clone())
}

#[tauri::command]
pub async fn update_install(app: AppHandle, state: State<'_, Arc<Updates>>, on_progress: Channel<Progress>) -> Result<(), String> {
    let mut guard = state.pending.lock().await;
    let p = guard.as_mut().ok_or("Check for updates first.")?;
    let version = p.meta.version.clone();
    let send = |e: Progress| {
        let _ = on_progress.send(e);
    };
    before_install(&app).await;
    match detect().method {
        Method::Bundle => {
            let u = p.update.as_ref().ok_or("No update bundle for this install.")?;
            let bytes = match p.bytes.take() {
                Some(b) => b,
                None => {
                    let mut done = 0u64;
                    u.download(
                        |chunk, total| {
                            done += chunk as u64;
                            send(Progress::Downloading { done, total });
                        },
                        || send(Progress::Verifying),
                    )
                    .await
                    .map_err(|e| e.to_string())?
                }
            };
            send(Progress::Installing);
            u.install(bytes).map_err(|e| e.to_string())?;
            send(Progress::Done { restart: true, message: None });
            Ok(())
        }
        Method::WindowsPortable => {
            let asset = "OpenDirectory-AdminCenter-windows-x64-portable.zip";
            let data = fetch_verified(&version, asset, &send).await?;
            send(Progress::Installing);
            let exe = exe();
            let new_exe = extract_zip_file(&data, "OpenDirectory Admin Center.exe")?;
            replace_running_binary(&exe, &new_exe)?;
            send(Progress::Done { restart: true, message: None });
            Ok(())
        }
        Method::LinuxTarball => {
            let asset = "OpenDirectory-AdminCenter-linux-x86_64.tar.gz";
            let data = fetch_verified(&version, asset, &send).await?;
            send(Progress::Installing);
            let new_exe = extract_tar_file(&data, "opendirectory-admin-center/opendirectory-admin-center")?;
            replace_running_binary(&exe(), &new_exe)?;
            send(Progress::Done { restart: true, message: None });
            Ok(())
        }
        Method::Pacman => {
            let asset = "OpenDirectory-AdminCenter-linux-x86_64.pkg.tar.zst";
            let data = fetch_verified(&version, asset, &send).await?;
            let file = std::env::temp_dir().join(asset);
            std::fs::write(&file, data).map_err(|e| e.to_string())?;
            send(Progress::Installing);
            run_logged("pkexec", &["pacman", "-U", "--noconfirm", &file.to_string_lossy()], &send).await?;
            let _ = std::fs::remove_file(&file);
            send(Progress::Done { restart: true, message: None });
            Ok(())
        }
        Method::Flatpak => {
            #[cfg(target_os = "linux")]
            {
                flatpak::update(&send).await?;
                send(Progress::Done { restart: false, message: None });
                flatpak::restart().await?;
                app.exit(0);
                Ok(())
            }
            #[cfg(not(target_os = "linux"))]
            Err("Flatpak is Linux only.".into())
        }
        Method::Snap => {
            open_url(&app, "snap://opendirectory-admin-center")?;
            send(Progress::Done {
                restart: false,
                message: Some("Opened the software store. Snaps also update on their own within a few hours.".into()),
            });
            Ok(())
        }
        Method::Aur => {
            let helper = ["yay", "paru"].into_iter().find(|h| has(h));
            let cmd = match helper {
                Some(h) => format!("{h} -S opendirectory-admin-center-bin"),
                None => {
                    "git clone https://aur.archlinux.org/opendirectory-admin-center-bin.git /tmp/od-aur && cd /tmp/od-aur && makepkg -si"
                        .into()
                }
            };
            open_terminal(&cmd)?;
            send(Progress::Done { restart: false, message: Some("Finish the update in the terminal, then reopen the app.".into()) });
            Ok(())
        }
        Method::Nix => {
            open_terminal("nix profile upgrade --all")?;
            send(Progress::Done {
                restart: false,
                message: Some("Finish the update in the terminal. On NixOS, update the flake input and rebuild instead.".into()),
            });
            Ok(())
        }
        Method::Scoop | Method::Chocolatey => {
            #[cfg(windows)]
            {
                let elevated = detect().method == Method::Chocolatey;
                let cmd = if elevated { "choco upgrade opendirectory -y" } else { "scoop update opendirectory" };
                after_exit_windows(cmd, elevated)?;
                send(Progress::Done { restart: false, message: None });
                app.exit(0);
                Ok(())
            }
            #[cfg(not(windows))]
            Err("Scoop and Chocolatey are Windows only.".into())
        }
        Method::Source => Err("This copy was built from source. Pull the latest code and rebuild it.".into()),
    }
}

/// Before installing: snapshot the built-in directory's database, so a
/// failed update can be rolled back (the server also snapshots on its own
/// when it sees a new version).
async fn before_install(app: &AppHandle) {
    let Ok(dir) = app.path().app_data_dir() else { return };
    let server = dir.join("server");
    let db = server.join("directory.db");
    if db.exists() {
        let name = format!("directory-{}.db", app.package_info().version);
        if let Err(e) = od_server::db::snapshot_file(&db, &server.join("pre-update").join(name)) {
            tracing::warn!("couldn't snapshot the directory before updating: {e:#}");
        }
    }
}

#[tauri::command]
pub fn update_restart(app: AppHandle) {
    app.restart();
}

// ------------------------------------------------------------ verified downloads

async fn fetch(url: &str) -> Result<Vec<u8>, String> {
    let r = http()?.get(url).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| format!("{url}: {e}"))?;
    Ok(r.bytes().await.map_err(|e| e.to_string())?.to_vec())
}

/// Downloads `asset` from release `version` and checks it against the
/// release's `SHA256SUMS`, after checking that file's minisign signature.
async fn fetch_verified(version: &str, asset: &str, send: &impl Fn(Progress)) -> Result<Vec<u8>, String> {
    let base = format!("https://github.com/{REPO}/releases/download/v{version}");
    let sums = fetch(&format!("{base}/SHA256SUMS")).await?;
    let sig = fetch(&format!("{base}/SHA256SUMS.sig")).await?;
    verify_minisign(&sums, &String::from_utf8_lossy(&sig))?;
    let want = od_core::release::checksum_for(&String::from_utf8_lossy(&sums), asset)
        .ok_or_else(|| format!("{asset} isn't listed in SHA256SUMS"))?;

    let client = http()?;
    let mut r =
        client.get(format!("{base}/{asset}")).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
    let total = r.content_length();
    let mut data = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(|e| e.to_string())? {
        data.extend_from_slice(&chunk);
        send(Progress::Downloading { done: data.len() as u64, total });
    }
    send(Progress::Verifying);
    let got = hex(&Sha256::digest(&data));
    if got != want {
        return Err(format!("The download doesn't match the signed checksum (expected {want}, got {got}). Nothing was installed."));
    }
    Ok(data)
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn verify_minisign(data: &[u8], sig: &str) -> Result<(), String> {
    od_core::release::verify_signature(data, sig).map_err(|e| format!("SHA256SUMS: {e} Nothing was installed."))
}

fn extract_zip_file(zip: &[u8], name: &str) -> Result<Vec<u8>, String> {
    let mut a = zip::ZipArchive::new(std::io::Cursor::new(zip)).map_err(|e| e.to_string())?;
    let mut f = a.by_name(name).map_err(|e| format!("{name} isn't in the archive: {e}"))?;
    let mut out = Vec::new();
    std::io::Read::read_to_end(&mut f, &mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

fn extract_tar_file(tgz: &[u8], name: &str) -> Result<Vec<u8>, String> {
    let mut a = tar::Archive::new(flate2::read::GzDecoder::new(tgz));
    for e in a.entries().map_err(|e| e.to_string())? {
        let mut e = e.map_err(|e| e.to_string())?;
        if e.path().map(|p| p.to_string_lossy() == name).unwrap_or(false) {
            let mut out = Vec::new();
            std::io::Read::read_to_end(&mut e, &mut out).map_err(|e| e.to_string())?;
            return Ok(out);
        }
    }
    Err(format!("{name} isn't in the archive"))
}

/// Replaces the running executable. The old copy is kept as `<exe>.old`
/// until the next start, so a failed swap is put back.
fn replace_running_binary(exe: &Path, new: &[u8]) -> Result<(), String> {
    let old = exe.with_extension("old");
    let tmp = exe.with_extension("new");
    std::fs::write(&tmp, new).map_err(|e| format!("Couldn't write the update next to the app ({e}). Is the folder writable?"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755));
    }
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old).map_err(|e| e.to_string())?;
    if let Err(e) = std::fs::rename(&tmp, exe) {
        let _ = std::fs::rename(&old, exe);
        return Err(format!("Couldn't replace the app: {e}. The current version was kept."));
    }
    Ok(())
}

/// Removes `<exe>.old` left by a previous self-update.
pub fn cleanup_old_binary() {
    let _ = std::fs::remove_file(exe().with_extension("old"));
}

async fn run_logged(cmd: &str, args: &[&str], send: &impl Fn(Progress)) -> Result<(), String> {
    use tokio::io::{AsyncBufReadExt, BufReader};
    let mut child = tokio::process::Command::new(cmd)
        .args(args)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("Couldn't run {cmd}: {e}"))?;
    let mut out = BufReader::new(child.stdout.take().unwrap()).lines();
    let mut err = BufReader::new(child.stderr.take().unwrap()).lines();
    loop {
        tokio::select! {
            l = out.next_line() => match l { Ok(Some(line)) => send(Progress::Log { line }), _ => break },
            l = err.next_line() => if let Ok(Some(line)) = l { send(Progress::Log { line }) },
        }
    }
    let st = child.wait().await.map_err(|e| e.to_string())?;
    if st.success() {
        Ok(())
    } else {
        Err(format!("{cmd} exited with {st}. Nothing was changed if you cancelled the password prompt."))
    }
}

fn open_url(app: &AppHandle, url: &str) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Runs `cmd` in a new terminal window that stays open at the end.
fn open_terminal(cmd: &str) -> Result<(), String> {
    let script = format!("{cmd}; echo; echo 'Done. You can close this window and reopen the Admin Center.'; read -r _");
    let candidates: [(&str, &[&str]); 7] = [
        ("x-terminal-emulator", &["-e", "sh", "-c"]),
        ("konsole", &["-e", "sh", "-c"]),
        ("gnome-terminal", &["--", "sh", "-c"]),
        ("xfce4-terminal", &["-x", "sh", "-c"]),
        ("kitty", &["sh", "-c"]),
        ("alacritty", &["-e", "sh", "-c"]),
        ("xterm", &["-e", "sh", "-c"]),
    ];
    for (term, args) in candidates {
        if has(term) {
            return std::process::Command::new(term).args(args).arg(&script).spawn().map(|_| ()).map_err(|e| e.to_string());
        }
    }
    Err(format!("No terminal app found. Run this yourself: {cmd}"))
}

#[cfg(windows)]
fn after_exit_windows(cmd: &str, elevated: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let pid = std::process::id();
    let exe = exe();
    let run = if elevated {
        let (prog, args) = cmd.split_once(' ').unwrap_or((cmd, ""));
        format!("Start-Process -FilePath '{prog}' -ArgumentList '{args}' -Verb RunAs -Wait")
    } else {
        cmd.to_string()
    };
    let script = format!(
        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; {run}; Start-Process -FilePath '{}'",
        exe.display().to_string().replace('\'', "''")
    );
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "linux")]
mod flatpak {
    //! The Flatpak portal's self-update API (org.freedesktop.portal.Flatpak).
    use std::collections::HashMap;

    use futures_util::StreamExt;
    use zbus::zvariant::{OwnedObjectPath, OwnedValue, Value};

    use super::Progress;

    const DEST: &str = "org.freedesktop.portal.Flatpak";
    const PATH: &str = "/org/freedesktop/portal/Flatpak";

    pub async fn update(send: &impl Fn(Progress)) -> Result<(), String> {
        let e = |e: zbus::Error| format!("Flatpak portal: {e}");
        let conn = zbus::Connection::session().await.map_err(e)?;
        let portal = zbus::Proxy::new(&conn, DEST, PATH, DEST).await.map_err(e)?;
        let monitor: OwnedObjectPath = portal.call("CreateUpdateMonitor", &(HashMap::<&str, Value>::new(),)).await.map_err(e)?;
        let mon = zbus::Proxy::new(&conn, DEST, monitor.as_str(), "org.freedesktop.portal.Flatpak.UpdateMonitor").await.map_err(e)?;
        let mut progress = mon.receive_signal("Progress").await.map_err(e)?;
        let _: () = mon.call("Update", &("", HashMap::<&str, Value>::new())).await.map_err(e)?;
        send(Progress::Installing);
        while let Some(msg) = progress.next().await {
            let (info,): (HashMap<String, OwnedValue>,) = msg.body().deserialize().map_err(e)?;
            let get_u32 = |k: &str| info.get(k).and_then(|v| u32::try_from(v).ok());
            if let Some(p) = get_u32("progress") {
                send(Progress::Downloading { done: p as u64, total: Some(100) });
            }
            match get_u32("status") {
                Some(1) | Some(2) => return Ok(()), // nothing to do, or done
                Some(3) => {
                    let msg = info.get("error_message").and_then(|v| String::try_from(v.clone()).ok()).unwrap_or_default();
                    return Err(format!("Flatpak couldn't update the app: {msg}"));
                }
                _ => {}
            }
        }
        Err("The Flatpak update stopped before it finished.".into())
    }

    /// Starts the newly installed version (FLATPAK_SPAWN_FLAGS_LATEST_VERSION).
    pub async fn restart() -> Result<(), String> {
        let e = |e: zbus::Error| format!("Flatpak portal: {e}");
        let conn = zbus::Connection::session().await.map_err(e)?;
        let portal = zbus::Proxy::new(&conn, DEST, PATH, DEST).await.map_err(e)?;
        let cwd = b"/\0".to_vec();
        let argv: Vec<Vec<u8>> = vec![b"opendirectory-admin-center\0".to_vec()];
        let fds: HashMap<u32, zbus::zvariant::Fd> = HashMap::new();
        let envs: HashMap<&str, &str> = HashMap::new();
        let opts: HashMap<&str, Value> = HashMap::new();
        let _: u32 = portal.call("Spawn", &(cwd, argv, fds, envs, 2u32, opts)).await.map_err(e)?;
        Ok(())
    }
}
