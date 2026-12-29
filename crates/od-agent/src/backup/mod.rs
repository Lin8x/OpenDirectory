//! Device backups: runs the jobs this device gets from the Management Server,
//! on this device's clock. While the destination can't be reached, backups
//! wait in a queue on the device and are sent when it is back.

mod restore;
mod sources;
mod store;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use od_backup::{BlobStore, Repo};
use od_client::Client;
use od_core::backup::{BackupPart, Content, DeviceJob, DeviceRepo, RunReport, RunState};
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;
use uuid::Uuid;

pub use restore::restore;
use store::{NotNow, QueueStore, ServerStore};

use crate::state::data_dir;

/// Kept on disk, so backups go on while the server is away and after a
/// restart. Holds repository passwords, like the agent's own state file.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    jobs: Vec<DeviceJob>,
    /// For each job: when it last started (or first appeared).
    started: BTreeMap<Uuid, DateTime<Utc>>,
    /// For each job: the "Back up now" presses already handled.
    now_done: BTreeMap<Uuid, u32>,
    /// Results the server hasn't confirmed yet.
    unsent: Vec<RunReport>,
    /// Runs waiting in the queue, by repository.
    waiting: BTreeMap<Uuid, Vec<RunReport>>,
}

static SAVED: Mutex<Option<Saved>> = Mutex::new(None);
static CLIENT: Mutex<Option<Client>> = Mutex::new(None);
static WAKE: Notify = Notify::const_new();
static BUSY: AtomicU32 = AtomicU32::new(0);

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn saved_path() -> PathBuf {
    data_dir().join("backups.json")
}

fn load() -> Saved {
    match std::fs::read(saved_path()) {
        Ok(raw) => serde_json::from_slice(&raw).unwrap_or_else(|e| {
            tracing::warn!("backup state is unreadable, starting over: {e}");
            Saved::default()
        }),
        Err(_) => Saved::default(),
    }
}

fn store(s: &Saved) -> Result<()> {
    use std::io::Write;
    let p = saved_path();
    std::fs::create_dir_all(data_dir())?;
    let tmp = p.with_extension("json.tmp");
    let _ = std::fs::remove_file(&tmp);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(&tmp)?.write_all(&serde_json::to_vec_pretty(s)?)?;
    std::fs::rename(&tmp, &p)?;
    Ok(())
}

fn with_saved<T>(f: impl FnOnce(&mut Saved) -> T) -> T {
    let mut g = lock(&SAVED);
    let s = g.get_or_insert_with(load);
    let out = f(s);
    if let Err(e) = store(s) {
        tracing::warn!("saving the backup state: {e:#}");
    }
    out
}

/// A backup or restore is running.
pub fn busy() -> bool {
    BUSY.load(Ordering::SeqCst) > 0
}

struct Working;
impl Working {
    fn start() -> Working {
        BUSY.fetch_add(1, Ordering::SeqCst);
        Working
    }
}
impl Drop for Working {
    fn drop(&mut self) {
        BUSY.fetch_sub(1, Ordering::SeqCst);
    }
}

fn client() -> Result<Client> {
    lock(&CLIENT).clone().context("the agent is still starting")
}

pub fn set_jobs(jobs: &[DeviceJob]) {
    let changed = with_saved(|s| {
        let new = serde_json::to_string(jobs).ok();
        let changed = new != serde_json::to_string(&s.jobs).ok();
        s.jobs = jobs.to_vec();
        for j in jobs {
            // A new job first runs at its next scheduled time.
            s.started.entry(j.id).or_insert_with(Utc::now);
        }
        s.started.retain(|id, _| jobs.iter().any(|j| j.id == *id));
        s.now_done.retain(|id, _| jobs.iter().any(|j| j.id == *id));
        changed
    });
    if changed {
        WAKE.notify_one();
    }
}

/// Spreads devices with the same schedule over a few minutes.
fn spread(endpoint: &str) -> chrono::Duration {
    let sum = endpoint.bytes().fold(0u32, |a, b| a.wrapping_mul(31).wrapping_add(b as u32));
    chrono::Duration::seconds((sum % 300) as i64)
}

