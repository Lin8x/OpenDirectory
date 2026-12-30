//! Device backups on the Management Server: which jobs a device gets, the
//! relay between devices and backup destinations, and what happens to stored
//! backups (retention, verification, alerts).
//!
//! Devices never talk to a destination. They send encrypted repository files
//! here and this server passes them on, so storage credentials stay here and
//! a device can add to its repository but never change or delete what is in
//! it. The database lists every file of every repository, because most
//! destinations are slow or unable to list them.

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{anyhow, bail, Context, Result};
use bytes::Bytes;
use chrono::{DateTime, Utc};
use od_backup::store::valid_name;
use od_backup::{BlobStore, DirStore, Kind, Repo};
use od_core::backup::*;
use od_core::Endpoint;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::crypto::{random_token, sha256_hex};
use crate::destinations::Destination;
use crate::AppState;

/// A device that stopped talking mid-backup blocks maintenance this long.
const LEASE: Duration = Duration::from_secs(15 * 60);
const VERIFY_EVERY: chrono::Duration = chrono::Duration::days(7);
/// How much of a repository's data the weekly check downloads.
const VERIFY_PERCENT: u8 = 5;
/// A backup this late counts as missed.
const LATE: chrono::Duration = chrono::Duration::hours(24);
/// Snapshots no run claims (a failed run's leftovers) are removed after this.
const ORPHAN: chrono::Duration = chrono::Duration::days(2);
const RECENT_FILES: usize = 3;

type RecentFile = (Uuid, Kind, String, Bytes);

#[derive(Default)]
pub struct Runtime {
    use_: Mutex<HashMap<Uuid, InUse>>,
    /// Files just read. Engines read a big file in small pieces.
    recent: Mutex<VecDeque<RecentFile>>,
    pbs: crate::pbs::Sessions,
}

enum InUse {
    Device(Instant),
    Maintenance,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Runtime {
    /// A device starts, or keeps, using a repository. `false` while its
    /// backups are being cleaned up: files it counts on could go away.
    pub fn lease(&self, repo: Uuid) -> bool {
        let mut m = lock(&self.use_);
        if matches!(m.get(&repo), Some(InUse::Maintenance)) {
            return false;
        }
        m.insert(repo, InUse::Device(Instant::now()));
        true
    }

    fn leased(&self, repo: Uuid) -> bool {
        matches!(lock(&self.use_).get(&repo), Some(InUse::Device(t)) if t.elapsed() < LEASE)
    }

    pub fn busy(&self, repo: Uuid) -> bool {
        self.leased(repo) || self.maintained(repo)
    }

    pub fn maintained(&self, repo: Uuid) -> bool {
        matches!(lock(&self.use_).get(&repo), Some(InUse::Maintenance))
    }

    pub fn release(&self, repo: Uuid) {
        let mut m = lock(&self.use_);
        if matches!(m.get(&repo), Some(InUse::Device(_))) {
            m.remove(&repo);
        }
    }

    fn exclusive(self: &Arc<Self>, repo: Uuid) -> Option<Exclusive> {
        let mut m = lock(&self.use_);
        match m.get(&repo) {
            Some(InUse::Maintenance) => return None,
            Some(InUse::Device(t)) if t.elapsed() < LEASE => return None,
            _ => {}
        }
        m.insert(repo, InUse::Maintenance);
        Some(Exclusive(self.clone(), repo))
    }

    fn cached(&self, repo: Uuid, kind: Kind, name: &str) -> Option<Bytes> {
        lock(&self.recent).iter().find(|r| r.0 == repo && r.1 == kind && r.2 == name).map(|r| r.3.clone())
    }

    fn remember(&self, repo: Uuid, kind: Kind, name: &str, data: &Bytes) {
        let mut q = lock(&self.recent);
        q.push_back((repo, kind, name.into(), data.clone()));
        while q.len() > RECENT_FILES {
            q.pop_front();
        }
    }
}

struct Exclusive(Arc<Runtime>, Uuid);
impl Drop for Exclusive {
    fn drop(&mut self) {
        lock(&self.0.use_).remove(&self.1);
    }
}

// ------------------------------------------------------------------ database

/// A destination for device backups. Sealed in the database.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredDestination {
    pub id: Uuid,
    pub name: String,
    pub destination: Destination,
}

#[derive(Debug, Clone)]
pub struct RepoRow {
    pub id: Uuid,
    pub endpoint_id: Uuid,
    pub destination_id: Uuid,
    pub hostname: String,
    /// The repository's folder at the destination.
    pub folder: String,
    pub password_sealed: Vec<u8>,
    pub verified_at: Option<DateTime<Utc>>,
    pub verify_error: String,
}

/// A finished backup.
#[derive(Debug, Clone, Serialize)]
pub struct RunRow {
    pub id: Uuid,
    pub repo_id: Uuid,
    pub job_id: Uuid,
    pub job_name: String,
    pub taken_at: DateTime<Utc>,
    pub parts: Vec<BackupPart>,
    pub protected: bool,
    pub notes: String,
    /// What is missing from it. Empty for a complete backup.
    pub problem: String,
}

