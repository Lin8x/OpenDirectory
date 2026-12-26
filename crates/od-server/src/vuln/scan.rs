//! Match one endpoint's software against the public vulnerability data.

use std::collections::{BTreeMap, HashMap, HashSet};

use od_core::vuln::{compare_versions, Finding, InstalledPackage, PackageFix, Severity, SoftwareSnapshot};
use uuid::Uuid;

use super::apps;
use super::feeds::{cve_of, Feeds, MacRelease, MsrcFix, NvdCve, OsvInfo, OsvRef};

#[derive(Default)]
pub struct Outcome {
    pub findings: Vec<Finding>,
    /// Sources that answered completely. Findings of the others are kept as
    /// they were.
    pub complete: Vec<&'static str>,
    pub problems: Vec<String>,
}

/// The OSV ecosystem of an apt-based distribution.
pub fn ecosystem(s: &SoftwareSnapshot) -> Option<String> {
    let ubuntu = |v: &str| {
        let lts = v.strip_suffix(".04").and_then(|y| y.parse::<u32>().ok()).is_some_and(|y| y % 2 == 0);
        format!("Ubuntu:{v}{}", if lts { ":LTS" } else { "" })
    };
    match s.platform.as_str() {
        "ubuntu" if !s.version.is_empty() => Some(ubuntu(&s.version)),
        "debian" if !s.version.is_empty() => Some(format!("Debian:{}", s.version.split('.').next()?)),
        // Mint, Pop!_OS and others use Ubuntu's packages.
        _ => match s.ubuntu_codename.as_str() {
            "focal" => Some(ubuntu("20.04")),
            "jammy" => Some(ubuntu("22.04")),
            "noble" => Some(ubuntu("24.04")),
            "resolute" => Some(ubuntu("26.04")),
            _ => None,
        },
    }
}

/// Look everything up for one endpoint.
pub async fn scan(feeds: &Feeds, id: Uuid, s: &SoftwareSnapshot) -> Outcome {
    let mut out = Outcome::default();
    let kev = match feeds.kev().await {
        Ok(k) => k,
        Err(e) => {
            out.problems.push(format!("Known Exploited Vulnerabilities list: {e:#}"));
            Default::default()
        }
    };
    match s.platform.as_str() {
        "windows" => {
            match feeds.msrc().await {
                Ok(f) => {
                    out.findings.extend(windows_findings(id, s, &f));
                    out.complete.push("msrc");
                }
                Err(e) => out.problems.push(format!("Microsoft security updates: {e:#}")),
            }
            app_findings(feeds, id, s, &mut out).await;
        }
        "macos" => {
            match feeds.macos_releases().await {
                Ok(r) => {
                    let mut f = macos_findings(id, s, &r);
                    if !f.is_empty() {
                        // Apple doesn't rate its fixes; NVD does.
                        match feeds.nvd("o:apple:macos").await {
                            Ok(n) => rate(&mut f, &n),
                            Err(e) => out.problems.push(format!("Severity of macOS vulnerabilities: {e:#}")),
                        }
                    }
                    out.findings.extend(f);
                    out.complete.push("apple");
                }
                Err(e) => out.problems.push(format!("Apple security releases: {e:#}")),
            }
            app_findings(feeds, id, s, &mut out).await;
        }
        _ if s.packages.iter().any(|p| p.manager == "dnf") => dnf(feeds, id, s, &mut out).await,
        _ => match ecosystem(s) {
            Some(eco) => {
                if let Err(e) = apt(feeds, id, s, &eco, &kev, &mut out).await {
                    out.problems.push(format!("Ubuntu and Debian vulnerabilities (OSV): {e:#}"));
                }
            }
            None => out.problems.push(format!("There is no vulnerability data for this operating system ({} {})", s.platform, s.version)),
        },
    }
    for f in &mut out.findings {
        f.exploited |= kev.contains(&f.cve);
    }
    out.findings = merge(out.findings);
    out
}

