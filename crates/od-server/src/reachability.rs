//! Whether each way in from the internet works right now.
//!
//! The server connects to its own addresses the way an agent would, every
//! 30 seconds (every 10 while one isn't answering). Agents checking in over a
//! way also prove that it works, which matters for port forwarding: some
//! routers can't reach their own public address from inside.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use anyhow::Result;
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use od_client::{Client, Method, ServerTarget};
use serde::{Deserialize, Serialize};

use crate::gateway::{GatewayConfig, Kind};
use crate::AppState;

const EVERY: Duration = Duration::from_secs(30);
const EVERY_FAILING: Duration = Duration::from_secs(10);
/// A connection is kept between checks, so metered tunnels aren't charged for
/// each one, and opened anew this often to notice a rule that was removed.
const RECONNECT: Duration = Duration::from_secs(600);
/// Failed checks in a row before it's reported, so one lost packet isn't news.
/// Long enough for a computer that still gets through to check in again.
const CONFIRM: u32 = 3;
/// Computers check in every 15 seconds, so one this recent is still there.
const SEEN_SECS: i64 = 90;

#[derive(Debug, Clone, Serialize)]
pub struct Check {
    pub name: &'static str,
    /// `None`: not reached, because an earlier check failed.
    pub ok: Option<bool>,
    pub detail: String,
}

/// The latest check of one way in.
#[derive(Debug, Clone, Serialize)]
pub struct Live {
    pub ok: bool,
    pub checks: Vec<Check>,
    pub checked_at: DateTime<Utc>,
    /// When it started or stopped working.
    pub since: DateTime<Utc>,
    #[serde(skip)]
    url: String,
    #[serde(skip)]
    failures: u32,
    #[serde(skip)]
    reported: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Off,
    Checking,
    Working,
    Failing,
}

struct Kept {
    url: String,
    client: Client,
    opened: Instant,
}

#[derive(Default)]
pub struct Monitor {
    live: Mutex<HashMap<&'static str, Live>>,
    kept: Mutex<HashMap<&'static str, Kept>>,
}

/// Check one way, on a new connection. Also what "Test now" runs.
pub async fn check_now(s: &AppState, kind: Kind) -> Result<Live> {
    s.gateway.monitor.kept.lock().unwrap_or_else(|e| e.into_inner()).remove(kind.id());
    check(s, kind).await
}

async fn check(s: &AppState, kind: Kind) -> Result<Live> {
    let url = GatewayConfig::load(s).agent_url(kind);
    anyhow::ensure!(!url.is_empty(), "Enter the address first");
    let mon = &s.gateway.monitor;
    let kept = {
        let k = mon.kept.lock().unwrap_or_else(|e| e.into_inner());
        k.get(kind.id()).filter(|k| k.url == url && k.opened.elapsed() < RECONNECT).map(|k| k.client.clone())
    };
    let fresh = kept.is_none();
    let client = match kept {
        Some(c) => c,
        None => Client::new(&ServerTarget { url: url.clone(), fingerprint: s.info.tls_fingerprint.clone() })?,
    };
    let checks = probe(&client, kind).await;
    let ok = checks.iter().all(|c| c.ok == Some(true));
    {
        let mut k = mon.kept.lock().unwrap_or_else(|e| e.into_inner());
        if !ok {
            k.remove(kind.id());
        } else if fresh {
            k.insert(kind.id(), Kept { url: url.clone(), client, opened: Instant::now() });
        }
    }
    let now = Utc::now();
    let mut map = mon.live.lock().unwrap_or_else(|e| e.into_inner());
    let before = map.get(kind.id()).filter(|l| l.url == url);
    let live = Live {
        ok,
        checks,
        checked_at: now,
        since: before.filter(|b| b.ok == ok).map(|b| b.since).unwrap_or(now),
        url,
        failures: if ok { 0 } else { before.map(|b| b.failures).unwrap_or(0) + 1 },
        reported: before.is_some_and(|b| b.reported),
    };
    map.insert(kind.id(), live.clone());
    Ok(live)
}

