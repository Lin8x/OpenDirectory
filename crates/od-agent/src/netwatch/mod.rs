//! Security Alerts on this endpoint: looks at the open TCP connections every
//! few seconds, compares them here, and reports only what stands out.
//! Off unless an admin turned Security Alerts on.

mod logons;
mod packets;
mod table;
mod watcher;

use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use od_core::netwatch::{NetworkFinding, Networks, Program, SavePackets, WatchConfig};
use packets::{Capture, Filter, Ring};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System, UpdateKind, Users};

use watcher::{Raw, Watcher};

const LOOK_EVERY: Duration = Duration::from_secs(if cfg!(target_os = "macos") { 30 } else { 10 });
const READ_LOG_EVERY: Duration = Duration::from_secs(60);
const ASK_EVERY: Duration = Duration::from_secs(300);
/// Programs that start listening this soon after the first look are taken as known.
const LEARN_MINUTES: i64 = 15;
/// Bigger programs aren't hashed.
const MAX_HASH_BYTES: u64 = 300 * 1024 * 1024;

/// Programs known to accept connections, kept between restarts.
#[derive(Default, Serialize, Deserialize)]
struct Known {
    learning_until: Option<DateTime<Utc>>,
    listeners: BTreeSet<String>,
}

fn known_file() -> PathBuf {
    crate::state::data_dir().join("network-watch.json")
}

struct Look {
    table: table::Reader,
    watcher: Watcher,
    /// Program of each process that has a connection.
    paths: HashMap<u32, String>,
    known: Known,
}

impl Look {
    fn new() -> Look {
        let known: Known = std::fs::read(known_file()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Look { table: Default::default(), watcher: Default::default(), paths: HashMap::new(), known }
    }

    /// One look at the connections. Blocking.
    fn run(&mut self, off: &BTreeSet<String>, nets: &Networks) -> anyhow::Result<Vec<NetworkFinding>> {
        let conns = self.table.read()?;
        let pids: HashSet<u32> = conns.iter().map(|c| c.pid).filter(|p| *p != 0).collect();
        self.paths.retain(|p, _| pids.contains(p));
        let new: Vec<Pid> = pids.iter().filter(|p| !self.paths.contains_key(p)).map(|p| Pid::from_u32(*p)).collect();
        if !new.is_empty() {
            let mut sys = System::new_with_specifics(RefreshKind::nothing());
            sys.refresh_processes_specifics(
                ProcessesToUpdate::Some(&new),
                true,
                ProcessRefreshKind::nothing().with_exe(UpdateKind::Always),
            );
            for p in new {
                if let Some(x) = sys.process(p) {
                    let path = x.exe().map(|e| e.to_string_lossy().into_owned()).filter(|e| !e.is_empty());
                    let path = path.unwrap_or_else(|| x.name().to_string_lossy().into_owned());
                    self.paths.insert(p.as_u32(), path.trim_end_matches(" (deleted)").to_string());
                }
            }
        }
        let now = Utc::now();
        let until = *self.known.learning_until.get_or_insert(now + chrono::Duration::minutes(LEARN_MINUTES));
        let before = self.known.listeners.len();
        let raw = self.watcher.look(now, &conns, &self.paths, nets, &mut self.known.listeners, now < until);
        if self.known.listeners.len() != before || !known_file().exists() {
            crate::util::write_file(&known_file(), &serde_json::to_string(&self.known)?)?;
        }
        Ok(raw.into_iter().filter(|r| !off.contains(r.detection)).map(finding).collect())
    }
}

fn finding(r: Raw) -> NetworkFinding {
    NetworkFinding {
        detection: r.detection.into(),
        program: describe(r.pid, r.path),
        remote: r.remote,
        port: r.port,
        count: r.count,
        sample: r.sample,
        interval_secs: r.interval_secs,
        at: Utc::now(),
        ..Default::default()
    }
}

/// What analysis needs to know about a program.
fn describe(pid: u32, path: String) -> Program {
    let mut p = Program { pid, path, ..Default::default() };
    let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::Always).with_cmd(UpdateKind::Always).with_user(UpdateKind::Always);
    let id = Pid::from_u32(pid);
    let mut sys = System::new_with_specifics(RefreshKind::nothing());
    sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[id]), true, kind);
    let Some(x) = sys.process(id) else { return p };
    p.command = redact(&x.cmd().iter().map(|a| a.to_string_lossy().into_owned()).collect::<Vec<_>>());
    p.started = DateTime::from_timestamp(x.start_time() as i64, 0);
    p.user = x.user_id().and_then(|u| Users::new_with_refreshed_list().get_user_by_id(u).map(|u| u.name().to_string())).unwrap_or_default();
    // Also works when the program was deleted after it started.
    let file = if cfg!(target_os = "linux") { PathBuf::from(format!("/proc/{pid}/exe")) } else { PathBuf::from(&p.path) };
    p.sha256 = hash(&file).unwrap_or_default();
    if let Some(parent) = x.parent() {
        sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[parent]), false, kind);
        p.parent = sys.process(parent).map(|x| x.name().to_string_lossy().into_owned()).unwrap_or_default();
    }
    p
}

