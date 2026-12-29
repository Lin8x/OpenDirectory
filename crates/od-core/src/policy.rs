//! Cross-platform policy engine.
//!
//! A policy is a list of *intents* ("lock the screen after 10 minutes"), not
//! Windows registry keys. The agent on each OS turns each intent into that
//! OS's native mechanism. This is how OpenDirectory replaces Group Policy on
//! machines that can't use GPOs (macOS, Linux, Windows Home).

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::model::OsFamily;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Setting {
    /// Minimum length for local account passwords.
    PasswordMinLength { length: u32 },
    /// Lock the screen after this many idle minutes.
    ScreenLock { minutes: u32 },
    /// Keep the host firewall turned on.
    Firewall { enabled: bool },
    /// Report whether the system disk is encrypted.
    DiskEncryption { required: bool },
    /// Keep automatic OS updates on.
    AutomaticUpdates { enabled: bool },
    /// Create local sign-in accounts for every member of a directory group.
    LocalAccounts { group_id: Uuid, admin: bool },
    /// Show a notice before sign-in.
    LoginBanner { title: String, text: String },
    /// Make sure these packages are installed (winget / Homebrew / apt / dnf).
    InstallPackages { packages: Vec<String> },
    /// Lock local accounts after repeated wrong passwords.
    AccountLockout { threshold: u32, duration_minutes: u32 },
    /// Require a new password after this many days (0 = never expires).
    PasswordMaxAge { days: u32 },
    /// Remember this many old passwords so they can't be reused.
    PasswordHistory { count: u32 },
    /// Require a mix of character types.
    PasswordComplexity { required: bool },
    /// USB mass storage: "allow", "read_only" or "block".
    UsbStorage { mode: String },
    /// Built-in Guest account.
    GuestAccount { enabled: bool },
    /// Remote Desktop / Screen Sharing.
    RemoteDesktop { enabled: bool },
    /// SSH server.
    SshServer { enabled: bool },
    /// Signing in automatically without a password.
    AutoLogin { allowed: bool },
    /// NTP server for the system clock.
    TimeServer { server: String },
    /// Don't show the last signed-in user name at the sign-in screen.
    HideLastUsername { enabled: bool },
    /// Turn off AutoRun/AutoPlay for removable media.
    DisableAutorun { enabled: bool },
    /// SMB version 1 protocol.
    Smb1 { enabled: bool },
    /// Link-Local Multicast Name Resolution.
    Llmnr { enabled: bool },
    /// Real-time antivirus protection.
    Antivirus { required: bool },
    /// SmartScreen (Windows) / Gatekeeper (macOS): block untrusted apps.
    AppReputation { enabled: bool },
    /// Record sign-in and account events in the OS security log.
    SecurityAuditing { enabled: bool },
    /// Delay updates for a pilot/broad ring (patch rings).
    UpdateDeferral { quality_days: u32, feature_days: u32 },
    /// Windows LAPS-style local administrator: the agent keeps a local admin
    /// account with a random password, rotates it, and escrows it (encrypted)
    /// on the Management Server.
    LocalAdminPassword { account: String, length: u32, rotate_days: u32 },
    /// Add a certificate authority to the computer's trusted roots.
    TrustedRootCertificate { name: String, pem: String },
    /// Request a machine certificate from the domain CA and renew it before
    /// it expires (Certificate Services Client: Auto-Enrollment).
    CertificateAutoEnrollment { renew_days: u32 },
    /// Run a library script at startup, at sign-in, on a schedule or once
    /// (GPO Scripts). Parameter values are passed as environment variables.
    RunScript {
        script_id: Uuid,
        trigger: crate::scripts::ScriptTrigger,
        #[serde(default)]
        params: std::collections::BTreeMap<String, String>,
    },
    /// Tell people this device is managed by the organization, and what IT
    /// can see and do. Shown at each new sign-in until acknowledged.
    ConsentNotice {
        title: String,
        text: String,
        /// Ask the user to press "I understand", and report who did and when.
        #[serde(default)]
        require_acknowledgement: bool,
    },
    /// What the signed-in user sees before an admin's remote shell or remote
    /// desktop session starts: "off", "notify" or "ask" (user must allow it).
    RemoteSessionConsent {
        mode: String,
        /// Allow sessions when nobody is signed in to ask.
        #[serde(default)]
        unattended_access: bool,
    },
    /// Let users chat with IT from the device (help desk).
    HelpDesk {
        enabled: bool,
        /// Other ways to reach IT, shown next to the chat (phone, email).
        #[serde(default)]
        contact: String,
    },
    /// Turn the Admin Center's remote tools on or off for these endpoints.
    RemoteTools {
        remote_shell: bool,
        remote_desktop: bool,
        /// Background mode: hidden desktop sessions the signed-in user
        /// doesn't see (and isn't asked about).
        #[serde(default = "on")]
        background_sessions: bool,
    },
    /// Turn the endpoint management tools on or off: services, software,
    /// processes and containers (including exec into containers).
    ManagementTools {
        #[serde(default = "on")]
        services: bool,
        #[serde(default = "on")]
        software: bool,
        #[serde(default = "on")]
        processes: bool,
        #[serde(default = "on")]
        containers: bool,
    },
    /// Software Installation: deploy, keep updated or uninstall apps with
    /// the OS package manager.
    SoftwareDeployment { packages: Vec<crate::manage::PackageRule> },

    // ---- Added in 0.22: the extended catalog (see `catalog_extended`).
    /// Days a password must be kept before it can be changed again.
    PasswordMinAge { days: u32 },
    /// The built-in Administrator account (Windows) / root password (Linux).
    BuiltinAdminAccount { enabled: bool },
    /// How many domain sign-ins Windows caches for offline use.
    CachedLogons { count: u32 },
    /// Require Ctrl+Alt+Del before signing in.
    CtrlAltDel { required: bool },
    /// Minutes sudo remembers a password (0 = ask every time).
    SudoTimeout { minutes: u32 },
    /// Windows User Account Control.
    UserAccountControl { enabled: bool, prompt_for_credentials: bool },
    /// Run LSASS as a protected process (RunAsPPL).
    LsaProtection { enabled: bool },
    /// Microsoft Defender cloud, PUA and network protection.
    DefenderProtection { cloud_protection: bool, pua_protection: bool, network_protection: bool },
    /// Microsoft Defender Attack Surface Reduction rules: "block", "audit" or "off".
    AttackSurfaceReduction { mode: String },
    /// Send NTLMv2 only; refuse LM and NTLM.
    NtlmV2Only { enabled: bool },
    /// Require SMB packet signing.
    SmbSigning { required: bool },
    /// PowerShell script block logging.
    PowershellLogging { enabled: bool },
    /// Audit process creation, with command lines.
    ProcessAuditing { enabled: bool },
    /// Maximum size of the system event logs.
    EventLogSize { max_mb: u32 },
    /// Log dropped firewall connections.
    FirewallLogging { enabled: bool },
    /// Bluetooth radio.
    Bluetooth { enabled: bool },
    /// Built-in and USB cameras.
    Camera { enabled: bool },
    /// Only administrators can install printer drivers (Point and Print).
    PrinterDriverRestriction { enabled: bool },
    /// The print spooler service.
    PrintSpooler { enabled: bool },
    /// NetBIOS over TCP/IP.
    Netbios { enabled: bool },
    /// System-wide web proxy ("host:port"); empty means connect directly.
    Proxy { server: String, bypass: String },
    /// Whether the OS may restart on its own after updates, and when.
    UpdateRestart { automatic: bool, hour: u32 },
    /// Leave drivers out of Windows quality updates.
    ExcludeDriverUpdates { enabled: bool },
    /// Chrome, Edge and Firefox home page and startup page.
    BrowserHomepage { url: String },
    /// The browsers' built-in password manager.
    BrowserPasswordManager { enabled: bool },
    /// Safe Browsing (Chrome) / SmartScreen (Edge).
    BrowserSafeBrowsing { enabled: bool },
    /// Incognito / InPrivate / private windows.
    BrowserPrivateBrowsing { allowed: bool },
    /// Signing in to the browser to sync data to a personal account.
    BrowserSync { allowed: bool },
    /// Minutes idle before the computer sleeps (0 = never).
    SleepTimeout { plugged_in_minutes: u32, on_battery_minutes: u32 },
    /// Minutes idle before the display turns off (0 = never).
    DisplayTimeout { plugged_in_minutes: u32, on_battery_minutes: u32 },
    /// Diagnostic data sent to the OS vendor: "off", "required" or "optional".
    DiagnosticData { mode: String },
    /// Time zone, as an IANA name like "America/New_York".
    TimeZone { zone: String },
    /// Windows consumer experiences (suggested apps, Store promotions).
    ConsumerFeatures { enabled: bool },
    /// Require Network Level Authentication for Remote Desktop.
    RdpNla { required: bool },
    /// sshd: root sign-in and password authentication.
    SshHardening { permit_root_login: bool, password_authentication: bool },
    /// A setting from a newer version. Agents skip it and report it as unsupported.
    #[serde(other)]
    Unknown,
}

fn on() -> bool {
    true
}

/// How [`Setting::RemoteSessionConsent`] treats a new remote session.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionConsent {
    Off,
    Notify,
    Ask,
}

impl SessionConsent {
    pub fn parse(mode: &str) -> SessionConsent {
        match mode {
            "notify" => SessionConsent::Notify,
            "ask" => SessionConsent::Ask,
            _ => SessionConsent::Off,
        }
    }
}