/// Connect the way an agent would and see who answers.
async fn probe(client: &Client, kind: Kind) -> Vec<Check> {
    let started = Instant::now();
    // Unauthenticated on purpose: any answer proves the pinned connection works.
    let res = tokio::time::timeout(Duration::from_secs(20), client.request(Method::GET, "/agent/wait", None)).await;
    let ms = started.elapsed().as_millis();
    // Whether it answered, whether it's this server, and what went wrong.
    let (reach, same, detail) = match res {
        Err(_) => (false, None, "It didn't answer in time".to_string()),
        Ok(Err(e)) if e.status.is_none() && e.message.contains("does not match the pinned") => {
            (true, Some(false), "Another server answered. The address leads to a different computer.".into())
        }
        Ok(Err(e)) if e.status.is_none() => (false, None, plain(kind, &e.message)),
        Ok(_) => (true, Some(true), String::new()),
    };
    let mut out = vec![
        Check {
            name: if kind == Kind::Vpn { "VPN address answers" } else { "Address answers" },
            ok: Some(reach),
            detail: if reach { format!("{ms} ms") } else { detail.clone() },
        },
        Check {
            name: "It's this Management Server",
            ok: same,
            detail: match same {
                Some(true) => "Its identity matches the fingerprint agents pin".into(),
                Some(false) => detail,
                None => String::new(),
            },
        },
    ];
    if kind != Kind::Vpn {
        let mut check = Check { name: "Only Endpoint Agents get through", ok: None, detail: String::new() };
        if same == Some(true) {
            let admin_api = tokio::time::timeout(Duration::from_secs(20), client.request(Method::GET, "/users", None)).await;
            let status = admin_api.ok().and_then(|r| r.err()).and_then(|e| e.status);
            check.ok = Some(status == Some(StatusCode::NOT_FOUND));
            check.detail = match status {
                Some(StatusCode::NOT_FOUND) => "The Admin Center isn't served here",
                None => "The connection dropped during the check",
                Some(_) => "The Admin Center API answers on this address",
            }
            .into();
        }
        out.push(check);
    }
    out
}

/// What to do about a connection that failed, for the usual reasons. Anything
/// else is shown as it is.
fn plain(kind: Kind, error: &str) -> String {
    let e = error.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| e.contains(w));
    if has(&["lookup address", "dns error", "no address associated", "name or service not known", "no such host"]) {
        return "The name in this address has no DNS record yet. A new record can take a few minutes to appear.".into();
    }
    if has(&["connection refused", "actively refused"]) {
        return match kind {
            Kind::Port => "The connection was refused. Check that your router forwards the port to this server.",
            Kind::Vpn => "The connection was refused. Check that this is the server's own VPN address and port.",
            _ => "The connection was refused. Check that the tunnel or proxy is running.",
        }
        .into();
    }
    if has(&["timed out", "timeout", "unreachable"]) {
        return match kind {
            Kind::Port => "Nothing answered. Check that your router forwards the port to this server and that a firewall or your provider doesn't block it.",
            Kind::Vpn => "Nothing answered. Check that the VPN is connected on this server.",
            _ => "Nothing answered. Check that the tunnel or proxy is running.",
        }
        .into();
    }
    // Cloudflare answers 530 while no connector is running, and 502 when the
    // connector can't reach this server.
    if has(&["530"]) && kind == Kind::Cloudflare {
        return "Cloudflare answers, but the connector isn't running. Start cloudflared on this server.".into();
    }
    if has(&["502", "503", "504"]) && matches!(kind, Kind::Cloudflare | Kind::Tunnel) {
        return format!("The tunnel or proxy answers, but it can't reach port {} on this server.", crate::relay::port());
    }
    error.into()
}

