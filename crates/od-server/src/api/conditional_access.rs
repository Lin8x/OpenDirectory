//! The Conditional Access page: levels for each machine and account, risk,
//! what an account would get, recent sign-ins, and turning it on without
//! locking anyone out. The rules themselves are in [`crate::access`].

use std::collections::{BTreeMap, HashMap};

use axum::extract::{Path, Query, State};
use axum::Json;
use chrono::{DateTime, Duration, Utc};
use od_core::access::ProveInput;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::access::{self, Caller, Config, Decision, Level, Mode, Risk, Rule, PRIMARY, UNIDENTIFIED};
use crate::auth::Admin;
use crate::error::{ApiError, ApiResult};
use crate::AppState;

// ------------------------------------------------------------------ proving a machine (public)

pub async fn challenge(State(s): State<AppState>) -> Json<serde_json::Value> {
    Json(serde_json::json!({ "challenge": s.access.challenge() }))
}

pub async fn prove(State(s): State<AppState>, Json(inp): Json<ProveInput>) -> ApiResult<Json<serde_json::Value>> {
    access::accept_proof(&s, &inp)?;
    Ok(Json(serde_json::json!({ "server_time": Utc::now().timestamp(), "valid_secs": access::proof_secs() })))
}

// ------------------------------------------------------------------ the page

#[derive(Serialize)]
pub struct Account {
    id: Uuid,
    username: String,
    name: String,
    domain_admin: bool,
    /// What the account's own access comes to.
    level: Level,
}

#[derive(Serialize)]
pub struct Row {
    key: String,
    name: String,
    /// `endpoint`, `server`, `replica` or `unidentified`.
    kind: &'static str,
    detail: String,
    /// The level chosen for it. `None`: it follows the default.
    chosen: Option<Level>,
    level: Level,
    /// After its risk is taken into account.
    effective: Level,
    /// The most that can be chosen.
    max: Level,
    risk: Option<Risk>,
    risk_by_hand: bool,
    why: Vec<String>,
    accounts: BTreeMap<Uuid, Level>,
    last_sign_in: Option<Last>,
}

#[derive(Serialize, Clone)]
pub struct Last {
    at: DateTime<Utc>,
    username: String,
}

#[derive(Serialize)]
pub struct Current {
    key: String,
    name: String,
    server: String,
    /// Whether this admin keeps full access here once it's on.
    keeps_full: bool,
    mfa: bool,
    decision: Decision,
}

#[derive(Serialize)]
pub struct Page {
    mode: Mode,
    confirm_by: Option<DateTime<Utc>>,
    high_risk: Level,
    medium_risk: Level,
    machines: Vec<Row>,
    accounts: Vec<Account>,
    current: Current,
}

fn max_level(key: &str) -> Level {
    // A replica is read-only.
    if key.starts_with("replica:") {
        Level::View
    } else {
        Level::Full
    }
}

fn caller(a: &Admin, c: Option<axum::Extension<Caller>>) -> Caller {
    a.limits.as_ref().map(|l| l.caller).or(c.map(|c| c.0)).unwrap_or_default()
}