/// How a job is doing on one device at one destination.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Status {
    pub last: RunReport,
    pub at: DateTime<Utc>,
    #[serde(default)]
    pub last_success_at: Option<DateTime<Utc>>,
    /// Failed runs in a row.
    #[serde(default)]
    pub failures: u32,
    /// Since when backups wait on the device without reaching the destination.
    #[serde(default)]
    pub waiting_since: Option<DateTime<Utc>>,
    /// An alert about a missed backup was sent.
    #[serde(default)]
    pub late: bool,
}

fn time(s: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(s).ok().map(|t| t.with_timezone(&Utc))
}
fn uid(r: &rusqlite::Row, i: usize) -> rusqlite::Result<Uuid> {
    Ok(Uuid::parse_str(&r.get::<_, String>(i)?).unwrap_or_default())
}

const REPO: &str = "SELECT id, endpoint_id, destination_id, hostname, folder, password_sealed, verified_at, verify_error FROM backup_repos";
fn repo_row(r: &rusqlite::Row) -> rusqlite::Result<RepoRow> {
    Ok(RepoRow {
        id: uid(r, 0)?,
        endpoint_id: uid(r, 1)?,
        destination_id: uid(r, 2)?,
        hostname: r.get(3)?,
        folder: r.get(4)?,
        password_sealed: r.get(5)?,
        verified_at: r.get::<_, Option<String>>(6)?.and_then(|t| time(&t)),
        verify_error: r.get(7)?,
    })
}

const RUN: &str = "SELECT id, repo_id, job_id, job_name, taken_at, parts, protected, notes, problem FROM backup_runs";
fn run_row(r: &rusqlite::Row) -> rusqlite::Result<RunRow> {
    Ok(RunRow {
        id: uid(r, 0)?,
        repo_id: uid(r, 1)?,
        job_id: uid(r, 2)?,
        job_name: r.get(3)?,
        taken_at: time(&r.get::<_, String>(4)?).unwrap_or_default(),
        parts: serde_json::from_str(&r.get::<_, String>(5)?).unwrap_or_default(),
        protected: r.get(6)?,
        notes: r.get(7)?,
        problem: r.get(8)?,
    })
}