/// Whether a way works, from the latest check and from agents using it.
pub fn state(s: &AppState, cfg: &GatewayConfig, kind: Kind, last_used: Option<DateTime<Utc>>) -> (State, Option<Live>) {
    let url = cfg.agent_url(kind);
    let live = s.gateway.monitor.live.lock().unwrap_or_else(|e| e.into_inner()).get(kind.id()).filter(|l| l.url == url).cloned();
    if !cfg.is_on(kind) {
        return (State::Off, live);
    }
    // A check-in from before the check began to fail proves nothing.
    let in_use =
        last_used.is_some_and(|t| (Utc::now() - t).num_seconds() < SEEN_SECS && !live.as_ref().is_some_and(|l| !l.ok && t <= l.since));
    // Another server answering there is a real problem, whoever still gets through.
    let wrong = live.as_ref().is_some_and(|l| l.checks.iter().skip(1).any(|c| c.ok == Some(false)));
    let state = match &live {
        Some(l) if l.ok => State::Working,
        _ if in_use && !wrong => State::Working,
        Some(_) => State::Failing,
        None => State::Checking,
    };
    (state, live)
}

/// Ways that are on but not working, for the Overview: name and reason.
pub fn failing(s: &AppState) -> Vec<(&'static str, String, String)> {
    let cfg = GatewayConfig::load(s);
    let used = s.db.last_used_ways().unwrap_or_default();
    Kind::ALL
        .into_iter()
        .filter_map(|k| {
            let (st, live) = state(s, &cfg, k, used.get(k.id()).copied());
            let live = live.filter(|l| st == State::Failing && l.failures >= CONFIRM)?;
            Some((k.label(), cfg.url(k), reason(&live)))
        })
        .collect()
}

fn reason(l: &Live) -> String {
    l.checks.iter().find(|c| c.ok == Some(false)).map(|c| c.detail.clone()).unwrap_or_default()
}

/// Keep checking every way that is on, and write to the audit log (and so to
/// webhooks and other integrations) when one stops working or comes back.
pub fn spawn(s: AppState) {
    for kind in Kind::ALL {
        let s = s.clone();
        tokio::spawn(async move {
            loop {
                let cfg = GatewayConfig::load(&s);
                // A Cloudflare tunnel is checked as soon as it exists, so the
                // setup page can show when its connector is running.
                let wanted = cfg.is_on(kind) || (kind == Kind::Cloudflare && !cfg.cloudflare.tunnel_id.is_empty());
                let mut wait = EVERY;
                if wanted {
                    if let Ok(live) = check(&s, kind).await {
                        if !live.ok {
                            wait = EVERY_FAILING;
                        }
                        if cfg.is_on(kind) {
                            report(&s, kind, &live);
                        }
                    }
                }
                let _ = tokio::time::timeout(wait, s.gateway.changed.notified()).await;
            }
        });
    }
}

fn report(s: &AppState, kind: Kind, live: &Live) {
    let cfg = GatewayConfig::load(s);
    let used = s.db.last_used_ways().unwrap_or_default();
    let (st, _) = state(s, &cfg, kind, used.get(kind.id()).copied());
    let down = st == State::Failing && live.failures >= CONFIRM;
    if down == live.reported || (st == State::Failing && !down) {
        return;
    }
    if let Some(l) = s.gateway.monitor.live.lock().unwrap_or_else(|e| e.into_inner()).get_mut(kind.id()) {
        l.reported = down;
    }
    if down {
        s.db.audit("Monitoring", "gateway.down", &cfg.url(kind), &format!("{} isn't working: {}", kind.label(), reason(live)));
    } else {
        s.db.audit("Monitoring", "gateway.up", &cfg.url(kind), &format!("{} is working again", kind.label()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failures_say_what_to_do() {
        let dns = "Can't reach the Management Server through tunnel+https://a.example (IO error: failed to lookup address information)";
        assert!(plain(Kind::Tunnel, dns).contains("no DNS record"));
        assert!(plain(Kind::Port, "Connection refused (os error 111)").contains("router"));
        assert!(plain(Kind::Vpn, "operation timed out").contains("VPN"));
        assert!(plain(Kind::Cloudflare, "HTTP error: 530 <unknown status code>").contains("connector"));
        assert!(plain(Kind::Tunnel, "HTTP error: 502 Bad Gateway").contains("can't reach port"));
        assert_eq!(plain(Kind::Port, "something else"), "something else");
    }
}
