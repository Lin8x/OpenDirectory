//! Demo directory: a complete sandbox with realistic sample data, for people
//! who want to try every feature without building a lab, and for developers
//! testing new features.
//!
//! [`seed`] fills an empty data directory with a fictional company,
//! Harborline Freight: OUs, users, security groups, endpoints on every OS,
//! GPOs, scripts, access policies, roles, help desk chats and a month of
//! audit history. Directory objects are created through the real API, so they
//! follow the same rules as objects an admin creates. Endpoints are written
//! straight to the database, because there are no real agents behind them.
//!
//! While a demo directory runs, [`spawn_simulator`] stands in for those
//! agents: it keeps the "online" endpoints checked in, finishes queued jobs
//! with plausible output, and answers live queries (services, software,
//! processes and containers).
//!
//! A demo directory is marked with the `demo_mode` meta key. It always lives
//! in its own data directory, never the real one.

use std::net::SocketAddr;
use std::path::Path;

use anyhow::{anyhow, Context, Result};
use axum::body::Body;
use axum::extract::connect_info::MockConnectInfo;
use axum::http::{Method, Request};
use axum::Router;
use chrono::{DateTime, Duration, Utc};
use od_core::manage::{
    ContainerInfo, ContainerReport, ImageInfo, ManageQuery, ProcessInfo, ProcessReport, QueryResult, ServiceInfo, ServiceReport,
    SoftwareInfo, SoftwareReport,
};
use od_core::netwatch::{self, NetworkFinding};
use od_core::protection::TamperReport;
use od_core::vuln::{Finding, PackageFix, Severity};
use od_core::{
    ComplianceItem, ComplianceState, Disk, Endpoint, Inventory, Job, JobKind, JobStatus, NetInterface, OsFamily, Patch, PatchReport,
};
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

use crate::vuln::scan::Outcome;
use crate::AppState;

/// Meta key that marks a demo directory.
pub const META_KEY: &str = "demo_mode";
pub const ORGANIZATION: &str = "Harborline Freight";
pub const DOMAIN: &str = "corp.harborline.example";
/// Every demo account uses this password. A demo directory only listens on
/// this computer's loopback address, so it isn't reachable from the network.
pub const PASSWORD: &str = "Harborline-Demo-2026!";
/// Agent version of the simulated endpoints (enough for every feature).
const AGENT: &str = od_core::backup::MIN_AGENT;

mod backups;
pub use backups::browse;

/// A sign-in the demo offers on its sign-in page.
#[derive(Debug, Clone, serde::Serialize)]
pub struct DemoAccount {
    pub username: &'static str,
    pub display_name: &'static str,
    pub description: &'static str,
}

pub const ACCOUNTS: &[DemoAccount] = &[
    DemoAccount { username: "avery.chen", display_name: "Avery Chen", description: "Domain Admin. Full control of the directory." },
    DemoAccount {
        username: "jordan.patel",
        display_name: "Jordan Patel",
        description: "Help desk technician. Delegated access to workstations only, through access policies.",
    },
    DemoAccount {
        username: "sam.rivera",
        display_name: "Sam Rivera",
        description: "Server administrator. Can switch to the ServerMaintenance role for just-in-time access.",
    },
];

/// Whether this directory is a demo directory.
pub fn is_demo(s: &AppState) -> bool {
    s.db.meta_get(META_KEY).ok().flatten().is_some()
}

/// Whether the data directory needs seeding (no directory yet).
pub fn needs_seed(data_dir: &Path) -> Result<bool> {
    let db = data_dir.join("directory.db");
    if !db.exists() {
        return Ok(true);
    }
    Ok(crate::db::Db::open(&db)?.count_users()? == 0)
}

/// Fill an empty data directory with the demo directory. Does nothing if the
/// directory is already set up.
pub async fn seed_dir(data_dir: &Path) -> Result<()> {
    if !needs_seed(data_dir)? {
        return Ok(());
    }
    let info = crate::ServerInfo {
        version: crate::VERSION,
        endpoint_url: "https://127.0.0.1:8443".into(),
        tls_fingerprint: None,
        data_dir: data_dir.display().to_string(),
        embedded: false,
    };
    let state = crate::build_state(data_dir, info)?;
    seed(&state).await
}

// ------------------------------------------------------------------ helpers

/// Talks to the API in-process, as an admin would.
struct Api {
    app: Router,
    auth: Option<String>,
}

impl Api {
    async fn call(&self, method: Method, path: &str, body: Option<Value>) -> Result<Value> {
        let mut req = Request::builder().method(method.clone()).uri(format!("/api/v1{path}"));
        if let Some(a) = &self.auth {
            req = req.header("authorization", a);
        }
        let req = match body {
            Some(b) => req.header("content-type", "application/json").body(Body::from(b.to_string()))?,
            None => req.body(Body::empty())?,
        };
        let resp = self.app.clone().oneshot(req).await.map_err(|e| anyhow!("{e}"))?;
        let status = resp.status();
        let bytes = axum::body::to_bytes(resp.into_body(), 16 * 1024 * 1024).await?;
        let v: Value = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap_or(Value::Null) };
        if !status.is_success() {
            return Err(anyhow!("{method} {path}: {status} {}", v["error"].as_str().unwrap_or_default()));
        }
        Ok(v)
    }
    async fn post(&self, path: &str, body: Value) -> Result<Value> {
        self.call(Method::POST, path, Some(body)).await
    }
    async fn put(&self, path: &str, body: Value) -> Result<Value> {
        self.call(Method::PUT, path, Some(body)).await
    }
    async fn get(&self, path: &str) -> Result<Value> {
        self.call(Method::GET, path, None).await
    }
    /// For optional extras: a failure is logged, not fatal.
    async fn try_post(&self, path: &str, body: Value) -> Option<Value> {
        self.post(path, body).await.map_err(|e| tracing::warn!("demo seed: {e:#}")).ok()
    }
    async fn try_put(&self, path: &str, body: Value) -> Option<Value> {
        self.put(path, body).await.map_err(|e| tracing::warn!("demo seed: {e:#}")).ok()
    }
}

fn id(v: &Value) -> Result<Uuid> {
    v["id"].as_str().and_then(|s| Uuid::parse_str(s).ok()).ok_or_else(|| anyhow!("missing id in {v}"))
}

/// Small deterministic generator, so every demo looks the same.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        self.0 >> 33
    }
    fn range(&mut self, lo: u64, hi: u64) -> u64 {
        lo + self.next() % (hi - lo + 1)
    }
}

fn ago(minutes: i64) -> DateTime<Utc> {
    Utc::now() - Duration::minutes(minutes)
}

fn ts(t: DateTime<Utc>) -> String {
    t.to_rfc3339()
}

// --------------------------------------------------------------------- data

struct Person {
    first: &'static str,
    last: &'static str,
    title: &'static str,
    dept: &'static str,
}

const fn p(first: &'static str, last: &'static str, title: &'static str, dept: &'static str) -> Person {
    Person { first, last, title, dept }
}

const PEOPLE: &[Person] = &[
    p("Maya", "Okafor", "Chief Financial Officer", "Finance"),
    p("Lucas", "Brandt", "Senior Accountant", "Finance"),
    p("Priya", "Nair", "Accounts Payable Specialist", "Finance"),
    p("Tomás", "Herrera", "Financial Analyst", "Finance"),
    p("Grace", "Lindqvist", "Payroll Administrator", "Finance"),
    p("Ethan", "Moreau", "Controller", "Finance"),
    p("Hannah", "Weiss", "HR Director", "HR"),
    p("Kofi", "Mensah", "HR Business Partner", "HR"),
    p("Lena", "Novak", "Recruiter", "HR"),
    p("Oliver", "Grant", "Benefits Coordinator", "HR"),
    p("Sofia", "Romano", "VP of Sales", "Sales"),
    p("Daniel", "Kim", "Account Executive", "Sales"),
    p("Aisha", "Rahman", "Account Executive", "Sales"),
    p("Marcus", "Bell", "Sales Engineer", "Sales"),
    p("Chloe", "Dubois", "Customer Success Manager", "Sales"),
    p("Noah", "Fischer", "Sales Development Rep", "Sales"),
    p("Isla", "MacLeod", "Sales Operations Analyst", "Sales"),
    p("Ravi", "Shah", "Account Executive", "Sales"),
    p("Elena", "Petrova", "VP of Engineering", "Engineering"),
    p("James", "OConnor", "Staff Software Engineer", "Engineering"),
    p("Yuki", "Tanaka", "Software Engineer", "Engineering"),
    p("Mateo", "Silva", "Software Engineer", "Engineering"),
    p("Zara", "Ali", "DevOps Engineer", "Engineering"),
    p("Ben", "Carter", "QA Engineer", "Engineering"),
    p("Freya", "Hansen", "Product Designer", "Engineering"),
    p("Arjun", "Mehta", "Data Engineer", "Engineering"),
    p("Ruby", "Walsh", "Engineering Manager", "Engineering"),
    p("Leo", "Schneider", "Site Reliability Engineer", "Engineering"),
    p("Nora", "Byrne", "Operations Director", "Operations"),
    p("Victor", "Alvarez", "Dispatch Coordinator", "Operations"),
    p("Amara", "Eze", "Warehouse Supervisor", "Operations"),
    p("Henrik", "Larsen", "Fleet Manager", "Operations"),
    p("Mei", "Zhang", "Logistics Planner", "Operations"),
    p("Samuel", "Osei", "Customs Specialist", "Operations"),
    p("Clara", "Jensen", "Dispatch Coordinator", "Operations"),
    p("Felix", "Wagner", "Contract Developer", "Contractors"),
    p("Ines", "Costa", "Contract Auditor", "Contractors"),
    p("Omar", "Haddad", "Contract Network Engineer", "Contractors"),
];

const PROXMOX: &str = "HQ-PVE-01";

struct Machine {
    host: &'static str,
    os: OsFamily,
    ou: &'static str,
    os_name: &'static str,
    os_version: &'static str,
    edition: &'static str,
    kernel: &'static str,
    arch: &'static str,
    vendor: &'static str,
    model: &'static str,
    cpu: &'static str,
    cores: u32,
    mem_gb: u64,
    disk_gb: u64,
    user: &'static str,
    ip: &'static str,
    /// Minutes since the last check-in; `None` means online.
    offline_for: Option<i64>,
    encrypted: bool,
    firewall: bool,
    agent: &'static str,
    notes: &'static str,
}

