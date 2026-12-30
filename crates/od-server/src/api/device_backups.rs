//! Device backups: jobs, destinations and stored backups for the Admin
//! Center, and the repository relay for Endpoint Agents.

use std::collections::HashMap;

use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, NaiveTime, Utc};
use od_backup::Kind;
use od_core::backup::*;
use od_core::schedule::{Frequency, Schedule};
use od_core::{cron, Endpoint, JobKind};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::required;
use crate::auth::{Admin, EndpointCaller};
use crate::destinations::Destination;
use crate::device_backups::{self as core, OuParents, RepoRow, RunRow, Status, StoredDestination};
use crate::error::{ApiError, ApiResult};
use crate::AppState;

fn bad(e: anyhow::Error) -> ApiError {
    ApiError::bad_request(format!("{e:#}"))
}

fn parents(s: &AppState) -> ApiResult<OuParents> {
    Ok(s.db.list_ous()?.into_iter().map(|o| (o.id, o.parent_id)).collect())
}

fn repo(s: &AppState, id: Uuid) -> ApiResult<RepoRow> {
    s.db.backup_repo(id)?.ok_or_else(|| ApiError::not_found("Backup repository"))
}

fn run(s: &AppState, repo: Uuid, id: Uuid) -> ApiResult<RunRow> {
    s.db.backup_run(repo, id)?.ok_or_else(|| ApiError::not_found("Backup"))
}

// ------------------------------------------------------------------ destinations

#[derive(Serialize)]
pub struct DestinationView {
    id: Uuid,
    name: String,
    kind: &'static str,
    destination: Destination,
    warnings: Vec<String>,
    devices: usize,
    stored_bytes: u64,
}

fn destination_view(s: &AppState, d: &StoredDestination, repos: &[RepoRow]) -> ApiResult<DestinationView> {
    let mine: Vec<&RepoRow> = repos.iter().filter(|r| r.destination_id == d.id).collect();
    let mut stored_bytes = 0;
    for r in &mine {
        stored_bytes += s.db.backup_stored_bytes(r.id)?;
    }
    Ok(DestinationView {
        id: d.id,
        name: d.name.clone(),
        kind: d.destination.kind(),
        destination: d.destination.redacted(),
        warnings: d.destination.warnings(),
        devices: mine.len(),
        stored_bytes,
    })
}

