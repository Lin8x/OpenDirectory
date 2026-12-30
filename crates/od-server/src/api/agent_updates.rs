//! Endpoint Agent updates. The Management Server offers agents older than
//! itself the matching agent build, following a rollout ring (off, pilot
//! OUs only, in stages, or every endpoint). In stages means pilot OUs, then a
//! quarter of the endpoints, then everyone, stopping when updates fail. Builds come from this version's GitHub
//! release (or a mirror set with OD_AGENT_UPDATE_URL) and are only accepted
//! when they match its signed SHA256SUMS, so a mirror needs `SHA256SUMS` and
//! `SHA256SUMS.sig` next to the builds. On networks without internet access a
//! Domain Admin uploads them instead; an upload isn't signature-checked. Agents download from the
//! Management Server over their pinned connection and check the SHA-256.
//!
//! The same cached builds are what new computers install: the enrollment
//! command on the Enrollment page downloads the agent from this Management
//! Server (`/agent/downloads/{platform}`, gated by the enrollment token) and checks
//! its SHA-256 before running it.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::{Admin, EndpointCaller};
use crate::crypto::sha256_hex;
use crate::error::{ApiError, ApiResult};
use crate::AppState;

pub const PLATFORMS: &[&str] = &["windows-x64", "macos-arm64", "macos-x64", "linux-x64"];
const DEFAULT_SOURCE: &str = "https://github.com/Lin8x/OpenDirectory/releases/download";

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UpdatePolicy {
    /// "off", "pilot" (only endpoints in pilot OUs), "staged" or "all".
    pub mode: String,
    #[serde(default)]
    pub pilot_ou_ids: Vec<Uuid>,
    /// In stages: how long to wait before the next one.
    #[serde(default = "a_day")]
    pub wait_hours: u32,
    /// In stages: pause when more than [`FAIL_PERCENT`] of a stage fails.
    #[serde(default = "yes")]
    pub stop_on_failure: bool,
}
fn a_day() -> u32 {
    24
}
fn yes() -> bool {
    true
}
impl Default for UpdatePolicy {
    fn default() -> Self {
        UpdatePolicy { mode: "all".into(), pilot_ou_ids: vec![], wait_hours: a_day(), stop_on_failure: true }
    }
}

pub fn policy(s: &AppState) -> UpdatePolicy {
    s.db.meta_get("agent_updates").ok().flatten().and_then(|j| serde_json::from_str(&j).ok()).unwrap_or_default()
}

fn asset(platform: &str) -> String {
    format!("opendirectory-agent-{platform}{}", if platform.starts_with("windows") { ".exe" } else { "" })
}
fn cache_dir(s: &AppState) -> PathBuf {
    PathBuf::from(&s.info.data_dir).join("agent-updates").join(crate::VERSION)
}

/// The cached build for a platform: (path, sha256, size).
pub(crate) fn cached(s: &AppState, platform: &str) -> Option<(PathBuf, String, u64)> {
    let p = cache_dir(s).join(asset(platform));
    let sha = std::fs::read_to_string(p.with_extension("sha256")).ok()?;
    let size = std::fs::metadata(&p).ok()?.len();
    Some((p, sha.trim().to_string(), size))
}

fn store(s: &AppState, platform: &str, bytes: &[u8]) -> anyhow::Result<String> {
    anyhow::ensure!(bytes.len() > 100 * 1024, "That file is too small to be an Endpoint Agent build");
    let dir = cache_dir(s);
    std::fs::create_dir_all(&dir)?;
    let p = dir.join(asset(platform));
    let tmp = p.with_extension("part");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, &p)?;
    let sha = sha256_hex(bytes);
    std::fs::write(p.with_extension("sha256"), &sha)?;
    Ok(sha)
}

fn in_flight() -> &'static Mutex<HashSet<String>> {
    static S: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Download this version's agent build for a platform.