fn hash(path: &std::path::Path) -> Option<String> {
    let mut f = std::fs::File::open(path).ok()?;
    let m = f.metadata().ok()?;
    if !m.is_file() || m.len() > MAX_HASH_BYTES {
        return None;
    }
    let mut h = Sha256::new();
    std::io::copy(&mut f, &mut h).ok()?;
    Some(hex::encode(h.finalize()))
}

/// The command line, with values that look like passwords hidden.
fn redact(args: &[String]) -> String {
    let secret = |s: &str| {
        let s = s.to_lowercase();
        ["pass", "pwd", "token", "secret", "key", "auth", "credential"].iter().any(|w| s.contains(w))
    };
    let mut hide_next = false;
    let mut out: Vec<String> = Vec::new();
    for a in args {
        let flag = a.starts_with('-') || (cfg!(windows) && a.starts_with('/'));
        if hide_next && !flag {
            out.push("***".into());
            hide_next = false;
            continue;
        }
        hide_next = false;
        let split = a.split_once('=').map(|(n, _)| (n, '=')).or_else(|| a.split_once(':').filter(|_| flag).map(|(n, _)| (n, ':')));
        if let Some((name, sep)) = split.filter(|(n, _)| secret(n)) {
            out.push(format!("{name}{sep}***"));
        } else if let Some((scheme, rest)) = a.split_once("://").filter(|(_, r)| r.split('/').next().is_some_and(|h| h.contains('@'))) {
            out.push(format!("{scheme}://***@{}", rest.split_once('@').map(|x| x.1).unwrap_or_default()));
        } else {
            hide_next = flag && split.is_none() && secret(a);
            out.push(a.clone());
        }
    }
    out.join(" ").chars().take(500).collect()
}

/// Packets are saved from this long before an alert, and this long after it.
const BEFORE_SECS: i64 = 120;
const AFTER_SECS: i64 = 60;
/// Without packets from before the alert, more is saved after it.
const ONLY_AFTER_SECS: i64 = 300;

/// Packets to send once enough time has passed since the alert.
struct Waiting {
    alert: i64,
    filter: Filter,
    from: i64,
    until: DateTime<Utc>,
}

/// Saving packets: what is being captured, and for which alerts.
#[derive(Default)]
struct Saving {
    mode: SavePackets,
    full: bool,
    capture: Option<Capture>,
    /// Don't try again after an error until the settings change.
    broken: bool,
    waiting: Vec<Waiting>,
}

impl Saving {
    fn set(&mut self, mode: SavePackets, full: bool) {
        if (self.mode, self.full) != (mode, full) {
            *self = Saving { mode, full, ..Default::default() };
        }
        self.run();
    }

    /// Capture exactly while it's needed.
    fn run(&mut self) {
        let need = match self.mode {
            SavePackets::Off => false,
            SavePackets::Before => true,
            SavePackets::After => !self.waiting.is_empty(),
        };
        if !need {
            self.capture = None;
        } else if self.capture.is_none() && !self.broken {
            let secs = if self.mode == SavePackets::Before { BEFORE_SECS + AFTER_SECS } else { ONLY_AFTER_SECS } + 30;
            match Capture::start(Ring::new(secs, self.full)) {
                Ok(c) => self.capture = Some(c),
                Err(e) => {
                    tracing::info!("packets can't be saved here: {e}");
                    self.broken = true;
                }
            }
        }
    }

    fn alerted(&mut self, f: &NetworkFinding, alert: i64) {
        // One capture for an alert at a time, and not too many at once.
        if self.mode == SavePackets::Off || self.broken || self.waiting.len() >= 20 || self.waiting.iter().any(|w| w.alert == alert) {
            return;
        }
        let Some(filter) = Filter::of(f) else { return };
        let (before, after) = if self.mode == SavePackets::Before { (BEFORE_SECS, AFTER_SECS) } else { (0, ONLY_AFTER_SECS) };
        let from = f.at.timestamp_micros() - before * 1_000_000;
        self.waiting.push(Waiting { alert, filter, from, until: Utc::now() + chrono::Duration::seconds(after) });
        self.run();
    }

    async fn send(&mut self, client: &od_client::Client) {
        let now = Utc::now();
        let (due, rest): (Vec<_>, Vec<_>) = std::mem::take(&mut self.waiting).into_iter().partition(|w| w.until <= now);
        self.waiting = rest;
        for w in due {
            let Some(p) = self.capture.as_ref().map(|c| c.matching(&w.filter, w.from)).filter(|p| !p.is_empty()) else { continue };
            if let Err(e) = client.post::<serde_json::Value, _>(&format!("/agent/packets/{}", w.alert), &p).await {
                tracing::debug!("sending packets: {e}");
            }
        }
        self.run();
    }
}