#[allow(clippy::too_many_arguments)]
const fn win(
    host: &'static str,
    ou: &'static str,
    model: &'static str,
    vendor: &'static str,
    user: &'static str,
    ip: &'static str,
) -> Machine {
    Machine {
        host,
        os: OsFamily::Windows,
        ou,
        os_name: "Windows 11 Pro",
        os_version: "10.0.26100",
        edition: "Professional",
        kernel: "10.0.26100.2314",
        arch: "x86_64",
        vendor,
        model,
        cpu: "Intel Core Ultra 7 155U",
        cores: 12,
        mem_gb: 16,
        disk_gb: 512,
        user,
        ip,
        offline_for: None,
        encrypted: true,
        firewall: true,
        agent: AGENT,
        notes: "",
    }
}

fn boxes() -> Vec<Machine> {
    let mac = |host, user, ip, model| Machine {
        os: OsFamily::Macos,
        os_name: "macOS Sequoia",
        os_version: "15.1.1",
        edition: "",
        kernel: "24.1.0",
        arch: "aarch64",
        vendor: "Apple",
        model,
        cpu: "Apple M3 Pro",
        cores: 12,
        mem_gb: 36,
        disk_gb: 1000,
        ..win(host, "Laptops", "", "", user, ip)
    };
    let linux = |host, ou, name, ver, kernel, model, user, ip| Machine {
        os: OsFamily::Linux,
        os_name: name,
        os_version: ver,
        edition: "",
        kernel,
        vendor: "Dell Inc.",
        model,
        cpu: "AMD Ryzen 7 PRO 7840U",
        cores: 16,
        mem_gb: 32,
        ..win(host, ou, "", "", user, ip)
    };
    let server = |host, os, name, ver, kernel, cores, mem, disk, ip, notes| Machine {
        os,
        os_name: name,
        os_version: ver,
        edition: if os == OsFamily::Windows { "Standard" } else { "" },
        kernel,
        vendor: "Dell Inc.",
        model: "PowerEdge R660",
        cpu: "Intel Xeon Gold 6430",
        cores,
        mem_gb: mem,
        disk_gb: disk,
        encrypted: false,
        notes,
        ..win(host, "Servers", "", "", "", ip)
    };
    vec![
        win("FIN-LT-014", "Laptops", "Latitude 7450", "Dell Inc.", "maya.okafor", "10.20.10.14"),
        win("FIN-LT-022", "Laptops", "Latitude 7450", "Dell Inc.", "lucas.brandt", "10.20.10.22"),
        Machine { encrypted: false, ..win("FIN-DT-003", "Desktops", "OptiPlex 7020", "Dell Inc.", "priya.nair", "10.20.11.3") },
        win("HR-LT-007", "Laptops", "ThinkPad T14s Gen 5", "Lenovo", "hannah.weiss", "10.20.10.37"),
        Machine {
            offline_for: Some(60 * 26),
            ..win("SLS-LT-031", "Laptops", "ThinkPad X1 Carbon Gen 12", "Lenovo", "daniel.kim", "10.20.10.51")
        },
        win("SLS-LT-044", "Laptops", "ThinkPad X1 Carbon Gen 12", "Lenovo", "aisha.rahman", "10.20.10.64"),
        Machine {
            agent: "0.12.3",
            firewall: false,
            ..win("SLS-DT-009", "Desktops", "OptiPlex 7020", "Dell Inc.", "noah.fischer", "10.20.11.9")
        },
        win("OPS-DT-012", "Desktops", "EliteDesk 800 G9", "HP", "victor.alvarez", "10.20.11.12"),
        Machine {
            notes: "Dispatch board on the warehouse floor. Signs in automatically.",
            ..win("OPS-KIOSK-01", "Kiosks", "EliteOne 840 G9", "HP", "kiosk", "10.20.12.5")
        },
        mac("ENG-MBP-101", "elena.petrova", "10.20.10.101", "MacBook Pro (14-inch, M3 Pro)"),
        mac("ENG-MBP-108", "james.oconnor", "10.20.10.108", "MacBook Pro (16-inch, M3 Pro)"),
        Machine { encrypted: false, ..mac("DSN-MBA-004", "freya.hansen", "10.20.10.124", "MacBook Air (15-inch, M3)") },
        Machine { offline_for: Some(60 * 24 * 19), ..mac("SLS-MBA-002", "sofia.romano", "10.20.10.60", "MacBook Air (13-inch, M2)") },
        linux("ENG-WS-201", "Desktops", "Ubuntu", "24.04.1 LTS", "6.8.0-49-generic", "Precision 3680", "yuki.tanaka", "10.20.11.201"),
        linux(
            "ENG-WS-202",
            "Desktops",
            "Fedora Linux",
            "41 (Workstation Edition)",
            "6.11.8-300.fc41.x86_64",
            "Precision 3680",
            "mateo.silva",
            "10.20.11.202",
        ),
        linux("ENG-LT-210", "Laptops", "Ubuntu", "24.04.1 LTS", "6.8.0-49-generic", "XPS 13 9345", "zara.ali", "10.20.10.210"),
        server(
            "HQ-FS-01",
            OsFamily::Windows,
            "Windows Server 2022 Standard",
            "10.0.20348",
            "10.0.20348.2849",
            16,
            64,
            4000,
            "10.20.1.10",
            "File server: finance and HR shares.",
        ),
        server(
            "HQ-PRINT-01",
            OsFamily::Windows,
            "Windows Server 2022 Standard",
            "10.0.20348",
            "10.0.20348.2849",
            4,
            16,
            256,
            "10.20.1.12",
            "Print server.",
        ),
        server(
            "HQ-WEB-01",
            OsFamily::Linux,
            "Ubuntu",
            "22.04.5 LTS",
            "5.15.0-126-generic",
            8,
            32,
            500,
            "10.20.1.20",
            "Customer tracking portal (nginx + app containers).",
        ),
        server(
            "HQ-DB-01",
            OsFamily::Linux,
            "Debian GNU/Linux",
            "12 (bookworm)",
            "6.1.0-27-amd64",
            16,
            128,
            2000,
            "10.20.1.21",
            "PostgreSQL 16 primary.",
        ),
        server(
            PROXMOX,
            OsFamily::Linux,
            "Debian GNU/Linux",
            "12 (bookworm)",
            "6.8.12-4-pve",
            32,
            256,
            4000,
            "10.20.1.30",
            "Proxmox VE 8.4 host for the office servers.",
        ),
        Machine {
            offline_for: Some(60 * 3),
            ..server(
                "RTM-DOCK-01",
                OsFamily::Linux,
                "Rocky Linux",
                "9.5 (Blue Onyx)",
                "5.14.0-503.14.1.el9_5.x86_64",
                8,
                32,
                1000,
                "10.30.1.10",
                "Rotterdam depot: Docker host for scanners. Site link is flaky.",
            )
        },
        Machine {
            os: OsFamily::Android,
            os_name: "Android",
            os_version: "15",
            edition: "",
            kernel: "6.1.75",
            arch: "aarch64",
            vendor: "Google",
            model: "Pixel 8",
            cpu: "Google Tensor G3",
            cores: 9,
            mem_gb: 8,
            disk_gb: 128,
            ..win("OPS-SCAN-07", "Handhelds", "", "", "amara.eze", "10.20.20.7")
        },
        Machine {
            os: OsFamily::Android,
            os_name: "Android",
            os_version: "14",
            edition: "",
            kernel: "5.15.137",
            arch: "aarch64",
            vendor: "Samsung",
            model: "Galaxy XCover7",
            cpu: "MediaTek Dimensity 6100+",
            cores: 8,
            mem_gb: 6,
            disk_gb: 128,
            offline_for: Some(45),
            ..win("OPS-SCAN-11", "Handhelds", "", "", "clara.jensen", "10.20.20.11")
        },
    ]
}

fn patches_for(b: &Machine, r: &mut Rng) -> PatchReport {
    let pending: Vec<Patch> = match b.os {
        OsFamily::Windows => {
            let mut v = vec![Patch {
                title: "2026-11 Cumulative Update for Windows (KB5046617)".into(),
                id: "KB5046617".into(),
                security: true,
                severity: "Critical".into(),
            }];
            if r.range(0, 2) == 0 {
                v.push(Patch {
                    title: "Security Intelligence Update for Microsoft Defender Antivirus".into(),
                    id: "KB2267602".into(),
                    security: true,
                    severity: "Important".into(),
                });
            }
            if b.host.starts_with("HQ-") {
                v.push(Patch {
                    title: "Servicing Stack Update (KB5046615)".into(),
                    id: "KB5046615".into(),
                    security: false,
                    severity: String::new(),
                });
            }
            v
        }
        OsFamily::Macos if r.range(0, 1) == 0 => {
            vec![Patch { title: "macOS Sequoia 15.2".into(), id: "15.2".into(), security: true, severity: "Important".into() }]
        }
        OsFamily::Linux => {
            let mut v = vec![
                Patch { title: "openssl".into(), id: "3.0.13-0ubuntu3.5".into(), security: true, severity: "Important".into() },
                Patch { title: "linux-image-generic".into(), id: "6.8.0-51.52".into(), security: true, severity: "Moderate".into() },
            ];
            if r.range(0, 1) == 0 {
                v.push(Patch { title: "curl".into(), id: "8.5.0-2ubuntu10.6".into(), security: true, severity: "Moderate".into() });
            }
            v
        }
        _ => vec![],
    };
    let source = match b.os {
        OsFamily::Windows => "Windows Update",
        OsFamily::Macos => "softwareupdate",
        OsFamily::Linux if b.os_name.starts_with("Fedora") || b.os_name.starts_with("Rocky") => "dnf",
        OsFamily::Linux => "apt",
        OsFamily::Android => "",
    };
    PatchReport {
        scanned_at: Some(ago(r.range(30, 600) as i64)),
        reboot_required: b.os == OsFamily::Windows && !pending.is_empty() && r.range(0, 2) == 0,
        pending,
        source: source.into(),
        error: String::new(),
    }
}