/// One row per CVE and package, even when an app is installed twice.
fn merge(all: Vec<Finding>) -> Vec<Finding> {
    let mut by: BTreeMap<(String, String), Finding> = BTreeMap::new();
    for f in all {
        match by.entry((f.cve.clone(), f.package.clone())) {
            std::collections::btree_map::Entry::Vacant(v) => drop(v.insert(f)),
            std::collections::btree_map::Entry::Occupied(mut o) => {
                let o = o.get_mut();
                for p in f.packages {
                    if !o.packages.contains(&p) {
                        o.packages.push(p);
                    }
                }
                if o.fixed.is_empty() {
                    o.fixed = f.fixed;
                }
            }
        }
    }
    by.into_values().collect()
}

// ---------------------------------------------------------------- Linux, apt

fn is_kernel(p: &InstalledPackage) -> bool {
    // The agent sends the running kernel as one package with this name.
    p.name == "linux"
}

/// The source version an available update has. Binary-only rebuilds add "+b1".
fn candidate_source_version(p: &InstalledPackage) -> Option<String> {
    if p.candidate.is_empty() {
        return None;
    }
    if p.version == p.source_version {
        return Some(p.candidate.clone());
    }
    let strip = |v: &str| v.rsplit_once("+b").filter(|(_, n)| n.chars().all(|c| c.is_ascii_digit())).map(|(v, _)| v.to_string());
    (strip(&p.version).as_deref() == Some(&p.source_version)).then(|| strip(&p.candidate).unwrap_or_else(|| p.candidate.clone()))
}