fn page(s: &AppState, admin: &Admin, from: Caller) -> ApiResult<Page> {
    let cfg = access::load(s);
    let mut last: HashMap<String, Last> = HashMap::new();
    for x in s.db.access_signins(30)? {
        last.entry(x.machine).or_insert(Last { at: x.at, username: x.username });
    }
    let row = |m: access::Machine, kind, detail: String| {
        let rule = cfg.machines.get(&m.key).cloned().unwrap_or_default();
        let level = cfg.level(&m.key);
        Row {
            kind,
            detail,
            chosen: rule.level,
            level,
            effective: m.risk.map(|r| cfg.risk_cap(r)).unwrap_or(Level::Full).min(level),
            max: max_level(&m.key),
            risk: m.risk,
            risk_by_hand: rule.risk.is_some(),
            why: m.why,
            accounts: rule.accounts,
            last_sign_in: last.get(&m.key).cloned(),
            name: m.name,
            key: m.key,
        }
    };
    let mut machines = vec![];
    if let Some(m) = access::machine(s, &cfg, UNIDENTIFIED) {
        machines.push(row(m, "unidentified", "Browsers, phones, and computers without the Endpoint Agent".into()));
    }
    if let Some(m) = access::machine(s, &cfg, PRIMARY) {
        machines.push(row(m, "server", "Management Server, primary".into()));
    }
    for r in super::replication::topology(s).replicas {
        if let Some(m) = access::machine(s, &cfg, &format!("replica:{}", r.id)) {
            machines.push(row(m, "replica", r.url.map(|u| format!("Replica, {u}")).unwrap_or_else(|| "Replica".into())));
        }
    }
    let found = access::findings(s, None);
    let mut eps = s.db.list_endpoints()?;
    eps.sort_by(|a, b| a.hostname.to_lowercase().cmp(&b.hostname.to_lowercase()));
    for e in eps {
        // The Admin Center for phones can't prove which phone it's on.
        if e.unenrolled_at.is_some() || e.os == od_core::OsFamily::Android {
            continue;
        }
        let key = access::endpoint_key(e.id);
        let (risk, why) = match cfg.machines.get(&key).and_then(|r| r.risk) {
            Some(r) => (r, vec!["Set by hand".to_string()]),
            None => {
                let (x, c) = found.get(&e.id).copied().unwrap_or_default();
                access::assess(&e, x, c)
            }
        };
        let os = if e.inventory.os_name.is_empty() { e.os.label().to_string() } else { e.inventory.os_name.clone() };
        machines.push(row(access::Machine { key, name: e.hostname, risk: Some(risk), why }, "endpoint", os));
    }
    let accounts = access::console_accounts(s)?
        .into_iter()
        .map(|(u, level)| Account {
            id: u.id,
            name: if u.display_name.is_empty() { u.username.clone() } else { u.display_name.clone() },
            username: u.username,
            domain_admin: u.role == od_core::Role::Admin,
            level,
        })
        .collect();
    let decision = access::decide_for(s, &cfg, admin.user.id, from);
    let current = Current {
        key: access::caller_key(s, from),
        name: decision.machine.name.clone(),
        server: access::machine(s, &cfg, &access::server_key(s)).map(|m| m.name).unwrap_or_default(),
        keeps_full: decision.level == Level::Full,
        mfa: s.db.session_mfa(&admin.token_hash)?,
        decision,
    };
    Ok(Page {
        mode: cfg.mode,
        confirm_by: cfg.confirm_by,
        high_risk: cfg.high_risk,
        medium_risk: cfg.medium_risk,
        machines,
        accounts,
        current,
    })
}

type From = Option<axum::Extension<Caller>>;

pub async fn get(State(s): State<AppState>, from: From, admin: Admin) -> ApiResult<Json<Page>> {
    let c = caller(&admin, from);
    Ok(Json(page(&s, &admin, c)?))
}

/// Save new limits, unless they'd take away the access needed to undo them.
fn save(s: &AppState, admin: &Admin, from: Caller, cfg: &Config) -> ApiResult<()> {
    if cfg.mode == Mode::On {
        let d = access::decide_for(s, cfg, admin.user.id, from);
        if d.level < Level::Full {
            return Err(ApiError::conflict(format!(
                "You would lose full access on the machine you're using now ({}). Give a machine full access and make this change from there.",
                d.machine.name
            )));
        }
    }
    access::save(s, cfg)
}

#[derive(Deserialize)]
pub struct ModeInput {
    mode: Mode,
}

pub async fn set_mode(State(s): State<AppState>, from: From, admin: Admin, Json(inp): Json<ModeInput>) -> ApiResult<Json<Page>> {
    let c = caller(&admin, from);
    let mut cfg = access::load(&s);
    if cfg.mode != inp.mode {
        cfg.mode = inp.mode;
        cfg.confirm_by = (inp.mode == Mode::On).then(|| Utc::now() + Duration::minutes(access::CONFIRM_MINUTES));
        save(&s, &admin, c, &cfg)?;
        let what = match inp.mode {
            Mode::Off => "Off",
            Mode::Report => "Report only",
            Mode::On => "On, waiting to be confirmed",
        };
        s.db.audit(admin.name(), "conditional_access.mode", "", what);
    }
    Ok(Json(page(&s, &admin, c)?))
}

