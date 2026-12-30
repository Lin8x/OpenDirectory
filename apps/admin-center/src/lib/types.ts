// Mirrors od-core's Rust types.
export type Uuid = string;
export type OsFamily = "windows" | "macos" | "linux" | "android";
export type Role = "user" | "admin";

export interface OrgUnit { id: Uuid; name: string; description: string; parent_id: Uuid | null; created_at: string }
export interface User {
  id: Uuid; username: string; display_name: string; email: string; title: string; department: string;
  ou_id: Uuid | null; enabled: boolean; role: Role; must_change_password: boolean;
  password_set_at: string | null; last_login_at: string | null; created_at: string; group_ids: Uuid[];
}
export interface Group { id: Uuid; name: string; description: string; ou_id: Uuid | null; member_ids: Uuid[]; endpoint_ids: Uuid[]; created_at: string }
export interface Disk { mount: string; total_bytes: number; free_bytes: number; file_system: string; removable?: boolean }
export interface NetInterface { name: string; mac: string; ips: string[] }
export interface Inventory {
  hostname: string; os_name: string; os_version: string; os_edition: string; kernel_version: string; arch: string;
  manufacturer: string; model: string; serial_number: string; cpu_model: string; cpu_cores: number; memory_bytes: number;
  uptime_secs: number; disks: Disk[]; interfaces: NetInterface[]; logged_in_users: string[];
  disk_encrypted: boolean | null; firewall_enabled: boolean | null;
  patches?: PatchReport | null;
  /** A Proxmox VE host. */
  proxmox_ve?: boolean;
}
export interface Patch { title: string; id: string; security: boolean; severity: string }
export interface PatchReport { scanned_at: string | null; pending: Patch[]; reboot_required: boolean; source: string; error: string }
export type ComplianceState = "compliant" | "applied" | "non_compliant" | "failed" | "unsupported";
export interface ComplianceItem { setting: string; state: ComplianceState; message: string }
export interface Endpoint {
  id: Uuid; hostname: string; os: OsFamily; ou_id: Uuid | null; notes: string; agent_version: string;
  enrolled_at: string; last_seen_at: string | null; online: boolean; inventory: Inventory; compliance: ComplianceItem[]; public_ip: string; connected_via?: string; connections?: Record<string, string>;
  /** Tamper and removal protection (agent 0.20+). */
  unenrolled_at?: string | null; unenroll_reason?: string; last_tamper_at?: string | null;
  protection?: { mode: "device_owner" | "device_admin" | "service" | "none" | string; uninstall_blocked: boolean } | null;
}
export interface EnrollmentToken { download_ticket?: string; token: string; description: string; ou_id: Uuid | null; uses: number; max_uses: number | null; expires_at: string | null; created_at: string; created_by: string }
export type Shell = "default" | "powershell" | "bash" | "zsh" | "cmd";
export type JobKind = { type: "script"; shell: Shell; script: string; env?: Record<string, string> } | { type: "refresh_inventory" } | { type: "restart_agent" } | { type: "scan_updates" } | { type: "install_updates"; security_only: boolean; reboot: boolean } | { type: "notify_user"; title: string; message: string } | { type: "manage"; action: ManageAction }
  | { type: "scan_vulnerabilities" } | { type: "fix_vulnerabilities"; packages: { manager: string; name: string }[]; os_updates: boolean; reboot: boolean };
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export interface Job {
  id: Uuid; endpoint_id: Uuid; kind: JobKind; status: JobStatus; script_id: Uuid | null; batch_id: Uuid | null; exit_code: number | null; output: string;
  created_by: string; created_at: string; started_at: string | null; finished_at: string | null;
}
export interface AuditEntry { id: number; at: string; actor: string; action: string; target: string; details: string }