impl Setting {
    pub fn kind(&self) -> &'static str {
        match self {
            Setting::Unknown => "unknown",
            Setting::PasswordMinLength { .. } => "password_min_length",
            Setting::ScreenLock { .. } => "screen_lock",
            Setting::Firewall { .. } => "firewall",
            Setting::DiskEncryption { .. } => "disk_encryption",
            Setting::AutomaticUpdates { .. } => "automatic_updates",
            Setting::LocalAccounts { .. } => "local_accounts",
            Setting::LoginBanner { .. } => "login_banner",
            Setting::InstallPackages { .. } => "install_packages",
            Setting::RunScript { .. } => "run_script",
            Setting::LocalAdminPassword { .. } => "local_admin_password",
            Setting::TrustedRootCertificate { .. } => "trusted_root_certificate",
            Setting::CertificateAutoEnrollment { .. } => "certificate_auto_enrollment",
            Setting::AccountLockout { .. } => "account_lockout",
            Setting::PasswordMaxAge { .. } => "password_max_age",
            Setting::PasswordHistory { .. } => "password_history",
            Setting::PasswordComplexity { .. } => "password_complexity",
            Setting::UsbStorage { .. } => "usb_storage",
            Setting::GuestAccount { .. } => "guest_account",
            Setting::RemoteDesktop { .. } => "remote_desktop",
            Setting::SshServer { .. } => "ssh_server",
            Setting::AutoLogin { .. } => "auto_login",
            Setting::TimeServer { .. } => "time_server",
            Setting::HideLastUsername { .. } => "hide_last_username",
            Setting::DisableAutorun { .. } => "disable_autorun",
            Setting::Smb1 { .. } => "smb1",
            Setting::Llmnr { .. } => "llmnr",
            Setting::Antivirus { .. } => "antivirus",
            Setting::AppReputation { .. } => "app_reputation",
            Setting::SecurityAuditing { .. } => "security_auditing",
            Setting::UpdateDeferral { .. } => "update_deferral",
            Setting::ConsentNotice { .. } => "consent_notice",
            Setting::RemoteSessionConsent { .. } => "remote_session_consent",
            Setting::HelpDesk { .. } => "help_desk",
            Setting::RemoteTools { .. } => "remote_tools",
            Setting::ManagementTools { .. } => "management_tools",
            Setting::SoftwareDeployment { .. } => "software_deployment",
            Setting::PasswordMinAge { .. } => "password_min_age",
            Setting::BuiltinAdminAccount { .. } => "builtin_admin_account",
            Setting::CachedLogons { .. } => "cached_logons",
            Setting::CtrlAltDel { .. } => "ctrl_alt_del",
            Setting::SudoTimeout { .. } => "sudo_timeout",
            Setting::UserAccountControl { .. } => "user_account_control",
            Setting::LsaProtection { .. } => "lsa_protection",
            Setting::DefenderProtection { .. } => "defender_protection",
            Setting::AttackSurfaceReduction { .. } => "attack_surface_reduction",
            Setting::NtlmV2Only { .. } => "ntlm_v2_only",
            Setting::SmbSigning { .. } => "smb_signing",
            Setting::PowershellLogging { .. } => "powershell_logging",
            Setting::ProcessAuditing { .. } => "process_auditing",
            Setting::EventLogSize { .. } => "event_log_size",
            Setting::FirewallLogging { .. } => "firewall_logging",
            Setting::Bluetooth { .. } => "bluetooth",
            Setting::Camera { .. } => "camera",
            Setting::PrinterDriverRestriction { .. } => "printer_driver_restriction",
            Setting::PrintSpooler { .. } => "print_spooler",
            Setting::Netbios { .. } => "netbios",
            Setting::Proxy { .. } => "proxy",
            Setting::UpdateRestart { .. } => "update_restart",
            Setting::ExcludeDriverUpdates { .. } => "exclude_driver_updates",
            Setting::BrowserHomepage { .. } => "browser_homepage",
            Setting::BrowserPasswordManager { .. } => "browser_password_manager",
            Setting::BrowserSafeBrowsing { .. } => "browser_safe_browsing",
            Setting::BrowserPrivateBrowsing { .. } => "browser_private_browsing",
            Setting::BrowserSync { .. } => "browser_sync",
            Setting::SleepTimeout { .. } => "sleep_timeout",
            Setting::DisplayTimeout { .. } => "display_timeout",
            Setting::DiagnosticData { .. } => "diagnostic_data",
            Setting::TimeZone { .. } => "time_zone",
            Setting::ConsumerFeatures { .. } => "consumer_features",
            Setting::RdpNla { .. } => "rdp_nla",
            Setting::SshHardening { .. } => "ssh_hardening",
        }
    }

    /// Settings of these kinds add up across policies instead of the
    /// highest-priority one winning.
    pub fn accumulates(&self) -> bool {
        matches!(
            self,
            Setting::LocalAccounts { .. }
                | Setting::InstallPackages { .. }
                | Setting::SoftwareDeployment { .. }
                | Setting::RunScript { .. }
                | Setting::TrustedRootCertificate { .. }
        )
    }

    pub fn describe(&self) -> String {
        match self {
            Setting::Unknown => "A setting this version doesn't know".into(),
            Setting::PasswordMinLength { length } => format!("Passwords at least {length} characters"),
            Setting::ScreenLock { minutes } => format!("Lock screen after {minutes} min idle"),
            Setting::Firewall { enabled } => {
                if *enabled {
                    "Firewall on".into()
                } else {
                    "Firewall not enforced".into()
                }
            }
            Setting::DiskEncryption { required } => {
                if *required {
                    "Disk encryption required".into()
                } else {
                    "Disk encryption optional".into()
                }
            }
            Setting::AutomaticUpdates { enabled } => {
                if *enabled {
                    "Automatic updates on".into()
                } else {
                    "Automatic updates not enforced".into()
                }
            }
            Setting::LocalAccounts { admin, .. } => {
                if *admin {
                    "Sign-in accounts for a group (as admins)".into()
                } else {
                    "Sign-in accounts for a group".into()
                }
            }
            Setting::LoginBanner { title, .. } => format!("Login notice: {title}"),
            Setting::InstallPackages { packages } => format!("Install {}", packages.join(", ")),
            Setting::RunScript { trigger, .. } => format!("Run a script {}", trigger.describe()),
            Setting::TrustedRootCertificate { name, .. } => format!("Trust the {name} certificate authority"),
            Setting::CertificateAutoEnrollment { renew_days } => {
                format!("Enroll a machine certificate and renew it {renew_days} days before it expires")
            }
            Setting::LocalAdminPassword { account, rotate_days, .. } => {
                format!("Rotate {account}'s password every {rotate_days} days (LAPS)")
            }
            Setting::AccountLockout { threshold, duration_minutes } => {
                format!("Lock accounts for {duration_minutes} min after {threshold} wrong passwords")
            }
            Setting::PasswordMaxAge { days: 0 } => "Passwords never expire".into(),
            Setting::PasswordMaxAge { days } => format!("Passwords expire after {days} days"),
            Setting::PasswordHistory { count } => format!("Remember {count} previous passwords"),
            Setting::PasswordComplexity { required } => onoff(*required, "Complex passwords required", "Password complexity not enforced"),
            Setting::UsbStorage { mode } => match mode.as_str() {
                "block" => "USB storage blocked".into(),
                "read_only" => "USB storage read-only".into(),
                _ => "USB storage allowed".into(),
            },
            Setting::GuestAccount { enabled } => onoff(*enabled, "Guest account on", "Guest account off"),
            Setting::RemoteDesktop { enabled } => onoff(*enabled, "Remote Desktop on", "Remote Desktop off"),
            Setting::SshServer { enabled } => onoff(*enabled, "SSH server on", "SSH server off"),
            Setting::AutoLogin { allowed } => onoff(*allowed, "Automatic sign-in allowed", "Automatic sign-in off"),
            Setting::TimeServer { server } => format!("Time from {server}"),
            Setting::HideLastUsername { enabled } => onoff(*enabled, "Last user name hidden", "Last user name shown"),
            Setting::DisableAutorun { enabled } => onoff(*enabled, "AutoRun off", "AutoRun not enforced"),
            Setting::Smb1 { enabled } => onoff(*enabled, "SMBv1 on", "SMBv1 off"),
            Setting::Llmnr { enabled } => onoff(*enabled, "LLMNR on", "LLMNR off"),
            Setting::Antivirus { required } => onoff(*required, "Real-time antivirus required", "Antivirus not enforced"),
            Setting::AppReputation { enabled } => onoff(*enabled, "Untrusted apps blocked", "App reputation not enforced"),
            Setting::SecurityAuditing { enabled } => onoff(*enabled, "Security auditing on", "Security auditing not enforced"),
            Setting::UpdateDeferral { quality_days, feature_days } => {
                format!("Defer quality updates {quality_days} d, feature updates {feature_days} d")
            }
            Setting::ConsentNotice { title, require_acknowledgement, .. } => {
                if *require_acknowledgement {
                    format!("Managed-device notice \"{title}\" (users must acknowledge)")
                } else {
                    format!("Managed-device notice \"{title}\"")
                }
            }
            Setting::RemoteSessionConsent { mode, unattended_access } => {
                let base = match SessionConsent::parse(mode) {
                    SessionConsent::Ask => "Users must allow remote sessions",
                    SessionConsent::Notify => "Users are told when a remote session starts",
                    SessionConsent::Off => "No prompt for remote sessions",
                };
                if *unattended_access {
                    format!("{base}; unattended access allowed")
                } else {
                    base.into()
                }
            }
            Setting::HelpDesk { enabled, .. } => onoff(*enabled, "Help desk chat on", "Help desk chat off"),
            Setting::RemoteTools { remote_shell, remote_desktop, background_sessions } => {
                let base = match (remote_shell, remote_desktop) {
                    (true, true) => "Remote shell and remote desktop allowed",
                    (true, false) => "Remote shell allowed, remote desktop off",
                    (false, true) => "Remote desktop allowed, remote shell off",
                    (false, false) => "Remote shell and remote desktop off",
                };
                if *remote_desktop && !background_sessions {
                    format!("{base} (background mode off)")
                } else {
                    base.into()
                }
            }
            Setting::ManagementTools { services, software, processes, containers } => {
                let all = [(*services, "services"), (*software, "software"), (*processes, "processes"), (*containers, "containers")];
                let off: Vec<&str> = all.iter().filter(|(v, _)| !v).map(|(_, n)| *n).collect();
                if off.is_empty() {
                    "All management tools allowed".into()
                } else {
                    format!("Management tools off: {}", off.join(", "))
                }
            }
            Setting::SoftwareDeployment { packages } => {
                let part = |e: &str, verb: &str| {
                    let v: Vec<&str> = packages.iter().filter(|p| p.ensure == e).map(|p| p.name.as_str()).collect();
                    (!v.is_empty()).then(|| format!("{verb} {}", v.join(", ")))
                };
                let v: Vec<String> = [part("present", "Install"), part("latest", "Keep updated"), part("absent", "Uninstall")]
                    .into_iter()
                    .flatten()
                    .collect();
                if v.is_empty() {
                    "No software deployed".into()
                } else {
                    v.join("; ")
                }
            }
            Setting::PasswordMinAge { days: 0 } => "Passwords can be changed any time".into(),
            Setting::PasswordMinAge { days } => format!("Passwords kept at least {days} days"),
            Setting::BuiltinAdminAccount { enabled } => onoff(*enabled, "Built-in Administrator on", "Built-in Administrator off"),
            Setting::CachedLogons { count } => format!("Cache {count} domain sign-ins"),
            Setting::CtrlAltDel { required } => onoff(*required, "Ctrl+Alt+Del required to sign in", "Ctrl+Alt+Del not required"),
            Setting::SudoTimeout { minutes: 0 } => "sudo asks for a password every time".into(),
            Setting::SudoTimeout { minutes } => format!("sudo remembers the password for {minutes} min"),
            Setting::UserAccountControl { enabled: false, .. } => "UAC not enforced".into(),
            Setting::UserAccountControl { prompt_for_credentials, .. } => {
                onoff(*prompt_for_credentials, "UAC on, admins re-enter credentials", "UAC on, admins confirm")
            }
            Setting::LsaProtection { enabled } => onoff(*enabled, "LSA protection on", "LSA protection not enforced"),
            Setting::DefenderProtection { cloud_protection, pua_protection, network_protection } => {
                let all = [(*cloud_protection, "cloud"), (*pua_protection, "PUA"), (*network_protection, "network")];
                let on: Vec<&str> = all.iter().filter(|(v, _)| *v).map(|(_, n)| *n).collect();
                if on.is_empty() {
                    "Defender extras not enforced".into()
                } else {
                    format!("Defender {} protection on", on.join(", "))
                }
            }
            Setting::AttackSurfaceReduction { mode } => match mode.as_str() {
                "block" => "ASR rules block".into(),
                "audit" => "ASR rules audit".into(),
                _ => "ASR rules off".into(),
            },
            Setting::NtlmV2Only { enabled } => onoff(*enabled, "NTLMv2 only (LM and NTLM refused)", "NTLM level not enforced"),
            Setting::SmbSigning { required } => onoff(*required, "SMB signing required", "SMB signing not enforced"),
            Setting::PowershellLogging { enabled } => {
                onoff(*enabled, "PowerShell script block logging on", "PowerShell logging not enforced")
            }
            Setting::ProcessAuditing { enabled } => onoff(*enabled, "Process creation auditing on", "Process auditing not enforced"),
            Setting::EventLogSize { max_mb } => format!("Event logs up to {max_mb} MB"),
            Setting::FirewallLogging { enabled } => onoff(*enabled, "Firewall logs dropped connections", "Firewall logging off"),
            Setting::Bluetooth { enabled } => onoff(*enabled, "Bluetooth allowed", "Bluetooth off"),
            Setting::Camera { enabled } => onoff(*enabled, "Camera allowed", "Camera off"),
            Setting::PrinterDriverRestriction { enabled } => {
                onoff(*enabled, "Only admins install printer drivers", "Printer driver installs not restricted")
            }
            Setting::PrintSpooler { enabled } => onoff(*enabled, "Print spooler on", "Print spooler off"),
            Setting::Netbios { enabled } => onoff(*enabled, "NetBIOS over TCP/IP on", "NetBIOS over TCP/IP off"),
            Setting::Proxy { server, .. } if server.trim().is_empty() => "No proxy (direct connection)".into(),
            Setting::Proxy { server, .. } => format!("Proxy {server}"),
            Setting::UpdateRestart { automatic: false, .. } => "No automatic restart after updates".into(),
            Setting::UpdateRestart { hour, .. } => format!("Restart after updates at {hour:02}:00"),
            Setting::ExcludeDriverUpdates { enabled } => {
                onoff(*enabled, "Drivers left out of Windows Update", "Drivers come from Windows Update")
            }
            Setting::BrowserHomepage { url } => format!("Browser home page {url}"),
            Setting::BrowserPasswordManager { enabled } => onoff(*enabled, "Browser password manager on", "Browser password manager off"),
            Setting::BrowserSafeBrowsing { enabled } => onoff(*enabled, "Safe Browsing on", "Safe Browsing off"),
            Setting::BrowserPrivateBrowsing { allowed } => onoff(*allowed, "Private browsing allowed", "Private browsing off"),
            Setting::BrowserSync { allowed } => onoff(*allowed, "Browser sync allowed", "Browser sync off"),
            Setting::SleepTimeout { plugged_in_minutes, on_battery_minutes } => {
                format!("Sleep {} plugged in, {} on battery", mins(*plugged_in_minutes), mins(*on_battery_minutes))
            }
            Setting::DisplayTimeout { plugged_in_minutes, on_battery_minutes } => {
                format!("Display off {} plugged in, {} on battery", mins(*plugged_in_minutes), mins(*on_battery_minutes))
            }
            Setting::DiagnosticData { mode } => match mode.as_str() {
                "off" => "Diagnostic data off".into(),
                "optional" => "Optional diagnostic data allowed".into(),
                _ => "Required diagnostic data only".into(),
            },
            Setting::TimeZone { zone } => format!("Time zone {zone}"),
            Setting::ConsumerFeatures { enabled } => onoff(*enabled, "Consumer experiences on", "Consumer experiences off"),
            Setting::RdpNla { required } => onoff(*required, "Remote Desktop requires NLA", "RDP NLA not enforced"),
            Setting::SshHardening { permit_root_login, password_authentication } => format!(
                "SSH: root sign-in {}, passwords {}",
                if *permit_root_login { "allowed" } else { "denied" },
                if *password_authentication { "allowed" } else { "denied (keys only)" }
            ),
        }
    }
}

