//! Messages exchanged between the agent and the server.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::model::{ComplianceItem, Inventory, JobKind, OsFamily};
use crate::policy::Setting;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnrollRequest {
    pub token: String,
    pub os: OsFamily,
    pub agent_version: String,
    pub inventory: Inventory,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnrollResponse {
    pub endpoint_id: Uuid,
    /// Long random secret the agent presents on every request.
    pub endpoint_secret: String,
    pub checkin_interval_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckinRequest {
    pub agent_version: String,
    /// Full inventory, sent when it changed or was requested.
    pub inventory: Option<Inventory>,
    pub compliance: Vec<ComplianceItem>,
    /// Password version the agent last applied for each managed account.
    #[serde(default)]
    pub account_versions: std::collections::HashMap<String, i64>,
    /// The highest primary epoch this agent has seen (see `CheckinResponse::servers`).
    #[serde(default)]
    pub known_epoch: u64,
    /// Build platform, e.g. "linux-x64", for agent updates.
    #[serde(default)]
    pub platform: String,
    /// The newest help desk message id this agent already has.
    #[serde(default)]
    pub chat_since: i64,
    /// Tamper events since the last successful check-in.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tamper: Vec<crate::protection::TamperReport>,
    /// How the agent is protected against removal right now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub protection: Option<crate::protection::ProtectionStatus>,
}

/// One help desk message between the person at a device and IT.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ChatMessage {
    pub id: i64,
    /// Sent by IT (an admin) rather than the device's user.
    pub from_it: bool,
    pub author: String,
    pub text: String,
    pub at: chrono::DateTime<chrono::Utc>,
}

/// A message the device's user sends to IT.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatPost {
    pub text: String,
    /// Who typed it, e.g. the signed-in account name.
    #[serde(default)]
    pub author: String,
}

/// A newer Endpoint Agent the server offers. Download it from
/// `/agent/update/{platform}` and check the SHA-256 before installing.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AgentUpdate {
    pub version: String,
    pub sha256: String,
    pub size: u64,
}

/// A Management Server agents can check in to: the primary or a replica.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ServerEndpoint {
    pub url: String,
    pub fingerprint: Option<String>,
    pub primary: bool,
}

/// A local sign-in account the agent must keep in sync.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManagedAccount {
    pub username: String,
    pub display_name: String,
    pub admin: bool,
    pub enabled: bool,
    pub password_version: i64,
    /// Only sent when the endpoint's applied version is older.
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentJob {
    pub id: Uuid,
    pub kind: JobKind,
}

/// The answer to the agent's wake-up long poll (`GET /agent/wait`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct WaitResponse {
    /// Check in now: a job or shell is waiting.
    pub wake: bool,
    /// Management queries to answer (`POST /agent/queries/{id}`).
    #[serde(default)]
    pub queries: Vec<crate::manage::QueryRequest>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckinResponse {
    pub checkin_interval_secs: u64,
    pub jobs: Vec<AgentJob>,
    /// Effective settings for this endpoint (accounts are resolved separately).
    pub settings: Vec<Setting>,
    pub accounts: Vec<ManagedAccount>,
    /// Ask the agent to send full inventory next time.
    pub want_inventory: bool,
    /// GPO startup, sign-in and scheduled scripts for this endpoint.
    #[serde(default)]
    pub scripts: Vec<crate::scripts::PolicyScript>,
    /// An admin asked for the LAPS password to be rotated now.
    #[serde(default)]
    pub laps_rotate: bool,
    /// Interactive shells an admin opened; the agent connects back for each.
    #[serde(default)]
    pub shells: Vec<ShellRequest>,
    /// Every server in the domain, primary first, for failover.
    #[serde(default)]
    pub servers: Vec<ServerEndpoint>,
    /// Goes up each time a replica is promoted, so agents can tell the
    /// current primary from a stale one.
    #[serde(default)]
    pub epoch: u64,
    /// A newer agent to install, when updates are on for this endpoint.
    #[serde(default)]
    pub update: Option<AgentUpdate>,
    /// Help desk messages newer than `CheckinRequest::chat_since`.
    #[serde(default)]
    pub chat: Vec<ChatMessage>,
    /// Endpoint notification text and delivery the admins changed
    /// (Settings › Endpoint notifications). Empty means the defaults.
    #[serde(default)]
    pub notifications: crate::notify::NotificationPolicy,
    /// Tamper protection: whether leaving management needs an unenroll code.
    #[serde(default)]
    pub protection: crate::protection::ProtectionPolicy,
    /// Backup jobs that cover this device. `None` from a server that can't
    /// say right now, so the device keeps the ones it has.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backups: Option<Vec<crate::backup::DeviceJob>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShellRequest {
    pub session_id: Uuid,
    pub cols: u16,
    pub rows: u16,
    /// Connect this local TCP port instead of starting a shell.
    #[serde(default)]
    pub tunnel_port: Option<u16>,
    /// The admin who opened it, shown in consent prompts.
    #[serde(default)]
    pub requested_by: String,
    /// Open a shell inside this container instead of on the host.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exec: Option<crate::manage::ContainerExec>,
    /// With `tunnel_port == Some(STREAM_PORT)`: start the low-latency desktop
    /// stream host with these options and tunnel to it. With port 5900: the
    /// settings for the agent's built-in VNC server, used when nothing on
    /// the endpoint listens on 5900 (agents older than
    /// [`VNC_BUILTIN_MIN_AGENT`] ignore it and only tunnel).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stream: Option<StreamOptions>,
}

