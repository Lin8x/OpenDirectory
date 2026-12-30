//! Security Alerts: things on the network and on endpoints that someone
//! should look at.
//!
//! Detections call [`raise`]. The same thing happening again updates the open
//! alert instead of adding another one, and nothing is raised while Security
//! Alerts or that detection is off, or for something an admin closed as
//! expected. Off until an admin turns it on.
//!
//! The data comes from the server itself (sign-ins to OpenDirectory, DHCP
//! leases, DNS lookups) and from agents (tamper reports, and connections that
//! match what [`agent_config`] tells them to watch for).

use std::collections::{BTreeSet, HashMap, HashSet};
use std::net::IpAddr;
use std::sync::{LazyLock, Mutex};
use std::time::Instant;

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Duration, Utc};
use od_core::netwatch::{self, NetworkFinding, SavePackets, WatchConfig};
use od_core::packets::{Headers, Packet, ACK, MAX_BYTES, MAX_COUNT, SYN};
use od_core::protection::{kind, TamperReport};
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::Db;
use crate::netsvc::dhcp::Lease;
use crate::AppState;

const SETTINGS_KEY: &str = "security_alerts";
/// Failed sign-ins count together within this time.
const SIGN_IN_WINDOW_MINUTES: i64 = 60;
/// This many failures for one account raise an alert.
const ACCOUNT_FAILURES: usize = 5;
/// This many different accounts tried from one address raise an alert.
const SPRAY_ACCOUNTS: usize = 8;
/// Saved packets are kept this long.
const KEEP_PACKETS_DAYS: i64 = 7;
/// Closed alerts are kept this long.
const KEEP_CLOSED_DAYS: i64 = 90;
/// Free to use with credit to The Spamhaus Project; at most one download an hour.
const THREAT_LISTS: [&str; 2] = ["https://www.spamhaus.org/drop/drop_v4.json", "https://www.spamhaus.org/drop/drop_v6.json"];
const THREAT_LIST_KEY: &str = "threat_list";
const THREAT_LIST_HOURS: i64 = 24;
/// Long, random-looking names under one domain from one device within ten minutes.
const ODD_LOOKUPS: usize = 150;
const LOOKUP_WINDOW: std::time::Duration = std::time::Duration::from_secs(600);
/// An alert's timeline keeps its first entry and the latest ones.
const MAX_TIMELINE: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Low,
    Medium,
    High,
    Critical,
}

/// One thing that is watched for, with the advice its alerts show.
#[derive(Debug, Serialize)]
pub struct Detection {
    pub id: &'static str,
    /// traffic, sign_in, device or tamper.
    pub category: &'static str,
    pub name: &'static str,
    /// Where the data comes from.
    pub source: &'static str,
    pub covers: &'static str,
    pub advice: &'static [&'static str],
    pub harmless: &'static str,
    /// MITRE ATT&CK technique.
    pub technique: Option<(&'static str, &'static str)>,
}

pub const SIGN_IN_ACCOUNT: &str = "sign_in_account";
pub const SIGN_IN_SPRAY: &str = "sign_in_spray";
pub const NEW_DEVICE: &str = "new_device";
pub const AGENT_TAMPER: &str = "agent_tamper";
pub const SECOND_DHCP: &str = "second_dhcp";
pub const DNS_LOOKUPS: &str = "dns_lookups";

const ENDPOINT_AGENT: &str = "Endpoint Agent";

pub const DETECTIONS: [Detection; 11] = [
    Detection {
        id: netwatch::THREAT_LIST,
        category: "traffic",
        name: "Connections to addresses on a threat list",
        source: ENDPOINT_AGENT,
        covers: "Networks on the Spamhaus DROP list",
        advice: &[
            "End the program and see whether it starts again.",
            "Run a full antivirus scan on the endpoint.",
            "If anyone signed in to something important there today, reset the password.",
        ],
        harmless: "Rarely. A shared hosting address can end up on a list by mistake.",
        technique: Some(("T1071", "Application Layer Protocol")),
    },
    Detection {
        id: netwatch::SCAN,
        category: "traffic",
        name: "Scanning the network",
        source: ENDPOINT_AGENT,
        covers: "One program trying many local addresses",
        advice: &["Check who started the program and why.", "If it's one of your tools, close this alert as expected."],
        harmless: "Network inventory and monitoring tools do this on purpose.",
        technique: Some(("T1046", "Network Service Discovery")),
    },
    Detection {
        id: netwatch::LISTENER,
        category: "traffic",
        name: "New program listening for connections",
        source: ENDPOINT_AGENT,
        covers: "Programs that weren't there when Security Alerts was turned on",
        advice: &[
            "Check that someone installed the program on purpose.",
            "If other devices don't need it, block its port in the firewall.",
        ],
        harmless: "Usually newly installed software, such as a printer driver, a game or a developer tool.",
        technique: None,
    },
    Detection {
        id: DNS_LOOKUPS,
        category: "traffic",
        name: "Unusual DNS lookups",
        source: "DNS server",
        covers: "Devices that use this server for DNS",
        advice: &["Find the program making the lookups.", "Data can be smuggled out this way, so treat an unknown program as suspect."],
        harmless: "Some antivirus and content delivery services use long names too.",
        technique: Some(("T1071.004", "DNS")),
    },
    Detection {
        id: netwatch::BEACON,
        category: "traffic",
        name: "Same address contacted at regular intervals",
        source: ENDPOINT_AGENT,
        covers: "Many false alarms, so off to start with",
        advice: &["Check that you know the program and who the address belongs to."],
        harmless: "Usually. Many programs look for updates or messages on a timer.",
        technique: Some(("T1071", "Application Layer Protocol")),
    },
    Detection {
        id: SIGN_IN_ACCOUNT,
        category: "sign_in",
        name: "Repeated failed sign-ins for one account",
        source: "Sign-in log",
        covers: "Admin Center, LDAP and RADIUS",
        advice: &[
            "Ask the account's owner whether this was them.",
            "If not, reset the password and require two-factor sign-in.",
            "Look for a device or app that still has an old password saved.",
        ],
        harmless: "Often a phone, printer or app that still uses an old password.",
        technique: Some(("T1110.001", "Password Guessing")),
    },
    Detection {
        id: SIGN_IN_SPRAY,
        category: "sign_in",
        name: "One address trying many accounts",
        source: "Sign-in log",
        covers: "Admin Center and LDAP",
        advice: &["Find the device that has this address.", "Require two-factor sign-in for every Domain Admin."],
        harmless: "An app or reverse proxy that signs people in for others shows as one address.",
        technique: Some(("T1110.003", "Password Spraying")),
    },
    Detection {
        id: netwatch::HOST_SIGN_IN,
        category: "sign_in",
        name: "Repeated failed SSH and Remote Desktop sign-ins",
        source: ENDPOINT_AGENT,
        covers: "Linux and Windows",
        advice: &[
            "Ask whoever uses the account whether this was them.",
            "If one worked and it wasn't them, change the password and end the account's sessions.",
            "If the endpoint can be reached from the internet, allow only your own addresses or turn off password sign-in.",
        ],
        harmless: "Servers reachable from the internet see this all the time. Failures alone mean nobody got in.",
        technique: Some(("T1110.001", "Password Guessing")),
    },
    Detection {
        id: SECOND_DHCP,
        category: "device",
        name: "Second DHCP server on the network",
        source: "DHCP server",
        covers: "This server's own network, while it runs DHCP",
        advice: &["Find the device by its address in your switch or access point.", "Unplug it, or turn off DHCP on it."],
        harmless: "Often a home router plugged in with its LAN port, or a second server you set up on purpose.",
        technique: Some(("T1557.003", "DHCP Spoofing")),
    },
    Detection {
        id: NEW_DEVICE,
        category: "device",
        name: "New device on the network",
        source: "DHCP server",
        covers: "Networks where this server runs DHCP",
        advice: &["If nobody knows it, block it in your access point or switch.", "If it's a company device, enroll it."],
        harmless: "Usually a visitor's or an employee's phone. Phones can also show up again with a new private address.",
        technique: Some(("T1200", "Hardware Additions")),
    },
    Detection {
        id: AGENT_TAMPER,
        category: "tamper",
        name: "Agent stopped, disabled or removed",
        source: "Endpoint Agent",
        covers: "All endpoints",
        advice: &["Ask the person using the endpoint what happened.", "Remove local admin rights if they aren't needed."],
        harmless: "Can happen during troubleshooting or a repair.",
        technique: Some(("T1685", "Disable or Modify Tools")),
    },
];