pub async fn destinations(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<Vec<DestinationView>>> {
    let repos = s.db.backup_repos()?;
    Ok(Json(core::destinations(&s)?.iter().map(|d| destination_view(&s, d, &repos)).collect::<ApiResult<_>>()?))
}

/// The drives of this server that a repository can be on.
pub async fn drives(_a: Admin) -> ApiResult<Json<Vec<od_core::Disk>>> {
    let list = tokio::task::spawn_blocking(crate::drives::list);
    Ok(Json(tokio::time::timeout(std::time::Duration::from_secs(10), list).await.ok().and_then(Result::ok).unwrap_or_default()))
}

#[derive(Deserialize)]
pub struct DestinationInput {
    name: String,
    destination: Destination,
}

/// Saving proves the destination works, so a typo shows up now and not at
/// 2 AM.
async fn checked(mut d: Destination) -> ApiResult<Destination> {
    d.validate().map_err(bad)?;
    if let Destination::Local { path } = &d {
        if !std::path::Path::new(path).is_absolute() {
            return Err(ApiError::bad_request("Enter the folder's full path"));
        }
        std::fs::create_dir_all(path).map_err(|e| ApiError::bad_request(format!("Can't use {path}: {e}")))?;
    }
    d.test_objects().await.map_err(bad)?;
    Ok(d)
}

pub async fn create_destination(
    State(s): State<AppState>,
    admin: Admin,
    Json(inp): Json<DestinationInput>,
) -> ApiResult<(StatusCode, Json<DestinationView>)> {
    let d = StoredDestination { id: Uuid::new_v4(), name: required("Name", &inp.name)?, destination: checked(inp.destination).await? };
    core::save_destination(&s, &d)?;
    s.db.audit(admin.name(), "endpoint_backup.destination_create", &d.name, d.destination.kind());
    Ok((StatusCode::CREATED, Json(destination_view(&s, &d, &[])?)))
}

fn stored(s: &AppState, id: Uuid) -> ApiResult<StoredDestination> {
    core::destination(s, id)?.ok_or_else(|| ApiError::not_found("Backup repository"))
}

pub async fn update_destination(
    State(s): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
    Json(inp): Json<DestinationInput>,
) -> ApiResult<Json<DestinationView>> {
    let old = stored(&s, id)?;
    let mut d = inp.destination;
    d.merge_secrets(&old.destination);
    let d = StoredDestination { id, name: required("Name", &inp.name)?, destination: checked(d).await? };
    core::save_destination(&s, &d)?;
    s.db.audit(admin.name(), "endpoint_backup.destination_update", &d.name, "");
    Ok(Json(destination_view(&s, &d, &s.db.backup_repos()?)?))
}

pub async fn test_destination(State(s): State<AppState>, _a: Admin, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    let mut d = stored(&s, id)?;
    let r = d.destination.test_objects().await;
    Ok(Json(serde_json::json!({
        "ok": r.is_ok(),
        "message": r.err().map_or("Writing, reading and deleting all work".into(), |e| format!("{e:#}")),
    })))
}

/// Only an unused destination can go. Its files are never touched.
pub async fn delete_destination(State(s): State<AppState>, admin: Admin, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let d = stored(&s, id)?;
    if let Some(j) = s.db.backup_jobs()?.iter().find(|j| j.destinations.contains(&id)) {
        return Err(ApiError::conflict(format!("The job \"{}\" sends backups here. Change the job first.", j.name)));
    }
    if let Some(p) = super::backups::load_all(&s)?.iter().find(|p| p.repository == Some(id)) {
        return Err(ApiError::conflict(format!("The Management Server backup \"{}\" is stored here. Change that job first.", p.name)));
    }
    let repos: Vec<RepoRow> = s.db.backup_repos()?.into_iter().filter(|r| r.destination_id == id).collect();
    for r in &repos {
        if !s.db.backup_runs(Some(r.id))?.is_empty() {
            return Err(ApiError::conflict(format!("It still holds backups of {}. Delete them first.", r.hostname)));
        }
    }
    {
        let mut c = s.db.lock();
        let tx = c.transaction().map_err(anyhow::Error::from)?;
        tx.execute("DELETE FROM backup_repos WHERE destination_id = ?", [id.to_string()]).map_err(anyhow::Error::from)?;
        tx.execute("DELETE FROM backup_destinations WHERE id = ?", [id.to_string()]).map_err(anyhow::Error::from)?;
        tx.commit().map_err(anyhow::Error::from)?;
    }
    s.db.audit(admin.name(), "endpoint_backup.destination_delete", &d.name, "");
    Ok(StatusCode::NO_CONTENT)
}

// ------------------------------------------------------------------ jobs

#[derive(Serialize)]
pub struct JobView {
    #[serde(flatten)]
    job: Job,
    devices: Vec<JobDevice>,
}

#[derive(Serialize)]
struct JobDevice {
    id: Uuid,
    hostname: String,
    /// Empty: nothing in this job fits the device, so it isn't backed up.
    contents: Vec<Content>,
    /// Drives on top of the entire computer.
    drives: Vec<String>,
    /// The agent is too old to run this job.
    agent_too_old: bool,
}

fn too_old(e: &Endpoint) -> bool {
    !od_core::policy::version_at_least(&e.agent_version, MIN_AGENT)
}

/// Older agents would leave the drives out without a word.
fn needs_update(e: &Endpoint, drives: &Drives) -> bool {
    too_old(e) || (*drives != Drives::default() && !od_core::policy::version_at_least(&e.agent_version, DRIVES_AGENT))
}

fn job_view(job: Job, eps: &[Endpoint], ous: &OuParents) -> JobView {
    let devices = eps
        .iter()
        .filter(|e| core::covers(&job.scope, e, ous))
        .map(|e| {
            let scope = job.what.for_device(e.id, core::platform(e), &e.inventory.disks);
            JobDevice {
                id: e.id,
                hostname: e.hostname.clone(),
                contents: scope.contents.into_iter().collect(),
                agent_too_old: needs_update(e, &scope.drives),
                drives: scope.drives.mounts,
            }
        })
        .collect();
    JobView { job, devices }
}

pub async fn jobs(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<Vec<JobView>>> {
    let (eps, ous) = (s.db.list_endpoints()?, parents(&s)?);
    Ok(Json(s.db.backup_jobs()?.into_iter().map(|j| job_view(j, &eps, &ous)).collect()))
}

#[derive(Deserialize)]
pub struct JobInput {
    /// Empty: named after what it covers.
    #[serde(default)]
    name: String,
    #[serde(default = "yes")]
    enabled: bool,
    scope: Scope,
    what: Selection,
    destinations: Vec<Uuid>,
    schedule: Schedule,
    #[serde(default)]
    keep: Keep,
}
fn yes() -> bool {
    true
}

fn scope_name(s: &AppState, scope: &Scope) -> ApiResult<String> {
    let pick = |ids: &[Uuid], all: HashMap<Uuid, String>| -> ApiResult<String> {
        let names: Vec<String> = ids.iter().filter_map(|i| all.get(i).cloned()).collect();
        if names.len() != ids.len() || names.is_empty() {
            return Err(ApiError::bad_request("Select at least one endpoint or OU that exists"));
        }
        Ok(auto_name(&names))
    };
    match scope {
        Scope::All => Ok("All endpoints".into()),
        Scope::Endpoints { ids } => pick(ids, s.db.list_endpoints()?.into_iter().map(|e| (e.id, e.hostname)).collect()),
        Scope::OrgUnits { ids } => pick(ids, s.db.list_ous()?.into_iter().map(|o| (o.id, o.name)).collect()),
    }
}

fn to_job(s: &AppState, id: Uuid, inp: JobInput) -> ApiResult<Job> {
    let named = scope_name(s, &inp.scope)?;
    let others: Vec<String> = s.db.backup_jobs()?.into_iter().filter(|j| j.id != id).map(|j| j.name.to_lowercase()).collect();
    let taken = |n: &str| others.contains(&n.to_lowercase());
    let auto_name = inp.name.trim().is_empty();
    let name = if auto_name {
        let mut numbered = (2..).map(|i| format!("{named} ({i})"));
        if taken(&named) {
            numbered.find(|n| !taken(n)).unwrap_or(named)
        } else {
            named
        }
    } else {
        inp.name.trim().to_string()
    };
    if taken(&name) {
        return Err(ApiError::conflict("Another backup job has that name"));
    }
    let mut what = inp.what;
    let clean = |v: Vec<String>| v.into_iter().map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).collect::<Vec<_>>();
    (what.paths, what.exclude) = (clean(what.paths), clean(what.exclude));
    for l in what.locations.values_mut() {
        l.paths = clean(std::mem::take(&mut l.paths));
        l.drives = clean(std::mem::take(&mut l.drives).into_iter().collect()).into_iter().collect();
    }
    if what.preset.is_none() && what.contents.is_empty() && what.locations.is_empty() {
        return Err(ApiError::bad_request("Choose what to back up"));
    }
    if what.contents.contains(&Content::Files) && what.paths.is_empty() && what.locations.is_empty() {
        return Err(ApiError::bad_request("Add at least one file or folder to back up"));
    }
    if what.contents.contains(&Content::Command) && what.command.trim().is_empty() {
        return Err(ApiError::bad_request("Enter the command whose output to back up"));
    }
    if what.guests.pick == GuestPick::Only
        && what.guests.ids.is_empty()
        && what.for_platform(Platform::ProxmoxVe).contains(&Content::Guests)
    {
        return Err(ApiError::bad_request("Enter the IDs of the VMs and containers to back up"));
    }
    if inp.destinations.is_empty() {
        return Err(ApiError::bad_request("Select a backup repository"));
    }
    for d in &inp.destinations {
        stored(s, *d)?;
    }
    let mut destinations = inp.destinations;
    destinations.dedup();
    if inp.schedule.frequency == Frequency::Cron {
        cron::Cron::parse(&inp.schedule.cron).map_err(|e| ApiError::bad_request(format!("Cron expression: {e}")))?;
    }
    if NaiveTime::parse_from_str(&inp.schedule.time, "%H:%M").is_err() {
        return Err(ApiError::bad_request("Enter the time as HH:MM, e.g. 02:00"));
    }
    Ok(Job { id, name, auto_name, enabled: inp.enabled, scope: inp.scope, what, destinations, schedule: inp.schedule, keep: inp.keep })
}

pub async fn create_job(State(s): State<AppState>, admin: Admin, Json(inp): Json<JobInput>) -> ApiResult<(StatusCode, Json<JobView>)> {
    let j = to_job(&s, Uuid::new_v4(), inp)?;
    s.db.save_backup_job(&j)?;
    s.db.audit(admin.name(), "endpoint_backup.job_create", &j.name, "");
    let v = job_view(j, &s.db.list_endpoints()?, &parents(&s)?);
    v.devices.iter().for_each(|d| s.hub.wake(d.id));
    Ok((StatusCode::CREATED, Json(v)))
}

fn job(s: &AppState, id: Uuid) -> ApiResult<Job> {
    s.db.backup_jobs()?.into_iter().find(|j| j.id == id).ok_or_else(|| ApiError::not_found("Backup job"))
}

pub async fn update_job(
    State(s): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
    Json(inp): Json<JobInput>,
) -> ApiResult<Json<JobView>> {
    job(&s, id)?;
    let j = to_job(&s, id, inp)?;
    s.db.save_backup_job(&j)?;
    s.db.audit(admin.name(), "endpoint_backup.job_update", &j.name, "");
    let v = job_view(j, &s.db.list_endpoints()?, &parents(&s)?);
    v.devices.iter().for_each(|d| s.hub.wake(d.id));
    Ok(Json(v))
}

pub async fn delete_job(State(s): State<AppState>, admin: Admin, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let j = job(&s, id)?;
    s.db.delete_backup_job(id)?;
    s.db.audit(admin.name(), "endpoint_backup.job_delete", &j.name, "Backups already made are kept");
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, Default)]
pub struct RunNowInput {
    /// Only these devices of the job.
    #[serde(default)]
    endpoints: Vec<Uuid>,
}