fn mins(m: u32) -> String {
    if m == 0 {
        "never".into()
    } else {
        format!("after {m} min")
    }
}

fn onoff(on: bool, yes: &str, no: &str) -> String {
    if on { yes } else { no }.to_string()
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PolicyTargets {
    /// Apply to every enrolled endpoint.
    #[serde(default)]
    pub all_endpoints: bool,
    /// Apply to endpoints in these OUs (and their child OUs).
    #[serde(default)]
    pub ou_ids: Vec<Uuid>,
    /// Also apply to these endpoints directly, wherever they are.
    #[serde(default)]
    pub endpoint_ids: Vec<Uuid>,
    /// Only apply on these platforms; empty means every platform. Works like
    /// a WMI filter on a GPO link.
    #[serde(default)]
    pub os_families: Vec<OsFamily>,
}

/// The endpoint a policy is being resolved for.
#[derive(Debug, Clone, Copy, Default)]
pub struct PolicyScope {
    pub endpoint_id: Option<Uuid>,
    pub ou_id: Option<Uuid>,
    pub os: Option<OsFamily>,
}

impl PolicyScope {
    pub fn ou(ou_id: Option<Uuid>) -> PolicyScope {
        PolicyScope { ou_id, ..Default::default() }
    }
    pub fn endpoint(e: &crate::model::Endpoint) -> PolicyScope {
        PolicyScope { endpoint_id: Some(e.id), ou_id: e.ou_id, os: Some(e.os) }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Policy {
    pub id: Uuid,
    pub name: String,
    pub description: String,
    pub enabled: bool,
    /// Lower number wins when two policies set the same thing (like GPO link order).
    pub priority: i32,
    pub targets: PolicyTargets,
    pub settings: Vec<Setting>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// How a setting is enforced on an OS.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SupportLevel {
    /// The agent enforces it.
    Enforced,
    /// The agent checks and reports it but doesn't change it.
    ReportOnly,
    Unsupported,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformSupport {
    pub os: OsFamily,
    pub level: SupportLevel,
    /// The native mechanism used, in plain words.
    pub mechanism: &'static str,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogEntry {
    pub kind: &'static str,
    pub title: &'static str,
    pub category: &'static str,
    /// One plain-language sentence for newcomers.
    pub summary: &'static str,
    /// What a Windows admin would call it.
    pub ad_equivalent: &'static str,
    pub support: Vec<PlatformSupport>,
    /// A sensible default value, used by the editor.
    pub default: Setting,
    /// Allowed values for text fields that are really a choice.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub choices: Vec<FieldChoice>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FieldChoice {
    pub field: &'static str,
    /// (value, label)
    pub options: Vec<(&'static str, &'static str)>,
}

fn ps(os: OsFamily, level: SupportLevel, mechanism: &'static str) -> PlatformSupport {
    PlatformSupport { os, level, mechanism }
}

/// Every setting the policy editor offers, with plain-language help and the
/// native mechanism used on each OS.
pub fn catalog() -> Vec<CatalogEntry> {
    let mut c = catalog_desktop();
    // What the Android agent can do without Device Owner rights: report.
    for (kind, mech) in [
        ("screen_lock", "Reports whether a screen lock (PIN, pattern or password) is set"),
        ("disk_encryption", "Reports storage encryption (always on since Android 10)"),
    ] {
        if let Some(e) = c.iter_mut().find(|e| e.kind == kind) {
            e.support.push(ps(OsFamily::Android, SupportLevel::ReportOnly, mech));
        }
    }
    c.extend(catalog_extended());
    c.extend(catalog_end_user());
    c
}

fn catalog_desktop() -> Vec<CatalogEntry> {
    use OsFamily::*;
    use SupportLevel::*;
    vec![
        CatalogEntry {
            kind: "local_accounts",
            title: "Sign-in accounts",
            category: "Accounts",
            summary: "Lets members of a directory group sign in to these computers with their OpenDirectory username and password. Works on Windows Home too.",
            ad_equivalent: "Domain logon / Restricted Groups",
            support: vec![
                ps(Windows, Enforced, "Local accounts via the LocalAccounts PowerShell module"),
                ps(Macos, Enforced, "Local accounts via dscl and dseditgroup"),
                ps(Linux, Enforced, "Local accounts via useradd, chpasswd and the sudo/wheel group"),
            ],
            choices: vec![],
            default: Setting::LocalAccounts { group_id: Uuid::nil(), admin: false },
        },
        CatalogEntry {
            kind: "password_min_length",
            title: "Minimum password length",
            category: "Accounts",
            summary: "Rejects new local passwords shorter than this. Longer passwords are the single best defense against guessing.",
            ad_equivalent: "Password Policy: Minimum password length",
            support: vec![
                ps(Windows, Enforced, "net accounts /minpwlen"),
                ps(Macos, Enforced, "pwpolicy global account policy"),
                ps(Linux, Enforced, "pam_pwquality minlen in /etc/security/pwquality.conf"),
            ],
            choices: vec![],
            default: Setting::PasswordMinLength { length: 12 },
        },
        CatalogEntry {
            kind: "screen_lock",
            title: "Automatic screen lock",
            category: "Security",
            summary: "Locks the computer after it has been idle, so an unattended desk can't be used by someone else.",
            ad_equivalent: "Interactive logon: Machine inactivity limit",
            support: vec![
                ps(Windows, Enforced, "InactivityTimeoutSecs machine policy"),
                ps(Macos, Enforced, "Screen saver idle time with password on wake"),
                ps(Linux, Enforced, "GNOME dconf system defaults (idle-delay, lock-enabled)"),
            ],
            choices: vec![],
            default: Setting::ScreenLock { minutes: 10 },
        },
        CatalogEntry {
            kind: "firewall",
            title: "Firewall",
            category: "Security",
            summary: "Keeps the built-in firewall switched on so the computer doesn't accept unexpected network connections.",
            ad_equivalent: "Windows Defender Firewall: Protect all network connections",
            support: vec![
                ps(Windows, Enforced, "netsh advfirewall, all profiles"),
                ps(Macos, Enforced, "Application Firewall (socketfilterfw)"),
                ps(Linux, Enforced, "ufw or firewalld, whichever is installed"),
            ],
            choices: vec![],
            default: Setting::Firewall { enabled: true },
        },
        CatalogEntry {
            kind: "disk_encryption",
            title: "Disk encryption",
            category: "Security",
            summary: "Checks that the system drive is encrypted, so a lost or stolen laptop doesn't leak data. Turning it on needs the user present, so this reports rather than forces it.",
            ad_equivalent: "BitLocker Drive Encryption",
            support: vec![
                ps(Windows, ReportOnly, "BitLocker status (Get-BitLockerVolume)"),
                ps(Macos, ReportOnly, "FileVault status (fdesetup)"),
                ps(Linux, ReportOnly, "LUKS on the root filesystem (lsblk)"),
            ],
            choices: vec![],
            default: Setting::DiskEncryption { required: true },
        },
        CatalogEntry {
            kind: "automatic_updates",
            title: "Automatic updates",
            category: "Maintenance",
            summary: "Keeps operating-system security updates installing on their own.",
            ad_equivalent: "Configure Automatic Updates",
            support: vec![
                ps(Windows, Enforced, "Windows Update AU policy (NoAutoUpdate = 0)"),
                ps(Macos, Enforced, "Software Update automatic check, download and install preferences"),
                ps(Linux, Enforced, "unattended-upgrades (Debian/Ubuntu) or dnf-automatic (Fedora/RHEL)"),
            ],
            choices: vec![],
            default: Setting::AutomaticUpdates { enabled: true },
        },
        CatalogEntry {
            kind: "login_banner",
            title: "Login notice",
            category: "Compliance",
            summary: "Shows a message before anyone signs in, for example an acceptable-use notice.",
            ad_equivalent: "Interactive logon: Message title/text for users attempting to log on",
            support: vec![
                ps(Windows, Enforced, "LegalNoticeCaption / LegalNoticeText"),
                ps(Macos, Enforced, "/Library/Security/PolicyBanner.txt"),
                ps(Linux, Enforced, "/etc/issue and /etc/issue.net"),
            ],
            choices: vec![],
            default: Setting::LoginBanner { title: "Authorized use only".into(), text: "This computer belongs to our organization. Activity may be monitored.".into() },
        },
        CatalogEntry {
            kind: "install_packages",
            title: "Required software",
            category: "Software",
            summary: "Installs these apps if they're missing, using each OS's package manager. Package names differ per OS, so list each one you need.",
            ad_equivalent: "Software Installation (GPO) / Configuration Manager",
            support: vec![
                ps(Windows, Enforced, "winget"),
                ps(Macos, Enforced, "Homebrew (if installed)"),
                ps(Linux, Enforced, "apt, dnf, zypper or pacman"),
            ],
            choices: vec![],
            default: Setting::InstallPackages { packages: vec![] },
        },
        CatalogEntry {
            kind: "run_script",
            title: "Scripts (startup, sign-in, scheduled)",
            category: "Scripts",
            summary: "Runs a script from your Script Library on every endpoint this GPO applies to: when the computer starts, when someone signs in, on a schedule, or once.",
            ad_equivalent: "Computer/User Configuration > Windows Settings > Scripts",
            support: vec![
                ps(Windows, Enforced, "Endpoint Agent runs it as SYSTEM"),
                ps(Macos, Enforced, "Endpoint Agent runs it as root"),
                ps(Linux, Enforced, "Endpoint Agent runs it as root"),
            ],
            choices: vec![],
            default: Setting::RunScript { script_id: Uuid::nil(), trigger: crate::scripts::ScriptTrigger::Startup, params: Default::default() },
        },
        e(
            "trusted_root_certificate", "Trusted root certificate", "Security",
            "Adds a certificate authority, such as this domain's own CA, to every computer's trusted roots, so internal websites and services using its certificates are trusted.",
            "Public Key Policies: Trusted Root Certification Authorities",
            [(Enforced, "certutil -addstore Root"), (Enforced, "security add-trusted-cert (System keychain)"), (Enforced, "update-ca-certificates or update-ca-trust")],
            Setting::TrustedRootCertificate { name: "Organization Root CA".into(), pem: String::new() },
        ),
        e(
            "certificate_auto_enrollment", "Machine certificate auto-enrollment", "Security",
            "Each endpoint creates its own key, requests a computer certificate from the domain certificate authority (Network Services > Certificate Authority) and renews it automatically. Use it for 802.1X EAP-TLS, VPN or mutual TLS. The key never leaves the endpoint.",
            "Certificate Services Client: Auto-Enrollment",
            [(Enforced, "Files in ProgramData\\OpenDirectory\\agent\\certs (not imported into the Windows certificate store yet)"), (Enforced, "Files in the agent folder, imported into the System keychain"), (Enforced, "Files in /var/lib/opendirectory-agent/certs")],
            Setting::CertificateAutoEnrollment { renew_days: 30 },
        ),
        e(
            "local_admin_password", "Local admin password rotation (LAPS)", "Accounts",
            "Keeps a local administrator account on every endpoint with its own random password, rotates it on a schedule, and stores it encrypted on the Management Server. Admins can look it up (audited) when they need to sign in locally.",
            "Windows LAPS: Configure password backup directory / Password settings",
            [(Enforced, "Local account via the LocalAccounts module"), (Enforced, "Local account via dscl"), (Enforced, "Local account via useradd and chpasswd")],
            Setting::LocalAdminPassword { account: "odadmin".into(), length: 20, rotate_days: 30 },
        ),
        e(
            "account_lockout", "Account lockout", "Accounts",
            "Locks a local account for a while after too many wrong passwords, which stops password-guessing attacks.",
            "Account Lockout Policy: threshold and duration",
            [(Enforced, "net accounts /lockoutthreshold /lockoutduration"), (Enforced, "pwpolicy maxFailedLoginAttempts and minutesUntilFailedLoginReset"), (Enforced, "pam_faillock deny and unlock_time (faillock.conf)")],
            Setting::AccountLockout { threshold: 5, duration_minutes: 15 },
        ),
        e(
            "password_max_age", "Maximum password age", "Accounts",
            "Makes people choose a new password after this many days. Current guidance (NIST) prefers long passwords that don't expire unless there's a breach, so 0 (never) is a valid choice.",
            "Password Policy: Maximum password age",
            [(Enforced, "net accounts /maxpwage"), (Enforced, "pwpolicy maxMinutesUntilChangePassword"), (Enforced, "PASS_MAX_DAYS in /etc/login.defs and chage for managed accounts")],
            Setting::PasswordMaxAge { days: 0 },
        ),
        e(
            "password_history", "Password history", "Accounts",
            "Remembers previous passwords so people can't switch back to an old one.",
            "Password Policy: Enforce password history",
            [(Enforced, "net accounts /uniquepw"), (Enforced, "pwpolicy usingHistory"), (Enforced, "pam_pwhistory remember (pwhistory.conf)")],
            Setting::PasswordHistory { count: 10 },
        ),
        e(
            "password_complexity", "Password complexity", "Accounts",
            "Requires passwords to mix upper-case, lower-case, digits and symbols. Length matters more, so pair this with a minimum length.",
            "Password must meet complexity requirements",
            [(Enforced, "Local security policy (secedit) PasswordComplexity"), (Enforced, "pwpolicy requiresAlpha and requiresNumeric"), (Enforced, "pam_pwquality minclass = 3")],
            Setting::PasswordComplexity { required: true },
        ),
        CatalogEntry {
            kind: "usb_storage",
            title: "USB storage",
            category: "Devices",
            summary: "Controls USB drives and memory sticks. Read-only lets people open files but not copy data out; block stops USB storage entirely. Keyboards and mice keep working.",
            ad_equivalent: "Removable Storage Access / Removable Disks: Deny write access",
            support: vec![
                ps(Windows, Enforced, "RemovableStorageDevices policy (Deny_Write / Deny_All)"),
                ps(Macos, ReportOnly, "Needs an MDM configuration profile; reports only"),
                ps(Linux, Enforced, "usb-storage kernel module blocked via modprobe.d (block); read-only via udev rule"),
            ],
            default: Setting::UsbStorage { mode: "read_only".into() },
            choices: vec![FieldChoice { field: "mode", options: vec![("allow", "Allow"), ("read_only", "Read-only"), ("block", "Block")] }],
        },
        e(
            "guest_account", "Guest account", "Accounts",
            "The built-in Guest account lets anyone use the computer without a password. Turn it off on managed computers.",
            "Accounts: Guest account status",
            [(Enforced, "net user Guest /active:no"), (Enforced, "com.apple.loginwindow GuestEnabled"), (Enforced, "LightDM allow-guest / GDM (no guest by default)")],
            Setting::GuestAccount { enabled: false },
        ),
        e(
            "remote_desktop", "Remote Desktop", "Remote access",
            "Lets people connect to this computer's screen from elsewhere. Turn off unless your IT team uses it.",
            "Allow users to connect remotely by using Remote Desktop Services",
            [(Enforced, "fDenyTSConnections and the Remote Desktop firewall group"), (Enforced, "Screen Sharing launch daemon"), (Enforced, "gnome-remote-desktop / xrdp service")],
            Setting::RemoteDesktop { enabled: false },
        ),
        e(
            "ssh_server", "SSH server", "Remote access",
            "Allows command-line sign-in over the network with SSH. Usually on for servers and off for laptops.",
            "OpenSSH Server (Windows optional feature)",
            [(Enforced, "sshd service (OpenSSH Server)"), (Enforced, "Remote Login (systemsetup -setremotelogin)"), (Enforced, "sshd / ssh systemd service")],
            Setting::SshServer { enabled: false },
        ),
        e(
            "auto_login", "Automatic sign-in", "Accounts",
            "Automatic sign-in skips the password at startup, so anyone who turns the computer on is signed in. Turn it off.",
            "AutoAdminLogon",
            [(Enforced, "Winlogon AutoAdminLogon = 0"), (Enforced, "Removes loginwindow autoLoginUser"), (Enforced, "GDM AutomaticLoginEnable / LightDM autologin-user")],
            Setting::AutoLogin { allowed: false },
        ),
        e(
            "time_server", "Time server (NTP)", "System",
            "Keeps the clock in sync with a time server. Correct time matters for sign-in (Kerberos), logs and certificates.",
            "Configure Windows NTP Client: NtpServer",
            [(Enforced, "w32tm /config /manualpeerlist"), (Enforced, "systemsetup -setnetworktimeserver"), (Enforced, "systemd-timesyncd NTP= or chrony")],
            Setting::TimeServer { server: "pool.ntp.org".into() },
        ),
        e(
            "hide_last_username", "Hide last user name", "Security",
            "The sign-in screen asks for a user name instead of showing who signed in last, so attackers learn less.",
            "Interactive logon: Don't display last signed-in",
            [(Enforced, "DontDisplayLastUserName"), (Enforced, "loginwindow SHOWFULLNAME (name and password fields)"), (Enforced, "GDM disable-user-list")],
            Setting::HideLastUsername { enabled: true },
        ),
        e(
            "disable_autorun", "Turn off AutoRun", "Devices",
            "Stops programs on USB drives and discs from starting by themselves when inserted, a classic way malware spreads.",
            "Turn off AutoPlay / NoDriveTypeAutoRun",
            [(Enforced, "NoDriveTypeAutoRun = 255, NoAutorun = 1"), (Enforced, "Not applicable: macOS never auto-runs media"), (Enforced, "GNOME autorun-never")],
            Setting::DisableAutorun { enabled: true },
        ),
        e(
            "smb1", "SMBv1 protocol", "Network",
            "SMB version 1 is an old, insecure file-sharing protocol (WannaCry spread through it). Keep it off.",
            "SMB 1.0/CIFS File Sharing Support",
            [(Enforced, "Set-SmbServerConfiguration -EnableSMB1Protocol and the SMB1 optional feature"), (Enforced, "Not applicable: macOS doesn't serve SMBv1"), (Enforced, "Samba server min protocol = SMB2 (if Samba is installed)")],
            Setting::Smb1 { enabled: false },
        ),
        e(
            "llmnr", "LLMNR name resolution", "Network",
            "LLMNR lets computers answer name lookups on the local network, which attackers abuse to capture passwords. Turn it off when you have DNS.",
            "Turn off multicast name resolution",
            [(Enforced, "DNSClient EnableMulticast = 0"), (Enforced, "Not applicable: macOS doesn't use LLMNR"), (Enforced, "systemd-resolved LLMNR=no")],
            Setting::Llmnr { enabled: false },
        ),
        e(
            "antivirus", "Real-time antivirus", "Security",
            "Requires real-time malware protection. Windows uses Microsoft Defender; macOS has XProtect built in; on Linux it reports whether ClamAV's on-access scanner runs.",
            "Microsoft Defender Antivirus: Turn on real-time protection",
            [(Enforced, "Set-MpPreference -DisableRealtimeMonitoring $false"), (ReportOnly, "XProtect (always on); reports its status"), (ReportOnly, "Reports clamav-daemon / clamonacc status")],
            Setting::Antivirus { required: true },
        ),
        e(
            "app_reputation", "Block untrusted apps", "Security",
            "Warns about or blocks apps and downloads that aren't from identified developers.",
            "Windows Defender SmartScreen",
            [(Enforced, "SmartScreen EnableSmartScreen = 1"), (Enforced, "Gatekeeper (spctl --global-enable)"), (Unsupported, "No built-in equivalent")],
            Setting::AppReputation { enabled: true },
        ),
        e(
            "security_auditing", "Security auditing", "Auditing",
            "Records sign-ins, failed sign-ins and account changes in the computer's security log, so incidents can be investigated.",
            "Advanced Audit Policy: Logon/Logoff and Account Management",
            [(Enforced, "auditpol success and failure for logon and account management"), (ReportOnly, "Unified log records sign-ins by default"), (Enforced, "auditd service enabled (if installed)")],
            Setting::SecurityAuditing { enabled: true },
        ),
        e(
            "update_deferral", "Update deferral (patch rings)", "Updates",
            "Delays updates so a pilot group gets them first. Use a GPO with 0 days for the pilot OU and 7 or more for everyone else.",
            "Windows Update for Business: Select when Quality/Feature Updates are received",
            [(Enforced, "DeferQualityUpdatesPeriodInDays / DeferFeatureUpdatesPeriodInDays"), (ReportOnly, "Needs an MDM profile (enforcedSoftwareUpdateDelay); reports only"), (Unsupported, "Use a scheduled script from the Script Library")],
            Setting::UpdateDeferral { quality_days: 7, feature_days: 30 },
        ),
    ]
}

/// The extended catalog (0.22): more of the settings admins reach for in
/// Group Policy, Intune and macOS/Linux hardening guides.
fn catalog_extended() -> Vec<CatalogEntry> {
    use SupportLevel::*;
    const NA_MAC: &str = "Not applicable on macOS";
    const NA_LINUX: &str = "Not applicable on Linux";
    const BROWSER_WIN: &str = "Chrome, Edge and Firefox policies under HKLM\\SOFTWARE\\Policies";
    const BROWSER_MAC: &str = "Chrome and Edge Managed Preferences; Firefox policies.json in the app bundle";
    const BROWSER_LINUX: &str = "Chrome, Chromium and Edge managed policy JSON; Firefox /etc/firefox/policies";
    vec![
        // ---------------------------------------------------------- Accounts
        e(
            "password_min_age", "Minimum password age", "Accounts",
            "How many days a password must be kept before it can be changed again. Stops people cycling through the password history to get back to an old favorite.",
            "Password Policy: Minimum password age",
            [(Enforced, "net accounts /minpwage"), (Unsupported, "pwpolicy has no minimum password age"), (Enforced, "PASS_MIN_DAYS in /etc/login.defs (new passwords)")],
            Setting::PasswordMinAge { days: 1 },
        ),
        e(
            "builtin_admin_account", "Built-in administrator account", "Accounts",
            "Turns off the well-known built-in Administrator (Windows) or the root password (Linux), so attackers can't guess its password. Use named admin accounts or LAPS instead.",
            "Accounts: Administrator account status",
            [(Enforced, "Disables the local account with the -500 SID"), (ReportOnly, "Reports whether the root user is enabled"), (Enforced, "Locks the root password (passwd -l root)")],
            Setting::BuiltinAdminAccount { enabled: false },
        ),
        e(
            "cached_logons", "Cached domain sign-ins", "Accounts",
            "How many previous domain sign-ins a computer remembers so people can sign in while away from the network. Lower is safer; 0 stops offline sign-in.",
            "Interactive logon: Number of previous logons to cache",
            [(Enforced, "Winlogon CachedLogonsCount"), (Unsupported, NA_MAC), (Unsupported, "Set SSSD cache_credentials instead")],
            Setting::CachedLogons { count: 4 },
        ),
        e(
            "ctrl_alt_del", "Require Ctrl+Alt+Del", "Accounts",
            "People press Ctrl+Alt+Del before signing in. Only Windows can trap that key combination, so a fake sign-in screen can't capture the password.",
            "Interactive logon: Do not require CTRL+ALT+DEL (Disabled)",
            [(Enforced, "Winlogon DisableCAD = 0"), (Unsupported, NA_MAC), (Unsupported, NA_LINUX)],
            Setting::CtrlAltDel { required: true },
        ),
        e(
            "sudo_timeout", "sudo password timeout", "Accounts",
            "How many minutes sudo remembers an admin's password before asking again. 0 asks for every command.",
            "sudoers: Defaults timestamp_timeout",
            [(Unsupported, "Not applicable: UAC asks every time"), (Enforced, "/etc/sudoers.d/opendirectory (checked with visudo)"), (Enforced, "/etc/sudoers.d/opendirectory (checked with visudo)")],
            Setting::SudoTimeout { minutes: 5 },
        ),
        // ---------------------------------------------------------- Security
        e(
            "user_account_control", "User Account Control (UAC)", "Security",
            "Admins run as standard users until they approve an elevation prompt on the secure desktop. Optionally they must type their credentials instead of just clicking Yes.",
            "User Account Control: Run all administrators in Admin Approval Mode / Behavior of the elevation prompt for administrators",
            [(Enforced, "EnableLUA, ConsentPromptBehaviorAdmin, PromptOnSecureDesktop"), (Unsupported, "Not applicable: see sudo password timeout"), (Unsupported, "Not applicable: see sudo password timeout")],
            Setting::UserAccountControl { enabled: true, prompt_for_credentials: false },
        ),
        e(
            "lsa_protection", "LSA protection", "Security",
            "Runs the Local Security Authority (LSASS) as a protected process, which blocks credential-dumping tools like Mimikatz. Takes effect after a restart.",
            "Configure LSASS to run as a protected process (RunAsPPL)",
            [(Enforced, "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Lsa RunAsPPL = 1"), (Unsupported, NA_MAC), (Unsupported, NA_LINUX)],
            Setting::LsaProtection { enabled: true },
        ),
        e(
            "defender_protection", "Microsoft Defender protection features", "Security",
            "Turns on Defender's cloud-delivered protection, blocking of potentially unwanted apps (PUA) and network protection (blocks connections to malicious sites).",
            "Microsoft Defender Antivirus: MAPS, PUA protection, Network protection",
            [(Enforced, "Set-MpPreference MAPSReporting, PUAProtection, EnableNetworkProtection"), (Unsupported, "Microsoft Defender for Endpoint needs its own onboarding"), (Unsupported, "Microsoft Defender for Endpoint needs its own onboarding")],
            Setting::DefenderProtection { cloud_protection: true, pua_protection: true, network_protection: true },
        ),
        CatalogEntry {
            kind: "attack_surface_reduction",
            title: "Attack Surface Reduction rules",
            category: "Security",
            summary: "Microsoft's standard ASR rules: stop Office macros and scripts from launching malware, block credential theft from LSASS, block untrusted programs from USB drives, and more. Start with Audit, check the Defender event log, then switch to Block.",
            ad_equivalent: "Microsoft Defender Exploit Guard: Attack Surface Reduction rules",
            support: vec![
                ps(OsFamily::Windows, Enforced, "Add-MpPreference AttackSurfaceReductionRules_Ids (12 standard rules)"),
                ps(OsFamily::Macos, Unsupported, NA_MAC),
                ps(OsFamily::Linux, Unsupported, NA_LINUX),
            ],
            default: Setting::AttackSurfaceReduction { mode: "audit".into() },
            choices: vec![FieldChoice { field: "mode", options: vec![("block", "Block"), ("audit", "Audit only"), ("off", "Off")] }],
        },
        e(
            "ntlm_v2_only", "NTLMv2 only", "Security",
            "Sends only NTLMv2 responses and refuses the old LM and NTLMv1 protocols, whose hashes are easy to crack.",
            "Network security: LAN Manager authentication level (Send NTLMv2 response only. Refuse LM & NTLM)",
            [(Enforced, "Lsa LmCompatibilityLevel = 5"), (Enforced, "Not applicable: macOS uses NTLMv2"), (Enforced, "Samba ntlm auth = ntlmv2-only (if Samba is installed)")],
            Setting::NtlmV2Only { enabled: true },
        ),
        // ---------------------------------------------------------- Network
        e(
            "smb_signing", "SMB signing", "Network",
            "Requires file-sharing (SMB) traffic to be signed, which stops relay and tampering attacks on the network.",
            "Microsoft network server/client: Digitally sign communications (always)",
            [(Enforced, "Set-SmbServerConfiguration / Set-SmbClientConfiguration RequireSecuritySignature"), (Enforced, "/etc/nsmb.conf signing_required=yes"), (Enforced, "Samba server signing = mandatory, client signing = required (if installed)")],
            Setting::SmbSigning { required: true },
        ),
        e(
            "netbios", "NetBIOS over TCP/IP", "Network",
            "NetBIOS name service is a legacy broadcast protocol that attackers abuse like LLMNR. Turn it off when you have DNS.",
            "NetBT: Configure NetBIOS settings (Disable NetBIOS name resolution)",
            [(Enforced, "NetbiosOptions = 2 on every network interface"), (Enforced, "netbiosd launch daemon disabled"), (Enforced, "nmbd service (if Samba is installed)")],
            Setting::Netbios { enabled: false },
        ),
        e(
            "proxy", "Web proxy", "Network",
            "Sends web traffic through your proxy server (host:port). Leave the server empty to connect directly. The bypass list holds hosts that skip the proxy, separated by commas.",
            "Proxy settings (WinHTTP and Internet Settings) / Configure the proxy server",
            [(Enforced, "netsh winhttp set proxy and machine-wide Internet Settings"), (Enforced, "networksetup web and secure web proxy on every network service"), (Enforced, "http_proxy/https_proxy/no_proxy in /etc/environment and GNOME proxy settings")],
            Setting::Proxy { server: String::new(), bypass: "localhost,127.0.0.1".into() },
        ),
        // ---------------------------------------------------------- Auditing
        e(
            "powershell_logging", "PowerShell script block logging", "Auditing",
            "Records the code of every PowerShell script that runs in the event log, so malicious scripts can be found and investigated.",
            "Windows PowerShell: Turn on PowerShell Script Block Logging",
            [(Enforced, "ScriptBlockLogging EnableScriptBlockLogging = 1"), (Unsupported, NA_MAC), (Unsupported, NA_LINUX)],
            Setting::PowershellLogging { enabled: true },
        ),
        e(
            "process_auditing", "Process creation auditing", "Auditing",
            "Logs every program that starts, with its command line. One of the most useful logs when investigating an incident.",
            "Audit Process Creation / Include command line in process creation events",
            [(Enforced, "auditpol Process Creation and ProcessCreationIncludeCmdLine_Enabled"), (Unsupported, "Needs an Endpoint Security client"), (Enforced, "auditd execve rule in /etc/audit/rules.d (if auditd is installed)")],
            Setting::ProcessAuditing { enabled: true },
        ),
        e(
            "event_log_size", "Event log size", "Auditing",
            "Maximum size of the system logs in megabytes. Bigger logs keep history longer for investigations.",
            "Event Log Service: Specify the maximum log file size",
            [(Enforced, "wevtutil sl for the Security, System and Application logs"), (Unsupported, "The unified log manages its own size"), (Enforced, "systemd-journald SystemMaxUse")],
            Setting::EventLogSize { max_mb: 256 },
        ),
        e(
            "firewall_logging", "Firewall logging", "Auditing",
            "Logs connections the firewall drops, so blocked attacks and misconfigured apps show up in the logs.",
            "Windows Defender Firewall: Logging (Log dropped packets)",
            [(Enforced, "netsh advfirewall set allprofiles logging droppedconnections enable"), (Enforced, "socketfilterfw --setloggingmode on"), (Enforced, "ufw logging on or firewalld LogDenied=all")],
            Setting::FirewallLogging { enabled: true },
        ),
        // ---------------------------------------------------------- Devices
        e(
            "bluetooth", "Bluetooth", "Devices",
            "Turns Bluetooth off where it isn't needed, which removes a wireless attack surface. Bluetooth keyboards and mice stop working too.",
            "Bluetooth Support Service / Connectivity: Allow Bluetooth",
            [(Enforced, "Bluetooth Support Service (bthserv) disabled"), (Enforced, "com.apple.Bluetooth ControllerPowerState"), (Enforced, "rfkill and bluetooth.service")],
            Setting::Bluetooth { enabled: false },
        ),
        e(
            "camera", "Camera", "Devices",
            "Turns off built-in and USB cameras, for secure areas or shared computers.",
            "Camera: Allow Use of Camera",
            [(Enforced, "Policies\\Microsoft\\Camera AllowCamera"), (Unsupported, "Needs an MDM restrictions profile (allowCamera)"), (Enforced, "uvcvideo kernel module blocked via modprobe.d")],
            Setting::Camera { enabled: false },
        ),
        e(
            "printer_driver_restriction", "Restrict printer driver installation", "Devices",
            "Only administrators can install printer drivers. This closes the PrintNightmare class of attacks.",
            "Point and Print: Limits print driver installation to Administrators",
            [(Enforced, "PointAndPrint RestrictDriverInstallationToAdministrators = 1"), (Enforced, "Not applicable: CUPS needs admin rights to add printers"), (Enforced, "Not applicable: CUPS needs admin rights to add printers")],
            Setting::PrinterDriverRestriction { enabled: true },
        ),
        e(
            "print_spooler", "Print spooler", "Devices",
            "The print service. Turn it off on servers and domain controllers that never print; it has a long history of vulnerabilities.",
            "System Services: Print Spooler (Disabled)",
            [(Enforced, "Spooler service"), (Unsupported, "cupsd starts on demand and can't be turned off safely"), (Enforced, "cups.service and cups.socket")],
            Setting::PrintSpooler { enabled: false },
        ),
        // ---------------------------------------------------------- Updates
        e(
            "update_restart", "Restart after updates", "Updates",
            "Whether the computer may restart on its own to finish installing updates, and at which hour (0 to 23, local time).",
            "Configure Automatic Updates: Scheduled install time / No auto-restart with logged on users",
            [(Enforced, "AUOptions 4, ScheduledInstallTime, NoAutoRebootWithLoggedOnUsers"), (Enforced, "Software Update AutomaticallyInstallMacOSUpdates"), (Enforced, "unattended-upgrades Automatic-Reboot-Time or dnf-automatic reboot")],
            Setting::UpdateRestart { automatic: true, hour: 3 },
        ),
        e(
            "exclude_driver_updates", "Exclude drivers from Windows Update", "Updates",
            "Stops Windows Update from installing hardware drivers, for organizations that test and deploy drivers themselves.",
            "Do not include drivers with Windows Updates",
            [(Enforced, "WindowsUpdate ExcludeWUDriversInQualityUpdate = 1"), (Unsupported, NA_MAC), (Unsupported, NA_LINUX)],
            Setting::ExcludeDriverUpdates { enabled: true },
        ),
        // ---------------------------------------------------------- Browser
        e(
            "browser_homepage", "Browser home page", "Browser",
            "Sets the home page and startup page of Chrome, Edge and Firefox, for example your intranet.",
            "Google Chrome / Microsoft Edge: HomepageLocation and RestoreOnStartupURLs",
            [(Enforced, BROWSER_WIN), (Enforced, BROWSER_MAC), (Enforced, BROWSER_LINUX)],
            Setting::BrowserHomepage { url: "https://intranet.example.com".into() },
        ),
        e(
            "browser_password_manager", "Browser password manager", "Browser",
            "Turn off the browsers' built-in password saving when your organization uses its own password manager.",
            "PasswordManagerEnabled",
            [(Enforced, BROWSER_WIN), (Enforced, BROWSER_MAC), (Enforced, BROWSER_LINUX)],
            Setting::BrowserPasswordManager { enabled: false },
        ),
        e(
            "browser_safe_browsing", "Safe Browsing", "Browser",
            "Keeps Chrome Safe Browsing and Edge SmartScreen on, which warn about phishing and malware sites. Firefox keeps its Safe Browsing on by default.",
            "SafeBrowsingProtectionLevel (Chrome) / SmartScreenEnabled (Edge)",
            [(Enforced, BROWSER_WIN), (Enforced, BROWSER_MAC), (Enforced, BROWSER_LINUX)],
            Setting::BrowserSafeBrowsing { enabled: true },
        ),
        e(
            "browser_private_browsing", "Private browsing", "Browser",
            "Incognito (Chrome), InPrivate (Edge) and private windows (Firefox). Turning it off keeps browsing inside managed history and filters.",
            "IncognitoModeAvailability / InPrivateModeAvailability / DisablePrivateBrowsing",
            [(Enforced, BROWSER_WIN), (Enforced, BROWSER_MAC), (Enforced, BROWSER_LINUX)],
            Setting::BrowserPrivateBrowsing { allowed: true },
        ),
        e(
            "browser_sync", "Browser sync", "Browser",
            "Signing in to the browser with a personal account copies bookmarks, passwords and history off the device. Turn it off to keep work data on work devices.",
            "SyncDisabled / DisableFirefoxAccounts",
            [(Enforced, BROWSER_WIN), (Enforced, BROWSER_MAC), (Enforced, BROWSER_LINUX)],
            Setting::BrowserSync { allowed: false },
        ),
        // ---------------------------------------------------------- Power
        e(
            "sleep_timeout", "Sleep timeout", "Power",
            "Minutes of inactivity before the computer sleeps, plugged in and on battery. 0 means never, which suits servers and kiosks.",
            "Power Management: Specify the system sleep timeout (plugged in / on battery)",
            [(Enforced, "powercfg /change standby-timeout-ac and -dc"), (Enforced, "pmset -c sleep / pmset -b sleep"), (Enforced, "GNOME dconf and KDE powerdevilrc defaults")],
            Setting::SleepTimeout { plugged_in_minutes: 30, on_battery_minutes: 15 },
        ),
        e(
            "display_timeout", "Display timeout", "Power",
            "Minutes of inactivity before the display turns off, plugged in and on battery. 0 means never.",
            "Power Management: Turn off the display (plugged in / on battery)",
            [(Enforced, "powercfg /change monitor-timeout-ac and -dc"), (Enforced, "pmset -c displaysleep / pmset -b displaysleep"), (Enforced, "GNOME dconf and KDE powerdevilrc defaults")],
            Setting::DisplayTimeout { plugged_in_minutes: 15, on_battery_minutes: 5 },
        ),
        // ---------------------------------------------------------- System
        CatalogEntry {
            kind: "diagnostic_data",
            title: "Diagnostic data",
            category: "System",
            summary: "How much usage and crash data the OS sends to its vendor. Off is only honored by Windows Enterprise and Education; other editions send required data.",
            ad_equivalent: "Data Collection and Preview Builds: Allow Diagnostic Data",
            support: vec![
                ps(OsFamily::Windows, Enforced, "DataCollection AllowTelemetry"),
                ps(OsFamily::Macos, Enforced, "Diagnostics & Usage AutoSubmit"),
                ps(OsFamily::Linux, Enforced, "apport, whoopsie and ubuntu-report (where installed)"),
            ],
            default: Setting::DiagnosticData { mode: "required".into() },
            choices: vec![FieldChoice { field: "mode", options: vec![("off", "Off"), ("required", "Required only"), ("optional", "Optional")] }],
        },
        e(
            "time_zone", "Time zone", "System",
            "Sets the time zone, using an IANA name such as America/New_York or Europe/London. Windows time zone names like \"Eastern Standard Time\" also work on Windows.",
            "Time zone (tzutil) / Intune Time zone",
            [(Enforced, "tzutil /s (IANA names mapped to Windows names)"), (Enforced, "systemsetup -settimezone"), (Enforced, "timedatectl set-timezone")],
            Setting::TimeZone { zone: "America/New_York".into() },
        ),
        e(
            "consumer_features", "Windows consumer experiences", "System",
            "Turns off suggested apps, Microsoft Store promotions and the apps Windows installs on its own. Honored by Windows Enterprise and Education.",
            "Cloud Content: Turn off Microsoft consumer experiences",
            [(Enforced, "CloudContent DisableWindowsConsumerFeatures = 1"), (Unsupported, NA_MAC), (Unsupported, NA_LINUX)],
            Setting::ConsumerFeatures { enabled: false },
        ),
        // ---------------------------------------------------------- Remote access
        e(
            "rdp_nla", "Remote Desktop: require NLA", "Remote access",
            "Remote Desktop users must authenticate before a session is created (Network Level Authentication), over TLS. Stops unauthenticated attacks on the RDP service.",
            "Require user authentication for remote connections by using Network Level Authentication",
            [(Enforced, "RDP-Tcp UserAuthentication = 1, SecurityLayer = 2"), (Enforced, "Not applicable: Screen Sharing always authenticates first"), (Enforced, "xrdp security_layer = tls (if xrdp is installed)")],
            Setting::RdpNla { required: true },
        ),
        e(
            "ssh_hardening", "SSH server hardening", "Remote access",
            "Denies SSH sign-in as root and, optionally, password sign-in so only SSH keys work. Make sure admins have keys before turning passwords off.",
            "OpenSSH sshd_config: PermitRootLogin, PasswordAuthentication",
            [(Enforced, "ProgramData\\ssh\\sshd_config"), (Enforced, "/etc/ssh/sshd_config.d/00-opendirectory.conf (checked with sshd -t)"), (Enforced, "/etc/ssh/sshd_config.d/00-opendirectory.conf (checked with sshd -t)")],
            Setting::SshHardening { permit_root_login: false, password_authentication: true },
        ),
    ]
}

/// End-user experience: disclosure, consent and help desk.
fn catalog_end_user() -> Vec<CatalogEntry> {
    use OsFamily::*;
    use SupportLevel::*;
    vec![
        CatalogEntry {
            kind: "consent_notice",
            title: "Managed-device notice",
            category: "End-user experience",
            summary: "Tells each person who signs in that the organization manages this device and what IT can see and do. Optionally asks them to press \"I understand\" and records who did and when.",
            ad_equivalent: "Interactive logon message / Intune enrollment privacy notice",
            support: vec![
                ps(Windows, Enforced, "Message box in the user's session (WTSSendMessage)"),
                ps(Macos, Enforced, "Dialog in the user's session (osascript)"),
                ps(Linux, Enforced, "kdialog or zenity dialog in the user's session"),
                ps(Android, Enforced, "Notification and in-app notice"),
            ],
            choices: vec![],
            default: Setting::ConsentNotice {
                title: "This device is managed".into(),
                text: "Your organization's IT team manages this device with OpenDirectory. IT can see its hardware, software, settings and security status, apply settings, install updates and run maintenance scripts. IT can't read your messages or browsing unless a remote session is opened, and you'll be told when that happens. If your organization backs up this device, IT can restore and open the files in those backups.".into(),
                require_acknowledgement: true,
            },
        },
        CatalogEntry {
            kind: "remote_session_consent",
            title: "Remote session consent",
            category: "End-user experience",
            summary: "Controls what the signed-in user sees before IT opens a remote shell or remote desktop session: nothing, a notification, or a prompt they must accept. Unattended access decides what happens when nobody is signed in.",
            ad_equivalent: "RDS: Set rules for remote control of user sessions (Full Control with user's permission)",
            support: vec![
                ps(Windows, Enforced, "Yes/No message box in the console session (WTSSendMessage)"),
                ps(Macos, Enforced, "Allow/Deny dialog (osascript)"),
                ps(Linux, Enforced, "kdialog or zenity prompt; notify-send for notifications"),
            ],
            choices: vec![FieldChoice {
                field: "mode",
                options: vec![("ask", "Ask the user to allow it"), ("notify", "Tell the user it started"), ("off", "No prompt or notice")],
            }],
            default: Setting::RemoteSessionConsent { mode: "ask".into(), unattended_access: true },
        },
        CatalogEntry {
            kind: "help_desk",
            title: "Help desk chat",
            category: "End-user experience",
            summary: "Lets people message IT from the device and get replies, without any app running in the background. Desktops get a \"Contact IT\" shortcut that opens a local chat page; Android has it in the app.",
            ad_equivalent: "Company Portal: Contact IT / help desk",
            support: vec![
                ps(Windows, Enforced, "\"Contact IT\" Start menu shortcut to a local chat page"),
                ps(Macos, Enforced, "\"Contact IT\" in /Applications, opens a local chat page"),
                ps(Linux, Enforced, "\"Contact IT\" desktop entry, opens a local chat page"),
                ps(Android, Enforced, "Help desk screen in the app"),
            ],
            choices: vec![],
            default: Setting::HelpDesk { enabled: true, contact: String::new() },
        },
        CatalogEntry {
            kind: "remote_tools",
            title: "Remote tools",
            category: "End-user experience",
            summary: "Turns the Admin Center's remote shell and remote desktop on or off for these endpoints, and background mode (hidden desktop sessions the signed-in user doesn't see or get asked about). The agent enforces it too, so a device that has them off refuses sessions.",
            ad_equivalent: "Remote Assistance / Remote Desktop: Allow users to connect remotely",
            support: vec![
                ps(Windows, Enforced, "Endpoint Agent refuses disabled session types"),
                ps(Macos, Enforced, "Endpoint Agent refuses disabled session types"),
                ps(Linux, Enforced, "Endpoint Agent refuses disabled session types"),
            ],
            choices: vec![],
            default: Setting::RemoteTools { remote_shell: true, remote_desktop: true, background_sessions: true },
        },
        CatalogEntry {
            kind: "management_tools",
            title: "Management tools",
            category: "End-user experience",
            summary: "Turns the endpoint management tools on or off: services, installed software, processes, and containers (including exec into a container). The agent enforces it too.",
            ad_equivalent: "Computer Management / Services console remote access, Windows Admin Center",
            support: vec![
                ps(Windows, Enforced, "Endpoint Agent refuses disabled tools"),
                ps(Macos, Enforced, "Endpoint Agent refuses disabled tools"),
                ps(Linux, Enforced, "Endpoint Agent refuses disabled tools"),
            ],
            choices: vec![],
            default: Setting::ManagementTools { services: true, software: true, processes: true, containers: true },
        },
        CatalogEntry {
            kind: "software_deployment",
            title: "Software deployment",
            category: "Software",
            summary: "Deploys apps (installs them if missing), keeps them on the latest version, or uninstalls them, with the OS package manager. Each app can target one platform, since package ids differ per OS.",
            ad_equivalent: "Software Installation (GPO) / Configuration Manager application deployment",
            support: vec![
                ps(Windows, Enforced, "winget"),
                ps(Macos, Enforced, "Homebrew formulae and casks"),
                ps(Linux, Enforced, "apt, dnf, zypper, pacman, Flatpak or Snap"),
            ],
            choices: vec![],
            default: Setting::SoftwareDeployment { packages: vec![] },
        },
    ]
}

#[allow(clippy::too_many_arguments)]
fn e(
    kind: &'static str,
    title: &'static str,
    category: &'static str,
    summary: &'static str,
    ad_equivalent: &'static str,
    support: [(SupportLevel, &'static str); 3],
    default: Setting,
) -> CatalogEntry {
    let [w, m, l] = support;
    CatalogEntry {
        kind,
        title,
        category,
        summary,
        ad_equivalent,
        support: vec![ps(OsFamily::Windows, w.0, w.1), ps(OsFamily::Macos, m.0, m.1), ps(OsFamily::Linux, l.0, l.1)],
        default,
        choices: vec![],
    }
}

/// A setting as it ends up on one endpoint, with where it came from.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EffectiveSetting {
    pub setting: Setting,
    pub policy_id: Uuid,
    pub policy_name: String,
    /// Policies that also set this but lost on priority.
    pub overridden: Vec<String>,
}

/// Does this policy target an endpoint in `endpoint_ou`? `ou_ancestry` maps an OU
/// to its parent so links on a parent OU apply to children, like GPO
/// inheritance.
pub fn policy_applies(policy: &Policy, scope: &PolicyScope, ou_parent: &HashMap<Uuid, Option<Uuid>>) -> bool {
    if !policy.enabled {
        return false;
    }
    if let Some(os) = scope.os {
        if !policy.targets.os_families.is_empty() && !policy.targets.os_families.contains(&os) {
            return false;
        }
    }
    if policy.targets.all_endpoints {
        return true;
    }
    if scope.endpoint_id.is_some_and(|id| policy.targets.endpoint_ids.contains(&id)) {
        return true;
    }
    let mut cur = scope.ou_id;
    let mut guard = 0;
    while let Some(ou) = cur {
        if policy.targets.ou_ids.contains(&ou) {
            return true;
        }
        cur = ou_parent.get(&ou).copied().flatten();
        guard += 1;
        if guard > 64 {
            break;
        }
    }
    false
}

/// Resultant Set of Policy: merge every policy that applies to an endpoint.
/// Lower `priority` wins; accumulating settings (accounts, packages) add up.
pub fn effective_settings(policies: &[Policy], scope: PolicyScope, ou_parent: &HashMap<Uuid, Option<Uuid>>) -> Vec<EffectiveSetting> {
    let mut applicable: Vec<&Policy> = policies.iter().filter(|p| policy_applies(p, &scope, ou_parent)).collect();
    applicable.sort_by(|a, b| a.priority.cmp(&b.priority).then(a.name.cmp(&b.name)));

    let mut out: Vec<EffectiveSetting> = Vec::new();
    let mut seen: HashMap<&'static str, usize> = HashMap::new();
    for p in applicable {
        for s in &p.settings {
            if s.accumulates() {
                out.push(EffectiveSetting { setting: s.clone(), policy_id: p.id, policy_name: p.name.clone(), overridden: vec![] });
                continue;
            }
            match seen.get(s.kind()) {
                Some(&idx) => out[idx].overridden.push(p.name.clone()),
                None => {
                    seen.insert(s.kind(), out.len());
                    out.push(EffectiveSetting { setting: s.clone(), policy_id: p.id, policy_name: p.name.clone(), overridden: vec![] });
                }
            }
        }
    }
    out
}

/// Settings added after v0.2, with the first agent version that understands them.
const SETTING_SINCE: &[(&str, &str)] = &[
    ("local_admin_password", "0.5.0"),
    ("trusted_root_certificate", "0.6.0"),
    ("certificate_auto_enrollment", "0.7.0"),
    ("consent_notice", "0.13.0"),
    ("remote_session_consent", "0.13.0"),
    ("help_desk", "0.13.0"),
    ("remote_tools", "0.13.0"),
    ("management_tools", crate::manage::MIN_AGENT),
    ("software_deployment", crate::manage::MIN_AGENT),
];
/// Kinds from [`catalog_extended`]: the first agent that understands them.
const EXTENDED_SINCE: &str = "0.22.0";
const EXTENDED_SETTINGS: &[&str] = &[
    "password_min_age",
    "builtin_admin_account",
    "cached_logons",
    "ctrl_alt_del",
    "sudo_timeout",
    "user_account_control",
    "lsa_protection",
    "defender_protection",
    "attack_surface_reduction",
    "ntlm_v2_only",
    "smb_signing",
    "powershell_logging",
    "process_auditing",
    "event_log_size",
    "firewall_logging",
    "bluetooth",
    "camera",
    "printer_driver_restriction",
    "print_spooler",
    "netbios",
    "proxy",
    "update_restart",
    "exclude_driver_updates",
    "browser_homepage",
    "browser_password_manager",
    "browser_safe_browsing",
    "browser_private_browsing",
    "browser_sync",
    "sleep_timeout",
    "display_timeout",
    "diagnostic_data",
    "time_zone",
    "consumer_features",
    "rdp_nla",
    "ssh_hardening",
];
const V02_SETTINGS: &[&str] = &[
    "automatic_updates",
    "disk_encryption",
    "firewall",
    "install_packages",
    "local_accounts",
    "login_banner",
    "password_min_length",
    "screen_lock",
];

impl Setting {
    /// The oldest Endpoint Agent version that can read this setting.
    pub fn min_agent_version(&self) -> &'static str {
        let k = self.kind();
        if let Some((_, v)) = SETTING_SINCE.iter().find(|(n, _)| *n == k) {
            return v;
        }
        if EXTENDED_SETTINGS.contains(&k) {
            return EXTENDED_SINCE;
        }
        if V02_SETTINGS.contains(&k) {
            "0.0.0"
        } else {
            "0.3.0"
        }
    }
}

/// Compare dotted versions like "0.10.2" numerically. Anything unreadable
/// counts as 0.0.0.
pub fn version_at_least(version: &str, min: &str) -> bool {
    parse_version(version) >= parse_version(min)
}

pub fn parse_version(v: &str) -> (u64, u64, u64) {
    let mut it = v.trim().trim_start_matches('v').split(['.', '-', '+']).map(|p| p.parse::<u64>().unwrap_or(0));
    (it.next().unwrap_or(0), it.next().unwrap_or(0), it.next().unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pol(name: &str, priority: i32, targets: PolicyTargets, settings: Vec<Setting>) -> Policy {
        Policy {
            id: Uuid::new_v4(),
            name: name.into(),
            description: String::new(),
            enabled: true,
            priority,
            targets,
            settings,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        }
    }

    #[test]
    fn unknown_settings_and_versions() {
        let v: Vec<Setting> = serde_json::from_str(r#"[{"kind":"firewall","enabled":true},{"kind":"from_the_future","x":1}]"#).unwrap();
        assert!(matches!(v[1], Setting::Unknown));
        assert!(version_at_least("0.10.0", "0.7.0"));
        assert!(!version_at_least("0.6.3", "0.7.0"));
        assert!(!version_at_least("", "0.3.0"));
        assert_eq!(Setting::CertificateAutoEnrollment { renew_days: 30 }.min_agent_version(), "0.7.0");
        assert_eq!(Setting::Firewall { enabled: true }.min_agent_version(), "0.0.0");
    }

    #[test]
    fn lower_priority_number_wins_and_lists_overrides() {
        let all = PolicyTargets { all_endpoints: true, ..Default::default() };
        let a = pol("Baseline", 100, all.clone(), vec![Setting::ScreenLock { minutes: 15 }]);
        let b = pol("Finance", 10, all, vec![Setting::ScreenLock { minutes: 5 }]);
        let eff = effective_settings(&[a, b], PolicyScope::default(), &HashMap::new());
        assert_eq!(eff.len(), 1);
        assert_eq!(eff[0].setting, Setting::ScreenLock { minutes: 5 });
        assert_eq!(eff[0].policy_name, "Finance");
        assert_eq!(eff[0].overridden, vec!["Baseline".to_string()]);
    }

    #[test]
    fn ou_links_inherit_to_children() {
        let parent = Uuid::new_v4();
        let child = Uuid::new_v4();
        let other = Uuid::new_v4();
        let mut tree = HashMap::new();
        tree.insert(parent, None);
        tree.insert(child, Some(parent));
        tree.insert(other, None);
        let p =
            pol("Parent link", 1, PolicyTargets { ou_ids: vec![parent], ..Default::default() }, vec![Setting::Firewall { enabled: true }]);
        assert!(policy_applies(&p, &PolicyScope::ou(Some(child)), &tree));
        assert!(policy_applies(&p, &PolicyScope::ou(Some(parent)), &tree));
        assert!(!policy_applies(&p, &PolicyScope::ou(Some(other)), &tree));
        assert!(!policy_applies(&p, &PolicyScope::ou(None), &tree));
    }

    #[test]
    fn accounts_accumulate() {
        let all = PolicyTargets { all_endpoints: true, ..Default::default() };
        let g1 = Uuid::new_v4();
        let g2 = Uuid::new_v4();
        let a = pol("A", 1, all.clone(), vec![Setting::LocalAccounts { group_id: g1, admin: false }]);
        let b = pol("B", 2, all, vec![Setting::LocalAccounts { group_id: g2, admin: true }]);
        let eff = effective_settings(&[a, b], PolicyScope::default(), &HashMap::new());
        assert_eq!(eff.len(), 2);
    }

    #[test]
    fn endpoint_and_platform_targeting() {
        let id = Uuid::new_v4();
        let mut p =
            pol("Direct", 1, PolicyTargets { endpoint_ids: vec![id], ..Default::default() }, vec![Setting::Firewall { enabled: true }]);
        let tree = HashMap::new();
        let me = PolicyScope { endpoint_id: Some(id), ou_id: None, os: Some(OsFamily::Linux) };
        assert!(policy_applies(&p, &me, &tree));
        assert!(!policy_applies(&p, &PolicyScope { endpoint_id: Some(Uuid::new_v4()), ..me }, &tree));
        p.targets = PolicyTargets { all_endpoints: true, os_families: vec![OsFamily::Android], ..Default::default() };
        assert!(!policy_applies(&p, &me, &tree));
        assert!(policy_applies(&p, &PolicyScope { os: Some(OsFamily::Android), ..me }, &tree));
        assert_eq!(Setting::HelpDesk { enabled: true, contact: String::new() }.min_agent_version(), "0.13.0");
    }

    #[test]
    fn disabled_policies_are_ignored() {
        let mut p = pol("Off", 1, PolicyTargets { all_endpoints: true, ..Default::default() }, vec![Setting::Firewall { enabled: true }]);
        p.enabled = false;
        assert!(effective_settings(&[p], PolicyScope::default(), &HashMap::new()).is_empty());
    }

    #[test]
    fn catalog_covers_every_setting_kind_on_every_os() {
        let cat = catalog();
        for e in &cat {
            assert_eq!(e.kind, e.default.kind());
            // Every desktop OS is listed; Android only where its agent does something.
            for os in [OsFamily::Windows, OsFamily::Macos, OsFamily::Linux] {
                assert!(e.support.iter().any(|p| p.os == os), "{} must list {os:?}", e.kind);
            }
        }
    }

    #[test]
    fn catalog_kinds_match_serde_tags_and_versions() {
        let cat = catalog();
        let mut seen = std::collections::HashSet::new();
        for e in &cat {
            assert!(seen.insert(e.kind), "duplicate catalog kind {}", e.kind);
            let v = serde_json::to_value(&e.default).unwrap();
            assert_eq!(v["kind"], e.kind, "serde tag must match kind()");
            let back: Setting = serde_json::from_value(v).unwrap();
            assert_eq!(back, e.default);
            for c in &e.choices {
                let cur = serde_json::to_value(&e.default).unwrap()[c.field].clone();
                assert!(c.options.iter().any(|(v, _)| cur == *v), "{} default {} isn't a choice", e.kind, c.field);
            }
        }
        for k in EXTENDED_SETTINGS {
            assert!(seen.contains(k), "{k} is gated but not in the catalog");
        }
        assert_eq!(Setting::Bluetooth { enabled: false }.min_agent_version(), EXTENDED_SINCE);
        assert!(cat.len() >= 70);
    }

    #[test]
    fn setting_json_shape_is_stable() {
        let s = Setting::ScreenLock { minutes: 10 };
        assert_eq!(serde_json::to_string(&s).unwrap(), r#"{"kind":"screen_lock","minutes":10}"#);
    }
}