pub fn detection(id: &str) -> Option<&'static Detection> {
    DETECTIONS.iter().find(|d| d.id == id)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Settings {
    pub enabled: bool,
    /// Detections that are turned off.
    pub off: BTreeSet<String>,
    /// Alerts this severe or worse go to Slack, Teams and webhooks. None: nothing does.
    pub notify: Option<Severity>,
    pub packets: SavePackets,
    pub full_packets: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            enabled: false,
            off: BTreeSet::from([netwatch::BEACON.to_string()]),
            notify: Some(Severity::High),
            packets: SavePackets::Before,
            full_packets: false,
        }
    }
}

pub fn settings(db: &Db) -> Settings {
    db.meta_get(SETTINGS_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
}

/// Save the settings. Turning Security Alerts on takes the devices that have
/// a lease now as known, so they don't all show up as new.
pub fn save_settings(s: &AppState, v: &Settings) -> Result<()> {
    if v.enabled && !settings(&s.db).enabled {
        for l in crate::netsvc::dhcp::load_leases(s) {
            s.db.device_is_new(&l.mac)?;
        }
    }
    s.db.meta_set(SETTINGS_KEY, &serde_json::to_string(v)?)
}

fn watching(s: &AppState, detection: &str) -> bool {
    let v = settings(&s.db);
    v.enabled && !v.off.contains(detection) && !s.replication.is_replica()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Moment {
    pub at: DateTime<Utc>,
    pub text: String,
}

/// What a detection found.
pub struct Found {
    pub detection: &'static str,
    /// The same key again is the same alert.
    pub key: String,
    pub severity: Severity,
    pub title: String,
    pub summary: String,
    pub endpoint: Option<Uuid>,
    /// Where it happened, when that isn't an endpoint.
    pub place: String,
    pub facts: Vec<(String, String)>,
    pub analysis: Vec<(String, String)>,
    pub event: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct Data {
    facts: Vec<(String, String)>,
    analysis: Vec<(String, String)>,
    timeline: Vec<Moment>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Alert {
    pub id: i64,
    pub detection: String,
    pub severity: Severity,
    pub title: String,
    pub summary: String,
    pub endpoint_id: Option<Uuid>,
    pub place: String,
    pub facts: Vec<(String, String)>,
    pub analysis: Vec<(String, String)>,
    pub timeline: Vec<Moment>,
    pub first_at: DateTime<Utc>,
    pub last_at: DateTime<Utc>,
    pub count: i64,
    pub closed: Option<Closed>,
    pub packets: Option<Saved>,
}

/// About the packets saved with an alert.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Saved {
    pub at: DateTime<Utc>,
    pub count: i64,
    pub bytes: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Closed {
    pub at: DateTime<Utc>,
    pub by: String,
    pub reason: Reason,
    pub note: String,
    /// Still set to not alert again.
    pub muted: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    Resolved,
    FalseAlarm,
    /// Don't alert again for the same thing.
    Expected,
}

/// Raise an alert, or add to the open one for the same thing. Gives its number.
pub fn raise(s: &AppState, f: Found) -> Option<i64> {
    if !watching(s, f.detection) {
        return None;
    }
    let (sev, title, summary) = (f.severity, f.title.clone(), f.summary.clone());
    let place = f.endpoint.and_then(|id| s.db.get_endpoint(id).ok().flatten()).map(|e| e.hostname).unwrap_or_else(|| f.place.clone());
    match s.db.security_raise(f) {
        // Tell people once, and again when it gets worse.
        Ok(Some((id, worse))) => {
            if worse && settings(&s.db).notify.is_some_and(|min| sev >= min) {
                s.db.audit("Security Alerts", "security.alert", &place, &format!("{title}: {summary}"));
            }
            Some(id)
        }
        Ok(None) => None,
        Err(e) => {
            tracing::warn!("couldn't save a security alert: {e:#}");
            None
        }
    }
}

fn pairs<const N: usize>(v: [(&str, String); N]) -> Vec<(String, String)> {
    v.into_iter().filter(|(_, v)| !v.is_empty()).map(|(k, v)| (k.to_string(), v)).collect()
}

/// A sign-in to OpenDirectory failed because the name or password was wrong.
/// `from` is the address it came from, when that says who tried: a RADIUS
/// client asks for others, so it has none.
pub fn sign_in_failed(s: &AppState, account: &str, service: &str, from: Option<IpAddr>) {
    if !watching(s, SIGN_IN_ACCOUNT) && !watching(s, SIGN_IN_SPRAY) {
        return;
    }
    let from = from.map(|ip| ip.to_canonical()).filter(|ip| !ip.is_loopback()).map(|ip| ip.to_string()).unwrap_or_default();
    // Someone who types a password as the name shouldn't fill the alert.
    let account: String = account.chars().filter(|c| !c.is_control()).take(64).collect();
    let recent = match s.db.sign_in_failure(&account, service, &from) {
        Ok(v) => v,
        Err(e) => return tracing::warn!("couldn't record a failed sign-in: {e:#}"),
    };
    let source = if from.is_empty() { service.to_string() } else { format!("{service}, from {from}") };
    let mine: Vec<_> = recent.iter().filter(|f| f.account == account).collect();
    if mine.len() >= ACCOUNT_FAILURES {
        let known = s.db.get_user_by_username(&account).ok().flatten();
        let addresses: BTreeSet<&str> = mine.iter().map(|f| f.from.as_str()).filter(|f| !f.is_empty()).collect();
        let services: BTreeSet<&str> = mine.iter().map(|f| f.service.as_str()).collect();
        raise(
            s,
            Found {
                detection: SIGN_IN_ACCOUNT,
                key: format!("account:{account}"),
                severity: Severity::Medium,
                title: format!("Repeated failed sign-ins for {account}"),
                summary: format!("{} failed in the last hour.", mine.len()),
                endpoint: None,
                place: service.into(),
                facts: pairs([("Account", account.clone()), ("From", join(&addresses)), ("Signing in to", join(&services))]),
                analysis: pairs([
                    ("Failed in the last hour", mine.len().to_string()),
                    ("Account exists", if known.is_some() { "Yes" } else { "No" }.into()),
                    (
                        "Account type",
                        known.map(|u| if u.role == od_core::Role::Admin { "Domain Admin" } else { "User" }.to_string()).unwrap_or_default(),
                    ),
                ]),
                event: format!("Failed sign-in: {source}"),
            },
        );
    }
    if from.is_empty() {
        return;
    }
    let same: Vec<_> = recent.iter().filter(|f| f.from == from).collect();
    let accounts: BTreeSet<&str> = same.iter().map(|f| f.account.as_str()).collect();
    if accounts.len() >= SPRAY_ACCOUNTS {
        let exist = accounts.iter().filter(|a| s.db.get_user_by_username(a).ok().flatten().is_some()).count();
        let shown: Vec<&str> = accounts.iter().take(10).copied().collect();
        let more = accounts.len() - shown.len();
        raise(
            s,
            Found {
                detection: SIGN_IN_SPRAY,
                key: format!("address:{from}"),
                severity: Severity::High,
                title: format!("One address tried {} accounts", accounts.len()),
                summary: format!("{from} failed to sign in as {} different users in the last hour.", accounts.len()),
                endpoint: s.db.endpoint_with_ip(&from),
                place: service.into(),
                facts: pairs([
                    ("From", from.clone()),
                    ("Signing in to", service.into()),
                    ("Accounts", format!("{}{}", shown.join(", "), if more > 0 { format!(" and {more} more") } else { String::new() })),
                ]),
                analysis: pairs([
                    ("Failed in the last hour", same.len().to_string()),
                    ("Accounts that exist", format!("{exist} of {}", accounts.len())),
                ]),
                event: format!("Failed sign-in as {account}"),
            },
        );
    }
}

/// A sign-in worked. Right after many failures, the password may have been guessed.
pub fn sign_in_worked(s: &AppState, account: &str, service: &str, from: Option<IpAddr>) {
    if !watching(s, SIGN_IN_ACCOUNT) {
        return;
    }
    let failed = s.db.sign_in_failures().unwrap_or_default().iter().filter(|f| f.account == account).count();
    if failed < ACCOUNT_FAILURES {
        return;
    }
    let from = from.map(|ip| ip.to_canonical().to_string()).unwrap_or_default();
    raise(
        s,
        Found {
            detection: SIGN_IN_ACCOUNT,
            key: format!("account:{account}"),
            severity: Severity::High,
            title: format!("Repeated failed sign-ins for {account}, then one that worked"),
            summary: format!("{failed} failed within an hour, then someone signed in."),
            endpoint: None,
            place: service.into(),
            facts: pairs([("Account", account.into()), ("Signed in from", from.clone()), ("Signing in to", service.into())]),
            analysis: pairs([("Failed before it worked", failed.to_string())]),
            event: if from.is_empty() { format!("Signed in: {service}") } else { format!("Signed in: {service}, from {from}") },
        },
    );
    let _ = s.db.sign_in_forget(account);
}

fn join(v: &BTreeSet<&str>) -> String {
    let shown: Vec<&str> = v.iter().take(5).copied().collect();
    let more = v.len() - shown.len();
    format!("{}{}", shown.join(", "), if more > 0 { format!(" and {more} more") } else { String::new() })
}

/// The DHCP server gave out an address.
pub fn device_leased(s: &AppState, l: &Lease) {
    // Learned even while the detection is off, so turning it on isn't noisy.
    if !settings(&s.db).enabled || !s.db.device_is_new(&l.mac).unwrap_or(false) {
        return;
    }
    let enrolled =
        s.db.list_endpoints().unwrap_or_default().iter().any(|e| e.inventory.interfaces.iter().any(|i| same_mac(&i.mac, &l.mac)));
    if enrolled {
        return;
    }
    // The second-lowest bit of the first byte marks an address the device made up.
    let private = l.mac.get(..2).and_then(|b| u8::from_str_radix(b, 16).ok()).is_some_and(|b| b & 2 != 0);
    let name: String = l.hostname.chars().filter(|c| !c.is_control()).take(64).collect();
    raise(
        s,
        Found {
            detection: NEW_DEVICE,
            key: format!("mac:{}", l.mac),
            severity: Severity::Low,
            title: "New device on the network".into(),
            summary: format!("{} isn't enrolled and got {} from your DHCP server.", if name.is_empty() { "A device" } else { &name }, l.ip),
            endpoint: None,
            place: l.scope.clone(),
            facts: pairs([
                ("Name it gave", name.clone()),
                ("Address", l.ip.clone()),
                ("MAC address", l.mac.clone()),
                ("Network", l.scope.clone()),
            ]),
            analysis: pairs([(
                "MAC address type",
                if private { "Private, made up by the device" } else { "Set by the manufacturer" }.into(),
            )]),
            event: format!("First lease, {}", l.ip),
        },
    );
}

/// Someone else answered as a DHCP server on this server's network.
pub fn other_dhcp(s: &AppState, server: IpAddr, offers: &str, gateway: &str, dns: &str) {
    raise(
        s,
        Found {
            detection: SECOND_DHCP,
            key: format!("dhcp:{server}"),
            severity: Severity::High,
            title: "Second DHCP server on the network".into(),
            summary: format!("{server} is handing out addresses alongside your DHCP server."),
            endpoint: s.db.endpoint_with_ip(&server.to_string()),
            place: server.to_string(),
            facts: pairs([
                ("Address", server.to_string()),
                ("Offered", offers.into()),
                ("Gateway it gives", gateway.into()),
                ("DNS it gives", dns.into()),
            ]),
            analysis: vec![],
            event: format!("Offered {offers}"),
        },
    );
}

/// Is a second DHCP server looked for?
pub fn wants_dhcp_check(s: &AppState) -> bool {
    watching(s, SECOND_DHCP)
}

fn same_mac(a: &str, b: &str) -> bool {
    let hex = |m: &str| m.chars().filter(char::is_ascii_hexdigit).collect::<String>().to_lowercase();
    !hex(a).is_empty() && hex(a) == hex(b)
}

/// An agent reported tampering.
pub fn tampered(s: &AppState, endpoint: Uuid, r: &TamperReport, detail: &str) {
    let severity = match r.kind.as_str() {
        kind::SERVICE_REMOVED | kind::SERVICE_DISABLED | kind::DEVICE_ADMIN_DISABLED => Severity::High,
        _ => Severity::Medium,
    };
    raise(
        s,
        Found {
            detection: AGENT_TAMPER,
            key: format!("tamper:{endpoint}:{}", r.kind),
            severity,
            title: r.label().into(),
            summary: if detail.is_empty() { "Reported by the Endpoint Agent.".into() } else { detail.into() },
            endpoint: Some(endpoint),
            place: String::new(),
            facts: vec![],
            analysis: vec![],
            event: r.label().into(),
        },
    );
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct ThreatList {
    networks: Vec<String>,
    /// When Spamhaus made the list, and its copyright line, which stays with it.
    published: DateTime<Utc>,
    copyright: String,
    fetched: DateTime<Utc>,
}

/// What the page says about the threat list.
#[derive(Debug, Clone, Serialize)]
pub struct ThreatListInfo {
    pub networks: usize,
    pub published: DateTime<Utc>,
    pub copyright: String,
}

fn threat_list(db: &Db) -> Option<ThreatList> {
    serde_json::from_str(&db.meta_get(THREAT_LIST_KEY).ok()??).ok()
}

pub fn threat_list_info(db: &Db) -> Option<ThreatListInfo> {
    threat_list(db).map(|l| ThreatListInfo { networks: l.networks.len(), published: l.published, copyright: l.copyright })
}

/// Add one downloaded file (a JSON object per line, the last one about the file).
fn read_threat_list(text: &str, into: &mut ThreatList) -> Result<()> {
    let mut complete = false;
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        let v: serde_json::Value = serde_json::from_str(line).context("the threat list isn't in the expected format")?;
        if let Some(c) = v["cidr"].as_str() {
            into.networks.push(c.into());
        } else if v["type"] == "metadata" {
            complete = true;
            into.published = into.published.max(time(v["timestamp"].as_i64().unwrap_or_default()));
            into.copyright = v["copyright"].as_str().unwrap_or_default().chars().take(200).collect();
        }
    }
    if !complete {
        bail!("the threat list was cut off");
    }
    Ok(())
}

async fn fetch_threat_list() -> Result<ThreatList> {
    let http = reqwest::Client::builder()
        .user_agent(concat!("OpenDirectory-Server/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(60))
        .build()?;
    let mut l = ThreatList { fetched: Utc::now(), ..Default::default() };
    for url in THREAT_LISTS {
        let text = http.get(url).send().await?.error_for_status()?.text().await?;
        read_threat_list(&text, &mut l)?;
    }
    if netwatch::Networks::new(l.networks.iter().map(String::as_str)).is_empty() {
        bail!("the threat list is empty");
    }
    Ok(l)
}

/// A made-up list for the demo directory, which downloads nothing.
pub fn demo_threat_list(db: &Db) -> Result<()> {
    let l = ThreatList {
        networks: vec!["203.0.113.0/24".into()],
        published: Utc::now(),
        copyright: "Sample data.".into(),
        fetched: Utc::now(),
    };
    db.meta_set(THREAT_LIST_KEY, &serde_json::to_string(&l)?)
}

/// Pruning, and downloading the threat list once a day while it's used.
pub fn spawn_upkeep(s: AppState) {
    tokio::spawn(async move {
        let mut tried: Option<Instant> = None;
        loop {
            if let Err(e) = prune(&s.db) {
                tracing::warn!("security alerts: {e:#}");
            }
            let old = || !threat_list(&s.db).is_some_and(|l| Utc::now() - l.fetched <= Duration::hours(THREAT_LIST_HOURS));
            if watching(&s, netwatch::THREAT_LIST)
                && !crate::demo::is_demo(&s)
                && old()
                && !tried.is_some_and(|t| t.elapsed().as_secs() <= 3700)
            {
                tried = Some(Instant::now());
                match fetch_threat_list().await {
                    Ok(l) => {
                        tracing::info!("threat list: {} networks", l.networks.len());
                        if let Err(e) = serde_json::to_string(&l).map_err(Into::into).and_then(|v| s.db.meta_set(THREAT_LIST_KEY, &v)) {
                            tracing::warn!("saving the threat list: {e:#}");
                        }
                    }
                    Err(e) => tracing::warn!("downloading the threat list: {e:#}"),
                }
            }
            // Short, so the list is there soon after Security Alerts is turned on.
            tokio::time::sleep(std::time::Duration::from_secs(15)).await;
        }
    });
}

/// What an agent should watch for. `have` is the threat list it already has.
pub fn agent_config(s: &AppState, endpoint: Uuid, have: &str) -> Result<WatchConfig> {
    let v = settings(&s.db);
    if !v.enabled {
        return Ok(WatchConfig::default());
    }
    if !s.replication.is_replica() {
        s.db.network_watched(endpoint)?;
    }
    let mut c = WatchConfig { enabled: true, off: v.off, packets: v.packets, full_packets: v.full_packets, ..Default::default() };
    if let Some(l) = threat_list(&s.db).filter(|_| !c.off.contains(netwatch::THREAT_LIST)) {
        c.list_version = l.fetched.timestamp().to_string();
        c.networks = (c.list_version != have).then_some(l.networks);
    }
    Ok(c)
}

/// An agent found something in its connections. The agent isn't trusted to
/// choose how serious it is or what the alert says.
pub fn network_found(s: &AppState, endpoint: Uuid, f: &NetworkFinding) -> Option<i64> {
    let detection = netwatch::AGENT_DETECTIONS.into_iter().find(|d| *d == f.detection)?;
    let clean = |v: &str, max: usize| v.chars().filter(|c| !c.is_control()).take(max).collect::<String>();
    if detection == netwatch::HOST_SIGN_IN {
        let (account, service) = (clean(&f.account, 64), if f.service == "SSH" { "SSH" } else { "Windows, over the network" });
        let from = f.remote.map(|ip| ip.to_canonical().to_string()).unwrap_or_default();
        let n = f.count;
        let (severity, title, summary, event) = if f.worked {
            (
                Severity::Critical,
                "Many failed sign-ins, then one that worked",
                format!("{from} failed {n} times, then signed in as {account}."),
                format!("Signed in as {account} from {from}"),
            )
        } else {
            (
                Severity::Medium,
                "Repeated failed sign-ins",
                format!("{n} failed in the last hour, most of them from {from}."),
                format!("{n} failed in the last hour"),
            )
        };
        let others: Vec<String> = f.sample.iter().take(10).map(|ip| ip.to_string()).collect();
        return raise(
            s,
            Found {
                detection,
                // Failures from everywhere are one alert. One that worked is its own.
                key: format!("{detection}:{endpoint}:{}", if f.worked { from.as_str() } else { "" }),
                severity,
                title: title.into(),
                summary,
                endpoint: Some(endpoint),
                place: String::new(),
                facts: pairs([
                    (if f.worked { "Account" } else { "Tried most" }, account),
                    ("From", from),
                    ("Signing in to", service.into()),
                ]),
                analysis: pairs([("Failed", n.to_string()), ("Other addresses", others.join(", "))]),
                event,
            },
        );
    }
    let p = &f.program;
    let path = if p.path.is_empty() { "Unknown program".to_string() } else { clean(&p.path, 300) };
    let name = path.rsplit(['/', '\\']).next().unwrap_or(&path).to_string();
    let to = f.remote.map(|ip| ip.to_canonical().to_string()).unwrap_or_default();
    let port = f.port;
    let sample: Vec<String> = f.sample.iter().take(10).map(|ip| ip.to_string()).collect();
    let (severity, title, summary, subject, event) = match detection {
        netwatch::THREAT_LIST => (
            Severity::Critical,
            "Connected to an address on a threat list".to_string(),
            format!("{name} reached {to}, which is on a list of networks run by criminals."),
            to.clone(),
            format!("{} to {to}, port {port}", if f.count == 1 { "Connection".into() } else { format!("{} connections", f.count) }),
        ),
        netwatch::SCAN => (
            Severity::High,
            "Scanning the local network".into(),
            format!("{name} tried port {port} on {} addresses in 5 minutes.", f.count),
            format!("{path}|{port}"),
            format!("Tried {} addresses, port {port}", f.count),
        ),
        netwatch::LISTENER => (
            Severity::Low,
            "New program listening for connections".into(),
            format!("{name} accepts connections from the network on port {port}."),
            path.clone(),
            format!("Listening on port {port}"),
        ),
        _ => (
            Severity::Medium,
            "Same address contacted at regular intervals".into(),
            format!("{name} contacts {to} about every {} seconds.", f.interval_secs),
            to.clone(),
            format!("{} connections, about {} seconds apart", f.count, f.interval_secs),
        ),
    };
    let elsewhere = s.db.security_elsewhere(detection, endpoint, &subject).unwrap_or(0);
    let list = threat_list_info(&s.db).filter(|_| detection == netwatch::THREAT_LIST);
    raise(
        s,
        Found {
            detection,
            key: format!("{detection}:{endpoint}:{subject}"),
            severity,
            title,
            summary,
            endpoint: Some(endpoint),
            place: String::new(),
            facts: pairs([
                ("Program", path),
                ("Run by", clean(&p.user, 100)),
                ("Address", if to.is_empty() { String::new() } else { format!("{to}, port {port}") }),
                ("Port", if to.is_empty() { port.to_string() } else { String::new() }),
                ("Threat list", list.map(|l| format!("Spamhaus DROP, {}", l.published.format("%Y-%m-%d"))).unwrap_or_default()),
            ]),
            analysis: pairs([
                ("Command line", clean(&p.command, 500)),
                ("Started by", clean(&p.parent, 100)),
                ("Started", p.started.map(|t| t.format("%Y-%m-%d %H:%M:%S UTC").to_string()).unwrap_or_default()),
                ("Process ID", if p.pid == 0 { String::new() } else { p.pid.to_string() }),
                ("Some of the addresses", sample.join(", ")),
                (
                    "SHA-256",
                    if p.sha256.len() == 64 && p.sha256.chars().all(|c| c.is_ascii_hexdigit()) { p.sha256.clone() } else { String::new() },
                ),
                (
                    "Other endpoints",
                    if elsewhere == 0 { "None had the same alert".into() } else { format!("{elsewhere} had the same alert") },
                ),
            ]),
            event,
        },
    )
}

/// Why a packet matters, for the ones that show how it went. Empty for the rest.
pub fn explain(detection: &str, packets: &[Packet]) -> Vec<&'static str> {
    let mut asked: HashSet<(IpAddr, IpAddr, u16)> = HashSet::new();
    let (mut first, mut answered, mut contents) = (true, HashSet::new(), false);
    packets
        .iter()
        .map(|p| {
            let Some(h) = Headers::read(&p.data).filter(|h| h.protocol == 6) else { return "" };
            match h.flags & (SYN | ACK) {
                SYN => {
                    asked.insert((h.from, h.to, h.to_port));
                    if !std::mem::take(&mut first) {
                        return "";
                    }
                    match detection {
                        netwatch::THREAT_LIST => "First attempt to reach an address on a threat list",
                        netwatch::SCAN => "First address tried",
                        netwatch::HOST_SIGN_IN => "First connection from this address",
                        _ => "First connection",
                    }
                }
                f if f == SYN | ACK && asked.contains(&(h.to, h.from, h.from_port)) && answered.insert(h.from) => {
                    if detection == netwatch::SCAN {
                        "This address answered, so the port is open there"
                    } else {
                        "It answered, so the connection worked"
                    }
                }
                _ if detection == netwatch::THREAT_LIST && !contents && p.len as usize > h.end + 1 => {
                    contents = true;
                    "First data exchanged"
                }
                _ => "",
            }
        })
        .collect()
}

struct Lookups {
    since: Instant,
    names: HashSet<u64>,
    example: String,
}

/// Lookups per device and domain in the current window.
static LOOKUPS: LazyLock<Mutex<HashMap<(IpAddr, String), Lookups>>> = LazyLock::new(Default::default);

/// The registered domain and the part before it. A guess without the public
/// suffix list: short second levels such as co.uk count as part of the ending.
fn split_domain(name: &str) -> Option<(&str, &str)> {
    let labels: Vec<&str> = name.split('.').collect();
    let n = labels.len();
    let ending = if n >= 3 && labels[n - 1].len() == 2 && labels[n - 2].len() <= 3 { 3 } else { 2 };
    if n <= ending || labels[n - 1] == "arpa" {
        return None;
    }
    let at = labels[..n - ending].iter().map(|l| l.len() + 1).sum::<usize>();
    Some((&name[..at - 1], &name[at..]))
}

/// Does this look like data rather than a name? Judged by how many different
/// characters it uses for its length.
fn random_looking(sub: &str) -> bool {
    let text: Vec<u8> = sub.bytes().filter(u8::is_ascii_alphanumeric).collect();
    if text.len() < 16 {
        return false;
    }
    let mut n = [0f64; 256];
    text.iter().for_each(|b| n[*b as usize] += 1.0);
    let len = text.len() as f64;
    let bits: f64 = n.iter().filter(|c| **c > 0.0).map(|c| -(c / len) * (c / len).log2()).sum();
    bits > 3.0
}

/// Someone looked up a name through the DNS server.
pub fn looked_up(s: &AppState, name: &str, from: IpAddr) {
    use std::hash::{Hash, Hasher};
    let name = name.trim_end_matches('.').to_lowercase();
    let Some((sub, domain)) = split_domain(&name) else { return };
    if !random_looking(sub) || !watching(s, DNS_LOOKUPS) {
        return;
    }
    let from = from.to_canonical();
    let (count, example) = {
        let mut all = LOOKUPS.lock().unwrap_or_else(|e| e.into_inner());
        all.retain(|_, l| l.since.elapsed() < LOOKUP_WINDOW);
        // A flood of made-up domains can't use up the memory.
        if all.len() >= 2000 {
            return;
        }
        let l = all.entry((from, domain.to_string())).or_insert_with(|| Lookups {
            since: Instant::now(),
            names: HashSet::new(),
            example: name.chars().take(120).collect(),
        });
        let mut h = std::hash::DefaultHasher::new();
        sub.hash(&mut h);
        l.names.insert(h.finish());
        if l.names.len() != ODD_LOOKUPS {
            return;
        }
        // Counted once per window. `ODD_LOOKUPS` more names can't raise it again.
        l.names.insert(0);
        (ODD_LOOKUPS, l.example.clone())
    };
    raise(
        s,
        Found {
            detection: DNS_LOOKUPS,
            key: format!("dns:{from}:{domain}"),
            severity: Severity::Medium,
            title: "Unusual DNS lookups".into(),
            summary: format!("More than {count} long, random-looking names under {domain} within 10 minutes."),
            endpoint: s.db.endpoint_with_ip(&from.to_string()),
            place: from.to_string(),
            facts: pairs([("Domain", domain.into()), ("Example", example), ("From", from.to_string())]),
            analysis: vec![],
            event: format!("More than {count} different names"),
        },
    );
}

/// Forget old closed alerts and failed sign-ins.
pub fn prune(db: &Db) -> Result<()> {
    let c = db.lock();
    c.execute(
        "DELETE FROM security_alerts WHERE closed_at < ? AND muted = 0",
        [(Utc::now() - Duration::days(KEEP_CLOSED_DAYS)).timestamp()],
    )?;
    c.execute("DELETE FROM alert_packets WHERE at < ?", [(Utc::now() - Duration::days(KEEP_PACKETS_DAYS)).timestamp()])?;
    c.execute("DELETE FROM sign_in_failures WHERE at < ?", [(Utc::now() - Duration::minutes(SIGN_IN_WINDOW_MINUTES)).timestamp()])?;
    Ok(())
}

struct Failure {
    account: String,
    service: String,
    from: String,
}

fn time(t: i64) -> DateTime<Utc> {
    DateTime::from_timestamp(t, 0).unwrap_or_default()
}

fn severity(n: i64) -> Severity {
    match n {
        0 => Severity::Low,
        1 => Severity::Medium,
        2 => Severity::High,
        _ => Severity::Critical,
    }
}

const COLUMNS: &str =
    "id, detection, severity, title, summary, endpoint_id, place, data, first_at, last_at, count, closed_at, closed_by, reason, note, muted,
     (SELECT p.at || ' ' || p.count || ' ' || p.bytes FROM alert_packets p WHERE p.alert_id = security_alerts.id)";

fn alert(r: &Row) -> rusqlite::Result<Alert> {
    let data: Data = serde_json::from_str(&r.get::<_, String>(7)?).unwrap_or_default();
    let closed = match r.get::<_, Option<i64>>(11)? {
        None => None,
        Some(at) => Some(Closed {
            at: time(at),
            by: r.get(12)?,
            reason: serde_json::from_value(serde_json::Value::String(r.get(13)?)).unwrap_or(Reason::Resolved),
            note: r.get(14)?,
            muted: r.get(15)?,
        }),
    };
    Ok(Alert {
        id: r.get(0)?,
        detection: r.get(1)?,
        severity: severity(r.get(2)?),
        title: r.get(3)?,
        summary: r.get(4)?,
        endpoint_id: r.get::<_, Option<String>>(5)?.and_then(|v| Uuid::parse_str(&v).ok()),
        place: r.get(6)?,
        facts: data.facts,
        analysis: data.analysis,
        timeline: data.timeline,
        first_at: time(r.get(8)?),
        last_at: time(r.get(9)?),
        count: r.get(10)?,
        closed,
        packets: r.get::<_, Option<String>>(16)?.and_then(|v| {
            let mut n = v.split(' ').map(|n| n.parse::<i64>().unwrap_or_default());
            Some(Saved { at: time(n.next()?), count: n.next()?, bytes: n.next()? })
        }),
    })
}

impl Db {
    /// Save a finding: the alert's number, and whether it's new or got worse. `None` when it's muted.
    fn security_raise(&self, f: Found) -> Result<Option<(i64, bool)>> {
        let c = self.lock();
        if c.prepare("SELECT 1 FROM security_alerts WHERE key = ? AND muted = 1")?.exists([&f.key])? {
            return Ok(None);
        }
        let now = Utc::now();
        let moment = Moment { at: now, text: f.event };
        let open: Option<(i64, i64, String)> = c
            .query_row("SELECT id, severity, data FROM security_alerts WHERE key = ? AND closed_at IS NULL", [&f.key], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()?;
        let mut data = Data { facts: f.facts, analysis: f.analysis, timeline: vec![] };
        let Some((id, before, old)) = open else {
            data.timeline.push(moment);
            c.execute(
                "INSERT INTO security_alerts(key, detection, severity, title, summary, endpoint_id, place, data, first_at, last_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)",
                params![
                    f.key,
                    f.detection,
                    f.severity as i64,
                    f.title,
                    f.summary,
                    f.endpoint.map(|e| e.to_string()),
                    f.place,
                    serde_json::to_string(&data)?,
                    now.timestamp()
                ],
            )?;
            return Ok(Some((c.last_insert_rowid(), true)));
        };
        data.timeline = serde_json::from_str::<Data>(&old).unwrap_or_default().timeline;
        data.timeline.push(moment);
        if data.timeline.len() > MAX_TIMELINE {
            data.timeline.remove(1);
        }
        let worse = f.severity as i64 > before;
        // A later, milder finding doesn't hide that it was serious.
        if worse || f.severity as i64 == before {
            c.execute(
                "UPDATE security_alerts SET severity = ?, title = ?, summary = ? WHERE id = ?",
                params![f.severity as i64, f.title, f.summary, id],
            )?;
        }
        c.execute(
            "UPDATE security_alerts SET data = ?, last_at = ?, count = count + 1 WHERE id = ?",
            params![serde_json::to_string(&data)?, now.timestamp(), id],
        )?;
        Ok(Some((id, worse)))
    }

    /// Open alerts, worst and newest first, or closed ones, newest first.
    pub fn security_alerts(&self, closed: bool) -> Result<Vec<Alert>> {
        let c = self.lock();
        let sql = if closed {
            format!("SELECT {COLUMNS} FROM security_alerts WHERE closed_at IS NOT NULL ORDER BY closed_at DESC, id DESC LIMIT 1000")
        } else {
            format!(
                "SELECT {COLUMNS} FROM security_alerts WHERE closed_at IS NULL ORDER BY severity DESC, last_at DESC, id DESC LIMIT 1000"
            )
        };
        let mut st = c.prepare(&sql)?;
        let rows = st.query_map([], alert)?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn security_alert(&self, id: i64) -> Result<Option<Alert>> {
        Ok(self.lock().query_row(&format!("SELECT {COLUMNS} FROM security_alerts WHERE id = ?"), [id], alert).optional()?)
    }

    /// Close an open alert. False when it's already closed.
    pub fn security_close(&self, id: i64, by: &str, reason: Reason, note: &str) -> Result<bool> {
        let name = serde_json::to_value(reason)?.as_str().unwrap_or_default().to_string();
        Ok(self.lock().execute(
            "UPDATE security_alerts SET closed_at = ?, closed_by = ?, reason = ?, note = ?, muted = ? WHERE id = ? AND closed_at IS NULL",
            params![Utc::now().timestamp(), by, name, note, reason == Reason::Expected, id],
        )? > 0)
    }

    /// Alert again for the thing a closed alert was about.
    pub fn security_unmute(&self, id: i64) -> Result<bool> {
        Ok(self.lock().execute("UPDATE security_alerts SET muted = 0 WHERE id = ? AND muted = 1", [id])? > 0)
    }

    /// Record a failed sign-in and return all recent ones.
    fn sign_in_failure(&self, account: &str, service: &str, from: &str) -> Result<Vec<Failure>> {
        self.lock().execute(
            "INSERT INTO sign_in_failures(at, account, service, source) VALUES (?, ?, ?, ?)",
            params![Utc::now().timestamp(), account, service, from],
        )?;
        self.sign_in_failures()
    }

    fn sign_in_failures(&self) -> Result<Vec<Failure>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT account, service, source FROM sign_in_failures WHERE at >= ? ORDER BY at DESC LIMIT 5000")?;
        let rows = st
            .query_map([(Utc::now() - Duration::minutes(SIGN_IN_WINDOW_MINUTES)).timestamp()], |r| {
                Ok(Failure { account: r.get(0)?, service: r.get(1)?, from: r.get(2)? })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    fn sign_in_forget(&self, account: &str) -> Result<()> {
        self.lock().execute("DELETE FROM sign_in_failures WHERE account = ?", [account])?;
        Ok(())
    }

    /// Remember a device. True the first time it's seen.
    fn device_is_new(&self, mac: &str) -> Result<bool> {
        Ok(self.lock().execute(
            "INSERT OR IGNORE INTO known_devices(mac, first_seen) VALUES (?, ?)",
            params![mac.to_lowercase(), Utc::now().timestamp()],
        )? > 0)
    }

    /// Save packets with an alert, after the ones it already has.
    pub fn packets_save(&self, sealer: &crate::crypto::Sealer, alert: i64, new: Vec<Packet>) -> Result<()> {
        let mut all = self.packets(sealer, alert)?;
        let last = all.last().map(|p| p.at).unwrap_or(i64::MIN);
        let mut bytes: usize = all.iter().map(|p| p.data.len()).sum();
        for p in new.into_iter().filter(|p| p.at > last && p.data.len() <= od_core::packets::MAX_PACKET && Headers::read(&p.data).is_some())
        {
            bytes += p.data.len();
            if all.len() >= MAX_COUNT || bytes > MAX_BYTES {
                break;
            }
            all.push(p);
        }
        if all.is_empty() {
            return Ok(());
        }
        let bytes: usize = all.iter().map(|p| p.data.len()).sum();
        let sealed = sealer.seal(&serde_json::to_vec(&all)?)?;
        self.lock().execute(
            "INSERT INTO alert_packets(alert_id, at, count, bytes, sealed) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(alert_id) DO UPDATE SET at = ?2, count = ?3, bytes = ?4, sealed = ?5",
            params![alert, Utc::now().timestamp(), all.len() as i64, bytes as i64, sealed],
        )?;
        Ok(())
    }

    pub fn packets(&self, sealer: &crate::crypto::Sealer, alert: i64) -> Result<Vec<Packet>> {
        let sealed: Option<Vec<u8>> =
            self.lock().query_row("SELECT sealed FROM alert_packets WHERE alert_id = ?", [alert], |r| r.get(0)).optional()?;
        sealed.map_or(Ok(vec![]), |b| Ok(serde_json::from_slice(&sealer.open(&b)?)?))
    }

    fn network_watched(&self, endpoint: Uuid) -> Result<()> {
        self.lock().execute(
            "INSERT INTO network_watch(endpoint_id, at) VALUES (?1, ?2) ON CONFLICT(endpoint_id) DO UPDATE SET at = ?2",
            params![endpoint.to_string(), Utc::now().timestamp()],
        )?;
        Ok(())
    }

    /// Endpoints whose agent asked what to watch for in the last day.
    pub fn network_watching(&self) -> Result<HashSet<Uuid>> {
        let c = self.lock();
        let mut st = c.prepare("SELECT endpoint_id FROM network_watch WHERE at >= ?")?;
        let ids: Vec<String> =
            st.query_map([(Utc::now() - Duration::days(1)).timestamp()], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(ids.iter().filter_map(|i| Uuid::parse_str(i).ok()).collect())
    }

    /// How many other endpoints had an alert about the same program or address.
    fn security_elsewhere(&self, detection: &str, endpoint: Uuid, subject: &str) -> Result<i64> {
        // Keys are `detection:endpoint:subject`, and an endpoint id has 36 characters.
        Ok(self.lock().query_row(
            "SELECT COUNT(DISTINCT endpoint_id) FROM security_alerts
             WHERE detection = ?1 AND endpoint_id != ?2 AND substr(key, length(?1) + 39) = ?3",
            params![detection, endpoint.to_string(), subject],
            |r| r.get(0),
        )?)
    }

    fn endpoint_with_ip(&self, ip: &str) -> Option<Uuid> {
        let mut with = self.list_endpoints().ok()?.into_iter().filter(|e| {
            e.unenrolled_at.is_none() && e.inventory.interfaces.iter().any(|i| i.ips.iter().any(|x| x.split('/').next() == Some(ip)))
        });
        // Two sites can use the same address: then it can't be told which one it is.
        with.next().filter(|_| with.next().is_none()).map(|e| e.id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_threat_list_must_be_complete() {
        let net = r#"{"cidr":"203.0.113.0/24","sblid":"SBL1","rir":"apnic"}"#;
        let end = r#"{"type":"metadata","timestamp":1798378004,"size":1,"records":1,"copyright":"(c) 2026 The Spamhaus Project SLU"}"#;
        let mut l = ThreatList::default();
        read_threat_list(&format!("{net}\n{end}\n"), &mut l).unwrap();
        assert_eq!((l.networks.len(), l.published.timestamp()), (1, 1798378004));
        assert!(l.copyright.contains("Spamhaus"));
        assert!(read_threat_list(net, &mut ThreatList::default()).is_err());
        assert!(read_threat_list("<html>", &mut ThreatList::default()).is_err());
    }

    #[test]
    fn domains_are_split_and_names_judged() {
        assert_eq!(split_domain("a.b.example.com"), Some(("a.b", "example.com")));
        assert_eq!(split_domain("a.example.co.uk"), Some(("a", "example.co.uk")));
        assert_eq!(split_domain("example.com"), None);
        assert_eq!(split_domain("1.0.0.10.in-addr.arpa"), None);
        assert!(random_looking("mzxw6ytboi4dcmjq9fkw"));
        assert!(!random_looking("www") && !random_looking("aaaaaaaaaaaaaaaaaaaaaaaa"));
    }
}