pub async fn run_now(
    State(s): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
    Json(inp): Json<RunNowInput>,
) -> ApiResult<Json<serde_json::Value>> {
    let j = job(&s, id)?;
    if !j.enabled {
        return Err(ApiError::bad_request("This job is turned off"));
    }
    let v = job_view(j, &s.db.list_endpoints()?, &parents(&s)?);
    let mut started = 0;
    for d in v.devices.iter().filter(|d| inp.endpoints.is_empty() || inp.endpoints.contains(&d.id)) {
        if !d.contents.is_empty() && !d.agent_too_old {
            s.db.backup_run_now(id, d.id)?;
            s.hub.wake(d.id);
            started += 1;
        }
    }
    s.db.audit(admin.name(), "endpoint_backup.run_now", &v.job.name, &format!("{started} device(s)"));
    Ok(Json(serde_json::json!({ "started": started })))
}

// ------------------------------------------------------------------ stored backups

#[derive(Serialize)]
pub struct RepoView {
    id: Uuid,
    endpoint_id: Uuid,
    hostname: String,
    destination_id: Uuid,
    stored_bytes: u64,
    verified_at: Option<DateTime<Utc>>,
    verify_error: String,
    /// A device or a cleanup is using it right now.
    in_use: bool,
}

#[derive(Serialize)]
pub struct Overview {
    repos: Vec<RepoView>,
    runs: Vec<RunRow>,
    statuses: Vec<Status>,
}

