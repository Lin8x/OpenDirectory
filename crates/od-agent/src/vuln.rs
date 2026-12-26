//! Vulnerability management on the endpoint: reports installed software to
//! the Management Server, which matches it against public vulnerability
//! lists, and installs the updates that fix what was found.

use std::collections::{BTreeMap, HashMap};
use std::hash::{Hash, Hasher};
use std::sync::LazyLock;
use std::time::{Duration, Instant};

use od_core::vuln::{Advisory, InstalledPackage, PackageFix, SoftwareSnapshot};
use tokio::sync::Notify;

use crate::util;
#[allow(unused_imports)]
use crate::util::which;

/// How often installed software is checked for changes.
const CHECK_EVERY: Duration = Duration::from_secs(60 * 60);
/// Reported at least this often, even when nothing changed.
const REPORT_EVERY: Duration = Duration::from_secs(24 * 60 * 60);
#[allow(dead_code)]
const INSTALL_TIMEOUT: Duration = Duration::from_secs(3 * 60 * 60);

static REQUESTED: LazyLock<Notify> = LazyLock::new(Notify::new);

/// Collect and report installed software now.
pub fn request_report() {
    REQUESTED.notify_one();
}

/// Report installed software at start, when it changes and once a day.
pub fn spawn_reporter(client: od_client::Client) {
    tokio::spawn(async move {
        // Let the first check-in and the update scan go first.
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(60)) => {}
            _ = REQUESTED.notified() => {}
        }
        let mut sent: Option<(u64, Instant)> = None;
        let mut asked = true;
        loop {
            let snap = collect().await;
            let hash = fingerprint(&snap);
            if asked || !matches!(sent, Some((h, at)) if h == hash && at.elapsed() < REPORT_EVERY) {
                match client.post::<serde_json::Value, _>("/agent/software", &snap).await {
                    // `stored` is false while scanning is turned off.
                    Ok(v) if v["stored"] == true => sent = Some((hash, Instant::now())),
                    Ok(_) => {}
                    Err(e) => tracing::debug!("reporting installed software: {e}"),
                }
            }
            asked = tokio::select! {
                _ = tokio::time::sleep(CHECK_EVERY) => false,
                _ = REQUESTED.notified() => true,
            };
        }
    });
}

fn fingerprint(s: &SoftwareSnapshot) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    serde_json::to_string(s).unwrap_or_default().hash(&mut h);
    h.finish()
}

/// `KEY=value` from os-release text.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn os_release(text: &str, key: &str) -> String {
    text.lines()
        .find_map(|l| l.strip_prefix(key)?.strip_prefix('='))
        .map(|v| v.trim().trim_matches(['"', '\'']).to_string())
        .unwrap_or_default()
}

/// Old kernels stay installed next to the running one. Only the running one
/// matters, so packages of other kernel builds are left out.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn is_kernel_build(name: &str) -> bool {
    ["linux-image-", "linux-modules-", "linux-headers-", "linux-tools-", "linux-main-modules-", "linux-objects-"].iter().any(|p| {
        name.strip_prefix(p).is_some_and(|r| r.split('-').any(|part| part.split('.').count() > 1 && part.as_bytes()[0].is_ascii_digit()))
    })
}

/// Packages that pull in each new kernel (linux-image-generic,
/// linux-image-amd64).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn is_kernel_meta(name: &str, source: &str) -> bool {
    !is_kernel_build(name)
        && (source.starts_with("linux-meta") || source.starts_with("linux-signed") || source.starts_with("linux-latest"))
        && (name.starts_with("linux-image") || name.starts_with("linux-generic") || name.starts_with("linux-headers"))
}

