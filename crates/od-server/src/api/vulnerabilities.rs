//! Vulnerabilities: findings per endpoint and across all of them, fixing on
//! demand, and the settings for scanning and automatic fixes.

use std::collections::{BTreeMap, HashMap, HashSet};

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Duration, Utc};
use od_core::scripts::RunTargets;
use od_core::vuln::{compare_versions, Severity, SoftwareSnapshot, MIN_AGENT};
use od_core::{Endpoint, JobKind, OsFamily};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::endpoints::visible;
use crate::auth::{Admin, EndpointCaller, Operator};
use crate::error::{ApiError, ApiResult};
use crate::rbac::Permission;
use crate::vuln::{self, AutoMode, EndpointScan, Row, Settings};
use crate::AppState;

/// Endpoints a set of targets reaches.
pub fn resolve(s: &AppState, t: &RunTargets) -> ApiResult<Vec<Endpoint>> {
    super::scripts::resolve_targets(s, t)
}

/// Endpoints this operator may see, without the removed ones.
fn seen(s: &AppState, op: &Operator) -> ApiResult<HashMap<Uuid, Endpoint>> {
    Ok(s.db.list_endpoints()?.into_iter().filter(|e| e.unenrolled_at.is_none() && op.access.sees_endpoint(e)).map(|e| (e.id, e)).collect())
}

/// The Endpoint Agent reports installed software.
pub async fn agent_report(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(snap): Json<SoftwareSnapshot>,
) -> ApiResult<Json<serde_json::Value>> {
    if !vuln::settings(&s.db).scanning {
        return Ok(Json(serde_json::json!({ "stored": false })));
    }
    s.db.vuln_store_snapshot(auth.id, &snap)?;
    s.vuln.wake.notify_one();
    Ok(Json(serde_json::json!({ "stored": true })))
}

#[derive(Serialize, Default, Clone, Copy)]
pub struct Counts {
    critical: usize,
    high: usize,
    medium: usize,
    low: usize,
    unrated: usize,
    total: usize,
    exploited: usize,
    /// Can be fixed from here.
    fixable: usize,
}

impl Counts {
    fn add(&mut self, r: &Row) {
        match r.finding.severity {
            Severity::Critical => self.critical += 1,
            Severity::High => self.high += 1,
            Severity::Medium => self.medium += 1,
            Severity::Low => self.low += 1,
            Severity::Unrated => self.unrated += 1,
        }
        self.total += 1;
        self.exploited += r.finding.exploited as usize;
        self.fixable += r.fixable as usize;
    }
}

#[derive(Serialize)]
pub struct Summary {
    scanning: bool,
    auto_fix: bool,
    endpoints: usize,
    scanned: usize,
    /// Endpoints with at least one open vulnerability.
    vulnerable: usize,
    /// Endpoints whose agent is too old to report.
    outdated_agents: usize,
    /// Different CVEs that are open.
    cves: Counts,
    /// Endpoints with a fix queued or running.
    fixing: usize,
    fixed_30_days: usize,
    last_scan: Option<DateTime<Utc>>,
    /// Sources that couldn't be read, across all endpoints.
    problems: Vec<String>,
}