export type Setting =
  | { kind: "password_min_length"; length: number }
  | { kind: "screen_lock"; minutes: number }
  | { kind: "firewall"; enabled: boolean }
  | { kind: "disk_encryption"; required: boolean }
  | { kind: "automatic_updates"; enabled: boolean }
  | { kind: "local_accounts"; group_id: Uuid; admin: boolean }
  | { kind: "login_banner"; title: string; text: string }
  | { kind: "install_packages"; packages: string[] }
  | { kind: "run_script"; script_id: Uuid; trigger: ScriptTrigger; params: Record<string, string> }
  | { kind: "account_lockout"; threshold: number; duration_minutes: number }
  | { kind: "password_max_age"; days: number }
  | { kind: "password_history"; count: number }
  | { kind: "password_complexity"; required: boolean }
  | { kind: "usb_storage"; mode: "allow" | "read_only" | "block" }
  | { kind: "guest_account"; enabled: boolean }
  | { kind: "remote_desktop"; enabled: boolean }
  | { kind: "ssh_server"; enabled: boolean }
  | { kind: "auto_login"; allowed: boolean }
  | { kind: "time_server"; server: string }
  | { kind: "hide_last_username"; enabled: boolean }
  | { kind: "disable_autorun"; enabled: boolean }
  | { kind: "smb1"; enabled: boolean }
  | { kind: "llmnr"; enabled: boolean }
  | { kind: "antivirus"; required: boolean }
  | { kind: "app_reputation"; enabled: boolean }
  | { kind: "security_auditing"; enabled: boolean }
  | { kind: "update_deferral"; quality_days: number; feature_days: number }
  | { kind: "local_admin_password"; account: string; length: number; rotate_days: number }
  | { kind: "certificate_auto_enrollment"; renew_days: number }
  | { kind: "trusted_root_certificate"; name: string; pem: string }
  | { kind: "consent_notice"; title: string; text: string; require_acknowledgement: boolean }
  | { kind: "remote_session_consent"; mode: "off" | "notify" | "ask"; unattended_access: boolean }
  | { kind: "help_desk"; enabled: boolean; contact: string }
  | { kind: "remote_tools"; remote_shell: boolean; remote_desktop: boolean; background_sessions?: boolean }
  | { kind: "management_tools"; services: boolean; software: boolean; processes: boolean; containers: boolean }
  | { kind: "software_deployment"; packages: PackageRule[] }
  | { kind: "password_min_age"; days: number }
  | { kind: "builtin_admin_account"; enabled: boolean }
  | { kind: "cached_logons"; count: number }
  | { kind: "ctrl_alt_del"; required: boolean }
  | { kind: "sudo_timeout"; minutes: number }
  | { kind: "user_account_control"; enabled: boolean; prompt_for_credentials: boolean }
  | { kind: "lsa_protection"; enabled: boolean }
  | { kind: "defender_protection"; cloud_protection: boolean; pua_protection: boolean; network_protection: boolean }
  | { kind: "attack_surface_reduction"; mode: "block" | "audit" | "off" }
  | { kind: "ntlm_v2_only"; enabled: boolean }
  | { kind: "smb_signing"; required: boolean }
  | { kind: "powershell_logging"; enabled: boolean }
  | { kind: "process_auditing"; enabled: boolean }
  | { kind: "event_log_size"; max_mb: number }
  | { kind: "firewall_logging"; enabled: boolean }
  | { kind: "bluetooth"; enabled: boolean }
  | { kind: "camera"; enabled: boolean }
  | { kind: "printer_driver_restriction"; enabled: boolean }
  | { kind: "print_spooler"; enabled: boolean }
  | { kind: "netbios"; enabled: boolean }
  | { kind: "proxy"; server: string; bypass: string }
  | { kind: "update_restart"; automatic: boolean; hour: number }
  | { kind: "exclude_driver_updates"; enabled: boolean }
  | { kind: "browser_homepage"; url: string }
  | { kind: "browser_password_manager"; enabled: boolean }
  | { kind: "browser_safe_browsing"; enabled: boolean }
  | { kind: "browser_private_browsing"; allowed: boolean }
  | { kind: "browser_sync"; allowed: boolean }
  | { kind: "sleep_timeout"; plugged_in_minutes: number; on_battery_minutes: number }
  | { kind: "display_timeout"; plugged_in_minutes: number; on_battery_minutes: number }
  | { kind: "diagnostic_data"; mode: "off" | "required" | "optional" }
  | { kind: "time_zone"; zone: string }
  | { kind: "consumer_features"; enabled: boolean }
  | { kind: "rdp_nla"; required: boolean }
  | { kind: "ssh_hardening"; permit_root_login: boolean; password_authentication: boolean };
export type SettingKind = Setting["kind"];

export interface PolicyTargets { all_endpoints: boolean; ou_ids: Uuid[]; endpoint_ids?: Uuid[]; os_families?: OsFamily[] }

export interface ChatMessage { id: number; from_it: boolean; author: string; text: string; at: string }
export type TicketStatus = "new" | "open" | "pending" | "resolved";
/** A help desk conversation with one person at one endpoint. */
export interface HelpdeskTicket {
  id: number; endpoint_id: Uuid; hostname: string; requester: string; status: TicketStatus;
  opened_at: string; updated_at: string; resolved_at: string | null; resolved_by: string | null;
  last: ChatMessage; unread: number; messages: number;
}

