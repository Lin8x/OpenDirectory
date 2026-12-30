//! Conditional Access: limits what an account can do by the machine it's
//! used on, so one compromised computer can't reach everything.
//!
//! - Every request comes *from* a machine and goes *through* a server. Each
//!   has an access [`Level`]; the lowest one that applies wins. An account
//!   can have its own level on a machine, used instead of the machine's.
//! - A machine at risk is lowered further, until the problem is fixed.
//! - Machines prove who they are with their Endpoint Agent's device key (see
//!   `od_client::machine`). Whatever can't, such as a browser or a phone, is
//!   an unidentified device. So is a machine that hides its identity, which
//!   is why no machine should be limited below unidentified devices.
//! - Limits only take away. They're checked in one place ([`enforce`]) for
//!   every API route, and a route that isn't listed needs full access.
//! - In report-only mode nothing is refused, only recorded.

use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::extract::{OriginalUri, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
pub use od_core::access::Level;
use od_core::access::{proof_statement, request_statement, ProveInput, MACHINE_HEADER, MACHINE_UNKNOWN_HEADER};
use od_core::{Endpoint, User};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::crypto::sha256_hex;
use crate::error::{ApiError, ApiResult};
use crate::rbac::Permission;
use crate::AppState;

pub const META_KEY: &str = "conditional_access";
pub const PRIMARY: &str = "primary";
pub const UNIDENTIFIED: &str = "unidentified";
/// How long a machine's proof lasts before the client renews it.
const PROOF_VALID: Duration = Duration::from_secs(15 * 60);
/// How far a request's time may be off.
const REQUEST_SKEW_SECS: i64 = 120;
const CHALLENGE_SECS: i64 = 120;
/// How often open remote sessions are checked again.
pub const RECHECK: Duration = Duration::from_secs(15);
/// How long to confirm after turning it on.
pub const CONFIRM_MINUTES: i64 = 10;
/// A tampering report counts against a machine this long.
const TAMPER_DAYS: i64 = 7;

// ------------------------------------------------------------------ settings

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    #[default]
    Off,
    /// Record what would be refused, but refuse nothing.
    Report,
    On,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Risk {
    Low,
    Medium,
    High,
}

impl Risk {
    fn label(self) -> &'static str {
        match self {
            Risk::Low => "Low",
            Risk::Medium => "Medium",
            Risk::High => "High",
        }
    }
}

/// What an admin chose for one machine.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct Rule {
    /// `None` follows the default for this kind of machine.
    #[serde(default)]
    pub level: Option<Level>,
    /// Used instead of the machine's level for these accounts.
    #[serde(default)]
    pub accounts: BTreeMap<Uuid, Level>,
    /// Set by hand. `None` works it out from what the agent reports.
    #[serde(default)]
    pub risk: Option<Risk>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    #[serde(default)]
    pub mode: Mode,
    /// After turning it on: back to report only at this time, unless an
    /// admin confirmed that they still have access.
    #[serde(default)]
    pub confirm_by: Option<DateTime<Utc>>,
    /// The most a machine at this risk allows.
    pub high_risk: Level,
    pub medium_risk: Level,
    /// By machine key: `endpoint:<id>`, `replica:<id>`, `primary` or `unidentified`.
    #[serde(default)]
    pub machines: BTreeMap<String, Rule>,
}

impl Default for Config {
    fn default() -> Self {
        Config { mode: Mode::Off, confirm_by: None, high_risk: Level::View, medium_risk: Level::Full, machines: BTreeMap::new() }
    }
}

impl Config {
    /// The level of a machine nobody chose one for.
    pub fn default_level(&self, key: &str) -> Level {
        match key {
            PRIMARY => Level::Full,
            UNIDENTIFIED => Level::View,
            k if k.starts_with("replica:") => Level::View,
            _ => self.level(UNIDENTIFIED),
        }
    }
    pub fn level(&self, key: &str) -> Level {
        self.machines.get(key).and_then(|r| r.level).unwrap_or_else(|| self.default_level(key))
    }
    pub fn risk_cap(&self, r: Risk) -> Level {
        match r {
            Risk::High => self.high_risk,
            Risk::Medium => self.medium_risk,
            Risk::Low => Level::Full,
        }
    }
    /// The most any account can do from it, leaving risk aside.
    fn highest(&self, key: &str) -> Level {
        let own = self.machines.get(key).and_then(|r| r.accounts.values().max().copied()).unwrap_or(Level::Blocked);
        own.max(self.level(key))
    }
}

pub fn load(s: &AppState) -> Config {
    let mut c: Config = match s.db.meta_get(META_KEY) {
        Ok(Some(j)) => serde_json::from_str(&j).unwrap_or_default(),
        _ => Config::default(),
    };
    if c.mode == Mode::On && c.confirm_by.is_some_and(|t| t <= Utc::now()) {
        c.mode = Mode::Report;
        c.confirm_by = None;
    }
    c
}

