//! Tamper and removal protection for every agent (desktop, headless and
//! Android).
//!
//! - `POST /agent/unenroll`: the agent leaves management. It's authenticated
//!   with the endpoint credential, so a report can't be forged for another
//!   device. The server records `endpoint.unenroll`, marks the endpoint
//!   unenrolled and revokes the credential. With "Require unenroll code" on,
//!   a valid one-time code is needed, otherwise the attempt is refused and
//!   recorded as `endpoint.tamper`.
//! - `POST /agent/tamper` (and `CheckinRequest::tamper`): service stopped,
//!   disabled or edited, Device Admin turned off, agent not running while the
//!   device was on. Each is recorded as `endpoint.tamper`.
//! - A background job raises `endpoint.offline`, `endpoint.stale` and
//!   `endpoint.online` once per transition, with a shorter offline threshold
//!   for phones than for computers. These are audit events, so webhooks,
//!   Slack and Teams receive them like any other.
//! - `POST /endpoints/{id}/unenroll-code`: an admin generates the code
//!   (audited as `endpoint.unenroll_code`). It's shown once and stored only
//!   as a hash.
//!
//! Settings live in the meta key `endpoint_protection`
//! (`GET/PUT /settings/endpoint-protection`).

use axum::extract::{Path, State};
use axum::Json;
use chrono::{DateTime, Duration, Utc};
use od_core::protection::{self, kind, ProtectionPolicy, TamperReport, UnenrollRequest};
use od_core::OsFamily;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::auth::{Admin, EndpointCaller, Operator};
use crate::error::{ApiError, ApiResult};
use crate::AppState;

const META_KEY: &str = "endpoint_protection";
/// How long a generated unenroll code stays valid.
pub const CODE_VALID_HOURS: i64 = 72;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ProtectionSettings {
    /// Raise endpoint.offline / endpoint.stale / endpoint.online events.
    pub alerts_enabled: bool,
    /// Hours without a check-in before a computer (Windows, macOS, Linux) is reported offline.
    pub offline_hours_desktop: u32,
    /// Hours without a check-in before a phone or tablet is reported offline.
    pub offline_hours_mobile: u32,
    /// Days without a check-in before any endpoint is reported stale.
    pub stale_days: u32,
    /// Leaving management or uninstalling the agent needs an admin-issued unenroll code.
    pub require_unenroll_code: bool,
}

impl Default for ProtectionSettings {
    fn default() -> Self {
        ProtectionSettings {
            alerts_enabled: true,
            offline_hours_desktop: 24,
            offline_hours_mobile: 4,
            stale_days: 14,
            require_unenroll_code: false,
        }
    }
}

impl ProtectionSettings {
    fn validate(self) -> Result<Self, String> {
        if !(1..=720).contains(&self.offline_hours_desktop) || !(1..=720).contains(&self.offline_hours_mobile) {
            return Err("Offline thresholds are 1 to 720 hours".into());
        }
        if !(1..=365).contains(&self.stale_days) {
            return Err("The stale threshold is 1 to 365 days".into());
        }
        let longest = self.offline_hours_desktop.max(self.offline_hours_mobile) as i64;
        if self.stale_days as i64 * 24 <= longest {
            return Err("The stale threshold must be longer than both offline thresholds".into());
        }
        Ok(self)
    }

    /// No check-in for this long means offline (for this kind of device).
    pub fn offline_after(&self, os: OsFamily) -> Duration {
        Duration::hours(if os == OsFamily::Android { self.offline_hours_mobile } else { self.offline_hours_desktop } as i64)
    }
}