pub async fn fetch(s: &AppState, platform: &str) -> anyhow::Result<String> {
    let base = std::env::var("OD_AGENT_UPDATE_URL").unwrap_or_else(|_| DEFAULT_SOURCE.into());
    let http = reqwest::Client::builder().timeout(std::time::Duration::from_secs(600)).build()?;
    let get = |file: String| {
        let url = format!("{}/v{}/{file}", base.trim_end_matches('/'), crate::VERSION);
        let req = http.get(&url);
        async move {
            let resp = req.send().await?;
            anyhow::ensure!(resp.status().is_success(), "{url} returned {}", resp.status());
            Ok(resp.bytes().await?)
        }
    };
    let sums = get("SHA256SUMS".into()).await?;
    let sig = get("SHA256SUMS.sig".into()).await?;
    let bytes = get(asset(platform)).await?;
    od_core::release::verify_asset(&sums, &String::from_utf8_lossy(&sig), &asset(platform), &bytes).map_err(anyhow::Error::msg)?;
    let sha = store(s, platform, &bytes)?;
    tracing::info!("cached Endpoint Agent {} for {platform} ({} bytes)", crate::VERSION, bytes.len());
    Ok(sha)
}

fn fetch_in_background(s: &AppState, platform: &str) {
    if !in_flight().lock().unwrap_or_else(|e| e.into_inner()).insert(platform.to_string()) {
        return;
    }
    let (s, platform) = (s.clone(), platform.to_string());
    tokio::spawn(async move {
        if let Err(e) = fetch(&s, &platform).await {
            tracing::warn!("couldn't download the Endpoint Agent build for {platform}: {e:#}");
            // Try again later rather than on every check-in.
            tokio::time::sleep(std::time::Duration::from_secs(1800)).await;
        }
        in_flight().lock().unwrap_or_else(|e| e.into_inner()).remove(&platform);
    });
}

fn in_ou_tree(ou: Option<Uuid>, targets: &[Uuid], ou_parent: &HashMap<Uuid, Option<Uuid>>) -> bool {
    let mut cur = ou;
    let mut guard = 0;
    while let Some(o) = cur {
        if targets.contains(&o) || guard > 64 {
            return targets.contains(&o);
        }
        cur = ou_parent.get(&o).copied().flatten();
        guard += 1;
    }
    false
}

// ------------------------------------------------------------------ stages

/// Pilot OUs, then a quarter of the endpoints, then everyone.
const LAST_STAGE: u8 = 2;
const SECOND_STAGE_PERCENT: u64 = 25;
const FAIL_PERCENT: usize = 5;
/// An agent restarts and checks in within a minute or two of updating, and
/// rolls back after a few failed starts.
const FAILED_AFTER_MINUTES: i64 = 30;
const ROLLOUT_KEY: &str = "agent_rollout";

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Paused {
    pub at: DateTime<Utc>,
    pub reason: String,
}

/// How far this version's rollout is.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Rollout {
    pub version: String,
    /// 0: pilot OUs, 1: a quarter of the endpoints too, 2: everyone.
    pub stage: u8,
    pub since: DateTime<Utc>,
    #[serde(default)]
    pub paused: Option<Paused>,
}

/// The stored rollout, or a new one when the server has a new version.
fn rollout(s: &AppState) -> Rollout {
    s.db.meta_get(ROLLOUT_KEY)
        .ok()
        .flatten()
        .and_then(|j| serde_json::from_str::<Rollout>(&j).ok())
        .filter(|r| r.version == crate::VERSION)
        .unwrap_or_else(|| Rollout { version: crate::VERSION.into(), stage: 0, since: Utc::now(), paused: None })
}

fn save_rollout(s: &AppState, r: &Rollout) -> anyhow::Result<()> {
    s.db.meta_set(ROLLOUT_KEY, &serde_json::to_string(r)?)
}