fn inventory(b: &Machine, r: &mut Rng) -> Inventory {
    let gb = 1024 * 1024 * 1024u64;
    let mount = match b.os {
        OsFamily::Windows => "C:\\",
        OsFamily::Android => "/data",
        _ => "/",
    };
    let fs = match b.os {
        OsFamily::Windows => "NTFS",
        OsFamily::Macos => "apfs",
        OsFamily::Android => "f2fs",
        _ if b.os_name.starts_with("Fedora") => "btrfs",
        _ => "ext4",
    };
    let free_pct = match b.host {
        "HQ-FS-01" => 9,
        "ENG-WS-202" | "SLS-LT-031" => 13,
        _ => r.range(18, 72),
    };
    let mut disks = vec![Disk {
        mount: mount.into(),
        total_bytes: b.disk_gb * gb,
        free_bytes: b.disk_gb * gb * free_pct / 100,
        file_system: fs.into(),
        removable: false,
    }];
    if b.host == "HQ-FS-01" {
        disks.push(Disk {
            mount: "D:\\".into(),
            total_bytes: 8000 * gb,
            free_bytes: 2900 * gb,
            file_system: "ReFS".into(),
            removable: false,
        });
    }
    let mac = format!("3c:52:82:{:02x}:{:02x}:{:02x}", r.range(0, 255), r.range(0, 255), r.range(0, 255));
    let nic = match b.os {
        OsFamily::Windows => "Ethernet",
        OsFamily::Macos => "en0",
        OsFamily::Android => "wlan0",
        _ => "enp0s31f6",
    };
    Inventory {
        proxmox_ve: b.host == PROXMOX,
        hostname: b.host.into(),
        os_name: b.os_name.into(),
        os_version: b.os_version.into(),
        os_edition: b.edition.into(),
        kernel_version: b.kernel.into(),
        arch: b.arch.into(),
        manufacturer: b.vendor.into(),
        model: b.model.into(),
        serial_number: format!("{}{:07}", b.vendor[..2].to_uppercase(), r.range(1_000_000, 9_999_999)),
        cpu_model: b.cpu.into(),
        cpu_cores: b.cores,
        memory_bytes: b.mem_gb * gb,
        // Servers run for weeks between maintenance windows; a few are overdue.
        uptime_secs: if b.host.starts_with("HQ-") { r.range(3600 * 24 * 12, 3600 * 24 * 58) } else { r.range(3600, 3600 * 24 * 21) },
        disks,
        interfaces: vec![NetInterface { name: nic.into(), mac, ips: vec![b.ip.into()] }],
        logged_in_users: if b.user.is_empty() || b.offline_for.is_some() { vec![] } else { vec![b.user.into()] },
        disk_encrypted: if b.os == OsFamily::Android { Some(true) } else { Some(b.encrypted) },
        firewall_enabled: if b.os == OsFamily::Android { None } else { Some(b.firewall) },
        patches: if b.os == OsFamily::Android { None } else { Some(patches_for(b, r)) },
    }
}

/// What a simulated agent reports for each effective GPO setting.
fn compliance(b: &Machine, settings: &[od_core::policy::Setting]) -> Vec<ComplianceItem> {
    use od_core::policy::Setting as S;
    let mut out = vec![];
    for st in settings {
        let kind = serde_json::to_value(st).ok().and_then(|v| v["kind"].as_str().map(String::from)).unwrap_or_default();
        if kind.is_empty() || out.iter().any(|c: &ComplianceItem| c.setting == kind) {
            continue;
        }
        let (state, message) = match st {
            S::DiskEncryption { required: true } if !b.encrypted => (
                ComplianceState::NonCompliant,
                match b.os {
                    OsFamily::Macos => "FileVault is off".to_string(),
                    _ => "BitLocker is off on C:".to_string(),
                },
            ),
            S::Firewall { enabled: true } if !b.firewall => {
                (ComplianceState::Failed, "Couldn't turn on the firewall: access denied".into())
            }
            S::UsbStorage { .. } | S::Smb1 { .. } | S::Llmnr { .. } | S::DisableAutorun { .. } if b.os == OsFamily::Linux => {
                (ComplianceState::Unsupported, "Not available on this platform".into())
            }
            _ if b.os == OsFamily::Android => (ComplianceState::Unsupported, "Report-only on Android".into()),
            _ => (ComplianceState::Compliant, String::new()),
        };
        out.push(ComplianceItem { setting: kind, state, message });
    }
    out
}

// --------------------------------------------------------------------- seed