pub fn load(s: &AppState) -> ProtectionSettings {
    s.db.meta_get(META_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
}

pub async fn get_settings(State(s): State<AppState>, _op: Operator) -> Json<ProtectionSettings> {
    Json(load(&s))
}

pub async fn put_settings(
    State(s): State<AppState>,
    admin: Admin,
    Json(p): Json<ProtectionSettings>,
) -> ApiResult<Json<ProtectionSettings>> {
    let p = p.validate().map_err(ApiError::bad_request)?;
    let before = load(&s);
    s.db.meta_set(META_KEY, &serde_json::to_string(&p).map_err(anyhow::Error::from)?)?;
    if before != p {
        let mut changes = vec![];
        if before.alerts_enabled != p.alerts_enabled {
            changes.push(format!("offline alerts {}", if p.alerts_enabled { "on" } else { "off" }));
        }
        if before.offline_hours_desktop != p.offline_hours_desktop {
            changes.push(format!("computers offline after {} h", p.offline_hours_desktop));
        }
        if before.offline_hours_mobile != p.offline_hours_mobile {
            changes.push(format!("mobile devices offline after {} h", p.offline_hours_mobile));
        }
        if before.stale_days != p.stale_days {
            changes.push(format!("stale after {} days", p.stale_days));
        }
        if before.require_unenroll_code != p.require_unenroll_code {
            changes.push(format!("unenroll code {}", if p.require_unenroll_code { "required" } else { "not required" }));
        }
        s.db.audit(admin.name(), "settings.endpoint_protection", "Endpoint protection", &changes.join(", "));
    }
    Ok(Json(p))
}

/// What an agent gets at check-in.
pub fn policy_for(s: &AppState, endpoint: Uuid) -> ProtectionPolicy {
    let settings = load(s);
    ProtectionPolicy {
        require_unenroll_code: settings.require_unenroll_code,
        unenroll_code_hash: if settings.require_unenroll_code { s.db.unenroll_code(endpoint).ok().flatten() } else { None },
    }
}

fn clean(text: &str, max: usize) -> String {
    text.chars().filter(|c| !c.is_control()).take(max).collect::<String>().trim().to_string()
}

/// Record tamper events from an agent as `endpoint.tamper` audit entries.
pub fn record_tamper(s: &AppState, endpoint: Uuid, hostname: &str, reports: &[TamperReport]) {
    // A misbehaving agent can't flood the audit log.
    for r in reports.iter().take(20) {
        let detail = clean(&r.detail, 500);
        let at = r.at.min(Utc::now());
        let details = if detail.is_empty() {
            format!("{} ({})", r.label(), clean(&r.kind, 60))
        } else {
            format!("{}: {detail} ({})", r.label(), clean(&r.kind, 60))
        };
        s.db.audit("Endpoint Agent", "endpoint.tamper", hostname, &details);
        let _ = s.db.record_tamper(endpoint, at);
        crate::security::tampered(s, endpoint, r, &detail);
    }
}

fn hostname(s: &AppState, id: Uuid) -> String {
    s.db.get_endpoint(id).ok().flatten().map(|e| e.hostname).unwrap_or_else(|| id.to_string())
}

/// The agent reports tamper events right away (it may not get to check in again).
pub async fn agent_tamper(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(reports): Json<Vec<TamperReport>>,
) -> ApiResult<Json<Value>> {
    record_tamper(&s, auth.id, &hostname(&s, auth.id), &reports);
    Ok(Json(json!({ "ok": true })))
}

/// The agent is leaving management.
pub async fn agent_unenroll(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(req): Json<UnenrollRequest>,
) -> ApiResult<Json<Value>> {
    let host = hostname(&s, auth.id);
    let reason = clean(&req.reason, 200);
    let initiator = clean(&req.initiator, 100);
    let settings = load(&s);
    if settings.require_unenroll_code {
        let id = auth.id.to_string();
        let ok = match (s.db.unenroll_code(auth.id)?, req.code.as_deref()) {
            (Some(hash), Some(code)) => protection::code_matches(&id, code, &hash),
            _ => false,
        };
        if !ok {
            let detail = format!(
                "{}{}{}",
                if req.code.is_some() { "Wrong or expired unenroll code" } else { "No unenroll code given" },
                if reason.is_empty() { String::new() } else { format!("; {reason}") },
                if initiator.is_empty() { String::new() } else { format!("; by {initiator}") },
            );
            record_tamper(&s, auth.id, &host, &[TamperReport::now(kind::UNENROLL_BLOCKED, detail)]);
            return Err(ApiError::forbidden(
                "Your organization requires an unenroll code to leave management. Ask IT for this device's code (Admin Center > Endpoints > this endpoint > Generate unenroll code).",
            )
            .with_code("unenroll_code_required"));
        }
    }
    let summary = [
        if reason.is_empty() { "Agent left management".to_string() } else { reason.clone() },
        if initiator.is_empty() { String::new() } else { format!("by {initiator}") },
        if settings.require_unenroll_code { "with a valid unenroll code".into() } else { String::new() },
    ]
    .into_iter()
    .filter(|x| !x.is_empty())
    .collect::<Vec<_>>()
    .join(", ");
    s.db.mark_unenrolled(auth.id, &summary)?;
    s.db.audit("Endpoint Agent", "endpoint.unenroll", &host, &summary);
    Ok(Json(json!({ "ok": true })))
}

/// Generate a one-time unenroll code for an endpoint. It replaces any
/// earlier code, is valid for [`CODE_VALID_HOURS`], and is shown only now.
pub async fn issue_code(State(s): State<AppState>, admin: Admin, Path(id): Path<Uuid>) -> ApiResult<Json<Value>> {
    let e = s.db.get_endpoint(id)?.ok_or_else(|| ApiError::not_found("Endpoint"))?;
    if e.unenrolled_at.is_some() {
        return Err(ApiError::bad_request("This endpoint already left management"));
    }
    let code = new_code();
    let expires = Utc::now() + Duration::hours(CODE_VALID_HOURS);
    s.db.set_unenroll_code(id, &protection::unenroll_code_hash(&id.to_string(), &code), expires)?;
    s.hub.wake(id);
    s.db.audit(
        admin.name(),
        "endpoint.unenroll_code",
        &e.hostname,
        &format!("Unenroll code generated, valid for {CODE_VALID_HOURS} hours"),
    );
    Ok(Json(json!({
        "code": code,
        "expires_at": expires,
        "required": load(&s).require_unenroll_code,
    })))
}

/// 12 characters from an alphabet without look-alikes (no 0/O, 1/I/L),
/// grouped in fours: about 60 bits.
fn new_code() -> String {
    const ALPHABET: &[u8] = b"23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    use rand::RngCore;
    let mut rng = rand::thread_rng();
    let chars: Vec<char> = (0..12).map(|_| ALPHABET[rng.next_u32() as usize % ALPHABET.len()] as char).collect();
    chars.chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}

// ------------------------------------------------------------ offline alerts

/// online, offline or stale for an endpoint last seen at `last_seen`.
fn presence(settings: &ProtectionSettings, os: OsFamily, last_seen: Option<DateTime<Utc>>, now: DateTime<Utc>) -> &'static str {
    let Some(t) = last_seen else { return "stale" };
    let gap = now - t;
    if gap > Duration::days(settings.stale_days as i64) {
        "stale"
    } else if gap > settings.offline_after(os) {
        "offline"
    } else {
        "online"
    }
}