pub async fn summary(State(s): State<AppState>, op: Operator) -> ApiResult<Json<Summary>> {
    let eps = seen(&s, &op)?;
    let set = vuln::settings(&s.db);
    let scans: HashMap<Uuid, EndpointScan> = s.db.vuln_endpoints()?.into_iter().filter(|(id, _)| eps.contains_key(id)).collect();
    let rows = s.db.vuln_findings(None, false)?;
    let mut cves = Counts::default();
    let mut vulnerable = HashSet::new();
    // Rows come worst first, so each CVE counts with its worst rating; it's
    // fixable when it is on any endpoint.
    let mut first: BTreeMap<&str, Row> = BTreeMap::new();
    for r in rows.iter().filter(|r| eps.contains_key(&r.finding.endpoint_id)) {
        vulnerable.insert(r.finding.endpoint_id);
        first.entry(&r.finding.cve).and_modify(|f| f.fixable |= r.fixable).or_insert_with(|| r.clone());
    }
    first.values().for_each(|r| cves.add(r));
    let mut problems: Vec<String> = scans.values().flat_map(|s| s.problems.clone()).collect();
    problems.sort();
    problems.dedup();
    problems.truncate(10);
    let month = Utc::now() - Duration::days(30);
    Ok(Json(Summary {
        scanning: set.scanning,
        auto_fix: set.auto_fix.enabled,
        endpoints: eps.values().filter(|e| e.os != OsFamily::Android).count(),
        scanned: scans.values().filter(|s| s.scanned_at.is_some()).count(),
        vulnerable: vulnerable.len(),
        outdated_agents: eps.values().filter(|e| e.os != OsFamily::Android && !vuln::agent_supported(e)).count(),
        cves,
        fixing: s.db.vuln_fixing()?.keys().filter(|e| eps.contains_key(e)).count(),
        fixed_30_days: s
            .db
            .vuln_findings(None, true)?
            .iter()
            .filter(|r| eps.contains_key(&r.finding.endpoint_id) && r.fixed_at.is_some_and(|t| t > month))
            .count(),
        last_scan: scans.values().filter_map(|s| s.scanned_at).max(),
        problems,
    }))
}

#[derive(Serialize)]
pub struct Group {
    cve: String,
    title: String,
    severity: Severity,
    score: Option<f64>,
    exploited: bool,
    /// Affected packages, apps or operating systems.
    packages: Vec<String>,
    /// Versions that fix it, on any endpoint.
    fixed: Vec<String>,
    endpoints: usize,
    fixable_endpoints: usize,
    first_seen: DateTime<Utc>,
}

/// Open vulnerabilities on all endpoints, one row per CVE, worst first.
pub async fn list(State(s): State<AppState>, op: Operator) -> ApiResult<Json<Vec<Group>>> {
    let eps = seen(&s, &op)?;
    let mut order: Vec<Group> = vec![];
    let mut at: HashMap<String, (usize, HashSet<Uuid>, HashSet<Uuid>)> = HashMap::new();
    for r in s.db.vuln_findings(None, false)? {
        let f = r.finding;
        if !eps.contains_key(&f.endpoint_id) {
            continue;
        }
        let e = at.entry(f.cve.clone()).or_insert_with(|| {
            order.push(Group {
                cve: f.cve.clone(),
                title: f.title.clone(),
                severity: f.severity,
                score: f.score,
                exploited: f.exploited,
                packages: vec![],
                fixed: vec![],
                endpoints: 0,
                fixable_endpoints: 0,
                first_seen: r.first_seen,
            });
            (order.len() - 1, HashSet::new(), HashSet::new())
        });
        let g = &mut order[e.0];
        e.1.insert(f.endpoint_id);
        if r.fixable {
            e.2.insert(f.endpoint_id);
        }
        g.endpoints = e.1.len();
        g.fixable_endpoints = e.2.len();
        g.first_seen = g.first_seen.min(r.first_seen);
        if g.title.is_empty() {
            g.title = f.title;
        }
        if !f.fixed.is_empty() && !g.fixed.contains(&f.fixed) {
            g.fixed.push(f.fixed);
        }
        if !g.packages.contains(&f.package) {
            g.packages.push(f.package);
        }
    }
    Ok(Json(order))
}

#[derive(Serialize)]
pub struct Affected {
    hostname: String,
    os: OsFamily,
    online: bool,
    #[serde(flatten)]
    row: Row,
}

fn affected(eps: &HashMap<Uuid, Endpoint>, rows: Vec<Row>) -> Vec<Affected> {
    rows.into_iter()
        .filter_map(|row| {
            let e = eps.get(&row.finding.endpoint_id)?;
            Some(Affected { hostname: e.hostname.clone(), os: e.os, online: e.online, row })
        })
        .collect()
}