/// The stage an endpoint is in. Which ones are in the second changes with
/// every version, so the same endpoints aren't always first.
fn stage_of(id: Uuid, ou: Option<Uuid>, p: &UpdatePolicy, ou_parent: &HashMap<Uuid, Option<Uuid>>) -> u8 {
    if in_ou_tree(ou, &p.pilot_ou_ids, ou_parent) {
        return 0;
    }
    let h = sha256_hex(format!("{}:{id}", crate::VERSION).as_bytes());
    let n = u64::from_str_radix(&h[..8], 16).unwrap_or(0) % 100;
    if n < SECOND_STAGE_PERCENT {
        1
    } else {
        LAST_STAGE
    }
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Stage {
    pub total: usize,
    pub updated: usize,
    pub failed: usize,
}

#[derive(Serialize)]
pub struct RolloutView {
    #[serde(flatten)]
    rollout: Rollout,
    /// When the next stage starts, if nothing goes wrong.
    next_at: Option<DateTime<Utc>>,
    stages: Vec<Stage>,
    /// Endpoints whose update failed, and how.
    failures: Vec<serde_json::Value>,
}

fn progress(s: &AppState, p: &UpdatePolicy) -> anyhow::Result<(Vec<Stage>, Vec<serde_json::Value>)> {
    let ou_parent: HashMap<Uuid, Option<Uuid>> = s.db.list_ous()?.into_iter().map(|o| (o.id, o.parent_id)).collect();
    let tried = s.db.agent_update_attempts(crate::VERSION)?;
    let mut stages = vec![Stage::default(); LAST_STAGE as usize + 1];
    let mut failures = vec![];
    for e in s.db.list_endpoints()? {
        // Phones mostly need a tap to update, and the oldest agents can't do
        // it themselves. Neither says anything about this version.
        if e.unenrolled_at.is_some() || e.os == od_core::OsFamily::Android || !od_core::policy::version_at_least(&e.agent_version, "0.12.0")
        {
            continue;
        }
        let st = &mut stages[stage_of(e.id, e.ou_id, p, &ou_parent) as usize];
        st.total += 1;
        if od_core::policy::version_at_least(&e.agent_version, crate::VERSION) {
            st.updated += 1;
        } else if let Some(at) = tried.get(&e.id).filter(|t| Utc::now() - **t > chrono::Duration::minutes(FAILED_AFTER_MINUTES)) {
            st.failed += 1;
            let back = e.last_seen_at.is_some_and(|t| t > *at + chrono::Duration::minutes(1));
            let what = if back { "Still on the old version" } else { "Hasn't checked in since" };
            failures.push(serde_json::json!({ "id": e.id, "hostname": e.hostname, "reason": what }));
        }
    }
    Ok((stages, failures))
}

/// Move the rollout on, or pause it. Runs every minute on the primary.
pub fn tick(s: &AppState) {
    if let Err(e) = advance(s, Utc::now()) {
        tracing::warn!("agent update rollout: {e:#}");
    }
}

pub(crate) fn advance(s: &AppState, now: DateTime<Utc>) -> anyhow::Result<()> {
    let p = policy(s);
    if p.mode != "staged" {
        return Ok(());
    }
    let mut r = rollout(s);
    if r.paused.is_some() {
        return Ok(());
    }
    let (stages, _) = progress(s, &p)?;
    let so_far = &stages[..=r.stage as usize];
    let (total, updated, failed) = so_far.iter().fold((0, 0, 0), |(t, u, f), x| (t + x.total, u + x.updated, f + x.failed));
    if p.stop_on_failure && failed * 100 > FAIL_PERCENT * total {
        let reason = format!("{failed} of {total} endpoints failed to update");
        s.db.audit("OpenDirectory", "agent_updates.paused", crate::VERSION, &reason);
        r.paused = Some(Paused { at: now, reason });
        return save_rollout(s, &r);
    }
    let waited = now - r.since >= chrono::Duration::hours(p.wait_hours.into());
    // Go on only when at least one endpoint shows that this version works.
    if r.stage < LAST_STAGE && (total == 0 || (waited && updated > 0)) {
        r.stage += 1;
        r.since = now;
        let what = if r.stage == LAST_STAGE { "every endpoint" } else { "25% of endpoints" };
        s.db.audit("OpenDirectory", "agent_updates.stage", crate::VERSION, &format!("Now updating {what}"));
    }
    save_rollout(s, &r)
}

fn rollout_view(s: &AppState) -> anyhow::Result<Option<RolloutView>> {
    let p = policy(s);
    if p.mode != "staged" {
        return Ok(None);
    }
    let r = rollout(s);
    let (stages, failures) = progress(s, &p)?;
    let next_at = (r.stage < LAST_STAGE && r.paused.is_none()).then(|| r.since + chrono::Duration::hours(p.wait_hours.into()));
    Ok(Some(RolloutView { rollout: r, next_at, stages, failures }))
}

#[derive(Deserialize)]
pub struct ActionInput {
    /// "pause", "resume" or "everyone".
    action: String,
}

pub async fn rollout_action(State(s): State<AppState>, admin: Admin, Json(inp): Json<ActionInput>) -> ApiResult<Json<Option<RolloutView>>> {
    if policy(&s).mode != "staged" {
        return Err(ApiError::conflict("Agent updates don't roll out in stages right now"));
    }
    let mut r = rollout(&s);
    let what = match inp.action.as_str() {
        "pause" => {
            r.paused = Some(Paused { at: Utc::now(), reason: format!("Paused by {}", admin.name()) });
            "Paused"
        }
        "resume" => {
            r.paused = None;
            // Failures so far were looked at; only new ones pause it again.
            s.db.clear_agent_update_attempts()?;
            "Resumed"
        }
        "everyone" => {
            r.paused = None;
            r.stage = LAST_STAGE;
            r.since = Utc::now();
            s.db.clear_agent_update_attempts()?;
            "Updating every endpoint now"
        }
        _ => return Err(ApiError::bad_request("The action must be pause, resume or everyone")),
    };
    save_rollout(&s, &r)?;
    s.db.audit(admin.name(), "agent_updates.rollout", crate::VERSION, what);
    Ok(Json(rollout_view(&s)?))
}

impl crate::db::Db {
    /// An agent started downloading this version.
    fn agent_update_started(&self, endpoint: Uuid) -> anyhow::Result<()> {
        // Trying the same version again doesn't restart the clock.
        self.lock().execute(
            "INSERT INTO agent_update_attempts(endpoint_id, version, at) VALUES (?1, ?2, ?3)
             ON CONFLICT(endpoint_id) DO UPDATE SET version = ?2, at = ?3 WHERE version <> ?2",
            rusqlite::params![endpoint.to_string(), crate::VERSION, Utc::now().timestamp()],
        )?;
        Ok(())
    }
    fn agent_update_attempts(&self, version: &str) -> anyhow::Result<HashMap<Uuid, DateTime<Utc>>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT endpoint_id, at FROM agent_update_attempts WHERE version = ?")?;
        let rows = st.query_map([version], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
        let rows = rows.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows.into_iter().filter_map(|(id, at)| Some((Uuid::parse_str(&id).ok()?, DateTime::from_timestamp(at, 0)?))).collect())
    }
    fn clear_agent_update_attempts(&self) -> anyhow::Result<()> {
        self.lock().execute("DELETE FROM agent_update_attempts", [])?;
        Ok(())
    }
}