fn human(d: Duration) -> String {
    if d.num_days() >= 2 {
        format!("{} days", d.num_days())
    } else if d.num_hours() >= 1 {
        format!("{} h", d.num_hours())
    } else {
        format!("{} min", d.num_minutes().max(1))
    }
}

/// One pass of the alerting job. Each transition is raised once; the state
/// is stored per endpoint, so a restart doesn't raise them again.
pub fn check_presence(s: &AppState) -> anyhow::Result<()> {
    let settings = load(s);
    let now = Utc::now();
    for (id, host, os, last_seen, unenrolled, state) in s.db.endpoint_presence()? {
        if unenrolled {
            continue;
        }
        let os: OsFamily = serde_json::from_value(Value::String(os)).unwrap_or(OsFamily::Linux);
        let new = presence(&settings, os, last_seen, now);
        let Some(old) = state else {
            // First check after an upgrade: take the current state without alerting.
            s.db.set_alert_state(id, new)?;
            continue;
        };
        if old == new {
            continue;
        }
        s.db.set_alert_state(id, new)?;
        if !settings.alerts_enabled {
            continue;
        }
        let since = last_seen.map(|t| format!("last check-in {} ago", human(now - t))).unwrap_or_else(|| "never checked in".into());
        let kind = if os == OsFamily::Android { "mobile device" } else { "computer" };
        match new {
            "offline" => s.db.audit(
                "Monitoring",
                "endpoint.offline",
                &host,
                &format!("No check-in for over {} h ({kind} threshold); {since}", settings.offline_after(os).num_hours()),
            ),
            "stale" => {
                s.db.audit("Monitoring", "endpoint.stale", &host, &format!("No check-in for over {} days; {since}", settings.stale_days))
            }
            _ => s.db.audit("Monitoring", "endpoint.online", &host, &format!("Checking in again after being {old}")),
        }
    }
    Ok(())
}

/// Check every minute, on the primary server only (replicas would raise the same alerts again).
pub fn spawn_monitor(s: AppState) {
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            if s.replication.is_replica() {
                continue;
            }
            if let Err(e) = check_presence(&s) {
                tracing::warn!("endpoint presence check: {e:#}");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thresholds_differ_for_phones() {
        let st = ProtectionSettings::default();
        let now = Utc::now();
        let five_h = Some(now - Duration::hours(5));
        assert_eq!(presence(&st, OsFamily::Android, five_h, now), "offline");
        assert_eq!(presence(&st, OsFamily::Windows, five_h, now), "online");
        assert_eq!(presence(&st, OsFamily::Linux, Some(now - Duration::hours(25)), now), "offline");
        assert_eq!(presence(&st, OsFamily::Macos, Some(now - Duration::days(15)), now), "stale");
        assert_eq!(presence(&st, OsFamily::Macos, None, now), "stale");
    }

    #[test]
    fn settings_validate() {
        assert!(ProtectionSettings::default().validate().is_ok());
        assert!(ProtectionSettings { stale_days: 1, offline_hours_desktop: 24, ..Default::default() }.validate().is_err());
        assert!(ProtectionSettings { offline_hours_mobile: 0, ..Default::default() }.validate().is_err());
    }

    #[test]
    fn codes_are_grouped_and_unambiguous() {
        let c = new_code();
        assert_eq!(c.len(), 14);
        assert!(c.chars().all(|ch| ch == '-' || "23456789ABCDEFGHJKMNPQRSTUVWXYZ".contains(ch)));
    }
}