/// Every endpoint one CVE is open on.
pub async fn cve(State(s): State<AppState>, op: Operator, Path(cve): Path<String>) -> ApiResult<Json<Vec<Affected>>> {
    let mut rows = s.db.vuln_findings(None, false)?;
    rows.retain(|r| r.finding.cve.eq_ignore_ascii_case(&cve));
    Ok(Json(affected(&seen(&s, &op)?, rows)))
}

#[derive(Deserialize)]
pub struct FixedQuery {
    limit: Option<usize>,
}

/// What was fixed in the last 90 days, newest first.
pub async fn fixed(State(s): State<AppState>, op: Operator, Query(q): Query<FixedQuery>) -> ApiResult<Json<Vec<Affected>>> {
    let mut rows = affected(&seen(&s, &op)?, s.db.vuln_findings(None, true)?);
    rows.sort_by_key(|a| std::cmp::Reverse(a.row.fixed_at));
    rows.truncate(q.limit.unwrap_or(500).min(5000));
    Ok(Json(rows))
}

#[derive(Serialize)]
pub struct EndpointRow {
    id: Uuid,
    hostname: String,
    os: OsFamily,
    online: bool,
    /// The agent is new enough to report software and install fixes.
    supported: bool,
    counts: Counts,
    #[serde(flatten)]
    scan: EndpointScan,
    fix_job: Option<Uuid>,
    /// The last fix that ended failed.
    fix_failed: bool,
}

/// Every endpoint with its counts, worst first.
pub async fn endpoints(State(s): State<AppState>, op: Operator) -> ApiResult<Json<Vec<EndpointRow>>> {
    let eps = seen(&s, &op)?;
    let mut counts: HashMap<Uuid, Counts> = HashMap::new();
    for r in s.db.vuln_findings(None, false)? {
        counts.entry(r.finding.endpoint_id).or_default().add(&r);
    }
    let mut scans = s.db.vuln_endpoints()?;
    let fixing = s.db.vuln_fixing()?;
    let last = s.db.vuln_last_fixes()?;
    let mut out: Vec<EndpointRow> = eps
        .into_values()
        .filter(|e| e.os != OsFamily::Android)
        .map(|e| EndpointRow {
            supported: vuln::agent_supported(&e),
            counts: counts.remove(&e.id).unwrap_or_default(),
            scan: scans.remove(&e.id).unwrap_or_default(),
            fix_job: fixing.get(&e.id).copied(),
            fix_failed: last.get(&e.id).is_some_and(|f| !f.ok),
            id: e.id,
            hostname: e.hostname,
            os: e.os,
            online: e.online,
        })
        .collect();
    let key = |r: &EndpointRow| (r.counts.exploited, r.counts.critical, r.counts.high, r.counts.total);
    out.sort_by(|a, b| key(b).cmp(&key(a)).then_with(|| a.hostname.cmp(&b.hostname)));
    Ok(Json(out))
}

#[derive(Serialize)]
pub struct EndpointDetail {
    scanning: bool,
    supported: bool,
    #[serde(flatten)]
    scan: EndpointScan,
    counts: Counts,
    findings: Vec<Row>,
    fixed: Vec<Row>,
    fix_job: Option<Uuid>,
    /// How the last fix ended.
    last_fix: Option<vuln::LastFix>,
}

pub async fn endpoint(State(s): State<AppState>, op: Operator, Path(id): Path<Uuid>) -> ApiResult<Json<EndpointDetail>> {
    let e = visible(&s, &op, id)?;
    let findings = s.db.vuln_findings(Some(id), false)?;
    let mut counts = Counts::default();
    findings.iter().for_each(|r| counts.add(r));
    let mut fixed = s.db.vuln_findings(Some(id), true)?;
    fixed.sort_by_key(|a| std::cmp::Reverse(a.fixed_at));
    fixed.truncate(200);
    Ok(Json(EndpointDetail {
        scanning: vuln::settings(&s.db).scanning,
        supported: vuln::agent_supported(&e),
        scan: s.db.vuln_endpoints()?.remove(&id).unwrap_or_default(),
        counts,
        findings,
        fixed,
        fix_job: s.db.vuln_fixing()?.get(&id).copied(),
        last_fix: s.db.vuln_last_fixes()?.remove(&id),
    }))
}

