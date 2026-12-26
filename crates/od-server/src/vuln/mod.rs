//! Vulnerability management: keeps what each Endpoint Agent reports about
//! installed software, matches it against public vulnerability data, and
//! queues fixes, on demand or automatically.

mod apps;
mod cvss;
pub mod feeds;
pub mod scan;

use std::collections::{BTreeSet, HashMap, HashSet};
use std::io::{Read, Write};
use std::path::Path;

use anyhow::Result;
use chrono::{DateTime, Datelike, Duration, Local, NaiveTime, TimeZone, Utc, Weekday};
use od_core::scripts::RunTargets;
use od_core::vuln::{Finding, PackageFix, Severity, SoftwareSnapshot, MIN_AGENT};
use od_core::{Endpoint, Job, JobKind, JobStatus};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::Db;
use crate::AppState;

const SETTINGS_KEY: &str = "vulnerability_settings";
/// Look again at unchanged software this often: new CVEs come out daily.
const RESCAN_HOURS: i64 = 24;
/// Automatic fixing tries each endpoint at most once in this time.
const AUTO_EVERY_HOURS: i64 = 20;
/// How long fixed vulnerabilities stay in the history.
const HISTORY_DAYS: i64 = 90;

#[derive(Default)]
pub struct Runtime {
    pub feeds: feeds::Feeds,
    /// Wakes the scanner when an endpoint reports.
    pub wake: tokio::sync::Notify,
}

impl Runtime {
    pub fn load(data_dir: &Path) -> Self {
        Runtime { feeds: feeds::Feeds::load(data_dir), wake: Default::default() }
    }
}

