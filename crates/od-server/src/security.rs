//! Security Alerts: things on the network and on endpoints that someone
//! should look at.
//!
//! Detections call [`raise`]. The same thing happening again updates the open
//! alert instead of adding another one, and nothing is raised while Security
//! Alerts or that detection is off, or for something an admin closed as
//! expected. Off until an admin turns it on.
//!
//! What is watched now comes from data the server already has: sign-ins to
//! OpenDirectory, DHCP leases and tamper reports from agents.

use std::collections::BTreeSet;
use std::net::IpAddr;

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use od_core::protection::{kind, TamperReport};
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::Db;
use crate::netsvc::dhcp::Lease;
use crate::AppState;

const SETTINGS_KEY: &str = "security_alerts";
/// Failed sign-ins count together within this time.
const SIGN_IN_WINDOW_MINUTES: i64 = 60;
/// This many failures for one account raise an alert.
const ACCOUNT_FAILURES: usize = 5;
/// This many different accounts tried from one address raise an alert.
const SPRAY_ACCOUNTS: usize = 8;
/// Closed alerts are kept this long.
const KEEP_CLOSED_DAYS: i64 = 90;
/// An alert's timeline keeps its first entry and the latest ones.
const MAX_TIMELINE: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Low,
    Medium,
    High,
    Critical,
}

/// One thing that is watched for, with the advice its alerts show.
#[derive(Debug, Serialize)]
pub struct Detection {
    pub id: &'static str,
    /// traffic, sign_in, device or tamper.
    pub category: &'static str,
    pub name: &'static str,
    /// Where the data comes from.
    pub source: &'static str,
    pub covers: &'static str,
    pub advice: &'static [&'static str],
    pub harmless: &'static str,
    /// MITRE ATT&CK technique.
    pub technique: Option<(&'static str, &'static str)>,
}

pub const SIGN_IN_ACCOUNT: &str = "sign_in_account";
pub const SIGN_IN_SPRAY: &str = "sign_in_spray";
pub const NEW_DEVICE: &str = "new_device";
pub const AGENT_TAMPER: &str = "agent_tamper";

pub const DETECTIONS: [Detection; 4] = [
    Detection {
        id: SIGN_IN_ACCOUNT,
        category: "sign_in",
        name: "Repeated failed sign-ins for one account",
        source: "Sign-in log",
        covers: "Admin Center, LDAP and RADIUS",
        advice: &[
            "Ask the account's owner whether this was them.",
            "If not, reset the password and require two-factor sign-in.",
            "Look for a device or app that still has an old password saved.",
        ],
        harmless: "Often a phone, printer or app that still uses an old password.",
        technique: Some(("T1110.001", "Password Guessing")),
    },
    Detection {
        id: SIGN_IN_SPRAY,
        category: "sign_in",
        name: "One address trying many accounts",
        source: "Sign-in log",
        covers: "Admin Center and LDAP",
        advice: &["Find the device that has this address.", "Require two-factor sign-in for every Domain Admin."],
        harmless: "An app or reverse proxy that signs people in for others shows as one address.",
        technique: Some(("T1110.003", "Password Spraying")),
    },
    Detection {
        id: NEW_DEVICE,
        category: "device",
        name: "New device on the network",
        source: "DHCP server",
        covers: "Networks where this server runs DHCP",
        advice: &["If nobody knows it, block it in your access point or switch.", "If it's a company device, enroll it."],
        harmless: "Usually a visitor's or an employee's phone. Phones can also show up again with a new private address.",
        technique: Some(("T1200", "Hardware Additions")),
    },
    Detection {
        id: AGENT_TAMPER,
        category: "tamper",
        name: "Agent stopped, disabled or removed",
        source: "Endpoint Agent",
        covers: "All endpoints",
        advice: &["Ask the person using the endpoint what happened.", "Remove local admin rights if they aren't needed."],
        harmless: "Can happen during troubleshooting or a repair.",
        technique: Some(("T1685", "Disable or Modify Tools")),
    },
];