/// Marker "port" for the agent's built-in desktop stream host. Nothing
/// listens on port 1 (tcpmux), so an agent too old to know it just fails to
/// connect instead of doing anything else.
pub const STREAM_PORT: u16 = 1;

/// Settings for a low-latency desktop stream (hardware video encoding).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StreamOptions {
    /// `auto`, `nvenc`, `vaapi`, `qsv`, `amf`, `videotoolbox` or `software`.
    #[serde(default = "auto")]
    pub encoder: String,
    #[serde(default = "fps")]
    pub fps: u32,
    /// Target bitrate in kbit/s.
    #[serde(default = "bitrate")]
    pub bitrate_kbps: u32,
    /// Scale the picture to at most this height (0 keeps the native size).
    #[serde(default)]
    pub max_height: u32,
    /// Allow keyboard and mouse input (off gives a view-only session).
    #[serde(default = "yes")]
    pub input: bool,
    /// Background mode: stream a separate, hidden desktop session instead of
    /// the console. The signed-in user's screen is never captured or touched.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background: Option<BackgroundOptions>,
    /// Which screen to show on an endpoint with several: `-1` for all of
    /// them as one picture, `-2` for the main screen, or a screen's index
    /// (see [`ScreenInfo`]). Unset
    /// keeps the platform's default (all screens on Linux, the main screen
    /// on Windows). The viewer can switch while connected.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub monitor: Option<i32>,
    /// Serve VNC (RFB) instead of the H.264 stream: the agent's built-in
    /// VNC server, for endpoints that don't run one of their own.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub vnc: bool,
}

/// One of the endpoint's screens, as the stream host reports it to the
/// viewer. Positions are in the desktop's pixel coordinates.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScreenInfo {
    pub index: i32,
    /// The output's name, such as `HDMI-A-0` or `\\.\DISPLAY2`.
    #[serde(default)]
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub primary: bool,
}

/// The oldest Endpoint Agent with the built-in VNC server and the screen
/// picker. Older agents need a VNC server on the endpoint itself.
pub const VNC_BUILTIN_MIN_AGENT: &str = "0.22.0";

/// The oldest Endpoint Agent that understands background mode. Older agents
/// would ignore the option and stream the console, so the server refuses.
pub const BACKGROUND_MIN_AGENT: &str = "0.14.0";

/// A background (hidden) desktop session: its own virtual display and
/// desktop session, invisible to whoever is at the console.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BackgroundOptions {
    /// Whose account the session runs as: `console_user` (the signed-in
    /// user, so their apps and settings are there), `system` (root), or the
    /// name of a local account.
    #[serde(default = "console_user")]
    pub run_as: String,
    /// Desktop environment to start: `auto`, `plasma`, `xfce`, `mate`,
    /// `cinnamon`, `lxqt`, `openbox` or `xterm` (just a terminal).
    #[serde(default = "auto")]
    pub desktop: String,
    #[serde(default = "bg_width")]
    pub width: u32,
    #[serde(default = "bg_height")]
    pub height: u32,
}
fn console_user() -> String {
    "console_user".into()
}
fn bg_width() -> u32 {
    1920
}
fn bg_height() -> u32 {
    1080
}
impl Default for BackgroundOptions {
    fn default() -> Self {
        BackgroundOptions { run_as: console_user(), desktop: auto(), width: bg_width(), height: bg_height() }
    }
}
fn auto() -> String {
    "auto".into()
}
fn fps() -> u32 {
    60
}
fn bitrate() -> u32 {
    12_000
}
fn yes() -> bool {
    true
}
impl Default for StreamOptions {
    fn default() -> Self {
        StreamOptions {
            encoder: auto(),
            fps: fps(),
            bitrate_kbps: bitrate(),
            max_height: 0,
            input: true,
            background: None,
            monitor: None,
            vnc: false,
        }
    }
}

/// Certificate auto-enrollment: the agent sends a CSR for its own key.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CertEnrollRequest {
    pub csr_pem: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CertEnrollResponse {
    pub cert_pem: String,
    /// The issuing CA certificate.
    pub ca_pem: String,
    pub not_after: chrono::DateTime<chrono::Utc>,
}

/// The agent escrows a new LAPS password before it sets it locally.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LapsEscrow {
    pub account: String,
    pub password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobResult {
    pub exit_code: Option<i32>,
    pub output: String,
    pub success: bool,
}