#[derive(Deserialize)]
pub struct AutoModeInput {
    mode: AutoMode,
}

pub async fn set_auto_mode(
    State(s): State<AppState>,
    op: Operator,
    Path(id): Path<Uuid>,
    Json(inp): Json<AutoModeInput>,
) -> ApiResult<Json<serde_json::Value>> {
    let e = visible(&s, &op, id)?;
    op.need_endpoint(&e, Permission::EndpointActions)?;
    s.db.vuln_set_auto_mode(id, inp.mode)?;
    let what = match inp.mode {
        AutoMode::Follow => "Follows the settings",
        AutoMode::Always => "Always fixed automatically",
        AutoMode::Never => "Never fixed automatically",
    };
    s.db.audit(op.name(), "vulnerability.auto_fix", &e.hostname, what);
    Ok(Json(serde_json::json!({ "mode": inp.mode })))
}

#[derive(Serialize)]
pub struct Target {
    id: Uuid,
    hostname: String,
    os: OsFamily,
    online: bool,
    /// Vulnerabilities this fixes.
    fixes: usize,
    packages: usize,
    os_updates: bool,
    needs_restart: bool,
    job_id: Option<Uuid>,
}

/// One app, package or operating system a fix brings up to date.
#[derive(Serialize)]
pub struct Update {
    package: String,
    version: String,
    endpoints: usize,
}

#[derive(Serialize)]
pub struct Skipped {
    id: Uuid,
    hostname: String,
    reason: String,
}

#[derive(Serialize)]
pub struct RunResponse {
    batch_id: Option<Uuid>,
    targets: Vec<Target>,
    skipped: Vec<Skipped>,
    updates: Vec<Update>,
    /// Chosen vulnerabilities (CVEs) that no update can fix yet.
    no_fix: usize,
}

/// The endpoints an operator chose and may act on.
fn chosen(s: &AppState, op: &Operator, t: &RunTargets) -> ApiResult<Vec<Endpoint>> {
    if t.is_empty() {
        return Err(ApiError::bad_request("Choose at least one endpoint, group or OU"));
    }
    let mut eps = resolve(s, t)?;
    eps.retain(|e| e.unenrolled_at.is_none() && e.os != OsFamily::Android);
    // "All endpoints" means all of theirs; anything named has to be allowed.
    if t.all_endpoints {
        eps.retain(|e| op.access.endpoint(e, Permission::EndpointActions));
    } else if eps.iter().any(|e| !op.access.endpoint(e, Permission::EndpointActions)) {
        return Err(ApiError::forbidden("Some of the chosen targets are outside your delegation"));
    }
    if let Some(l) = &op.limits {
        l.targets(s, &eps, "Fix or scan for vulnerabilities")?;
    }
    Ok(eps)
}

fn too_old(e: &Endpoint) -> Skipped {
    Skipped {
        id: e.id,
        hostname: e.hostname.clone(),
        reason: format!("Needs Endpoint Agent {MIN_AGENT} or later (has {})", e.agent_version),
    }
}

fn need_scanning(s: &AppState) -> ApiResult<()> {
    if vuln::settings(&s.db).scanning {
        return Ok(());
    }
    Err(ApiError::conflict("Vulnerability scanning is off. An administrator can turn it on in the vulnerability settings."))
}

#[derive(Deserialize)]
pub struct ScanInput {
    #[serde(default)]
    targets: RunTargets,
}