fn overview_of(s: &AppState, only: Option<Uuid>) -> ApiResult<Overview> {
    let repos: Vec<RepoRow> = s.db.backup_repos()?.into_iter().filter(|r| only.is_none_or(|e| e == r.endpoint_id)).collect();
    let mut runs = s.db.backup_runs(None)?;
    runs.retain(|x| repos.iter().any(|r| r.id == x.repo_id));
    let mut statuses = s.db.backup_statuses()?;
    statuses.retain(|x| repos.iter().any(|r| r.id == x.last.repo_id));
    let repos = repos
        .into_iter()
        .map(|r| {
            Ok(RepoView {
                stored_bytes: s.db.backup_stored_bytes(r.id)?,
                in_use: s.backups.busy(r.id),
                id: r.id,
                endpoint_id: r.endpoint_id,
                hostname: r.hostname,
                destination_id: r.destination_id,
                verified_at: r.verified_at,
                verify_error: r.verify_error,
            })
        })
        .collect::<ApiResult<_>>()?;
    Ok(Overview { repos, runs, statuses })
}

pub async fn overview(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<Overview>> {
    Ok(Json(overview_of(&s, None)?))
}

pub async fn for_endpoint(State(s): State<AppState>, _a: Admin, Path(id): Path<Uuid>) -> ApiResult<Json<Overview>> {
    Ok(Json(overview_of(&s, Some(id))?))
}

#[derive(Deserialize)]
pub struct RunPatch {
    protected: Option<bool>,
    notes: Option<String>,
}

pub async fn edit_run(
    State(s): State<AppState>,
    admin: Admin,
    Path((repo_id, id)): Path<(Uuid, Uuid)>,
    Json(inp): Json<RunPatch>,
) -> ApiResult<Json<RunRow>> {
    let old = run(&s, repo_id, id)?;
    let notes: String = inp.notes.unwrap_or_else(|| old.notes.clone()).chars().take(1000).collect();
    let protected = inp.protected.unwrap_or(old.protected);
    if protected && !old.protected && s.backups.maintained(repo_id) {
        // It could be the very one that is being removed.
        return Err(ApiError::conflict("Old backups are being cleaned up. Try again in a few minutes."));
    }
    s.db.edit_backup_run(repo_id, id, protected, &notes)?;
    if protected != old.protected {
        let what = if protected { "endpoint_backup.protect" } else { "endpoint_backup.unprotect" };
        s.db.audit(admin.name(), what, &repo(&s, repo_id)?.hostname, &old.taken_at.to_rfc3339());
    }
    Ok(Json(run(&s, repo_id, id)?))
}

pub async fn delete_run(State(s): State<AppState>, admin: Admin, Path((repo_id, id)): Path<(Uuid, Uuid)>) -> ApiResult<StatusCode> {
    let (r, b) = (repo(&s, repo_id)?, run(&s, repo_id, id)?);
    if b.protected {
        return Err(ApiError::conflict("This backup is protected. Remove the protection first."));
    }
    core::delete_runs(&s, &r, &[id]).await.map_err(bad)?;
    s.db.audit(admin.name(), "endpoint_backup.delete", &r.hostname, &b.taken_at.to_rfc3339());
    Ok(StatusCode::NO_CONTENT)
}

pub async fn verify(State(s): State<AppState>, admin: Admin, Path(repo_id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    let r = repo(&s, repo_id)?;
    let res = core::verify(&s, &r, 100).await;
    s.db.audit(admin.name(), "endpoint_backup.verify", &r.hostname, if res.is_ok() { "All data is intact" } else { "Problems found" });
    Ok(Json(serde_json::json!({ "ok": res.is_ok(), "message": res.err().map_or(String::new(), |e| format!("{e:#}")) })))
}

#[derive(Deserialize)]
pub struct BrowseQuery {
    part: String,
    #[serde(default)]
    path: String,
}

pub async fn browse(
    State(s): State<AppState>,
    _a: Admin,
    Path((repo_id, id)): Path<(Uuid, Uuid)>,
    Query(q): Query<BrowseQuery>,
) -> ApiResult<Json<Vec<serde_json::Value>>> {
    let (r, b) = (repo(&s, repo_id)?, run(&s, repo_id, id)?);
    if !b.parts.iter().any(|p| p.id == q.part) {
        return Err(ApiError::not_found("Backup"));
    }
    if crate::demo::is_demo(&s) {
        return Ok(Json(crate::demo::browse(&q.path)));
    }
    let list = core::with_repo(&s, &r, move |repo| repo.browse(&q.part, &q.path)).await.map_err(bad)?;
    Ok(Json(list.into_iter().map(|e| serde_json::json!({ "name": e.name, "folder": e.folder, "size": e.size })).collect()))
}

#[derive(Deserialize)]
pub struct RestoreInput {
    /// Where to restore: the device itself or another one.
    endpoint: Uuid,
    /// Only these parts (empty for all).
    #[serde(default)]
    parts: Vec<String>,
    #[serde(default)]
    path: String,
    #[serde(default)]
    options: RestoreOptions,
}

pub async fn restore(
    State(s): State<AppState>,
    admin: Admin,
    Path((repo_id, id)): Path<(Uuid, Uuid)>,
    Json(inp): Json<RestoreInput>,
) -> ApiResult<(StatusCode, Json<od_core::Job>)> {
    let (r, b) = (repo(&s, repo_id)?, run(&s, repo_id, id)?);
    let e = s.db.get_endpoint(inp.endpoint)?.ok_or_else(|| ApiError::not_found("Endpoint"))?;
    if too_old(&e) {
        return Err(ApiError::bad_request(format!("Update the Endpoint Agent on {} to {MIN_AGENT} or later first", e.hostname)));
    }
    let parts: Vec<BackupPart> = b.parts.into_iter().filter(|p| inp.parts.is_empty() || inp.parts.contains(&p.id)).collect();
    if parts.is_empty() {
        return Err(ApiError::bad_request("Choose what to restore"));
    }
    s.db.grant_backup(e.id, r.id)?;
    let job = od_core::Job {
        id: Uuid::new_v4(),
        endpoint_id: e.id,
        kind: JobKind::RestoreBackup { repo_id, parts, path: inp.path, options: inp.options },
        status: od_core::JobStatus::Queued,
        script_id: None,
        batch_id: None,
        exit_code: None,
        output: String::new(),
        created_by: admin.name().into(),
        created_at: Utc::now(),
        started_at: None,
        finished_at: None,
    };
    s.db.insert_job(&job)?;
    s.hub.wake(e.id);
    s.db.audit(
        admin.name(),
        "endpoint_backup.restore",
        &e.hostname,
        &format!("{} from {} of {}", job.kind.summary(), b.taken_at.to_rfc3339(), r.hostname),
    );
    Ok((StatusCode::CREATED, Json(job)))
}

// ------------------------------------------------------------------ Endpoint Agents

/// The caller's own repository, or, for reading, one an admin is restoring
/// to it. Anything else looks like it doesn't exist.
fn allowed(s: &AppState, caller: Uuid, id: Uuid, write: bool) -> ApiResult<RepoRow> {
    let r = repo(s, id)?;
    if r.endpoint_id == caller || (!write && s.db.backup_granted(caller, id)?) {
        Ok(r)
    } else {
        Err(ApiError::not_found("Backup repository"))
    }
}

fn kind(k: &str) -> ApiResult<Kind> {
    Kind::parse(k).ok_or_else(|| ApiError::not_found("Backup file"))
}

/// 503 tells the agent to wait and try again.
fn in_use(s: &AppState, r: &RepoRow) -> ApiResult<()> {
    if s.backups.lease(r.id) {
        Ok(())
    } else {
        Err(ApiError::new(StatusCode::SERVICE_UNAVAILABLE, "Old backups are being cleaned up. Try again in a few minutes."))
    }
}

pub async fn lease(State(s): State<AppState>, EndpointCaller(a): EndpointCaller, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    in_use(&s, &allowed(&s, a.id, id, false)?)?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn release(State(s): State<AppState>, EndpointCaller(a): EndpointCaller, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    s.backups.release(allowed(&s, a.id, id, false)?.id);
    Ok(StatusCode::NO_CONTENT)
}

pub async fn key(State(s): State<AppState>, EndpointCaller(a): EndpointCaller, Path(id): Path<Uuid>) -> ApiResult<Json<serde_json::Value>> {
    let r = allowed(&s, a.id, id, false)?;
    Ok(Json(serde_json::json!({ "password": core::password(&s, &r)?, "hostname": r.hostname })))
}

pub async fn list_files(
    State(s): State<AppState>,
    EndpointCaller(a): EndpointCaller,
    Path((id, k)): Path<(Uuid, String)>,
) -> ApiResult<Json<Vec<(String, u64)>>> {
    let r = allowed(&s, a.id, id, false)?;
    in_use(&s, &r)?;
    Ok(Json(s.db.backup_files(r.id, kind(&k)?)?))
}

#[derive(Deserialize)]
pub struct Range {
    offset: Option<u64>,
    len: Option<u64>,
}

pub async fn read_file(
    State(s): State<AppState>,
    EndpointCaller(a): EndpointCaller,
    Path((id, k, name)): Path<(Uuid, String, String)>,
    Query(q): Query<Range>,
) -> ApiResult<Bytes> {
    let r = allowed(&s, a.id, id, false)?;
    in_use(&s, &r)?;
    core::get(&s, &r, kind(&k)?, &name, q.offset.zip(q.len)).await.map_err(relay_error)
}

pub async fn write_file(
    State(s): State<AppState>,
    EndpointCaller(a): EndpointCaller,
    Path((id, k, name)): Path<(Uuid, String, String)>,
    data: Bytes,
) -> ApiResult<StatusCode> {
    let r = allowed(&s, a.id, id, true)?;
    in_use(&s, &r)?;
    core::put(&s, &r, kind(&k)?, &name, data).await.map_err(relay_error)?;
    Ok(StatusCode::NO_CONTENT)
}

/// The destination's own words, so the alert says what is wrong with it.
fn relay_error(e: anyhow::Error) -> ApiError {
    ApiError::new(StatusCode::BAD_GATEWAY, format!("Backup repository: {e:#}"))
}

pub async fn report(
    State(s): State<AppState>,
    EndpointCaller(a): EndpointCaller,
    Json(mut rep): Json<RunReport>,
) -> ApiResult<Json<serde_json::Value>> {
    let r = allowed(&s, a.id, rep.repo_id, true)?;
    rep.message = rep.message.chars().take(4000).collect();
    // The job may be gone by the time a queued backup arrives. Keep it anyway.
    let name = s.db.backup_jobs()?.into_iter().find(|j| j.id == rep.job_id).map_or("Deleted job".to_string(), |j| j.name);
    let saved = match rep.state {
        RunState::Running => core::begin(&s, &r).await,
        _ => core::commit(&s, &r).await,
    };
    if let (Err(e), RunState::Done | RunState::Failed) = (saved, rep.state) {
        // The device sent everything, but the storage doesn't have it.
        (rep.state, rep.message) = (RunState::Failed, format!("{e:#}"));
        rep.parts.clear();
    }
    let state = rep.state;
    let res = core::record(&s, &r, &name, rep);
    if state != RunState::Running {
        s.backups.release(r.id);
    }
    res.map_err(bad)?;
    if state == RunState::Done {
        // The new backup is safe, so make room for the next one right away.
        tokio::spawn(async move { core::maintain_repo(&s, &r).await });
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}