pub fn detection(id: &str) -> Option<&'static Detection> {
    DETECTIONS.iter().find(|d| d.id == id)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Settings {
    pub enabled: bool,
    /// Detections that are turned off.
    pub off: BTreeSet<String>,
    /// Alerts this severe or worse go to Slack, Teams and webhooks. None: nothing does.
    pub notify: Option<Severity>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { enabled: false, off: BTreeSet::new(), notify: Some(Severity::High) }
    }
}

pub fn settings(db: &Db) -> Settings {
    db.meta_get(SETTINGS_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
}

/// Save the settings. Turning Security Alerts on takes the devices that have
/// a lease now as known, so they don't all show up as new.
pub fn save_settings(s: &AppState, v: &Settings) -> Result<()> {
    if v.enabled && !settings(&s.db).enabled {
        for l in crate::netsvc::dhcp::load_leases(s) {
            s.db.device_is_new(&l.mac)?;
        }
    }
    s.db.meta_set(SETTINGS_KEY, &serde_json::to_string(v)?)
}

fn watching(s: &AppState, detection: &str) -> bool {
    let v = settings(&s.db);
    v.enabled && !v.off.contains(detection) && !s.replication.is_replica()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Moment {
    pub at: DateTime<Utc>,
    pub text: String,
}

/// What a detection found.
pub struct Found {
    pub detection: &'static str,
    /// The same key again is the same alert.
    pub key: String,
    pub severity: Severity,
    pub title: String,
    pub summary: String,
    pub endpoint: Option<Uuid>,
    /// Where it happened, when that isn't an endpoint.
    pub place: String,
    pub facts: Vec<(String, String)>,
    pub analysis: Vec<(String, String)>,
    pub event: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct Data {
    facts: Vec<(String, String)>,
    analysis: Vec<(String, String)>,
    timeline: Vec<Moment>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Alert {
    pub id: i64,
    pub detection: String,
    pub severity: Severity,
    pub title: String,
    pub summary: String,
    pub endpoint_id: Option<Uuid>,
    pub place: String,
    pub facts: Vec<(String, String)>,
    pub analysis: Vec<(String, String)>,
    pub timeline: Vec<Moment>,
    pub first_at: DateTime<Utc>,
    pub last_at: DateTime<Utc>,
    pub count: i64,
    pub closed: Option<Closed>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Closed {
    pub at: DateTime<Utc>,
    pub by: String,
    pub reason: Reason,
    pub note: String,
    /// Still set to not alert again.
    pub muted: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    Resolved,
    FalseAlarm,
    /// Don't alert again for the same thing.
    Expected,
}

/// Raise an alert, or add to the open one for the same thing.
pub fn raise(s: &AppState, f: Found) {
    if !watching(s, f.detection) {
        return;
    }
    let (sev, title, summary) = (f.severity, f.title.clone(), f.summary.clone());
    let place = f.endpoint.and_then(|id| s.db.get_endpoint(id).ok().flatten()).map(|e| e.hostname).unwrap_or_else(|| f.place.clone());
    match s.db.security_raise(f) {
        // Tell people once, and again when it gets worse.
        Ok(Some(true)) if settings(&s.db).notify.is_some_and(|min| sev >= min) => {
            s.db.audit("Security Alerts", "security.alert", &place, &format!("{title}: {summary}"));
        }
        Ok(_) => {}
        Err(e) => tracing::warn!("couldn't save a security alert: {e:#}"),
    }
}

fn pairs<const N: usize>(v: [(&str, String); N]) -> Vec<(String, String)> {
    v.into_iter().filter(|(_, v)| !v.is_empty()).map(|(k, v)| (k.to_string(), v)).collect()
}

/// A sign-in to OpenDirectory failed because the name or password was wrong.
/// `from` is the address it came from, when that says who tried: a RADIUS
/// client asks for others, so it has none.
pub fn sign_in_failed(s: &AppState, account: &str, service: &str, from: Option<IpAddr>) {
    if !watching(s, SIGN_IN_ACCOUNT) && !watching(s, SIGN_IN_SPRAY) {
        return;
    }
    let from = from.map(|ip| ip.to_canonical()).filter(|ip| !ip.is_loopback()).map(|ip| ip.to_string()).unwrap_or_default();
    // Someone who types a password as the name shouldn't fill the alert.
    let account: String = account.chars().filter(|c| !c.is_control()).take(64).collect();
    let recent = match s.db.sign_in_failure(&account, service, &from) {
        Ok(v) => v,
        Err(e) => return tracing::warn!("couldn't record a failed sign-in: {e:#}"),
    };
    let source = if from.is_empty() { service.to_string() } else { format!("{service}, from {from}") };
    let mine: Vec<_> = recent.iter().filter(|f| f.account == account).collect();
    if mine.len() >= ACCOUNT_FAILURES {
        let known = s.db.get_user_by_username(&account).ok().flatten();
        let addresses: BTreeSet<&str> = mine.iter().map(|f| f.from.as_str()).filter(|f| !f.is_empty()).collect();
        let services: BTreeSet<&str> = mine.iter().map(|f| f.service.as_str()).collect();
        raise(
            s,
            Found {
                detection: SIGN_IN_ACCOUNT,
                key: format!("account:{account}"),
                severity: Severity::Medium,
                title: format!("Repeated failed sign-ins for {account}"),
                summary: format!("{} failed in the last hour. None worked.", mine.len()),
                endpoint: None,
                place: service.into(),
                facts: pairs([("Account", account.clone()), ("From", join(&addresses)), ("Signing in to", join(&services))]),
                analysis: pairs([
                    ("Failed in the last hour", mine.len().to_string()),
                    ("Account exists", if known.is_some() { "Yes" } else { "No" }.into()),
                    (
                        "Account type",
                        known.map(|u| if u.role == od_core::Role::Admin { "Domain Admin" } else { "User" }.to_string()).unwrap_or_default(),
                    ),
                ]),
                event: format!("Failed sign-in: {source}"),
            },
        );
    }
    if from.is_empty() {
        return;
    }
    let same: Vec<_> = recent.iter().filter(|f| f.from == from).collect();
    let accounts: BTreeSet<&str> = same.iter().map(|f| f.account.as_str()).collect();
    if accounts.len() >= SPRAY_ACCOUNTS {
        let exist = accounts.iter().filter(|a| s.db.get_user_by_username(a).ok().flatten().is_some()).count();
        let shown: Vec<&str> = accounts.iter().take(10).copied().collect();
        let more = accounts.len() - shown.len();
        raise(
            s,
            Found {
                detection: SIGN_IN_SPRAY,
                key: format!("address:{from}"),
                severity: Severity::High,
                title: format!("One address tried {} accounts", accounts.len()),
                summary: format!("{from} failed to sign in as {} different users in the last hour.", accounts.len()),
                endpoint: s.db.endpoint_with_ip(&from),
                place: service.into(),
                facts: pairs([
                    ("From", from.clone()),
                    ("Signing in to", service.into()),
                    ("Accounts", format!("{}{}", shown.join(", "), if more > 0 { format!(" and {more} more") } else { String::new() })),
                ]),
                analysis: pairs([
                    ("Failed in the last hour", same.len().to_string()),
                    ("Accounts that exist", format!("{exist} of {}", accounts.len())),
                ]),
                event: format!("Failed sign-in as {account}"),
            },
        );
    }
}

/// A sign-in worked. Right after many failures, the password may have been guessed.
pub fn sign_in_worked(s: &AppState, account: &str, service: &str, from: Option<IpAddr>) {
    if !watching(s, SIGN_IN_ACCOUNT) {
        return;
    }
    let failed = s.db.sign_in_failures().unwrap_or_default().iter().filter(|f| f.account == account).count();
    if failed < ACCOUNT_FAILURES {
        return;
    }
    let from = from.map(|ip| ip.to_canonical().to_string()).unwrap_or_default();
    raise(
        s,
        Found {
            detection: SIGN_IN_ACCOUNT,
            key: format!("account:{account}"),
            severity: Severity::High,
            title: format!("Repeated failed sign-ins for {account}, then one that worked"),
            summary: format!("{failed} failed within an hour, then someone signed in."),
            endpoint: None,
            place: service.into(),
            facts: pairs([("Account", account.into()), ("Signed in from", from.clone()), ("Signing in to", service.into())]),
            analysis: pairs([("Failed before it worked", failed.to_string())]),
            event: if from.is_empty() { format!("Signed in: {service}") } else { format!("Signed in: {service}, from {from}") },
        },
    );
    let _ = s.db.sign_in_forget(account);
}

fn join(v: &BTreeSet<&str>) -> String {
    let shown: Vec<&str> = v.iter().take(5).copied().collect();
    let more = v.len() - shown.len();
    format!("{}{}", shown.join(", "), if more > 0 { format!(" and {more} more") } else { String::new() })
}

/// The DHCP server gave out an address.
pub fn device_leased(s: &AppState, l: &Lease) {
    // Learned even while the detection is off, so turning it on isn't noisy.
    if !settings(&s.db).enabled || !s.db.device_is_new(&l.mac).unwrap_or(false) {
        return;
    }
    let enrolled =
        s.db.list_endpoints().unwrap_or_default().iter().any(|e| e.inventory.interfaces.iter().any(|i| same_mac(&i.mac, &l.mac)));
    if enrolled {
        return;
    }
    // The second-lowest bit of the first byte marks an address the device made up.
    let private = l.mac.get(..2).and_then(|b| u8::from_str_radix(b, 16).ok()).is_some_and(|b| b & 2 != 0);
    let name: String = l.hostname.chars().filter(|c| !c.is_control()).take(64).collect();
    raise(
        s,
        Found {
            detection: NEW_DEVICE,
            key: format!("mac:{}", l.mac),
            severity: Severity::Low,
            title: "New device on the network".into(),
            summary: format!("{} isn't enrolled and got {} from your DHCP server.", if name.is_empty() { "A device" } else { &name }, l.ip),
            endpoint: None,
            place: l.scope.clone(),
            facts: pairs([
                ("Name it gave", name.clone()),
                ("Address", l.ip.clone()),
                ("MAC address", l.mac.clone()),
                ("Network", l.scope.clone()),
            ]),
            analysis: pairs([(
                "MAC address type",
                if private { "Private, made up by the device" } else { "Set by the manufacturer" }.into(),
            )]),
            event: format!("First lease, {}", l.ip),
        },
    );
}

fn same_mac(a: &str, b: &str) -> bool {
    let hex = |m: &str| m.chars().filter(char::is_ascii_hexdigit).collect::<String>().to_lowercase();
    !hex(a).is_empty() && hex(a) == hex(b)
}

/// An agent reported tampering.
pub fn tampered(s: &AppState, endpoint: Uuid, r: &TamperReport, detail: &str) {
    let severity = match r.kind.as_str() {
        kind::SERVICE_REMOVED | kind::SERVICE_DISABLED | kind::DEVICE_ADMIN_DISABLED => Severity::High,
        _ => Severity::Medium,
    };
    raise(
        s,
        Found {
            detection: AGENT_TAMPER,
            key: format!("tamper:{endpoint}:{}", r.kind),
            severity,
            title: r.label().into(),
            summary: if detail.is_empty() { "Reported by the Endpoint Agent.".into() } else { detail.into() },
            endpoint: Some(endpoint),
            place: String::new(),
            facts: pairs([("What happened", r.label().into()), ("Details", detail.into())]),
            analysis: vec![],
            event: r.label().into(),
        },
    );
}

/// Forget old closed alerts and failed sign-ins.
pub fn prune(db: &Db) -> Result<()> {
    let c = db.lock();
    c.execute(
        "DELETE FROM security_alerts WHERE closed_at < ? AND muted = 0",
        [(Utc::now() - Duration::days(KEEP_CLOSED_DAYS)).timestamp()],
    )?;
    c.execute("DELETE FROM sign_in_failures WHERE at < ?", [(Utc::now() - Duration::minutes(SIGN_IN_WINDOW_MINUTES)).timestamp()])?;
    Ok(())
}

struct Failure {
    account: String,
    service: String,
    from: String,
}

fn time(t: i64) -> DateTime<Utc> {
    DateTime::from_timestamp(t, 0).unwrap_or_default()
}

fn severity(n: i64) -> Severity {
    match n {
        0 => Severity::Low,
        1 => Severity::Medium,
        2 => Severity::High,
        _ => Severity::Critical,
    }
}

const COLUMNS: &str =
    "id, detection, severity, title, summary, endpoint_id, place, data, first_at, last_at, count, closed_at, closed_by, reason, note, muted";

fn alert(r: &Row) -> rusqlite::Result<Alert> {
    let data: Data = serde_json::from_str(&r.get::<_, String>(7)?).unwrap_or_default();
    let closed = match r.get::<_, Option<i64>>(11)? {
        None => None,
        Some(at) => Some(Closed {
            at: time(at),
            by: r.get(12)?,
            reason: serde_json::from_value(serde_json::Value::String(r.get(13)?)).unwrap_or(Reason::Resolved),
            note: r.get(14)?,
            muted: r.get(15)?,
        }),
    };
    Ok(Alert {
        id: r.get(0)?,
        detection: r.get(1)?,
        severity: severity(r.get(2)?),
        title: r.get(3)?,
        summary: r.get(4)?,
        endpoint_id: r.get::<_, Option<String>>(5)?.and_then(|v| Uuid::parse_str(&v).ok()),
        place: r.get(6)?,
        facts: data.facts,
        analysis: data.analysis,
        timeline: data.timeline,
        first_at: time(r.get(8)?),
        last_at: time(r.get(9)?),
        count: r.get(10)?,
        closed,
    })
}

impl Db {
    /// Save a finding. `Some(true)` when it's new or got worse, `None` when it's muted.
    fn security_raise(&self, f: Found) -> Result<Option<bool>> {
        let c = self.lock();
        if c.prepare("SELECT 1 FROM security_alerts WHERE key = ? AND muted = 1")?.exists([&f.key])? {
            return Ok(None);
        }
        let now = Utc::now();
        let moment = Moment { at: now, text: f.event };
        let open: Option<(i64, i64, String)> = c
            .query_row("SELECT id, severity, data FROM security_alerts WHERE key = ? AND closed_at IS NULL", [&f.key], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()?;
        let mut data = Data { facts: f.facts, analysis: f.analysis, timeline: vec![] };
        let Some((id, before, old)) = open else {
            data.timeline.push(moment);
            c.execute(
                "INSERT INTO security_alerts(key, detection, severity, title, summary, endpoint_id, place, data, first_at, last_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)",
                params![
                    f.key,
                    f.detection,
                    f.severity as i64,
                    f.title,
                    f.summary,
                    f.endpoint.map(|e| e.to_string()),
                    f.place,
                    serde_json::to_string(&data)?,
                    now.timestamp()
                ],
            )?;
            return Ok(Some(true));
        };
        data.timeline = serde_json::from_str::<Data>(&old).unwrap_or_default().timeline;
        data.timeline.push(moment);
        if data.timeline.len() > MAX_TIMELINE {
            data.timeline.remove(1);
        }
        let worse = f.severity as i64 > before;
        // A later, milder finding doesn't hide that it was serious.
        if worse || f.severity as i64 == before {
            c.execute(
                "UPDATE security_alerts SET severity = ?, title = ?, summary = ? WHERE id = ?",
                params![f.severity as i64, f.title, f.summary, id],
            )?;
        }
        c.execute(
            "UPDATE security_alerts SET data = ?, last_at = ?, count = count + 1 WHERE id = ?",
            params![serde_json::to_string(&data)?, now.timestamp(), id],
        )?;
        Ok(Some(worse))
    }

    /// Open alerts, worst and newest first, or closed ones, newest first.
    pub fn security_alerts(&self, closed: bool) -> Result<Vec<Alert>> {
        let c = self.lock();
        let sql = if closed {
            format!("SELECT {COLUMNS} FROM security_alerts WHERE closed_at IS NOT NULL ORDER BY closed_at DESC, id DESC LIMIT 1000")
        } else {
            format!(
                "SELECT {COLUMNS} FROM security_alerts WHERE closed_at IS NULL ORDER BY severity DESC, last_at DESC, id DESC LIMIT 1000"
            )
        };
        let mut st = c.prepare(&sql)?;
        let rows = st.query_map([], alert)?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn security_alert(&self, id: i64) -> Result<Option<Alert>> {
        Ok(self.lock().query_row(&format!("SELECT {COLUMNS} FROM security_alerts WHERE id = ?"), [id], alert).optional()?)
    }

    /// Close an open alert. False when it's already closed.
    pub fn security_close(&self, id: i64, by: &str, reason: Reason, note: &str) -> Result<bool> {
        let name = serde_json::to_value(reason)?.as_str().unwrap_or_default().to_string();
        Ok(self.lock().execute(
            "UPDATE security_alerts SET closed_at = ?, closed_by = ?, reason = ?, note = ?, muted = ? WHERE id = ? AND closed_at IS NULL",
            params![Utc::now().timestamp(), by, name, note, reason == Reason::Expected, id],
        )? > 0)
    }

    /// Alert again for the thing a closed alert was about.
    pub fn security_unmute(&self, id: i64) -> Result<bool> {
        Ok(self.lock().execute("UPDATE security_alerts SET muted = 0 WHERE id = ? AND muted = 1", [id])? > 0)
    }

    /// Record a failed sign-in and return all recent ones.
    fn sign_in_failure(&self, account: &str, service: &str, from: &str) -> Result<Vec<Failure>> {
        self.lock().execute(
            "INSERT INTO sign_in_failures(at, account, service, source) VALUES (?, ?, ?, ?)",
            params![Utc::now().timestamp(), account, service, from],
        )?;
        self.sign_in_failures()
    }

    fn sign_in_failures(&self) -> Result<Vec<Failure>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT account, service, source FROM sign_in_failures WHERE at >= ? ORDER BY at DESC LIMIT 5000")?;
        let rows = st
            .query_map([(Utc::now() - Duration::minutes(SIGN_IN_WINDOW_MINUTES)).timestamp()], |r| {
                Ok(Failure { account: r.get(0)?, service: r.get(1)?, from: r.get(2)? })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    fn sign_in_forget(&self, account: &str) -> Result<()> {
        self.lock().execute("DELETE FROM sign_in_failures WHERE account = ?", [account])?;
        Ok(())
    }

    /// Remember a device. True the first time it's seen.
    fn device_is_new(&self, mac: &str) -> Result<bool> {
        Ok(self.lock().execute(
            "INSERT OR IGNORE INTO known_devices(mac, first_seen) VALUES (?, ?)",
            params![mac.to_lowercase(), Utc::now().timestamp()],
        )? > 0)
    }

    fn endpoint_with_ip(&self, ip: &str) -> Option<Uuid> {
        let mut with = self.list_endpoints().ok()?.into_iter().filter(|e| {
            e.unenrolled_at.is_none() && e.inventory.interfaces.iter().any(|i| i.ips.iter().any(|x| x.split('/').next() == Some(ip)))
        });
        // Two sites can use the same address: then it can't be told which one it is.
        with.next().filter(|_| with.next().is_none()).map(|e| e.id)
    }
}
