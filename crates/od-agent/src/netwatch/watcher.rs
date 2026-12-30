//! Decides which connections stand out. Pure, so it can be tested with made-up connections.

use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};
use std::net::{IpAddr, SocketAddr};

use chrono::{DateTime, Duration, Utc};
use od_core::netwatch::{is_private, Networks, BEACON, LISTENER, SCAN, THREAT_LIST};

use super::table::Conn;

/// This many local addresses on one port from one program is a scan.
const SCAN_ADDRESSES: usize = 30;
const SCAN_MINUTES: i64 = 5;
/// Regular contact needs this many connections with even gaps.
const BEACON_CONTACTS: usize = 10;
const BEACON_MIN_GAP: f64 = 50.0;
/// The same thing isn't reported again within this time.
const QUIET_MINUTES: i64 = 10;
/// Ports from here on are handed out at random for short-lived use.
const RANDOM_PORTS: u16 = 32768;

pub struct Raw {
    pub detection: &'static str,
    pub pid: u32,
    pub path: String,
    pub remote: Option<IpAddr>,
    pub port: u16,
    pub count: u32,
    pub sample: Vec<IpAddr>,
    pub interval_secs: u32,
}

type Contact = (String, IpAddr, u16);

#[derive(Default)]
pub struct Watcher {
    /// Connections seen in the last look.
    open: HashSet<(u32, SocketAddr, SocketAddr)>,
    /// When each program reached local addresses, by port.
    local: HashMap<(String, u16), HashMap<IpAddr, DateTime<Utc>>>,
    /// When each program connected to an address on the internet.
    contacts: HashMap<Contact, VecDeque<DateTime<Utc>>>,
    /// Connections to the threat list since the last report.
    threats: HashMap<Contact, u32>,
    reported: HashMap<(&'static str, String), DateTime<Utc>>,
}

/// Program paths often hold a version, which an update changes.
fn without_version(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for c in path.chars() {
        let c = if c.is_ascii_digit() { '#' } else { c };
        if !(c == '#' && out.ends_with('#')) {
            out.push(c);
        }
    }
    out
}

impl Watcher {
    /// Not reported lately?
    fn due(&mut self, now: DateTime<Utc>, detection: &'static str, key: String) -> bool {
        match self.reported.get(&(detection, key.clone())) {
            Some(t) if now - *t < Duration::minutes(QUIET_MINUTES) => false,
            _ => {
                self.reported.insert((detection, key), now);
                true
            }
        }
    }