/// Parse `dpkg-query` output into packages, keeping one entry for the running
/// kernel (named `linux`, updated through its meta packages). Also returns
/// whether a newer kernel is waiting for a restart.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn parse_dpkg(out: &str, updates: &HashMap<String, String>, running: &str) -> (Vec<InstalledPackage>, bool) {
    let mut v = vec![];
    let mut kernel: Option<InstalledPackage> = None;
    let mut newest = String::new();
    let mut meta_update = String::new();
    for l in out.lines() {
        let f: Vec<&str> = l.split('\t').collect();
        // The second letter of the status is the installed state.
        if f.len() < 5 || f[0].as_bytes().get(1) != Some(&b'i') {
            continue;
        }
        let (name, version, source, source_version) = (f[1], f[2], f[3], f[4]);
        if is_kernel_build(name) {
            // Ubuntu's image is signed separately; its modules carry the real source.
            let is_image = name.starts_with("linux-image-");
            let debian = source.starts_with("linux-signed-");
            let version = if debian { source_version.replace('+', "-") } else { source_version.to_string() };
            if is_image && od_core::vuln::compare_versions(&version, &newest).is_gt() {
                newest = version.clone();
            }
            if name.ends_with(running) && !running.is_empty() && (name.starts_with("linux-modules-") || (is_image && kernel.is_none())) {
                let source = if debian || source == "linux-signed" {
                    "linux"
                } else {
                    source.strip_prefix("linux-signed-").map(|_| "linux").unwrap_or(source)
                };
                kernel = Some(InstalledPackage {
                    name: "linux".into(),
                    version: version.clone(),
                    source: source.into(),
                    source_version: version,
                    manager: "apt".into(),
                    ..Default::default()
                });
            }
            continue;
        }
        let candidate = updates.get(name).cloned().unwrap_or_default();
        if is_kernel_meta(name, source) && !candidate.is_empty() {
            meta_update = candidate.clone();
        }
        v.push(InstalledPackage {
            name: name.into(),
            version: version.into(),
            source: source.into(),
            source_version: source_version.into(),
            manager: "apt".into(),
            id: String::new(),
            candidate,
        });
    }
    let mut restart = false;
    if let Some(mut k) = kernel {
        restart = od_core::vuln::compare_versions(&newest, &k.version).is_gt();
        k.candidate = if !meta_update.is_empty() {
            meta_update
        } else if restart {
            newest
        } else {
            String::new()
        };
        // Headers and tools from the same source would repeat every kernel finding.
        v.retain(|p| p.source != k.source);
        v.push(k);
    }
    (v, restart)
}

/// Parse `dnf updateinfo list --security --with-cve`. dnf 4 prints
/// `CVE severity/Sec. nevra`; dnf 5 prints `CVE security severity nevra date`.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn parse_dnf_cves(out: &str) -> Vec<Advisory> {
    out.lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.split_whitespace().collect();
            let cve = f.first().filter(|c| c.starts_with("CVE-"))?;
            let (severity, nevra) = match f.get(1)?.strip_suffix("/Sec.") {
                Some(s) => (s, *f.get(2)?),
                None => (*f.get(2)?, *f.get(3)?),
            };
            // name-[epoch:]version-release.arch
            let no_arch = nevra.rsplit_once('.')?.0;
            let (rest, release) = no_arch.rsplit_once('-')?;
            let (name, version) = rest.rsplit_once('-')?;
            Some(Advisory { cve: cve.to_string(), package: name.into(), fixed: format!("{version}-{release}"), severity: severity.into() })
        })
        .collect()
}