/// The first job that should run now.
fn due(s: &Saved, spread: chrono::Duration, now: DateTime<Utc>) -> Option<DeviceJob> {
    s.jobs
        .iter()
        .find(|j| {
            j.run_now > s.now_done.get(&j.id).copied().unwrap_or(0)
                || s.started.get(&j.id).and_then(|t| j.schedule.next_after(*t)).is_some_and(|t| t + spread <= now)
        })
        .cloned()
}

pub fn start(client: Client, endpoint_id: String) {
    *lock(&CLIENT) = Some(client.clone());
    let spread = spread(&endpoint_id);
    tokio::spawn(async move {
        loop {
            send_unsent(&client).await;
            flush(&client).await;
            while let Some(job) = with_saved(|s| {
                let j = due(s, spread, Utc::now())?;
                s.started.insert(j.id, Utc::now());
                s.now_done.insert(j.id, j.run_now);
                Some(j)
            }) {
                run(&client, &job).await;
            }
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(60)) => {}
                _ = WAKE.notified() => {}
            }
        }
    });
}

async fn post(client: &Client, r: &RunReport) -> Result<(), od_client::ApiError> {
    let body = serde_json::to_value(r).unwrap_or_default();
    client.request(reqwest::Method::POST, "/agent/backups/report", Some(&body)).await.map(|_| ())
}

/// Tell the server how a run is going. Results are kept until it has them.
async fn report(client: &Client, r: RunReport) {
    if let Err(e) = post(client, &r).await {
        tracing::debug!("backup report: {e}");
        if r.state != RunState::Running {
            with_saved(|s| s.unsent.push(r));
        }
    }
}

async fn send_unsent(client: &Client) {
    for r in with_saved(|s| s.unsent.clone()) {
        match post(client, &r).await {
            Ok(()) => {}
            // Refused for good, e.g. the backups of this device were deleted.
            Err(e) if e.status.is_some_and(|s| s.is_client_error() && s.as_u16() != 409 && s.as_u16() != 401) => {
                tracing::warn!("the server refused a backup result: {e}")
            }
            Err(_) => return,
        }
        with_saved(|s| s.unsent.retain(|x| !(x.run_id == r.run_id && x.repo_id == r.repo_id && x.state == r.state)));
    }
}

fn cache() -> PathBuf {
    data_dir().join("backup-cache")
}

fn queue_dir(repo: Uuid) -> PathBuf {
    data_dir().join("backup-queue").join(repo.to_string())
}

/// Keeps the repository reserved during long stretches without traffic.
struct Lease {
    client: Client,
    repo: Uuid,
    task: tokio::task::JoinHandle<()>,
}

impl Lease {
    async fn take(client: &Client, repo: Uuid) -> Result<Lease, NotNow> {
        store::lease(client, repo).await?;
        let c = client.clone();
        let task = tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(300)).await;
                let _ = store::lease(&c, repo).await;
            }
        });
        Ok(Lease { client: client.clone(), repo, task })
    }

    async fn release(self) {
        self.task.abort();
        store::release(&self.client, self.repo).await;
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tokio::task::spawn_blocking(f).await.context("the backup engine stopped unexpectedly")?
}

fn tag(run: Uuid, content: Content, item: &str) -> Vec<String> {
    let c = serde_json::to_value(content).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default();
    // Commas separate tags.
    let mut t = vec![format!("run:{run}"), format!("content:{c}")];
    if !item.is_empty() {
        t.push(format!("item:{}", item.replace(',', " ")));
    }
    t
}

