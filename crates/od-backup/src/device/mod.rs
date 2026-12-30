//! What a device does with its backup jobs: runs them on its own clock,
//! queues backups while the destination can't be reached, sends them when it
//! is back, and restores. Shared by the Endpoint Agents for computers and
//! for Android; [`Host`] is what differs between them.

mod restore;
mod store;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex, MutexGuard};
use std::time::Duration;

use anyhow::{Context, Result};
use bytes::Bytes;
use chrono::{DateTime, Utc};
use od_core::backup::{BackupPart, Content, DeviceJob, DeviceRepo, RestoreOptions, RunReport, RunState};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::private::private_dir;
use crate::{BlobStore, Repo};
use store::{NotNow, QueueStore, ServerStore};

/// A request that didn't work. No status: no server answered.
#[derive(Debug, Clone)]
pub struct Failure {
    pub status: Option<u16>,
    pub message: String,
}

impl std::fmt::Display for Failure {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

/// The device a [`Runner`] works on. Every call may block.
pub trait Host: Send + Sync + 'static {
    /// The agent's private folder.
    fn data_dir(&self) -> PathBuf;
    fn endpoint_id(&self) -> String;
    fn hostname(&self) -> String;
    /// A request to the Management Server with a raw body.
    fn call(&self, method: &str, path: &str, body: Option<Bytes>) -> Result<Bytes, Failure>;
    /// A POST with a JSON body.
    fn post(&self, path: &str, body: &serde_json::Value) -> Result<(), Failure>;
    /// Everything a job covers here. `problems` are parts that can't be
    /// backed up: the rest still is, but the run counts as failed.
    fn items(&self, job: &DeviceJob, problems: &mut Vec<String>) -> Vec<Item>;
    /// Who has a home folder here.
    fn people(&self) -> Vec<Person>;
    /// Install what the list in a backup names. Returns what happened.
    fn install_apps(&self, list: &str, test: bool) -> String;
}

/// One snapshot to take.
#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    pub content: Content,
    /// Which VM, container or database server. Empty when there is one.
    pub name: String,
    pub from: From,
}

#[derive(Debug, Clone, PartialEq)]
pub enum From {
    Paths { paths: Vec<PathBuf>, exclude: Vec<String> },
    Command { argv: Vec<String>, file_name: String },
}

/// A person's account and home folder.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Person {
    pub name: String,
    pub full_name: String,
    pub home: PathBuf,
}

/// Everything about backups that the agent keeps. It holds repository
/// passwords, so only the agent and administrators can open it.
fn home(data_dir: &Path) -> PathBuf {
    data_dir.join(HOME)
}
const HOME: &str = "backups";

/// Lists written just before a backup (accounts, apps, container settings).
pub fn notes_dir(data_dir: &Path) -> PathBuf {
    home(data_dir).join(NOTES)
}
const NOTES: &str = "backup-notes";

fn state_file(data_dir: &Path) -> PathBuf {
    home(data_dir).join("state.json")
}

/// Folders of the agent that a backup must not contain: the backups waiting
/// in the queue would end up inside themselves.
pub fn own_folders(data_dir: &Path) -> [PathBuf; 2] {
    [home(data_dir).join("queue"), home(data_dir).join("cache")]
}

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
    /// Jobs that are running, and how often they were started. Still here
    /// after a restart means that the run was cut short.
    running: BTreeMap<Uuid, u32>,
    /// Results the server hasn't confirmed yet.
    unsent: Vec<RunReport>,
    /// Runs waiting in the queue, by repository.
    waiting: BTreeMap<Uuid, Vec<RunReport>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn load(p: &Path) -> Saved {
    // Jobs run commands, so a file that someone else could have written
    // must not be read.
    if let Err(e) = p.parent().context("no folder").and_then(private_dir) {
        tracing::error!("the folder for backups can't be protected: {e:#}");
        return Saved::default();
    }
    match std::fs::read(p) {
        Ok(raw) => serde_json::from_slice(&raw).unwrap_or_else(|e| {
            tracing::warn!("backup state is unreadable, starting over: {e}");
            Saved::default()
        }),
        Err(_) => Saved::default(),
    }
}