#[cfg(target_os = "linux")]
pub async fn collect() -> SoftwareSnapshot {
    let osr = std::fs::read_to_string("/etc/os-release").unwrap_or_default();
    let mut s = SoftwareSnapshot {
        platform: os_release(&osr, "ID"),
        version: os_release(&osr, "VERSION_ID"),
        ubuntu_codename: os_release(&osr, "UBUNTU_CODENAME"),
        arch: std::env::consts::ARCH.into(),
        ..Default::default()
    };
    let running = sysinfo::System::kernel_version().unwrap_or_default();
    if which("dpkg-query") {
        let updates: HashMap<String, String> = match util::run("apt", &["list", "--upgradable"]).await {
            Ok(o) => crate::patches::parse_apt(&o.stdout).into_iter().map(|p| (p.title, p.id)).collect(),
            Err(_) => Default::default(),
        };
        let fmt = "-f=${db:Status-Abbrev}\\t${Package}\\t${Version}\\t${source:Package}\\t${source:Version}\\n";
        match util::run("dpkg-query", &["-W", fmt]).await {
            Ok(o) => (s.packages, s.kernel_restart) = parse_dpkg(&o.stdout, &updates, &running),
            Err(e) => s.notes.push(format!("dpkg: {e:#}")),
        }
    } else if which("dnf") {
        if let Ok(o) = util::run("rpm", &["-qa", "--qf", "%{NAME}\\t%{VERSION}-%{RELEASE}\\n"]).await {
            s.packages = o
                .stdout
                .lines()
                .filter_map(|l| l.split_once('\t'))
                .filter(|(n, _)| *n != "gpg-pubkey")
                .map(|(n, v)| InstalledPackage { name: n.into(), version: v.into(), manager: "dnf".into(), ..Default::default() })
                .collect();
        }
        match util::run_with("dnf", &["-q", "updateinfo", "list", "--security", "--with-cve"], None, Duration::from_secs(600)).await {
            Ok(o) if o.ok() => s.advisories = parse_dnf_cves(&o.stdout),
            Ok(o) => s.notes.push(format!("dnf: {}", o.message())),
            Err(e) => s.notes.push(format!("dnf: {e:#}")),
        }
        s.kernel_restart = kernel_restart_needed().await;
    } else {
        s.notes.push("Vulnerability scans on Linux need apt or dnf".into());
    }
    s
}

#[cfg(target_os = "linux")]
pub async fn kernel_restart_needed() -> bool {
    if which("dpkg-query") {
        let running = sysinfo::System::kernel_version().unwrap_or_default();
        let fmt = "-f=${db:Status-Abbrev}\\t${Package}\\t${Version}\\t${source:Package}\\t${source:Version}\\n";
        return match util::run("dpkg-query", &["-W", fmt, "linux-*"]).await {
            Ok(o) => parse_dpkg(&o.stdout, &HashMap::new(), &running).1,
            Err(_) => false,
        };
    }
    // Exit code 1: a restart is needed.
    which("needs-restarting") && util::run("needs-restarting", &["-r"]).await.map(|o| o.code == Some(1)).unwrap_or(false)
}
#[cfg(not(target_os = "linux"))]
pub async fn kernel_restart_needed() -> bool {
    false
}

/// Apps from the package managers and the OS's own list of programs.
#[cfg(any(target_os = "windows", target_os = "macos"))]
async fn apps(s: &mut SoftwareSnapshot) {
    match crate::manage::software::list().await {
        Ok(r) => {
            s.packages = r
                .items
                .into_iter()
                .map(|i| InstalledPackage {
                    name: i.name,
                    version: i.version,
                    manager: i.manager,
                    id: i.package_id,
                    candidate: i.update,
                    ..Default::default()
                })
                .collect();
            s.notes.extend(r.notes);
        }
        Err(e) => s.notes.push(format!("Installed software: {e:#}")),
    }
}

#[cfg(target_os = "windows")]
pub async fn collect() -> SoftwareSnapshot {
    let mut s = SoftwareSnapshot { platform: "windows".into(), arch: std::env::consts::ARCH.into(), ..Default::default() };
    let ps = r#"$c = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'; "10.0.$($c.CurrentBuildNumber).$($c.UBR)|$($c.InstallationType)""#;
    match util::powershell(ps, None).await {
        Ok(o) => {
            let (build, kind) = o.stdout.trim().split_once('|').unwrap_or(("", ""));
            s.version = build.to_string();
            s.server = kind.starts_with("Server");
        }
        Err(e) => s.notes.push(format!("Windows version: {e:#}")),
    }
    apps(&mut s).await;
    s
}

#[cfg(target_os = "macos")]
pub async fn collect() -> SoftwareSnapshot {
    let mut s = SoftwareSnapshot { platform: "macos".into(), arch: std::env::consts::ARCH.into(), ..Default::default() };
    match util::run("sw_vers", &["-productVersion"]).await {
        Ok(o) => s.version = o.stdout.trim().to_string(),
        Err(e) => s.notes.push(format!("macOS version: {e:#}")),
    }
    apps(&mut s).await;
    s
}

