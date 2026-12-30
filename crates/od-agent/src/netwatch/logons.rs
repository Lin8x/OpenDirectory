//! Failed sign-ins to this endpoint over the network: SSH on Linux, and
//! Remote Desktop and other network sign-ins on Windows.

use std::collections::{HashMap, VecDeque};
use std::net::IpAddr;

use chrono::{DateTime, Duration, Utc};
use od_core::netwatch::{is_private, NetworkFinding, HOST_SIGN_IN};

/// This many failures within an hour are reported.
const FAILURES: usize = 10;
const WINDOW_MINUTES: i64 = 60;
const QUIET_MINUTES: i64 = 10;
/// Failures kept, so a flood can't use up the memory.
const MAX_KEPT: usize = 5000;

#[derive(Debug, Clone, PartialEq)]
pub struct Logon {
    pub worked: bool,
    pub account: String,
    pub from: IpAddr,
}

#[derive(Default)]
pub struct Logons {
    failed: VecDeque<(DateTime<Utc>, String, IpAddr)>,
    reported: Option<DateTime<Utc>>,
    /// Where the last look at the log ended.
    #[cfg_attr(not(any(target_os = "linux", windows)), allow(dead_code))]
    since: Option<DateTime<Utc>>,
}

fn most<T: std::hash::Hash + Eq + Ord + Clone>(v: impl Iterator<Item = T>) -> Option<(T, usize)> {
    let mut n: HashMap<T, usize> = HashMap::new();
    v.for_each(|x| *n.entry(x).or_default() += 1);
    n.into_iter().max_by(|a, b| (a.1, &a.0).cmp(&(b.1, &b.0)))
}

impl Logons {
    /// Judge new sign-ins, oldest first.
    pub fn judge(&mut self, now: DateTime<Utc>, service: &str, new: Vec<Logon>) -> Vec<NetworkFinding> {
        let mut out = vec![];
        let mut failed_now = false;
        self.failed.retain(|f| now - f.0 < Duration::minutes(WINDOW_MINUTES));
        let finding = |account: String, from: IpAddr, count: usize, worked: bool| NetworkFinding {
            detection: HOST_SIGN_IN.into(),
            remote: Some(from),
            account,
            service: service.into(),
            worked,
            count: count as u32,
            at: now,
            ..Default::default()
        };
        for l in new {
            if !l.worked {
                failed_now = true;
                self.failed.push_back((now, l.account, l.from));
                if self.failed.len() > MAX_KEPT {
                    self.failed.pop_front();
                }
                continue;
            }
            let count = self.failed.iter().filter(|f| f.2 == l.from).count();
            if count >= FAILURES {
                out.push(finding(l.account, l.from, count, true));
                self.failed.retain(|f| f.2 != l.from);
            }
        }
        let quiet = self.reported.is_some_and(|t| now - t < Duration::minutes(QUIET_MINUTES));
        if failed_now && !quiet && self.failed.len() >= FAILURES {
            if let Some((from, _)) = most(self.failed.iter().map(|f| f.2)) {
                let account = most(self.failed.iter().filter(|f| f.2 == from).map(|f| f.1.clone())).map(|x| x.0).unwrap_or_default();
                self.reported = Some(now);
                let mut f = finding(account, from, self.failed.len(), false);
                let mut others: Vec<IpAddr> = self.failed.iter().map(|f| f.2).filter(|ip| *ip != from).collect();
                others.sort_unstable_by_key(|ip| (!is_private(*ip), *ip));
                others.dedup();
                others.truncate(10);
                f.sample = others;
                out.push(f);
            }
        }
        out
    }

    /// Read what is new in the system log and judge it.
    #[cfg(target_os = "linux")]
    pub async fn look(&mut self) -> anyhow::Result<Vec<NetworkFinding>> {
        let now = Utc::now();
        let from = self.since.replace(now).unwrap_or(now - Duration::seconds(60));
        if !crate::util::which("journalctl") {
            return Ok(vec![]);
        }
        let at = |t: DateTime<Utc>| format!("@{}.{:06}", t.timestamp(), t.timestamp_subsec_micros());
        let (since, until) = (format!("--since={}", at(from)), format!("--until={}", at(now)));
        // Only what root logged: anyone can write to the log under this name.
        let args = ["-q", "--no-pager", "-o", "cat", "-n", "20000", &since, &until, "-t", "sshd", "-t", "sshd-session", "_UID=0"];
        let o = crate::util::run("journalctl", &args).await?;
        Ok(self.judge(now, "SSH", o.stdout.lines().filter_map(ssh_line).collect()))
    }

    #[cfg(windows)]
    pub async fn look(&mut self) -> anyhow::Result<Vec<NetworkFinding>> {
        let now = Utc::now();
        let from = self.since.replace(now).unwrap_or(now - Duration::seconds(60));
        let query = |event: u32| {
            let t = |t: DateTime<Utc>| t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
            let q = format!("/q:*[System[(EventID={event}) and TimeCreated[@SystemTime>='{}' and @SystemTime<'{}']]]", t(from), t(now));
            async move { crate::util::run("wevtutil.exe", &["qe", "Security", &q, "/f:xml", "/c:20000"]).await }
        };
        let mut new = windows_events(&query(4625).await?.stdout, false);
        // Busy servers log very many sign-ins that worked, so only look when it matters.
        if self.failed.len() + new.len() >= FAILURES {
            new.extend(windows_events(&query(4624).await?.stdout, true));
        }
        Ok(self.judge(now, "Windows", new))
    }