// ------------------------------------------------------------------ settings

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Off until an administrator turns it on: scanning sends package names
    /// and versions to public vulnerability databases.
    pub scanning: bool,
    pub auto_fix: AutoFix,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Days {
    #[default]
    EveryDay,
    Weekdays,
    Weekends,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AutoFix {
    pub enabled: bool,
    /// Fix this severity and worse. `unrated` fixes everything.
    pub min_severity: Severity,
    /// Also fix whatever is known to be exploited, at any severity.
    pub exploited: bool,
    pub targets: RunTargets,
    pub days: Days,
    /// Maintenance window in the server's time zone, "HH:MM". The same time
    /// twice means all day.
    pub from: String,
    pub to: String,
    /// Wait this long after a fix is first seen. Exploited vulnerabilities
    /// never wait.
    pub wait_days: u32,
    /// Restart when a fix needs it.
    pub restart: bool,
}

impl Default for AutoFix {
    fn default() -> Self {
        AutoFix {
            enabled: false,
            min_severity: Severity::High,
            exploited: true,
            targets: RunTargets { all_endpoints: true, ..Default::default() },
            days: Days::EveryDay,
            from: "22:00".into(),
            to: "05:00".into(),
            wait_days: 3,
            restart: false,
        }
    }
}

fn time(v: &str) -> Option<NaiveTime> {
    (v.len() == 5).then(|| NaiveTime::parse_from_str(v, "%H:%M").ok()).flatten()
}

impl AutoFix {
    pub fn validate(&self) -> Result<(), String> {
        if time(&self.from).is_none() || time(&self.to).is_none() {
            return Err("The maintenance window needs a start and an end time such as 22:00".into());
        }
        if self.wait_days > 30 {
            return Err("Wait at most 30 days before fixing".into());
        }
        if self.enabled && self.targets.is_empty() {
            return Err("Choose which endpoints to fix automatically".into());
        }
        Ok(())
    }

    /// Is the maintenance window open? A window past midnight belongs to the
    /// day it starts on.
    pub fn open_at<T: TimeZone>(&self, now: &DateTime<T>) -> bool {
        let (Some(from), Some(to)) = (time(&self.from), time(&self.to)) else { return false };
        let on = |d: Weekday| match self.days {
            Days::EveryDay => true,
            Days::Weekdays => d.num_days_from_monday() < 5,
            Days::Weekends => d.num_days_from_monday() >= 5,
        };
        let (day, t) = (now.weekday(), now.time());
        if from == to {
            on(day)
        } else if from < to {
            on(day) && t >= from && t < to
        } else {
            (on(day) && t >= from) || (on(day.pred()) && t < to)
        }
    }

    fn wants(&self, r: &Row, now: DateTime<Utc>) -> bool {
        let f = &r.finding;
        if f.exploited && self.exploited {
            return true;
        }
        f.severity >= self.min_severity && r.fix_seen_at.is_some_and(|t| t + Duration::days(self.wait_days.into()) <= now)
    }
}

pub fn settings(db: &Db) -> Settings {
    db.meta_get(SETTINGS_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
}
pub fn save_settings(db: &Db, v: &Settings) -> Result<()> {
    db.meta_set(SETTINGS_KEY, &serde_json::to_string(v)?)
}

// ------------------------------------------------------------------- storage

/// Whether automatic fixing follows the settings or this endpoint's own choice.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AutoMode {
    #[default]
    Follow,
    Always,
    Never,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct EndpointScan {
    pub reported_at: Option<DateTime<Utc>>,
    pub scanned_at: Option<DateTime<Utc>>,
    pub auto_mode: AutoMode,
    /// Reported, and being looked up now or soon.
    pub pending: bool,
    /// Why part of the last scan is missing.
    pub problems: Vec<String>,
    #[serde(skip)]
    pub last_auto_at: Option<DateTime<Utc>>,
}

/// A stored finding.
#[derive(Debug, Clone, Serialize)]
pub struct Row {
    #[serde(flatten)]
    pub finding: Finding,
    pub fixable: bool,
    pub first_seen: DateTime<Utc>,
    pub fix_seen_at: Option<DateTime<Utc>>,
    pub fixed_at: Option<DateTime<Utc>>,
    /// Who queued the job that fixed it. Empty: updated another way.
    pub fixed_by: String,
}

/// How the last fix on an endpoint ended.
#[derive(Debug, Clone, Serialize)]
pub struct LastFix {
    pub job_id: Uuid,
    pub ok: bool,
    pub finished_at: String,
    pub by: String,
    pub output: String,
}

fn when(v: Option<i64>) -> Option<DateTime<Utc>> {
    v.and_then(|t| Utc.timestamp_opt(t, 0).single())
}

fn mode(v: &str) -> AutoMode {
    match v {
        "always" => AutoMode::Always,
        "never" => AutoMode::Never,
        _ => AutoMode::Follow,
    }
}

impl Db {
    pub fn vuln_store_snapshot(&self, id: Uuid, s: &SoftwareSnapshot) -> Result<()> {
        let mut z = flate2::write::GzEncoder::new(vec![], flate2::Compression::default());
        z.write_all(&serde_json::to_vec(s)?)?;
        self.lock().execute(
            "INSERT INTO vuln_endpoints(endpoint_id, snapshot, reported_at) VALUES(?1, ?2, ?3)
             ON CONFLICT(endpoint_id) DO UPDATE SET snapshot = ?2, reported_at = ?3, queued = 1",
            params![id.to_string(), z.finish()?, Utc::now().timestamp()],
        )?;
        Ok(())
    }

    /// The next endpoint to look at: a new report, or one not looked at for a day.
    fn vuln_next(&self) -> Result<Option<(Uuid, SoftwareSnapshot)>> {
        let row: Option<(String, Vec<u8>)> = self
            .lock()
            .query_row(
                "SELECT endpoint_id, snapshot FROM vuln_endpoints
                 WHERE snapshot IS NOT NULL AND (queued = 1 OR taken_at < ?) ORDER BY taken_at LIMIT 1",
                [(Utc::now() - Duration::hours(RESCAN_HOURS)).timestamp()],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((id, z)) = row else { return Ok(None) };
        let id = Uuid::parse_str(&id)?;
        let mut text = vec![];
        flate2::read::GzDecoder::new(&z[..]).take(64 * 1024 * 1024).read_to_end(&mut text)?;
        // Taken now, so a report that arrives during the scan queues another.
        self.lock().execute(
            "UPDATE vuln_endpoints SET queued = 0, taken_at = ? WHERE endpoint_id = ?",
            params![Utc::now().timestamp(), id.to_string()],
        )?;
        Ok(Some((id, serde_json::from_slice(&text)?)))
    }

    /// Scans that were cut short, such as by a restart, run again.
    fn vuln_requeue_unfinished(&self) -> Result<()> {
        self.lock().execute("UPDATE vuln_endpoints SET queued = 1 WHERE taken_at > COALESCE(scanned_at, 0)", [])?;
        Ok(())
    }

    pub fn vuln_queue_all(&self) -> Result<()> {
        self.lock().execute("UPDATE vuln_endpoints SET queued = 1 WHERE snapshot IS NOT NULL", [])?;
        Ok(())
    }

    pub fn vuln_endpoints(&self) -> Result<HashMap<Uuid, EndpointScan>> {
        let c = self.lock();
        let mut st = c.prepare(
            "SELECT endpoint_id, reported_at, scanned_at, auto_mode, problems, last_auto_at,
                    snapshot IS NOT NULL AND (queued = 1 OR COALESCE(taken_at, 0) > COALESCE(scanned_at, 0)) FROM vuln_endpoints",
        )?;
        let rows = st.query_map([], |r| {
            let problems: String = r.get(4)?;
            Ok((
                r.get::<_, String>(0)?,
                EndpointScan {
                    reported_at: when(r.get(1)?),
                    scanned_at: when(r.get(2)?),
                    auto_mode: mode(&r.get::<_, String>(3)?),
                    problems: serde_json::from_str(&problems).unwrap_or_default(),
                    last_auto_at: when(r.get(5)?),
                    pending: r.get(6)?,
                },
            ))
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?.into_iter().filter_map(|(id, s)| Some((Uuid::parse_str(&id).ok()?, s))).collect())
    }

    pub fn vuln_set_auto_mode(&self, id: Uuid, m: AutoMode) -> Result<()> {
        let m = match m {
            AutoMode::Follow => "follow",
            AutoMode::Always => "always",
            AutoMode::Never => "never",
        };
        self.lock().execute(
            "INSERT INTO vuln_endpoints(endpoint_id, auto_mode) VALUES(?1, ?2) ON CONFLICT(endpoint_id) DO UPDATE SET auto_mode = ?2",
            params![id.to_string(), m],
        )?;
        Ok(())
    }

    fn vuln_mark_auto(&self, id: Uuid) -> Result<()> {
        self.lock()
            .execute("UPDATE vuln_endpoints SET last_auto_at = ? WHERE endpoint_id = ?", params![Utc::now().timestamp(), id.to_string()])?;
        Ok(())
    }

    /// Record a scan: add what is new, and mark what is gone as fixed, but
    /// only for sources that answered.
    pub fn vuln_save(&self, id: Uuid, o: &scan::Outcome) -> Result<()> {
        let now = Utc::now().timestamp();
        let mut c = self.lock();
        let tx = c.transaction()?;
        // The endpoint may have been removed while it was being scanned.
        if !tx.prepare("SELECT 1 FROM vuln_endpoints WHERE endpoint_id = ?")?.exists([id.to_string()])? {
            return Ok(());
        }
        let eid = id.to_string();
        let mut open: HashMap<(String, String), String> = {
            let mut st = tx.prepare("SELECT cve, package, source FROM vuln_findings WHERE endpoint_id = ? AND fixed_at IS NULL")?;
            let rows = st.query_map([&eid], |r| Ok(((r.get(0)?, r.get(1)?), r.get(2)?)))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        {
            let mut up = tx.prepare(
                "INSERT INTO vuln_findings(endpoint_id, cve, package, source, data, first_seen, fix_seen_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(endpoint_id, cve, package) DO UPDATE SET source = ?4, data = ?5,
                   first_seen = CASE WHEN fixed_at IS NULL THEN first_seen ELSE ?6 END,
                   fix_seen_at = CASE WHEN ?7 IS NULL THEN NULL WHEN fixed_at IS NULL THEN COALESCE(fix_seen_at, ?7) ELSE ?7 END,
                   fixed_at = NULL, fixed_by = ''",
            )?;
            for f in &o.findings {
                open.remove(&(f.cve.clone(), f.package.clone()));
                up.execute(params![eid, f.cve, f.package, f.source, serde_json::to_string(f)?, now, f.fixable().then_some(now)])?;
            }
        }
        // Who fixed it: the last fix job that finished on this endpoint.
        let by: Option<String> = tx
            .query_row(
                "SELECT created_by FROM jobs WHERE endpoint_id = ? AND kind LIKE '{\"type\":\"fix_vulnerabilities\"%' AND finished_at > ?
                 ORDER BY finished_at DESC LIMIT 1",
                params![eid, (Utc::now() - Duration::hours(24)).to_rfc3339()],
                |r| r.get(0),
            )
            .optional()?;
        for ((cve, package), source) in open {
            if o.complete.contains(&source.as_str()) {
                tx.execute(
                    "UPDATE vuln_findings SET fixed_at = ?, fixed_by = ? WHERE endpoint_id = ? AND cve = ? AND package = ?",
                    params![now, by.clone().unwrap_or_default(), eid, cve, package],
                )?;
            }
        }
        tx.execute("DELETE FROM vuln_findings WHERE fixed_at < ?", [now - HISTORY_DAYS * 86400])?;
        tx.execute(
            "UPDATE vuln_endpoints SET problems = ?, scanned_at = ? WHERE endpoint_id = ?",
            params![serde_json::to_string(&o.problems)?, now, eid],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Open findings, or the fixed ones; of one endpoint or all.
    pub fn vuln_findings(&self, endpoint: Option<Uuid>, fixed: bool) -> Result<Vec<Row>> {
        type Raw = (String, i64, Option<i64>, Option<i64>, String);
        // Read everything first: the lock isn't held while it is parsed.
        let rows: Vec<Raw> = {
            let c = self.lock();
            let mut st = c.prepare(
                "SELECT data, first_seen, fix_seen_at, fixed_at, fixed_by FROM vuln_findings
                 WHERE (?1 IS NULL OR endpoint_id = ?1) AND (fixed_at IS NOT NULL) = ?2",
            )?;
            let rows = st.query_map(params![endpoint.map(|e| e.to_string()), fixed], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
            })?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let mut out = vec![];
        for (data, first, seen, fixed_at, fixed_by) in rows {
            let Ok(finding) = serde_json::from_str::<Finding>(&data) else { continue };
            out.push(Row {
                fixable: finding.fixable(),
                finding,
                first_seen: when(Some(first)).unwrap_or_default(),
                fix_seen_at: when(seen),
                fixed_at: when(fixed_at),
                fixed_by,
            });
        }
        out.sort_by(|a, b| rank(&b.finding).cmp(&rank(&a.finding)).then_with(|| b.finding.cve.cmp(&a.finding.cve)));
        Ok(out)
    }

    /// The newest finished fix of each endpoint.
    pub fn vuln_last_fixes(&self) -> Result<HashMap<Uuid, LastFix>> {
        let c = self.lock();
        let mut st = c.prepare(
            "SELECT endpoint_id, id, status, finished_at, created_by, output FROM jobs
             WHERE status IN ('succeeded', 'failed') AND finished_at IS NOT NULL AND kind LIKE '{\"type\":\"fix_vulnerabilities\"%'
             ORDER BY finished_at",
        )?;
        let rows = st.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                LastFix {
                    job_id: Uuid::nil(),
                    ok: r.get::<_, String>(2)? == "succeeded",
                    finished_at: r.get(3)?,
                    by: r.get(4)?,
                    output: r.get(5)?,
                },
            ))
        })?;
        let mut out = HashMap::new();
        for r in rows {
            let (e, j, f) = r?;
            if let (Ok(e), Ok(job_id)) = (Uuid::parse_str(&e), Uuid::parse_str(&j)) {
                out.insert(e, LastFix { job_id, ..f });
            }
        }
        Ok(out)
    }

    /// Endpoints with a fix that hasn't finished yet.
    pub fn vuln_fixing(&self) -> Result<HashMap<Uuid, Uuid>> {
        let c = self.lock();
        let mut st = c.prepare(
            "SELECT endpoint_id, id FROM jobs WHERE status IN ('queued', 'running') AND kind LIKE '{\"type\":\"fix_vulnerabilities\"%'
             AND (status = 'queued' OR started_at > ?)",
        )?;
        // A job whose endpoint never answered (it was switched off) doesn't
        // block the next one forever.
        let rows =
            st.query_map([(Utc::now() - Duration::hours(6)).to_rfc3339()], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut out = HashMap::new();
        for r in rows {
            let (e, j) = r?;
            if let (Ok(e), Ok(j)) = (Uuid::parse_str(&e), Uuid::parse_str(&j)) {
                out.insert(e, j);
            }
        }
        Ok(out)
    }
}

/// Exploited first, then by severity and score.
pub fn rank(f: &Finding) -> (bool, Severity, i64) {
    (f.exploited, f.severity, (f.score.unwrap_or(0.0) * 10.0) as i64)
}

// -------------------------------------------------------------------- fixing

/// The one job that fixes these findings on an endpoint.
pub fn fix_job<'a>(rows: impl Iterator<Item = &'a Row>, reboot: bool) -> Option<JobKind> {
    let mut packages: BTreeSet<PackageFix> = BTreeSet::new();
    let mut os_updates = false;
    for r in rows.filter(|r| r.finding.fixable()) {
        packages.extend(r.finding.packages.iter().filter(|p| p.validate().is_ok()).cloned());
        os_updates |= r.finding.os_update;
    }
    (os_updates || !packages.is_empty()).then(|| JobKind::FixVulnerabilities {
        packages: packages.into_iter().collect(),
        os_updates,
        reboot,
    })
}

pub fn agent_supported(e: &Endpoint) -> bool {
    od_core::policy::version_at_least(&e.agent_version, MIN_AGENT)
}

pub fn queue(s: &AppState, endpoint: Uuid, kind: JobKind, batch: Uuid, by: &str) -> Result<Job> {
    let job = Job {
        id: Uuid::new_v4(),
        endpoint_id: endpoint,
        kind,
        status: JobStatus::Queued,
        script_id: None,
        batch_id: Some(batch),
        exit_code: None,
        output: String::new(),
        created_by: by.to_string(),
        created_at: Utc::now(),
        started_at: None,
        finished_at: None,
    };
    s.db.insert_job(&job)?;
    s.hub.wake(endpoint);
    Ok(job)
}

/// Queue automatic fixes for endpoints whose turn it is. Returns how many.
pub fn auto_fix(s: &AppState, open: bool) -> Result<usize> {
    let set = settings(&s.db);
    if !set.scanning || !open {
        return Ok(0);
    }
    let now = Utc::now();
    let scans = s.db.vuln_endpoints()?;
    let fixing = s.db.vuln_fixing()?;
    // Turned off, it still runs for endpoints set to always.
    let targets: HashSet<Uuid> = if !set.auto_fix.enabled {
        HashSet::new()
    } else {
        match crate::api::vulnerabilities::resolve(s, &set.auto_fix.targets) {
            Ok(t) => t.into_iter().map(|e| e.id).collect(),
            // A deleted group or OU must not widen or stop the rest silently.
            Err(e) => {
                tracing::warn!("automatic vulnerability fixes: {}", e.message);
                HashSet::new()
            }
        }
    };
    let batch = Uuid::new_v4();
    let mut n = 0;
    for e in s.db.list_endpoints()? {
        let Some(scan) = scans.get(&e.id) else { continue };
        let included = match scan.auto_mode {
            AutoMode::Always => true,
            AutoMode::Never => false,
            AutoMode::Follow => targets.contains(&e.id),
        };
        if !included
            || !e.online
            || e.unenrolled_at.is_some()
            || !agent_supported(&e)
            || fixing.contains_key(&e.id)
            || scan.last_auto_at.is_some_and(|t| t + Duration::hours(AUTO_EVERY_HOURS) > now)
        {
            continue;
        }
        let rows = s.db.vuln_findings(Some(e.id), false)?;
        let Some(kind) = fix_job(rows.iter().filter(|r| set.auto_fix.wants(r, now)), set.auto_fix.restart) else { continue };
        let what = kind.summary();
        queue(s, e.id, kind, batch, "Automatic fix")?;
        s.db.vuln_mark_auto(e.id)?;
        s.db.audit("Automatic fix", "vulnerability.fix", &e.hostname, &what);
        n += 1;
    }
    Ok(n)
}

/// Scan endpoints that reported, then queue automatic fixes, every minute.
pub fn spawn(state: AppState) {
    tokio::spawn(async move {
        if let Err(e) = state.db.vuln_requeue_unfinished() {
            tracing::warn!("vulnerability scan: {e:#}");
        }
        let mut pruned = Utc::now() - Duration::days(2);
        loop {
            tokio::select! {
                _ = tokio::time::sleep(std::time::Duration::from_secs(60)) => {}
                _ = state.vuln.wake.notified() => {}
            }
            // Replicas get the results from the primary.
            if state.replication.is_replica() || crate::demo::is_demo(&state) {
                continue;
            }
            while settings(&state.db).scanning {
                match state.db.vuln_next() {
                    Ok(Some((id, snap))) => {
                        let o = scan::scan(&state.vuln.feeds, id, &snap).await;
                        tracing::debug!("vulnerability scan of {id}: {} finding(s)", o.findings.len());
                        if let Err(e) = state.db.vuln_save(id, &o) {
                            tracing::warn!("vulnerability scan of {id}: {e:#}");
                        }
                    }
                    Ok(None) => break,
                    Err(e) => {
                        tracing::warn!("vulnerability scan: {e:#}");
                        break;
                    }
                }
            }
            if let Err(e) = auto_fix(&state, settings(&state.db).auto_fix.open_at(&Local::now())) {
                tracing::warn!("automatic vulnerability fixes: {e:#}");
            }
            if Utc::now() - pruned > Duration::days(1) {
                state.vuln.feeds.prune();
                pruned = Utc::now();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maintenance_window() {
        let at = |s: &str| DateTime::parse_from_rfc3339(s).unwrap();
        let mut a = AutoFix { days: Days::Weekdays, ..Default::default() };
        // 2026-12-25 is a Friday.
        assert!(a.open_at(&at("2026-12-25T23:00:00Z")));
        assert!(a.open_at(&at("2026-12-26T04:59:00Z")), "Friday's window runs into Saturday");
        assert!(!a.open_at(&at("2026-12-26T05:00:00Z")));
        assert!(!a.open_at(&at("2026-12-26T23:00:00Z")));
        assert!(!a.open_at(&at("2026-12-28T04:00:00Z")), "Sunday night isn't a weekday window");
        a.to = "22:00".into();
        assert!(a.open_at(&at("2026-12-25T12:00:00Z")));
        a.from = "25:00".into();
        assert!(a.validate().is_err());
    }
}