/// Take every item into `repo`. One that fails doesn't stop the others.
fn take(repo: &Repo, run: Uuid, items: &[sources::Item], problems: &mut Vec<String>, stop: impl Fn() -> bool) -> Vec<BackupPart> {
    let host = sysinfo::System::host_name().unwrap_or_default();
    let mut parts = vec![];
    for i in items {
        let src = match &i.from {
            sources::From::Paths { paths, exclude } => od_backup::Source::Paths { paths, exclude },
            sources::From::Command { argv, file_name } => od_backup::Source::Command { argv, file_name },
        };
        match repo.backup(&host, &tag(run, i.content, &i.name), &src) {
            Ok(b) => parts.push(BackupPart {
                id: b.id,
                content: i.content,
                item: i.name.clone(),
                taken_at: b.taken_at,
                total_bytes: b.total_bytes,
                added_bytes: b.added_bytes,
                files: b.files,
                unreadable: b.unreadable,
            }),
            Err(e) => {
                let which = if i.name.is_empty() { String::new() } else { format!("{}: ", i.name) };
                problems.push(format!("{which}{e:#}"));
            }
        }
        if stop() {
            break;
        }
    }
    parts
}

enum Sent {
    Done(Vec<BackupPart>, Vec<String>),
    /// The destination can't be reached.
    Down(String),
}

async fn run(client: &Client, job: &DeviceJob) {
    let _working = Working::start();
    let started_at = Utc::now();
    let next_run_at = job.schedule.next_after(started_at);
    tracing::info!("backup \"{}\" started", job.name);
    let of = |repo: &DeviceRepo, run_id, state, message: String, parts| RunReport {
        run_id,
        job_id: job.id,
        repo_id: repo.id,
        state,
        started_at,
        message,
        parts,
        next_run_at,
    };
    let ids: Vec<Uuid> = job.repos.iter().map(|_| Uuid::new_v4()).collect();
    for (r, id) in job.repos.iter().zip(&ids) {
        report(client, of(r, *id, RunState::Running, String::new(), vec![])).await;
    }
    let mut missing = vec![];
    let items = sources::items(job, &mut missing).await;
    if items.is_empty() && missing.is_empty() {
        missing.push("There is nothing on this device that this job backs up".into());
    }
    for (r, id) in job.repos.iter().zip(ids) {
        let res = match items.is_empty() {
            true => Ok(Sent::Done(vec![], vec![])),
            false => send(client, r, id, &items).await,
        };
        let rep = match res {
            Ok(Sent::Done(parts, mut problems)) => {
                problems.extend(missing.iter().cloned());
                result(&of, r, id, parts, problems)
            }
            Ok(Sent::Down(why)) => {
                tracing::info!("backup \"{}\": {} can't be reached ({why}); queueing", job.name, r.destination);
                match enqueue(r, id, &items).await {
                    Ok((parts, mut problems)) if !parts.is_empty() => {
                        problems.extend(missing.iter().cloned());
                        let wait = result(&of, r, id, parts, problems);
                        with_saved(|s| s.waiting.entry(r.id).or_default().push(wait));
                        of(r, id, RunState::Queued, format!("Waiting on the device: {why}"), vec![])
                    }
                    Ok((_, problems)) => of(r, id, RunState::Failed, format!("{why}. {}", problems.join(". ")), vec![]),
                    Err(e) => of(r, id, RunState::Failed, format!("{why}. {e:#}"), vec![]),
                }
            }
            Err(e) => of(r, id, RunState::Failed, format!("{e:#}"), vec![]),
        };
        tracing::info!("backup \"{}\" to {}: {:?} {}", job.name, r.destination, rep.state, rep.message);
        report(client, rep).await;
    }
    let _ = std::fs::remove_dir_all(sources::notes_dir());
}

/// What to report when everything that could be taken has been. With a part
/// missing the run failed, so somebody looks at it.
fn result(
    of: &impl Fn(&DeviceRepo, Uuid, RunState, String, Vec<BackupPart>) -> RunReport,
    r: &DeviceRepo,
    id: Uuid,
    parts: Vec<BackupPart>,
    problems: Vec<String>,
) -> RunReport {
    if !problems.is_empty() {
        let kept = if parts.is_empty() { "" } else { " (the rest was backed up)" };
        return of(r, id, RunState::Failed, format!("{}{kept}", problems.join(". ")), parts);
    }
    let skipped: u64 = parts.iter().map(|p| p.unreadable).sum();
    let msg =
        if skipped > 0 { format!("{skipped} file(s) couldn't be read, for example because an app had them locked") } else { String::new() };
    of(r, id, RunState::Done, msg, parts)
}