#[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
pub async fn collect() -> SoftwareSnapshot {
    SoftwareSnapshot { notes: vec!["Vulnerability scans aren't supported on this OS".into()], ..Default::default() }
}

/// Install the fixes: packages first, then OS security updates. Each part
/// runs even if another fails. Returns success and the combined output.
pub async fn fix(packages: &[PackageFix], os_updates: bool) -> (bool, String) {
    let mut ok = true;
    let mut out: Vec<String> = vec![];
    let mut by_manager: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for p in packages {
        match p.validate() {
            Ok(()) => by_manager.entry(p.manager.as_str()).or_default().push(p.name.trim()),
            Err(e) => {
                ok = false;
                out.push(e);
            }
        }
    }
    for (manager, names) in by_manager {
        let r = match manager {
            "apt" => apt_upgrade(&names).await,
            "dnf" => dnf_upgrade(&names).await,
            m => {
                let mut lines = vec![];
                let mut good = true;
                for n in names {
                    match crate::manage::software::package(od_core::manage::PackageOp::Update, n, m).await {
                        Ok(_) => lines.push(format!("{n}: updated")),
                        Err(e) => {
                            good = false;
                            lines.push(format!("{n}: {e:#}"));
                        }
                    }
                }
                Ok((good, lines.join("\n")))
            }
        };
        match r {
            Ok((good, text)) => {
                ok &= good;
                out.push(text);
            }
            Err(e) => {
                ok = false;
                out.push(format!("{manager}: {e:#}"));
            }
        }
    }
    if os_updates {
        match crate::patches::install_security_fixes().await {
            Ok((good, text)) => {
                ok &= good;
                out.push(text);
            }
            Err(e) => {
                ok = false;
                out.push(format!("OS updates: {e:#}"));
            }
        }
    }
    (ok, out.into_iter().filter(|t| !t.trim().is_empty()).collect::<Vec<_>>().join("\n"))
}

async fn apt_upgrade(names: &[&str]) -> anyhow::Result<(bool, String)> {
    let env: BTreeMap<String, String> = [("DEBIAN_FRONTEND".to_string(), "noninteractive".to_string())].into();
    let _ = util::run_with("apt-get", &["update", "-qq"], None, Duration::from_secs(600)).await;
    let mut args = vec!["install", "--only-upgrade", "-y", "-o", "Dpkg::Options::=--force-confold", "-o", "DPkg::Lock::Timeout=600"];
    // `linux` stands for the kernel, which updates through its meta packages.
    let metas = if names.contains(&"linux") { kernel_metas().await } else { vec![] };
    args.push("--");
    args.extend(names.iter().filter(|n| **n != "linux"));
    args.extend(metas.iter().map(String::as_str));
    if args.last() == Some(&"--") {
        anyhow::bail!("No kernel meta package (such as linux-image-generic) is installed, so the kernel can't be updated automatically");
    }
    let o = util::run_env("apt-get", &args, &env, INSTALL_TIMEOUT).await?;
    Ok((o.ok(), crate::manage::combined(&o)))
}

async fn kernel_metas() -> Vec<String> {
    let fmt = "-f=${db:Status-Abbrev}\\t${Package}\\t${source:Package}\\n";
    util::run("dpkg-query", &["-W", fmt, "linux-*"])
        .await
        .map(|o| {
            o.stdout
                .lines()
                .filter_map(|l| {
                    let f: Vec<&str> = l.split('\t').collect();
                    (f.len() == 3 && f[0].as_bytes().get(1) == Some(&b'i') && is_kernel_meta(f[1], f[2])).then(|| f[1].to_string())
                })
                .collect()
        })
        .unwrap_or_default()
}

