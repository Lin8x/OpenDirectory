//! Public vulnerability data: OSV (Ubuntu and Debian packages), Microsoft
//! security updates, Apple security releases (SOFA), the National
//! Vulnerability Database (apps) and CISA's Known Exploited Vulnerabilities.
//!
//! Answers are condensed and kept in `vuln-cache.db`, apart from the
//! directory database, so they aren't backed up or replicated.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{bail, Context, Result};
use chrono::{Datelike, Utc};
use futures_util::StreamExt;
use od_core::vuln::{compare_versions, Severity};
use rusqlite::OptionalExtension;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};

use super::cvss::v3_score;

const OSV: &str = "https://api.osv.dev/v1";
const NVD: &str = "https://services.nvd.nist.gov/rest/json/cves/2.0";
const MSRC: &str = "https://api.msrc.microsoft.com/cvrf/v3.0/cvrf";
const SOFA: &str = "https://sofafeed.macadmins.io/v1/macos_data_feed.json";
const KEV: &str = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

const HOUR: i64 = 3600;
/// Answers younger than this are used without asking again.
const FRESH: i64 = 20 * HOUR;
/// How old an answer may be when a source can't be reached.
const STALE: i64 = 14 * 24 * HOUR;
/// Windows updates are cumulative, so half a year covers what is still useful.
const MSRC_MONTHS: u32 = 6;
/// NVD allows 5 requests in 30 seconds without a key.
const NVD_PAUSE: Duration = Duration::from_millis(6500);

pub struct Feeds {
    cache: Mutex<rusqlite::Connection>,
    http: reqwest::Client,
    nvd_last: tokio::sync::Mutex<Option<tokio::time::Instant>>,
}

impl Default for Feeds {
    fn default() -> Self {
        Self::with(rusqlite::Connection::open_in_memory().expect("in-memory database"))
    }
}

fn open(path: &Path) -> rusqlite::Result<rusqlite::Connection> {
    let c = rusqlite::Connection::open(path)?;
    c.execute_batch(
        "PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);",
    )?;
    Ok(c)
}

impl Feeds {
    pub fn load(data_dir: &Path) -> Self {
        let path = data_dir.join("vuln-cache.db");
        let conn = open(&path).or_else(|e| {
            // Only a cache: start over when it can't be read.
            tracing::warn!("vulnerability cache: {e}; starting a new one");
            let _ = std::fs::remove_file(&path);
            open(&path)
        });
        conn.map(Self::with).unwrap_or_default()
    }