/// Back up straight to the destination.
async fn send(client: &Client, r: &DeviceRepo, run: Uuid, items: &[sources::Item]) -> Result<Sent> {
    let lease = match Lease::take(client, r.id).await {
        Ok(l) => l,
        Err(NotNow::Offline(e)) => return Ok(Sent::Down(e)),
        Err(NotNow::Refused(e)) => anyhow::bail!("{e}"),
    };
    let st = ServerStore::new(client.clone(), r.id, &r.destination);
    let down = st.down();
    let (r2, items, d2) = (r.clone(), items.to_vec(), down.clone());
    let res = blocking(move || {
        let repo = open_remote(&r2, Arc::new(st))?;
        let mut problems = vec![];
        let parts = take(&repo, run, &items, &mut problems, || lock(&d2).is_some());
        Ok(Sent::Done(parts, problems))
    })
    .await;
    lease.release().await;
    let gone = lock(&down).take();
    match gone {
        Some(why) => Ok(Sent::Down(why)),
        None => res,
    }
}

/// The destination's repository, plus an empty queue that matches it: only
/// then do queued backups share data with those already there.
fn open_remote(r: &DeviceRepo, st: Arc<dyn BlobStore>) -> Result<Repo> {
    let dir = queue_dir(r.id);
    private_dir(&dir)?;
    let queue = Arc::new(QueueStore::new(dir));
    if Repo::exists(&*st)? {
        let repo = Repo::open(st, &r.password, Some(&cache()))?;
        if !Repo::exists(&*queue)? {
            repo.create_like(queue)?;
        }
        return Ok(repo);
    }
    // The device queued backups before it ever reached the destination.
    if Repo::exists(&*queue)? {
        return Repo::open(queue, &r.password, None)?.create_like(st);
    }
    let repo = Repo::create(st, &r.password, Some(&cache()))?;
    repo.create_like(queue)?;
    Ok(repo)
}

async fn enqueue(r: &DeviceRepo, run: Uuid, items: &[sources::Item]) -> Result<(Vec<BackupPart>, Vec<String>)> {
    let (r, items) = (r.clone(), items.to_vec());
    blocking(move || {
        let dir = queue_dir(r.id);
        private_dir(&dir)?;
        let repo = Repo::open_or_create(Arc::new(QueueStore::new(dir)), &r.password, None)?;
        let mut problems = vec![];
        let parts = take(&repo, run, &items, &mut problems, || false);
        Ok((parts, problems))
    })
    .await
}

pub(crate) fn private_dir(dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dir).with_context(|| format!("create {}", dir.display()))?;
    #[cfg(unix)]
    std::fs::set_permissions(dir, std::os::unix::fs::PermissionsExt::from_mode(0o700))?;
    Ok(())
}

/// Send what is waiting in the queue.
async fn flush(client: &Client) {
    let (waiting, jobs) = with_saved(|s| (s.waiting.clone(), s.jobs.clone()));
    for (id, runs) in waiting {
        let _working = Working::start();
        // The job may be gone or point elsewhere by now, so fall back to the
        // server for the password.
        let known = jobs.iter().flat_map(|j| &j.repos).find(|r| r.id == id).cloned();
        let repo = match known {
            Some(r) => r,
            None => match key(client, id).await {
                Ok(password) => DeviceRepo { id, destination: "the backup destination".into(), password },
                Err(e) => {
                    if e.status.is_some_and(|s| s.as_u16() == 404) {
                        tracing::warn!("queued backups dropped: the server no longer keeps backups of this device there");
                        let _ = std::fs::remove_dir_all(queue_dir(id));
                        with_saved(|s| s.waiting.remove(&id));
                    }
                    continue;
                }
            },
        };
        match catch_up(client, &repo, runs).await {
            Ok(done) => {
                with_saved(|s| s.waiting.remove(&id));
                for r in done {
                    report(client, r).await;
                }
            }
            Err(e) => tracing::info!("queued backups for {} are still waiting: {e:#}", repo.destination),
        }
    }
}