impl crate::db::Db {
    pub fn backup_jobs(&self) -> Result<Vec<Job>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT data FROM device_backup_jobs ORDER BY name COLLATE NOCASE")?;
        let rows = st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        rows.iter().map(|d| Ok(serde_json::from_str(d)?)).collect()
    }
    pub fn save_backup_job(&self, j: &Job) -> Result<()> {
        self.lock().execute(
            "INSERT INTO device_backup_jobs(id, name, data) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET name = ?2, data = ?3",
            params![j.id.to_string(), j.name, serde_json::to_string(j)?],
        )?;
        Ok(())
    }
    /// Stops the job. Its backups stay.
    pub fn delete_backup_job(&self, id: Uuid) -> Result<bool> {
        let c = self.lock();
        c.execute("DELETE FROM backup_status WHERE job_id = ?", [id.to_string()])?;
        c.execute("DELETE FROM backup_run_now WHERE job_id = ?", [id.to_string()])?;
        Ok(c.execute("DELETE FROM device_backup_jobs WHERE id = ?", [id.to_string()])? > 0)
    }
    pub fn backup_run_now(&self, job: Uuid, endpoint: Uuid) -> Result<()> {
        self.lock().execute(
            "INSERT INTO backup_run_now(job_id, endpoint_id, n) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1",
            [job.to_string(), endpoint.to_string()],
        )?;
        Ok(())
    }
    fn run_now_count(&self, job: Uuid, endpoint: Uuid) -> Result<u32> {
        let q = "SELECT n FROM backup_run_now WHERE job_id = ? AND endpoint_id = ?";
        Ok(self.lock().query_row(q, [job.to_string(), endpoint.to_string()], |r| r.get(0)).optional()?.unwrap_or(0))
    }
    pub fn backup_repo(&self, id: Uuid) -> Result<Option<RepoRow>> {
        Ok(self.lock().query_row(&format!("{REPO} WHERE id = ?"), [id.to_string()], repo_row).optional()?)
    }
    pub fn backup_repos(&self) -> Result<Vec<RepoRow>> {
        let c = self.lock();
        let mut st = c.prepare(REPO)?;
        let v = st.query_map([], repo_row)?.collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }
    pub fn backup_files(&self, repo: Uuid, kind: Kind) -> Result<Vec<(String, u64)>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT name, size FROM backup_blobs WHERE repo_id = ? AND kind = ?")?;
        let v = st
            .query_map([&repo.to_string(), kind.as_str()], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? as u64)))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }
    pub fn backup_stored_bytes(&self, repo: Uuid) -> Result<u64> {
        let q = "SELECT COALESCE(SUM(size), 0) FROM backup_blobs WHERE repo_id = ?";
        Ok(self.lock().query_row(q, [repo.to_string()], |r| r.get::<_, i64>(0))? as u64)
    }
    fn has_backup_file(&self, repo: Uuid, kind: Kind, name: &str) -> Result<bool> {
        let c = self.lock();
        let mut st = c.prepare("SELECT 1 FROM backup_blobs WHERE repo_id = ? AND kind = ? AND name = ?")?;
        Ok(st.exists([&repo.to_string(), kind.as_str(), name])?)
    }
    /// `repo` limits it to one repository.
    pub fn backup_runs(&self, repo: Option<Uuid>) -> Result<Vec<RunRow>> {
        let c = self.lock();
        let mut st = c.prepare(&format!("{RUN} WHERE ?1 IS NULL OR repo_id = ?1 ORDER BY taken_at DESC"))?;
        let v = st.query_map([repo.map(|r| r.to_string())], run_row)?.collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }
    pub fn backup_run(&self, repo: Uuid, id: Uuid) -> Result<Option<RunRow>> {
        let q = format!("{RUN} WHERE repo_id = ? AND id = ?");
        Ok(self.lock().query_row(&q, [repo.to_string(), id.to_string()], run_row).optional()?)
    }
    pub fn edit_backup_run(&self, repo: Uuid, id: Uuid, protected: bool, notes: &str) -> Result<()> {
        self.lock().execute(
            "UPDATE backup_runs SET protected = ?, notes = ? WHERE repo_id = ? AND id = ?",
            params![protected, notes, repo.to_string(), id.to_string()],
        )?;
        Ok(())
    }
    pub fn backup_statuses(&self) -> Result<Vec<Status>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT data FROM backup_status")?;
        let rows = st.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows.iter().filter_map(|d| serde_json::from_str(d).ok()).collect())
    }
    fn backup_status(&self, job: Uuid, repo: Uuid) -> Result<Option<Status>> {
        let q = "SELECT data FROM backup_status WHERE job_id = ? AND repo_id = ?";
        let d: Option<String> = self.lock().query_row(q, [job.to_string(), repo.to_string()], |r| r.get(0)).optional()?;
        Ok(d.and_then(|d| serde_json::from_str(&d).ok()))
    }
    pub fn save_backup_status(&self, s: &Status) -> Result<()> {
        self.lock().execute(
            "INSERT OR REPLACE INTO backup_status(job_id, repo_id, data) VALUES (?, ?, ?)",
            params![s.last.job_id.to_string(), s.last.repo_id.to_string(), serde_json::to_string(s)?],
        )?;
        Ok(())
    }
    /// Let an endpoint read another device's backups for a day.
    pub fn grant_backup(&self, endpoint: Uuid, repo: Uuid) -> Result<()> {
        self.lock().execute(
            "INSERT OR REPLACE INTO backup_grants(endpoint_id, repo_id, until) VALUES (?, ?, ?)",
            [endpoint.to_string(), repo.to_string(), (Utc::now() + chrono::Duration::days(1)).to_rfc3339()],
        )?;
        Ok(())
    }
    pub fn backup_granted(&self, endpoint: Uuid, repo: Uuid) -> Result<bool> {
        let q = "SELECT until FROM backup_grants WHERE endpoint_id = ? AND repo_id = ?";
        let t: Option<String> = self.lock().query_row(q, [endpoint.to_string(), repo.to_string()], |r| r.get(0)).optional()?;
        Ok(t.and_then(|t| time(&t)).is_some_and(|t| t > Utc::now()))
    }
}

pub fn destinations(s: &AppState) -> Result<Vec<StoredDestination>> {
    let sealed = {
        let c = s.db.lock();
        let mut st = c.prepare("SELECT sealed FROM backup_destinations ORDER BY name COLLATE NOCASE")?;
        let v = st.query_map([], |r| r.get::<_, Vec<u8>>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        v
    };
    sealed.iter().map(|b| Ok(serde_json::from_slice(&s.sealer.open(b)?)?)).collect()
}

pub fn destination(s: &AppState, id: Uuid) -> Result<Option<StoredDestination>> {
    let q = "SELECT sealed FROM backup_destinations WHERE id = ?";
    let sealed: Option<Vec<u8>> = s.db.lock().query_row(q, [id.to_string()], |r| r.get(0)).optional()?;
    sealed.map(|b| Ok(serde_json::from_slice(&s.sealer.open(&b)?)?)).transpose()
}

pub fn save_destination(s: &AppState, d: &StoredDestination) -> Result<()> {
    let sealed = s.sealer.seal(&serde_json::to_vec(d)?)?;
    s.db.lock().execute(
        "INSERT INTO backup_destinations(id, name, sealed) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET name = ?2, sealed = ?3",
        params![d.id.to_string(), d.name, sealed],
    )?;
    Ok(())
}

// ------------------------------------------------------------------ jobs

pub type OuParents = HashMap<Uuid, Option<Uuid>>;

pub fn covers(scope: &Scope, e: &Endpoint, parents: &OuParents) -> bool {
    if e.unenrolled_at.is_some() {
        return false;
    }
    match scope {
        Scope::All => true,
        Scope::Endpoints { ids } => ids.contains(&e.id),
        Scope::OrgUnits { ids } => {
            let (mut at, mut seen) = (e.ou_id, HashSet::new());
            while let Some(ou) = at.filter(|o| seen.insert(*o)) {
                if ids.contains(&ou) {
                    return true;
                }
                at = parents.get(&ou).copied().flatten();
            }
            false
        }
    }
}

pub fn platform(e: &Endpoint) -> Platform {
    Platform::new(e.os, e.inventory.proxmox_ve)
}

/// A folder name that is safe everywhere and still tells whose it is.
fn folder(hostname: &str, id: Uuid) -> String {
    let h: String = hostname.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '-' }).take(40).collect();
    format!("{h}-{}", &id.simple().to_string()[..8])
}