/// Ask endpoints to report their software again, and look it up.
pub async fn scan(State(s): State<AppState>, op: Operator, Json(inp): Json<ScanInput>) -> ApiResult<(StatusCode, Json<RunResponse>)> {
    need_scanning(&s)?;
    let eps = chosen(&s, &op, &inp.targets)?;
    let r = queue_scans(&s, eps, op.name())?;
    s.db.audit(op.name(), "vulnerability.scan", &format!("{} endpoint(s)", r.targets.len()), "");
    Ok((StatusCode::CREATED, Json(r)))
}

fn queue_scans(s: &AppState, eps: Vec<Endpoint>, by: &str) -> ApiResult<RunResponse> {
    let batch = Uuid::new_v4();
    let mut out = RunResponse { batch_id: Some(batch), targets: vec![], skipped: vec![], updates: vec![], no_fix: 0 };
    for e in eps {
        if !vuln::agent_supported(&e) {
            out.skipped.push(too_old(&e));
            continue;
        }
        let job = vuln::queue(s, e.id, JobKind::ScanVulnerabilities, batch, by)?;
        out.targets.push(Target {
            id: e.id,
            hostname: e.hostname,
            os: e.os,
            online: e.online,
            fixes: 0,
            packages: 0,
            os_updates: false,
            needs_restart: false,
            job_id: Some(job.id),
        });
    }
    Ok(out)
}

#[derive(Deserialize)]
pub struct FixInput {
    #[serde(default)]
    targets: RunTargets,
    /// Only these CVEs. Empty: everything that can be fixed.
    #[serde(default)]
    cves: Vec<String>,
    /// Only this severity and worse.
    #[serde(default)]
    min_severity: Severity,
    #[serde(default)]
    exploited_only: bool,
    /// Restart endpoints that need it to finish.
    #[serde(default)]
    reboot: bool,
    /// Only report what would be fixed, and where.
    #[serde(default)]
    dry_run: bool,
}