/// Decide whether to offer this agent an update.
pub fn offer(
    s: &AppState,
    id: Uuid,
    agent_version: &str,
    platform: &str,
    ou: Option<Uuid>,
    ou_parent: &HashMap<Uuid, Option<Uuid>>,
) -> Option<od_core::protocol::AgentUpdate> {
    if !(platform == "android" || PLATFORMS.contains(&platform)) || od_core::policy::version_at_least(agent_version, crate::VERSION) {
        return None;
    }
    let p = policy(s);
    let eligible = match p.mode.as_str() {
        "all" => true,
        "pilot" => in_ou_tree(ou, &p.pilot_ou_ids, ou_parent),
        "staged" => {
            let r = rollout(s);
            r.paused.is_none() && stage_of(id, ou, &p, ou_parent) <= r.stage
        }
        _ => false,
    };
    if !eligible {
        return None;
    }
    // The Android agent is part of this server, so it's always this version.
    // Only fully managed phones install it; the others can't without a tap.
    if platform == "android" {
        let (apk, sha256) = super::downloads::android_build();
        return Some(od_core::protocol::AgentUpdate { version: crate::VERSION.into(), sha256: sha256.into(), size: apk.len() as u64 });
    }
    match cached(s, platform) {
        Some((_, sha256, size)) => Some(od_core::protocol::AgentUpdate { version: crate::VERSION.into(), sha256, size }),
        None => {
            fetch_in_background(s, platform);
            None
        }
    }
}