/// This device's repository at a destination, made on first use.
pub fn repo_for(s: &AppState, e: &Endpoint, destination: Uuid) -> Result<RepoRow> {
    let find = || -> Result<Option<RepoRow>> {
        let q = format!("{REPO} WHERE endpoint_id = ? AND destination_id = ?");
        Ok(s.db.lock().query_row(&q, [e.id.to_string(), destination.to_string()], repo_row).optional()?)
    };
    if let Some(r) = find()? {
        return Ok(r);
    }
    let id = Uuid::new_v4();
    s.db.lock().execute(
        "INSERT OR IGNORE INTO backup_repos(id, endpoint_id, destination_id, hostname, folder, password_sealed) VALUES (?, ?, ?, ?, ?, ?)",
        params![
            id.to_string(),
            e.id.to_string(),
            destination.to_string(),
            e.hostname,
            folder(&e.hostname, id),
            s.sealer.seal(random_token(32).as_bytes())?
        ],
    )?;
    find()?.ok_or_else(|| anyhow!("the backup repository wasn't created"))
}

pub fn password(s: &AppState, r: &RepoRow) -> Result<String> {
    Ok(String::from_utf8(s.sealer.open(&r.password_sealed)?)?)
}

/// The jobs one device runs, with what fits it.
pub fn jobs_for(s: &AppState, e: &Endpoint, parents: &OuParents) -> Result<Vec<DeviceJob>> {
    let mut out = vec![];
    for j in s.db.backup_jobs()? {
        if !j.enabled || !covers(&j.scope, e, parents) {
            continue;
        }
        let scope = j.what.for_device(e.id, platform(e), &e.inventory.disks);
        if scope.contents.is_empty() {
            continue;
        }
        let mut repos = vec![];
        for d in &j.destinations {
            let Some(dest) = destination(s, *d)? else { continue };
            let r = repo_for(s, e, *d)?;
            repos.push(DeviceRepo { id: r.id, destination: dest.name, password: password(s, &r)? });
        }
        out.push(DeviceJob {
            id: j.id,
            name: j.name,
            contents: scope.contents,
            paths: scope.paths,
            drives: scope.drives,
            exclude: j.what.exclude,
            command: j.what.command,
            guests: j.what.guests,
            schedule: j.schedule,
            repos,
            run_now: s.db.run_now_count(j.id, e.id)?,
        });
    }
    Ok(out)
}

// ------------------------------------------------------------------ files

/// `data/ab/<name>`, `index/<name>`: restic's own layout.
fn dir_of(r: &RepoRow, kind: Kind, name: &str) -> String {
    match kind {
        Kind::Config => r.folder.clone(),
        Kind::Data => format!("{}/data/{}", r.folder, &name[..2]),
        _ => format!("{}/{}", r.folder, kind.as_str()),
    }
}

/// Folders on this server are handled directly. The folder itself must be
/// there: writing into the empty mount point of a share that isn't mounted
/// would fill this server's disk and lose the backup.
fn local(d: &Destination, r: &RepoRow) -> Result<Option<DirStore>> {
    let Destination::Local { path } = d else { return Ok(None) };
    let root = std::path::Path::new(path).join(&r.folder);
    std::fs::metadata(path).with_context(|| format!("the backup folder {path} isn't available"))?;
    Ok(Some(DirStore::new(root)))
}

fn check_name(kind: Kind, name: &str) -> Result<()> {
    if !valid_name(kind, name) {
        bail!("{name:?} isn't a repository file name");
    }
    Ok(())
}

async fn dest_of(s: &AppState, r: &RepoRow) -> Result<Destination> {
    Ok(destination(s, r.destination_id)?.context("this backup's destination was removed")?.destination)
}

fn is_pbs(d: &Destination) -> bool {
    matches!(d, Destination::Pbs { .. })
}

fn key(kind: Kind, name: &str) -> String {
    format!("{}/{name}", kind.as_str())
}

