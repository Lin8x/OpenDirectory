//! Tamper and removal protection on computers (see `od_core::protection`).
//!
//! - Leaving management (`unenroll`, `uninstall --purge`) is reported to the
//!   server first, over the endpoint credential. With "Require unenroll code"
//!   on, it needs the code an admin generated; the agent checks it with the
//!   server, or offline against the hash it got at check-in.
//! - Tamper events (service stopped, disabled or edited, agent not running
//!   while the computer was on) are sent at once when possible and otherwise
//!   queued for the next check-in.
//! - A heartbeat file lets the next start tell a reboot from a stopped or
//!   killed agent.

use std::path::PathBuf;
use std::time::Duration;

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};
use od_core::protection::{self, kind, ProtectionStatus, TamperReport, UnenrollRequest};
use serde::{Deserialize, Serialize};

use crate::state::{data_dir, AgentState};

fn queue_path() -> PathBuf {
    data_dir().join("tamper-queue.json")
}
fn heartbeat_path() -> PathBuf {
    data_dir().join("heartbeat.json")
}

fn read_queue() -> Vec<TamperReport> {
    std::fs::read(queue_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// Keep a report for the next check-in (at most 50 are kept).
pub fn queue(report: TamperReport) {
    tracing::warn!("tamper: {} ({})", report.label(), report.detail);
    let mut q = read_queue();
    q.push(report);
    let skip = q.len().saturating_sub(50);
    let _ = std::fs::create_dir_all(data_dir());
    let _ = od_core::private_fs::write(&queue_path(), &serde_json::to_vec(&q[skip..]).unwrap_or_default());
}

/// Reports waiting for the next check-in.
pub fn pending() -> Vec<TamperReport> {
    read_queue()
}

/// The check-in carrying `sent` succeeded: drop those from the queue.
pub fn sent(sent: &[TamperReport]) {
    if sent.is_empty() {
        return;
    }
    let left: Vec<TamperReport> = read_queue().into_iter().filter(|r| !sent.contains(r)).collect();
    if left.is_empty() {
        let _ = std::fs::remove_file(queue_path());
    } else {
        let _ = od_core::private_fs::write(&queue_path(), &serde_json::to_vec(&left).unwrap_or_default());
    }
}

/// Send a report now (a few seconds at most); queue it if the server can't be reached.
pub async fn report_now(client: &od_client::Client, report: TamperReport) {
    let r = tokio::time::timeout(Duration::from_secs(5), client.post::<serde_json::Value, _>("/agent/tamper", &vec![report.clone()])).await;
    if !matches!(r, Ok(Ok(_))) {
        queue(report);
    } else {
        tracing::warn!("tamper reported: {} ({})", report.label(), report.detail);
    }
}

/// What the agent reports about its own protection.
pub fn status() -> ProtectionStatus {
    let mode = if crate::service::installed() { "service" } else { "none" };
    ProtectionStatus { mode: mode.into(), uninstall_blocked: false }
}

/// The local account that started a command, for the audit log.
pub fn initiator() -> String {
    for var in ["SUDO_USER", "USERNAME", "USER", "LOGNAME"] {
        if let Ok(v) = std::env::var(var) {
            if !v.trim().is_empty() {
                return format!("{} (command line)", v.trim());
            }
        }
    }
    "command line".into()
}

// ------------------------------------------------------------ heartbeat

#[derive(Serialize, Deserialize, Clone)]
struct Heartbeat {
    /// The agent was last known running at this time.
    at: DateTime<Utc>,
    /// When the computer booted (Unix seconds), to tell restarts from reboots.
    boot: u64,
    /// Set when the agent stopped on request.
    #[serde(default)]
    stopped: Option<Stopped>,
}

#[derive(Serialize, Deserialize, Clone)]
struct Stopped {
    at: DateTime<Utc>,
    shutdown: bool,
}

fn boot_time() -> u64 {
    sysinfo::System::boot_time()
}

fn read_heartbeat() -> Option<Heartbeat> {
    std::fs::read(heartbeat_path()).ok().and_then(|b| serde_json::from_slice(&b).ok())
}

fn write_heartbeat(h: &Heartbeat) {
    let _ = std::fs::write(heartbeat_path(), serde_json::to_vec(h).unwrap_or_default());
}

/// Called often while running.
pub fn heartbeat() {
    write_heartbeat(&Heartbeat { at: Utc::now(), boot: boot_time(), stopped: None });
}

fn mins(d: chrono::Duration) -> String {
    let m = d.num_minutes().max(1);
    if m >= 120 {
        format!("{} h", m / 60)
    } else {
        format!("{m} min")
    }
}

/// At startup: was the agent missing while the computer was on? Returns the
/// report to queue, if any.
pub fn on_start() -> Option<TamperReport> {
    let prev = read_heartbeat();
    heartbeat();
    let prev = prev?;
    let now = Utc::now();
    let boot = boot_time();
    let since_boot = chrono::Duration::seconds(now.timestamp() - boot as i64);
    // The boot time read twice can differ by a second or two.
    let same_boot = prev.boot.abs_diff(boot) < 120;
    if same_boot {
        let gap = now - prev.at;
        match prev.stopped {
            Some(s) if !s.shutdown && now - s.at > chrono::Duration::minutes(10) => Some(TamperReport::now(
                kind::AGENT_NOT_RUNNING,
                format!("The agent service was stopped at {} and didn't run for {}", s.at.format("%Y-%m-%d %H:%M UTC"), mins(now - s.at)),
            )),
            None if gap > chrono::Duration::minutes(30) => Some(TamperReport::now(
                kind::AGENT_NOT_RUNNING,
                format!(
                    "The agent ended without stopping cleanly (killed, crashed or the computer was asleep) and didn't run for {}",
                    mins(gap)
                ),
            )),
            _ => None,
        }
    } else if since_boot > chrono::Duration::minutes(15) {
        // The service starts at boot; starting much later means it was off.
        Some(TamperReport::now(
            kind::AGENT_NOT_RUNNING,
            format!("The agent started {} after the computer booted (the service was off or disabled)", mins(since_boot)),
        ))
    } else {
        None
    }
}

/// The agent is stopping on request. Records it, and reports it right away
/// unless the computer is shutting down.
pub async fn on_stop(client: &od_client::Client) {
    let shutdown = crate::service::shutting_down();
    write_heartbeat(&Heartbeat { at: Utc::now(), boot: boot_time(), stopped: Some(Stopped { at: Utc::now(), shutdown }) });
    if !shutdown && crate::service::installed() && crate::service::can_tell_shutdown() {
        report_now(client, TamperReport::now(kind::SERVICE_STOPPED, format!("The {} service was stopped", crate::service::DISPLAY_NAME)))
            .await;
    }
}

// ------------------------------------------------------------ leaving management

fn code_ok_offline(state: &AgentState, code: Option<&str>) -> bool {
    match (code, state.protection.unenroll_code_hash.as_deref()) {
        (Some(c), Some(h)) => protection::code_matches(&state.endpoint_id, c, h),
        _ => false,
    }
}

const NEED_CODE: &str = "Your organization requires an unenroll code to remove this agent. Ask IT for this computer's code (Admin Center > Endpoints > this endpoint > Generate unenroll code) and pass it with --code.";

/// Tell the server this endpoint is leaving management. Fails (and leaves
/// everything in place) if the server refuses, or if a code is required and
/// can't be verified.
pub async fn leave(state: &AgentState, code: Option<&str>, reason: &str) -> Result<()> {
    let client = state.client()?;
    let req = UnenrollRequest { reason: reason.into(), initiator: initiator(), code: code.map(str::to_string) };
    let r = tokio::time::timeout(Duration::from_secs(20), client.post::<serde_json::Value, _>("/agent/unenroll", &req)).await;
    let err = match r {
        Ok(Ok(_)) => {
            println!("Reported to {}: this endpoint left management.", state.server.url);
            return Ok(());
        }
        Ok(Err(e)) => e.to_string(),
        Err(_) => "Timed out connecting to the Management Server".into(),
    };
    if err.contains("401") || err.contains("Sign in required") {
        println!("The Management Server no longer knows this endpoint (it was retired); removing it here.");
        return Ok(());
    }
    if err.contains("403") || err.contains("unenroll code") {
        bail!("The Management Server refused: {err}");
    }
    // The server can't be reached.
    if state.protection.require_unenroll_code {
        if !code_ok_offline(state, code) {
            queue(TamperReport::now(kind::UNENROLL_BLOCKED, format!("{reason}; offline, without a valid code; by {}", initiator())));
            bail!("{NEED_CODE} The Management Server couldn't be reached ({err}), and the code couldn't be checked offline.");
        }
        println!("The Management Server couldn't be reached ({err}); the unenroll code was checked offline.");
    } else {
        println!("Warning: the Management Server couldn't be reached ({err}). It will see this endpoint go offline instead.");
    }
    Ok(())
}

/// `uninstall` without `--purge`: the service goes but the enrollment stays.
/// With the code policy on, that needs the code too. Reported either way.
pub async fn before_service_removal(code: Option<&str>) -> Result<()> {
    let Some(state) = AgentState::load()? else { return Ok(()) };
    let client = state.client()?;
    if state.protection.require_unenroll_code && !code_ok_offline(&state, code) {
        report_now(
            &client,
            TamperReport::now(kind::UNENROLL_BLOCKED, format!("Removing the agent service without a valid code; by {}", initiator())),
        )
        .await;
        bail!("{NEED_CODE}");
    }
    report_now(&client, TamperReport::now(kind::SERVICE_REMOVED, format!("`opendirectory-agent uninstall` by {}", initiator()))).await;
    Ok(())
}