fn store_state(p: &Path, s: &Saved) -> Result<()> {
    use std::io::Write;
    private_dir(p.parent().context("no folder")?)?;
    let tmp = p.with_extension("json.tmp");
    let _ = std::fs::remove_file(&tmp);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(&tmp)?.write_all(&serde_json::to_vec_pretty(s)?)?;
    std::fs::rename(&tmp, p)?;
    Ok(())
}

pub struct Runner {
    host: Arc<dyn Host>,
    saved: Mutex<Saved>,
    busy: AtomicU32,
}

struct Working<'a>(&'a AtomicU32);
impl<'a> Working<'a> {
    fn start(n: &'a AtomicU32) -> Working<'a> {
        n.fetch_add(1, Ordering::SeqCst);
        Working(n)
    }
}
impl Drop for Working<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Spreads devices with the same schedule over a few minutes.
fn spread(endpoint: &str) -> chrono::Duration {
    let sum = endpoint.bytes().fold(0u32, |a, b| a.wrapping_mul(31).wrapping_add(b as u32));
    chrono::Duration::seconds((sum % 300) as i64)
}

/// A run that keeps getting cut short waits for its next scheduled time.
const MAX_TRIES: u32 = 3;

/// The first job that should run now.
fn due(s: &Saved, spread: chrono::Duration, now: DateTime<Utc>) -> Option<DeviceJob> {
    s.jobs
        .iter()
        .find(|j| {
            s.running.get(&j.id).is_some_and(|n| *n < MAX_TRIES)
                || j.run_now > s.now_done.get(&j.id).copied().unwrap_or(0)
                || s.started.get(&j.id).and_then(|t| j.schedule.next_after(*t)).is_some_and(|t| t + spread <= now)
        })
        .cloned()
}

fn cache(dir: &Path) -> PathBuf {
    home(dir).join("cache")
}

fn queue_dir(dir: &Path, repo: Uuid) -> PathBuf {
    home(dir).join("queue").join(repo.to_string())
}

/// Keeps the repository reserved during long stretches without traffic.
struct Lease {
    host: Arc<dyn Host>,
    repo: Uuid,
    _stop: mpsc::Sender<()>,
}

impl Lease {
    fn take(host: &Arc<dyn Host>, repo: Uuid) -> Result<Lease, NotNow> {
        store::lease(&**host, repo)?;
        let (stop, stopped) = mpsc::channel::<()>();
        let h = host.clone();
        std::thread::spawn(move || {
            while stopped.recv_timeout(Duration::from_secs(300)) == Err(mpsc::RecvTimeoutError::Timeout) {
                let _ = store::lease(&*h, repo);
            }
        });
        Ok(Lease { host: host.clone(), repo, _stop: stop })
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        store::release(&*self.host, self.repo);
    }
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
fn take(repo: &Repo, host: &str, run: Uuid, items: &[Item], problems: &mut Vec<String>, stop: impl Fn() -> bool) -> Vec<BackupPart> {
    let mut parts = vec![];
    for i in items {
        let src = match &i.from {
            From::Paths { paths, exclude } => crate::Source::Paths { paths, exclude },
            From::Command { argv, file_name } => crate::Source::Command { argv, file_name },
        };
        match repo.backup(host, &tag(run, i.content, &i.name), &src) {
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

enum Sent {
    Done(Vec<BackupPart>, Vec<String>),
    /// The destination can't be reached.
    Down(String),
}

impl Runner {
    pub fn new(host: Arc<dyn Host>) -> Runner {
        let saved = load(&state_file(&host.data_dir()));
        Runner { host, saved: Mutex::new(saved), busy: AtomicU32::new(0) }
    }

    fn with_saved<T>(&self, f: impl FnOnce(&mut Saved) -> T) -> T {
        let mut s = lock(&self.saved);
        let out = f(&mut s);
        if let Err(e) = store_state(&state_file(&self.host.data_dir()), &s) {
            tracing::warn!("saving the backup state: {e:#}");
        }
        out
    }

    /// A backup or restore is running.
    pub fn busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst) > 0
    }

    /// The jobs from a check-in. Tells whether they changed.
    pub fn set_jobs(&self, jobs: &[DeviceJob]) -> bool {
        let same = serde_json::to_string(jobs).ok() == serde_json::to_string(&lock(&self.saved).jobs).ok();
        if same {
            return false;
        }
        self.with_saved(|s| {
            s.jobs = jobs.to_vec();
            for j in jobs {
                // A new job first runs at its next scheduled time.
                s.started.entry(j.id).or_insert_with(Utc::now);
            }
            s.started.retain(|id, _| jobs.iter().any(|j| j.id == *id));
            s.now_done.retain(|id, _| jobs.iter().any(|j| j.id == *id));
            s.running.retain(|id, _| jobs.iter().any(|j| j.id == *id));
        });
        true
    }

    /// Whether [`Runner::pass`] has anything to do.
    pub fn pending(&self) -> bool {
        let s = lock(&self.saved);
        !s.unsent.is_empty() || !s.waiting.is_empty() || due(&s, spread(&self.host.endpoint_id()), Utc::now()).is_some()
    }

    /// Do everything that is due. Call this every minute or so.
    pub fn pass(&self) {
        if !self.pending() {
            return;
        }
        self.send_unsent();
        self.flush();
        let spread = spread(&self.host.endpoint_id());
        loop {
            let Some(job) = due(&lock(&self.saved), spread, Utc::now()) else { return };
            self.with_saved(|s| {
                s.started.insert(job.id, Utc::now());
                s.now_done.insert(job.id, job.run_now);
                *s.running.entry(job.id).or_default() += 1;
            });
            self.run(&job);
            self.with_saved(|s| s.running.remove(&job.id));
        }
    }

    /// Put a backup back. Returns what happened.
    pub fn restore(&self, repo: Uuid, parts: &[BackupPart], path: &str, options: &RestoreOptions) -> Result<String> {
        let _working = Working::start(&self.busy);
        let password = self.key(repo).map_err(|e| anyhow::anyhow!("{e}"))?;
        let _lease = Lease::take(&self.host, repo)?;
        let st = ServerStore::new(self.host.clone(), repo, "the backup repository");
        let repo = Repo::open(Arc::new(st), &password, Some(&cache(&self.host.data_dir())))?;
        restore::restore(&*self.host, &repo, parts, path, options)
    }

    fn report_now(&self, r: &RunReport) -> Result<(), Failure> {
        self.host.post("/agent/backups/report", &serde_json::to_value(r).unwrap_or_default())
    }

    /// Tell the server how a run is going. Results are kept until it has them.
    fn report(&self, r: RunReport) {
        if let Err(e) = self.report_now(&r) {
            tracing::debug!("backup report: {e}");
            if r.state != RunState::Running {
                self.with_saved(|s| s.unsent.push(r));
            }
        }
    }

    fn send_unsent(&self) {
        let list = lock(&self.saved).unsent.clone();
        for r in list {
            match self.report_now(&r) {
                Ok(()) => {}
                // Refused for good, e.g. the backups of this device were deleted.
                Err(e) if e.status.is_some_and(|s| (400..500).contains(&s) && s != 409 && s != 401) => {
                    tracing::warn!("the server refused a backup result: {e}")
                }
                Err(_) => return,
            }
            self.with_saved(|s| s.unsent.retain(|x| !(x.run_id == r.run_id && x.repo_id == r.repo_id && x.state == r.state)));
        }
    }

    fn run(&self, job: &DeviceJob) {
        let _working = Working::start(&self.busy);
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
            self.report(of(r, *id, RunState::Running, String::new(), vec![]));
        }
        let mut missing = vec![];
        let items = self.host.items(job, &mut missing);
        if items.is_empty() && missing.is_empty() {
            missing.push("There is nothing on this device that this job backs up".into());
        }
        for (r, id) in job.repos.iter().zip(ids) {
            let res = if items.is_empty() { Ok(Sent::Done(vec![], vec![])) } else { self.send(r, id, &items) };
            let rep = match res {
                Ok(Sent::Done(parts, mut problems)) => {
                    problems.extend(missing.iter().cloned());
                    result(&of, r, id, parts, problems)
                }
                Ok(Sent::Down(why)) => {
                    tracing::info!("backup \"{}\": {} can't be reached ({why}); queueing", job.name, r.destination);
                    match self.enqueue(r, id, &items) {
                        Ok((parts, mut problems)) if !parts.is_empty() => {
                            problems.extend(missing.iter().cloned());
                            let wait = result(&of, r, id, parts, problems);
                            self.with_saved(|s| s.waiting.entry(r.id).or_default().push(wait));
                            of(r, id, RunState::Queued, format!("Waiting on the device: {why}"), vec![])
                        }
                        Ok((_, problems)) => of(r, id, RunState::Failed, format!("{why}. {}", problems.join(". ")), vec![]),
                        Err(e) => of(r, id, RunState::Failed, format!("{why}. {e:#}"), vec![]),
                    }
                }
                Err(e) => of(r, id, RunState::Failed, format!("{e:#}"), vec![]),
            };
            tracing::info!("backup \"{}\" to {}: {:?} {}", job.name, r.destination, rep.state, rep.message);
            self.report(rep);
        }
        let _ = std::fs::remove_dir_all(notes_dir(&self.host.data_dir()));
    }

    /// Back up straight to the destination.
    fn send(&self, r: &DeviceRepo, run: Uuid, items: &[Item]) -> Result<Sent> {
        let _lease = match Lease::take(&self.host, r.id) {
            Ok(l) => l,
            Err(NotNow::Offline(e)) => return Ok(Sent::Down(e)),
            Err(NotNow::Refused(e)) => anyhow::bail!("{e}"),
        };
        let st = ServerStore::new(self.host.clone(), r.id, &r.destination);
        let down = st.down();
        let mut problems = vec![];
        let res = open_remote(&self.host.data_dir(), r, Arc::new(st))
            .map(|repo| take(&repo, &self.host.hostname(), run, items, &mut problems, || lock(&down).is_some()));
        let gone = lock(&down).take();
        match gone {
            Some(why) => Ok(Sent::Down(why)),
            None => Ok(Sent::Done(res?, problems)),
        }
    }

    fn enqueue(&self, r: &DeviceRepo, run: Uuid, items: &[Item]) -> Result<(Vec<BackupPart>, Vec<String>)> {
        let dir = queue_dir(&self.host.data_dir(), r.id);
        private_dir(&dir)?;
        let repo = Repo::open_or_create(Arc::new(QueueStore::new(dir)), &r.password, None)?;
        let mut problems = vec![];
        let parts = take(&repo, &self.host.hostname(), run, items, &mut problems, || false);
        Ok((parts, problems))
    }

    /// Send what is waiting in the queue.
    fn flush(&self) {
        let (waiting, jobs) = {
            let s = lock(&self.saved);
            (s.waiting.clone(), s.jobs.clone())
        };
        for (id, runs) in waiting {
            let _working = Working::start(&self.busy);
            // The job may be gone or point elsewhere by now, so fall back to
            // the server for the password.
            let known = jobs.iter().flat_map(|j| &j.repos).find(|r| r.id == id).cloned();
            let repo = match known {
                Some(r) => r,
                None => match self.key(id) {
                    Ok(password) => DeviceRepo { id, destination: "the backup repository".into(), password },
                    Err(e) => {
                        if e.status == Some(404) {
                            tracing::warn!("queued backups dropped: the server no longer keeps backups of this device there");
                            let _ = std::fs::remove_dir_all(queue_dir(&self.host.data_dir(), id));
                            self.with_saved(|s| s.waiting.remove(&id));
                        }
                        continue;
                    }
                },
            };
            match self.catch_up(&repo, runs) {
                Ok(done) => {
                    self.with_saved(|s| s.waiting.remove(&id));
                    done.into_iter().for_each(|r| self.report(r));
                }
                Err(e) => tracing::info!("queued backups for {} are still waiting: {e:#}", repo.destination),
            }
        }
    }

    fn key(&self, repo: Uuid) -> Result<String, Failure> {
        let raw = self.host.call("GET", &format!("/agent/backups/repos/{repo}/key"), None)?;
        let v: serde_json::Value = serde_json::from_slice(&raw).unwrap_or_default();
        Ok(v["password"].as_str().unwrap_or_default().to_string())
    }

    /// Copy the queue to the destination, then empty it.
    fn catch_up(&self, r: &DeviceRepo, mut runs: Vec<RunReport>) -> Result<Vec<RunReport>> {
        let _lease = Lease::take(&self.host, r.id)?;
        let home = self.host.data_dir();
        let dir = queue_dir(&home, r.id);
        let queue = Repo::open(Arc::new(QueueStore::new(dir.clone())), &r.password, None)?;
        let remote = open_remote(&home, r, Arc::new(ServerStore::new(self.host.clone(), r.id, &r.destination)))?;
        queue.copy_to(&remote)?;
        let arrived = remote.list()?;
        for run in &mut runs {
            for p in &mut run.parts {
                // Copies get their own ids.
                let tags = tag(run.run_id, p.content, &p.item);
                let b = arrived.iter().find(|b| tags.iter().all(|t| b.tags.contains(t)));
                p.id = b.context("a queued backup didn't arrive")?.id.clone();
            }
        }
        std::fs::remove_dir_all(&dir).with_context(|| format!("empty {}", dir.display()))?;
        private_dir(&dir)?;
        remote.create_like(Arc::new(QueueStore::new(dir)))?;
        Ok(runs)
    }
}

/// The destination's repository, plus an empty queue that matches it: only
/// then do queued backups share data with those already there.
fn open_remote(home: &Path, r: &DeviceRepo, st: Arc<dyn BlobStore>) -> Result<Repo> {
    let dir = queue_dir(home, r.id);
    private_dir(&dir)?;
    let queue = Arc::new(QueueStore::new(dir));
    if Repo::exists(&*st)? {
        let repo = Repo::open(st, &r.password, Some(&cache(home)))?;
        if !Repo::exists(&*queue)? {
            repo.create_like(queue)?;
        }
        return Ok(repo);
    }
    // The device queued backups before it ever reached the destination.
    if Repo::exists(&*queue)? {
        return Repo::open(queue, &r.password, None)?.create_like(st);
    }
    let repo = Repo::create(st, &r.password, Some(&cache(home)))?;
    repo.create_like(queue)?;
    Ok(repo)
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
            drives: Default::default(),
            exclude: vec![],
            command: String::new(),
            guests: Default::default(),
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
    fn a_run_cut_short_by_a_restart_starts_again() {
        let j = job(0);
        let (id, now) = (j.id, Utc::now());
        let mut s = Saved { jobs: vec![j], ..Default::default() };
        s.started.insert(id, now);
        s.running.insert(id, 1);
        assert!(due(&s, chrono::Duration::zero(), now).is_some());
        s.running.insert(id, MAX_TRIES);
        assert!(due(&s, chrono::Duration::zero(), now).is_none());
    }

    #[test]
    fn devices_are_spread_but_not_far() {
        let a = spread("a-device");
        assert_eq!(a, spread("a-device"));
        assert!(a < chrono::Duration::minutes(5));
    }
}