/// Make the list of a repository's files match what the storage really holds.
/// Returns how many are missing there.
fn adopt(s: &AppState, r: &RepoRow, stored: crate::pbs::Stored) -> Result<usize> {
    let mut have = HashSet::new();
    for k in Kind::ALL {
        have.extend(s.db.backup_files(r.id, k)?.into_iter().map(|f| key(k, &f.0)));
    }
    if stored.is_empty() && !s.db.backup_runs(Some(r.id))?.is_empty() {
        bail!("the backups of {} are no longer on the Proxmox Backup Server", r.hostname);
    }
    let there: HashSet<&str> = stored.iter().map(|f| f.0.as_str()).collect();
    let missing: Vec<&String> = have.iter().filter(|k| !there.contains(k.as_str())).collect();
    let mut c = s.db.lock();
    let tx = c.transaction()?;
    let id = r.id.to_string();
    for (k, n) in missing.iter().filter_map(|k| k.split_once('/')) {
        tx.execute("DELETE FROM backup_blobs WHERE repo_id = ? AND kind = ? AND name = ?", [&id, k, n])?;
    }
    for (f, size) in stored.iter().filter(|f| !have.contains(&f.0)) {
        let (k, n) = f.split_once('/').context("the snapshot holds unknown files")?;
        tx.execute(
            "INSERT INTO backup_blobs(repo_id, kind, name, size, at) VALUES (?, ?, ?, ?, ?)",
            params![id, k, n, *size as i64, Utc::now().to_rfc3339()],
        )?;
    }
    tx.commit()?;
    Ok(missing.len())
}

/// Runs `f` on a repository that is kept on a Proxmox Backup Server.
macro_rules! on_pbs {
    ($s:expr, $r:expr, $d:expr, |$p:ident| $f:expr) => {{
        let adopt = |stored| adopt($s, $r, stored);
        let $p = crate::pbs::Repository { sessions: &$s.backups.pbs, id: $r.id, destination: $d, group: &$r.folder, adopt: &adopt };
        $f
    }};
}

/// Make sure everything a run sent is really stored. Proxmox only keeps a
/// backup once it's finished; other storage has it right away.
pub async fn commit(s: &AppState, r: &RepoRow) -> Result<()> {
    let d = dest_of(s, r).await?;
    if is_pbs(&d) {
        on_pbs!(s, r, &d, |p| p.commit().await)?;
    }
    Ok(())
}

/// A new run doesn't suffer from what went wrong in the last one.
pub async fn begin(s: &AppState, r: &RepoRow) -> Result<()> {
    let d = dest_of(s, r).await?;
    if is_pbs(&d) {
        on_pbs!(s, r, &d, |p| p.begin().await)?;
    }
    Ok(())
}

/// Store a file. Existing files are never replaced.
pub async fn put(s: &AppState, r: &RepoRow, kind: Kind, name: &str, data: Bytes) -> Result<()> {
    check_name(kind, name)?;
    if kind != Kind::Config && sha256_hex(&data) != name {
        bail!("the file was damaged on the way");
    }
    if s.db.has_backup_file(r.id, kind, name)? {
        if kind == Kind::Config {
            bail!("this repository already exists");
        }
        return Ok(());
    }
    let d = dest_of(s, r).await?;
    let size = data.len() as i64;
    match local(&d, r)? {
        Some(dir) => {
            if kind != Kind::Config && kind != Kind::Key && !dir.root().join("config").exists() {
                bail!("the repository isn't in {}. Is the disk or share connected?", dir.describe());
            }
            let n = name.to_string();
            tokio::task::spawn_blocking(move || dir.write(kind, &n, data)).await??;
        }
        None if is_pbs(&d) => on_pbs!(s, r, &d, |p| p.put(&key(kind, name), data).await)?,
        None => d.put_object(&dir_of(r, kind, name), name, &data).await?,
    }
    s.db.lock().execute(
        "INSERT OR IGNORE INTO backup_blobs(repo_id, kind, name, size, at) VALUES (?, ?, ?, ?, ?)",
        params![r.id.to_string(), kind.as_str(), name, size, Utc::now().to_rfc3339()],
    )?;
    Ok(())
}

/// Read a file, or `range` (offset, length) of it.
pub async fn get(s: &AppState, r: &RepoRow, kind: Kind, name: &str, range: Option<(u64, u64)>) -> Result<Bytes> {
    check_name(kind, name)?;
    let cut = |all: &Bytes| match range {
        Some((o, l)) => od_backup::store::slice(all, o, l),
        None => Ok(all.clone()),
    };
    if let Some(b) = s.backups.cached(r.id, kind, name) {
        return cut(&b);
    }
    let d = dest_of(s, r).await?;
    if let Some(dir) = local(&d, r)? {
        let n = name.to_string();
        return tokio::task::spawn_blocking(move || match range {
            Some((o, l)) => dir.read_range(kind, &n, o, l),
            None => dir.read(kind, &n),
        })
        .await?;
    }
    let b: Bytes = if is_pbs(&d) {
        on_pbs!(s, r, &d, |p| p.get(&key(kind, name)).await)?
    } else {
        d.get_object(&dir_of(r, kind, name), name).await?.into()
    };
    if range.is_some() {
        s.backups.remember(r.id, kind, name, &b);
    }
    cut(&b)
}

