//! Tamper and removal protection shared by the server and every agent.
//!
//! - **Unenroll reporting**: an agent that leaves management (Leave
//!   management, `opendirectory-agent unenroll`, uninstall with purge) first
//!   tells the server over its authenticated endpoint credential, so the
//!   server can record `endpoint.unenroll` instead of the device just going
//!   quiet.
//! - **Tamper reports**: an agent reports service stops, disabled or edited
//!   service definitions, a disabled Device Admin, and time the agent wasn't
//!   running while the device was on. The server records `endpoint.tamper`.
//! - **Unenroll codes**: with [`ProtectionPolicy::require_unenroll_code`] on,
//!   leaving management needs a one-time code an admin generates for that
//!   endpoint. The server checks it; agents also get a salted hash so they can
//!   check it offline.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// What the server tells each agent at check-in.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProtectionPolicy {
    /// Leaving management (or uninstalling the agent) needs an admin-issued unenroll code.
    #[serde(default)]
    pub require_unenroll_code: bool,
    /// `unenroll_code_hash(endpoint_id, code)` of the code an admin
    /// generated, so the agent can check it without reaching the server.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unenroll_code_hash: Option<String>,
}

/// Why an agent is leaving management.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UnenrollRequest {
    /// Free text, e.g. "Leave management in the app" or "opendirectory-agent unenroll".
    #[serde(default)]
    pub reason: String,
    /// Who started it on the device (local account), if known.
    #[serde(default)]
    pub initiator: String,
    /// The unenroll code, when the policy requires one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
}

/// Kinds of tamper events an agent reports.
pub mod kind {
    /// The agent service was stopped while the device kept running.
    pub const SERVICE_STOPPED: &str = "service_stopped";
    /// The service was set to not start (disabled); the agent turned it back on.
    pub const SERVICE_DISABLED: &str = "service_disabled";
    /// The service definition (systemd unit, launchd plist) was edited; the agent restored it.
    pub const SERVICE_MODIFIED: &str = "service_modified";
    /// The agent wasn't running for a while although the device was on.
    pub const AGENT_NOT_RUNNING: &str = "agent_not_running";
    /// Someone tried to uninstall or unenroll without a valid unenroll code.
    pub const UNENROLL_BLOCKED: &str = "unenroll_blocked";
    /// The service was removed but the enrollment kept (`uninstall` without `--purge`).
    pub const SERVICE_REMOVED: &str = "service_removed";
    /// Android: the user asked to turn off the agent's Device Admin.
    pub const DEVICE_ADMIN_DISABLE_REQUESTED: &str = "device_admin_disable_requested";
    /// Android: the agent's Device Admin was turned off (the app can now be uninstalled).
    pub const DEVICE_ADMIN_DISABLED: &str = "device_admin_disabled";
}

/// One tamper event, sent at once (`POST /agent/tamper`) or with the next check-in.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TamperReport {
    /// One of [`kind`] (unknown kinds are recorded as given).
    pub kind: String,
    #[serde(default)]
    pub detail: String,
    pub at: chrono::DateTime<chrono::Utc>,
}

impl TamperReport {
    pub fn now(kind: &str, detail: impl Into<String>) -> TamperReport {
        TamperReport { kind: kind.into(), detail: detail.into(), at: chrono::Utc::now() }
    }

    /// A short label for the audit log and alerts.
    pub fn label(&self) -> &'static str {
        match self.kind.as_str() {
            kind::SERVICE_STOPPED => "Agent service stopped",
            kind::SERVICE_DISABLED => "Agent service disabled",
            kind::SERVICE_MODIFIED => "Agent service definition changed",
            kind::AGENT_NOT_RUNNING => "Agent wasn't running",
            kind::UNENROLL_BLOCKED => "Unenroll without a valid code blocked",
            kind::SERVICE_REMOVED => "Agent service removed",
            kind::DEVICE_ADMIN_DISABLE_REQUESTED => "Device Admin deactivation requested",
            kind::DEVICE_ADMIN_DISABLED => "Device Admin deactivated",
            _ => "Tamper event",
        }
    }
}

/// How well the agent is protected against removal, reported at check-in.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProtectionStatus {
    /// `device_owner`, `device_admin` (Android), `service` (desktop, restarts
    /// automatically) or `none`.
    #[serde(default)]
    pub mode: String,
    /// The OS blocks uninstalling the agent (Android Device Owner or Device Admin).
    #[serde(default)]
    pub uninstall_blocked: bool,
}

/// Normalize a typed unenroll code: uppercase, no spaces or dashes.
pub fn normalize_code(code: &str) -> String {
    code.chars().filter(|c| c.is_ascii_alphanumeric()).map(|c| c.to_ascii_uppercase()).collect()
}

/// The salted hash agents use to check an unenroll code offline:
/// hex SHA-256 of `"<endpoint id>:<normalized code>"`.
pub fn unenroll_code_hash(endpoint_id: &str, code: &str) -> String {
    let d = Sha256::digest(format!("{}:{}", endpoint_id.trim().to_ascii_lowercase(), normalize_code(code)).as_bytes());
    d.iter().map(|b| format!("{b:02x}")).collect()
}

/// Whether `code` matches the hash for this endpoint.
pub fn code_matches(endpoint_id: &str, code: &str, hash: &str) -> bool {
    let want = unenroll_code_hash(endpoint_id, code);
    // Constant time: compare every byte.
    want.len() == hash.len() && want.bytes().zip(hash.bytes()).fold(0u8, |acc, (a, b)| acc | (a ^ b)) == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_normalize_and_match() {
        let id = "3F2504E0-4F89-11D3-9A0C-0305E82C3301";
        let h = unenroll_code_hash(id, "abcd-efgh-2345");
        assert!(code_matches(id, "ABCD EFGH 2345", &h));
        assert!(code_matches(&id.to_lowercase(), "abcdefgh2345", &h));
        assert!(!code_matches(id, "ABCD-EFGH-2346", &h));
        assert!(!code_matches("other", "ABCD-EFGH-2345", &h));
        // Known vector, so the Android agent's hash can be checked against it.
        assert_eq!(unenroll_code_hash("id", "x"), "388908fb71f51f058d2111290458069a53422682bf552dd3ac0e462b5cccd86c");
    }
}