    fn with(conn: rusqlite::Connection) -> Self {
        let _ = conn.execute_batch("CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);");
        let http = reqwest::Client::builder()
            .user_agent(concat!("OpenDirectory-Server/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(20))
            .timeout(Duration::from_secs(300))
            .build()
            .unwrap_or_default();
        Feeds { cache: Mutex::new(conn), http, nvd_last: Default::default() }
    }

    fn get<T: DeserializeOwned>(&self, key: &str, max_age: i64) -> Option<T> {
        let c = self.cache.lock().unwrap_or_else(|e| e.into_inner());
        let v: Option<String> = c
            .query_row("SELECT value FROM cache WHERE key = ? AND at > ?", rusqlite::params![key, Utc::now().timestamp() - max_age], |r| {
                r.get(0)
            })
            .optional()
            .ok()
            .flatten();
        serde_json::from_str(&v?).ok()
    }

    pub(super) fn put<T: Serialize>(&self, key: &str, v: &T) {
        let Ok(text) = serde_json::to_string(v) else { return };
        let c = self.cache.lock().unwrap_or_else(|e| e.into_inner());
        if let Err(e) =
            c.execute("INSERT OR REPLACE INTO cache(key, value, at) VALUES(?, ?, ?)", rusqlite::params![key, text, Utc::now().timestamp()])
        {
            tracing::debug!("vulnerability cache: {e}");
        }
    }

    pub fn prune(&self) {
        let c = self.cache.lock().unwrap_or_else(|e| e.into_inner());
        let _ = c.execute("DELETE FROM cache WHERE at < ?", [Utc::now().timestamp() - 60 * 24 * HOUR]);
    }

    /// Send, retrying when the service is busy. `None` for 404.
    async fn send(&self, req: reqwest::RequestBuilder) -> Result<Option<reqwest::Response>> {
        let mut wait = Duration::from_secs(3);
        for attempt in 0..4 {
            let r = req.try_clone().context("request can't be repeated")?.send().await;
            match r {
                Ok(r) if r.status().is_success() => return Ok(Some(r)),
                Ok(r) if r.status().as_u16() == 404 => return Ok(None),
                Ok(r) => {
                    let s = r.status();
                    let busy = s.is_server_error() || matches!(s.as_u16(), 403 | 429);
                    if !busy || attempt == 3 {
                        bail!("{} answered {s}", r.url().host_str().unwrap_or("the server"));
                    }
                }
                Err(e) if attempt == 3 => return Err(e.without_url().into()),
                Err(_) => {}
            }
            tokio::time::sleep(wait).await;
            wait *= 3;
        }
        bail!("no answer")
    }

    /// The cached value, or a fresh one; an old one when the source is down.
    async fn cached<T, F>(&self, key: &str, fetch: F) -> Result<T>
    where
        T: Serialize + DeserializeOwned,
        F: std::future::Future<Output = Result<T>>,
    {
        if let Some(v) = self.get(key, FRESH) {
            return Ok(v);
        }
        match fetch.await {
            Ok(v) => {
                self.put(key, &v);
                Ok(v)
            }
            Err(e) => match self.get(key, STALE) {
                Some(v) => {
                    tracing::debug!("{key}: {e:#}; using the last copy");
                    Ok(v)
                }
                None => Err(e),
            },
        }
    }

    async fn json(&self, req: reqwest::RequestBuilder) -> Result<Value> {
        Ok(self.send(req).await?.context("not found")?.json().await.map_err(|e| e.without_url())?)
    }

    /// CVEs known to be exploited.
    pub async fn kev(&self) -> Result<HashSet<String>> {
        self.cached("kev", async {
            let v = self.json(self.http.get(KEV)).await?;
            Ok(v["vulnerabilities"]
                .as_array()
                .context("unexpected answer from CISA")?
                .iter()
                .filter_map(|x| x["cveID"].as_str().map(String::from))
                .collect())
        })
        .await
    }

    // ------------------------------------------------------------------ OSV

    /// The vulnerabilities that affect each source package version.
    pub async fn osv_query(&self, ecosystem: &str, items: &[(String, String)]) -> Result<HashMap<(String, String), Vec<OsvRef>>> {
        let key = |i: &(String, String)| format!("osvq:{ecosystem}:{}:{}", i.0, i.1);
        let mut out = HashMap::new();
        let mut todo: Vec<((String, String), Option<String>)> = vec![];
        for i in items {
            match self.get::<Vec<OsvRef>>(&key(i), FRESH) {
                Some(v) => drop(out.insert(i.clone(), v)),
                None => todo.push((i.clone(), None)),
            }
        }
        let mut fresh: HashMap<(String, String), Vec<OsvRef>> = HashMap::new();
        while !todo.is_empty() {
            let batch: Vec<_> = todo.drain(..todo.len().min(500)).collect();
            let queries: Vec<Value> = batch
                .iter()
                .map(|((name, version), page)| {
                    let mut q = json!({ "package": { "name": name, "ecosystem": ecosystem }, "version": version });
                    if let Some(p) = page {
                        q["page_token"] = json!(p);
                    }
                    q
                })
                .collect();
            let v = self.json(self.http.post(format!("{OSV}/querybatch")).json(&json!({ "queries": queries }))).await?;
            let results = v["results"].as_array().filter(|r| r.len() == batch.len()).context("unexpected answer from OSV")?;
            for ((item, _), r) in batch.into_iter().zip(results) {
                let refs = r["vulns"].as_array().into_iter().flatten().filter_map(|x| {
                    let id = x["id"].as_str()?;
                    // One record per CVE; notices such as USN repeat them.
                    cve_of(id)?;
                    Some(OsvRef { id: id.into(), modified: x["modified"].as_str().unwrap_or("").into() })
                });
                fresh.entry(item.clone()).or_default().extend(refs);
                if let Some(p) = r["next_page_token"].as_str().filter(|p| !p.is_empty()) {
                    todo.push((item, Some(p.into())));
                }
            }
        }
        for (k, v) in fresh {
            self.put(&key(&k), &v);
            out.insert(k, v);
        }
        Ok(out)
    }

    /// Details of many records, a few at a time. Also says whether every one
    /// could be read. An empty `modified` accepts a copy up to two weeks old.
    pub async fn osv_details(&self, refs: Vec<OsvRef>) -> (HashMap<String, OsvInfo>, bool) {
        let got: Vec<_> = futures_util::stream::iter(refs)
            .map(|r| async move {
                let v = self.osv_detail(&r).await;
                (r.id, v)
            })
            .buffer_unordered(12)
            .collect()
            .await;
        let mut complete = true;
        let mut out = HashMap::new();
        for (id, r) in got {
            match r {
                Ok(Some(i)) => drop(out.insert(id, i)),
                Ok(None) => {}
                Err(e) => {
                    tracing::debug!("OSV {id}: {e:#}");
                    complete = false;
                }
            }
        }
        (out, complete)
    }

    async fn osv_detail(&self, r: &OsvRef) -> Result<Option<OsvInfo>> {
        let key = format!("osv:{}", r.id);
        if let Some((modified, info)) =
            self.get::<(String, Option<OsvInfo>)>(&key, if r.modified.is_empty() { STALE } else { i64::MAX / 2 })
        {
            if modified == r.modified {
                return Ok(info);
            }
        }
        let info = match self.send(self.http.get(format!("{OSV}/vulns/{}", r.id))).await? {
            Some(resp) => Some(parse_osv(&resp.json().await.map_err(|e| e.without_url())?)),
            None => None,
        };
        self.put(&key, &(&r.modified, &info));
        Ok(info)
    }

    // ------------------------------------------------------------ Microsoft

    /// Windows fixes from the last months.
    pub async fn msrc(&self) -> Result<Vec<MsrcFix>> {
        let now = Utc::now();
        let (mut y, mut m) = (now.year(), now.month());
        let mut out = vec![];
        for back in 0..MSRC_MONTHS {
            let id =
                format!("{y}-{}", ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m as usize - 1]);
            let r = self
                .cached(&format!("msrc:{id}"), async {
                    match self.send(self.http.get(format!("{MSRC}/{id}")).header("accept", "application/json")).await? {
                        Some(r) => Ok(parse_msrc(&r.json().await.map_err(|e| e.without_url())?)),
                        None => Ok(vec![]),
                    }
                })
                .await;
            match r {
                Ok(v) => out.extend(v),
                // This month's list may not be out before Patch Tuesday.
                Err(e) if back == 0 && now.day() < 15 => tracing::debug!("MSRC {id}: {e:#}"),
                Err(e) => return Err(e),
            }
            (y, m) = if m == 1 { (y - 1, 12) } else { (y, m - 1) };
        }
        Ok(out)
    }

    // ---------------------------------------------------------------- Apple

    pub async fn macos_releases(&self) -> Result<Vec<MacRelease>> {
        self.cached("sofa", async {
            let v = parse_sofa(&self.json(self.http.get(SOFA)).await?);
            if v.is_empty() {
                bail!("unexpected answer from the macOS release feed");
            }
            Ok(v)
        })
        .await
    }

    // ------------------------------------------------------------------ NVD

    /// Everything NVD lists for a product, `cpe` being `a:vendor:product`.
    /// Asking for one version leaves out CVEs that name a range of versions,
    /// so versions are compared here.
    pub async fn nvd(&self, cpe: &str) -> Result<Vec<NvdCve>> {
        self.cached(&format!("nvd:{cpe}"), async {
            let product = cpe.split_once(':').map(|c| c.1).unwrap_or(cpe);
            let mut out = vec![];
            let mut start = 0;
            loop {
                let v = {
                    let mut last = self.nvd_last.lock().await;
                    if let Some(t) = *last {
                        tokio::time::sleep_until(t + NVD_PAUSE).await;
                    }
                    let r = self
                        .json(
                            self.http
                                .get(NVD)
                                .query(&[("virtualMatchString", format!("cpe:2.3:{cpe}")), ("startIndex", start.to_string())]),
                        )
                        .await;
                    *last = Some(tokio::time::Instant::now());
                    r?
                };
                out.extend(parse_nvd(&v, product));
                let page = v["resultsPerPage"].as_u64().unwrap_or(0);
                start += page;
                if page == 0 || start >= v["totalResults"].as_u64().unwrap_or(0) {
                    return Ok(out);
                }
            }
        })
        .await
    }
}

/// The CVE an Ubuntu, Debian or plain OSV record is about.
pub fn cve_of(osv_id: &str) -> Option<&str> {
    let c = osv_id.strip_prefix("UBUNTU-").or(osv_id.strip_prefix("DEBIAN-")).unwrap_or(osv_id);
    c.starts_with("CVE-").then_some(c)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OsvRef {
    pub id: String,
    pub modified: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OsvInfo {
    pub title: String,
    pub score: Option<f64>,
    /// The distribution's own rating.
    pub vendor: Severity,
    /// Rejected, or marked as not a security problem.
    pub ignored: bool,
    /// (ecosystem, source package, fixed version)
    pub fixed: Vec<(String, String, String)>,
}

/// The first sentence, short enough for a table.
fn title_from(details: &str) -> String {
    let text = details.split_whitespace().collect::<Vec<_>>().join(" ");
    let first = text.split_once(". ").map(|x| x.0).unwrap_or(&text).trim_end_matches('.');
    if first.chars().count() <= 160 {
        return first.to_string();
    }
    let cut: String = first.chars().take(157).collect();
    format!("{}…", cut.rsplit_once(' ').map(|x| x.0).unwrap_or(&cut))
}

pub fn parse_osv(v: &Value) -> OsvInfo {
    let list = |x: &Value| x.as_array().cloned().unwrap_or_default();
    let mut i = OsvInfo { ignored: !v["withdrawn"].is_null(), ..Default::default() };
    i.title = match v["summary"].as_str().filter(|s| !s.trim().is_empty()) {
        Some(s) => title_from(s),
        None => title_from(v["details"].as_str().unwrap_or("")),
    };
    for s in list(&v["severity"]) {
        let score = s["score"].as_str().unwrap_or("");
        match s["type"].as_str().unwrap_or("") {
            "CVSS_V3" => i.score = v3_score(score).or(i.score),
            "Ubuntu" => i.vendor = Severity::from_word(score),
            _ => {}
        }
    }
    let affected = list(&v["affected"]);
    for a in &affected {
        let (Some(eco), Some(name)) = (a["package"]["ecosystem"].as_str(), a["package"]["name"].as_str()) else { continue };
        for f in list(&a["ranges"]).iter().flat_map(|r| list(&r["events"])).filter_map(|e| e["fixed"].as_str().map(String::from)) {
            i.fixed.push((eco.into(), name.into(), f));
        }
    }
    let urgency = |a: &Value| a["ecosystem_specific"]["urgency"].as_str().map(String::from);
    if !affected.is_empty() && affected.iter().all(|a| urgency(a).as_deref() == Some("unimportant")) {
        i.ignored = true;
    }
    i
}

/// One CVE that a Windows update fixes.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MsrcFix {
    pub cve: String,
    pub title: String,
    pub score: Option<f64>,
    pub severity: Severity,
    pub exploited: bool,
    /// (server edition, architecture, fixed build)
    pub builds: Vec<(bool, String, String)>,
}

pub fn parse_msrc(v: &Value) -> Vec<MsrcFix> {
    fn list(x: &Value) -> &[Value] {
        x.as_array().map(|a| a.as_slice()).unwrap_or(&[])
    }
    let mut products: HashMap<&str, (bool, &str)> = HashMap::new();
    for p in list(&v["ProductTree"]["FullProductName"]) {
        let (Some(id), Some(name)) = (p["ProductID"].as_str(), p["Value"].as_str()) else { continue };
        let server = name.starts_with("Windows Server");
        if server || name.starts_with("Windows 1") {
            let arch = match () {
                _ if name.contains("ARM64") => "aarch64",
                _ if name.contains("32-bit") => "x86",
                _ => "x86_64",
            };
            products.insert(id, (server, arch));
        }
    }
    let ours = |p: &Value| p.as_str().is_some_and(|p| products.contains_key(p));
    let mut out = vec![];
    for x in list(&v["Vulnerability"]) {
        let mut builds: Vec<(bool, String, String)> = vec![];
        for r in list(&x["Remediations"]) {
            let Some(b) = r["FixedBuild"].as_str().filter(|b| b.starts_with("10.0.") && b.split('.').count() == 4) else { continue };
            for p in list(&r["ProductID"]).iter().filter_map(|p| products.get(p.as_str()?)) {
                builds.push((p.0, p.1.to_string(), b.to_string()));
            }
        }
        let Some(cve) = x["CVE"].as_str().filter(|c| c.starts_with("CVE-") && !builds.is_empty()) else { continue };
        builds.sort();
        builds.dedup();
        // Descriptions of one kind of threat, for Windows only.
        let threats = |t: i64| -> Vec<&str> {
            list(&x["Threats"])
                .iter()
                .filter(|y| y["Type"].as_i64() == Some(t) && (list(&y["ProductID"]).is_empty() || list(&y["ProductID"]).iter().any(ours)))
                .filter_map(|y| y["Description"]["Value"].as_str())
                .collect()
        };
        out.push(MsrcFix {
            cve: cve.into(),
            title: x["Title"]["Value"].as_str().unwrap_or("").trim().into(),
            score: list(&x["CVSSScoreSets"])
                .iter()
                .filter(|c| list(&c["ProductID"]).is_empty() || list(&c["ProductID"]).iter().any(ours))
                .filter_map(|c| c["BaseScore"].as_f64())
                .reduce(f64::max),
            severity: threats(3).into_iter().map(Severity::from_word).max().unwrap_or_default(),
            exploited: threats(1).iter().any(|t| t.contains("Exploited:Yes")),
            builds,
        });
    }
    out
}

/// One macOS version and what it fixed.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MacRelease {
    pub version: String,
    /// CVE → known to be exploited.
    pub cves: Vec<(String, bool)>,
}

pub fn parse_sofa(v: &Value) -> Vec<MacRelease> {
    let mut out = vec![];
    for r in v["OSVersions"].as_array().into_iter().flatten().flat_map(|o| o["SecurityReleases"].as_array().into_iter().flatten()) {
        let exploited: HashSet<&str> = r["ActivelyExploitedCVEs"].as_array().into_iter().flatten().filter_map(|x| x.as_str()).collect();
        let (Some(version), Some(cves)) = (r["ProductVersion"].as_str(), r["CVEs"].as_object()) else { continue };
        out.push(MacRelease {
            version: version.into(),
            cves: cves
                .iter()
                .filter(|(c, _)| c.starts_with("CVE-"))
                .map(|(c, e)| (c.clone(), e.as_bool().unwrap_or(false) || exploited.contains(c.as_str())))
                .collect(),
        });
    }
    out
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct NvdRange {
    /// Only this version, when set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exact: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub through: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
    /// Extended-support builds only (Firefox ESR), or never them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub esr: Option<bool>,
    /// Operating systems it needs; empty means any.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub os: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NvdCve {
    pub cve: String,
    pub title: String,
    pub score: Option<f64>,
    pub ranges: Vec<NvdRange>,
}

/// CPE target software and operating system products, as our platforms.
fn cpe_os(product: &str) -> &'static str {
    match product {
        p if p.starts_with("windows") => "windows",
        "macos" | "mac_os" | "mac_os_x" | "mac" => "macos",
        _ => "other",
    }
}

/// Condense an NVD answer; `product` is `vendor:product`.
pub fn parse_nvd(v: &Value, product: &str) -> Vec<NvdCve> {
    fn list(x: &Value) -> &[Value] {
        x.as_array().map(|a| a.as_slice()).unwrap_or(&[])
    }
    let mut out = vec![];
    for c in list(&v["vulnerabilities"]).iter().map(|x| &x["cve"]) {
        let Some(id) = c["id"].as_str() else { continue };
        if c["vulnStatus"] == "Rejected" || list(&c["cveTags"]).iter().any(|t| list(&t["tags"]).iter().any(|t| t == "disputed")) {
            continue;
        }
        let score = ["cvssMetricV31", "cvssMetricV30", "cvssMetricV40", "cvssMetricV2"].iter().find_map(|m| {
            let l = list(&c["metrics"][m]);
            l.iter().find(|x| x["type"] == "Primary").or(l.first())?["cvssData"]["baseScore"].as_f64()
        });
        let mut ranges = vec![];
        for conf in list(&c["configurations"]) {
            // "Running on" is a second node that isn't itself vulnerable.
            let mut os: Vec<String> = vec![];
            if conf["operator"] == "AND" {
                for m in list(&conf["nodes"]).iter().flat_map(|n| list(&n["cpeMatch"])) {
                    let crit = m["criteria"].as_str().unwrap_or("");
                    if crit.starts_with("cpe:2.3:o:") && m["vulnerable"] != true {
                        os.push(cpe_os(crit.split(':').nth(4).unwrap_or("")).into());
                    }
                }
            }
            for m in list(&conf["nodes"]).iter().filter(|n| n["negate"] != true).flat_map(|n| list(&n["cpeMatch"])) {
                let crit = m["criteria"].as_str().unwrap_or("");
                let f: Vec<&str> = crit.split(':').collect();
                if m["vulnerable"] != true || f.len() < 13 || format!("{}:{}", f[3], f[4]) != product {
                    continue;
                }
                let s = |k: &str| m[k].as_str().map(String::from);
                let mut r = NvdRange {
                    from: s("versionStartIncluding"),
                    after: s("versionStartExcluding"),
                    through: s("versionEndIncluding"),
                    before: s("versionEndExcluding"),
                    os: os.clone(),
                    ..Default::default()
                };
                match f[5] {
                    "*" if r.from.is_none() && r.after.is_none() && r.through.is_none() && r.before.is_none() => continue,
                    "*" => {}
                    "-" => continue,
                    // An update field such as rc1 or beta is another build.
                    v if matches!(f[6], "*" | "-") => r.exact = Some(v.replace('\\', "")),
                    _ => continue,
                }
                r.esr = match f[9] {
                    "esr" => Some(true),
                    "-" => Some(false),
                    _ => None,
                };
                match f[10] {
                    "*" | "-" => {}
                    t => r.os = vec![cpe_os(t).into()],
                }
                r.os.sort();
                r.os.dedup();
                ranges.push(r);
            }
        }
        if ranges.is_empty() {
            continue;
        }
        let text = list(&c["descriptions"]).iter().find(|d| d["lang"] == "en").and_then(|d| d["value"].as_str()).unwrap_or("");
        out.push(NvdCve { cve: id.into(), title: title_from(text), score, ranges });
    }
    out
}

impl NvdCve {
    /// Whether an installed version is affected, and the version that fixes
    /// it (empty when NVD doesn't say).
    pub fn affects(&self, version: &str, esr: bool, os: &str) -> Option<String> {
        use std::cmp::Ordering::*;
        self.ranges
            .iter()
            .find(|r| {
                let cmp = |v: &Option<String>| v.as_ref().map(|v| compare_versions(version, v));
                !matches!(cmp(&r.exact), Some(Less | Greater))
                    && !matches!(cmp(&r.from), Some(Less))
                    && !matches!(cmp(&r.after), Some(Less | Equal))
                    && !matches!(cmp(&r.through), Some(Greater))
                    && !matches!(cmp(&r.before), Some(Greater | Equal))
                    && r.esr.unwrap_or(esr) == esr
                    && (r.os.is_empty() || r.os.iter().any(|o| o == os))
            })
            .map(|r| r.before.clone().unwrap_or_default())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn osv_records() {
        let i = parse_osv(&json!({
            "id": "UBUNTU-CVE-2026-1", "details": "A flaw in the parser.  More text.",
            "severity": [{"type": "CVSS_V3", "score": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"}, {"type": "Ubuntu", "score": "high"}],
            "affected": [{"package": {"ecosystem": "Ubuntu:24.04:LTS", "name": "openssl"}, "ranges": [{"events": [{"introduced": "0"}, {"fixed": "3.0.13-0ubuntu3.7"}]}]}]
        }));
        assert_eq!((i.title.as_str(), i.score, i.vendor, i.ignored), ("A flaw in the parser", Some(9.8), Severity::High, false));
        assert_eq!(i.fixed[0].2, "3.0.13-0ubuntu3.7");
        let i = parse_osv(
            &json!({"affected": [{"package": {"ecosystem": "Debian:12", "name": "x"}, "ecosystem_specific": {"urgency": "unimportant"}}]}),
        );
        assert!(i.ignored);
        assert_eq!(cve_of("DEBIAN-CVE-2026-2"), Some("CVE-2026-2"));
        assert_eq!(cve_of("USN-7000-1"), None);
    }

    #[test]
    fn msrc_keeps_windows_builds_only() {
        let v = json!({
            "ProductTree": {"FullProductName": [
                {"ProductID": "1", "Value": "Windows 11 Version 25H2 for x64-based Systems"},
                {"ProductID": "2", "Value": "Windows Server 2025"},
                {"ProductID": "3", "Value": "Microsoft Office 2024"}]},
            "Vulnerability": [
                {"CVE": "CVE-2026-1", "Title": {"Value": "Kernel EoP"}, "CVSSScoreSets": [{"BaseScore": 7.8, "ProductID": ["1"]}],
                 "Threats": [{"Type": 1, "Description": {"Value": "Publicly Disclosed:No;Exploited:Yes"}}, {"Type": 3, "Description": {"Value": "Important"}, "ProductID": ["1"]}],
                 "Remediations": [{"FixedBuild": "10.0.26200.10248", "ProductID": ["1"]}, {"FixedBuild": "10.0.26100.10248", "ProductID": ["2"]}]},
                {"CVE": "CVE-2026-2", "Title": {"Value": "Office"}, "Remediations": [{"FixedBuild": "16.0.1.2", "ProductID": ["3"]}]}]
        });
        let f = parse_msrc(&v);
        assert_eq!(f.len(), 1);
        assert_eq!((f[0].severity, f[0].exploited, f[0].score), (Severity::High, true, Some(7.8)));
        assert_eq!(
            f[0].builds,
            vec![(false, "x86_64".into(), "10.0.26200.10248".into()), (true, "x86_64".into(), "10.0.26100.10248".into())]
        );
    }

    #[test]
    fn nvd_ranges() {
        let v = json!({"vulnerabilities": [{"cve": {
            "id": "CVE-2026-3", "descriptions": [{"lang": "en", "value": "Use after free."}],
            "metrics": {"ssvcV203": [{}], "cvssMetricV31": [{"type": "Secondary", "cvssData": {"baseScore": 8.8}}]},
            "configurations": [{"operator": "AND", "nodes": [
                {"cpeMatch": [{"vulnerable": true, "criteria": "cpe:2.3:a:mozilla:firefox:*:*:*:*:-:*:*:*", "versionEndExcluding": "146.0.1"},
                              {"vulnerable": true, "criteria": "cpe:2.3:a:mozilla:firefox:*:*:*:*:esr:*:*:*", "versionStartIncluding": "140.0", "versionEndExcluding": "140.7"}]},
                {"cpeMatch": [{"vulnerable": false, "criteria": "cpe:2.3:o:microsoft:windows:-:*:*:*:*:*:*:*"}]}]}]}}]});
        let c = &parse_nvd(&v, "mozilla:firefox")[0];
        assert_eq!(c.score, Some(8.8));
        assert_eq!(c.affects("146.0", false, "windows").as_deref(), Some("146.0.1"));
        assert_eq!(c.affects("146.0.1", false, "windows"), None);
        assert_eq!(c.affects("146.0", false, "macos"), None);
        assert_eq!(c.affects("140.6.0", true, "windows").as_deref(), Some("140.7"));
        assert_eq!(c.affects("140.7.0", true, "windows"), None);
        assert!(parse_nvd(&v, "mozilla:thunderbird").is_empty());
    }

    #[test]
    fn macos_feed() {
        let v = json!({"OSVersions": [{"OSVersion": "Tahoe 26", "SecurityReleases": [
            {"ProductVersion": "26.7.4", "CVEs": {"CVE-2026-9": false, "CVE-2026-8": true}, "ActivelyExploitedCVEs": ["CVE-2026-9"]}]}]});
        assert_eq!(parse_sofa(&v)[0].cves, vec![("CVE-2026-8".into(), true), ("CVE-2026-9".into(), true)]);
    }
}