async fn remove(s: &AppState, r: &RepoRow, kind: Kind, name: &str) -> Result<()> {
    check_name(kind, name)?;
    let d = dest_of(s, r).await?;
    match local(&d, r)? {
        Some(dir) => {
            let n = name.to_string();
            tokio::task::spawn_blocking(move || dir.delete(kind, &n)).await??;
        }
        None if is_pbs(&d) => on_pbs!(s, r, &d, |p| p.delete(&key(kind, name)).await)?,
        None => d.delete_object(&dir_of(r, kind, name), name).await?,
    }
    s.db.lock()
        .execute("DELETE FROM backup_blobs WHERE repo_id = ? AND kind = ? AND name = ?", [&r.id.to_string(), kind.as_str(), name])?;
    Ok(())
}

/// Lets the backup engine work on a repository from this server.
struct ServerStore {
    s: AppState,
    r: RepoRow,
    rt: tokio::runtime::Handle,
}

impl BlobStore for ServerStore {
    fn describe(&self) -> String {
        format!("the backups of {}", self.r.hostname)
    }
    fn list(&self, kind: Kind) -> Result<Vec<(String, u64)>> {
        self.s.db.backup_files(self.r.id, kind)
    }
    fn read(&self, kind: Kind, name: &str) -> Result<Bytes> {
        self.rt.block_on(get(&self.s, &self.r, kind, name, None))
    }
    fn read_range(&self, kind: Kind, name: &str, offset: u64, len: u64) -> Result<Bytes> {
        self.rt.block_on(get(&self.s, &self.r, kind, name, Some((offset, len))))
    }
    fn write(&self, kind: Kind, name: &str, data: Bytes) -> Result<()> {
        self.rt.block_on(put(&self.s, &self.r, kind, name, data))
    }
    fn delete(&self, kind: Kind, name: &str) -> Result<()> {
        self.rt.block_on(remove(&self.s, &self.r, kind, name))
    }
}

/// Run something slow on an open repository, off the async threads.
pub async fn with_repo<T: Send + 'static>(s: &AppState, r: &RepoRow, f: impl FnOnce(Repo) -> Result<T> + Send + 'static) -> Result<T> {
    let pw = password(s, r)?;
    if s.backups.maintained(r.id) {
        begin(s, r).await?;
    }
    let store = Arc::new(ServerStore { s: s.clone(), r: r.clone(), rt: tokio::runtime::Handle::current() });
    let res = tokio::task::spawn_blocking(move || f(Repo::open(store, &pw, None)?)).await?;
    if s.backups.maintained(r.id) {
        // Any part of a cleanup leaves the repository whole.
        let saved = commit(s, r).await;
        return res.and_then(|x| saved.map(|_| x));
    }
    res
}

// ------------------------------------------------------------------ results

/// Keep a run, once its snapshots are really there. Tells whether it is new
/// and when it was taken.
fn store_run(s: &AppState, r: &RepoRow, job_name: &str, rep: &RunReport, problem: &str) -> Result<(bool, DateTime<Utc>)> {
    for p in &rep.parts {
        if !s.db.has_backup_file(r.id, Kind::Snapshot, &p.id)? {
            bail!("backup {} never arrived", p.id);
        }
    }
    let taken = rep.parts.iter().map(|p| p.taken_at).min().unwrap_or(rep.started_at);
    let new = s.db.lock().execute(
        "INSERT OR IGNORE INTO backup_runs(id, repo_id, job_id, job_name, taken_at, parts, problem) VALUES (?, ?, ?, ?, ?, ?, ?)",
        params![
            rep.run_id.to_string(),
            r.id.to_string(),
            rep.job_id.to_string(),
            job_name,
            taken.to_rfc3339(),
            serde_json::to_string(&rep.parts)?,
            problem
        ],
    )?;
    Ok((new > 0, taken))
}