/// Seed an empty directory. Called once, before the server starts serving.
pub async fn seed(s: &AppState) -> Result<()> {
    let mut r = Rng(0x0D0D_2026);
    let mut api = Api { app: crate::api::router(s.clone()).layer(MockConnectInfo(SocketAddr::from(([127, 0, 0, 1], 50000)))), auth: None };

    // The domain, from the Enterprise baseline: department and device OUs,
    // tier groups, patch rings and hardened defaults.
    let setup = api
        .post(
            "/setup",
            json!({
                "organization": ORGANIZATION, "domain": DOMAIN,
                "admin_username": ACCOUNTS[0].username, "admin_display_name": ACCOUNTS[0].display_name,
                "admin_password": PASSWORD, "baseline": "enterprise", "modifiers": { "compliance": [] }
            }),
        )
        .await
        .context("demo setup")?;
    api.auth = Some(format!("Bearer {}", setup["token"].as_str().unwrap_or_default()));
    s.db.meta_set(META_KEY, &Utc::now().to_rfc3339())?;
    let admin_id = Uuid::parse_str(setup["user"]["id"].as_str().unwrap_or_default())?;

    // ---- OUs: the baseline's, plus a few more.
    let mut ous: std::collections::HashMap<String, Uuid> = std::collections::HashMap::new();
    for o in api.get("/ous").await?.as_array().cloned().unwrap_or_default() {
        ous.insert(o["name"].as_str().unwrap_or_default().to_string(), id(&o)?);
    }
    for (name, desc, parent) in [
        ("Contractors", "External contractors with time-limited accounts", Some("Departments")),
        ("Kiosks", "Shared single-purpose computers", Some("Workstations")),
        ("Handhelds", "Warehouse scanners and phones", Some("Workstations")),
        ("Service Accounts", "Accounts used by applications, not people", Some("Admin")),
        ("Disabled Accounts", "Leavers, kept for 90 days before deletion", None),
    ] {
        let o = api.post("/ous", json!({ "name": name, "description": desc, "parent_id": parent.and_then(|p| ous.get(p)) })).await?;
        ous.insert(name.into(), id(&o)?);
    }
    let ou = |n: &str| ous.get(n).copied();

    // ---- Groups.
    let mut groups: std::collections::HashMap<String, Uuid> = std::collections::HashMap::new();
    for g in api.get("/groups").await?.as_array().cloned().unwrap_or_default() {
        groups.insert(g["name"].as_str().unwrap_or_default().to_string(), id(&g)?);
    }
    for (name, desc) in [
        ("Finance", "Finance department, access to the finance share"),
        ("HR", "Human Resources, access to personnel files"),
        ("Sales", "Sales and customer success"),
        ("Engineering", "Software engineering and product"),
        ("Operations", "Dispatch, warehouse and fleet"),
        ("Help Desk", "Tier 1 support: password resets and workstation support"),
        ("VPN Users", "Allowed to connect to the VPN (RADIUS)"),
        ("Executives", "Leadership team"),
        ("Contractors", "External staff with expiring access"),
        ("Patch Pilot", "Endpoints that get updates first"),
    ] {
        let g = api.post("/groups", json!({ "name": name, "description": desc, "ou_id": ou("Departments") })).await?;
        groups.insert(name.into(), id(&g)?);
    }
    let group = |n: &str| groups.get(n).copied();

    // ---- Users.
    let mut users: std::collections::HashMap<String, Uuid> = std::collections::HashMap::new();
    users.insert(ACCOUNTS[0].username.into(), admin_id);
    let mut members: std::collections::HashMap<&str, Vec<Uuid>> = std::collections::HashMap::new();
    for (i, pe) in PEOPLE.iter().enumerate() {
        let username = format!("{}.{}", pe.first.to_lowercase().replace('á', "a"), pe.last.to_lowercase());
        let contractor = pe.dept == "Contractors";
        let leaver = i == 9 || i == 17;
        let body = json!({
            "username": username, "display_name": format!("{} {}", pe.first, pe.last),
            "email": format!("{username}@harborline.example"), "title": pe.title,
            "department": if contractor { "Engineering" } else { pe.dept },
            "ou_id": if leaver { ou("Disabled Accounts") } else { ou(pe.dept) },
            "enabled": !leaver, "must_change_password": i == 15 || i == 33,
        });
        let u = api.post("/users", body).await?;
        let uid = id(&u)?;
        users.insert(username.clone(), uid);
        if !leaver {
            let g = if contractor { "Contractors" } else { pe.dept };
            members.entry(g).or_default().push(uid);
            members.entry("Staff").or_default().push(uid);
            if pe.title.starts_with("VP") || pe.title.starts_with("Chief") || pe.title.ends_with("Director") {
                members.entry("Executives").or_default().push(uid);
            }
            if matches!(pe.dept, "Sales" | "Engineering") || i % 4 == 0 {
                members.entry("VPN Users").or_default().push(uid);
            }
        }
    }
    // IT staff, in the tiered admin OUs.
    for (username, name, title, tier, groups_) in [
        ("jordan.patel", "Jordan Patel", "IT Support Technician", "Tier 2", vec!["Help Desk", "Tier 2 Admins", "Staff"]),
        ("riley.morgan", "Riley Morgan", "IT Support Technician", "Tier 2", vec!["Help Desk", "Tier 2 Admins", "Staff"]),
        ("sam.rivera", "Sam Rivera", "Systems Administrator", "Tier 1", vec!["Tier 1 Admins", "Staff", "VPN Users"]),
    ] {
        let u = api
            .post(
                "/users",
                json!({ "username": username, "display_name": name, "email": format!("{username}@harborline.example"),
                    "title": title, "department": "IT", "ou_id": ou(tier), "password": PASSWORD }),
            )
            .await?;
        let uid = id(&u)?;
        users.insert(username.into(), uid);
        for g in groups_ {
            members.entry(g).or_default().push(uid);
        }
    }
    members.entry("Tier 0 Admins").or_default().push(admin_id);
    // Service accounts.
    for (username, name) in [("svc.backup", "Backup service"), ("svc.scanner", "Scan-to-folder service")] {
        let u = api
            .post("/users", json!({ "username": username, "display_name": name, "title": "Service account", "department": "IT", "ou_id": ou("Service Accounts") }))
            .await?;
        users.insert(username.into(), id(&u)?);
    }
    for (g, ids) in &members {
        if let Some(gid) = group(g) {
            let mut ids = ids.clone();
            if let Some(existing) = api.get(&format!("/groups/{gid}")).await?["member_ids"].as_array() {
                ids.extend(existing.iter().filter_map(|v| v.as_str().and_then(|s| Uuid::parse_str(s).ok())));
            }
            ids.sort();
            ids.dedup();
            api.put(&format!("/groups/{gid}/members"), json!({ "ids": ids })).await?;
        }
    }

    // ---- Scripts.
    let mut scripts: std::collections::HashMap<&str, Uuid> = std::collections::HashMap::new();
    for key in [
        "win-map-drive",
        "any-uptime",
        "linux-disk-usage",
        "win-bitlocker-status",
        "mac-filevault-status",
        "linux-failed-logins",
        "win-flush-dns",
    ] {
        if let Some(v) = api.try_post("/scripts", json!({ "template": key })).await {
            scripts.insert(key, id(&v)?);
        }
    }
    let custom = api
        .try_post(
            "/scripts",
            json!({
                "name": "Collect support bundle", "category": "Troubleshooting",
                "description": "Gathers network settings, recent errors and disk space into one report for the help desk.",
                "shell": "powershell", "os": ["windows"],
                "body": "Get-ComputerInfo | Select-Object CsName, OsName, OsVersion\nGet-NetIPConfiguration\nGet-WinEvent -LogName System -MaxEvents 20 | Where-Object Level -le 2\nGet-PSDrive -PSProvider FileSystem"
            }),
        )
        .await;

    // ---- Endpoints, written directly: there are no agents behind them.
    let boxes = boxes();
    let mut eps: Vec<(Uuid, &Machine)> = vec![];
    for (i, b) in boxes.iter().enumerate() {
        let eid = Uuid::new_v4();
        let last_seen = ago(b.offline_for.unwrap_or(0));
        let e = Endpoint {
            id: eid,
            hostname: b.host.into(),
            os: b.os,
            ou_id: ou(b.ou),
            notes: b.notes.into(),
            agent_version: b.agent.into(),
            enrolled_at: ago(60 * 24 * (300 - i as i64 * 11)),
            last_seen_at: Some(last_seen),
            online: b.offline_for.is_none(),
            inventory: inventory(b, &mut r),
            compliance: vec![],
            public_ip: b.ip.into(),
            unenrolled_at: None,
            unenroll_reason: String::new(),
            last_tamper_at: None,
            protection: None,
            connected_via: "lan".into(),
            connections: Default::default(),
        };
        s.db.insert_endpoint(&e, &crate::crypto::sha256_hex(Uuid::new_v4().to_string().as_bytes()))?;
        s.db.set_connected_via(eid, &e.connected_via)?;
        eps.push((eid, b));
    }
    let ep = |h: &str| eps.iter().find(|(_, b)| b.host == h).map(|(i, _)| *i);

    // Computer group membership.
    let pilot: Vec<Uuid> = ["ENG-MBP-101", "ENG-WS-201", "FIN-LT-022", "HR-LT-007"].iter().filter_map(|h| ep(h)).collect();
    if let Some(g) = group("Patch Pilot") {
        api.put(&format!("/groups/{g}/endpoints"), json!({ "ids": pilot })).await?;
    }

    // ---- More GPOs on top of the baseline's.
    let w = |v: &[&str]| v.iter().map(|s| Value::String((*s).into())).collect::<Vec<_>>();
    let mut gpos: Vec<Value> = vec![
        json!({ "name": "Kiosk Lockdown", "description": "Single-purpose dispatch screens on the warehouse floor.", "priority": 20,
            "targets": { "ou_ids": [ou("Kiosks")] },
            "settings": [ {"kind":"auto_login","allowed":true}, {"kind":"usb_storage","mode":"block"},
                {"kind":"login_banner","title":"Harborline Dispatch","text":"This screen is for dispatch use only."} ] }),
        json!({ "name": "Linux Servers", "description": "SSH, time sync and auditing for Linux servers.", "priority": 40,
            "targets": { "ou_ids": [ou("Servers")], "os_families": ["linux"] },
            "settings": [ {"kind":"ssh_server","enabled":true}, {"kind":"time_server","server":"time.harborline.example"},
                {"kind":"security_auditing","enabled":true}, {"kind":"automatic_updates","enabled":false} ] }),
        json!({ "name": "macOS Security", "description": "FileVault, Gatekeeper and a short screen lock on Macs.", "priority": 50,
            "targets": { "all_endpoints": true, "os_families": ["macos"] },
            "settings": [ {"kind":"disk_encryption","required":true}, {"kind":"app_reputation","enabled":true}, {"kind":"screen_lock","minutes":5} ] }),
        json!({ "name": "Standard Apps", "description": "Apps every workstation gets.", "priority": 60,
            "targets": { "ou_ids": [ou("Workstations")], "os_families": ["windows", "macos"] },
            "settings": [ {"kind":"install_packages","packages": w(&["Mozilla.Firefox", "7zip.7zip", "Zoom.Zoom"])} ] }),
        json!({ "name": "Draft: Windows 11 24H2 rollout", "description": "Not linked yet. Feature update deferral for the broad ring.", "priority": 90, "enabled": false,
            "targets": { "ou_ids": [ou("Desktops")], "os_families": ["windows"] },
            "settings": [ {"kind":"update_deferral","quality_days":7,"feature_days":60} ] }),
        json!({ "name": "Local Administrator Password (LAPS)", "description": "Rotating local admin password on every computer.", "priority": 30,
            "targets": { "all_endpoints": true },
            "settings": [ {"kind":"local_admin_password","account":"hl-admin","length":20,"rotate_days":30} ] }),
    ];
    if let Some(sid) = scripts.get("win-map-drive") {
        gpos.push(json!({ "name": "Drive Maps: Finance share", "description": "Maps F: to the finance share at sign-in.", "priority": 70,
            "targets": { "ou_ids": [ou("Workstations")], "os_families": ["windows"] },
            "settings": [ {"kind":"run_script","script_id":sid,"trigger":{"type":"logon"},"params":{"LETTER":"F","SHARE":"\\\\HQ-FS-01\\finance"}} ] }));
    }
    for g in gpos {
        api.try_post("/policies", g).await;
    }

    // Compliance as the agents would report it.
    for (eid, b) in &eps {
        let e = s.db.get_endpoint(*eid)?.ok_or_else(|| anyhow!("endpoint vanished"))?;
        let items = compliance(b, &crate::api::policies::endpoint_settings(s, &e).unwrap_or_default());
        s.db.lock().execute(
            "UPDATE endpoints SET compliance = ? WHERE id = ?",
            rusqlite::params![serde_json::to_string(&items)?, eid.to_string()],
        )?;
    }

    // LAPS passwords escrowed by the agents.
    for (eid, b) in &eps {
        if b.os != OsFamily::Android {
            let pw: String =
                (0..20).map(|_| b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789-!"[r.range(0, 57) as usize] as char).collect();
            s.db.store_laps(*eid, "hl-admin", &s.sealer.seal(pw.as_bytes())?)?;
        }
    }

    // ---- Password policies.
    let privileged: Vec<Uuid> = [group("Tier 0 Admins"), group("Tier 1 Admins")].into_iter().flatten().collect();
    api.try_post(
        "/password-policies",
        json!({ "name": "Privileged accounts", "description": "Longer passwords for admins.", "precedence": 10,
            "group_ids": privileged,
            "rules": { "min_length": 18, "complexity": true, "history": 24, "max_age_days": 90, "lockout_threshold": 3, "lockout_minutes": 30 } }),
    )
    .await;
    api.try_post(
        "/password-policies",
        json!({ "name": "Service accounts", "description": "Long, never-expiring passwords for application accounts.", "precedence": 20,
            "group_ids": [], "rules": { "min_length": 24, "complexity": true, "history": 0, "max_age_days": 0, "lockout_threshold": 0, "lockout_minutes": 5 } }),
    )
    .await;

    // ---- IAM: tags, policies, attachments and a role.
    for h in ["HQ-FS-01", "HQ-DB-01", "HQ-WEB-01", "HQ-PRINT-01"] {
        if let Some(e) = ep(h) {
            api.try_put(&format!("/iam/tags/endpoint/{e}"), json!({ "env": "prod", "owner": "it" })).await;
        }
    }
    if let Some(e) = ep("RTM-DOCK-01") {
        api.try_put(&format!("/iam/tags/endpoint/{e}"), json!({ "env": "prod", "site": "rotterdam" })).await;
    }
    if let (Some(hd), Some(ws)) = (group("Help Desk"), ou("Workstations")) {
        api.try_post("/iam/attachments", json!({ "policy_id": "od-managed/HelpdeskAccess", "principal_kind": "group", "principal_id": hd, "scope": [format!("odrn:ou/{ws}/*")] }))
            .await;
        if let Some(p) = api
            .try_post(
                "/iam/policies",
                json!({ "name": "DenyShellOnProduction", "description": "No interactive shells or scripts on production servers.",
                    "document": { "Version": "2026-11-28", "Statement": [
                        { "Sid": "DenyProdShell", "Effect": "Deny", "Action": ["endpoint:RemoteShell", "endpoint:RunScripts"], "Resource": "odrn:tag/env=prod" } ] } }),
            )
            .await
        {
            api.try_post("/iam/attachments", json!({ "policy_id": p["id"], "principal_kind": "group", "principal_id": hd })).await;
        }
    }
    if let (Some(t1), Some(srv)) = (group("Tier 1 Admins"), ou("Servers")) {
        api.try_post("/iam/attachments", json!({ "policy_id": "od-managed/ReadOnlyAccess", "principal_kind": "group", "principal_id": t1, "scope": [format!("odrn:ou/{srv}/*")] }))
            .await;
        let p = api
            .try_post(
                "/iam/policies",
                json!({ "name": "ServerMaintenanceWindow", "description": "Server management from the office network, until the end of the year.",
                    "document": { "Version": "2026-11-28", "Statement": [
                        { "Sid": "ManageServers", "Effect": "Allow",
                          "Action": ["endpoint:View", "endpoint:ManageServices", "endpoint:ManageSoftware", "endpoint:RunActions", "endpoint:RemoteShell", "endpoint:ReadLapsPassword"],
                          "Resource": format!("odrn:ou/{srv}/*"),
                          "Condition": { "IpAddress": { "od:SourceIp": ["10.0.0.0/8", "127.0.0.0/8"] }, "DateLessThan": { "od:CurrentTime": "2027-01-01T00:00:00Z" } } } ] } }),
            )
            .await;
        if let Some(role) = api
            .try_post(
                "/iam/roles",
                json!({ "name": "ServerMaintenance", "description": "Just-in-time server administration for Tier 1.",
                    "trusted": [{ "kind": "group", "id": t1 }], "max_session_minutes": 60, "require_mfa": false }),
            )
            .await
        {
            if let Some(p) = p {
                api.try_post("/iam/attachments", json!({ "policy_id": p["id"], "principal_kind": "role", "principal_id": role["id"] }))
                    .await;
            }
        }
    }
    if let (Some(c), Some(e)) = (group("Contractors"), ep("ENG-WS-202")) {
        api.try_post(
            "/iam/attachments",
            json!({ "policy_id": "od-managed/RemoteDesktopUsers", "principal_kind": "group", "principal_id": c, "scope": [format!("odrn:endpoint/{e}")] }),
        )
        .await;
    }

    // ---- Mobile devices (inventory-only phones and tablets).
    let mut phones = vec![];
    for (name, platform, model, owner, ownership) in [
        ("Maya's iPhone", "ios", "iPhone 16 Pro", "maya.okafor", "corporate"),
        ("Sofia's iPhone", "ios", "iPhone 15", "sofia.romano", "corporate"),
        ("Fleet tablet 03", "ipados", "iPad (10th generation)", "henrik.larsen", "corporate"),
        ("Daniel's Pixel", "android", "Pixel 9", "daniel.kim", "byod"),
    ] {
        phones.push(json!({ "name": name, "platform": platform, "model": model, "owner_user_id": users.get(owner), "ownership": ownership,
                "serial": format!("F{}", r.range(100_000_000, 999_999_999)), "os_version": if platform == "android" { "15" } else { "18.1" } }));
    }
    api.try_post("/mobile-devices", Value::Array(phones)).await;

    // ---- DNS records for the domain zone.
    let rec = |name: &str, t: &str, v: &str| json!({ "id": Uuid::new_v4(), "name": name, "type": t, "value": v });
    api.try_put(
        "/dns/records",
        json!([
            rec("hq-fs-01", "A", "10.20.1.10"),
            rec("hq-print-01", "A", "10.20.1.12"),
            rec("hq-web-01", "A", "10.20.1.20"),
            rec("hq-db-01", "A", "10.20.1.21"),
            rec("portal", "CNAME", "hq-web-01"),
            rec("time", "CNAME", "hq-web-01"),
            rec("@", "TXT", "v=spf1 include:mail.harborline.example -all"),
        ]),
    )
    .await;

    // ---- Recycle Bin: a leaver who was deleted last week.
    if let Some(u) = api.try_post("/users", json!({ "username": "kai.becker", "display_name": "Kai Becker", "title": "Former Dispatch Coordinator", "department": "Operations", "ou_id": ou("Disabled Accounts"), "enabled": false })).await {
        let _ = api.call(Method::DELETE, &format!("/users/{}", id(&u)?), None).await;
    }

    // ---- Job history.
    let job = |eid: Uuid, kind: JobKind, ok: bool, out: &str, by: &str, mins: i64, script: Option<Uuid>| Job {
        id: Uuid::new_v4(),
        endpoint_id: eid,
        kind,
        status: if ok { JobStatus::Succeeded } else { JobStatus::Failed },
        script_id: script,
        batch_id: None,
        exit_code: Some(if ok { 0 } else { 1 }),
        output: out.into(),
        created_by: by.into(),
        created_at: ago(mins),
        started_at: Some(ago(mins) + Duration::seconds(4)),
        finished_at: Some(ago(mins) + Duration::seconds(19)),
    };
    let ps = |body: &str| JobKind::Script { shell: od_core::Shell::Powershell, script: body.into(), env: Default::default() };
    let sh = |body: &str| JobKind::Script { shell: od_core::Shell::Bash, script: body.into(), env: Default::default() };
    let mut jobs = vec![];
    for (eid, b) in &eps {
        if b.os == OsFamily::Android {
            continue;
        }
        jobs.push(job(*eid, JobKind::ScanUpdates, true, "Scan finished.", "Scheduled", r.range(60, 600) as i64, None));
        if let Some(sid) = scripts.get("any-uptime") {
            let body = if b.os == OsFamily::Windows { ps("(Get-CimInstance Win32_OperatingSystem).LastBootUpTime") } else { sh("uptime") };
            let out = format!("{}: up {} days", b.host, r.range(1, 20));
            jobs.push(job(*eid, body, true, &out, "avery.chen", 60 * 24 * 3 + r.range(0, 90) as i64, Some(*sid)));
        }
    }
    if let Some(e) = ep("HQ-FS-01") {
        jobs.push(job(
            e,
            ps("Get-PSDrive C,D"),
            true,
            "Name  Used (GB)  Free (GB)\nC        233         23\nD       5100       2900",
            "sam.rivera",
            60 * 5,
            None,
        ));
        jobs.push(job(
            e,
            JobKind::InstallUpdates { security_only: true, reboot: false },
            false,
            "0x80240022: Windows Update needs a restart first.",
            "sam.rivera",
            60 * 30,
            None,
        ));
    }
    if let (Some(e), Some(sid)) = (ep("FIN-DT-003"), scripts.get("win-bitlocker-status")) {
        jobs.push(job(
            e,
            ps("manage-bde -status C:"),
            true,
            "Volume C: [OS]\n    Conversion Status:    Fully Decrypted\n    Protection Status:    Protection Off",
            "jordan.patel",
            60 * 2,
            Some(*sid),
        ));
    }
    if let (Some(e), Some(c)) = (ep("SLS-LT-044"), &custom) {
        jobs.push(job(
            e,
            ps("Get-NetIPConfiguration"),
            true,
            "InterfaceAlias : Wi-Fi\nIPv4Address    : 10.20.10.64\nIPv4DefaultGateway : 10.20.10.1",
            "jordan.patel",
            60 * 8,
            id(c).ok(),
        ));
    }
    if let Some(e) = ep("ENG-WS-201") {
        jobs.push(job(
            e,
            JobKind::NotifyUser {
                title: "Restart tonight".into(),
                message: "Please save your work. This computer restarts at 22:00 for updates.".into(),
            },
            true,
            "Shown to yuki.tanaka",
            "avery.chen",
            60 * 20,
            None,
        ));
    }
    for j in &jobs {
        s.db.insert_finished_job(j)?;
    }

    seed_vulnerabilities(s, &eps)?;
    seed_security_alerts(s, &eps)?;
    backups::seed(s, &api, &eps, &ou, &mut r).await?;

    // ---- Help desk tickets, one per person and conversation, in every status.
    let chat = |eid: Uuid, from_it: bool, author: &str, text: &str, mins: i64, read: bool| -> Result<()> {
        s.db.lock().execute(
            "INSERT INTO helpdesk_messages(endpoint_id, from_it, author, body, at, read) VALUES(?, ?, ?, ?, ?, ?)",
            rusqlite::params![eid.to_string(), from_it, author, text, ts(ago(mins)), read],
        )?;
        Ok(())
    };
    let mut resolved: Vec<(Uuid, &str, &str)> = Vec::new();
    if let Some(e) = ep("FIN-DT-003") {
        chat(e, false, "priya.nair", "Hi, my computer keeps saying BitLocker needs attention. Is that something I did?", 140, true)?;
        chat(
            e,
            true,
            "Jordan Patel",
            "Not at all! Encryption was never turned on for this PC. I'll enable it remotely; you can keep working.",
            132,
            true,
        )?;
        chat(e, false, "priya.nair", "Great, thank you!", 130, true)?;
        resolved.push((e, "priya.nair", "Jordan Patel"));
    }
    if let Some(e) = ep("SLS-LT-044") {
        // New: nobody from IT has answered yet.
        chat(e, false, "aisha.rahman", "The F: drive isn't showing up after I signed in from the hotel.", 25, false)?;
        chat(e, false, "aisha.rahman", "I'm connected to the VPN.", 24, false)?;
    }
    if let Some(e) = ep("OPS-DT-012") {
        // Pending: IT answered and is waiting on the user.
        // Yesterday's conversation on the same PC ended on its own.
        chat(e, false, "victor.alvarez", "Can you install the new carrier rate tool?", 60 * 27, true)?;
        chat(e, true, "Jordan Patel", "Done, it's in the Start menu. Let me know if it asks for a license.", 60 * 26 + 30, true)?;
        chat(e, false, "victor.alvarez", "Label printer in dispatch is printing blank labels again.", 52, true)?;
        chat(e, true, "Jordan Patel", "Restarted the print spooler on HQ-PRINT-01. Can you try one more label?", 41, true)?;
    }
    if let Some(e) = ep("HR-LT-007") {
        // Open: the user wrote again after IT answered.
        chat(e, false, "hannah.weiss", "Teams says my camera is in use by another app.", 70, true)?;
        chat(e, true, "Riley Morgan", "Could you close Zoom from the tray and try again?", 64, true)?;
        chat(e, false, "hannah.weiss", "Zoom isn't running. Still the same message.", 9, false)?;
    }
    if let Some(e) = ep("ENG-MBP-101") {
        // Two people signed in to one Mac each get their own ticket.
        chat(e, false, "elena.petrova", "Docker Desktop wants an admin password to update.", 18, false)?;
        chat(e, false, "mateo.silva", "Homebrew can't write to /opt/homebrew, permission denied.", 33, true)?;
        chat(e, true, "Riley Morgan", "Fixed the folder ownership. Try `brew update` again?", 30, true)?;
        chat(e, false, "mateo.silva", "Works now, thanks!", 28, true)?;
        resolved.push((e, "mateo.silva", "mateo.silva"));
    }
    s.db.assign_helpdesk_tickets()?;
    for t in s.db.list_tickets()? {
        if let Some((_, _, by)) = resolved.iter().find(|(e, who, _)| *e == t.endpoint_id && *who == t.requester && t.status != "resolved") {
            s.db.lock().execute(
                "UPDATE helpdesk_tickets SET status = 'resolved', resolved_at = updated_at, resolved_by = ? WHERE id = ?",
                rusqlite::params![by, t.id],
            )?;
        }
    }

    // Everyone gets the demo password (hashed once), so any account can sign in to an endpoint.
    let hash = crate::crypto::hash_password(PASSWORD)?;
    let sealed = s.sealer.seal(PASSWORD.as_bytes())?;
    for u in s.db.list_users()? {
        if s.db.user_secrets(u.id).map(|x| x.password_hash.is_none()).unwrap_or(false) {
            s.db.set_user_password(u.id, &hash, &sealed)?;
        }
    }

    // ---- Plausible ages, last sign-ins and audit history.
    {
        let c = s.db.lock();
        for (i, (_, uid)) in users.iter().enumerate() {
            let created = ago(60 * 24 * (40 + (i as i64 * 37) % 600));
            let login = ago((i as i64 * 173) % (60 * 24 * 9) + 30);
            c.execute(
                "UPDATE users SET created_at = ?, last_login_at = CASE WHEN enabled = 1 THEN ? ELSE NULL END WHERE id = ?",
                rusqlite::params![ts(created), ts(login), uid.to_string()],
            )?;
        }
        // Recent enough that no demo password has expired.
        c.execute("UPDATE users SET password_set_at = ? WHERE password_set_at IS NOT NULL", [ts(ago(60 * 24 * 12))])?;
        c.execute("UPDATE ous SET created_at = ?", [ts(ago(60 * 24 * 420))])?;
        c.execute("UPDATE groups SET created_at = ?", [ts(ago(60 * 24 * 410))])?;
        c.execute("UPDATE policies SET created_at = ?, updated_at = ?", rusqlite::params![ts(ago(60 * 24 * 400)), ts(ago(60 * 24 * 12))])?;
        c.execute("UPDATE recycle_bin SET deleted_at = ?", [ts(ago(60 * 24 * 6))])?;
        c.execute("DELETE FROM audit", [])?;
        c.execute("DELETE FROM sessions", [])?;
    }
    s.db.meta_set("setup_at", &ts(ago(60 * 24 * 420)))?;
    audit_history(s, &eps, &mut r)?;
    tracing::info!("Demo directory ready: {} users, {} endpoints", users.len(), eps.len());
    Ok(())
}

/// Real, public CVEs in versions of apps a fleet like this could still run.
/// Fields: CVE, package, installed, fixed, score, exploited, title, source,
/// update with (empty: no fix, "os": an OS update), restart.
type DemoCve = (&'static str, &'static str, &'static str, &'static str, f64, bool, &'static str, &'static str, &'static str, bool);
const CHROME: DemoCve = (
    "CVE-2023-4863",
    "Google Chrome",
    "116.0.5845.141",
    "116.0.5845.187",
    8.8,
    true,
    "Heap buffer overflow in WebP lets a web page run code",
    "nvd",
    "winget:Google.Chrome",
    false,
);
const SEVEN_ZIP: DemoCve = (
    "CVE-2025-0411",
    "7-Zip",
    "24.07",
    "24.09",
    7.0,
    true,
    "Files extracted from an archive lose the Mark of the Web",
    "nvd",
    "winget:7zip.7zip",
    false,
);
const WINRAR: DemoCve = (
    "CVE-2023-38831",
    "WinRAR",
    "6.22",
    "6.23",
    7.8,
    true,
    "Opening a file in a crafted archive runs code",
    "nvd",
    "winget:RARLab.WinRAR",
    false,
);
const CLFS_11: DemoCve = (
    "CVE-2025-29824",
    "Windows",
    "26100.2314",
    "26100.3775 (KB5055523)",
    7.8,
    true,
    "Windows Common Log File System Driver Elevation of Privilege Vulnerability",
    "msrc",
    "os",
    true,
);
const CLFS_2022: DemoCve = (
    "CVE-2025-29824",
    "Windows",
    "20348.2849",
    "20348.3453 (KB5055526)",
    7.8,
    true,
    "Windows Common Log File System Driver Elevation of Privilege Vulnerability",
    "msrc",
    "os",
    true,
);
const SUDO: DemoCve = (
    "CVE-2025-32463",
    "sudo",
    "1.9.15p5-3ubuntu5",
    "1.9.15p5-3ubuntu5.24.04.1",
    9.3,
    true,
    "Local users can become root with the --chroot option",
    "osv",
    "apt:sudo",
    false,
);
const SSH_2404: DemoCve = (
    "CVE-2024-6387",
    "openssh",
    "1:9.6p1-3ubuntu13",
    "1:9.6p1-3ubuntu13.3",
    8.1,
    false,
    "Signal handler race in sshd can let a remote attacker run code as root",
    "osv",
    "apt:openssh-server",
    false,
);
const SSH_2204: DemoCve =
    ("CVE-2024-6387", "openssh", "1:8.9p1-3ubuntu0.7", "1:8.9p1-3ubuntu0.10", 8.1, false, SSH_2404.6, "osv", SSH_2404.8, false);
const SSH_DEBIAN: DemoCve =
    ("CVE-2024-6387", "openssh", "1:9.2p1-2+deb12u2", "1:9.2p1-2+deb12u3", 8.1, false, SSH_2404.6, "osv", SSH_2404.8, false);
const CURL: DemoCve = (
    "CVE-2023-38545",
    "curl",
    "7.88.1-10+deb12u3",
    "7.88.1-10+deb12u4",
    9.8,
    false,
    "Heap buffer overflow in the SOCKS5 proxy handshake",
    "osv",
    "apt:curl",
    false,
);
const UTIL_LINUX: DemoCve = (
    "CVE-2022-0563",
    "util-linux",
    "2.38.1-5+deb12u2",
    "",
    5.5,
    false,
    "chfn and chsh can show part of a file they shouldn't",
    "osv",
    "",
    false,
);
const WEBKIT: DemoCve =
    ("CVE-2024-44308", "macOS", "15.1", "15.1.1", 8.8, true, "Crafted web content can run code (JavaScriptCore)", "apple", "os", true);

fn demo_cves(b: &Machine) -> Vec<&'static DemoCve> {
    match b.host {
        "FIN-LT-014" | "SLS-LT-044" => vec![&CHROME, &CLFS_11],
        "FIN-DT-003" => vec![&CHROME, &CLFS_11, &WINRAR, &SEVEN_ZIP],
        "OPS-DT-012" | "SLS-LT-031" => vec![&CLFS_11, &SEVEN_ZIP],
        "OPS-KIOSK-01" | "HR-LT-007" => vec![&CLFS_11],
        "HQ-FS-01" | "HQ-PRINT-01" => vec![&CLFS_2022],
        "ENG-WS-201" | "ENG-LT-210" => vec![&SUDO, &SSH_2404],
        "HQ-WEB-01" => vec![&SSH_2204],
        "HQ-DB-01" => vec![&CURL, &SSH_DEBIAN, &UTIL_LINUX],
        "ENG-MBP-108" | "SLS-MBA-002" => vec![&WEBKIT],
        _ => vec![],
    }
}

fn demo_finding(id: Uuid, c: &DemoCve) -> Finding {
    Finding {
        endpoint_id: id,
        cve: c.0.into(),
        package: c.1.into(),
        installed: c.2.into(),
        fixed: c.3.into(),
        severity: Severity::from_score(c.4),
        score: Some(c.4),
        exploited: c.5,
        title: c.6.into(),
        source: c.7.into(),
        packages: c.8.split_once(':').map(|(m, n)| PackageFix { manager: m.into(), name: n.into() }).into_iter().collect(),
        os_update: c.8 == "os",
        needs_restart: c.9,
    }
}

const SOURCES: [&str; 5] = ["osv", "nvd", "msrc", "apple", "dnf"];

/// Scanning is on in a demo, with sample results. Nothing is looked up.
/// A few alerts, raised the way real ones are and then moved back in time.
fn seed_security_alerts(s: &AppState, eps: &[(Uuid, &Machine)]) -> Result<()> {
    use crate::security;
    security::save_settings(s, &security::Settings { enabled: true, notify: None, ..Default::default() })?;
    let ip = Some([203, 0, 113, 24].into());
    for name in ["admin", "administrator", "backup", "root", "scanner", "service", "support", "test", "avery.chen"] {
        security::sign_in_failed(s, name, "Admin Center", ip);
    }
    (0..6).for_each(|_| security::sign_in_failed(s, "jordan.patel", "RADIUS", None));
    let lease = |mac: &str, name: &str, ip: &str| crate::netsvc::dhcp::Lease {
        mac: mac.into(),
        ip: ip.into(),
        hostname: name.into(),
        expires: Utc::now() + Duration::hours(8),
        scope: "HQ Staff".into(),
        offered: false,
    };
    security::device_leased(s, &lease("da:a1:19:42:7e:10", "android-7f3c", "10.20.10.143"));
    if let Some((id, _)) = eps.iter().find(|(_, m)| m.host == "FIN-DT-003").or(eps.first()) {
        let r = TamperReport::now(od_core::protection::kind::SERVICE_STOPPED, "");
        security::tampered(s, *id, &r, "Stopped from the Services console. Off for 47 minutes.");
    }
    security::demo_threat_list(&s.db)?;
    for (id, _) in eps.iter().filter(|(_, m)| m.os != OsFamily::Android) {
        security::agent_config(s, *id, "")?;
    }
    if let Some((id, _)) = eps.iter().find(|(_, m)| m.host == "FIN-LT-014") {
        let f = NetworkFinding {
            detection: netwatch::THREAT_LIST.into(),
            remote: Some([203, 0, 113, 66].into()),
            port: 443,
            count: 9,
            program: netwatch::Program {
                pid: 6120,
                path: "C:\\Users\\avery.chen\\AppData\\Roaming\\updater32.exe".into(),
                command: "updater32.exe -s".into(),
                user: "avery.chen".into(),
                parent: "WINWORD.EXE".into(),
                started: Some(ago(9)),
                sha256: crate::crypto::sha256_hex(b"sample"),
            },
            ..Default::default()
        };
        if let Some(alert) = security::network_found(s, *id, &f) {
            let packet = |ms: i64, out: bool, flags: u8, len: u32| {
                let (me, bad) = ([10, 20, 10, 31], [203, 0, 113, 66]);
                let (from, to, ports) = if out { (me, bad, [50412u16, 443]) } else { (bad, me, [443, 50412]) };
                let mut data = vec![0u8; 40];
                (data[0], data[8], data[9], data[32], data[33]) = (0x45, 64, 6, 5 << 4, flags);
                data[2..4].copy_from_slice(&(len as u16).to_be_bytes());
                data[12..16].copy_from_slice(&from);
                data[16..20].copy_from_slice(&to);
                data[20..22].copy_from_slice(&ports[0].to_be_bytes());
                data[22..24].copy_from_slice(&ports[1].to_be_bytes());
                od_core::packets::Packet { at: ago(8).timestamp_micros() + ms * 1000, len, data }
            };
            let mut all = vec![packet(0, true, 2, 52), packet(43, false, 18, 52), packet(44, true, 16, 40)];
            for i in 0..8 {
                all.extend([packet(60 + i * 20_000, true, 24, 342), packet(104 + i * 20_000, false, 24, 118)]);
            }
            s.db.packets_save(&s.sealer, alert, all)?;
        }
    }
    security::save_settings(s, &security::Settings { enabled: true, ..Default::default() })?;
    let c = s.db.lock();
    for (detection, mins) in
        [(netwatch::THREAT_LIST, 8), ("sign_in_spray", 42), ("sign_in_account", 310), ("new_device", 1700), ("agent_tamper", 1480)]
    {
        let at = ago(mins);
        let rows: Vec<(i64, String)> = c
            .prepare("SELECT id, data FROM security_alerts WHERE detection = ?")?
            .query_map([detection], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        for (id, data) in rows {
            let mut d: serde_json::Value = serde_json::from_str(&data)?;
            for (i, t) in d["timeline"].as_array_mut().into_iter().flatten().enumerate() {
                t["at"] = serde_json::json!(at + Duration::seconds(i as i64 * 20));
            }
            c.execute(
                "UPDATE security_alerts SET data = ?1, first_at = ?2, last_at = ?2 WHERE id = ?3",
                rusqlite::params![d.to_string(), at.timestamp(), id],
            )?;
        }
    }
    Ok(())
}

fn seed_vulnerabilities(s: &AppState, eps: &[(Uuid, &Machine)]) -> Result<()> {
    crate::vuln::save_settings(&s.db, &crate::vuln::Settings { scanning: true, ..Default::default() })?;
    for (id, b) in eps {
        // An agent this old can't report its software.
        if b.os == OsFamily::Android || b.agent != AGENT {
            continue;
        }
        s.db.vuln_set_auto_mode(*id, Default::default())?;
        let mut findings: Vec<Finding> = demo_cves(b).into_iter().map(|c| demo_finding(*id, c)).collect();
        // Fixed a while ago, for the history.
        let old = match b.host {
            "FIN-LT-022" => Some((&CHROME, "avery.chen", 60 * 26)),
            "HR-LT-007" => Some((&SEVEN_ZIP, "Automatic fix", 60 * 24 * 3)),
            "ENG-MBP-101" => Some((&WEBKIT, "sam.rivera", 60 * 24 * 6)),
            _ => None,
        };
        findings.extend(old.map(|(c, ..)| demo_finding(*id, c)));
        s.db.vuln_save(*id, &Outcome { findings, complete: SOURCES.to_vec(), problems: vec![] })?;
        let c = s.db.lock();
        let scanned = ago(b.offline_for.unwrap_or(12)).timestamp();
        c.execute(
            "UPDATE vuln_endpoints SET reported_at = ?1, scanned_at = ?1, taken_at = ?1, queued = 0 WHERE endpoint_id = ?2",
            rusqlite::params![scanned, id.to_string()],
        )?;
        let first = ago(60 * 24 * 9).timestamp();
        c.execute(
            "UPDATE vuln_findings SET first_seen = ?1, fix_seen_at = CASE WHEN fix_seen_at IS NULL THEN NULL ELSE ?1 END WHERE endpoint_id = ?2",
            rusqlite::params![first, id.to_string()],
        )?;
        if let Some((cve, by, mins)) = old {
            c.execute(
                "UPDATE vuln_findings SET fixed_at = ?, fixed_by = ? WHERE endpoint_id = ? AND cve = ?",
                rusqlite::params![ago(mins).timestamp(), by, id.to_string(), cve.0],
            )?;
        }
    }
    Ok(())
}

/// A demo scan finds what is still open; a demo fix closes what it covers.
fn simulate_scan(s: &AppState, id: Uuid, fix: Option<&JobKind>) -> Result<()> {
    let mut findings: Vec<Finding> = s.db.vuln_findings(Some(id), false)?.into_iter().map(|r| r.finding).collect();
    if let Some(JobKind::FixVulnerabilities { packages, os_updates, .. }) = fix {
        findings.retain(|f| !(f.os_update && *os_updates || f.packages.iter().any(|p| packages.contains(p))));
    }
    s.db.vuln_save(id, &Outcome { findings, complete: SOURCES.to_vec(), problems: vec![] })
}

fn audit_history(s: &AppState, eps: &[(Uuid, &Machine)], r: &mut Rng) -> Result<()> {
    let mut rows: Vec<(DateTime<Utc>, String, &str, String, String)> = vec![];
    let mut add = |mins: i64, actor: &str, action: &'static str, target: &str, details: &str| {
        rows.push((ago(mins), actor.into(), action, target.into(), details.into()));
    };
    add(60 * 24 * 420, "avery.chen", "domain.setup", DOMAIN, &format!("Organization \"{ORGANIZATION}\" created"));
    for (i, (_, b)) in eps.iter().enumerate() {
        add(
            60 * 24 * (300 - i as i64 * 11),
            "Endpoint Agent",
            "endpoint.enroll",
            b.host,
            &format!("{} via enrollment token \"HQ rollout\"", b.os.label()),
        );
    }
    // A month of day-to-day administration.
    let admins = ["avery.chen", "jordan.patel", "riley.morgan", "sam.rivera"];
    let people: Vec<String> =
        PEOPLE.iter().map(|p| format!("{}.{}", p.first.to_lowercase().replace('á', "a"), p.last.to_lowercase())).collect();
    for day in 0..30i64 {
        let base = 60 * 24 * day;
        for a in admins.iter().take(2 + (day % 3) as usize) {
            add(base + r.range(480, 560) as i64, a, "auth.login", a, "Admin Center, 10.20.10.5");
        }
        let who = &people[r.range(0, people.len() as u64 - 1) as usize];
        match day % 6 {
            0 => add(base + 600, "jordan.patel", "user.password_reset", who, "Must change at next sign-in"),
            1 => add(base + 640, "avery.chen", "policy.update", "Default Endpoint Policy", "Screen lock 10 minutes"),
            2 => add(base + 700, "riley.morgan", "user.update", who, "Title, department"),
            3 => add(base + 520, "jordan.patel", "laps.read", eps[r.range(0, eps.len() as u64 - 1) as usize].1.host, "Account hl-admin"),
            4 => add(base + 545, "unknown", "auth.failed", who, "Wrong password from 10.20.10.88"),
            _ => add(base + 610, "sam.rivera", "script.run", "Check uptime", "3 endpoints"),
        }
    }
    // A burst of failed sign-ins this morning, which the Overview flags.
    let target = &people[7];
    for (i, ip) in ["203.0.113.24", "203.0.113.24", "203.0.113.24", "198.51.100.7", "198.51.100.7", "203.0.113.24"].iter().enumerate() {
        add(95 - 6 * i as i64, "unknown", "auth.failed", target, &format!("Wrong password from {ip}"));
    }
    add(60 * 24 * 21, "avery.chen", "group.create", "Patch Pilot", "");
    add(60 * 24 * 21, "avery.chen", "group.computers", "Patch Pilot", "4 computers");
    add(60 * 24 * 14, "avery.chen", "iam.policy.create", "DenyShellOnProduction", "");
    add(60 * 24 * 14, "avery.chen", "iam.policy.attach", "DenyShellOnProduction", "Group Help Desk");
    add(60 * 24 * 13, "avery.chen", "iam.role.create", "ServerMaintenance", "Trusted: Tier 1 Admins");
    add(60 * 24 * 9, "sam.rivera", "iam.role.assume", "ServerMaintenance", "60 minutes");
    add(60 * 24 * 9 - 20, "sam.rivera", "shell.open", "HQ-WEB-01", "");
    add(60 * 24 * 9 - 45, "sam.rivera", "shell.close", "HQ-WEB-01", "25 minutes");
    add(60 * 24 * 6, "avery.chen", "user.delete", "kai.becker", "Moved to the Recycle Bin");
    add(60 * 24 * 4, "avery.chen", "pso.create", "Privileged accounts", "Precedence 10");
    add(60 * 24 * 2, "avery.chen", "policy.create", "Kiosk Lockdown", "Kiosks");
    add(60 * 25, "jordan.patel", "helpdesk.reply", "OPS-DT-012", "");
    add(60 * 5, "sam.rivera", "job.create", "HQ-FS-01", "Script");
    add(132, "jordan.patel", "helpdesk.reply", "FIN-DT-003", "");
    add(120, "jordan.patel", "job.create", "FIN-DT-003", "BitLocker status");
    rows.sort_by_key(|r| r.0);
    let c = s.db.lock();
    for (at, actor, action, target, details) in rows {
        c.execute(
            "INSERT INTO audit(at, actor, action, target, details) VALUES (?, ?, ?, ?, ?)",
            rusqlite::params![ts(at), actor, action, target, details],
        )?;
    }
    Ok(())
}

// --------------------------------------------------------------- simulator

/// Stand in for the agents of a demo directory: keep online endpoints
/// checked in, finish queued jobs and answer live queries.
pub fn spawn_simulator(s: AppState) {
    // Endpoints that were online when the demo was created stay online.
    let online: Vec<Uuid> =
        s.db.list_endpoints()
            .unwrap_or_default()
            .into_iter()
            .filter(|e| (e.online && e.os != OsFamily::Android) || e.hostname == "OPS-SCAN-07")
            .map(|e| e.id)
            .collect();
    tokio::spawn(async move {
        let mut tick = 0u64;
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(500)).await;
            tick += 1;
            for id in &online {
                for q in crate::api::manage::take_queries(*id) {
                    let host = s.db.get_endpoint(*id).ok().flatten();
                    let data = host.as_ref().map(|e| answer(e, &q.query)).unwrap_or(Value::Null);
                    crate::api::manage::answer(*id, q.id, QueryResult { ok: true, data, error: String::new() });
                }
                for j in s.db.claim_jobs(*id).unwrap_or_default() {
                    let (ok, out) = simulate_job(&j.kind);
                    let _ = s.db.finish_job(j.id, *id, ok, Some(if ok { 0 } else { 1 }), &out);
                    if matches!(j.kind, JobKind::ScanVulnerabilities | JobKind::FixVulnerabilities { .. }) {
                        let _ = simulate_scan(&s, *id, Some(&j.kind));
                    }
                }
                let _ = backups::simulate(&s, *id);
            }
            if tick.is_multiple_of(20) {
                let now = ts(Utc::now());
                let c = s.db.lock();
                for id in &online {
                    let _ = c.execute("UPDATE endpoints SET last_seen_at = ? WHERE id = ?", rusqlite::params![now, id.to_string()]);
                }
            }
        }
    });
}