async fn apt(feeds: &Feeds, id: Uuid, s: &SoftwareSnapshot, eco: &str, kev: &HashSet<String>, out: &mut Outcome) -> anyhow::Result<()> {
    let mut sources: BTreeMap<(String, String), Vec<&InstalledPackage>> = BTreeMap::new();
    for p in s.packages.iter().filter(|p| !p.source.is_empty()) {
        sources.entry((p.source.clone(), p.source_version.clone())).or_default().push(p);
    }
    let candidates: HashMap<&(String, String), String> =
        sources.iter().filter_map(|(k, ps)| Some((k, ps.iter().find_map(|p| candidate_source_version(p))?))).collect();
    let mut asks: Vec<(String, String)> = sources.keys().cloned().collect();
    asks.extend(candidates.iter().map(|(k, v)| (k.0.clone(), v.clone())));
    asks.sort();
    asks.dedup();
    let known = feeds.osv_query(eco, &asks).await?;

    // Which records an available update no longer has.
    let mut wanted: Vec<OsvRef> = vec![];
    let mut hits: Vec<(&(String, String), OsvRef, bool, String)> = vec![];
    for (k, ps) in &sources {
        let after: Option<HashSet<&str>> =
            candidates.get(k).and_then(|c| known.get(&(k.0.clone(), c.clone()))).map(|v| v.iter().map(|r| r.id.as_str()).collect());
        let kernel = ps.iter().any(|p| is_kernel(p));
        for r in known.get(k).into_iter().flatten() {
            let Some(cve) = cve_of(&r.id) else { continue };
            let fixed_by_update = after.as_ref().is_some_and(|a| !a.contains(r.id.as_str()));
            // Thousands of kernel CVEs never get a fix. Only list what an
            // update fixes, and what is being exploited.
            if kernel && !fixed_by_update && !kev.contains(cve) {
                continue;
            }
            // Distribution records of kernel CVEs are huge; the plain ones aren't.
            let detail = if kernel { OsvRef { id: cve.to_string(), modified: String::new() } } else { r.clone() };
            wanted.push(detail.clone());
            hits.push((k, detail, fixed_by_update, cve.to_string()));
        }
    }
    wanted.sort_by(|a, b| a.id.cmp(&b.id));
    wanted.dedup();
    let (mut info, mut complete) = feeds.osv_details(wanted).await;
    // Debian's records often lack a score; the plain CVE has one.
    let unrated: HashSet<String> = hits
        .iter()
        .filter(|h| h.1.id != h.3 && info.get(&h.1.id).is_some_and(|i| i.score.is_none() && i.vendor == Severity::Unrated && !i.ignored))
        .map(|h| h.3.clone())
        .collect();
    let (plain, _) = feeds.osv_details(unrated.into_iter().map(|id| OsvRef { id, modified: String::new() }).collect()).await;
    for h in &hits {
        if let (Some(i), Some(p)) = (info.get_mut(&h.1.id), plain.get(&h.3)) {
            i.score = i.score.or(p.score);
            if i.title.is_empty() {
                i.title = p.title.clone();
            }
        }
    }
    for (k, detail, by_update, cve) in hits {
        let fallback = OsvInfo::default();
        let i = match info.get(&detail.id) {
            Some(i) => i,
            // Kernel CVEs without a plain record are listed without a title.
            None if detail.id == cve => &fallback,
            None => {
                complete = false;
                continue;
            }
        };
        if i.ignored {
            continue;
        }
        out.findings.push(apt_finding(id, eco, s, k, &sources[k], candidates.get(k).filter(|_| by_update), cve, i));
    }
    if complete {
        out.complete.push("osv");
    } else {
        out.problems.push("Some Ubuntu and Debian vulnerability records couldn't be read from OSV".into());
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn apt_finding(
    id: Uuid,
    eco: &str,
    s: &SoftwareSnapshot,
    source: &(String, String),
    packages: &[&InstalledPackage],
    update: Option<&String>,
    cve: String,
    i: &OsvInfo,
) -> Finding {
    let fixed = match update {
        Some(v) => v.clone(),
        None => i.fixed.iter().find(|f| f.0 == eco && f.1 == source.0).map(|f| f.2.clone()).unwrap_or_default(),
    };
    let kernel = packages.iter().any(|p| is_kernel(p));
    // Update what has an update; before the package lists are refreshed that
    // may be nothing yet, so then every package of the source.
    let mut names: Vec<&str> = packages.iter().filter(|p| !p.candidate.is_empty()).map(|p| p.name.as_str()).collect();
    if names.is_empty() {
        names = packages.iter().map(|p| p.name.as_str()).collect();
    }
    names.sort();
    names.dedup();
    Finding {
        endpoint_id: id,
        cve,
        package: if kernel { "Linux kernel".into() } else { source.0.clone() },
        installed: source.1.clone(),
        packages: if fixed.is_empty() {
            vec![]
        } else {
            names.into_iter().map(|n| PackageFix { manager: "apt".into(), name: n.into() }).collect()
        },
        fixed,
        severity: if i.vendor != Severity::Unrated { i.vendor } else { i.score.map(Severity::from_score).unwrap_or_default() },
        score: i.score,
        exploited: false,
        title: i.title.clone(),
        source: "osv".into(),
        os_update: false,
        needs_restart: kernel && (update.is_some() || s.kernel_restart),
    }
}

// ---------------------------------------------------------------- Linux, dnf

async fn dnf(feeds: &Feeds, id: Uuid, s: &SoftwareSnapshot, out: &mut Outcome) {
    if s.notes.iter().any(|n| n.starts_with("dnf")) {
        // The endpoint couldn't read its advisories: keep what was found before.
        out.problems.push("The endpoint couldn't read its security advisories with dnf".into());
        return;
    }
    let mut cves: Vec<&str> = s.advisories.iter().map(|a| a.cve.as_str()).collect();
    cves.sort();
    cves.dedup();
    let (info, _) = feeds.osv_details(cves.into_iter().map(|c| OsvRef { id: c.into(), modified: String::new() }).collect()).await;
    out.findings.extend(dnf_findings(id, s, &info));
    out.complete.push("dnf");
}

fn dnf_findings(id: Uuid, s: &SoftwareSnapshot, info: &HashMap<String, OsvInfo>) -> Vec<Finding> {
    let installed: HashMap<&str, &str> = s.packages.iter().map(|p| (p.name.as_str(), p.version.as_str())).collect();
    // Several advisories can fix one CVE; the last is the newest.
    let mut by: BTreeMap<(&str, &str), Finding> = BTreeMap::new();
    for a in &s.advisories {
        let i = info.get(&a.cve);
        let vendor = Severity::from_word(&a.severity);
        let score = i.and_then(|i| i.score);
        by.insert(
            (&a.cve, &a.package),
            Finding {
                endpoint_id: id,
                cve: a.cve.clone(),
                package: a.package.clone(),
                installed: installed.get(a.package.as_str()).unwrap_or(&"").to_string(),
                fixed: a.fixed.clone(),
                severity: if vendor != Severity::Unrated { vendor } else { score.map(Severity::from_score).unwrap_or_default() },
                score,
                exploited: false,
                title: i.map(|i| i.title.clone()).unwrap_or_default(),
                source: "dnf".into(),
                packages: vec![PackageFix { manager: "dnf".into(), name: a.package.clone() }],
                os_update: false,
                needs_restart: a.package.starts_with("kernel"),
            },
        );
    }
    by.into_values().collect()
}

// ------------------------------------------------------------ Windows, macOS

fn windows_findings(id: Uuid, s: &SoftwareSnapshot, fixes: &[MsrcFix]) -> Vec<Finding> {
    // 10.0.26200.9445: the same Windows version has the same third number.
    let Some((family, _)) = s.version.rsplit_once('.') else { return vec![] };
    fixes
        .iter()
        .filter_map(|f| {
            // Hotpatches have a lower build than the month's full update.
            let build = f
                .builds
                .iter()
                .filter(|(server, arch, b)| *server == s.server && *arch == s.arch && b.rsplit_once('.').map(|x| x.0) == Some(family))
                .map(|b| b.2.as_str())
                .min_by(|a, b| compare_versions(a, b))?;
            compare_versions(&s.version, build).is_lt().then(|| Finding {
                endpoint_id: id,
                cve: f.cve.clone(),
                package: if s.server { "Windows Server".into() } else { "Windows".into() },
                installed: s.version.clone(),
                fixed: build.to_string(),
                severity: if f.severity != Severity::Unrated { f.severity } else { f.score.map(Severity::from_score).unwrap_or_default() },
                score: f.score,
                exploited: f.exploited,
                title: f.title.clone(),
                source: "msrc".into(),
                packages: vec![],
                os_update: true,
                needs_restart: true,
            })
        })
        .collect()
}

fn macos_findings(id: Uuid, s: &SoftwareSnapshot, releases: &[MacRelease]) -> Vec<Finding> {
    let major = |v: &str| v.split('.').next().unwrap_or("").to_string();
    let mut newer: Vec<&MacRelease> =
        releases.iter().filter(|r| major(&r.version) == major(&s.version) && compare_versions(&r.version, &s.version).is_gt()).collect();
    newer.sort_by(|a, b| compare_versions(&a.version, &b.version));
    let mut seen = HashSet::new();
    let mut out = vec![];
    for r in newer {
        for (cve, exploited) in &r.cves {
            if seen.insert(cve) {
                out.push(Finding {
                    endpoint_id: id,
                    cve: cve.clone(),
                    package: "macOS".into(),
                    installed: s.version.clone(),
                    fixed: r.version.clone(),
                    severity: Severity::Unrated,
                    score: None,
                    exploited: *exploited,
                    title: String::new(),
                    source: "apple".into(),
                    packages: vec![],
                    os_update: true,
                    needs_restart: true,
                });
            }
        }
    }
    out
}

fn rate(findings: &mut [Finding], nvd: &[NvdCve]) {
    let by: HashMap<&str, &NvdCve> = nvd.iter().map(|n| (n.cve.as_str(), n)).collect();
    for f in findings {
        if let Some(n) = by.get(f.cve.as_str()) {
            f.score = n.score;
            f.severity = n.score.map(Severity::from_score).unwrap_or_default();
            f.title = n.title.clone();
        }
    }
}

async fn app_findings(feeds: &Feeds, id: Uuid, s: &SoftwareSnapshot, out: &mut Outcome) {
    for p in &s.packages {
        let Some(app) = apps::find(p) else { continue };
        let Some(version) = plain_version(&p.version) else { continue };
        match feeds.nvd(&format!("a:{}", app.cpe)).await {
            Ok(list) => out.findings.extend(app_matches(id, s, p, app.label, &version, &list)),
            Err(e) => {
                // It's down: the rest would only wait for it one by one.
                out.problems.push(format!("National Vulnerability Database: {e:#}"));
                return;
            }
        }
    }
    out.complete.push("nvd");
}

/// "3.12.4" from "3.12.4", "v3.12.4" or "3.12.4 (64-bit)".
fn plain_version(v: &str) -> Option<String> {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let end = v.find(|c: char| !c.is_ascii_digit() && c != '.').unwrap_or(v.len());
    let v = v[..end].trim_matches('.');
    v.starts_with(|c: char| c.is_ascii_digit()).then(|| v.to_string())
}

fn app_matches(id: Uuid, s: &SoftwareSnapshot, p: &InstalledPackage, label: &str, version: &str, list: &[NvdCve]) -> Vec<Finding> {
    let text = format!("{} {}", p.name, p.id).to_ascii_lowercase();
    let esr = text.contains("esr");
    list.iter()
        .filter_map(|c| {
            let mut fixed = c.affects(version, esr, &s.platform)?;
            // NVD sometimes only knows the last affected version.
            if fixed.is_empty()
                && !p.candidate.is_empty()
                && plain_version(&p.candidate).is_some_and(|v| c.affects(&v, esr, &s.platform).is_none())
            {
                fixed = p.candidate.clone();
            }
            let managed = matches!(p.manager.as_str(), "winget" | "brew" | "brew_cask");
            Some(Finding {
                endpoint_id: id,
                cve: c.cve.clone(),
                package: label.to_string(),
                installed: p.version.clone(),
                packages: if managed && !fixed.is_empty() {
                    vec![PackageFix { manager: p.manager.clone(), name: p.package_id().to_string() }]
                } else {
                    vec![]
                },
                fixed,
                severity: c.score.map(Severity::from_score).unwrap_or_default(),
                score: c.score,
                exploited: false,
                title: c.title.clone(),
                source: "nvd".into(),
                os_update: false,
                needs_restart: false,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vuln::feeds::NvdRange;

    fn snap(platform: &str, version: &str) -> SoftwareSnapshot {
        SoftwareSnapshot { platform: platform.into(), version: version.into(), arch: "x86_64".into(), ..Default::default() }
    }

    #[test]
    fn ecosystems() {
        assert_eq!(ecosystem(&snap("ubuntu", "24.04")).as_deref(), Some("Ubuntu:24.04:LTS"));
        assert_eq!(ecosystem(&snap("ubuntu", "25.10")).as_deref(), Some("Ubuntu:25.10"));
        assert_eq!(ecosystem(&snap("ubuntu", "25.04")).as_deref(), Some("Ubuntu:25.04"));
        assert_eq!(ecosystem(&snap("debian", "12")).as_deref(), Some("Debian:12"));
        assert_eq!(
            ecosystem(&SoftwareSnapshot { ubuntu_codename: "noble".into(), ..snap("linuxmint", "22.1") }).as_deref(),
            Some("Ubuntu:24.04:LTS")
        );
        assert_eq!(ecosystem(&snap("arch", "")), None);
    }

    #[test]
    fn windows_compares_builds_of_the_same_edition() {
        let fix = |server, build: &str| MsrcFix {
            cve: "CVE-2026-1".into(),
            title: "x".into(),
            score: Some(7.8),
            severity: Severity::High,
            exploited: false,
            builds: vec![(server, "x86_64".into(), build.into()), (server, "aarch64".into(), "10.0.26200.99999".into())],
        };
        let id = Uuid::new_v4();
        let s = snap("windows", "10.0.26200.9445");
        let f = windows_findings(id, &s, &[fix(false, "10.0.26200.10248")]);
        assert_eq!((f.len(), f[0].fixed.as_str(), f[0].os_update, f[0].fixable()), (1, "10.0.26200.10248", true, true));
        assert!(windows_findings(id, &s, &[fix(true, "10.0.26200.10248"), fix(false, "10.0.26100.10248"), fix(false, "10.0.26200.9445")])
            .is_empty());
    }

    #[test]
    fn macos_lists_newer_releases_of_the_same_major() {
        let r = |v: &str, c: &str| MacRelease { version: v.into(), cves: vec![(c.into(), false)] };
        let f = macos_findings(
            Uuid::new_v4(),
            &snap("macos", "26.7.3"),
            &[r("27.3", "CVE-2026-1"), r("26.7.5", "CVE-2026-2"), r("26.7.4", "CVE-2026-2"), r("26.7.3", "CVE-2026-3")],
        );
        assert_eq!(f.len(), 1);
        assert_eq!((f[0].cve.as_str(), f[0].fixed.as_str()), ("CVE-2026-2", "26.7.4"));
    }

    #[test]
    fn apps_name_the_fix_only_when_a_package_manager_has_it() {
        let c = NvdCve {
            cve: "CVE-2026-1".into(),
            title: "t".into(),
            score: Some(8.8),
            ranges: vec![NvdRange { through: Some("25.01".into()), ..Default::default() }],
        };
        let mut p = InstalledPackage {
            name: "7-Zip".into(),
            version: "24.08".into(),
            manager: "winget".into(),
            id: "7zip.7zip".into(),
            candidate: "26.00".into(),
            ..Default::default()
        };
        let s = snap("windows", "10.0.26200.1");
        let f = app_matches(Uuid::nil(), &s, &p, "7-Zip", "24.08", std::slice::from_ref(&c));
        assert_eq!((f[0].fixed.as_str(), f[0].packages[0].name.as_str()), ("26.00", "7zip.7zip"));
        p.manager = String::new();
        p.candidate = String::new();
        let f = app_matches(Uuid::nil(), &s, &p, "7-Zip", "24.08", &[c]);
        assert!(f[0].fixed.is_empty() && !f[0].fixable());
        assert_eq!(plain_version("v3.12.4 (64-bit)").as_deref(), Some("3.12.4"));
    }

    #[test]
    fn apt_updates_only_what_has_an_update() {
        let p = |name: &str, candidate: &str| InstalledPackage {
            name: name.into(),
            version: "3.0-1".into(),
            source: "openssl".into(),
            source_version: "3.0-1".into(),
            manager: "apt".into(),
            candidate: candidate.into(),
            ..Default::default()
        };
        let (a, b) = (p("libssl3t64", "3.0-2"), p("openssl", ""));
        let i = OsvInfo {
            vendor: Severity::Medium,
            score: Some(9.8),
            fixed: vec![("Ubuntu:24.04:LTS".into(), "openssl".into(), "3.0-2".into())],
            ..Default::default()
        };
        let key = ("openssl".to_string(), "3.0-1".to_string());
        let s = snap("ubuntu", "24.04");
        let f = apt_finding(Uuid::nil(), "Ubuntu:24.04:LTS", &s, &key, &[&a, &b], None, "CVE-2026-1".into(), &i);
        assert_eq!(
            (f.packages.len(), f.packages[0].name.as_str(), f.fixed.as_str(), f.severity),
            (1, "libssl3t64", "3.0-2", Severity::Medium)
        );
        let f = apt_finding(Uuid::nil(), "Debian:12", &s, &key, &[&a, &b], None, "CVE-2026-1".into(), &i);
        assert!(!f.fixable() && f.packages.is_empty());
        let rebuilt = InstalledPackage { version: "3.0-1+b2".into(), candidate: "3.0-2+b1".into(), ..a };
        assert_eq!(candidate_source_version(&rebuilt).as_deref(), Some("3.0-2"));
    }

    /// Look up real data for a Windows and a Mac computer with old software,
    /// and for the snapshot in OD_SNAPSHOT. The cache goes to OD_VULN_CACHE.
    #[tokio::test]
    #[ignore = "asks the public vulnerability databases"]
    async fn live_scan() {
        let feeds = match std::env::var("OD_VULN_CACHE") {
            Ok(d) => Feeds::load(std::path::Path::new(&d)),
            Err(_) => Feeds::default(),
        };
        let app = |name: &str, id: &str, version: &str, manager: &str, candidate: &str| InstalledPackage {
            name: name.into(),
            id: id.into(),
            version: version.into(),
            manager: manager.into(),
            candidate: candidate.into(),
            ..Default::default()
        };
        let mut all = vec![
            SoftwareSnapshot {
                packages: vec![
                    app("Mozilla Firefox (x64 en-US)", "Mozilla.Firefox", "140.0", "winget", "150.0"),
                    app("7-Zip 24.08", "", "24.08", "", ""),
                ],
                ..snap("windows", "10.0.26200.7000")
            },
            SoftwareSnapshot {
                packages: [
                    ("libssl3t64", "openssl", "3.0.13-0ubuntu3", "3.0.13-0ubuntu3.6"),
                    ("linux", "linux", "6.8.0-40.40", "6.8.0-90.91"),
                ]
                .map(|(name, source, version, candidate)| InstalledPackage {
                    source: source.into(),
                    source_version: version.into(),
                    ..app(name, "", version, "apt", candidate)
                })
                .into(),
                ..snap("ubuntu", "24.04")
            },
            SoftwareSnapshot {
                arch: "aarch64".into(),
                packages: vec![app("vlc", "vlc", "3.0.20", "brew_cask", "3.0.21")],
                ..snap("macos", "26.7.3")
            },
        ];
        if let Ok(p) = std::env::var("OD_SNAPSHOT") {
            all.push(serde_json::from_slice(&std::fs::read(p).unwrap()).unwrap());
        }
        for s in &all {
            let t = std::time::Instant::now();
            let o = scan(&feeds, Uuid::nil(), s).await;
            println!(
                "\n{} {}: {} findings in {:.1?}; complete {:?}, problems {:?}",
                s.platform,
                s.version,
                o.findings.len(),
                t.elapsed(),
                o.complete,
                o.problems
            );
            let mut by: BTreeMap<(&str, Severity), (usize, usize, usize)> = BTreeMap::new();
            for f in &o.findings {
                let e = by.entry((&f.source, f.severity)).or_default();
                *e = (e.0 + 1, e.1 + f.fixable() as usize, e.2 + f.exploited as usize);
            }
            by.iter().for_each(|(k, v)| println!("  {k:?}: {} found, {} fixable, {} exploited", v.0, v.1, v.2));
            let mut top: Vec<&Finding> = o.findings.iter().collect();
            top.sort_by_key(|f| std::cmp::Reverse(crate::vuln::rank(f)));
            for f in top.iter().take(6) {
                println!(
                    "  {} {:?} {:?} {} {} -> {:?} {:?} | {}",
                    f.cve,
                    f.severity,
                    f.score,
                    f.package,
                    f.installed,
                    f.fixed,
                    f.packages.len(),
                    f.title
                );
            }
            assert!(!o.findings.is_empty() && o.problems.is_empty(), "{:?}", o.problems);
        }
    }
}