/// Agents download the build here.
pub async fn download(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Path(platform): Path<String>,
) -> ApiResult<impl IntoResponse> {
    s.db.agent_update_started(auth.id)?;
    let (bytes, sha) = if platform == "android" {
        let (apk, sha) = super::downloads::android_build();
        (Bytes::from_static(apk), sha.to_string())
    } else {
        let (path, sha, _) = cached(&s, &platform).ok_or_else(|| ApiError::not_found("Agent build"))?;
        (tokio::fs::read(path).await.map_err(anyhow::Error::from)?.into(), sha)
    };
    Ok(([(header::CONTENT_TYPE, "application/octet-stream".to_string()), (header::ETAG, format!("\"{sha}\""))], bytes))
}

#[derive(Deserialize)]
pub struct EnrollDownload {
    token: String,
}

/// Lets a computer download the agent without showing the enrollment token
/// to a tunnel or proxy that can read the request. It can't be used to enroll.
pub fn download_ticket(token: &str) -> String {
    format!("dl-{}", crate::crypto::sha256_hex(format!("opendirectory agent download:{token}").as_bytes()))
}

fn valid_ticket(s: &AppState, ticket: &str) -> anyhow::Result<bool> {
    if !ticket.starts_with("dl-") {
        return Ok(false);
    }
    for t in s.db.list_tokens()? {
        if crate::crypto::ct_eq(&download_ticket(&t.token), ticket) {
            return Ok(s.db.valid_token(&t.token)?.is_some());
        }
    }
    Ok(false)
}

/// New computers download the agent here during enrollment. Needs a valid
/// enrollment token (it isn't used up; enrolling does that). When this
/// version's build isn't cached yet, the server fetches it once.
pub async fn enroll_download(
    State(s): State<AppState>,
    Path(platform): Path<String>,
    Query(q): Query<EnrollDownload>,
) -> ApiResult<impl IntoResponse> {
    if s.db.valid_token(q.token.trim())?.is_none() && !valid_ticket(&s, q.token.trim())? {
        return Err(ApiError::forbidden("That enrollment token is invalid, expired or used up"));
    }
    if !PLATFORMS.contains(&platform.as_str()) {
        return Err(ApiError::not_found("Agent platform"));
    }
    if cached(&s, &platform).is_none() {
        fetch(&s, &platform).await.map_err(|e| {
            tracing::warn!("couldn't fetch the Endpoint Agent build for {platform}: {e:#}");
            ApiError::new(
                StatusCode::NOT_FOUND,
                "This Management Server doesn't have the Endpoint Agent build for that platform yet. Get it in Settings > Endpoint Agent updates",
            )
        })?;
    }
    let (path, sha, _) = cached(&s, &platform).ok_or_else(|| ApiError::not_found("Agent build"))?;
    let bytes = tokio::fs::read(path).await.map_err(anyhow::Error::from)?;
    Ok((
        [
            (header::CONTENT_TYPE, "application/octet-stream".to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{}\"", asset(&platform))),
            (header::ETAG, format!("\"{sha}\"")),
        ],
        bytes,
    ))
}