async fn dnf_upgrade(names: &[&str]) -> anyhow::Result<(bool, String)> {
    let mut args = vec!["upgrade", "-y", "--refresh"];
    args.extend(names);
    let o = util::run_with("dnf", &args, None, INSTALL_TIMEOUT).await?;
    Ok((o.ok(), crate::manage::combined(&o)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpkg_reports_sources_and_only_the_running_kernel() {
        let out = "ii \tlibssl3t64\t3.0.13-0ubuntu3.6\topenssl\t3.0.13-0ubuntu3.6\n\
                   rc \told-app\t1.0\told-app\t1.0\n\
                   hi \theld\t1:2.0-1+b1\theld-src\t1:2.0-1\n\
                   ii \tlinux-image-6.8.0-88-generic\t6.8.0-88.89\tlinux-signed\t6.8.0-88.89\n\
                   ii \tlinux-modules-6.8.0-88-generic\t6.8.0-88.89\tlinux\t6.8.0-88.89\n\
                   ii \tlinux-image-6.8.0-90-generic\t6.8.0-90.91\tlinux-signed\t6.8.0-90.91\n\
                   ii \tlinux-modules-6.8.0-90-generic\t6.8.0-90.91\tlinux\t6.8.0-90.91\n\
                   ii \tlinux-image-generic\t6.8.0-90.91\tlinux-meta\t6.8.0-90.91\n";
        let ups = [("libssl3t64".to_string(), "3.0.13-0ubuntu3.7".to_string())].into();
        let (p, restart) = parse_dpkg(out, &ups, "6.8.0-88-generic");
        assert!(restart);
        let names: Vec<&str> = p.iter().map(|x| x.name.as_str()).collect();
        assert_eq!(names, ["libssl3t64", "held", "linux-image-generic", "linux"]);
        assert_eq!(p[0].candidate, "3.0.13-0ubuntu3.7");
        assert_eq!((p[1].source.as_str(), p[1].source_version.as_str()), ("held-src", "1:2.0-1"));
        assert_eq!((p[3].source.as_str(), p[3].version.as_str(), p[3].candidate.as_str()), ("linux", "6.8.0-88.89", "6.8.0-90.91"));
        let (p, restart) = parse_dpkg(out, &ups, "6.8.0-90-generic");
        assert!(!restart && p[3].candidate.is_empty());
    }

    #[test]
    fn debian_kernel_uses_the_linux_source() {
        let out = "ii \tlinux-image-6.1.0-30-amd64\t6.1.124-1\tlinux-signed-amd64\t6.1.124+1\n\
                   ii \tlinux-image-amd64\t6.1.140-1\tlinux-signed-amd64\t6.1.140+1\n";
        let ups = [("linux-image-amd64".to_string(), "6.1.153-1".to_string())].into();
        let (p, _) = parse_dpkg(out, &ups, "6.1.0-30-amd64");
        let k = p.iter().find(|x| x.name == "linux").unwrap();
        assert_eq!((k.source.as_str(), k.version.as_str(), k.candidate.as_str()), ("linux", "6.1.124-1", "6.1.153-1"));
    }

    #[test]
    fn dnf_4_and_5_cve_lists() {
        let four = "CVE-2025-15467 Important/Sec. openssl-libs-1:3.0.7-28.el9.x86_64\n";
        let five = "Name           Type     Severity Package                               Issued\n\
                    CVE-2025-15467 security Important openssl-libs-1:3.5.4-2.fc43.x86_64 2026-01-28 01:00:00\n";
        let a = &parse_dnf_cves(four)[0];
        assert_eq!((a.package.as_str(), a.fixed.as_str(), a.severity.as_str()), ("openssl-libs", "1:3.0.7-28.el9", "Important"));
        let b = parse_dnf_cves(five);
        assert_eq!(b.len(), 1);
        assert_eq!((b[0].package.as_str(), b[0].fixed.as_str(), b[0].severity.as_str()), ("openssl-libs", "1:3.5.4-2.fc43", "Important"));
    }

    /// Write what this computer would report to the file in OD_SNAPSHOT.
    #[tokio::test]
    #[ignore = "reads the installed software of this computer"]
    async fn live_snapshot() {
        let s = collect().await;
        println!("{} {}: {} packages, notes {:?}", s.platform, s.version, s.packages.len(), s.notes);
        if let Ok(p) = std::env::var("OD_SNAPSHOT") {
            std::fs::write(p, serde_json::to_vec(&s).unwrap()).unwrap();
        }
    }
}
