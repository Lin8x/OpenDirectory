//! The extended policy catalog (0.22): account, hardening, auditing, device,
//! network, update, browser, power and system settings, applied with each
//! OS's native mechanism. `policy_ext::apply` hands anything it doesn't know
//! to this module.

use od_core::policy::Setting;
use od_core::{ComplianceItem, ComplianceState};
#[allow(unused_imports)]
use serde_json::{json, Value};

#[allow(unused_imports)]
use crate::policy_ext::{set_conf_key, set_ini_key};
#[allow(unused_imports)]
use crate::util::{ensure_file, run, which};

fn item(s: &Setting, state: ComplianceState, message: impl Into<String>) -> ComplianceItem {
    ComplianceItem { setting: s.kind().to_string(), state, message: message.into() }
}

#[allow(dead_code)]
fn ok_or_failed(s: &Setting, ok: bool, good: impl Into<String>, err: impl Into<String>) -> ComplianceItem {
    if ok {
        item(s, ComplianceState::Compliant, good)
    } else {
        item(s, ComplianceState::Failed, err)
    }
}

#[allow(dead_code)]
fn not_enforced(s: &Setting) -> ComplianceItem {
    item(s, ComplianceState::Compliant, "Not enforced")
}

// ================================================================= Browsers

/// One browser setting, in each browser's own policy names.
#[allow(dead_code)]
struct Browsers {
    chromium: Vec<(&'static str, Value)>,
    edge: Vec<(&'static str, Value)>,
    firefox: Vec<(&'static str, Value)>,
    message: String,
}

#[allow(dead_code)]
fn browser_policies(s: &Setting) -> Option<Browsers> {
    Some(match s {
        Setting::BrowserHomepage { url } => {
            let home = vec![
                ("HomepageLocation", json!(url)),
                ("HomepageIsNewTabPage", json!(false)),
                ("RestoreOnStartup", json!(4)),
                ("RestoreOnStartupURLs", json!([url])),
            ];
            Browsers {
                chromium: home.clone(),
                edge: home,
                firefox: vec![("Homepage", json!({ "URL": url, "StartPage": "homepage", "Locked": true }))],
                message: format!("Home page {url}"),
            }
        }
        Setting::BrowserPasswordManager { enabled } => Browsers {
            chromium: vec![("PasswordManagerEnabled", json!(enabled))],
            edge: vec![("PasswordManagerEnabled", json!(enabled))],
            firefox: vec![("PasswordManagerEnabled", json!(enabled))],
            message: if *enabled { "Password manager on".into() } else { "Password manager off".into() },
        },
        Setting::BrowserSafeBrowsing { enabled } => Browsers {
            chromium: vec![("SafeBrowsingProtectionLevel", json!(if *enabled { 1 } else { 0 }))],
            edge: vec![("SmartScreenEnabled", json!(enabled))],
            firefox: vec![],
            message: if *enabled { "Safe Browsing / SmartScreen on".into() } else { "Safe Browsing / SmartScreen off".into() },
        },
        Setting::BrowserPrivateBrowsing { allowed } => {
            let v = if *allowed { 0 } else { 1 };
            Browsers {
                chromium: vec![("IncognitoModeAvailability", json!(v))],
                edge: vec![("InPrivateModeAvailability", json!(v))],
                firefox: vec![("DisablePrivateBrowsing", json!(!allowed))],
                message: if *allowed { "Private browsing allowed".into() } else { "Private browsing off".into() },
            }
        }
        Setting::BrowserSync { allowed } => Browsers {
            chromium: vec![("SyncDisabled", json!(!allowed))],
            edge: vec![("SyncDisabled", json!(!allowed))],
            firefox: vec![("DisableFirefoxAccounts", json!(!allowed))],
            message: if *allowed { "Browser sync allowed".into() } else { "Browser sync off".into() },
        },
        _ => return None,
    })
}

/// Set policies in a Firefox `policies.json`, keeping any others. Returns
/// true if the file changed.
#[allow(dead_code)]
fn merge_firefox(path: &std::path::Path, entries: &[(&'static str, Value)]) -> anyhow::Result<bool> {
    if entries.is_empty() {
        return Ok(false);
    }
    let cur = std::fs::read_to_string(path).ok();
    let mut root: Value = match cur.as_deref() {
        Some(t) if !t.trim().is_empty() => {
            serde_json::from_str(t).map_err(|e| anyhow::anyhow!("{} isn't valid JSON: {e}", path.display()))?
        }
        _ => json!({}),
    };
    let obj = root.as_object_mut().ok_or_else(|| anyhow::anyhow!("{} isn't a JSON object", path.display()))?;
    let pol = obj.entry("policies").or_insert_with(|| json!({}));
    let pol = pol.as_object_mut().ok_or_else(|| anyhow::anyhow!("\"policies\" in {} isn't an object", path.display()))?;
    for (k, v) in entries {
        pol.insert(k.to_string(), v.clone());
    }
    let next = serde_json::to_string_pretty(&root)? + "\n";
    if cur.as_deref() == Some(next.as_str()) {
        return Ok(false);
    }
    crate::util::write_file(path, &next)?;
    Ok(true)
}

// ================================================================ Registry

/// A registry value for [`reg_script`].
#[allow(dead_code)]
#[derive(Debug, Clone)]
enum Rv {
    Dword(u32),
    Sz(String),
    /// A list policy: a subkey `name` holding values "1".."n".
    List(Vec<String>),
    Delete,
}

#[allow(dead_code)]
struct RegVal {
    key: String,
    name: String,
    val: Rv,
}

#[allow(dead_code)]
fn rv(key: &str, name: &str, val: Rv) -> RegVal {
    RegVal { key: key.to_string(), name: name.to_string(), val }
}

#[allow(dead_code)]
fn psq(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// A PowerShell script that sets these values only where they differ and
/// prints "changed" or "same".
#[allow(dead_code)]
fn reg_script(vals: &[RegVal]) -> String {
    let mut s = String::from(
        r#"$ErrorActionPreference = 'Stop'
$changed = $false
function S($k, $n, $t, $v) {
  if (-not (Test-Path -LiteralPath $k)) { New-Item -Path $k -Force | Out-Null }
  $c = (Get-ItemProperty -LiteralPath $k -Name $n -ErrorAction SilentlyContinue).$n
  if ($null -eq $c -or "$c" -ne "$v") { New-ItemProperty -LiteralPath $k -Name $n -PropertyType $t -Value $v -Force | Out-Null; $script:changed = $true }
}
function D($k, $n) {
  if ((Test-Path -LiteralPath $k) -and $null -ne (Get-ItemProperty -LiteralPath $k -Name $n -ErrorAction SilentlyContinue)) { Remove-ItemProperty -LiteralPath $k -Name $n -Force; $script:changed = $true }
}
function L($k, [string[]]$v) {
  $c = @()
  if (Test-Path -LiteralPath $k) { $p = Get-ItemProperty -LiteralPath $k; $i = 1; while ($null -ne $p."$i") { $c += [string]$p."$i"; $i++ } }
  if (($c -join "`n") -cne ($v -join "`n")) {
    if (Test-Path -LiteralPath $k) { Remove-Item -LiteralPath $k -Recurse -Force }
    New-Item -Path $k -Force | Out-Null
    for ($i = 0; $i -lt $v.Count; $i++) { New-ItemProperty -LiteralPath $k -Name ([string]($i + 1)) -PropertyType String -Value $v[$i] -Force | Out-Null }
    $script:changed = $true
  }
}
"#,
    );
    for v in vals {
        let key = psq(&v.key.replacen('\\', ":\\", 1));
        let line = match &v.val {
            Rv::Dword(d) => format!("S {key} {} 'DWord' {d}", psq(&v.name)),
            Rv::Sz(t) => format!("S {key} {} 'String' {}", psq(&v.name), psq(t)),
            Rv::List(items) => {
                let sub = psq(&format!("{}\\{}", v.key.replacen('\\', ":\\", 1), v.name));
                let arr: Vec<String> = items.iter().map(|x| psq(x)).collect();
                format!("L {sub} @({})", arr.join(", "))
            }
            Rv::Delete => format!("D {key} {}", psq(&v.name)),
        };
        s.push_str(&line);
        s.push('\n');
    }
    s.push_str("if ($changed) { 'changed' } else { 'same' }\n");
    s
}

/// Turn a JSON policy value into registry values (Chrome/Edge/Firefox ADMX layout).
#[allow(dead_code)]
fn json_to_reg(key: &str, name: &str, v: &Value, out: &mut Vec<RegVal>) {
    match v {
        Value::Bool(b) => out.push(rv(key, name, Rv::Dword(u32::from(*b)))),
        Value::Number(n) => out.push(rv(key, name, Rv::Dword(n.as_u64().unwrap_or(0) as u32))),
        Value::String(t) => out.push(rv(key, name, Rv::Sz(t.clone()))),
        Value::Array(a) => {
            out.push(rv(key, name, Rv::List(a.iter().map(|x| x.as_str().map(str::to_string).unwrap_or_else(|| x.to_string())).collect())))
        }
        Value::Object(o) => {
            let sub = format!("{key}\\{name}");
            for (k, x) in o {
                json_to_reg(&sub, k, x, out);
            }
        }
        Value::Null => out.push(rv(key, name, Rv::Delete)),
    }
}

#[allow(dead_code)]
fn browser_reg_values(b: &Browsers) -> Vec<RegVal> {
    let mut out = Vec::new();
    for (k, v) in &b.chromium {
        json_to_reg(r"HKLM\SOFTWARE\Policies\Google\Chrome", k, v, &mut out);
    }
    for (k, v) in &b.edge {
        json_to_reg(r"HKLM\SOFTWARE\Policies\Microsoft\Edge", k, v, &mut out);
    }
    for (k, v) in &b.firefox {
        json_to_reg(r"HKLM\SOFTWARE\Policies\Mozilla\Firefox", k, v, &mut out);
    }
    out
}

// =============================================================== Time zones

/// IANA time zone → Windows time zone ID (CLDR windowsZones, common zones).
/// A value without a "/" is taken as a Windows ID already.
#[allow(dead_code)]
fn windows_time_zone(zone: &str) -> Option<String> {
    const MAP: &[(&str, &str)] = &[
        ("UTC", "UTC"),
        ("Etc/UTC", "UTC"),
        ("Etc/GMT", "UTC"),
        ("America/New_York", "Eastern Standard Time"),
        ("America/Detroit", "Eastern Standard Time"),
        ("America/Toronto", "Eastern Standard Time"),
        ("America/Chicago", "Central Standard Time"),
        ("America/Winnipeg", "Central Standard Time"),
        ("America/Denver", "Mountain Standard Time"),
        ("America/Edmonton", "Mountain Standard Time"),
        ("America/Phoenix", "US Mountain Standard Time"),
        ("America/Los_Angeles", "Pacific Standard Time"),
        ("America/Vancouver", "Pacific Standard Time"),
        ("America/Anchorage", "Alaskan Standard Time"),
        ("Pacific/Honolulu", "Hawaiian Standard Time"),
        ("America/Halifax", "Atlantic Standard Time"),
        ("America/St_Johns", "Newfoundland Standard Time"),
        ("America/Puerto_Rico", "SA Western Standard Time"),
        ("America/Mexico_City", "Central Standard Time (Mexico)"),
        ("America/Bogota", "SA Pacific Standard Time"),
        ("America/Lima", "SA Pacific Standard Time"),
        ("America/Caracas", "Venezuela Standard Time"),
        ("America/Santiago", "Pacific SA Standard Time"),
        ("America/Sao_Paulo", "E. South America Standard Time"),
        ("America/Argentina/Buenos_Aires", "Argentina Standard Time"),
        ("Atlantic/Reykjavik", "Greenwich Standard Time"),
        ("Europe/London", "GMT Standard Time"),
        ("Europe/Dublin", "GMT Standard Time"),
        ("Europe/Lisbon", "GMT Standard Time"),
        ("Europe/Paris", "Romance Standard Time"),
        ("Europe/Brussels", "Romance Standard Time"),
        ("Europe/Madrid", "Romance Standard Time"),
        ("Europe/Copenhagen", "Romance Standard Time"),
        ("Europe/Berlin", "W. Europe Standard Time"),
        ("Europe/Amsterdam", "W. Europe Standard Time"),
        ("Europe/Rome", "W. Europe Standard Time"),
        ("Europe/Stockholm", "W. Europe Standard Time"),
        ("Europe/Oslo", "W. Europe Standard Time"),
        ("Europe/Vienna", "W. Europe Standard Time"),
        ("Europe/Zurich", "W. Europe Standard Time"),
        ("Europe/Luxembourg", "W. Europe Standard Time"),
        ("Europe/Warsaw", "Central European Standard Time"),
        ("Europe/Zagreb", "Central European Standard Time"),
        ("Europe/Prague", "Central Europe Standard Time"),
        ("Europe/Budapest", "Central Europe Standard Time"),
        ("Europe/Belgrade", "Central Europe Standard Time"),
        ("Europe/Athens", "GTB Standard Time"),
        ("Europe/Bucharest", "GTB Standard Time"),
        ("Europe/Helsinki", "FLE Standard Time"),
        ("Europe/Kyiv", "FLE Standard Time"),
        ("Europe/Kiev", "FLE Standard Time"),
        ("Europe/Riga", "FLE Standard Time"),
        ("Europe/Vilnius", "FLE Standard Time"),
        ("Europe/Tallinn", "FLE Standard Time"),
        ("Europe/Istanbul", "Turkey Standard Time"),
        ("Europe/Moscow", "Russian Standard Time"),
        ("Africa/Cairo", "Egypt Standard Time"),
        ("Africa/Johannesburg", "South Africa Standard Time"),
        ("Africa/Lagos", "W. Central Africa Standard Time"),
        ("Africa/Nairobi", "E. Africa Standard Time"),
        ("Africa/Casablanca", "Morocco Standard Time"),
        ("Asia/Jerusalem", "Israel Standard Time"),
        ("Asia/Riyadh", "Arab Standard Time"),
        ("Asia/Dubai", "Arabian Standard Time"),
        ("Asia/Tehran", "Iran Standard Time"),
        ("Asia/Karachi", "Pakistan Standard Time"),
        ("Asia/Kolkata", "India Standard Time"),
        ("Asia/Calcutta", "India Standard Time"),
        ("Asia/Kathmandu", "Nepal Standard Time"),
        ("Asia/Dhaka", "Bangladesh Standard Time"),
        ("Asia/Bangkok", "SE Asia Standard Time"),
        ("Asia/Jakarta", "SE Asia Standard Time"),
        ("Asia/Ho_Chi_Minh", "SE Asia Standard Time"),
        ("Asia/Singapore", "Singapore Standard Time"),
        ("Asia/Kuala_Lumpur", "Singapore Standard Time"),
        ("Asia/Manila", "Singapore Standard Time"),
        ("Asia/Shanghai", "China Standard Time"),
        ("Asia/Hong_Kong", "China Standard Time"),
        ("Asia/Taipei", "Taipei Standard Time"),
        ("Asia/Seoul", "Korea Standard Time"),
        ("Asia/Tokyo", "Tokyo Standard Time"),
        ("Australia/Perth", "W. Australia Standard Time"),
        ("Australia/Adelaide", "Cen. Australia Standard Time"),
        ("Australia/Darwin", "AUS Central Standard Time"),
        ("Australia/Brisbane", "E. Australia Standard Time"),
        ("Australia/Sydney", "AUS Eastern Standard Time"),
        ("Australia/Melbourne", "AUS Eastern Standard Time"),
        ("Australia/Hobart", "Tasmania Standard Time"),
        ("Pacific/Auckland", "New Zealand Standard Time"),
    ];
    let z = zone.trim();
    if let Some((_, w)) = MAP.iter().find(|(i, _)| i.eq_ignore_ascii_case(z)) {
        return Some(w.to_string());
    }
    (!z.contains('/') && !z.is_empty()).then(|| z.to_string())
}

/// Split a "host:port" proxy into its parts (port defaults to 8080).
#[allow(dead_code)]
fn split_proxy(server: &str) -> (String, u16) {
    let s = server.trim().trim_start_matches("http://").trim_start_matches("https://").trim_end_matches('/');
    match s.rsplit_once(':') {
        Some((h, p)) if p.parse::<u16>().is_ok() => (h.to_string(), p.parse().unwrap_or(8080)),
        _ => (s.to_string(), 8080),
    }
}

#[allow(dead_code)]
fn bypass_list(bypass: &str) -> Vec<String> {
    bypass.split([',', ';', ' ', '\n']).map(str::trim).filter(|x| !x.is_empty()).map(str::to_string).collect()
}

// ============================================================ Unix (shared)

/// `Defaults timestamp_timeout` in /etc/sudoers.d, checked with visudo first.
#[cfg(unix)]
async fn sudo_timeout(s: &Setting, minutes: u32) -> anyhow::Result<ComplianceItem> {
    use std::os::unix::fs::PermissionsExt;
    use std::path::Path;
    use ComplianceState::*;
    let main = std::fs::read_to_string("/etc/sudoers").unwrap_or_default();
    if main.is_empty() {
        return Ok(item(s, NonCompliant, "sudo isn't installed"));
    }
    if !main.lines().any(|l| l.trim_start().trim_start_matches(['#', '@']).starts_with("includedir")) {
        return Ok(item(s, NonCompliant, "/etc/sudoers doesn't include /etc/sudoers.d"));
    }
    let path = Path::new("/etc/sudoers.d/opendirectory");
    let body = format!("# Managed by OpenDirectory\nDefaults timestamp_timeout={minutes}\n");
    let msg = if minutes == 0 { "sudo asks every time".to_string() } else { format!("sudo remembers the password for {minutes} min") };
    if std::fs::read_to_string(path).map(|c| c == body).unwrap_or(false) {
        return Ok(item(s, Compliant, msg));
    }
    // sudo ignores files in sudoers.d whose names contain a dot.
    let tmp = Path::new("/etc/sudoers.d/.opendirectory.new");
    std::fs::create_dir_all("/etc/sudoers.d")?;
    std::fs::write(tmp, &body)?;
    std::fs::set_permissions(tmp, std::fs::Permissions::from_mode(0o440))?;
    let check = run("visudo", &["-cf", &tmp.to_string_lossy()]).await?;
    if !check.ok() {
        let _ = std::fs::remove_file(tmp);
        return Ok(item(s, Failed, format!("visudo rejected the rule: {}", check.message())));
    }
    std::fs::rename(tmp, path)?;
    Ok(item(s, Applied, msg))
}

/// sshd drop-in: first value wins in sshd, and 00- sorts before distro files.
#[cfg(unix)]
async fn ssh_hardening(s: &Setting, root: bool, passwords: bool) -> anyhow::Result<ComplianceItem> {
    use std::path::Path;
    use ComplianceState::*;
    let main = std::fs::read_to_string("/etc/ssh/sshd_config").unwrap_or_default();
    if main.is_empty() {
        return Ok(item(s, Compliant, "OpenSSH server isn't installed"));
    }
    if !main.lines().any(|l| {
        let t = l.trim_start();
        t.to_ascii_lowercase().starts_with("include") && t.contains("sshd_config.d")
    }) {
        return Ok(item(s, NonCompliant, "sshd_config doesn't include sshd_config.d (OpenSSH 8.2+ needed)"));
    }
    let path = Path::new("/etc/ssh/sshd_config.d/00-opendirectory.conf");
    let mut body = String::from("# Managed by OpenDirectory\n");
    if !root {
        body.push_str("PermitRootLogin no\n");
    }
    if !passwords {
        body.push_str("PasswordAuthentication no\nKbdInteractiveAuthentication no\n");
    }
    let msg = format!(
        "Root sign-in {}, passwords {}",
        if root { "not restricted" } else { "denied" },
        if passwords { "allowed" } else { "denied (keys only)" }
    );
    let old = std::fs::read_to_string(path).ok();
    if old.as_deref() == Some(body.as_str()) {
        return Ok(item(s, Compliant, msg));
    }
    crate::util::write_file(path, &body)?;
    let sshd = if Path::new("/usr/sbin/sshd").exists() { "/usr/sbin/sshd" } else { "sshd" };
    let t = run(sshd, &["-t"]).await?;
    if !t.ok() {
        match old {
            Some(o) => crate::util::write_file(path, &o)?,
            None => std::fs::remove_file(path)?,
        }
        return Ok(item(s, Failed, format!("sshd -t rejected the configuration: {}", t.message())));
    }
    #[cfg(target_os = "linux")]
    {
        if !run("systemctl", &["reload", "ssh"]).await.map(|o| o.ok()).unwrap_or(false) {
            let _ = run("systemctl", &["reload", "sshd"]).await;
        }
    }
    Ok(item(s, Applied, msg))
}

// ==================================================================== Linux

#[cfg(target_os = "linux")]
async fn is_active(unit: &str) -> bool {
    run("systemctl", &["is-active", unit]).await.map(|o| o.stdout.trim() == "active").unwrap_or(false)
}

/// Turn a set of systemd units on or off; the first unit decides "installed".
#[cfg(target_os = "linux")]
async fn linux_units(s: &Setting, units: &[&str], on: bool, label: &str) -> anyhow::Result<ComplianceItem> {
    use crate::policy_ext::{set_service, unit_exists};
    use ComplianceState::*;
    let mut present = Vec::new();
    for u in units {
        if unit_exists(u).await {
            present.push(*u);
        }
    }
    if present.is_empty() {
        return Ok(if on {
            item(s, NonCompliant, format!("{label} isn't installed"))
        } else {
            item(s, Compliant, format!("{label} isn't installed"))
        });
    }
    let mut changed = false;
    let mut ok = true;
    for u in &present {
        let active = is_active(u).await;
        let enabled = run("systemctl", &["is-enabled", u]).await.map(|o| o.stdout.trim() == "enabled").unwrap_or(false);
        if active != on || (enabled != on && !u.ends_with(".path")) {
            ok &= set_service(u, on).await?;
            changed = true;
        }
    }
    let msg = format!("{label} {}", if on { "on" } else { "off" });
    Ok(if !ok {
        item(s, Failed, format!("Couldn't turn {label} {}", if on { "on" } else { "off" }))
    } else if changed {
        item(s, Applied, msg)
    } else {
        item(s, Compliant, msg)
    })
}

/// Remove `key=...` lines from a file. Returns true if changed.
#[cfg(target_os = "linux")]
fn remove_conf_keys(path: &std::path::Path, keys: &[&str]) -> anyhow::Result<bool> {
    let Ok(cur) = std::fs::read_to_string(path) else { return Ok(false) };
    let kept: Vec<&str> =
        cur.lines().filter(|l| !keys.iter().any(|k| l.trim_start().strip_prefix(k).map(|r| r.starts_with('=')).unwrap_or(false))).collect();
    let mut next = kept.join("\n");
    if !next.is_empty() {
        next.push('\n');
    }
    if next == cur {
        return Ok(false);
    }
    crate::util::write_file(path, &next)?;
    Ok(true)
}

/// Samba [global] options, if Samba is installed. None when it isn't.
#[cfg(target_os = "linux")]
async fn samba_global(opts: &[(&str, &str)]) -> anyhow::Result<Option<bool>> {
    let p = std::path::Path::new("/etc/samba/smb.conf");
    if !p.exists() {
        return Ok(None);
    }
    let mut c = false;
    for (k, v) in opts {
        c |= set_ini_key(p, "global", k, v)?;
    }
    if c {
        let _ = run("systemctl", &["reload", "smbd"]).await;
        let _ = run("systemctl", &["reload", "smb"]).await;
    }
    Ok(Some(c))
}

/// KDE Plasma 6 power defaults in /etc/xdg/powerdevilrc, locked with [$i].
#[cfg(target_os = "linux")]
fn kde_power(entries: &[(&str, &str, String)]) -> anyhow::Result<Option<bool>> {
    if !which("plasmashell") && !std::path::Path::new("/usr/share/plasma").exists() {
        return Ok(None);
    }
    let p = std::path::Path::new("/etc/xdg/powerdevilrc");
    let mut c = false;
    for (section, key, value) in entries {
        c |= set_ini_key(p, &format!("{section}][$i"), key, value)?;
    }
    Ok(Some(c))
}

#[cfg(target_os = "linux")]
async fn linux_browsers(s: &Setting, b: Browsers) -> anyhow::Result<ComplianceItem> {
    use std::path::Path;
    use ComplianceState::*;
    let name = format!("opendirectory-{}.json", s.kind());
    let obj = |v: &[(&'static str, Value)]| -> anyhow::Result<String> {
        let m: serde_json::Map<String, Value> = v.iter().map(|(k, x)| (k.to_string(), x.clone())).collect();
        Ok(serde_json::to_string_pretty(&Value::Object(m))? + "\n")
    };
    let mut changed = false;
    if !b.chromium.is_empty() {
        let body = obj(&b.chromium)?;
        let mut dirs = vec!["/etc/opt/chrome/policies/managed", "/etc/chromium/policies/managed"];
        if Path::new("/etc/chromium-browser").exists() {
            dirs.push("/etc/chromium-browser/policies/managed");
        }
        for d in dirs {
            changed |= ensure_file(&Path::new(d).join(&name), &body)?;
        }
    }
    if !b.edge.is_empty() {
        changed |= ensure_file(&Path::new("/etc/opt/edge/policies/managed").join(&name), &obj(&b.edge)?)?;
    }
    changed |= merge_firefox(Path::new("/etc/firefox/policies/policies.json"), &b.firefox)?;
    Ok(item(s, if changed { Applied } else { Compliant }, format!("{} (Chrome, Chromium, Edge, Firefox)", b.message)))
}

#[cfg(target_os = "linux")]
pub async fn apply(s: &Setting) -> anyhow::Result<ComplianceItem> {
    use crate::policy_ext::{dconf_local, unit_exists};
    use std::path::Path;
    use ComplianceState::*;
    let st = |changed: bool| if changed { Applied } else { Compliant };
    if let Some(b) = browser_policies(s) {
        return linux_browsers(s, b).await;
    }
    Ok(match s {
        Setting::PasswordMinAge { days } => {
            let c = set_conf_key(Path::new("/etc/login.defs"), "PASS_MIN_DAYS", "\t", &days.to_string())?;
            item(s, st(c), format!("PASS_MIN_DAYS {days} (applies to new passwords)"))
        }
        Setting::BuiltinAdminAccount { enabled: true } => not_enforced(s),
        Setting::BuiltinAdminAccount { enabled: false } => {
            let o = run("passwd", &["-S", "root"]).await?;
            let status = o.stdout.split_whitespace().nth(1).unwrap_or("").to_string();
            if status.starts_with('L') {
                item(s, Compliant, "root password locked")
            } else {
                let l = run("passwd", &["-l", "root"]).await?;
                if l.ok() {
                    item(s, Applied, "root password locked")
                } else {
                    item(s, Failed, l.message())
                }
            }
        }
        Setting::SudoTimeout { minutes } => sudo_timeout(s, *minutes).await?,
        Setting::NtlmV2Only { enabled: false } => not_enforced(s),
        Setting::NtlmV2Only { enabled: true } => {
            match samba_global(&[("ntlm auth", "ntlmv2-only"), ("client ntlmv2 auth", "yes")]).await? {
                Some(c) => item(s, st(c), "Samba allows NTLMv2 only"),
                None => item(s, Compliant, "Samba isn't installed"),
            }
        }
        Setting::SmbSigning { required: false } => not_enforced(s),
        Setting::SmbSigning { required: true } => {
            match samba_global(&[("server signing", "mandatory"), ("client signing", "required")]).await? {
                Some(c) => item(s, st(c), "Samba requires SMB signing"),
                None => item(s, Compliant, "Samba isn't installed"),
            }
        }
        Setting::ProcessAuditing { enabled } => {
            let p = Path::new("/etc/audit/rules.d/50-opendirectory-exec.rules");
            if !*enabled {
                let c = std::fs::remove_file(p).is_ok();
                if c && which("augenrules") {
                    let _ = run("augenrules", &["--load"]).await;
                }
                return Ok(item(s, st(c), "Not enforced"));
            }
            if !Path::new("/etc/audit/rules.d").exists() {
                return Ok(item(s, NonCompliant, "auditd isn't installed (package auditd or audit)"));
            }
            let mut body = String::from("# Managed by OpenDirectory\n-a always,exit -F arch=b64 -S execve -k od_exec\n");
            if cfg!(target_arch = "x86_64") {
                body.push_str("-a always,exit -F arch=b32 -S execve -k od_exec\n");
            }
            let c = ensure_file(p, &body)?;
            if c && which("augenrules") {
                let o = run("augenrules", &["--load"]).await?;
                if !o.ok() {
                    return Ok(item(s, Failed, format!("augenrules: {}", o.message())));
                }
            }
            item(s, st(c), "auditd logs every execve (key od_exec)")
        }
        Setting::EventLogSize { max_mb } => {
            let c = ensure_file(
                Path::new("/etc/systemd/journald.conf.d/50-opendirectory.conf"),
                &format!("# Managed by OpenDirectory\n[Journal]\nSystemMaxUse={max_mb}M\n"),
            )?;
            if c {
                let _ = run("systemctl", &["restart", "systemd-journald"]).await;
            }
            item(s, st(c), format!("journald keeps up to {max_mb} MB"))
        }
        Setting::FirewallLogging { enabled } => {
            if which("ufw") {
                let cur = run("ufw", &["status", "verbose"]).await?.stdout;
                let on = cur.lines().any(|l| l.starts_with("Logging: on"));
                if on == *enabled {
                    return Ok(item(s, Compliant, format!("ufw logging {}", if on { "on" } else { "off" })));
                }
                let o = run("ufw", &["logging", if *enabled { "low" } else { "off" }]).await?;
                if o.ok() {
                    item(s, Applied, format!("ufw logging {}", if *enabled { "on" } else { "off" }))
                } else {
                    item(s, Failed, o.message())
                }
            } else if which("firewall-cmd") {
                let want = if *enabled { "all" } else { "off" };
                let cur = run("firewall-cmd", &["--get-log-denied"]).await?.stdout;
                if cur.trim() == want {
                    return Ok(item(s, Compliant, format!("firewalld LogDenied={want}")));
                }
                let o = run("firewall-cmd", &[&format!("--set-log-denied={want}")]).await?;
                if o.ok() {
                    item(s, Applied, format!("firewalld LogDenied={want}"))
                } else {
                    item(s, Failed, o.message())
                }
            } else if *enabled {
                item(s, NonCompliant, "Neither ufw nor firewalld is installed")
            } else {
                not_enforced(s)
            }
        }
        Setting::Bluetooth { enabled } => {
            let r = linux_units(s, &["bluetooth.service"], *enabled, "Bluetooth").await?;
            if which("rfkill") {
                let _ = run("rfkill", &[if *enabled { "unblock" } else { "block" }, "bluetooth"]).await;
            }
            r
        }
        Setting::Camera { enabled } => {
            let p = Path::new("/etc/modprobe.d/opendirectory-camera.conf");
            if *enabled {
                item(s, st(std::fs::remove_file(p).is_ok()), "Camera allowed")
            } else {
                let c = ensure_file(p, "# Managed by OpenDirectory\ninstall uvcvideo /bin/false\nblacklist uvcvideo\n")?;
                let _ = run("modprobe", &["-r", "uvcvideo"]).await;
                item(s, st(c), "uvcvideo camera driver blocked")
            }
        }
        Setting::PrinterDriverRestriction { .. } => item(s, Compliant, "CUPS needs admin rights to add printers"),
        Setting::PrintSpooler { enabled } => {
            if *enabled {
                linux_units(s, &["cups.service"], true, "CUPS").await?
            } else {
                linux_units(s, &["cups.service", "cups.socket", "cups.path"], false, "CUPS").await?
            }
        }
        Setting::Netbios { enabled } => {
            let unit = if unit_exists("nmbd.service").await { "nmbd.service" } else { "nmb.service" };
            linux_units(s, &[unit], *enabled, "nmbd").await?
        }
        Setting::Proxy { server, bypass } => {
            let env = Path::new("/etc/environment");
            let keys = ["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "no_proxy", "NO_PROXY"];
            let mut c;
            let gnome;
            if server.trim().is_empty() {
                c = remove_conf_keys(env, &keys)?;
                gnome = dconf_local("50-opendirectory-proxy", "# Managed by OpenDirectory\n[system/proxy]\nmode='none'\n").await?;
            } else {
                let (host, port) = split_proxy(server);
                let url = format!("http://{host}:{port}");
                let nop = bypass_list(bypass).join(",");
                c = false;
                for k in &keys[..4] {
                    c |= set_conf_key(env, k, "=", &format!("\"{url}\""))?;
                }
                for k in &keys[4..] {
                    c |= set_conf_key(env, k, "=", &format!("\"{nop}\""))?;
                }
                let ignore: Vec<String> = bypass_list(bypass).iter().map(|h| format!("'{}'", h.replace('\'', ""))).collect();
                let host = host.replace('\'', "");
                gnome = dconf_local(
                    "50-opendirectory-proxy",
                    &format!(
                        "# Managed by OpenDirectory\n[system/proxy]\nmode='manual'\nignore-hosts=[{}]\n\n[system/proxy/http]\nhost='{host}'\nport={port}\n\n[system/proxy/https]\nhost='{host}'\nport={port}\n",
                        ignore.join(", ")
                    ),
                )
                .await?;
            }
            c |= gnome.unwrap_or(false);
            let msg =
                if server.trim().is_empty() { "Direct connection".to_string() } else { format!("Proxy {} (new sessions)", server.trim()) };
            item(s, st(c), msg)
        }
        Setting::UpdateRestart { automatic, hour } => {
            if which("apt-get") {
                let c = ensure_file(
                    Path::new("/etc/apt/apt.conf.d/52opendirectory-reboot"),
                    &format!(
                        "// Managed by OpenDirectory\nUnattended-Upgrade::Automatic-Reboot \"{automatic}\";\nUnattended-Upgrade::Automatic-Reboot-Time \"{:02}:00\";\n",
                        hour.min(&23)
                    ),
                )?;
                item(
                    s,
                    st(c),
                    if *automatic {
                        format!("unattended-upgrades restarts at {:02}:00 when needed", hour.min(&23))
                    } else {
                        "No automatic restart".into()
                    },
                )
            } else if Path::new("/etc/dnf/automatic.conf").exists() {
                let c = set_ini_key(
                    Path::new("/etc/dnf/automatic.conf"),
                    "commands",
                    "reboot",
                    if *automatic { "when-needed" } else { "never" },
                )?;
                item(
                    s,
                    st(c),
                    if *automatic { "dnf-automatic restarts when needed (on its timer's schedule)" } else { "No automatic restart" },
                )
            } else {
                item(s, Unsupported, "Only unattended-upgrades and dnf-automatic are supported")
            }
        }
        Setting::SleepTimeout { plugged_in_minutes: ac, on_battery_minutes: dc } => {
            let ty = |m: u32| if m == 0 { "'nothing'" } else { "'suspend'" };
            let gnome = dconf_local(
                "50-opendirectory-sleep",
                &format!(
                    "# Managed by OpenDirectory\n[org/gnome/settings-daemon/plugins/power]\nsleep-inactive-ac-timeout=int32 {}\nsleep-inactive-ac-type={}\nsleep-inactive-battery-timeout=int32 {}\nsleep-inactive-battery-type={}\n",
                    ac * 60,
                    ty(*ac),
                    dc * 60,
                    ty(*dc)
                ),
            )
            .await?;
            let act = |m: u32| if m == 0 { "0".to_string() } else { "1".to_string() };
            let kde = kde_power(&[
                ("AC][SuspendAndShutdown", "AutoSuspendAction", act(*ac)),
                ("AC][SuspendAndShutdown", "AutoSuspendIdleTimeoutSec", (ac * 60).to_string()),
                ("Battery][SuspendAndShutdown", "AutoSuspendAction", act(*dc)),
                ("Battery][SuspendAndShutdown", "AutoSuspendIdleTimeoutSec", (dc * 60).to_string()),
            ])?;
            desktop_result(s, gnome, kde, "Sleep timeouts set")
        }
        Setting::DisplayTimeout { plugged_in_minutes: ac, on_battery_minutes: dc } => {
            // GNOME has one blank-screen delay; 40- sorts before the screen lock's 50- file, which wins if both set it.
            let gnome = dconf_local(
                "40-opendirectory-display",
                &format!("# Managed by OpenDirectory\n[org/gnome/desktop/session]\nidle-delay=uint32 {}\n", ac * 60),
            )
            .await?;
            let kde = kde_power(&[
                ("AC][Display", "TurnOffDisplayWhenIdle", (*ac > 0).to_string()),
                ("AC][Display", "TurnOffDisplayIdleTimeoutSec", (ac * 60).to_string()),
                ("Battery][Display", "TurnOffDisplayWhenIdle", (*dc > 0).to_string()),
                ("Battery][Display", "TurnOffDisplayIdleTimeoutSec", (dc * 60).to_string()),
            ])?;
            desktop_result(s, gnome, kde, "Display timeouts set")
        }
        Setting::DiagnosticData { mode } => {
            if mode == "optional" {
                return Ok(item(s, Compliant, "Crash reporting left as configured"));
            }
            let mut c = false;
            let ap = Path::new("/etc/default/apport");
            if ap.exists() {
                c |= set_conf_key(ap, "enabled", "=", "0")?;
            }
            let mut found = ap.exists();
            for u in ["apport.service", "whoopsie.service", "abrtd.service"] {
                if unit_exists(u).await {
                    found = true;
                    if is_active(u).await {
                        c = true;
                    }
                    let _ = run("systemctl", &["disable", "--now", u]).await;
                }
            }
            if found {
                item(s, st(c), "Crash reporters off (apport, whoopsie, abrt)")
            } else {
                item(s, Compliant, "No crash reporters installed")
            }
        }
        Setting::TimeZone { zone } => {
            let cur = run("timedatectl", &["show", "-p", "Timezone", "--value"]).await?;
            if cur.stdout.trim() == zone.trim() {
                return Ok(item(s, Compliant, format!("Time zone {zone}")));
            }
            let o = run("timedatectl", &["set-timezone", zone.trim()]).await?;
            if o.ok() {
                item(s, Applied, format!("Time zone {zone}"))
            } else {
                item(s, Failed, o.message())
            }
        }
        Setting::RdpNla { required: false } => not_enforced(s),
        Setting::RdpNla { required: true } => {
            let p = Path::new("/etc/xrdp/xrdp.ini");
            if !p.exists() {
                return Ok(item(s, Compliant, "xrdp isn't installed"));
            }
            let c = set_ini_key(p, "Globals", "security_layer", "tls")?;
            if c {
                let _ = run("systemctl", &["restart", "xrdp"]).await;
            }
            item(s, st(c), "xrdp requires TLS")
        }
        Setting::SshHardening { permit_root_login, password_authentication } => {
            ssh_hardening(s, *permit_root_login, *password_authentication).await?
        }
        _ => item(s, Unsupported, "Not available on Linux"),
    })
}

#[cfg(target_os = "linux")]
fn desktop_result(s: &Setting, gnome: Option<bool>, kde: Option<bool>, msg: &str) -> ComplianceItem {
    use ComplianceState::*;
    if gnome.is_none() && kde.is_none() {
        return item(s, Unsupported, "No GNOME or KDE Plasma desktop found");
    }
    let mut on = vec![];
    if gnome.is_some() {
        on.push("GNOME");
    }
    if kde.is_some() {
        on.push("KDE Plasma");
    }
    let changed = gnome.unwrap_or(false) || kde.unwrap_or(false);
    item(s, if changed { Applied } else { Compliant }, format!("{msg} ({})", on.join(", ")))
}

// ==================================================================== macOS

#[cfg(target_os = "macos")]
async fn mac_managed_prefs(domain: &str, entries: &[(&'static str, Value)]) -> anyhow::Result<bool> {
    let path = format!("/Library/Managed Preferences/{domain}");
    let plist = format!("{path}.plist");
    let cur: Value = if std::path::Path::new(&plist).exists() {
        run("plutil", &["-convert", "json", "-o", "-", &plist])
            .await
            .ok()
            .filter(|o| o.ok())
            .and_then(|o| serde_json::from_str(&o.stdout).ok())
            .unwrap_or(json!({}))
    } else {
        json!({})
    };
    let mut changed = false;
    for (k, v) in entries {
        if cur.get(*k) == Some(v) {
            continue;
        }
        let mut args: Vec<String> = vec!["write".into(), path.clone(), k.to_string()];
        match v {
            Value::Bool(b) => args.extend(["-bool".into(), b.to_string()]),
            Value::Number(n) => args.extend(["-int".into(), n.to_string()]),
            Value::String(t) => args.extend(["-string".into(), t.clone()]),
            Value::Array(a) => {
                args.push("-array".into());
                args.extend(a.iter().map(|x| x.as_str().unwrap_or_default().to_string()));
            }
            _ => continue,
        }
        let a: Vec<&str> = args.iter().map(String::as_str).collect();
        let o = run("defaults", &a).await?;
        if !o.ok() {
            anyhow::bail!("defaults write {domain} {k}: {}", o.message());
        }
        changed = true;
    }
    Ok(changed)
}

#[cfg(target_os = "macos")]
async fn defaults_bool(domain: &str, key: &str, want: bool) -> anyhow::Result<Option<bool>> {
    let cur = run("defaults", &["read", domain, key]).await?;
    if cur.ok() && cur.stdout.trim() == if want { "1" } else { "0" } {
        return Ok(Some(false));
    }
    let o = run("defaults", &["write", domain, key, "-bool", if want { "true" } else { "false" }]).await?;
    Ok(o.ok().then_some(true))
}

#[cfg(target_os = "macos")]
pub async fn apply(s: &Setting) -> anyhow::Result<ComplianceItem> {
    use std::path::Path;
    use ComplianceState::*;
    let st = |changed: bool| if changed { Applied } else { Compliant };
    if let Some(b) = browser_policies(s) {
        let mut c = mac_managed_prefs("com.google.Chrome", &b.chromium).await?;
        c |= mac_managed_prefs("com.microsoft.Edge", &b.edge).await?;
        if Path::new("/Applications/Firefox.app").exists() {
            c |= merge_firefox(Path::new("/Applications/Firefox.app/Contents/Resources/distribution/policies.json"), &b.firefox)?;
        }
        return Ok(item(s, st(c), format!("{} (Chrome, Edge, Firefox)", b.message)));
    }
    const FW: &str = "/usr/libexec/ApplicationFirewall/socketfilterfw";
    Ok(match s {
        Setting::BuiltinAdminAccount { enabled: true } => not_enforced(s),
        Setting::BuiltinAdminAccount { enabled: false } => {
            let o = run("dscl", &[".", "-read", "/Users/root", "AuthenticationAuthority"]).await?;
            if o.ok() && o.stdout.contains("ShadowHash") {
                item(s, NonCompliant, "The root user is enabled; turn it off with dsenableroot -d")
            } else {
                item(s, Compliant, "The root user is disabled")
            }
        }
        Setting::SudoTimeout { minutes } => sudo_timeout(s, *minutes).await?,
        Setting::NtlmV2Only { .. } => item(s, Compliant, "macOS uses NTLMv2"),
        Setting::SmbSigning { required: false } => not_enforced(s),
        Setting::SmbSigning { required: true } => {
            let a = set_ini_key(Path::new("/etc/nsmb.conf"), "default", "signing_required", "yes")?;
            let b = defaults_bool("/Library/Preferences/SystemConfiguration/com.apple.smb.server", "SigningRequired", true).await?;
            match b {
                Some(b) => item(s, st(a || b), "SMB client and server require signing"),
                None => item(s, Failed, "Couldn't set the SMB server SigningRequired preference"),
            }
        }
        Setting::FirewallLogging { enabled } => {
            let o = run(FW, &["--setloggingmode", if *enabled { "on" } else { "off" }]).await?;
            ok_or_failed(
                s,
                o.ok(),
                if *enabled { "Application Firewall logging on" } else { "Application Firewall logging off" },
                o.message(),
            )
        }
        Setting::Bluetooth { enabled } => {
            let want = if *enabled { "1" } else { "0" };
            let cur = run("defaults", &["read", "/Library/Preferences/com.apple.Bluetooth", "ControllerPowerState"]).await?;
            if cur.ok() && cur.stdout.trim() == want {
                return Ok(item(s, Compliant, if *enabled { "Bluetooth on" } else { "Bluetooth off" }));
            }
            let o = run("defaults", &["write", "/Library/Preferences/com.apple.Bluetooth", "ControllerPowerState", "-int", want]).await?;
            let _ = run("killall", &["-HUP", "bluetoothd"]).await;
            if o.ok() {
                item(s, Applied, if *enabled { "Bluetooth turned on" } else { "Bluetooth turned off" })
            } else {
                item(s, Failed, o.message())
            }
        }
        Setting::PrinterDriverRestriction { .. } => item(s, Compliant, "CUPS needs admin rights to add printers"),
        Setting::Netbios { enabled } => {
            let svc = "system/com.apple.netbiosd";
            let o = run("launchctl", &[if *enabled { "enable" } else { "disable" }, svc]).await?;
            if !*enabled {
                let _ = run("launchctl", &["bootout", svc]).await;
            }
            ok_or_failed(s, o.ok(), if *enabled { "netbiosd on" } else { "netbiosd off" }, o.message())
        }
        Setting::Proxy { server, bypass } => {
            let list = run("networksetup", &["-listallnetworkservices"]).await?;
            if !list.ok() {
                return Ok(item(s, Failed, list.message()));
            }
            let services: Vec<String> =
                list.stdout.lines().skip(1).filter(|l| !l.starts_with('*') && !l.trim().is_empty()).map(str::to_string).collect();
            let mut ok = true;
            for svc in &services {
                if server.trim().is_empty() {
                    ok &= run("networksetup", &["-setwebproxystate", svc, "off"]).await?.ok();
                    ok &= run("networksetup", &["-setsecurewebproxystate", svc, "off"]).await?.ok();
                } else {
                    let (host, port) = split_proxy(server);
                    let port = port.to_string();
                    ok &= run("networksetup", &["-setwebproxy", svc, &host, &port]).await?.ok();
                    ok &= run("networksetup", &["-setsecurewebproxy", svc, &host, &port]).await?.ok();
                    let mut args = vec!["-setproxybypassdomains".to_string(), svc.clone()];
                    let b = bypass_list(bypass);
                    if b.is_empty() {
                        args.push("Empty".into());
                    } else {
                        args.extend(b);
                    }
                    let a: Vec<&str> = args.iter().map(String::as_str).collect();
                    ok &= run("networksetup", &a).await?.ok();
                }
            }
            ok_or_failed(
                s,
                ok,
                if server.trim().is_empty() {
                    "Direct connection".to_string()
                } else {
                    format!("Proxy {} on {} network services", server.trim(), services.len())
                },
                "networksetup failed for some network services",
            )
        }
        Setting::UpdateRestart { automatic, .. } => {
            match defaults_bool("/Library/Preferences/com.apple.SoftwareUpdate", "AutomaticallyInstallMacOSUpdates", *automatic).await? {
                Some(c) => item(
                    s,
                    st(c),
                    if *automatic { "macOS installs updates and restarts overnight" } else { "macOS updates wait for the user" },
                ),
                None => item(s, Failed, "Couldn't write the Software Update preference"),
            }
        }
        Setting::SleepTimeout { plugged_in_minutes: ac, on_battery_minutes: dc } => {
            let a = run("pmset", &["-c", "sleep", &ac.to_string()]).await?;
            let _ = run("pmset", &["-b", "sleep", &dc.to_string()]).await;
            ok_or_failed(s, a.ok(), "Sleep timeouts set (pmset)", a.message())
        }
        Setting::DisplayTimeout { plugged_in_minutes: ac, on_battery_minutes: dc } => {
            let a = run("pmset", &["-c", "displaysleep", &ac.to_string()]).await?;
            let _ = run("pmset", &["-b", "displaysleep", &dc.to_string()]).await;
            ok_or_failed(s, a.ok(), "Display timeouts set (pmset)", a.message())
        }
        Setting::DiagnosticData { mode } => {
            let want = mode == "optional";
            let p = "/Library/Application Support/CrashReporter/DiagnosticMessagesHistory.plist";
            let a = defaults_bool(p, "AutoSubmit", want).await?;
            let b = defaults_bool(p, "ThirdPartyDataSubmit", want).await?;
            match (a, b) {
                (Some(a), Some(b)) => item(s, st(a || b), if want { "Sharing with Apple allowed" } else { "Sharing with Apple off" }),
                _ => item(s, Failed, "Couldn't write the Diagnostics & Usage preference"),
            }
        }
        Setting::TimeZone { zone } => {
            let cur = run("systemsetup", &["-gettimezone"]).await?;
            if cur.stdout.trim().ends_with(zone.trim()) {
                return Ok(item(s, Compliant, format!("Time zone {zone}")));
            }
            let o = run("systemsetup", &["-settimezone", zone.trim()]).await?;
            if o.ok() && !o.stdout.contains("Invalid") {
                item(s, Applied, format!("Time zone {zone}"))
            } else {
                item(s, Failed, format!("systemsetup didn't accept {zone}: {}", o.message()))
            }
        }
        Setting::RdpNla { .. } => item(s, Compliant, "Screen Sharing always authenticates first"),
        Setting::SshHardening { permit_root_login, password_authentication } => {
            ssh_hardening(s, *permit_root_login, *password_authentication).await?
        }
        _ => item(s, Unsupported, "Not available on macOS"),
    })
}

// ================================================================== Windows

#[cfg(target_os = "windows")]
async fn reg_apply(s: &Setting, vals: Vec<RegVal>, good: impl Into<String>) -> anyhow::Result<ComplianceItem> {
    ps_state(s, &reg_script(&vals), good).await
}

/// Run a script that prints "changed" or "same".
#[cfg(target_os = "windows")]
async fn ps_state(s: &Setting, script: &str, good: impl Into<String>) -> anyhow::Result<ComplianceItem> {
    use ComplianceState::*;
    let o = crate::util::powershell(script, None).await?;
    Ok(if !o.ok() {
        item(s, Failed, o.message())
    } else if o.stdout.contains("unavailable") {
        item(s, NonCompliant, "Microsoft Defender isn't available (another antivirus may be in charge)")
    } else {
        item(s, if o.stdout.contains("changed") { Applied } else { Compliant }, good)
    })
}

#[cfg(target_os = "windows")]
async fn win_service(s: &Setting, name: &str, on: bool, start: &str, label: &str) -> anyhow::Result<ComplianceItem> {
    let script = format!(
        r#"$s = Get-Service -Name {n} -ErrorAction SilentlyContinue
if (-not $s) {{ 'none'; exit 0 }}
if (${on}) {{
  if ($s.StartType -eq 'Disabled' -or $s.Status -ne 'Running') {{ Set-Service -Name {n} -StartupType {start}; Start-Service -Name {n}; 'changed' }} else {{ 'same' }}
}} else {{
  if ($s.StartType -ne 'Disabled' -or $s.Status -ne 'Stopped') {{ Stop-Service -Name {n} -Force; Set-Service -Name {n} -StartupType Disabled; 'changed' }} else {{ 'same' }}
}}"#,
        n = psq(name),
    );
    use ComplianceState::*;
    let o = crate::util::powershell(&script, None).await?;
    let msg = format!("{label} {}", if on { "on" } else { "off" });
    Ok(match o.stdout.trim() {
        _ if !o.ok() => item(s, Failed, o.message()),
        "none" => item(s, if on { NonCompliant } else { Compliant }, format!("{label} isn't installed")),
        "changed" => item(s, Applied, msg),
        _ => item(s, Compliant, msg),
    })
}

#[cfg(target_os = "windows")]
pub async fn apply(s: &Setting) -> anyhow::Result<ComplianceItem> {
    use ComplianceState::*;
    const SYSTEM: &str = r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System";
    const LSA: &str = r"HKLM\SYSTEM\CurrentControlSet\Control\Lsa";
    const WINLOGON: &str = r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon";
    const WU: &str = r"HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate";
    if let Some(b) = browser_policies(s) {
        let msg = format!("{} (Chrome, Edge, Firefox)", b.message);
        return reg_apply(s, browser_reg_values(&b), msg).await;
    }
    Ok(match s {
        Setting::PasswordMinAge { days } => {
            let o = run("net.exe", &["accounts", &format!("/minpwage:{}", days.min(&998))]).await?;
            ok_or_failed(s, o.ok(), format!("Minimum password age {days} days"), o.message())
        }
        Setting::BuiltinAdminAccount { enabled } => {
            let want = if *enabled { "$true" } else { "$false" };
            let verb = if *enabled { "Enable-LocalUser" } else { "Disable-LocalUser" };
            ps_state(
                s,
                &format!(
                    "$u = Get-LocalUser -ErrorAction Stop | Where-Object {{ $_.SID -like 'S-1-5-*-500' }}\nif (-not $u -or $u.Enabled -eq {want}) {{ 'same' }} else {{ $u | {verb}; 'changed' }}"
                ),
                if *enabled { "Built-in Administrator on" } else { "Built-in Administrator off" },
            )
            .await?
        }
        Setting::CachedLogons { count } => {
            let n = (*count).min(50);
            reg_apply(s, vec![rv(WINLOGON, "CachedLogonsCount", Rv::Sz(n.to_string()))], format!("{n} cached sign-ins")).await?
        }
        Setting::CtrlAltDel { required } => {
            reg_apply(
                s,
                vec![rv(SYSTEM, "DisableCAD", Rv::Dword(u32::from(!required)))],
                if *required { "Ctrl+Alt+Del required" } else { "Ctrl+Alt+Del not required" },
            )
            .await?
        }
        Setting::UserAccountControl { enabled: false, .. } => not_enforced(s),
        Setting::UserAccountControl { prompt_for_credentials, .. } => {
            reg_apply(
                s,
                vec![
                    rv(SYSTEM, "EnableLUA", Rv::Dword(1)),
                    rv(SYSTEM, "PromptOnSecureDesktop", Rv::Dword(1)),
                    rv(SYSTEM, "ConsentPromptBehaviorAdmin", Rv::Dword(if *prompt_for_credentials { 1 } else { 2 })),
                ],
                if *prompt_for_credentials { "UAC on, credentials on the secure desktop" } else { "UAC on, consent on the secure desktop" },
            )
            .await?
        }
        Setting::LsaProtection { enabled: false } => not_enforced(s),
        Setting::LsaProtection { enabled: true } => {
            reg_apply(s, vec![rv(LSA, "RunAsPPL", Rv::Dword(1))], "LSA protection on (takes effect after a restart)").await?
        }
        Setting::DefenderProtection { cloud_protection, pua_protection, network_protection } => {
            let script = format!(
                r#"try {{ $p = Get-MpPreference -ErrorAction Stop }} catch {{ 'unavailable'; exit 0 }}
$c = $false
if (${cloud} -and $p.MAPSReporting -ne 2) {{ Set-MpPreference -MAPSReporting Advanced -SubmitSamplesConsent SendSafeSamples; $c = $true }}
if (${pua} -and $p.PUAProtection -ne 1) {{ Set-MpPreference -PUAProtection Enabled; $c = $true }}
if (${net} -and $p.EnableNetworkProtection -ne 1) {{ Set-MpPreference -EnableNetworkProtection Enabled; $c = $true }}
if ($c) {{ 'changed' }} else {{ 'same' }}"#,
                cloud = cloud_protection,
                pua = pua_protection,
                net = network_protection,
            );
            ps_state(s, &script, s.describe()).await?
        }
        Setting::AttackSurfaceReduction { mode } => {
            let (action, code) = match mode.as_str() {
                "block" => ("Enabled", 1),
                "audit" => ("AuditMode", 2),
                _ => ("Disabled", 0),
            };
            let ids: Vec<String> = ASR_RULES.iter().map(|x| psq(x)).collect();
            let script = format!(
                r#"try {{ $p = Get-MpPreference -ErrorAction Stop }} catch {{ 'unavailable'; exit 0 }}
$ids = @({ids})
$cur = @{{}}
if ($p.AttackSurfaceReductionRules_Ids) {{
  $ci = @($p.AttackSurfaceReductionRules_Ids); $ca = @($p.AttackSurfaceReductionRules_Actions)
  for ($i = 0; $i -lt $ci.Count; $i++) {{ $cur[$ci[$i].ToLower()] = [int]$ca[$i] }}
}}
$todo = @($ids | Where-Object {{ $cur[$_] -ne {code} }})
if ($todo.Count -eq 0) {{ 'same' }} else {{ Add-MpPreference -AttackSurfaceReductionRules_Ids $todo -AttackSurfaceReductionRules_Actions @($todo | ForEach-Object {{ '{action}' }}); 'changed' }}"#,
                ids = ids.join(", "),
            );
            ps_state(s, &script, format!("{} standard ASR rules set to {action}", ASR_RULES.len())).await?
        }
        Setting::NtlmV2Only { enabled: false } => not_enforced(s),
        Setting::NtlmV2Only { enabled: true } => {
            reg_apply(s, vec![rv(LSA, "LmCompatibilityLevel", Rv::Dword(5))], "NTLMv2 only; LM and NTLM refused").await?
        }
        Setting::SmbSigning { required: false } => not_enforced(s),
        Setting::SmbSigning { required: true } => {
            ps_state(
                s,
                "$c = $false\nif (-not (Get-SmbServerConfiguration).RequireSecuritySignature) { Set-SmbServerConfiguration -RequireSecuritySignature $true -EnableSecuritySignature $true -Force -Confirm:$false; $c = $true }\nif (-not (Get-SmbClientConfiguration).RequireSecuritySignature) { Set-SmbClientConfiguration -RequireSecuritySignature $true -Force -Confirm:$false; $c = $true }\nif ($c) { 'changed' } else { 'same' }",
                "SMB server and client require signing",
            )
            .await?
        }
        Setting::PowershellLogging { enabled } => {
            reg_apply(
                s,
                vec![rv(r"HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\ScriptBlockLogging", "EnableScriptBlockLogging", Rv::Dword(u32::from(*enabled)))],
                if *enabled { "Script block logging on" } else { "Script block logging off" },
            )
            .await?
        }
        Setting::ProcessAuditing { enabled: false } => not_enforced(s),
        Setting::ProcessAuditing { enabled: true } => {
            // Subcategory GUID for Process Creation (locale independent).
            let a = run("auditpol.exe", &["/set", "/subcategory:{0CCE922B-69AE-11D9-BED3-505054503030}", "/success:enable"]).await?;
            if !a.ok() {
                return Ok(item(s, Failed, format!("auditpol: {}", a.message())));
            }
            reg_apply(
                s,
                vec![rv(&format!(r"{SYSTEM}\Audit"), "ProcessCreationIncludeCmdLine_Enabled", Rv::Dword(1))],
                "Process creation audited with command lines (event 4688)",
            )
            .await?
        }
        Setting::EventLogSize { max_mb } => {
            let bytes = u64::from((*max_mb).clamp(1, 16384)) * 1024 * 1024;
            let mut changed = false;
            for log in ["Security", "System", "Application"] {
                let cur = run("wevtutil.exe", &["gl", log]).await?;
                let size = cur.stdout.lines().find_map(|l| l.trim().strip_prefix("maxSize:")).map(|v| v.trim().to_string());
                if size.as_deref() == Some(bytes.to_string().as_str()) {
                    continue;
                }
                let o = run("wevtutil.exe", &["sl", log, &format!("/ms:{bytes}")]).await?;
                if !o.ok() {
                    return Ok(item(s, Failed, format!("{log} log: {}", o.message())));
                }
                changed = true;
            }
            item(s, if changed { Applied } else { Compliant }, format!("Security, System and Application logs up to {max_mb} MB"))
        }
        Setting::FirewallLogging { enabled } => {
            let o = run("netsh.exe", &["advfirewall", "set", "allprofiles", "logging", "droppedconnections", if *enabled { "enable" } else { "disable" }])
                .await?;
            ok_or_failed(s, o.ok(), if *enabled { "Dropped connections logged" } else { "Firewall logging off" }, o.message())
        }
        Setting::Bluetooth { enabled } => win_service(s, "bthserv", *enabled, "Manual", "Bluetooth Support Service").await?,
        Setting::Camera { enabled } => {
            reg_apply(
                s,
                vec![rv(r"HKLM\SOFTWARE\Policies\Microsoft\Camera", "AllowCamera", Rv::Dword(u32::from(*enabled)))],
                if *enabled { "Camera allowed" } else { "Camera off" },
            )
            .await?
        }
        Setting::PrinterDriverRestriction { enabled } => {
            reg_apply(
                s,
                vec![rv(
                    r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint",
                    "RestrictDriverInstallationToAdministrators",
                    Rv::Dword(u32::from(*enabled)),
                )],
                if *enabled { "Only admins install printer drivers" } else { "Printer driver installs not restricted" },
            )
            .await?
        }
        Setting::PrintSpooler { enabled } => win_service(s, "Spooler", *enabled, "Automatic", "Print Spooler").await?,
        Setting::Netbios { enabled } => {
            let v = if *enabled { 0 } else { 2 };
            ps_state(
                s,
                &format!(
                    "$c = $false\nGet-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\NetBT\\Parameters\\Interfaces' | ForEach-Object {{ if ((Get-ItemProperty $_.PSPath).NetbiosOptions -ne {v}) {{ Set-ItemProperty $_.PSPath -Name NetbiosOptions -Value {v} -Type DWord; $c = $true }} }}\nif ($c) {{ 'changed' }} else {{ 'same' }}"
                ),
                if *enabled { "NetBIOS from DHCP" } else { "NetBIOS over TCP/IP off on every interface" },
            )
            .await?
        }
        Setting::Proxy { server, bypass } => {
            let inet = r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Internet Settings";
            let per_user = rv(r"HKLM\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\Internet Settings", "ProxySettingsPerUser", Rv::Dword(0));
            if server.trim().is_empty() {
                let _ = run("netsh.exe", &["winhttp", "reset", "proxy"]).await;
                reg_apply(s, vec![per_user, rv(inet, "ProxyEnable", Rv::Dword(0))], "Direct connection").await?
            } else {
                let (host, port) = split_proxy(server);
                let hp = format!("{host}:{port}");
                let mut b = bypass_list(bypass);
                let winhttp_bypass = if b.is_empty() { "<local>".to_string() } else { b.join(";") };
                let o = run("netsh.exe", &["winhttp", "set", "proxy", &format!("proxy-server={hp}"), &format!("bypass-list={winhttp_bypass}")]).await?;
                if !o.ok() {
                    return Ok(item(s, Failed, format!("netsh winhttp: {}", o.message())));
                }
                b.push("<local>".into());
                reg_apply(
                    s,
                    vec![
                        per_user,
                        rv(inet, "ProxyEnable", Rv::Dword(1)),
                        rv(inet, "ProxyServer", Rv::Sz(hp.clone())),
                        rv(inet, "ProxyOverride", Rv::Sz(b.join(";"))),
                    ],
                    format!("Proxy {hp} (WinHTTP and Internet Settings)"),
                )
                .await?
            }
        }
        Setting::UpdateRestart { automatic, hour } => {
            let au = format!(r"{WU}\AU");
            let vals = if *automatic {
                vec![
                    rv(&au, "NoAutoRebootWithLoggedOnUsers", Rv::Dword(0)),
                    rv(&au, "AUOptions", Rv::Dword(4)),
                    rv(&au, "ScheduledInstallDay", Rv::Dword(0)),
                    rv(&au, "ScheduledInstallTime", Rv::Dword((*hour).min(23))),
                ]
            } else {
                vec![rv(&au, "NoAutoRebootWithLoggedOnUsers", Rv::Dword(1))]
            };
            reg_apply(
                s,
                vals,
                if *automatic { format!("Updates install and restart at {:02}:00", hour.min(&23)) } else { "No automatic restart while someone is signed in".into() },
            )
            .await?
        }
        Setting::ExcludeDriverUpdates { enabled } => {
            reg_apply(
                s,
                vec![rv(WU, "ExcludeWUDriversInQualityUpdate", Rv::Dword(u32::from(*enabled)))],
                if *enabled { "Drivers excluded from Windows Update" } else { "Drivers come from Windows Update" },
            )
            .await?
        }
        Setting::SleepTimeout { plugged_in_minutes: ac, on_battery_minutes: dc } => {
            let a = run("powercfg.exe", &["/change", "standby-timeout-ac", &ac.to_string()]).await?;
            let b = run("powercfg.exe", &["/change", "standby-timeout-dc", &dc.to_string()]).await?;
            ok_or_failed(s, a.ok() && b.ok(), "Sleep timeouts set on the active power plan", a.message())
        }
        Setting::DisplayTimeout { plugged_in_minutes: ac, on_battery_minutes: dc } => {
            let a = run("powercfg.exe", &["/change", "monitor-timeout-ac", &ac.to_string()]).await?;
            let b = run("powercfg.exe", &["/change", "monitor-timeout-dc", &dc.to_string()]).await?;
            ok_or_failed(s, a.ok() && b.ok(), "Display timeouts set on the active power plan", a.message())
        }
        Setting::DiagnosticData { mode } => {
            let v = match mode.as_str() {
                "off" => 0,
                "optional" => 3,
                _ => 1,
            };
            reg_apply(
                s,
                vec![rv(r"HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection", "AllowTelemetry", Rv::Dword(v))],
                format!("AllowTelemetry = {v}"),
            )
            .await?
        }
        Setting::TimeZone { zone } => {
            let Some(id) = windows_time_zone(zone) else {
                return Ok(item(s, Failed, format!("Unknown time zone {zone}; use a Windows time zone ID such as \"Eastern Standard Time\"")));
            };
            ps_state(
                s,
                &format!("if ((Get-TimeZone).Id -eq {q}) {{ 'same' }} else {{ Set-TimeZone -Id {q} -ErrorAction Stop; 'changed' }}", q = psq(&id)),
                format!("Time zone {id}"),
            )
            .await?
        }
        Setting::ConsumerFeatures { enabled } => {
            reg_apply(
                s,
                vec![rv(r"HKLM\SOFTWARE\Policies\Microsoft\Windows\CloudContent", "DisableWindowsConsumerFeatures", Rv::Dword(u32::from(!enabled)))],
                if *enabled { "Consumer experiences on" } else { "Consumer experiences off" },
            )
            .await?
        }
        Setting::RdpNla { required: false } => not_enforced(s),
        Setting::RdpNla { required: true } => {
            let k = r"HKLM\SYSTEM\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp";
            reg_apply(s, vec![rv(k, "UserAuthentication", Rv::Dword(1)), rv(k, "SecurityLayer", Rv::Dword(2))], "Remote Desktop requires NLA over TLS").await?
        }
        Setting::SshHardening { password_authentication, .. } => {
            let p = std::path::Path::new(r"C:\ProgramData\ssh\sshd_config");
            if !p.exists() {
                return Ok(item(s, Compliant, "OpenSSH Server isn't installed"));
            }
            let c = set_conf_key(p, "PasswordAuthentication", " ", if *password_authentication { "yes" } else { "no" })?;
            if c {
                let _ = crate::util::powershell("Restart-Service sshd -ErrorAction SilentlyContinue", None).await;
            }
            item(
                s,
                if c { Applied } else { Compliant },
                if *password_authentication { "Password sign-in allowed (root sign-in doesn't apply on Windows)" } else { "Keys only (root sign-in doesn't apply on Windows)" },
            )
        }
        _ => item(s, Unsupported, "Not available on Windows"),
    })
}

/// Microsoft's standard Attack Surface Reduction rules.
#[allow(dead_code)]
const ASR_RULES: &[&str] = &[
    "be9ba2d9-53ea-4cdc-84e5-9b1eeee46550", // Executable content from email client and webmail
    "d4f940ab-401b-4efc-aadc-ad5f3c50688a", // Office apps creating child processes
    "3b576869-a4ec-4529-8536-b80a7769e899", // Office apps creating executable content
    "75668c1f-73b5-4cf0-bb93-3ecf5cb7cc84", // Office apps injecting code into other processes
    "d3e037e1-3eb8-44c8-a917-57927947596d", // JavaScript/VBScript launching downloaded executables
    "5beb7efe-fd9a-4556-801d-275e5ffc04cc", // Obfuscated scripts
    "92e97fa1-2edf-4476-bdd6-9dd0b4dddc7b", // Win32 API calls from Office macros
    "9e6c4e1f-7d60-472f-ba1a-a39ef669e4b2", // Credential stealing from LSASS
    "b2b3f03d-6a65-4f7b-a9c7-1c7ef74a9ba4", // Untrusted and unsigned processes from USB
    "e6db77e5-3df2-4cf1-b95a-636979351e5b", // Persistence through WMI event subscription
    "56a863a9-875e-4185-98a7-b882c64b5ce5", // Abuse of exploited vulnerable signed drivers
    "7674ba52-37eb-4a4f-a9a1-f0f9a1619a2c", // Adobe Reader creating child processes
];

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
pub async fn apply(s: &Setting) -> anyhow::Result<ComplianceItem> {
    Ok(item(s, ComplianceState::Unsupported, "Unsupported OS"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_script_quotes_and_lists() {
        let b = browser_policies(&Setting::BrowserHomepage { url: "https://intra.example/it's".into() }).unwrap();
        let script = reg_script(&browser_reg_values(&b));
        assert!(script.contains(r"S 'HKLM:\SOFTWARE\Policies\Google\Chrome' 'HomepageLocation' 'String' 'https://intra.example/it''s'"));
        assert!(script.contains(r"S 'HKLM:\SOFTWARE\Policies\Google\Chrome' 'RestoreOnStartup' 'DWord' 4"));
        assert!(script.contains(r"L 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\RestoreOnStartupURLs' @('https://intra.example/it''s')"));
        assert!(script.contains(r"S 'HKLM:\SOFTWARE\Policies\Mozilla\Firefox\Homepage' 'Locked' 'DWord' 1"));
        assert!(script.trim_end().ends_with("if ($changed) { 'changed' } else { 'same' }"));
    }

    #[test]
    fn every_browser_setting_maps() {
        for s in [
            Setting::BrowserPasswordManager { enabled: false },
            Setting::BrowserSafeBrowsing { enabled: true },
            Setting::BrowserPrivateBrowsing { allowed: false },
            Setting::BrowserSync { allowed: false },
        ] {
            let b = browser_policies(&s).unwrap();
            assert!(!b.chromium.is_empty() && !b.edge.is_empty());
        }
        assert!(browser_policies(&Setting::Camera { enabled: false }).is_none());
    }

    #[test]
    fn firefox_policies_merge() {
        let dir = std::env::temp_dir().join(format!("od-ff-{}", uuid::Uuid::new_v4()));
        let p = dir.join("policies.json");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&p, r#"{"policies":{"DisableTelemetry":true}}"#).unwrap();
        assert!(merge_firefox(&p, &[("DisablePrivateBrowsing", json!(true))]).unwrap());
        assert!(!merge_firefox(&p, &[("DisablePrivateBrowsing", json!(true))]).unwrap());
        let v: Value = serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
        assert_eq!(v["policies"]["DisableTelemetry"], json!(true));
        assert_eq!(v["policies"]["DisablePrivateBrowsing"], json!(true));
        std::fs::write(&p, "not json").unwrap();
        assert!(merge_firefox(&p, &[("X", json!(1))]).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn time_zones_and_proxies() {
        assert_eq!(windows_time_zone("America/New_York").as_deref(), Some("Eastern Standard Time"));
        assert_eq!(windows_time_zone("europe/paris").as_deref(), Some("Romance Standard Time"));
        assert_eq!(windows_time_zone("Tokyo Standard Time").as_deref(), Some("Tokyo Standard Time"));
        assert_eq!(windows_time_zone("Mars/Olympus_Mons"), None);
        assert_eq!(split_proxy("http://proxy.corp.example:3128/"), ("proxy.corp.example".to_string(), 3128));
        assert_eq!(split_proxy("proxy"), ("proxy".to_string(), 8080));
        assert_eq!(bypass_list("localhost, 127.0.0.1;*.corp.example"), vec!["localhost", "127.0.0.1", "*.corp.example"]);
    }
}