#[derive(Serialize)]
pub struct StatusView {
    policy: UpdatePolicy,
    version: &'static str,
    builds: Vec<serde_json::Value>,
    /// Endpoints per agent version.
    versions: Vec<(String, usize)>,
    outdated: usize,
    /// Agents too old to update themselves (before 0.12); update them once by hand.
    manual: usize,
    /// Progress, while updates roll out in stages.
    rollout: Option<RolloutView>,
}

pub async fn status(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<StatusView>> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    let eps = s.db.list_endpoints()?;
    for e in &eps {
        *counts.entry(if e.agent_version.is_empty() { "unknown".into() } else { e.agent_version.clone() }).or_default() += 1;
    }
    let mut versions: Vec<(String, usize)> = counts.into_iter().collect();
    versions.sort_by_key(|v| std::cmp::Reverse(od_core::policy::parse_version(&v.0)));
    let outdated = eps.iter().filter(|e| !od_core::policy::version_at_least(&e.agent_version, crate::VERSION)).count();
    let manual = eps.iter().filter(|e| !od_core::policy::version_at_least(&e.agent_version, "0.12.0")).count();
    let builds = PLATFORMS
        .iter()
        .map(|p| match cached(&s, p) {
            Some((_, sha, size)) => serde_json::json!({ "platform": p, "cached": true, "sha256": sha, "size": size }),
            None => serde_json::json!({ "platform": p, "cached": false }),
        })
        .collect();
    Ok(Json(StatusView { policy: policy(&s), version: crate::VERSION, builds, versions, outdated, manual, rollout: rollout_view(&s)? }))
}

pub async fn set_policy(State(s): State<AppState>, admin: Admin, Json(p): Json<UpdatePolicy>) -> ApiResult<Json<UpdatePolicy>> {
    if !["off", "pilot", "staged", "all"].contains(&p.mode.as_str()) {
        return Err(ApiError::bad_request("Mode must be off, pilot, staged or all"));
    }
    if !(1..=24 * 30).contains(&p.wait_hours) {
        return Err(ApiError::bad_request("Wait between 1 hour and 30 days between stages"));
    }
    if p.mode == "pilot" && p.pilot_ou_ids.is_empty() {
        return Err(ApiError::bad_request("Choose at least one pilot OU"));
    }
    if p.mode == "staged" && policy(&s).mode != "staged" {
        save_rollout(&s, &Rollout { version: crate::VERSION.into(), stage: 0, since: Utc::now(), paused: None })?;
        s.db.clear_agent_update_attempts()?;
    }
    s.db.meta_set("agent_updates", &serde_json::to_string(&p).map_err(anyhow::Error::from)?)?;
    s.db.audit(admin.name(), "agent_updates.policy", &p.mode, &format!("{} pilot OU(s)", p.pilot_ou_ids.len()));
    Ok(Json(p))
}

/// Download every platform's build now.
pub async fn fetch_all(State(s): State<AppState>, _a: Admin) -> Json<Vec<serde_json::Value>> {
    let mut out = vec![];
    for p in PLATFORMS {
        out.push(match fetch(&s, p).await {
            Ok(sha) => serde_json::json!({ "platform": p, "ok": true, "sha256": sha }),
            Err(e) => serde_json::json!({ "platform": p, "ok": false, "error": format!("{e:#}") }),
        });
    }
    Json(out)
}

/// Upload a build by hand (networks without internet access).
pub async fn upload(
    State(s): State<AppState>,
    admin: Admin,
    Path(platform): Path<String>,
    body: Bytes,
) -> ApiResult<(StatusCode, Json<serde_json::Value>)> {
    if !PLATFORMS.contains(&platform.as_str()) {
        return Err(ApiError::bad_request("Unknown platform"));
    }
    let sha = store(&s, &platform, &body).map_err(|e| ApiError::bad_request(format!("{e:#}")))?;
    s.db.audit(admin.name(), "agent_updates.upload", &platform, &format!("sha256 {sha}"));
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "platform": platform, "sha256": sha }))))
}