async fn key(client: &Client, repo: Uuid) -> Result<String, od_client::ApiError> {
    let v = client.request(reqwest::Method::GET, &format!("/agent/backups/repos/{repo}/key"), None).await?;
    Ok(v["password"].as_str().unwrap_or_default().to_string())
}

/// Copy the queue to the destination, then empty it.
async fn catch_up(client: &Client, r: &DeviceRepo, mut runs: Vec<RunReport>) -> Result<Vec<RunReport>> {
    let lease = Lease::take(client, r.id).await.map_err(|e| match e {
        NotNow::Offline(e) | NotNow::Refused(e) => anyhow::anyhow!("{e}"),
    })?;
    let st = Arc::new(ServerStore::new(client.clone(), r.id, &r.destination));
    let r2 = r.clone();
    let arrived = blocking(move || {
        let queue = Repo::open(Arc::new(QueueStore::new(queue_dir(r2.id))), &r2.password, None)?;
        let remote = open_remote(&r2, st)?;
        queue.copy_to(&remote)?;
        let all = remote.list()?;
        let dir = queue_dir(r2.id);
        std::fs::remove_dir_all(&dir).with_context(|| format!("empty {}", dir.display()))?;
        private_dir(&dir)?;
        remote.create_like(Arc::new(QueueStore::new(dir)))?;
        Ok(all)
    })
    .await;
    lease.release().await;
    let arrived = arrived?;
    for run in &mut runs {
        for p in &mut run.parts {
            // Copies get their own ids.
            let tags = tag(run.run_id, p.content, &p.item);
            if let Some(b) = arrived.iter().find(|b| tags.iter().all(|t| b.tags.contains(t))) {
                p.id = b.id.clone();
            }
        }
    }
    Ok(runs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use od_core::schedule::{Frequency, Schedule};

    fn job(run_now: u32) -> DeviceJob {
        let schedule: Schedule = serde_json::from_value(serde_json::json!({"frequency":"hourly"})).unwrap();
        assert_eq!(schedule.frequency, Frequency::Hourly);
        DeviceJob {
            id: Uuid::new_v4(),
            name: "j".into(),
            contents: Default::default(),
            paths: vec![],
            exclude: vec![],
            command: String::new(),
            schedule,
            repos: vec![],
            run_now,
        }
    }

    #[test]
    fn missed_runs_happen_once_when_the_device_is_back() {
        let j = job(0);
        let id = j.id;
        let now = Utc::now();
        let mut s = Saved { jobs: vec![j], ..Default::default() };
        s.started.insert(id, now);
        assert!(due(&s, chrono::Duration::zero(), now).is_none());
        // Asleep for a day: one backup, not twenty-four.
        let later = now + chrono::Duration::days(1);
        assert!(due(&s, chrono::Duration::zero(), later).is_some());
        s.started.insert(id, later);
        assert!(due(&s, chrono::Duration::zero(), later).is_none());
    }

    #[test]
    fn back_up_now_runs_once() {
        let j = job(2);
        let (id, now) = (j.id, Utc::now());
        let mut s = Saved { jobs: vec![j], ..Default::default() };
        s.started.insert(id, now);
        s.now_done.insert(id, 1);
        assert!(due(&s, chrono::Duration::zero(), now).is_some());
        s.now_done.insert(id, 2);
        assert!(due(&s, chrono::Duration::zero(), now).is_none());
    }

    #[test]
    fn devices_are_spread_but_not_far() {
        let a = spread("a-device");
        assert_eq!(a, spread("a-device"));
        assert!(a < chrono::Duration::minutes(5));
    }
}