    #[cfg(not(any(target_os = "linux", windows)))]
    pub async fn look(&mut self) -> anyhow::Result<Vec<NetworkFinding>> {
        Ok(vec![])
    }
}

/// `Failed password for invalid user bob from 192.0.2.1 port 22 ssh2`
#[cfg(any(target_os = "linux", test))]
fn ssh_line(l: &str) -> Option<Logon> {
    let (worked, rest) = match l.split_once(' ')? {
        ("Failed", r) => (false, r),
        ("Accepted", r) => (true, r),
        _ => return None,
    };
    let (method, rest) = rest.split_once(" for ")?;
    // Programs try several keys, so a refused key means nothing.
    if !(method == "password" || method.starts_with("keyboard-interactive")) {
        return None;
    }
    // The name is whatever the other side sent, so it can hold " from " too.
    let (account, end) = rest.rsplit_once(" from ")?;
    let from: IpAddr = end.split_once(" port ")?.0.parse().ok()?;
    let account = account.strip_prefix("invalid user ").unwrap_or(account);
    Some(Logon { worked, account: account.chars().take(64).collect(), from: from.to_canonical() })
}

/// Security log events 4625 (failed) and 4624 (worked) as XML, one after another.
#[cfg(any(windows, test))]
fn windows_events(xml: &str, worked: bool) -> Vec<Logon> {
    let field = |e: &str, name: &str| -> Option<String> {
        // wevtutil uses single quotes for attributes.
        let at = [format!("Name='{name}'>"), format!("Name=\"{name}\">")].iter().find_map(|k| e.find(k.as_str()).map(|i| i + k.len()))?;
        Some(e[at..].split("</Data>").next()?.to_string())
    };
    xml.split("</Event>")
        .filter_map(|e| {
            // 3: over the network, which includes Remote Desktop's first step. 10: Remote Desktop.
            if !["3", "10"].contains(&field(e, "LogonType")?.as_str()) {
                return None;
            }
            let from: IpAddr = field(e, "IpAddress")?.parse().ok()?;
            let account = field(e, "TargetUserName")?;
            // Computer accounts and anonymous connections aren't people.
            if from.to_canonical().is_loopback() || account.ends_with('$') || account == "ANONYMOUS LOGON" {
                return None;
            }
            Some(Logon { worked, account: account.chars().take(64).collect(), from: from.to_canonical() })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn l(worked: bool, account: &str, from: &str) -> Logon {
        Logon { worked, account: account.into(), from: from.parse().unwrap() }
    }

    #[test]
    fn reads_ssh_log_lines() {
        assert_eq!(ssh_line("Failed password for deploy from 198.51.100.24 port 4022 ssh2"), Some(l(false, "deploy", "198.51.100.24")));
        assert_eq!(ssh_line("Failed password for invalid user bob from 2001:db8::1 port 4022 ssh2"), Some(l(false, "bob", "2001:db8::1")));
        assert_eq!(ssh_line("Accepted password for deploy from 198.51.100.24 port 4022 ssh2"), Some(l(true, "deploy", "198.51.100.24")));
        let fake = "Failed password for invalid user x from 10.0.0.1 port 1 ssh2 from 198.51.100.24 port 4022 ssh2";
        assert_eq!(ssh_line(fake).unwrap().from.to_string(), "198.51.100.24");
        assert_eq!(ssh_line("Accepted publickey for deploy from 198.51.100.24 port 4022 ssh2: ED25519 SHA256:abc"), None);
        assert_eq!(ssh_line("Connection closed by 198.51.100.24 port 4022"), None);
    }

    #[test]
    fn reads_windows_events() {
        let e = |user: &str, kind: &str, ip: &str| {
            format!("<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><EventID>4625</EventID></System><EventData><Data Name='TargetUserName'>{user}</Data><Data Name='LogonType'>{kind}</Data><Data Name='IpAddress'>{ip}</Data></EventData></Event>\r\n")
        };
        let xml =
            [e("avery", "10", "198.51.100.24"), e("avery", "2", "-"), e("PC-01$", "3", "10.0.0.9"), e("casey", "3", "::ffff:10.0.0.8")]
                .concat();
        assert_eq!(windows_events(&xml, false), [l(false, "avery", "198.51.100.24"), l(false, "casey", "10.0.0.8")]);
    }

    #[test]
    fn many_failures_then_one_that_worked() {
        let mut w = Logons::default();
        let now = Utc::now();
        assert!(w.judge(now, "SSH", vec![l(false, "deploy", "198.51.100.24"); 9]).is_empty());
        assert!(w.judge(now, "SSH", vec![l(true, "deploy", "198.51.100.24")]).is_empty(), "nine could be a person");
        let r = w.judge(now, "SSH", vec![l(false, "deploy", "198.51.100.24"), l(false, "root", "10.0.0.7")]);
        assert_eq!((r.len(), r[0].worked, r[0].count, r[0].account.as_str()), (1, false, 11, "deploy"));
        assert_eq!(r[0].sample, ["10.0.0.7".parse::<IpAddr>().unwrap()]);
        assert!(w.judge(now, "SSH", vec![l(true, "root", "10.0.0.7")]).is_empty(), "another address");
        let r = w.judge(now, "SSH", vec![l(true, "deploy", "198.51.100.24")]);
        assert_eq!((r.len(), r[0].worked, r[0].count), (1, true, 10));
        assert!(w.judge(now + Duration::hours(2), "SSH", vec![l(false, "deploy", "198.51.100.24")]).is_empty(), "an hour is over");
    }
}