pub fn save(s: &AppState, c: &Config) -> ApiResult<()> {
    Ok(s.db.meta_set(META_KEY, &serde_json::to_string(c).map_err(anyhow::Error::from)?)?)
}

// ------------------------------------------------------------------ machines

/// The machine a request comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Caller {
    /// The Admin Center app that hosts this server.
    Console,
    Endpoint(Uuid),
    #[default]
    Unidentified,
}

/// Marks requests that arrived on the hosting app's own loopback listener.
#[derive(Clone, Copy)]
pub struct LocalConsole;

pub fn endpoint_key(id: Uuid) -> String {
    format!("endpoint:{id}")
}

/// This server's key in the settings.
pub fn server_key(s: &AppState) -> String {
    let st = s.replication.get();
    match st.replica_id {
        Some(id) if st.replica => format!("replica:{id}"),
        _ => PRIMARY.into(),
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Machine {
    pub key: String,
    pub name: String,
    pub risk: Option<Risk>,
    pub why: Vec<String>,
}

fn count(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

/// How risky an endpoint is, from what its agent reports.
pub fn assess(e: &Endpoint, exploited: usize, critical: usize) -> (Risk, Vec<String>) {
    let mut risk = Risk::Low;
    let mut why = vec![];
    let mut add = |r: Risk, text: String| {
        risk = risk.max(r);
        why.push(text);
    };
    if e.last_tamper_at.is_some_and(|t| Utc::now() - t < chrono::Duration::days(TAMPER_DAYS)) {
        add(Risk::High, format!("The Endpoint Agent was tampered with or stopped in the last {TAMPER_DAYS} days"));
    }
    if exploited > 0 {
        add(
            Risk::High,
            count(exploited, "vulnerability on it is known to be exploited", "vulnerabilities on it are known to be exploited"),
        );
    }
    if critical > 0 {
        add(Risk::Medium, count(critical, "critical vulnerability", "critical vulnerabilities"));
    }
    if e.inventory.disk_encrypted == Some(false) {
        add(Risk::Medium, "The disk isn't encrypted".into());
    }
    if e.inventory.firewall_enabled == Some(false) {
        add(Risk::Medium, "The firewall is off".into());
    }
    let updates = e.inventory.patches.as_ref().map(|p| p.pending.iter().filter(|p| p.security).count()).unwrap_or(0);
    if updates > 0 {
        add(Risk::Medium, count(updates, "security update is waiting", "security updates are waiting"));
    }
    let failing = e
        .compliance
        .iter()
        .filter(|c| matches!(c.state, od_core::ComplianceState::NonCompliant | od_core::ComplianceState::Failed))
        .count();
    if failing > 0 {
        add(Risk::Medium, count(failing, "policy setting isn't applied", "policy settings aren't applied"));
    }
    if e.last_seen_at.is_none_or(|t| Utc::now() - t > chrono::Duration::days(TAMPER_DAYS)) {
        add(Risk::Medium, format!("It hasn't checked in for {TAMPER_DAYS} days"));
    }
    if why.is_empty() {
        why.push("No problems found".into());
    }
    (risk, why)
}

/// Exploited and critical open vulnerabilities of one endpoint, or of all.
pub fn findings(s: &AppState, id: Option<Uuid>) -> HashMap<Uuid, (usize, usize)> {
    let mut out: HashMap<Uuid, (usize, usize)> = HashMap::new();
    for r in s.db.vuln_findings(id, false).unwrap_or_default() {
        let e = out.entry(r.finding.endpoint_id).or_default();
        if r.finding.exploited {
            e.0 += 1;
        } else if r.finding.severity == od_core::vuln::Severity::Critical {
            e.1 += 1;
        }
    }
    out
}

/// The same for one endpoint, remembered briefly because it's needed for
/// every request.
fn recent_findings(s: &AppState, id: Uuid) -> (usize, usize) {
    let lock = || s.access.findings.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, n)) = lock().get(&id) {
        if at.elapsed() < RECHECK {
            return *n;
        }
    }
    let n = findings(s, Some(id)).get(&id).copied().unwrap_or_default();
    lock().insert(id, (Instant::now(), n));
    n
}

/// Look up a machine by its key. `None` when there's no such machine (any more).
pub fn machine(s: &AppState, cfg: &Config, key: &str) -> Option<Machine> {
    let by_hand = cfg.machines.get(key).and_then(|r| r.risk);
    let fixed = |name: String| Machine {
        key: key.into(),
        name,
        risk: (key != UNIDENTIFIED).then_some(by_hand.unwrap_or(Risk::Low)),
        why: if by_hand.is_some() { vec!["Set by hand".into()] } else { vec![] },
    };
    match key.split_once(':') {
        None if key == PRIMARY => Some(fixed(primary_name(s))),
        None if key == UNIDENTIFIED => Some(fixed("Unidentified devices".into())),
        Some(("replica", id)) => {
            let id = Uuid::parse_str(id).ok()?;
            crate::api::replication::topology(s).replicas.iter().find(|r| r.id == id).map(|r| fixed(r.name.clone()))
        }
        Some(("endpoint", id)) => {
            let e = s.db.get_endpoint(Uuid::parse_str(id).ok()?).ok()??;
            if e.unenrolled_at.is_some() {
                return None;
            }
            let (risk, why) = match by_hand {
                Some(r) => (r, vec!["Set by hand".into()]),
                None => {
                    let (x, c) = recent_findings(s, e.id);
                    assess(&e, x, c)
                }
            };
            Some(Machine { key: key.into(), name: e.hostname, risk: Some(risk), why })
        }
        _ => None,
    }
}

fn host_of(url: &str) -> Option<String> {
    reqwest::Url::parse(url).ok()?.host_str().map(|h| h.trim_matches(['[', ']']).to_lowercase())
}

fn primary_name(s: &AppState) -> String {
    let url = if s.replication.is_replica() {
        s.replication.get().primary.map(|p| p.url).unwrap_or_default()
    } else {
        s.info.endpoint_url.clone()
    };
    host_of(&url).unwrap_or_else(|| "Management Server".into())
}

/// Whether an endpoint is the computer that a Management Server runs on.
/// Whoever controls it controls the directory, whatever its own level is.
pub fn hosts_server(s: &AppState, e: &Endpoint) -> bool {
    let t = crate::api::replication::topology(s);
    let urls = [Some(s.info.endpoint_url.clone()), t.primary.map(|p| p.url)].into_iter().chain(t.replicas.into_iter().map(|r| r.url));
    let names = [e.hostname.to_lowercase(), e.inventory.hostname.to_lowercase()];
    urls.flatten().filter_map(|u| host_of(&u)).any(|h| {
        let short = if h.parse::<std::net::IpAddr>().is_ok() { h.as_str() } else { h.split('.').next().unwrap_or(&h) };
        names.iter().any(|n| !n.is_empty() && (*n == h || n.split('.').next() == Some(short)))
            || e.inventory.interfaces.iter().flat_map(|i| &i.ips).any(|ip| ip.split('/').next() == Some(h.as_str()))
    })
}

// ------------------------------------------------------------------ decisions

#[derive(Debug, Clone, Serialize)]
pub struct Part {
    pub label: String,
    pub level: Level,
}

/// The most an account can do in a session, and what that comes from.
#[derive(Debug, Clone, Serialize)]
pub struct Decision {
    pub level: Level,
    pub parts: Vec<Part>,
    pub machine: Machine,
}

pub fn caller_key(s: &AppState, caller: Caller) -> String {
    match caller {
        Caller::Console => server_key(s),
        Caller::Endpoint(id) => endpoint_key(id),
        Caller::Unidentified => UNIDENTIFIED.into(),
    }
}

/// What applies to `user` from one machine through one server.
pub fn decide(s: &AppState, cfg: &Config, user: Uuid, from: &str, through: &str) -> Decision {
    let unknown = || Machine { key: UNIDENTIFIED.into(), name: "Unidentified devices".into(), risk: None, why: vec![] };
    let mut parts = vec![];
    let mut add = |m: &Machine, prefix: &str| {
        let own = cfg.machines.get(&m.key).and_then(|r| r.accounts.get(&user)).copied();
        parts.push(match own {
            Some(level) => Part { label: format!("Limit for this account on {}", m.name), level },
            None => Part { label: format!("{prefix}{}", m.name), level: cfg.level(&m.key) },
        });
        if let Some(r) = m.risk {
            let level = cfg.risk_cap(r);
            if level < Level::Full {
                parts.push(Part { label: format!("{} risk on {}", r.label(), m.name), level });
            }
        }
    };
    let machine_from = machine(s, cfg, from).unwrap_or_else(unknown);
    add(&machine_from, "");
    if from != through {
        if let Some(m) = machine(s, cfg, through) {
            add(&m, "Through ");
        }
    }
    let level = parts.iter().map(|p| p.level).min().unwrap_or(Level::Blocked);
    Decision { level, parts, machine: machine_from }
}

pub fn decide_for(s: &AppState, cfg: &Config, user: Uuid, caller: Caller) -> Decision {
    decide(s, cfg, user, &caller_key(s, caller), &server_key(s))
}

/// The level that using a permission takes.
pub fn permission_level(p: Permission) -> Level {
    match p {
        Permission::ReadLaps => Level::Full,
        Permission::ViewEndpoints | Permission::ViewUsers => Level::View,
        Permission::RemoteDesktop | Permission::HelpDesk => Level::HelpDesk,
        _ => Level::EndpointAdmin,
    }
}

/// Every account that can use the Admin Center, with the level its own
/// access comes to.
pub fn console_accounts(s: &AppState) -> anyhow::Result<Vec<(User, Level)>> {
    let (groups, roles, policies, atts) =
        (s.db.list_groups()?, crate::iam::roles(s), crate::iam::all_policies(s), crate::iam::attachments(s));
    let mut out = vec![];
    for u in s.db.list_users()? {
        if !u.enabled {
            continue;
        }
        if u.role == od_core::Role::Admin {
            out.push((u, Level::Full));
            continue;
        }
        let eff = crate::iam::effective_for(&policies, &atts, &groups, &u, None);
        let allowed = |p: Permission| {
            eff.iter().any(|e| {
                e.statement.effect == crate::iam::Effect::Allow && crate::iam::action_matches(&e.statement, crate::iam::action_of(p))
            })
        };
        let own = Permission::ALL.into_iter().filter(|p| allowed(*p)).map(permission_level).max();
        let role = (!crate::iam::assumable(&roles, &groups, &u).is_empty()).then_some(Level::View);
        if let Some(l) = own.or(role) {
            out.push((u, l));
        }
    }
    Ok(out)
}

// ------------------------------------------------------------------ proving a machine

struct Proven {
    endpoint: Uuid,
    expires: Instant,
}

/// When an endpoint's vulnerabilities were counted: exploited, critical.
type Findings = (Instant, (usize, usize));

/// Machines that proved who they are to this server. Kept in memory: after a
/// restart, clients prove it again.
pub struct Runtime {
    secret: [u8; 32],
    proven: Mutex<HashMap<String, Proven>>,
    /// Refusals recorded lately, so a page that keeps asking isn't logged each time.
    noted: Mutex<HashMap<String, Instant>>,
    findings: Mutex<HashMap<Uuid, Findings>>,
}

impl Default for Runtime {
    fn default() -> Self {
        let mut secret = [0u8; 32];
        rand::RngCore::fill_bytes(&mut rand::thread_rng(), &mut secret);
        Runtime { secret, proven: Default::default(), noted: Default::default(), findings: Default::default() }
    }
}

impl Runtime {
    fn mac(&self, time: &str) -> String {
        let mut m = Hmac::<sha2::Sha256>::new_from_slice(&self.secret).expect("any key length");
        m.update(b"machine challenge ");
        m.update(time.as_bytes());
        hex::encode(m.finalize().into_bytes())
    }
    /// Nothing is stored for a challenge, so asking for many costs nothing.
    pub fn challenge(&self) -> String {
        let t = Utc::now().timestamp().to_string();
        format!("{t}.{}", self.mac(&t))
    }
    fn valid_challenge(&self, c: &str) -> bool {
        let Some((t, mac)) = c.split_once('.') else { return false };
        let age = Utc::now().timestamp() - t.parse::<i64>().unwrap_or(0);
        (0..=CHALLENGE_SECS).contains(&age) && crate::crypto::ct_eq(mac, &self.mac(t))
    }
}

/// Check an agent's proof and remember the client's key for a while.
pub fn accept_proof(s: &AppState, inp: &ProveInput) -> ApiResult<Uuid> {
    let bad = || ApiError::forbidden("This machine couldn't prove its identity");
    if inp.proof.cert_pem.len() > 16 * 1024 || !s.access.valid_challenge(&inp.challenge) {
        return Err(bad());
    }
    let key = hex::decode(&inp.key).ok().filter(|k| k.len() == 32).ok_or_else(bad)?;
    let text = proof_statement(&inp.challenge, &inp.key).ok_or_else(bad)?;
    use rustls::pki_types::{pem::PemObject, CertificateDer};
    let der = CertificateDer::from_pem_slice(inp.proof.cert_pem.as_bytes()).map_err(|_| bad())?;
    // Only certificates this server issued and hasn't replaced are listed, so
    // finding it there also shows it's genuine and not expired.
    let endpoint = s.db.device_cert_owner(&sha256_hex(der.as_ref()))?.ok_or_else(bad)?;
    let (_, cert) = x509_parser::parse_x509_certificate(der.as_ref()).map_err(|_| bad())?;
    let sig = hex::decode(&inp.proof.signature).map_err(|_| bad())?;
    ring::signature::UnparsedPublicKey::new(&ring::signature::ECDSA_P256_SHA256_ASN1, &cert.public_key().subject_public_key.data)
        .verify(text.as_bytes(), &sig)
        .map_err(|_| bad())?;
    if s.db.get_endpoint(endpoint)?.is_none_or(|e| e.unenrolled_at.is_some()) {
        return Err(bad());
    }
    let mut m = s.access.proven.lock().unwrap_or_else(|e| e.into_inner());
    m.retain(|_, p| p.expires > Instant::now());
    // One machine can't fill the memory with keys.
    if m.values().filter(|p| p.endpoint == endpoint).count() >= 256 {
        return Err(ApiError::new(axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many proofs from this machine"));
    }
    m.insert(hex::encode(key), Proven { endpoint, expires: Instant::now() + PROOF_VALID });
    Ok(endpoint)
}

pub fn proof_secs() -> u64 {
    PROOF_VALID.as_secs()
}

/// The machine behind a request, and whether its key is unknown here.
fn identify(s: &AppState, req: &Request) -> (Caller, bool) {
    if req.extensions().get::<LocalConsole>().is_some() {
        return (Caller::Console, false);
    }
    let Some(h) = req.headers().get(MACHINE_HEADER).and_then(|v| v.to_str().ok()) else { return (Caller::Unidentified, false) };
    let parts: Vec<&str> = h.split('.').collect();
    let [key, time, sig] = parts[..] else { return (Caller::Unidentified, false) };
    let owner = {
        let m = s.access.proven.lock().unwrap_or_else(|e| e.into_inner());
        m.get(key).filter(|p| p.expires > Instant::now()).map(|p| p.endpoint)
    };
    let Some(endpoint) = owner else { return (Caller::Unidentified, true) };
    let uri = req.extensions().get::<OriginalUri>().map(|u| u.0.clone()).unwrap_or_else(|| req.uri().clone());
    let path = uri.path_and_query().map(|p| p.as_str()).unwrap_or("/");
    let path = path.strip_prefix("/api/v1").unwrap_or(path);
    let auth = req.headers().get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).unwrap_or("");
    let ok = (|| {
        let t: i64 = time.parse().ok()?;
        if (Utc::now().timestamp() - t).abs() > REQUEST_SKEW_SECS {
            return None;
        }
        let text = request_statement(req.method().as_str(), path, t, auth);
        ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, hex::decode(key).ok()?)
            .verify(text.as_bytes(), &hex::decode(sig).ok()?)
            .ok()
    })();
    (if ok.is_some() { Caller::Endpoint(endpoint) } else { Caller::Unidentified }, false)
}

// ------------------------------------------------------------------ enforcement

/// What a route needs. `target` is the endpoint it acts on.
#[derive(Debug, PartialEq)]
pub struct Need {
    pub level: Level,
    pub what: &'static str,
    pub target: Option<Uuid>,
}

/// The one list of what each route takes. Anything that changes something
/// and isn't here needs full access.
pub fn needed(method: &Method, path: &str, caller: Caller) -> Need {
    let path = path.strip_prefix("/api/v1").unwrap_or(path);
    let seg: Vec<&str> = path.trim_start_matches('/').split('/').collect();
    let need = |level, what| Need { level, what, target: None };
    let on = |level, what, id: &str| Need { level, what, target: Uuid::parse_str(id).ok() };
    use Level::*;
    if matches!(*method, Method::GET | Method::HEAD | Method::OPTIONS) {
        return match seg[..] {
            ["endpoints", id, "laps"] => on(Full, "Read a LAPS password", id),
            ["enrollment-tokens", ..] => need(Full, "See enrollment tokens"),
            ["ca", "certificates", ..] => need(Full, "Download a certificate"),
            ["endpoints", id, "manage", "containers", _, "logs"] => on(EndpointAdmin, "Read container logs", id),
            ["security-alerts", _, "packets", ..] => need(EndpointAdmin, "See captured packets"),
            ["backups", "plans", _, "files"] | ["device-backups", "repos", ..] => need(Full, "Look inside a backup"),
            _ => need(View, "Sign in"),
        };
    }
    match seg[..] {
        // Your own sign-in, and questions that change nothing.
        ["auth", ..] | ["iam", "simulate"] | ["iam", "policies", "validate"] | ["baselines", "preview"] => need(View, "Sign in"),
        ["iam", "roles", "release"] | ["iam", "roles", _, "assume"] => need(View, "Switch role"),
        ["replication", "sync"] => need(View, "Sync a replica"),
        // With the primary gone, the replica's own console has to be enough.
        ["replication", "promote"] if caller == Caller::Console => need(View, "Promote a replica"),
        ["replication", ..] => need(Full, "Change replicas"),
        ["endpoints", id, "chat"] => on(HelpDesk, "Reply in Help Desk", id),
        ["helpdesk", "tickets", ..] => need(HelpDesk, "Reply in Help Desk"),
        // `remote_session` decides the rest.
        ["endpoints", id, "remote-desktop"] => on(HelpDesk, "Start remote help", id),
        ["endpoints", id, "shell"] => on(HelpDesk, "Open a remote session", id),
        ["endpoints", id, "jobs"] => on(EndpointAdmin, "Run a job on an endpoint", id),
        ["endpoints", id, "manage", ..] => on(EndpointAdmin, "Manage an endpoint", id),
        ["jobs", _, "cancel"] => need(EndpointAdmin, "Cancel a job"),
        ["users", _, "password"] => need(EndpointAdmin, "Reset a password"),
        // `targets` checks how many endpoints, and which.
        ["scripts", _, "run"] => need(EndpointAdmin, "Run a script"),
        ["vulnerabilities", "scan"] => need(EndpointAdmin, "Scan for vulnerabilities"),
        ["vulnerabilities", "fix"] => need(EndpointAdmin, "Fix vulnerabilities"),
        ["patches", "run"] => need(EndpointAdmin, "Install updates"),
        ["endpoints", id, "laps", ..] => on(Full, "Change a LAPS password", id),
        ["endpoints", id, ..] => on(Full, "Change an endpoint", id),
        ["users", ..] => need(Full, "Change a user"),
        ["groups", ..] => need(Full, "Change a security group"),
        ["ous", ..] => need(Full, "Change an OU"),
        ["policies", ..] => need(Full, "Edit a Group Policy Object"),
        ["scripts", ..] => need(Full, "Change a script"),
        ["iam", ..] | ["delegations", ..] => need(Full, "Change who has access"),
        ["mfa-policy"] | ["password-policy"] | ["password-policies", ..] => need(Full, "Change the sign-in rules"),
        // Whoever sits at the primary can always turn it off.
        ["conditional-access", "off"] if caller == Caller::Console => need(View, "Turn off Conditional Access"),
        ["conditional-access", ..] => need(Full, "Change Conditional Access"),
        ["enrollment-tokens", ..] => need(Full, "Change enrollment tokens"),
        ["backups", ..] | ["device-backups", ..] => need(Full, "Change or restore backups"),
        ["agent-updates", ..] => need(Full, "Change agent updates"),
        _ => need(Full, "Change server settings"),
    }
}

/// The limit on the current request, for checks inside a handler.
#[derive(Clone, Debug)]
pub struct Session {
    pub caller: Caller,
    pub level: Level,
    pub mode: Mode,
    username: String,
    token_hash: String,
    machine: String,
}

impl Session {
    /// Refuse when the session's level is too low; in report-only mode, only
    /// record it.
    pub fn need(&self, s: &AppState, level: Level, what: &str) -> ApiResult<()> {
        if self.level >= level {
            return Ok(());
        }
        if self.level == Level::Blocked {
            return self.refuse(s, what, format!("{} can't be used for the Admin Center.", self.machine));
        }
        self.refuse(
            s,
            what,
            format!("{what} needs a machine with {}. {} allows {} for you.", lower(level), self.machine, lower(self.level)),
        )
    }

    fn refuse(&self, s: &AppState, what: &str, message: String) -> ApiResult<()> {
        let on = self.mode == Mode::On;
        self.note(s, what, on);
        if on {
            Err(ApiError::forbidden(message).with_code("machine_limited"))
        } else {
            Ok(())
        }
    }

    fn note(&self, s: &AppState, what: &str, refused: bool) {
        let key = format!("{}|{what}|{refused}", self.token_hash);
        {
            let mut m = s.access.noted.lock().unwrap_or_else(|e| e.into_inner());
            m.retain(|_, t| t.elapsed() < Duration::from_secs(60));
            if m.insert(key, Instant::now()).is_some() {
                return;
            }
        }
        let _ = s.db.access_blocked(&self.token_hash, what);
        if refused {
            s.db.audit(
                &self.username,
                "access.limited",
                &self.machine,
                &format!("{what}: refused, the machine allows {}", lower(self.level)),
            );
        }
    }

    /// A machine can't act on one that allows more than it does itself:
    /// controlling that one would give its access.
    pub fn may_control(&self, s: &AppState, e: &Endpoint, what: &str) -> ApiResult<()> {
        if self.level == Level::Full {
            return Ok(());
        }
        let cfg = load(s);
        let theirs = if hosts_server(s, e) { Level::Full } else { cfg.highest(&endpoint_key(e.id)) };
        if theirs <= self.level {
            return Ok(());
        }
        let msg = format!(
            "{} allows more than {} does, so it can't be managed from here. Use a machine with {}.",
            e.hostname,
            self.machine,
            lower(theirs)
        );
        self.refuse(s, what, msg)
    }

    /// Below full access, one endpoint at a time.
    pub fn targets(&self, s: &AppState, eps: &[Endpoint], what: &str) -> ApiResult<()> {
        if self.level == Level::Full {
            return Ok(());
        }
        if eps.len() > 1 {
            self.need(s, Level::Full, &format!("{what} on several endpoints"))?;
        }
        eps.iter().try_for_each(|e| self.may_control(s, e, what))
    }

    /// Shells, tunnels and background sessions need Endpoint admin. Help desk
    /// is enough to see the user's screen when Group Policy makes the
    /// endpoint ask them first.
    pub fn remote_session(&self, s: &AppState, e: &Endpoint, desktop: bool) -> ApiResult<()> {
        if self.level >= Level::EndpointAdmin {
            return Ok(());
        }
        if !desktop {
            return self.need(s, Level::EndpointAdmin, "Open a remote session");
        }
        let asks = crate::api::policies::endpoint_settings(s, e)?.iter().any(|st| {
            // Without a signed-in user there's nobody to agree.
            matches!(st, od_core::policy::Setting::RemoteSessionConsent { mode, unattended_access: false }
                if od_core::policy::SessionConsent::parse(mode) == od_core::policy::SessionConsent::Ask)
        });
        if asks {
            return Ok(());
        }
        let msg = format!(
            "{} doesn't ask its user before a remote session, so {} can't start one. Set Remote session consent to ask, without unattended access, in a GPO, or use a machine with {}.",
            e.hostname,
            self.machine,
            lower(Level::EndpointAdmin)
        );
        self.refuse(s, "Start remote help", msg)
    }
}

/// The access an open remote session relies on.
#[derive(Clone, Copy, Debug)]
pub struct Hold {
    user: Uuid,
    caller: Caller,
    level: Level,
}

impl Hold {
    /// Check that a remote session may start. `screen`: it only shows the
    /// screen that the endpoint's user sees.
    pub fn open(s: &AppState, op: &crate::auth::Operator, e: &Endpoint, screen: bool) -> ApiResult<Hold> {
        let mut level = Level::EndpointAdmin;
        if let Some(l) = &op.limits {
            l.remote_session(s, e, screen)?;
            if screen && l.level < level {
                level = Level::HelpDesk;
            }
        }
        Ok(Hold { user: op.user.id, caller: op.caller, level })
    }
}

/// End remote sessions whose machine no longer allows them, for example
/// because its risk went up.
pub fn recheck(s: &AppState) {
    let holds = s.hub.holds();
    if holds.is_empty() {
        return;
    }
    let cfg = load(s);
    if cfg.mode != Mode::On {
        return;
    }
    for (id, h) in holds {
        let d = decide_for(s, &cfg, h.user, h.caller);
        if d.level < h.level {
            s.hub.end(id);
            let name = s.db.get_user(h.user).ok().flatten().map(|u| u.username).unwrap_or_default();
            s.db.audit(&name, "access.limited", &d.machine.name, "Remote session ended: the machine no longer allows it");
        }
    }
}

/// Turned on but not confirmed in time: say so in the settings and the
/// Audit Log. [`load`] already treats it as report only.
pub fn expire_unconfirmed(s: &AppState) {
    let stored = s.db.meta_get(META_KEY).ok().flatten().and_then(|j| serde_json::from_str::<Config>(&j).ok());
    if stored.is_some_and(|c| c.mode == Mode::On) && load(s).mode == Mode::Report && save(s, &load(s)).is_ok() {
        s.db.audit("OpenDirectory", "conditional_access.reverted", "", "Nobody confirmed the limits in time; back to report only");
    }
}

/// Turn it off in the database. False when it was off already.
pub fn turn_off_in(db: &crate::db::Db) -> anyhow::Result<bool> {
    let Some(mut c) = db.meta_get(META_KEY)?.and_then(|j| serde_json::from_str::<Config>(&j).ok()) else { return Ok(false) };
    if c.mode == Mode::Off {
        return Ok(false);
    }
    c.mode = Mode::Off;
    c.confirm_by = None;
    db.meta_set(META_KEY, &serde_json::to_string(&c)?)?;
    Ok(true)
}

/// The limit on a session, for the Admin Center to explain. `None`: nothing
/// is limited.
pub fn shown_limit(s: &AppState, op: &crate::auth::Operator) -> Option<Decision> {
    let l = op.limits.as_ref().filter(|l| l.mode == Mode::On && l.level < Level::Full)?;
    Some(decide_for(s, &load(s), op.user.id, l.caller))
}

/// Whether an account can sign in to the Admin Center at all.
pub fn has_console_access(s: &AppState, u: &User) -> bool {
    u.role == od_core::Role::Admin || crate::rbac::Access::resolve(s, u).map(|a| !a.is_empty()).unwrap_or(true)
}

fn lower(l: Level) -> String {
    l.label().to_lowercase()
}

fn bearer(h: &HeaderMap) -> Option<String> {
    let t = h.get(header::AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")?.trim();
    Some(sha256_hex(t.as_bytes()))
}

/// Runs before every API handler.
pub async fn enforce(State(s): State<AppState>, mut req: Request, next: Next) -> Response {
    let (caller, unknown) = identify(&s, &req);
    req.extensions_mut().insert(caller);
    let mut resp = match session(&s, &req, caller) {
        Ok(sess) => {
            if let Some(sess) = sess {
                req.extensions_mut().insert(sess);
            }
            next.run(req).await
        }
        Err(e) => e.into_response(),
    };
    if unknown {
        resp.headers_mut().insert(MACHINE_UNKNOWN_HEADER, HeaderValue::from_static("1"));
    }
    resp
}

fn session(s: &AppState, req: &Request, caller: Caller) -> ApiResult<Option<Session>> {
    let Some(token_hash) = bearer(req.headers()) else { return Ok(None) };
    let cfg = load(s);
    if cfg.mode == Mode::Off {
        return Ok(None);
    }
    // Without a valid session, the handler says so itself.
    let Some(user) = s.db.session_user(&token_hash)?.map(|id| s.db.get_user(id)).transpose()?.flatten() else { return Ok(None) };
    let d = decide_for(s, &cfg, user.id, caller);
    let sess = Session { caller, level: d.level, mode: cfg.mode, username: user.username, token_hash, machine: d.machine.name };
    let path = req.uri().path();
    // Signing out always works, and `me` explains what's going on.
    // So does what anyone may see without a session, such as the sign-in page.
    let public = ["/auth/logout", "/auth/me", "/auth/login", "/auth/oidc", "/setup", "/health", "/branding"];
    let api = path.strip_prefix("/api/v1").unwrap_or(path);
    let read = req.method() == Method::GET || api.starts_with("/auth/");
    if read && public.contains(&api) || api.starts_with("/auth/oidc/") || api.starts_with("/auth/machine/") {
        return Ok(Some(sess));
    }
    let n = needed(req.method(), path, caller);
    sess.need(s, n.level, n.what)?;
    if n.level > Level::View {
        if let Some(e) = n.target.map(|id| s.db.get_endpoint(id)).transpose()?.flatten() {
            sess.may_control(s, &e, n.what)?;
        }
    }
    Ok(Some(sess))
}

/// At sign-in, after the password was right: refuse a blocked machine and
/// remember the sign-in for the report.
pub fn signed_in(s: &AppState, user: &User, caller: Caller, token_hash: &str) -> ApiResult<()> {
    let cfg = load(s);
    let d = decide_for(s, &cfg, user.id, caller);
    if cfg.mode == Mode::On && d.level == Level::Blocked {
        s.db.audit(&user.username, "access.limited", &d.machine.name, "Sign-in refused: the machine is blocked");
        return Err(ApiError::forbidden(
            "Your password was right, but this machine can't be used for the Admin Center. Use another one, or ask a Domain Admin to change its access level.",
        )
        .with_code("machine_blocked"));
    }
    let through = machine(s, &cfg, &server_key(s)).map(|m| m.name).unwrap_or_default();
    s.db.access_signin(token_hash, user, &d.machine, &through, d.level)?;
    Ok(())
}

// ------------------------------------------------------------------ sign-in report

#[derive(Debug, Serialize)]
pub struct Signin {
    pub at: DateTime<Utc>,
    pub user_id: Uuid,
    pub username: String,
    pub machine: String,
    pub machine_name: String,
    pub through: String,
    pub level: Level,
    /// What was refused, or would have been. Empty: nothing.
    pub blocked: String,
}

/// How long sign-ins are kept.
const KEEP_DAYS: i64 = 30;

impl crate::db::Db {
    fn access_signin(&self, token_hash: &str, u: &User, m: &Machine, through: &str, level: Level) -> anyhow::Result<()> {
        let c = self.lock();
        let now = Utc::now();
        c.execute("DELETE FROM access_signins WHERE at < ?", [(now - chrono::Duration::days(KEEP_DAYS)).timestamp()])?;
        c.execute(
            "INSERT OR REPLACE INTO access_signins(token_hash, at, user_id, username, machine, machine_name, through, level, blocked)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, '')",
            rusqlite::params![
                token_hash,
                now.timestamp(),
                u.id.to_string(),
                u.username,
                m.key,
                m.name,
                through,
                serde_json::to_string(&level)?
            ],
        )?;
        Ok(())
    }

    /// Remember the first few things a session was refused.
    fn access_blocked(&self, token_hash: &str, what: &str) -> anyhow::Result<()> {
        self.lock().execute(
            "UPDATE access_signins SET blocked = CASE WHEN blocked = '' THEN ?2 ELSE blocked || ', ' || ?2 END
             WHERE token_hash = ?1 AND instr(blocked, ?2) = 0 AND length(blocked) < 200",
            [token_hash, what],
        )?;
        Ok(())
    }

    pub fn access_signins(&self, days: i64) -> anyhow::Result<Vec<Signin>> {
        let c = self.lock();
        let mut st = c.prepare(
            "SELECT at, user_id, username, machine, machine_name, through, level, blocked FROM access_signins WHERE at > ? ORDER BY at DESC, rowid DESC LIMIT 2000",
        )?;
        let rows = st.query_map([(Utc::now() - chrono::Duration::days(days)).timestamp()], |r| {
            Ok(Signin {
                at: DateTime::from_timestamp(r.get(0)?, 0).unwrap_or_default(),
                user_id: Uuid::parse_str(&r.get::<_, String>(1)?).unwrap_or_default(),
                username: r.get(2)?,
                machine: r.get(3)?,
                machine_name: r.get(4)?,
                through: r.get(5)?,
                level: serde_json::from_str(&r.get::<_, String>(6)?).unwrap_or(Level::View),
                blocked: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