export interface Policy {
  id: Uuid; name: string; description: string; enabled: boolean; priority: number;
  targets: PolicyTargets; settings: Setting[]; created_at: string; updated_at: string;
}
export type SupportLevel = "enforced" | "report_only" | "unsupported";
export interface PlatformSupport { os: OsFamily; level: SupportLevel; mechanism: string }
export interface CatalogEntry {
  kind: SettingKind; title: string; category: string; summary: string; ad_equivalent: string;
  support: PlatformSupport[]; default: Setting; choices?: { field: string; options: [string, string][] }[];
}
export interface RsopEntry {
  setting: Setting; policy_id: Uuid; policy_name: string; overridden: string[]; description: string;
  support: PlatformSupport | null; compliance: ComplianceItem | null;
}
export interface ServerInfo { version: string; endpoint_url: string; tls_fingerprint: string | null; data_dir: string }
export interface Overview {
  organization: string | null; domain: string | null;
  counts: Record<string, number>;
  endpoints_by_os: Record<string, number>;
  getting_started: Record<string, boolean>;
  recent_activity: AuditEntry[];
  health: FleetHealth;
  server: ServerInfo;
}
export type AlertSeverity = "critical" | "warning" | "info";
export interface FleetAlert { severity: AlertSeverity; category: string; title: string; detail: string; endpoint_id: Uuid | null; hostname: string | null }
/** Fleet health for the Overview dashboard, from what agents last reported. */
export interface FleetHealth {
  alerts: FleetAlert[];
  alert_counts: Record<AlertSeverity, number>;
  availability: { online: number; offline: number; stale: number; online_pct: number };
  uptime: { average_secs: number; restart_overdue: number; buckets: { label: string; count: number }[]; longest: { endpoint_id: Uuid; hostname: string; os: OsFamily; uptime_secs: number }[] };
  patching: { up_to_date: number; pending: number; security: number; reboot_required: number; scan_failed: number; unscanned: number; pending_updates: number; security_updates: number };
  security: { encrypted: number; unencrypted: number; encryption_unknown: number; firewall_on: number; firewall_off: number; firewall_unknown: number; compliant: number; noncompliant: number };
  low_disk: { endpoint_id: Uuid; hostname: string; os: OsFamily; mount: string; free_pct: number; free_bytes: number; total_bytes: number }[];
  agents: { current: number; outdated: number; server_version: string };
  jobs_24h: { succeeded: number; failed: number; queued: number; running: number };
  helpdesk: { new: number; open: number; pending: number; resolved_24h: number; oldest_waiting: string | null };
  identity: { disabled: number; never_signed_in: number; must_change_password: number; inactive_90d: number; failed_sign_ins_24h: number; admins_without_mfa: number };
}
export interface SearchHit { type: "user" | "group" | "endpoint" | "ou" | "policy"; id: Uuid; title: string; subtitle: string }

export interface ScriptParam { name: string; label: string; default: string; required: boolean; secret?: boolean }
export interface Script {
  id: Uuid; name: string; description: string; category: string; shell: Shell; body: string; os: OsFamily[];
  params: ScriptParam[]; template: string | null; created_by: string; created_at: string; updated_at: string;
}
export interface ScriptTemplate { key: string; name: string; category: string; description: string; os: OsFamily[]; shell: Shell; body: string; params: ScriptParam[] }
export type ScriptTrigger = { type: "startup" } | { type: "logon" } | { type: "interval"; minutes: number } | { type: "once" };
export interface RunTargets { all_endpoints: boolean; endpoint_ids: Uuid[]; group_ids: Uuid[]; ou_ids: Uuid[] }
export interface TargetPreview { id: Uuid; hostname: string; os: OsFamily; online: boolean }
export interface RunResponse { batch_id: Uuid | null; targets: TargetPreview[]; skipped: TargetPreview[]; jobs: Job[] }

// ------------------------------------------------------------ endpoint management
export type ServiceControl = "start" | "stop" | "restart";
export type StartupType = "automatic" | "automatic_delayed" | "manual" | "disabled";
export type PackageOp = "install" | "update" | "remove";
export type ContainerControl = "start" | "stop" | "restart" | "pause" | "unpause" | "remove" | "update";
export type ManageAction =
  | { op: "service"; name: string; control: ServiceControl }
  | { op: "service_startup"; name: string; startup: StartupType }
  | { op: "package"; operation: PackageOp; name: string; manager?: string }
  | { op: "kill_process"; pid: number; tree?: boolean; expect_name?: string }
  | { op: "container"; id: string; control: ContainerControl }
  | { op: "pull_image"; image: string }
  | { op: "remove_image"; id: string }
  | { op: "prune" };
export interface PackageRule { name: string; ensure: "present" | "latest" | "absent"; manager: string; os: OsFamily | null }
export interface ServiceInfo { name: string; display_name: string; description: string; state: string; startup: string; pid: number | null; account: string; configurable: boolean }
export interface ServiceReport { manager: "scm" | "systemd" | "launchd"; services: ServiceInfo[] }
export interface SoftwareInfo { name: string; version: string; publisher: string; source: string; package_id: string; manager: string; update: string }
export interface SoftwareReport { items: SoftwareInfo[]; managers: string[]; notes: string[] }
export interface ProcessInfo { pid: number; parent: number | null; name: string; user: string; cpu_percent: number; memory_bytes: number; run_secs: number; command: string }
export interface ProcessReport { processes: ProcessInfo[]; cpu_count: number; cpu_percent: number; memory_total: number; memory_used: number }
export interface ContainerInfo { id: string; name: string; image: string; state: string; status: string; ports: string; created: string; project: string }
export interface ImageInfo { id: string; repository: string; tag: string; size: string; created: string }
export interface ContainerReport { runtime: string; version: string; containers: ContainerInfo[]; images: ImageInfo[]; error: string }