fn simulate_job(kind: &JobKind) -> (bool, String) {
    let note = "\n\n(Simulated by the demo directory. No real computer ran this.)";
    let out = match kind {
        JobKind::Script { .. } => "Completed successfully.".to_string(),
        JobKind::RefreshInventory => "Inventory sent.".into(),
        JobKind::RestartAgent => "Agent restarted.".into(),
        JobKind::ScanUpdates => "Scan finished.".into(),
        JobKind::InstallUpdates { .. } => "Installed 2 updates. No restart needed.".into(),
        JobKind::NotifyUser { .. } => "Shown to the signed-in user.".into(),
        JobKind::ScanVulnerabilities => "Installed software reported.".into(),
        JobKind::FixVulnerabilities { .. } => "Fixes installed. No restart needed.".into(),
        JobKind::Manage { .. } => "Done.".into(),
        JobKind::RestoreBackup { options, .. } if options.test => {
            "Everything in the backup was read and is intact. A restore would put it back; nothing was changed.".into()
        }
        JobKind::RestoreBackup { .. } => "Restored.".into(),
        _ => "Done.".into(),
    };
    (true, format!("{out}{note}"))
}

fn answer(e: &Endpoint, q: &ManageQuery) -> Value {
    let svc = |name: &str, display: &str, state: &str, startup: &str, account: &str| ServiceInfo {
        name: name.into(),
        display_name: display.into(),
        description: String::new(),
        state: state.into(),
        startup: startup.into(),
        pid: if state == "running" { Some(1000 + name.len() as u32 * 37) } else { None },
        account: account.into(),
        configurable: true,
    };
    let app = |name: &str, version: &str, publisher: &str, source: &str, pkg: &str, update: &str| SoftwareInfo {
        name: name.into(),
        version: version.into(),
        publisher: publisher.into(),
        source: source.into(),
        package_id: pkg.into(),
        manager: if pkg.is_empty() { String::new() } else { source.into() },
        update: update.into(),
    };
    let proc_ = |pid: u32, name: &str, user: &str, cpu: f32, mb: u64, cmd: &str| ProcessInfo {
        pid,
        parent: Some(1),
        name: name.into(),
        user: user.into(),
        cpu_percent: cpu,
        memory_bytes: mb * 1024 * 1024,
        run_secs: 3600 * 5 + pid as u64,
        command: cmd.into(),
    };
    let user = e.inventory.logged_in_users.first().cloned().unwrap_or_else(|| "root".into());
    let v = match (q, e.os) {
        (ManageQuery::Services, OsFamily::Windows) => serde_json::to_value(ServiceReport {
            manager: "scm".into(),
            services: vec![
                svc("Spooler", "Print Spooler", if e.hostname == "HQ-PRINT-01" { "running" } else { "stopped" }, "automatic", "LocalSystem"),
                svc("WinDefend", "Microsoft Defender Antivirus Service", "running", "automatic", "LocalSystem"),
                svc("wuauserv", "Windows Update", "running", "manual", "LocalSystem"),
                svc("LanmanServer", "Server", "running", "automatic", "LocalSystem"),
                svc("TermService", "Remote Desktop Services", "stopped", "manual", "NetworkService"),
                svc("BITS", "Background Intelligent Transfer Service", "running", "automatic_delayed", "LocalSystem"),
                svc("OpenDirectoryAgent", "OpenDirectory Endpoint Agent", "running", "automatic", "LocalSystem"),
            ],
        }),
        (ManageQuery::Services, OsFamily::Macos) => serde_json::to_value(ServiceReport {
            manager: "launchd".into(),
            services: vec![
                svc("com.apple.screensharing", "Screen Sharing", "stopped", "manual", "root"),
                svc("com.openssh.sshd", "Remote Login (SSH)", "stopped", "disabled", "root"),
                svc("dev.opendirectory.agent", "OpenDirectory Endpoint Agent", "running", "automatic", "root"),
            ],
        }),
        (ManageQuery::Services, _) => {
            let mut v = vec![
                svc("sshd.service", "OpenSSH server daemon", "running", "enabled", "root"),
                svc("chronyd.service", "NTP client/server", "running", "enabled", "chrony"),
                svc("opendirectory-agent.service", "OpenDirectory Endpoint Agent", "running", "enabled", "root"),
                svc("cups.service", "CUPS Scheduler", "inactive", "disabled", "root"),
            ];
            if e.hostname == "HQ-DB-01" {
                v.push(svc("postgresql@16-main.service", "PostgreSQL Cluster 16-main", "running", "enabled", "postgres"));
            }
            if e.hostname == "HQ-WEB-01" || e.hostname == "RTM-DOCK-01" {
                v.push(svc("docker.service", "Docker Application Container Engine", "running", "enabled", "root"));
                v.push(svc("nginx.service", "A high performance web server", if e.hostname == "HQ-WEB-01" { "running" } else { "failed" }, "enabled", "www-data"));
            }
            serde_json::to_value(ServiceReport { manager: "systemd".into(), services: v })
        }
        (ManageQuery::Software, OsFamily::Windows) => serde_json::to_value(SoftwareReport {
            items: vec![
                app("Mozilla Firefox", "132.0.2", "Mozilla", "winget", "Mozilla.Firefox", "133.0"),
                app("7-Zip", "24.08", "Igor Pavlov", "winget", "7zip.7zip", ""),
                app("Zoom Workplace", "6.2.6", "Zoom Video Communications", "winget", "Zoom.Zoom", "6.2.10"),
                app("Microsoft 365 Apps for business", "16.0.18129", "Microsoft Corporation", "programs", "", ""),
                app("Adobe Acrobat Reader", "24.004.20220", "Adobe", "winget", "Adobe.Acrobat.Reader.64-bit", ""),
            ],
            managers: vec!["winget".into()],
            notes: vec![],
        }),
        (ManageQuery::Software, OsFamily::Macos) => serde_json::to_value(SoftwareReport {
            items: vec![
                app("Firefox", "132.0.2", "Mozilla", "brew_cask", "firefox", "133.0"),
                app("Slack", "4.41.97", "Slack Technologies", "app", "", ""),
                app("Visual Studio Code", "1.95.3", "Microsoft", "brew_cask", "visual-studio-code", ""),
                app("git", "2.47.0", "", "brew", "git", "2.47.1"),
            ],
            managers: vec!["brew".into()],
            notes: vec![],
        }),
        (ManageQuery::Software, _) => serde_json::to_value(SoftwareReport {
            items: vec![
                app("openssl", "3.0.13-0ubuntu3.4", "", "apt", "openssl", "3.0.13-0ubuntu3.5"),
                app("curl", "8.5.0-2ubuntu10.5", "", "apt", "curl", ""),
                app("htop", "3.3.0-4build1", "", "apt", "htop", ""),
                app("docker-ce", "27.3.1-1", "Docker Inc.", "apt", "docker-ce", "27.4.0-1"),
            ],
            managers: vec!["apt".into(), "flatpak".into()],
            notes: vec![],
        }),
        (ManageQuery::Processes, os) => {
            let procs = match os {
                OsFamily::Windows => vec![
                    proc_(4, "System", "SYSTEM", 0.3, 1, ""),
                    proc_(912, "svchost.exe", "SYSTEM", 0.8, 64, "C:\\Windows\\system32\\svchost.exe -k netsvcs"),
                    proc_(2840, "MsMpEng.exe", "SYSTEM", 1.9, 210, ""),
                    proc_(6120, "explorer.exe", &user, 0.6, 140, "C:\\Windows\\explorer.exe"),
                    proc_(7344, "firefox.exe", &user, 4.2, 820, "\"C:\\Program Files\\Mozilla Firefox\\firefox.exe\""),
                    proc_(8012, "OUTLOOK.EXE", &user, 1.1, 390, ""),
                    proc_(3100, "od-agent.exe", "SYSTEM", 0.1, 18, ""),
                ],
                _ => vec![
                    proc_(1, "systemd", "root", 0.0, 12, "/sbin/init"),
                    proc_(845, "sshd", "root", 0.0, 8, "sshd: /usr/sbin/sshd -D"),
                    proc_(1204, "od-agent", "root", 0.1, 16, "/usr/bin/od-agent run"),
                    proc_(2210, "postgres", "postgres", 3.4, 2100, "postgres: 16/main: checkpointer"),
                    proc_(3301, "nginx", "www-data", 0.4, 40, "nginx: worker process"),
                    proc_(4410, "code", &user, 2.2, 650, "/usr/share/code/code"),
                ],
            };
            serde_json::to_value(ProcessReport {
                processes: procs,
                cpu_count: e.inventory.cpu_cores,
                cpu_percent: 11.5,
                memory_total: e.inventory.memory_bytes,
                memory_used: e.inventory.memory_bytes / 100 * 43,
            })
        }
        (ManageQuery::Containers, _) if e.hostname == "HQ-WEB-01" || e.hostname == "RTM-DOCK-01" => {
            let c = |id: &str, name: &str, image: &str, state: &str, status: &str, ports: &str| ContainerInfo {
                id: id.into(),
                name: name.into(),
                image: image.into(),
                state: state.into(),
                status: status.into(),
                ports: ports.into(),
                created: "3 weeks ago".into(),
                project: "portal".into(),
            };
            serde_json::to_value(ContainerReport {
                runtime: "docker".into(),
                version: "27.3.1".into(),
                containers: vec![
                    c("4f1c2a9e8b7d", "portal-web", "ghcr.io/harborline/portal:2.14.0", "running", "Up 6 days", "0.0.0.0:443->8443/tcp"),
                    c("9a8b7c6d5e4f", "portal-worker", "ghcr.io/harborline/portal:2.14.0", "running", "Up 6 days", ""),
                    c("1b2c3d4e5f6a", "redis", "redis:7.4-alpine", "running", "Up 6 days", "6379/tcp"),
                    c("7e6d5c4b3a29", "label-sync", "ghcr.io/harborline/label-sync:0.9.2", "exited", "Exited (1) 2 hours ago", ""),
                ],
                images: vec![
                    ImageInfo { id: "sha256:1a2b3c".into(), repository: "ghcr.io/harborline/portal".into(), tag: "2.14.0".into(), size: "312MB".into(), created: "3 weeks ago".into() },
                    ImageInfo { id: "sha256:4d5e6f".into(), repository: "redis".into(), tag: "7.4-alpine".into(), size: "41MB".into(), created: "5 weeks ago".into() },
                ],
                error: String::new(),
            })
        }
        (ManageQuery::Containers, _) => serde_json::to_value(ContainerReport { error: "Docker and Podman aren't installed.".into(), ..Default::default() }),
        (ManageQuery::ContainerLogs { .. }, _) => Ok(Value::String(
            "2026-11-28T21:14:03Z label-sync starting\n2026-11-28T21:14:04Z connecting to printer 10.20.1.12:9100\n2026-11-28T21:14:34Z error: connection timed out\n".into(),
        )),
        _ => Ok(Value::Null),
    };
    v.unwrap_or(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn seeds_a_complete_demo_directory() {
        let dir = std::env::temp_dir().join(format!("od-demo-test-{}", Uuid::new_v4()));
        seed_dir(&dir).await.unwrap();
        let db = crate::db::Db::open(&dir.join("directory.db")).unwrap();
        assert!(db.meta_get(META_KEY).unwrap().is_some());
        assert!(db.list_users().unwrap().len() > 40);
        assert!(db.list_endpoints().unwrap().len() > 20);
        assert!(db.list_policies().unwrap().len() >= 8);
        assert!(db.list_audit(500, None).unwrap().len() > 50);
        assert!(db.vuln_findings(None, false).unwrap().len() > 15);
        assert_eq!(db.vuln_findings(None, true).unwrap().len(), 3);
        assert_eq!(db.backup_jobs().unwrap().len(), 5);
        assert!(db.backup_runs(None).unwrap().len() > 60);
        // Every demo persona can sign in.
        for a in ACCOUNTS {
            let u = db.get_user_by_username(a.username).unwrap().unwrap_or_else(|| panic!("{} missing", a.username));
            assert!(u.enabled);
        }
        // Seeding again leaves it alone.
        seed_dir(&dir).await.unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