/// Fix reported vulnerabilities on one endpoint, some or all of them.
pub async fn fix(State(s): State<AppState>, op: Operator, Json(inp): Json<FixInput>) -> ApiResult<(StatusCode, Json<RunResponse>)> {
    need_scanning(&s)?;
    let eps = chosen(&s, &op, &inp.targets)?;
    let mut rows: HashMap<Uuid, Vec<Row>> = HashMap::new();
    for r in s.db.vuln_findings(None, false)? {
        let f = &r.finding;
        if (inp.cves.is_empty() || inp.cves.iter().any(|c| c.eq_ignore_ascii_case(&f.cve)))
            && f.severity >= inp.min_severity
            && (!inp.exploited_only || f.exploited)
        {
            rows.entry(f.endpoint_id).or_default().push(r);
        }
    }
    let fixing = s.db.vuln_fixing()?;
    let batch = Uuid::new_v4();
    let mut out = RunResponse { batch_id: (!inp.dry_run).then_some(batch), targets: vec![], skipped: vec![], updates: vec![], no_fix: 0 };
    let mut total = 0;
    let mut updates: BTreeMap<(String, String), usize> = BTreeMap::new();
    let mut no_fix: HashSet<String> = HashSet::new();
    for e in eps {
        // Endpoints that don't have it aren't worth a mention.
        let Some(rows) = rows.remove(&e.id) else { continue };
        no_fix.extend(rows.iter().filter(|r| !r.fixable).map(|r| r.finding.cve.clone()));
        let skip = |reason: &str| Skipped { id: e.id, hostname: e.hostname.clone(), reason: reason.into() };
        let Some(kind) = vuln::fix_job(rows.iter(), inp.reboot) else {
            out.skipped.push(skip("No update can fix this yet, or it has to be installed by hand"));
            continue;
        };
        if !vuln::agent_supported(&e) {
            out.skipped.push(too_old(&e));
            continue;
        }
        if fixing.contains_key(&e.id) {
            out.skipped.push(skip("A fix is already queued or running"));
            continue;
        }
        let (packages, os_updates) = match &kind {
            JobKind::FixVulnerabilities { packages, os_updates, .. } => (packages.len(), *os_updates),
            _ => (0, false),
        };
        let fixes = rows.iter().filter(|r| r.fixable).count();
        total += fixes;
        // Several CVEs in one package are fixed by its newest version.
        let mut newest: HashMap<&str, &str> = HashMap::new();
        for f in rows.iter().filter(|r| r.fixable).map(|r| &r.finding) {
            let v = newest.entry(&f.package).or_insert(&f.fixed);
            if compare_versions(&f.fixed, v).is_gt() {
                *v = &f.fixed;
            }
        }
        for (p, v) in newest {
            *updates.entry((p.to_string(), v.to_string())).or_default() += 1;
        }
        let job_id = if inp.dry_run { None } else { Some(vuln::queue(&s, e.id, kind, batch, op.name())?.id) };
        out.targets.push(Target {
            id: e.id,
            os: e.os,
            online: e.online,
            fixes,
            packages,
            os_updates,
            needs_restart: rows.iter().any(|r| r.fixable && r.finding.needs_restart),
            job_id,
            hostname: e.hostname,
        });
    }
    out.updates = updates.into_iter().map(|((package, version), endpoints)| Update { package, version, endpoints }).collect();
    out.updates.sort_by_key(|u| std::cmp::Reverse(u.endpoints));
    out.no_fix = no_fix.len();
    if inp.dry_run {
        return Ok((StatusCode::OK, Json(out)));
    }
    if out.targets.is_empty() {
        let why = out
            .skipped
            .first()
            .map(|s| s.reason.clone())
            .unwrap_or_else(|| "None of the chosen endpoints have these vulnerabilities".into());
        return Err(ApiError::conflict(why));
    }
    let target = match &out.targets[..] {
        [one] => one.hostname.clone(),
        many => format!("{} endpoint(s)", many.len()),
    };
    let what = if inp.cves.is_empty() || inp.cves.len() > 5 { format!("{total} finding(s)") } else { inp.cves.join(", ") };
    s.db.audit(op.name(), "vulnerability.fix", &target, &what);
    Ok((StatusCode::CREATED, Json(out)))
}

pub async fn get_settings(State(s): State<AppState>, _op: Operator) -> Json<Settings> {
    Json(vuln::settings(&s.db))
}

pub async fn put_settings(State(s): State<AppState>, admin: Admin, Json(v): Json<Settings>) -> ApiResult<Json<Settings>> {
    v.auto_fix.validate().map_err(ApiError::bad_request)?;
    if v.auto_fix.enabled {
        if !v.scanning {
            return Err(ApiError::bad_request("Automatic fixes need vulnerability scanning turned on"));
        }
        // Refuses groups and OUs that no longer exist.
        resolve(&s, &v.auto_fix.targets)?;
    }
    let before = vuln::settings(&s.db);
    vuln::save_settings(&s.db, &v)?;
    if v.scanning && !before.scanning {
        let eps = s.db.list_endpoints()?.into_iter().filter(|e| e.unenrolled_at.is_none() && e.os != OsFamily::Android).collect();
        queue_scans(&s, eps, admin.name())?;
        s.db.vuln_queue_all()?;
        s.vuln.wake.notify_one();
    }
    if before != v {
        let a = &v.auto_fix;
        let what = match (v.scanning, a.enabled) {
            (false, _) => "Scanning off".to_string(),
            (true, false) => "Scanning on, automatic fixes off".into(),
            (true, true) => format!(
                "Scanning on, automatic fixes on: {:?} and worse{}, {} to {}, restart {}",
                a.min_severity,
                if a.exploited { " or exploited" } else { "" },
                a.from,
                a.to,
                if a.restart { "allowed" } else { "not allowed" }
            ),
        };
        s.db.audit(admin.name(), "vulnerability.settings", "Vulnerability management", &what);
    }
    Ok(Json(v))
}