/// Watch connections for as long as the agent runs.
pub fn spawn(client: od_client::Client) {
    tokio::spawn(async move {
        // Let the first check-in go first.
        tokio::time::sleep(Duration::from_secs(30)).await;
        let mut cfg = WatchConfig::default();
        let mut nets = std::sync::Arc::new(Networks::default());
        let mut asked: Option<Instant> = None;
        let mut look: Option<Look> = None;
        let mut queue: VecDeque<NetworkFinding> = VecDeque::new();
        let mut saving = Saving::default();
        let (mut sign_ins, mut read_log) = (logons::Logons::default(), None::<Instant>);
        loop {
            if !asked.is_some_and(|t| t.elapsed() < ASK_EVERY) {
                asked = Some(Instant::now());
                match client.get::<WatchConfig>(&format!("/agent/network-watch?have={}", cfg.list_version)).await {
                    Ok(mut c) => {
                        if let Some(n) = c.networks.take() {
                            nets = std::sync::Arc::new(Networks::new(n.iter().map(String::as_str)));
                        }
                        if !c.enabled {
                            // Learn afresh when it's turned on again.
                            let _ = std::fs::remove_file(known_file());
                        }
                        cfg = c;
                    }
                    // Servers from before Security Alerts don't know this.
                    Err(e) => tracing::debug!("asking what to watch: {e}"),
                }
            }
            if !cfg.enabled {
                look = None;
                (sign_ins, read_log) = Default::default();
                saving = Saving::default();
                queue.clear();
                tokio::time::sleep(ASK_EVERY.saturating_sub(asked.map(|t| t.elapsed()).unwrap_or_default())).await;
                continue;
            }
            saving.set(cfg.packets, cfg.full_packets);
            let mut l = look.take().unwrap_or_else(Look::new);
            let (off, n) = (cfg.off.clone(), nets.clone());
            match tokio::task::spawn_blocking(move || {
                let r = l.run(&off, &n);
                (l, r)
            })
            .await
            {
                Ok((l, r)) => {
                    look = Some(l);
                    match r {
                        Ok(found) => queue.extend(found),
                        Err(e) => tracing::debug!("looking at connections: {e:#}"),
                    }
                }
                Err(e) => tracing::warn!("looking at connections: {e}"),
            }
            if !cfg.off.contains(od_core::netwatch::HOST_SIGN_IN) && !read_log.is_some_and(|t| t.elapsed() < READ_LOG_EVERY) {
                read_log = Some(Instant::now());
                match sign_ins.look().await {
                    Ok(found) => queue.extend(found),
                    Err(e) => tracing::debug!("reading sign-ins from the system log: {e:#}"),
                }
            }
            while queue.len() > 100 {
                queue.pop_front();
            }
            if !queue.is_empty() {
                match client.post::<serde_json::Value, _>("/agent/network-findings", &queue).await {
                    Ok(v) => {
                        // One alert number for each finding, or null when it didn't raise one.
                        for (i, f) in queue.drain(..).enumerate() {
                            if let Some(alert) = v["alerts"][i].as_i64() {
                                saving.alerted(&f, alert);
                            }
                        }
                    }
                    Err(e) => tracing::debug!("reporting network findings: {e}"),
                }
            }
            saving.send(&client).await;
            tokio::time::sleep(LOOK_EVERY).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passwords_on_the_command_line_are_hidden() {
        let r = |a: &[&str]| redact(&a.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert_eq!(r(&["app", "--password", "hunter2", "-v", "x"]), "app --password *** -v x");
        assert_eq!(r(&["app", "--api-key=abc", "DB_PASS=abc", "--port=80"]), "app --api-key=*** DB_PASS=*** --port=80");
        assert_eq!(r(&["curl", "https://me:pw@example.com/a"]), "curl https://***@example.com/a");
        assert_eq!(r(&["python3", "/tmp/s.py", "10.0.0.0/24"]), "python3 /tmp/s.py 10.0.0.0/24");
    }

    /// The real connection table finds a connection this test opens.
    #[test]
    fn sees_its_own_connections() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let _c = std::net::TcpStream::connect(addr).unwrap();
        let t = table::Reader::default().read().unwrap();
        let me = std::process::id();
        assert!(t.iter().any(|c| c.pid == me && c.listening && c.local.port() == addr.port()), "listener");
        assert!(t.iter().any(|c| c.pid == me && !c.listening && c.remote.port() == addr.port()), "connection");
    }

    #[test]
    fn describes_a_program() {
        let me = std::env::current_exe().unwrap();
        let p = describe(std::process::id(), me.to_string_lossy().into_owned());
        assert_eq!(p.sha256.len(), 64);
        assert!(p.started.is_some() && !p.command.is_empty());
    }

    /// `cargo test -p od-agent cost_of_a_look -- --ignored --nocapture`
    #[test]
    #[ignore = "measures time"]
    fn cost_of_a_look() {
        let mut r = table::Reader::default();
        for _ in 0..5 {
            let t = Instant::now();
            let n = r.read().unwrap().len();
            eprintln!("{n} connections in {:?}", t.elapsed());
        }
    }
}