pub async fn confirm(State(s): State<AppState>, from: From, admin: Admin) -> ApiResult<Json<Page>> {
    let c = caller(&admin, from);
    let mut cfg = access::load(&s);
    if cfg.mode != Mode::On {
        return Err(ApiError::conflict("Conditional Access went back to report only. Turn it on again to keep the limits."));
    }
    if cfg.confirm_by.take().is_some() {
        save(&s, &admin, c, &cfg)?;
        s.db.audit(admin.name(), "conditional_access.confirmed", "", "Limits stay on");
    }
    Ok(Json(page(&s, &admin, c)?))
}

/// Its own route, because it works at the primary's own console even when
/// that is limited.
pub async fn turn_off(State(s): State<AppState>, from: From, admin: Admin) -> ApiResult<Json<Page>> {
    if access::turn_off_in(&s.db)? {
        s.db.audit(admin.name(), "conditional_access.mode", "", "Off");
    }
    let c = caller(&admin, from);
    Ok(Json(page(&s, &admin, c)?))
}

#[derive(Deserialize)]
pub struct RiskInput {
    high_risk: Level,
    medium_risk: Level,
}

pub async fn set_risk(State(s): State<AppState>, from: From, admin: Admin, Json(inp): Json<RiskInput>) -> ApiResult<Json<Page>> {
    if inp.high_risk > inp.medium_risk {
        return Err(ApiError::bad_request("High risk can't allow more than medium risk"));
    }
    let c = caller(&admin, from);
    let mut cfg = access::load(&s);
    (cfg.high_risk, cfg.medium_risk) = (inp.high_risk, inp.medium_risk);
    save(&s, &admin, c, &cfg)?;
    let what = format!("High: {}, medium: {}", cfg.high_risk.label(), cfg.medium_risk.label());
    s.db.audit(admin.name(), "conditional_access.risk", "", &what);
    Ok(Json(page(&s, &admin, c)?))
}

pub async fn set_machine(
    State(s): State<AppState>,
    from: From,
    admin: Admin,
    Path(key): Path<String>,
    Json(mut rule): Json<Rule>,
) -> ApiResult<Json<Page>> {
    let c = caller(&admin, from);
    let mut cfg = access::load(&s);
    let m = access::machine(&s, &cfg, &key).ok_or_else(|| ApiError::not_found("Machine"))?;
    let max = max_level(&key);
    if rule.level.iter().chain(rule.accounts.values()).any(|l| *l > max) {
        return Err(ApiError::bad_request(format!("{} is the most this machine can offer", max.label())));
    }
    if key == UNIDENTIFIED {
        rule.risk = None;
    }
    let users: HashMap<Uuid, String> = s.db.list_users()?.into_iter().map(|u| (u.id, u.username)).collect();
    if rule.accounts.keys().any(|id| !users.contains_key(id)) {
        return Err(ApiError::not_found("User"));
    }
    let mut what = vec![rule.level.map(|l| l.label()).unwrap_or("Default level").to_string()];
    what.extend(rule.accounts.iter().map(|(u, l)| format!("{}: {}", users[u], l.label())));
    if let Some(r) = rule.risk {
        what.push(format!("risk set to {r:?}").to_lowercase());
    }
    if rule == Rule::default() {
        cfg.machines.remove(&key);
    } else {
        cfg.machines.insert(key, rule);
    }
    save(&s, &admin, c, &cfg)?;
    s.db.audit(admin.name(), "conditional_access.machine", &m.name, &what.join(", "));
    Ok(Json(page(&s, &admin, c)?))
}

pub async fn signins(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<Vec<access::Signin>>> {
    Ok(Json(s.db.access_signins(7)?))
}

#[derive(Deserialize)]
pub struct CheckInput {
    user: Uuid,
    from: String,
    through: String,
}

/// What an account could do from a machine, through a server.
pub async fn check(State(s): State<AppState>, _a: Admin, Query(q): Query<CheckInput>) -> ApiResult<Json<Decision>> {
    let cfg = access::load(&s);
    let (u, own) = access::console_accounts(&s)?.into_iter().find(|(u, _)| u.id == q.user).ok_or_else(|| ApiError::not_found("User"))?;
    if access::machine(&s, &cfg, &q.from).is_none() || access::machine(&s, &cfg, &q.through).is_none() {
        return Err(ApiError::not_found("Machine"));
    }
    let mut d = access::decide(&s, &cfg, u.id, &q.from, &q.through);
    d.parts.insert(0, access::Part { label: format!("{}'s own access", u.username), level: own });
    d.level = d.level.min(own);
    Ok(Json(d))
}