/// A device says how a run is going.
pub fn record(s: &AppState, r: &RepoRow, job_name: &str, rep: RunReport) -> Result<()> {
    let old = s.db.backup_status(rep.job_id, r.id)?;
    let mut st = Status {
        at: Utc::now(),
        last_success_at: old.as_ref().and_then(|o| o.last_success_at),
        failures: old.as_ref().map_or(0, |o| o.failures),
        waiting_since: old.as_ref().and_then(|o| o.waiting_since),
        late: old.as_ref().is_some_and(|o| o.late),
        last: rep.clone(),
    };
    let what = format!("{} on {}", job_name, r.hostname);
    match rep.state {
        RunState::Running => {}
        RunState::Queued => st.waiting_since = st.waiting_since.or(Some(Utc::now())),
        RunState::Done => {
            if rep.parts.is_empty() {
                bail!("the backup has no contents");
            }
            let (new, taken) = store_run(s, r, job_name, &rep, "")?;
            if new {
                if st.failures >= 3 || st.late {
                    s.db.audit("Endpoint backup", "endpoint_backup.recovered", &what, "Backups work again");
                }
                s.db.audit("Endpoint backup", "endpoint_backup.success", &what, &rep.message);
            }
            st.failures = 0;
            st.late = false;
            st.waiting_since = None;
            st.last_success_at = st.last_success_at.max(Some(taken));
        }
        RunState::Failed => {
            if !rep.parts.is_empty() {
                store_run(s, r, job_name, &rep, if rep.message.is_empty() { "Incomplete" } else { &rep.message })?;
            }
            // The same report can arrive twice after a dropped connection.
            if old.as_ref().is_none_or(|o| o.last.run_id != rep.run_id || o.last.state != RunState::Failed) {
                st.failures += 1;
                s.db.audit("Endpoint backup", "endpoint_backup.failed", &what, &rep.message);
                if st.failures == 3 {
                    s.db.audit(
                        "Endpoint backup",
                        "endpoint_backup.failing",
                        &what,
                        &format!("3 backups in a row failed. Last error: {}. Last success: {}", rep.message, when(st.last_success_at)),
                    );
                }
            }
        }
    }
    s.db.save_backup_status(&st)
}

fn when(t: Option<DateTime<Utc>>) -> String {
    t.map_or("never".into(), |t| t.to_rfc3339())
}

// ------------------------------------------------------------------ maintenance

/// The runs of one job in one repository that retention no longer keeps.
pub fn expired(keep: &Keep, runs: &[RunRow]) -> Vec<Uuid> {
    if keep.everything() {
        return vec![];
    }
    let rules = |runs: &[&RunRow]| -> Vec<Uuid> {
        let snaps: Vec<Snapshot> =
            runs.iter().map(|r| Snapshot { id: r.id.to_string(), taken_at: r.taken_at, protected: r.protected }).collect();
        keep.expired(&snaps).iter().filter_map(|i| i.parse().ok()).collect()
    };
    // Incomplete backups must never push out complete ones. They go once a
    // newer complete backup exists; until then the rules apply among them.
    let (whole, partial): (Vec<&RunRow>, Vec<&RunRow>) = runs.iter().partition(|r| r.problem.is_empty());
    let newest = whole.iter().map(|r| r.taken_at).max();
    let (covered, needed): (Vec<&RunRow>, Vec<&RunRow>) = partial.into_iter().partition(|r| newest.is_some_and(|n| n > r.taken_at));
    let mut gone = rules(&whole);
    gone.extend(covered.iter().filter(|r| !r.protected).map(|r| r.id));
    gone.extend(rules(&needed));
    gone
}

/// Delete runs and free their space. Fails if a device is using the repository.
pub async fn delete_runs(s: &AppState, r: &RepoRow, runs: &[Uuid]) -> Result<()> {
    let _exclusive = s.backups.exclusive(r.id).context("This device is backing up right now. Try again when it's done.")?;
    // Looked up again, because an admin may have just protected one.
    let mut found = vec![];
    for run in runs {
        found.extend(s.db.backup_run(r.id, *run)?.filter(|b| !b.protected));
    }
    let mut ids: Vec<String> = found.iter().flat_map(|b| &b.parts).map(|p| p.id.clone()).collect();
    // An earlier attempt may have got part of the way.
    ids.retain(|i| s.db.has_backup_file(r.id, Kind::Snapshot, i).unwrap_or(true));
    with_repo(s, r, move |repo| repo.remove(&ids)).await?;
    for run in found {
        s.db.lock().execute("DELETE FROM backup_runs WHERE repo_id = ? AND id = ?", [r.id.to_string(), run.id.to_string()])?;
    }
    Ok(())
}

/// Check a repository, downloading `percent` of its data.
pub async fn verify(s: &AppState, r: &RepoRow, percent: u8) -> Result<()> {
    let _exclusive = s.backups.exclusive(r.id).context("This device is backing up right now. Try again when it's done.")?;
    let res = with_repo(s, r, move |repo| repo.verify(percent)).await;
    let msg = res.as_ref().err().map(|e| format!("{e:#}")).unwrap_or_default();
    s.db.lock().execute(
        "UPDATE backup_repos SET verified_at = ?, verify_error = ? WHERE id = ?",
        params![Utc::now().to_rfc3339(), msg, r.id.to_string()],
    )?;
    if !msg.is_empty() && msg != r.verify_error {
        s.db.audit("Endpoint backup", "endpoint_backup.verify_failed", &r.hostname, &msg);
    }
    res
}