// ------------------------------------------------------------ security alerts
export type AlertCategory = "traffic" | "sign_in" | "device" | "tamper";
export interface SecurityDetection {
  id: string; category: AlertCategory; name: string; source: string; covers: string; advice: string[]; harmless: string; technique: [string, string] | null;
}
export interface SecurityAlert {
  id: number; detection: string; severity: "critical" | "high" | "medium" | "low"; title: string; summary: string;
  endpoint_id: Uuid | null; hostname: string | null; place: string; facts: [string, string][]; analysis: [string, string][];
  timeline: { at: string; text: string }[]; first_at: string; last_at: string; count: number;
  closed: { at: string; by: string; reason: "resolved" | "false_alarm" | "expected"; note: string; muted: boolean } | null;
  packets: { at: string; count: number; bytes: number } | null;
}
export interface AlertPackets {
  title: string; hostname: string; endpoint_id: Uuid; count: number; bytes: number; first: number; last: number;
  rows: { at: number; from: string; to: string; protocol: string; bytes: number; info: string; why: string }[];
}
export interface SecurityAlertList {
  enabled: boolean; alerts: SecurityAlert[]; detections: SecurityDetection[];
  threat_list: { networks: number; published: string; copyright: string } | null; agents_watching: number; agents: number;
}
export interface SecurityAlertSettings { enabled: boolean; off: string[]; notify: SecurityAlert["severity"] | null; packets: "off" | "after" | "before"; full_packets: boolean }

// ------------------------------------------------------------ vulnerabilities
export type Severity = "critical" | "high" | "medium" | "low" | "unrated";
export interface VulnCounts { critical: number; high: number; medium: number; low: number; unrated: number; total: number; exploited: number; fixable: number }
export interface VulnSummary {
  scanning: boolean; auto_fix: boolean; endpoints: number; scanned: number; vulnerable: number; outdated_agents: number;
  cves: VulnCounts; fixing: number; fixed_30_days: number; last_scan: string | null; problems: string[];
}
/** One CVE across all endpoints. */
export interface VulnGroup {
  cve: string; title: string; severity: Severity; score: number | null; exploited: boolean; packages: string[]; fixed: string[];
  endpoints: number; fixable_endpoints: number; first_seen: string;
}
/** One CVE in one package on one endpoint. `fixed` is empty when no fix is out yet. */
export interface VulnFinding {
  endpoint_id: Uuid; cve: string; package: string; installed: string; fixed: string; severity: Severity; score: number | null; exploited: boolean;
  title: string; source: string; packages: { manager: string; name: string }[]; os_update: boolean; needs_restart: boolean; fixable: boolean;
  first_seen: string; fix_seen_at: string | null; fixed_at: string | null; fixed_by: string;
}
export type VulnAffected = VulnFinding & { hostname: string; os: OsFamily; online: boolean };
export type AutoFixMode = "follow" | "always" | "never";
interface VulnScan { reported_at: string | null; scanned_at: string | null; auto_mode: AutoFixMode; pending: boolean; problems: string[]; counts: VulnCounts; fix_job: Uuid | null }
export interface VulnEndpoint extends VulnScan { id: Uuid; hostname: string; os: OsFamily; online: boolean; supported: boolean; fix_failed: boolean }
export interface VulnEndpointDetail extends VulnScan {
  scanning: boolean; supported: boolean; findings: VulnFinding[]; fixed: VulnFinding[];
  last_fix: { job_id: Uuid; ok: boolean; finished_at: string; by: string; output: string } | null;
}
export interface VulnPlan {
  batch_id: Uuid | null;
  targets: { id: Uuid; hostname: string; os: OsFamily; online: boolean; fixes: number; packages: number; os_updates: boolean; needs_restart: boolean; job_id: Uuid | null }[];
  skipped: { id: Uuid; hostname: string; reason: string }[];
  updates: { package: string; version: string; endpoints: number }[];
  no_fix: number;
}
export interface AutoFixSettings {
  enabled: boolean; min_severity: Severity; exploited: boolean; targets: RunTargets;
  days: "every_day" | "weekdays" | "weekends"; from: string; to: string; wait_days: number; restart: boolean;
}
export interface VulnSettings { scanning: boolean; auto_fix: AutoFixSettings }