    pub fn look(
        &mut self,
        now: DateTime<Utc>,
        conns: &[Conn],
        paths: &HashMap<u32, String>,
        nets: &Networks,
        known: &mut BTreeSet<String>,
        learning: bool,
    ) -> Vec<Raw> {
        let mut out = Vec::new();
        let ports: HashSet<u16> = conns.iter().filter(|c| c.listening).map(|c| c.local.port()).collect();
        let path = |pid: u32| paths.get(&pid).cloned().unwrap_or_default();

        for c in conns.iter().filter(|c| c.listening && !c.local.ip().is_loopback() && c.local.port() < RANDOM_PORTS) {
            let p = path(c.pid);
            if !p.is_empty() && known.insert(without_version(&p)) && !learning {
                out.push(Raw {
                    detection: LISTENER,
                    pid: c.pid,
                    path: p,
                    remote: None,
                    port: c.local.port(),
                    count: 1,
                    sample: vec![],
                    interval_secs: 0,
                });
            }
        }

        let mut open = HashSet::new();
        // Programs that reached another local address in this look.
        let mut touched: HashMap<(String, u16), u32> = HashMap::new();
        for c in conns.iter().filter(|c| !c.listening) {
            // Someone else connected to a service here.
            if ports.contains(&c.local.port()) || c.remote.ip().is_loopback() || c.remote.ip().is_unspecified() {
                continue;
            }
            let id = (c.pid, c.local, c.remote);
            open.insert(id);
            let is_new = !self.open.contains(&id);
            let (ip, port, p) = (c.remote.ip(), c.remote.port(), path(c.pid));
            if nets.contains(ip) {
                let n = self.threats.entry((p.clone(), ip, port)).or_default();
                *n += is_new as u32;
                let count = (*n).max(1);
                if self.due(now, THREAT_LIST, format!("{p}|{ip}|{port}")) {
                    self.threats.remove(&(p.clone(), ip, port));
                    out.push(Raw {
                        detection: THREAT_LIST,
                        pid: c.pid,
                        path: p.clone(),
                        remote: Some(ip),
                        port,
                        count,
                        sample: vec![],
                        interval_secs: 0,
                    });
                }
            }
            if !is_new || p.is_empty() {
                continue;
            }
            if is_private(ip) {
                self.local.entry((p.clone(), port)).or_default().insert(ip, now);
                touched.insert((p, port), c.pid);
            } else {
                let t = self.contacts.entry((p.clone(), ip, port)).or_default();
                t.push_back(now);
                if t.len() > BEACON_CONTACTS {
                    t.pop_front();
                }
                if let Some(gap) = even_gap(t) {
                    let count = t.len() as u32;
                    if self.due(now, BEACON, format!("{p}|{ip}|{port}")) {
                        out.push(Raw {
                            detection: BEACON,
                            pid: c.pid,
                            path: p,
                            remote: Some(ip),
                            port,
                            count,
                            sample: vec![],
                            interval_secs: gap,
                        });
                    }
                }
            }
        }
        for ((p, port), pid) in touched {
            let Some(seen) = self.local.get_mut(&(p.clone(), port)) else { continue };
            seen.retain(|_, t| now - *t < Duration::minutes(SCAN_MINUTES));
            let (count, mut sample) = (seen.len(), seen.keys().copied().collect::<Vec<_>>());
            if count >= SCAN_ADDRESSES && self.due(now, SCAN, format!("{p}|{port}")) {
                sample.sort_unstable();
                sample.truncate(10);
                out.push(Raw { detection: SCAN, pid, path: p, remote: None, port, count: count as u32, sample, interval_secs: 0 });
            }
        }
        self.open = open;
        // Forget what is over, so memory use doesn't grow.
        self.local.retain(|_, m| m.values().any(|t| now - *t < Duration::minutes(SCAN_MINUTES)));
        self.contacts.retain(|_, t| t.back().is_some_and(|t| now - *t < Duration::hours(2)));
        self.reported.retain(|_, t| now - *t < Duration::minutes(QUIET_MINUTES));
        out
    }
}

/// The gap in seconds when connections come at even intervals.
fn even_gap(t: &VecDeque<DateTime<Utc>>) -> Option<u32> {
    if t.len() < BEACON_CONTACTS {
        return None;
    }
    let gaps: Vec<f64> = t.iter().zip(t.iter().skip(1)).map(|(a, b)| (*b - *a).num_milliseconds() as f64 / 1000.0).collect();
    let mean = gaps.iter().sum::<f64>() / gaps.len() as f64;
    // Looking only every few seconds makes the gaps look a little uneven.
    let slack = (mean * 0.1).max(super::LOOK_EVERY.as_secs_f64() * 1.2);
    (mean >= BEACON_MIN_GAP && gaps.iter().all(|g| (g - mean).abs() <= slack)).then_some(mean.round() as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct T {
        w: Watcher,
        known: BTreeSet<String>,
        now: DateTime<Utc>,
    }

    impl T {
        fn new() -> T {
            T { w: Watcher::default(), known: BTreeSet::new(), now: Utc::now() }
        }
        fn look(&mut self, conns: &[Conn], learning: bool) -> Vec<Raw> {
            self.now += Duration::seconds(10);
            let paths =
                HashMap::from([(7, "/opt/app-1.2/app".to_string()), (8, "/opt/app-1.3/app".to_string()), (9, "/tmp/nc".to_string())]);
            self.w.look(self.now, conns, &paths, &Networks::new(["203.0.113.0/24"]), &mut self.known, learning)
        }
    }

    fn to(pid: u32, local: u16, remote: &str) -> Conn {
        Conn { pid, local: SocketAddr::new([10, 0, 0, 4].into(), local), remote: remote.parse().unwrap(), listening: false }
    }
    fn listen(pid: u32, local: &str) -> Conn {
        Conn { pid, local: local.parse().unwrap(), remote: "0.0.0.0:0".parse().unwrap(), listening: true }
    }

    #[test]
    fn a_listed_address_is_reported_once_and_counted() {
        let mut t = T::new();
        assert!(t.look(&[to(7, 50000, "198.51.100.1:443")], false).is_empty());
        let r = t.look(&[to(7, 50001, "203.0.113.66:443")], false);
        assert_eq!((r.len(), r[0].detection, r[0].count), (1, THREAT_LIST, 1));
        for i in 0..5 {
            assert!(t.look(&[to(7, 50010 + i, "203.0.113.66:443")], false).is_empty(), "quiet for a while");
        }
        t.now += Duration::minutes(QUIET_MINUTES);
        assert_eq!(t.look(&[to(7, 50020, "203.0.113.66:443")], false)[0].count, 6);
    }

    #[test]
    fn visitors_to_a_service_here_are_not_contacts() {
        let mut t = T::new();
        assert!(t.look(&[listen(7, "0.0.0.0:443"), to(7, 443, "203.0.113.66:51000")], true).is_empty());
    }

    #[test]
    fn scanning_needs_many_addresses_on_one_port() {
        let mut t = T::new();
        let conns = |r: std::ops::Range<u16>, port: u16| r.map(|i| to(9, 40000 + i, &format!("10.0.0.{i}:{port}"))).collect::<Vec<_>>();
        assert!(t.look(&conns(10..30, 445), false).is_empty());
        assert!(t.look(&conns(30..38, 80), false).is_empty());
        let r = t.look(&conns(30..50, 445), false);
        assert_eq!((r.len(), r[0].detection, r[0].port, r[0].count), (1, SCAN, 445, 40));
    }

    #[test]
    fn only_unknown_programs_that_accept_connections_are_reported() {
        let mut t = T::new();
        assert!(t.look(&[listen(7, "0.0.0.0:8080")], true).is_empty());
        assert!(t.look(&[listen(8, "[::]:8080")], false).is_empty(), "an update of a known program");
        assert!(t.look(&[listen(9, "127.0.0.1:4444"), listen(9, "0.0.0.0:51000")], false).is_empty(), "not reachable, or a random port");
        let r = t.look(&[listen(9, "0.0.0.0:4444")], false);
        assert_eq!((r.len(), r[0].detection, r[0].port), (1, LISTENER, 4444));
        assert!(t.look(&[listen(9, "0.0.0.0:4444")], false).is_empty());
    }

    #[test]
    fn regular_contact_is_even() {
        let run = |gaps: &[usize]| {
            let mut t = T::new();
            let mut found = vec![];
            for (i, g) in gaps.iter().enumerate() {
                for _ in 0..*g {
                    t.look(&[], false);
                }
                found.extend(t.look(&[to(9, 41000 + i as u16, "198.51.100.9:443")], false));
            }
            found.first().map(|r| (r.detection, r.interval_secs))
        };
        assert_eq!(run(&[5; 12]), Some((BEACON, 60)));
        assert_eq!(run(&[5, 20, 2, 9, 40, 5, 7, 1, 30, 5, 6, 12]), None);
        assert_eq!(run(&[0; 12]), None, "one after another is just a busy program");
    }
}