/// Snapshots from runs that failed half way, which nothing lists or expires.
fn orphans(s: &AppState, r: &RepoRow, runs: &[RunRow]) -> Result<Vec<String>> {
    let known: HashSet<&str> = runs.iter().flat_map(|r| &r.parts).map(|p| p.id.as_str()).collect();
    let c = s.db.lock();
    let mut st = c.prepare("SELECT name, at FROM backup_blobs WHERE repo_id = ? AND kind = 'snapshots'")?;
    let all = st
        .query_map([r.id.to_string()], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let old = Utc::now() - ORPHAN;
    Ok(all.into_iter().filter(|(n, at)| !known.contains(n.as_str()) && time(at).is_some_and(|t| t < old)).map(|x| x.0).collect())
}

/// Once a minute: apply retention, verify, and notice backups that never came.
pub async fn maintain(s: &AppState) {
    if let Err(e) = late(s) {
        tracing::warn!("late device backups: {e:#}");
    }
    for r in s.db.backup_repos().unwrap_or_default() {
        maintain_repo(s, &r).await;
    }
}

/// Skipped while a device or another cleanup is using the repository; the
/// next minute gets it.
pub async fn maintain_repo(s: &AppState, r: &RepoRow) {
    if s.backups.busy(r.id) {
        return;
    }
    // What a device sent before it disappeared, so it needn't send it again.
    if let Err(e) = commit(s, r).await {
        tracing::debug!("saving the backups of {}: {e:#}", r.hostname);
    }
    if let Err(e) = tidy(s, r).await {
        tracing::warn!("maintenance of the backups of {}: {e:#}", r.hostname);
    }
}

async fn tidy(s: &AppState, r: &RepoRow) -> Result<()> {
    let jobs = s.db.backup_jobs()?;
    let runs = s.db.backup_runs(Some(r.id))?;
    let mut gone = vec![];
    for j in &jobs {
        let of_job: Vec<RunRow> = runs.iter().filter(|x| x.job_id == j.id).cloned().collect();
        gone.extend(expired(&j.keep, &of_job));
    }
    if !gone.is_empty() {
        delete_runs(s, r, &gone).await?;
        s.db.audit("Endpoint backup", "endpoint_backup.pruned", &r.hostname, &format!("Removed {} old backup(s)", gone.len()));
    }
    let left = orphans(s, r, &runs)?;
    if !left.is_empty() {
        if let Some(_exclusive) = s.backups.exclusive(r.id) {
            with_repo(s, r, move |repo| repo.remove(&left)).await?;
        }
    }
    let due = r.verified_at.is_none_or(|t| Utc::now() - t > VERIFY_EVERY);
    // The first check waits until there is something worth checking.
    let settled = runs.iter().any(|x| Utc::now() - x.taken_at > chrono::Duration::hours(1));
    if due && settled {
        let _ = verify(s, r, VERIFY_PERCENT).await;
    }
    Ok(())
}

/// Alert once when a job's next run is a day overdue, which also covers
/// devices that are switched off or can't reach this server.
fn late(s: &AppState) -> Result<()> {
    let jobs = s.db.backup_jobs()?;
    for mut st in s.db.backup_statuses()? {
        let Some(job) = jobs.iter().find(|j| j.id == st.last.job_id && j.enabled) else { continue };
        let waiting = st.waiting_since.is_some_and(|t| Utc::now() - t > LATE);
        let overdue = waiting || st.last.next_run_at.is_some_and(|t| Utc::now() - t > LATE);
        if !overdue || st.late {
            continue;
        }
        let Some(r) = s.db.backup_repo(st.last.repo_id)? else { continue };
        // Retired devices don't back up any more.
        if s.db.get_endpoint(r.endpoint_id)?.is_none_or(|e| e.unenrolled_at.is_some()) {
            continue;
        }
        st.late = true;
        s.db.save_backup_status(&st)?;
        s.db.audit(
            "Endpoint backup",
            "endpoint_backup.missed",
            &format!("{} on {}", job.name, r.hostname),
            &if waiting {
                format!("Backups have waited on the device for over a day. {}. Last success: {}", st.last.message, when(st.last_success_at))
            } else {
                format!("No backup for over a day after it was due. Last success: {}", when(st.last_success_at))
            },
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn incomplete_backups_never_push_out_complete_ones() {
        let run = |days: i64, problem: &str| RunRow {
            id: Uuid::new_v4(),
            repo_id: Uuid::nil(),
            job_id: Uuid::nil(),
            job_name: String::new(),
            taken_at: Utc::now() - chrono::Duration::days(days),
            parts: vec![],
            protected: false,
            notes: String::new(),
            problem: problem.into(),
        };
        let runs = [run(1, "x"), run(2, "x"), run(3, ""), run(4, "x"), run(5, "")];
        let keep = Keep { last: 1, ..Default::default() };
        let gone = expired(&keep, &runs);
        let left: Vec<usize> = (0..5).filter(|i| !gone.contains(&runs[*i].id)).collect();
        assert_eq!(left, [0, 2]);
        assert!(expired(&Keep::default(), &runs).is_empty());
    }
}
