//! Use an existing Active Directory domain.
//!
//! An Active Directory integration reads the domain over LDAP/LDAPS with a
//! read-only service account and keeps OpenDirectory in step with it:
//!
//! * the OU tree, under a root OU named for the domain;
//! * users, with their OU, attributes, enabled state and group memberships;
//! * security groups;
//! * computer accounts, matched to endpoints by host name. A computer
//!   account that hasn't enrolled yet is pre-staged: when an agent with that
//!   name enrolls, it lands in the computer's OU and groups.
//!
//! Objects are tracked by objectGUID in `directory_links`, so renames and
//! moves in AD follow through. Users deleted in AD are disabled here.
//!
//! Two modes:
//!
//! * **Sync**: objects are copied in and stay editable here. AD wins for the
//!   attributes it owns at each sync.
//! * **Live (read-only)**: AD is the source of authority. Synced objects
//!   can't be edited here, the copy refreshes every few minutes, and the
//!   domain can be browsed live from the domain controller.
//!
//! Passwords can't be read over LDAP. With pass-through sign-in, a synced
//! user's password is checked against the domain controller with an LDAP
//! bind and, when it's right, cached here (like Windows cached logons) so
//! managed computers, RADIUS and the LDAP service can use it. When the DC
//! can't be reached, the cached password still works.

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use anyhow::{anyhow, bail};
use axum::extract::{Path, Query, State};
use axum::Json;
use chrono::{DateTime, Utc};
use ldap3::adapters::{Adapter, EntriesOnly, PagedResults};
use ldap3::{Ldap, LdapConnAsync, LdapConnSettings, LdapResult, Scope, SearchEntry};
use od_core::{Endpoint, Group, OrgUnit, Role, User};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use super::integrations::{Connector, Stored};
use super::validate_username;
use crate::auth::Admin;
use crate::crypto::{hash_password, verify_password};
use crate::db::DirLink;
use crate::error::{ApiError, ApiResult};
use crate::AppState;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    /// Coexistence: the source stays authoritative; synced objects are editable here, but its values win at each sync.
    #[default]
    Sync,
    /// Read-only: the source is authoritative and synced objects can't be edited here (directory-only replica).
    Live,
    /// Migration: like Sync, while passwords are captured at sign-in, until cutover makes OpenDirectory authoritative.
    Migrate,
}

pub fn default_admin_group() -> String {
    "Domain Admins".into()
}

/// The audit actor for scheduled syncs.
pub const SYSTEM: &str = "Directory Sync";
/// Minutes between refreshes in live mode when no interval is set.
const LIVE_REFRESH_MINUTES: u32 = 5;
/// Minutes between refreshes during a migration when no interval is set.
const MIGRATE_REFRESH_MINUTES: u32 = 15;
/// Accounts every AD domain has that shouldn't become people here.
const SKIP_USERS: &[&str] = &["krbtgt", "guest", "defaultaccount", "wdagutilityaccount"];

/// One sync at a time, whether manual or scheduled.
static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Clone)]
struct Cfg {
    url: String,
    bind_dn: String,
    password: String,
    base_dn: String,
    starttls: bool,
    skip_tls_verify: bool,
    mode: Mode,
    sync_ous: bool,
    sync_computers: bool,
    interval: u32,
    passthrough: bool,
    admin_group: String,
}

impl Cfg {
    fn from(c: &Connector) -> Option<Cfg> {
        let Connector::ActiveDirectory {
            url,
            bind_dn,
            password,
            base_dn,
            starttls,
            skip_tls_verify,
            mode,
            sync_ous,
            sync_computers,
            sync_interval_minutes,
            password_passthrough,
            admin_group,
        } = c
        else {
            return None;
        };
        Some(Cfg {
            url: url.trim().to_string(),
            bind_dn: bind_dn.trim().to_string(),
            password: password.clone(),
            base_dn: base_dn.trim().to_string(),
            starttls: *starttls,
            skip_tls_verify: *skip_tls_verify,
            mode: *mode,
            sync_ous: *sync_ous,
            sync_computers: *sync_computers,
            interval: *sync_interval_minutes,
            passthrough: *password_passthrough,
            admin_group: admin_group.trim().to_string(),
        })
    }
    fn every_minutes(&self) -> u32 {
        match (self.mode, self.interval) {
            (Mode::Live, 0) => LIVE_REFRESH_MINUTES,
            (Mode::Migrate, 0) => MIGRATE_REFRESH_MINUTES,
            (_, n) => n,
        }
    }
}

pub fn is_live(c: &Connector) -> bool {
    Cfg::from(c).map(|c| c.mode == Mode::Live).unwrap_or(false)
}

// ------------------------------------------------------------------ LDAP helpers

async fn connect(c: &Cfg, timeout: Duration) -> anyhow::Result<Ldap> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let settings = LdapConnSettings::new().set_conn_timeout(timeout).set_starttls(c.starttls).set_no_tls_verify(c.skip_tls_verify);
    let (conn, ldap) = LdapConnAsync::with_settings(settings, &c.url)
        .await
        .map_err(|e| anyhow!("Couldn't reach the domain controller at {}: {e}", c.url))?;
    ldap3::drive!(conn);
    Ok(ldap)
}

/// Turn AD's bind error codes ("data 52e" and friends) into words.
fn explain(r: &LdapResult) -> String {
    let t = r.text.to_lowercase();
    for (code, what) in [
        ("data 52e", "wrong user name or password"),
        ("data 525", "the account doesn't exist"),
        ("data 530", "sign-in isn't allowed at this time"),
        ("data 531", "sign-in isn't allowed from this computer"),
        ("data 532", "the password has expired"),
        ("data 533", "the account is disabled"),
        ("data 701", "the account has expired"),
        ("data 773", "the password must be changed first"),
        ("data 775", "the account is locked out"),
    ] {
        if t.contains(code) {
            return what.into();
        }
    }
    if r.text.trim().is_empty() {
        format!("result code {}", r.rc)
    } else {
        r.text.trim().to_string()
    }
}

async fn bind_service(ldap: &mut Ldap, c: &Cfg) -> anyhow::Result<()> {
    // An empty password is an anonymous bind in AD, which "succeeds" without checking anything.
    if c.password.is_empty() {
        bail!("Enter the bind account's password");
    }
    let r = ldap.simple_bind(&c.bind_dn, &c.password).await?;
    if r.rc != 0 {
        bail!("The domain controller rejected the bind account: {} ({r})", explain(&r));
    }
    Ok(())
}

fn attr(e: &SearchEntry, name: &str) -> String {
    e.attrs.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).and_then(|(_, v)| v.first()).cloned().unwrap_or_default()
}
fn attrs(e: &SearchEntry, name: &str) -> Vec<String> {
    e.attrs.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.clone()).unwrap_or_default()
}

/// objectGUID in its usual string form. AD sends it as 16 bytes; other
/// directories (OpenDirectory's own LDAP service) send text.
fn guid(e: &SearchEntry) -> String {
    if let Some(b) = e.bin_attrs.iter().find(|(k, _)| k.eq_ignore_ascii_case("objectGUID")).and_then(|(_, v)| v.first()) {
        if let Ok(arr) = <[u8; 16]>::try_from(b.as_slice()) {
            return Uuid::from_bytes_le(arr).to_string();
        }
        return hex::encode(b);
    }
    let s = attr(e, "objectGUID");
    if !s.is_empty() {
        return s.to_lowercase();
    }
    format!("dn:{}", e.dn.to_lowercase())
}

/// Split a DN into its first RDN and its parent, honouring escaped commas.
fn split_dn(dn: &str) -> (String, String) {
    let mut esc = false;
    for (i, ch) in dn.char_indices() {
        match ch {
            '\\' if !esc => esc = true,
            ',' if !esc => return (dn[..i].trim().to_string(), dn[i + 1..].trim().to_string()),
            _ => esc = false,
        }
    }
    (dn.trim().to_string(), String::new())
}
fn rdn_value(rdn: &str) -> String {
    rdn.split_once('=').map(|(_, v)| v.replace('\\', "")).unwrap_or_default()
}
fn depth(dn: &str) -> usize {
    let mut n = 0;
    let mut rest = dn.to_string();
    while !rest.is_empty() {
        rest = split_dn(&rest).1;
        n += 1;
    }
    n
}
/// DC=corp,DC=contoso,DC=com becomes corp.contoso.com.
fn domain_of(dn: &str) -> String {
    let mut parts = vec![];
    let mut rest = dn.to_string();
    while !rest.is_empty() {
        let (rdn, parent) = split_dn(&rest);
        if let Some((k, v)) = rdn.split_once('=') {
            if k.trim().eq_ignore_ascii_case("dc") {
                parts.push(v.trim().to_lowercase());
            }
        }
        rest = parent;
    }
    parts.join(".")
}

fn host_matches(hostname: &str, name: &str, dns: &str) -> bool {
    let h = hostname.trim().to_lowercase();
    if h.is_empty() {
        return false;
    }
    let short = |s: &str| s.split('.').next().unwrap_or("").to_string();
    let name = name.trim().trim_end_matches('$').to_lowercase();
    let dns = dns.trim().to_lowercase();
    h == name || (!dns.is_empty() && h == dns) || short(&h) == name || (!dns.is_empty() && short(&dns) == short(&h))
}

/// Windows FILETIME (100 ns since 1601) to a timestamp.
fn filetime(v: &str) -> Option<DateTime<Utc>> {
    let n: i64 = v.parse().ok()?;
    if n <= 0 {
        return None;
    }
    DateTime::from_timestamp(n / 10_000_000 - 11_644_473_600, 0)
}

async fn search(
    ldap: &mut Ldap,
    base: &str,
    scope: Scope,
    filter: &str,
    want: &[&str],
    limit: Option<usize>,
) -> anyhow::Result<Vec<SearchEntry>> {
    let adapters: Vec<Box<dyn Adapter<_, _>>> = vec![Box::new(EntriesOnly::new()), Box::new(PagedResults::new(500))];
    let mut s = ldap.streaming_search_with(adapters, base, scope, filter, want.to_vec()).await?;
    let mut out = vec![];
    while let Some(e) = s.next().await? {
        out.push(SearchEntry::construct(e));
        if limit.map(|l| out.len() >= l).unwrap_or(false) {
            break;
        }
    }
    let r = s.finish().await;
    // 4 = size limit exceeded, which is fine when we asked for a sample.
    if r.rc != 0 && r.rc != 4 && out.is_empty() {
        bail!("The search under {base} failed: {} ({r})", explain(&r));
    }
    Ok(out)
}

/// The naming context and the DC's own name, from the rootDSE.
async fn root_dse(ldap: &mut Ldap) -> (String, String) {
    match ldap.search("", Scope::Base, "(objectClass=*)", vec!["defaultNamingContext", "dnsHostName"]).await.and_then(|r| r.success()) {
        Ok((es, _)) => es
            .into_iter()
            .next()
            .map(SearchEntry::construct)
            .map(|e| (attr(&e, "defaultNamingContext"), attr(&e, "dnsHostName")))
            .unwrap_or_default(),
        Err(_) => Default::default(),
    }
}

const USER_FILTER: &str = "(&(objectClass=user)(!(objectClass=computer)))";
const USER_ATTRS: &[&str] = &[
    "sAMAccountName",
    "userPrincipalName",
    "displayName",
    "givenName",
    "sn",
    "mail",
    "title",
    "department",
    "userAccountControl",
    "memberOf",
    "objectGUID",
];
const GROUP_ATTRS: &[&str] = &["cn", "sAMAccountName", "description", "groupType", "objectGUID"];
const OU_ATTRS: &[&str] = &["ou", "description", "objectGUID"];
const COMPUTER_ATTRS: &[&str] = &[
    "cn",
    "sAMAccountName",
    "dNSHostName",
    "operatingSystem",
    "operatingSystemVersion",
    "description",
    "userAccountControl",
    "memberOf",
    "lastLogonTimestamp",
    "objectGUID",
];

struct Fetched {
    base: String,
    domain: String,
    ous: Vec<SearchEntry>,
    users: Vec<SearchEntry>,
    groups: Vec<SearchEntry>,
    computers: Vec<SearchEntry>,
}

async fn open(c: &Cfg) -> anyhow::Result<(Ldap, String, String)> {
    let mut ldap = connect(c, Duration::from_secs(10)).await?;
    bind_service(&mut ldap, c).await?;
    let (nc, dc) = root_dse(&mut ldap).await;
    let base = if c.base_dn.is_empty() { nc } else { c.base_dn.clone() };
    if base.is_empty() {
        bail!("The directory didn't report its naming context. Enter the base DN, e.g. DC=corp,DC=contoso,DC=com");
    }
    Ok((ldap, base, dc))
}

async fn fetch(c: &Cfg) -> anyhow::Result<Fetched> {
    let (mut ldap, base, _) = open(c).await?;
    let ous = if c.sync_ous {
        search(&mut ldap, &base, Scope::Subtree, "(objectClass=organizationalUnit)", OU_ATTRS, None).await?
    } else {
        vec![]
    };
    let users = search(&mut ldap, &base, Scope::Subtree, USER_FILTER, USER_ATTRS, None).await?;
    let groups = search(&mut ldap, &base, Scope::Subtree, "(objectClass=group)", GROUP_ATTRS, None).await?;
    let computers = if c.sync_computers {
        search(&mut ldap, &base, Scope::Subtree, "(objectClass=computer)", COMPUTER_ATTRS, None).await?
    } else {
        vec![]
    };
    let _ = ldap.unbind().await;
    Ok(Fetched { domain: domain_of(&base), base, ous, users, groups, computers })
}

// ------------------------------------------------------------------ probe

#[derive(Serialize, Default)]
pub struct Probe {
    pub ok: bool,
    pub message: String,
    pub domain: String,
    pub base_dn: String,
    pub dc_host: String,
    pub ous: usize,
    pub users: usize,
    pub groups: usize,
    pub computers: usize,
    /// True when a count hit the sample cap.
    pub more: bool,
    /// Plain-language cause and next steps when the test failed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub diagnosis: Option<super::ad_diagnose::Diagnosis>,
}

/// Diagnose a failed test of an AD/LDAP connector from its raw error.
pub fn diagnose(c: &Connector, raw: &str) -> Option<super::ad_diagnose::Diagnosis> {
    let c = Cfg::from(c)?;
    let t = super::ad_diagnose::Target {
        url: &c.url,
        starttls: c.starttls,
        skip_tls_verify: c.skip_tls_verify,
        base_dn: &c.base_dn,
        bind_dn: &c.bind_dn,
    };
    super::ad_diagnose::diagnose(raw, &t)
}

const PROBE_CAP: usize = 5000;

/// Sign in to the DC and count what a sync would bring in.
pub async fn probe(c: &Connector) -> anyhow::Result<Probe> {
    let cfg = Cfg::from(c).ok_or_else(|| anyhow!("Not an Active Directory connection"))?;
    let (mut ldap, base, dc) = open(&cfg).await?;
    let cap = Some(PROBE_CAP);
    let ous = search(&mut ldap, &base, Scope::Subtree, "(objectClass=organizationalUnit)", &["ou"], cap).await?.len();
    let users = search(&mut ldap, &base, Scope::Subtree, USER_FILTER, &["sAMAccountName"], cap).await?.len();
    let groups = search(&mut ldap, &base, Scope::Subtree, "(objectClass=group)", &["cn"], cap).await?.len();
    let computers = search(&mut ldap, &base, Scope::Subtree, "(objectClass=computer)", &["cn"], cap).await?.len();
    let _ = ldap.unbind().await;
    let more = [ous, users, groups, computers].iter().any(|n| *n >= PROBE_CAP);
    let domain = domain_of(&base);
    let n = |v: usize| if v >= PROBE_CAP { format!("{PROBE_CAP}+") } else { v.to_string() };
    let message = format!(
        "Signed in to {}{}. Found {} users, {} groups, {} computers and {} OUs under {base}.",
        if domain.is_empty() { "the directory".to_string() } else { domain.clone() },
        if dc.is_empty() { String::new() } else { format!(" on {dc}") },
        n(users),
        n(groups),
        n(computers),
        n(ous),
    );
    Ok(Probe { ok: true, message, domain, base_dn: base, dc_host: dc, ous, users, groups, computers, more, diagnosis: None })
}

// ------------------------------------------------------------------ apply

#[derive(Serialize, Default, Debug)]
pub struct Summary {
    pub root_ou: String,
    pub ous_created: u32,
    pub ous_updated: u32,
    pub users_created: u32,
    pub users_updated: u32,
    pub users_disabled: u32,
    pub groups_created: u32,
    pub groups_updated: u32,
    pub computers: u32,
    pub computers_matched: u32,
    pub memberships: u32,
    pub skipped: Vec<String>,
    #[serde(skip)]
    passthrough: bool,
}

impl Summary {
    fn changes(&self) -> u32 {
        self.ous_created
            + self.ous_updated
            + self.users_created
            + self.users_updated
            + self.users_disabled
            + self.groups_created
            + self.groups_updated
            + self.memberships
    }
    pub fn line(&self) -> String {
        format!(
            "{} users ({} new, {} updated, {} disabled), {} groups new, {} updated, {} OUs new, {} computer accounts ({} matched to endpoints)",
            self.users_created + self.users_updated,
            self.users_created,
            self.users_updated,
            self.users_disabled,
            self.groups_created,
            self.groups_updated,
            self.ous_created,
            self.computers,
            self.computers_matched
        )
    }
    pub fn note(&self) -> String {
        if self.passthrough {
            "Synced users sign in with their domain password. It's checked against the domain controller and cached here for managed computers.".into()
        } else {
            "Passwords can't be read from Active Directory, so set a password for each synced user who should sign in (Users > Reset password).".into()
        }
    }
}

fn link(src: &str, kind: &str, guid: &str, local: Uuid, dn: &str, data: Value) -> DirLink {
    DirLink {
        source: src.to_string(),
        guid: guid.to_string(),
        kind: kind.to_string(),
        local_id: local,
        dn: dn.to_string(),
        data: data.to_string(),
        synced_at: Utc::now(),
    }
}

fn same_user(a: &User, b: &User) -> bool {
    a.display_name == b.display_name
        && a.email == b.email
        && a.title == b.title
        && a.department == b.department
        && a.ou_id == b.ou_id
        && a.enabled == b.enabled
        && a.role == b.role
        && a.must_change_password == b.must_change_password
}

fn apply(s: &AppState, x: &Stored, cfg: &Cfg, f: Fetched) -> ApiResult<Summary> {
    let src = x.id.to_string();
    let now = Utc::now();
    let mut sum = Summary { passthrough: cfg.passthrough, ..Default::default() };
    let by_guid: HashMap<String, DirLink> = s.db.list_links(Some(&src))?.into_iter().map(|l| (l.guid.clone(), l)).collect();
    let mut seen: HashSet<String> = HashSet::new();

    // ---- OUs
    let ous_now: HashMap<Uuid, OrgUnit> = s.db.list_ous()?.into_iter().map(|o| (o.id, o)).collect();
    let ensure_ou =
        |sum: &mut Summary, l: Option<&DirLink>, name: &str, desc: &str, parent: Option<Uuid>, adopt: bool| -> ApiResult<Uuid> {
            if let Some(o) = l.and_then(|l| ous_now.get(&l.local_id)) {
                if o.name != name || o.description != desc || (o.parent_id != parent && parent != Some(o.id)) {
                    let mut n = o.clone();
                    n.name = name.to_string();
                    n.description = desc.to_string();
                    n.parent_id = parent;
                    s.db.update_ou(&n)?;
                    sum.ous_updated += 1;
                }
                return Ok(o.id);
            }
            if adopt {
                if let Some(o) = ous_now.values().find(|o| o.parent_id == parent && o.name.eq_ignore_ascii_case(name)) {
                    return Ok(o.id);
                }
            }
            let o =
                OrgUnit { id: Uuid::new_v4(), name: name.to_string(), description: desc.to_string(), parent_id: parent, created_at: now };
            s.db.insert_ou(&o)?;
            sum.ous_created += 1;
            Ok(o.id)
        };
    let root_guid = format!("root:{}", f.base.to_lowercase());
    let root_name = if f.domain.is_empty() { x.name.clone() } else { f.domain.clone() };
    let root_id = ensure_ou(
        &mut sum,
        by_guid.get(&root_guid),
        &root_name,
        &format!("Active Directory domain {root_name}, synced by {}", x.name),
        None,
        true,
    )?;
    s.db.upsert_link(&link(&src, "ou", &root_guid, root_id, &f.base, json!({ "root": true })))?;
    seen.insert(root_guid);
    sum.root_ou = root_name;

    let mut dn_ou: HashMap<String, Uuid> = HashMap::from([(f.base.to_lowercase(), root_id)]);
    let mut ous = f.ous;
    ous.sort_by_key(|e| depth(&e.dn));
    for e in &ous {
        let g = guid(e);
        let (rdn, parent) = split_dn(&e.dn);
        let name = Some(attr(e, "ou")).filter(|n| !n.is_empty()).unwrap_or_else(|| rdn_value(&rdn));
        let parent_id = dn_ou.get(&parent.to_lowercase()).copied().unwrap_or(root_id);
        let id = ensure_ou(&mut sum, by_guid.get(&g), &name, &attr(e, "description"), Some(parent_id), false)?;
        dn_ou.insert(e.dn.to_lowercase(), id);
        s.db.upsert_link(&link(&src, "ou", &g, id, &e.dn, json!({})))?;
        seen.insert(g);
    }
    let place = |dn: &str| -> Uuid {
        if !cfg.sync_ous {
            return root_id;
        }
        dn_ou.get(&split_dn(dn).1.to_lowercase()).copied().unwrap_or(root_id)
    };

    // ---- groups
    let groups_now: HashMap<Uuid, Group> = s.db.list_groups()?.into_iter().map(|g| (g.id, g)).collect();
    let mut name_to_group: HashMap<String, Uuid> = groups_now.values().map(|g| (g.name.to_lowercase(), g.id)).collect();
    let mut dn_group: HashMap<String, Uuid> = HashMap::new();
    let mut admin_dns: HashSet<String> = HashSet::new();
    for e in &f.groups {
        let name = Some(attr(e, "cn")).filter(|n| !n.is_empty()).unwrap_or_else(|| attr(e, "sAMAccountName"));
        if !cfg.admin_group.is_empty() && name.eq_ignore_ascii_case(&cfg.admin_group) {
            admin_dns.insert(e.dn.to_lowercase());
        }
        if name.trim().is_empty() || super::integrations::SKIP_GROUPS.iter().any(|x| x.eq_ignore_ascii_case(&name)) {
            continue;
        }
        // Only security groups (groupType has the 0x80000000 bit). Directories without groupType count as security groups.
        if !attr(e, "groupType").parse::<i64>().map(|t| t < 0).unwrap_or(true) {
            continue;
        }
        let g = guid(e);
        let ou = place(&e.dn);
        let desc = attr(e, "description");
        let id = match by_guid.get(&g).and_then(|l| groups_now.get(&l.local_id)) {
            Some(gr) => {
                let mut n = gr.clone();
                // Rename only when the new name is free.
                if !n.name.eq_ignore_ascii_case(&name) && !name_to_group.contains_key(&name.to_lowercase()) {
                    name_to_group.remove(&n.name.to_lowercase());
                    n.name = name.clone();
                    name_to_group.insert(name.to_lowercase(), n.id);
                }
                n.description = desc;
                n.ou_id = Some(ou);
                if n.name != gr.name || n.description != gr.description || n.ou_id != gr.ou_id {
                    s.db.update_group(&n)?;
                    sum.groups_updated += 1;
                }
                gr.id
            }
            None => match name_to_group.get(&name.to_lowercase()) {
                Some(id) => *id,
                None => {
                    let ng = Group {
                        id: Uuid::new_v4(),
                        name: name.clone(),
                        description: desc,
                        ou_id: Some(ou),
                        member_ids: vec![],
                        endpoint_ids: vec![],
                        created_at: now,
                    };
                    s.db.insert_group(&ng)?;
                    sum.groups_created += 1;
                    name_to_group.insert(name.to_lowercase(), ng.id);
                    ng.id
                }
            },
        };
        dn_group.insert(e.dn.to_lowercase(), id);
        s.db.upsert_link(&link(&src, "group", &g, id, &e.dn, json!({ "name": name })))?;
        seen.insert(g);
    }

    // ---- users
    let users_now: HashMap<Uuid, User> = s.db.list_users()?.into_iter().map(|u| (u.id, u)).collect();
    let mut src_users: HashSet<Uuid> =
        by_guid.values().filter(|l| l.kind == "user").map(|l| l.local_id).filter(|id| users_now.contains_key(id)).collect();
    let domain_users = name_to_group.get("domain users").copied();
    let local_admins = if cfg.admin_group.is_empty() { None } else { name_to_group.get("domain admins").copied() };
    let mut desired: HashMap<Uuid, HashSet<Uuid>> = HashMap::new();
    for e in &f.users {
        let sam = attr(e, "sAMAccountName");
        if sam.is_empty() || sam.ends_with('$') || SKIP_USERS.contains(&sam.to_lowercase().as_str()) {
            continue;
        }
        let Ok(username) = validate_username(&sam) else {
            sum.skipped.push(format!("{sam} (user name not allowed here)"));
            continue;
        };
        let g = guid(e);
        let linked = by_guid.get(&g).and_then(|l| users_now.get(&l.local_id)).cloned();
        let existing = match linked.clone() {
            Some(u) => Some(u),
            None => s.db.get_user_by_username(&username)?,
        };
        if let (None, Some(u)) = (&linked, &existing) {
            if u.role == Role::Admin {
                sum.skipped.push(format!("{username} (a local Domain Admin with the same name; left alone)"));
                continue;
            }
            if let Some(other) = s.db.link_for_local(u.id)? {
                if other.source != src || other.guid != g {
                    sum.skipped.push(format!("{username} (already synced from another directory)"));
                    continue;
                }
            }
        }
        seen.insert(g.clone());
        let enabled = attr(e, "userAccountControl").parse::<u32>().map(|v| v & 2 == 0).unwrap_or(true);
        let member_of: Vec<String> = attrs(e, "memberOf").into_iter().map(|d| d.to_lowercase()).collect();
        let is_admin = member_of.iter().any(|d| admin_dns.contains(d));
        let display = {
            let d = attr(e, "displayName");
            let full = format!("{} {}", attr(e, "givenName"), attr(e, "sn")).trim().to_string();
            if !d.is_empty() {
                d
            } else if !full.is_empty() {
                full
            } else {
                username.clone()
            }
        };
        let upn = Some(attr(e, "userPrincipalName")).filter(|u| !u.is_empty()).unwrap_or_else(|| {
            if f.domain.is_empty() {
                e.dn.clone()
            } else {
                format!("{sam}@{}", f.domain)
            }
        });
        let id = match existing {
            Some(u) => {
                let mut n = u.clone();
                n.display_name = display;
                n.email = attr(e, "mail");
                n.title = attr(e, "title");
                n.department = attr(e, "department");
                n.ou_id = Some(place(&e.dn));
                n.enabled = enabled;
                if !cfg.admin_group.is_empty() {
                    n.role = if is_admin { Role::Admin } else { Role::User };
                }
                if cfg.passthrough {
                    n.must_change_password = false;
                }
                if !same_user(&n, &u) {
                    s.db.update_user(&n)?;
                    sum.users_updated += 1;
                }
                u.id
            }
            None => {
                let nu = User {
                    id: Uuid::new_v4(),
                    username: username.clone(),
                    display_name: display,
                    email: attr(e, "mail"),
                    title: attr(e, "title"),
                    department: attr(e, "department"),
                    ou_id: Some(place(&e.dn)),
                    enabled,
                    role: if is_admin && !cfg.admin_group.is_empty() { Role::Admin } else { Role::User },
                    must_change_password: !cfg.passthrough,
                    password_set_at: None,
                    last_login_at: None,
                    created_at: now,
                    group_ids: vec![],
                };
                s.db.insert_user(&nu)?;
                sum.users_created += 1;
                nu.id
            }
        };
        s.db.upsert_link(&link(&src, "user", &g, id, &e.dn, json!({ "login": upn, "sam": sam })))?;
        src_users.insert(id);
        if let Some(du) = domain_users {
            desired.entry(du).or_default().insert(id);
        }
        if let (true, Some(da)) = (is_admin, local_admins) {
            desired.entry(da).or_default().insert(id);
        }
        for d in &member_of {
            if let Some(gid) = dn_group.get(d) {
                desired.entry(*gid).or_default().insert(id);
            }
        }
    }
    // Deleted in AD: disable here, and stop syncing.
    for l in by_guid.values().filter(|l| l.kind == "user" && !seen.contains(&l.guid)) {
        if let Some(u) = users_now.get(&l.local_id) {
            if u.enabled {
                let mut n = u.clone();
                n.enabled = false;
                s.db.update_user(&n)?;
                s.db.delete_user_sessions(n.id)?;
                sum.users_disabled += 1;
            }
        }
        s.db.delete_link(&src, &l.guid)?;
    }

    // ---- memberships: AD decides which of its own users are in its groups.
    let mut reconcile: HashSet<Uuid> = dn_group.values().copied().collect();
    reconcile.extend(domain_users);
    reconcile.extend(local_admins);
    for gid in reconcile {
        let Some(g) = s.db.get_group(gid)? else { continue };
        let before: HashSet<Uuid> = g.member_ids.iter().copied().collect();
        let mut after: HashSet<Uuid> = before.iter().filter(|m| !src_users.contains(m)).copied().collect();
        if let Some(d) = desired.get(&gid) {
            after.extend(d);
        }
        if after != before {
            sum.memberships += after.symmetric_difference(&before).count() as u32;
            s.db.set_group_members(gid, &after.into_iter().collect::<Vec<_>>())?;
        }
    }

    // ---- computer accounts
    if cfg.sync_computers {
        let endpoints: Vec<Endpoint> = s.db.list_endpoints()?;
        let src_eps: HashSet<Uuid> =
            by_guid.values().filter(|l| l.kind == "computer" && !l.local_id.is_nil()).map(|l| l.local_id).collect();
        let mut desired_ep: HashMap<Uuid, HashSet<Uuid>> = HashMap::new();
        let mut matched: HashSet<Uuid> = HashSet::new();
        for e in &f.computers {
            let g = guid(e);
            let name = Some(attr(e, "cn"))
                .filter(|n| !n.is_empty())
                .unwrap_or_else(|| attr(e, "sAMAccountName").trim_end_matches('$').to_string());
            let dns = attr(e, "dNSHostName");
            let ou = place(&e.dn);
            let groups: Vec<Uuid> = attrs(e, "memberOf").iter().filter_map(|d| dn_group.get(&d.to_lowercase()).copied()).collect();
            let prev = by_guid.get(&g);
            let ep = prev
                .filter(|l| !l.local_id.is_nil())
                .and_then(|l| endpoints.iter().find(|p| p.id == l.local_id))
                .or_else(|| endpoints.iter().find(|p| !matched.contains(&p.id) && host_matches(&p.hostname, &name, &dns)));
            if let Some(p) = ep {
                matched.insert(p.id);
                let newly = prev.map(|l| l.local_id != p.id).unwrap_or(true);
                // In live mode AD decides the OU; in sync mode only when first matched.
                if p.ou_id != Some(ou) && (newly || cfg.mode == Mode::Live) {
                    s.db.update_endpoint_admin(p.id, Some(ou), &p.notes)?;
                }
                for gid in &groups {
                    desired_ep.entry(*gid).or_default().insert(p.id);
                }
                sum.computers_matched += 1;
            }
            let data = json!({
                "name": name,
                "dns_hostname": dns,
                "os": attr(e, "operatingSystem"),
                "os_version": attr(e, "operatingSystemVersion"),
                "description": attr(e, "description"),
                "ou_id": ou,
                "group_ids": groups,
                "enabled": attr(e, "userAccountControl").parse::<u32>().map(|v| v & 2 == 0).unwrap_or(true),
                "last_logon": filetime(&attr(e, "lastLogonTimestamp")),
            });
            s.db.upsert_link(&link(&src, "computer", &g, ep.map(|p| p.id).unwrap_or_default(), &e.dn, data))?;
            seen.insert(g);
            sum.computers += 1;
        }
        let all_src: HashSet<Uuid> = src_eps.union(&matched).copied().collect();
        for gid in dn_group.values() {
            let Some(g) = s.db.get_group(*gid)? else { continue };
            let before: HashSet<Uuid> = g.endpoint_ids.iter().copied().collect();
            let mut after: HashSet<Uuid> = before.iter().filter(|m| !all_src.contains(m)).copied().collect();
            if let Some(d) = desired_ep.get(gid) {
                after.extend(d);
            }
            if after != before {
                sum.memberships += after.symmetric_difference(&before).count() as u32;
                s.db.set_group_endpoints(*gid, &after.into_iter().collect::<Vec<_>>())?;
            }
        }
    }

    // Anything else no longer in AD stops being synced; the object stays here.
    for l in by_guid.values().filter(|l| l.kind != "user" && !seen.contains(&l.guid)) {
        if l.kind == "computer" && !cfg.sync_computers {
            continue;
        }
        s.db.delete_link(&src, &l.guid)?;
    }
    Ok(sum)
}

/// Sync one Active Directory integration now and record the result on it.
pub async fn run(s: &AppState, x: &mut Stored, actor: &str) -> ApiResult<Summary> {
    let cfg = Cfg::from(&x.connector).ok_or_else(|| ApiError::bad_request("Not an Active Directory connection"))?;
    let _one = RUNNING.lock().await;
    let result = match fetch(&cfg).await {
        Ok(f) => apply(s, x, &cfg, f),
        Err(e) => Err(ApiError::bad_request(format!("{e:#}"))),
    };
    // Reload, so a concurrent edit to the integration isn't lost.
    if let Ok(fresh) = super::integrations::load(s, x.id) {
        *x = fresh;
    }
    x.last_sync_at = Some(Utc::now());
    let quiet = match &result {
        Ok(sum) => {
            x.last_ok = Some(true);
            x.last_message = sum.line();
            actor == SYSTEM && sum.changes() == 0
        }
        Err(e) => {
            x.last_ok = Some(false);
            x.last_message = e.message.clone();
            false
        }
    };
    super::integrations::save(s, x)?;
    if !quiet {
        s.db.audit(actor, if result.is_ok() { "directory.sync" } else { "directory.sync_failed" }, &x.name, &x.last_message);
    }
    result
}

/// Sync every Active Directory integration that's due. Runs for the server's lifetime.
pub fn spawn_scheduler(s: AppState) {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(60));
        loop {
            tick.tick().await;
            if s.replication.is_replica() {
                continue;
            }
            for mut x in super::integrations::load_all(&s).unwrap_or_default() {
                let Some(cfg) = Cfg::from(&x.connector).filter(|_| x.enabled) else { continue };
                let every = cfg.every_minutes();
                if every == 0 {
                    continue;
                }
                let due = x.last_sync_at.map(|t| (Utc::now() - t).num_minutes() >= every as i64).unwrap_or(true);
                if due {
                    if let Err(e) = run(&s, &mut x, SYSTEM).await {
                        tracing::warn!("directory sync of {} failed: {}", x.name, e.message);
                    }
                }
            }
        }
    });
}

// ------------------------------------------------------------------ sign-in

pub enum Pass {
    /// Not a synced user, or pass-through is off.
    NotLinked,
    /// The domain controller accepted the password (now cached here).
    Accepted,
    /// The domain controller said no.
    Rejected(String),
    /// The domain controller couldn't be reached; fall back to the cached password.
    Unavailable,
}

/// The integration a user is synced from, when it has pass-through on.
fn passthrough_source(s: &AppState, user: Uuid) -> Option<(DirLink, Stored, Cfg)> {
    let l = s.db.link_for_local(user).ok().flatten().filter(|l| l.kind == "user")?;
    let x = super::integrations::load(s, Uuid::parse_str(&l.source).ok()?).ok()?;
    let cfg = Cfg::from(&x.connector).filter(|c| c.passthrough && x.enabled)?;
    Some((l, x, cfg))
}

/// The directory a user's password belongs to, if it isn't OpenDirectory.
pub fn password_owner(s: &AppState, user: Uuid) -> Option<String> {
    passthrough_source(s, user).map(|(_, x, _)| x.name)
}

/// Check a synced user's password against the domain controller.
pub async fn authenticate(s: &AppState, user: &User, password: &str) -> Pass {
    let Some((l, _, cfg)) = passthrough_source(s, user.id) else { return Pass::NotLinked };
    if password.is_empty() {
        return Pass::Rejected("empty password".into());
    }
    let login = serde_json::from_str::<Value>(&l.data).ok().and_then(|d| d["login"].as_str().map(str::to_string)).unwrap_or(l.dn.clone());
    let attempt = async {
        let mut ldap = connect(&cfg, Duration::from_secs(5)).await?;
        let r = ldap.simple_bind(&login, password).await?;
        let _ = ldap.unbind().await;
        anyhow::Ok(r)
    };
    match tokio::time::timeout(Duration::from_secs(8), attempt).await {
        Ok(Ok(r)) if r.rc == 0 => {
            if let Err(e) = cache_password(s, user.id, password) {
                tracing::warn!("caching the domain password for {} failed: {e:#}", user.username);
            }
            Pass::Accepted
        }
        Ok(Ok(r)) if r.rc == 49 || r.rc == 53 => Pass::Rejected(explain(&r)),
        Ok(Ok(r)) => {
            tracing::warn!("pass-through sign-in for {}: {}", user.username, explain(&r));
            Pass::Unavailable
        }
        Ok(Err(e)) => {
            tracing::warn!("pass-through sign-in for {}: {e:#}", user.username);
            Pass::Unavailable
        }
        Err(_) => Pass::Unavailable,
    }
}

fn cache_password(s: &AppState, user: Uuid, password: &str) -> anyhow::Result<()> {
    let same = s.db.user_secrets(user)?.password_hash.map(|h| verify_password(password, &h)).unwrap_or(false);
    if !same {
        s.db.set_user_password(user, &hash_password(password)?, &s.sealer.seal(password.as_bytes())?)?;
    }
    Ok(())
}

// ------------------------------------------------------------------ live mode guard

/// Refuse to change an object that a live (read-only) directory owns.
pub fn guard(s: &AppState, id: Uuid) -> ApiResult<()> {
    let Some(l) = s.db.link_for_local(id)? else { return Ok(()) };
    let Ok(x) = super::integrations::load(s, Uuid::parse_str(&l.source).unwrap_or_default()) else { return Ok(()) };
    if is_live(&x.connector) {
        let what = match l.kind.as_str() {
            "ou" => "OU",
            "group" => "group",
            "computer" => "computer",
            _ => "user",
        };
        return Err(ApiError::conflict(format!(
            "This {what} is read-only here because it comes from {}, which is connected read-only. Change it there; this server picks it up at the next sync.",
            x.name
        )));
    }
    Ok(())
}

// ------------------------------------------------------------------ enrollment

/// A new endpoint whose name matches a pre-staged computer account joins
/// that account's OU and groups, like joining a pre-created computer in AD.
pub fn on_enroll(s: &AppState, ep: &Endpoint) {
    let res = (|| -> anyhow::Result<()> {
        for mut l in s.db.list_links(None)?.into_iter().filter(|l| l.kind == "computer" && l.local_id.is_nil()) {
            let d: Value = serde_json::from_str(&l.data).unwrap_or_default();
            if !host_matches(&ep.hostname, d["name"].as_str().unwrap_or(""), d["dns_hostname"].as_str().unwrap_or("")) {
                continue;
            }
            if let Some(ou) = d["ou_id"].as_str().and_then(|v| Uuid::parse_str(v).ok()) {
                if s.db.get_ou(ou)?.is_some() {
                    s.db.update_endpoint_admin(ep.id, Some(ou), &ep.notes)?;
                }
            }
            for gid in d["group_ids"].as_array().into_iter().flatten().filter_map(|v| v.as_str()).filter_map(|v| Uuid::parse_str(v).ok()) {
                if let Some(g) = s.db.get_group(gid)? {
                    let mut eps = g.endpoint_ids.clone();
                    eps.push(ep.id);
                    s.db.set_group_endpoints(gid, &eps)?;
                }
            }
            l.local_id = ep.id;
            s.db.upsert_link(&l)?;
            s.db.audit(SYSTEM, "directory.computer_matched", &ep.hostname, &format!("Joined the pre-staged computer account {}", l.dn));
            break;
        }
        Ok(())
    })();
    if let Err(e) = res {
        tracing::warn!("matching {} to a computer account failed: {e:#}", ep.hostname);
    }
}

// ------------------------------------------------------------------ API

#[derive(Serialize)]
pub struct LinkView {
    local_id: Option<Uuid>,
    kind: String,
    source: String,
    source_name: String,
    mode: Mode,
    dn: String,
    data: Value,
    synced_at: DateTime<Utc>,
}

/// Every synced object, so the Admin Center can badge and lock them.
pub async fn links(State(s): State<AppState>, _a: Admin) -> ApiResult<Json<Vec<LinkView>>> {
    let sources: HashMap<String, (String, Mode)> = super::integrations::load_all(&s)?
        .into_iter()
        .filter_map(|x| Cfg::from(&x.connector).map(|c| (x.id.to_string(), (x.name.clone(), c.mode))))
        .collect();
    Ok(Json(
        s.db.list_links(None)?
            .into_iter()
            .filter_map(|l| {
                let (name, mode) = sources.get(&l.source)?.clone();
                Some(LinkView {
                    local_id: Some(l.local_id).filter(|u| !u.is_nil()),
                    kind: l.kind,
                    source: l.source,
                    source_name: name,
                    mode,
                    dn: l.dn,
                    data: serde_json::from_str(&l.data).unwrap_or_default(),
                    synced_at: l.synced_at,
                })
            })
            .collect(),
    ))
}

#[derive(Deserialize)]
pub struct BrowseQuery {
    #[serde(default)]
    dn: String,
    #[serde(default)]
    q: String,
}

#[derive(Serialize)]
pub struct Node {
    dn: String,
    name: String,
    /// domain, ou, container, user, group, computer or other
    kind: &'static str,
    detail: String,
    description: String,
    disabled: bool,
    has_children: bool,
    /// The OpenDirectory object it's synced to.
    synced_id: Option<Uuid>,
}

#[derive(Serialize)]
pub struct Browse {
    base: String,
    dn: String,
    parent: Option<String>,
    items: Vec<Node>,
    truncated: bool,
}

const BROWSE_LIMIT: usize = 1000;

/// Read the domain live from the domain controller: one level under `dn`,
/// or a name search under the base when `q` is set. Nothing is stored.
pub async fn browse(State(s): State<AppState>, _a: Admin, Path(id): Path<Uuid>, Query(q): Query<BrowseQuery>) -> ApiResult<Json<Browse>> {
    let x = super::integrations::load(&s, id)?;
    let cfg = Cfg::from(&x.connector).ok_or_else(|| ApiError::bad_request("Only Active Directory connections can be browsed"))?;
    let synced: HashMap<String, Uuid> =
        s.db.list_links(Some(&id.to_string()))?.into_iter().filter(|l| !l.local_id.is_nil()).map(|l| (l.guid, l.local_id)).collect();
    let res = async {
        let (mut ldap, base, _) = open(&cfg).await?;
        let dn = if q.dn.trim().is_empty() { base.clone() } else { q.dn.trim().to_string() };
        if !dn.to_lowercase().ends_with(&base.to_lowercase()) {
            bail!("That object isn't inside {base}");
        }
        let want = [
            "objectClass",
            "cn",
            "ou",
            "name",
            "displayName",
            "description",
            "sAMAccountName",
            "dNSHostName",
            "operatingSystem",
            "mail",
            "userAccountControl",
            "objectGUID",
        ];
        let entries = if q.q.trim().is_empty() {
            let filter = "(|(objectClass=organizationalUnit)(objectClass=container)(objectClass=builtinDomain)(objectClass=user)(objectClass=group)(objectClass=computer))";
            search(&mut ldap, &dn, Scope::OneLevel, filter, &want, Some(BROWSE_LIMIT + 1)).await?
        } else {
            let t = ldap3::ldap_escape(q.q.trim());
            let filter = format!("(&(|(objectClass=organizationalUnit)(objectClass=user)(objectClass=group)(objectClass=computer))(|(cn=*{t}*)(sAMAccountName=*{t}*)(displayName=*{t}*)(ou=*{t}*)(mail=*{t}*)))");
            search(&mut ldap, &base, Scope::Subtree, &filter, &want, Some(BROWSE_LIMIT + 1)).await?
        };
        let _ = ldap.unbind().await;
        anyhow::Ok((base, dn, entries))
    };
    let (base, dn, entries) = res.await.map_err(|e| ApiError::bad_request(format!("{e:#}")))?;
    let truncated = entries.len() > BROWSE_LIMIT;
    let mut items: Vec<Node> = entries
        .into_iter()
        .take(BROWSE_LIMIT)
        .map(|e| {
            let classes: Vec<String> = attrs(&e, "objectClass").into_iter().map(|c| c.to_lowercase()).collect();
            let has = |c: &str| classes.iter().any(|x| x == c);
            let kind = if has("computer") {
                "computer"
            } else if has("user") {
                "user"
            } else if has("group") {
                "group"
            } else if has("organizationalunit") {
                "ou"
            } else if has("container") || has("builtindomain") {
                "container"
            } else {
                "other"
            };
            let name = ["displayName", "ou", "cn", "name"]
                .iter()
                .map(|a| attr(&e, a))
                .find(|v| !v.is_empty())
                .unwrap_or_else(|| rdn_value(&split_dn(&e.dn).0));
            let detail = match kind {
                "user" => {
                    [attr(&e, "sAMAccountName"), attr(&e, "mail")].into_iter().filter(|v| !v.is_empty()).collect::<Vec<_>>().join(" · ")
                }
                "computer" => [attr(&e, "dNSHostName"), attr(&e, "operatingSystem")]
                    .into_iter()
                    .filter(|v| !v.is_empty())
                    .collect::<Vec<_>>()
                    .join(" · "),
                "group" => attr(&e, "sAMAccountName"),
                _ => String::new(),
            };
            Node {
                synced_id: synced.get(&guid(&e)).copied(),
                disabled: attr(&e, "userAccountControl").parse::<u32>().map(|v| v & 2 != 0).unwrap_or(false),
                has_children: matches!(kind, "ou" | "container"),
                description: attr(&e, "description"),
                dn: e.dn,
                name,
                kind,
                detail,
            }
        })
        .collect();
    let rank = |k: &str| match k {
        "ou" => 0,
        "container" => 1,
        "group" => 2,
        "user" => 3,
        "computer" => 4,
        _ => 5,
    };
    items.sort_by(|a, b| rank(a.kind).cmp(&rank(b.kind)).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    let parent = if dn.eq_ignore_ascii_case(&base) { None } else { Some(split_dn(&dn).1) };
    Ok(Json(Browse { base, dn, parent, items, truncated }))
}

/// First-run setup: test an Active Directory connection before the
/// directory exists. Only works while setup hasn't been completed.
pub async fn setup_test(State(s): State<AppState>, Json(c): Json<Connector>) -> ApiResult<Json<Probe>> {
    if s.db.count_users()? > 0 {
        return Err(ApiError::conflict("Setup has already been completed. Use Integrations to connect a domain."));
    }
    if !matches!(c, Connector::ActiveDirectory { .. }) {
        return Err(ApiError::bad_request("Only Active Directory connections can be tested here"));
    }
    super::integrations::validate(&c)?;
    Ok(Json(match probe(&c).await {
        Ok(p) => p,
        Err(e) => {
            let message = format!("{e:#}");
            Probe { ok: false, diagnosis: diagnose(&c, &message), message, ..Default::default() }
        }
    }))
}

// ------------------------------------------------------------------ discovery

#[derive(Deserialize)]
pub struct DiscoverInput {
    /// The directory's DNS domain name, e.g. corp.contoso.com.
    domain: String,
}

#[derive(Serialize, Default)]
pub struct Discovered {
    ok: bool,
    message: String,
    /// ldaps://dc01.corp.contoso.com or ldap://… when LDAPS isn't open.
    url: String,
    starttls: bool,
    base_dn: String,
    dc_host: String,
}

async fn port_open(ip: std::net::IpAddr, port: u16) -> bool {
    matches!(tokio::time::timeout(Duration::from_secs(3), tokio::net::TcpStream::connect((ip, port))).await, Ok(Ok(_)))
}

/// Read the rootDSE anonymously: (defaultNamingContext, dnsHostName).
async fn anon_root(url: &str) -> Option<(String, String)> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let settings = LdapConnSettings::new().set_conn_timeout(Duration::from_secs(3)).set_no_tls_verify(true);
    let (conn, mut ldap) = tokio::time::timeout(Duration::from_secs(5), LdapConnAsync::with_settings(settings, url)).await.ok()?.ok()?;
    ldap3::drive!(conn);
    ldap.with_timeout(Duration::from_secs(4));
    let r = root_dse(&mut ldap).await;
    let _ = ldap.unbind().await;
    Some(r)
}

fn url_host(ip: std::net::IpAddr) -> String {
    match ip {
        std::net::IpAddr::V6(v6) => format!("[{v6}]"),
        v4 => v4.to_string(),
    }
}

/// What answered at one address.
struct Answer {
    ip: std::net::IpAddr,
    ldaps: Option<u16>,
    ldap: Option<u16>,
    nc: String,
    host: String,
}

async fn probe_ip(ip: std::net::IpAddr, ports: &[(u16, bool)]) -> Answer {
    let mut a = Answer { ip, ldaps: None, ldap: None, nc: String::new(), host: String::new() };
    for &(port, tls) in ports {
        if !port_open(ip, port).await {
            continue;
        }
        let url = format!("{}://{}:{port}", if tls { "ldaps" } else { "ldap" }, url_host(ip));
        let root = anon_root(&url).await;
        let standard = matches!(port, 389 | 636 | 3268 | 3269);
        // On a non-standard port, only count the protocol that actually answered.
        if root.is_none() && !standard {
            continue;
        }
        if let Some((nc, host)) = root {
            if a.nc.is_empty() {
                (a.nc, a.host) = (nc, host);
            }
        }
        if tls {
            a.ldaps.get_or_insert(port);
        } else {
            a.ldap.get_or_insert(port);
        }
    }
    a
}

/// Find a domain controller from a domain name, a server name or an IP
/// address (optionally with :port). In Active Directory the domain's own DNS
/// name resolves to its domain controllers, and every DC answers an
/// anonymous rootDSE query with its name and naming context. This computer
/// itself is checked too, for when OpenDirectory runs on the domain
/// controller.
pub async fn discover_domain(input: &str) -> Discovered {
    let input = input.trim().trim_end_matches('.').to_lowercase();
    let input = input.trim_start_matches("ldaps://").trim_start_matches("ldap://").trim_end_matches('/').to_string();
    if input.is_empty() {
        return Discovered {
            message: "Enter the domain name, such as corp.contoso.com, or a domain controller's name or IP address".into(),
            ..Default::default()
        };
    }
    // host:port (not an IPv6 address)
    let (host, port) = match input.rsplit_once(':') {
        Some((h, p)) if !h.contains(':') && p.parse::<u16>().is_ok() => (h.to_string(), p.parse::<u16>().ok()),
        _ => (input.trim_matches(['[', ']']).to_string(), None),
    };
    let ports: Vec<(u16, bool)> = match port {
        Some(636) | Some(3269) => vec![(port.unwrap_or(636), true)],
        Some(p) => vec![(p, false), (p, true)],
        None => vec![(636, true), (389, false)],
    };
    let resolved: Vec<std::net::IpAddr> = match host.parse::<std::net::IpAddr>() {
        Ok(ip) => vec![ip],
        Err(_) => match tokio::time::timeout(Duration::from_secs(5), tokio::net::lookup_host((host.as_str(), 389))).await {
            Ok(Ok(a)) => {
                let mut v: Vec<_> = a.map(|a| a.ip()).collect();
                v.dedup();
                v
            }
            _ => vec![],
        },
    };
    let mut candidates = resolved.clone();
    let local: [std::net::IpAddr; 1] = [std::net::Ipv4Addr::LOCALHOST.into()];
    if !candidates.iter().any(|ip| ip.is_loopback()) {
        candidates.extend(local);
    }
    candidates.truncate(10);
    let answers = futures_util::future::join_all(candidates.iter().map(|ip| probe_ip(*ip, &ports))).await;

    let wanted = host.clone();
    let looks_like_domain = |nc: &str| {
        let d = domain_of(nc);
        !d.is_empty() && (d == wanted || wanted.ends_with(&format!(".{d}")))
    };
    // This computer only counts when it serves the domain that was asked for (or was asked for directly).
    let pick = answers
        .iter()
        .find(|a| (a.ldaps.is_some() || a.ldap.is_some()) && (!a.ip.is_loopback() || resolved.contains(&a.ip) || looks_like_domain(&a.nc)));
    if let Some(a) = pick {
        // Prefer the DC's own name (it matches its certificate), but only if this computer can resolve it.
        let dc_name_ok = !a.host.is_empty()
            && tokio::time::timeout(Duration::from_secs(3), tokio::net::lookup_host((a.host.as_str(), 389)))
                .await
                .ok()
                .and_then(|r| r.ok())
                .map(|mut it| it.next().is_some())
                .unwrap_or(false);
        let name = if dc_name_ok {
            a.host.to_lowercase()
        } else if !resolved.contains(&a.ip) || a.ip.is_loopback() || host.parse::<std::net::IpAddr>().is_ok() {
            url_host(a.ip)
        } else {
            host.clone()
        };
        let base = if !a.nc.is_empty() {
            a.nc.clone()
        } else if host.contains('.') && host.parse::<std::net::IpAddr>().is_err() {
            host.split('.').map(|p| format!("DC={p}")).collect::<Vec<_>>().join(",")
        } else {
            String::new()
        };
        let (url, starttls) = match (a.ldaps, a.ldap) {
            (Some(636), _) => (format!("ldaps://{name}"), false),
            (Some(p), _) => (format!("ldaps://{name}:{p}"), false),
            (None, Some(389)) => (format!("ldap://{name}"), true),
            (None, Some(p)) => (format!("ldap://{name}:{p}"), true),
            (None, None) => unreachable!(),
        };
        let where_ = if a.ip.is_loopback() && !resolved.contains(&a.ip) {
            " on this computer".to_string()
        } else if name == url_host(a.ip) {
            String::new()
        } else {
            format!(" at {}", a.ip)
        };
        let how = if a.ldaps.is_some() && (name.parse::<std::net::IpAddr>().is_ok() || name.starts_with('[')) {
            "with LDAPS. Its certificate won't match an IP address, so turn on \"Accept a self-signed certificate\" if the test reports a certificate error".to_string()
        } else if a.ldaps.is_some() {
            "with LDAPS".to_string()
        } else {
            "LDAPS isn't open, so StartTLS on the LDAP port is used; if the test then fails, turn StartTLS off (unencrypted LDAP, lab only)"
                .to_string()
        };
        return Discovered {
            ok: true,
            message: format!(
                "Found {name}{where_}, {how}.{}",
                if base.is_empty() { " It didn't report its base DN, so enter it below." } else { "" }
            ),
            url,
            starttls,
            base_dn: base,
            dc_host: name,
        };
    }
    let tried: Vec<String> = candidates.iter().map(|ip| url_host(*ip)).collect();
    let ports_txt = ports.iter().map(|(p, _)| p.to_string()).collect::<Vec<_>>().join(" and ");
    let mut message = if resolved.is_empty() && host.parse::<std::net::IpAddr>().is_err() {
        format!(
            "{host} doesn't resolve from this computer{}, and this computer isn't serving LDAP either. Enter a domain controller's IP address instead, or point this computer's DNS at a domain controller.",
            if host.ends_with(".local") { " (names ending in .local often only work on the domain's own DNS server)" } else { "" }
        )
    } else {
        format!(
            "Nothing answered on port {ports_txt} at {}. Check that the domain controller is running and that its firewall allows LDAP from this computer.",
            tried.join(", ")
        )
    };
    message.push_str(
        " If the directory is another OpenDirectory server, turn on its LDAP server in Network Services first. On Linux, ports below 1024 need the Management Server to run as a service (root); otherwise choose ports such as 1389 and 1636 there and enter host:1636 here.",
    );
    Discovered { message, ..Default::default() }
}

/// First-run setup: find a domain controller before the directory exists.
pub async fn setup_discover(State(s): State<AppState>, Json(inp): Json<DiscoverInput>) -> ApiResult<Json<Discovered>> {
    if s.db.count_users()? > 0 {
        return Err(ApiError::conflict("Setup has already been completed"));
    }
    Ok(Json(discover_domain(&inp.domain).await))
}

/// Find a domain controller (Integrations).
pub async fn discover(_a: Admin, Json(inp): Json<DiscoverInput>) -> ApiResult<Json<Discovered>> {
    Ok(Json(discover_domain(&inp.domain).await))
}

// ------------------------------------------------------------------ migration

#[derive(Serialize)]
pub struct Migration {
    users: usize,
    /// Synced users whose password is known here (captured at sign-in or set by an admin).
    passwords_captured: usize,
    /// Synced, enabled users without a password here yet (first 100).
    waiting: Vec<String>,
    groups: usize,
    ous: usize,
    computers: usize,
    /// Computer accounts with an enrolled agent.
    computers_enrolled: usize,
}

fn source_of(s: &AppState, id: Uuid) -> ApiResult<(Stored, Cfg)> {
    let x = super::integrations::load(s, id)?;
    let cfg = Cfg::from(&x.connector).ok_or_else(|| ApiError::bad_request("Not an Active Directory connection"))?;
    Ok((x, cfg))
}

/// How far a migration from Active Directory has got.
pub async fn migration(State(s): State<AppState>, _a: Admin, Path(id): Path<Uuid>) -> ApiResult<Json<Migration>> {
    source_of(&s, id)?;
    let links = s.db.list_links(Some(&id.to_string()))?;
    let users: HashMap<Uuid, User> = s.db.list_users()?.into_iter().map(|u| (u.id, u)).collect();
    let mut m = Migration { users: 0, passwords_captured: 0, waiting: vec![], groups: 0, ous: 0, computers: 0, computers_enrolled: 0 };
    let mut waiting = vec![];
    for l in &links {
        match l.kind.as_str() {
            "user" => {
                let Some(u) = users.get(&l.local_id) else { continue };
                m.users += 1;
                if u.password_set_at.is_some() {
                    m.passwords_captured += 1;
                } else if u.enabled {
                    waiting.push(u.username.clone());
                }
            }
            "group" => m.groups += 1,
            "ou" => m.ous += 1,
            "computer" => {
                m.computers += 1;
                if !l.local_id.is_nil() {
                    m.computers_enrolled += 1;
                }
            }
            _ => {}
        }
    }
    waiting.sort();
    waiting.truncate(100);
    m.waiting = waiting;
    Ok(Json(m))
}

#[derive(Deserialize, Default)]
pub struct CutoverInput {
    /// Disable synced users whose password was never captured, instead of leaving them enabled without one.
    #[serde(default)]
    disable_waiting: bool,
}

#[derive(Serialize)]
pub struct Cutover {
    final_sync: String,
    users: usize,
    without_password: usize,
    disabled: usize,
}

/// Cutover: one last sync, then OpenDirectory becomes authoritative. Synced
/// objects become ordinary OpenDirectory objects, sign-ins stop going to the
/// domain controllers, and the connection is removed. Active Directory itself
/// is not changed.
pub async fn cutover(
    State(s): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
    body: Option<Json<CutoverInput>>,
) -> ApiResult<Json<Cutover>> {
    let inp = body.map(|b| b.0).unwrap_or_default();
    let (mut x, _) = source_of(&s, id)?;
    let final_sync = match run(&s, &mut x, admin.name()).await {
        Ok(sum) => sum.line(),
        Err(e) => format!("Final sync skipped: {}", e.message),
    };
    let src = id.to_string();
    let mut out = Cutover { final_sync, users: 0, without_password: 0, disabled: 0 };
    for l in s.db.list_links(Some(&src))?.into_iter().filter(|l| l.kind == "user") {
        let Some(mut u) = s.db.get_user(l.local_id)? else { continue };
        out.users += 1;
        if u.password_set_at.is_none() {
            out.without_password += 1;
            if inp.disable_waiting && u.enabled {
                u.enabled = false;
                s.db.update_user(&u)?;
                out.disabled += 1;
            } else {
                u.must_change_password = true;
                s.db.update_user(&u)?;
            }
        }
    }
    let _one = RUNNING.lock().await;
    s.db.delete_links_for_source(&src)?;
    s.db.delete_integration(id)?;
    s.db.audit(
        admin.name(),
        "directory.cutover",
        &x.name,
        &format!(
            "OpenDirectory is now authoritative for {} users; {} had no captured password{}",
            out.users,
            out.without_password,
            if out.disabled > 0 { format!(" ({} disabled)", out.disabled) } else { String::new() }
        ),
    );
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dn_helpers() {
        assert_eq!(
            split_dn("OU=Sales\\, East,OU=Corp,DC=corp,DC=contoso,DC=com"),
            ("OU=Sales\\, East".to_string(), "OU=Corp,DC=corp,DC=contoso,DC=com".to_string())
        );
        assert_eq!(rdn_value("OU=Sales\\, East"), "Sales, East");
        assert_eq!(domain_of("OU=Corp,DC=corp,DC=contoso,DC=com"), "corp.contoso.com");
        assert_eq!(depth("DC=contoso,DC=com"), 2);
        assert_eq!(depth("OU=a,OU=b,DC=contoso,DC=com"), 4);
    }

    #[test]
    fn hosts_match_by_short_or_full_name() {
        assert!(host_matches("WS01", "WS01", "ws01.corp.contoso.com"));
        assert!(host_matches("ws01.corp.contoso.com", "WS01", ""));
        assert!(host_matches("ws01", "other", "WS01.corp.contoso.com"));
        assert!(!host_matches("ws02", "WS01", "ws01.corp.contoso.com"));
        assert!(!host_matches("", "WS01", ""));
    }

    #[tokio::test]
    async fn discovery_explains_failures() {
        let d = discover_domain("nothing-here.invalid").await;
        assert!(!d.ok && d.message.contains("doesn't resolve"), "{}", d.message);
        assert!(!discover_domain("contoso").await.ok);
    }

    #[test]
    fn filetime_converts() {
        // 2024-01-01T00:00:00Z
        assert_eq!(filetime("133485408000000000").map(|t| t.timestamp()), Some(1_704_067_200));
        assert_eq!(filetime("0"), None);
    }

    #[test]
    fn connector_defaults() {
        let c: Connector = serde_json::from_value(json!({
            "type": "active_directory", "url": "ldaps://dc01", "bind_dn": "svc@corp", "base_dn": "DC=corp,DC=local"
        }))
        .unwrap();
        let cfg = Cfg::from(&c).unwrap();
        assert!(cfg.sync_ous && cfg.sync_computers && cfg.passthrough);
        assert_eq!(cfg.mode, Mode::Sync);
        assert_eq!(cfg.admin_group, "Domain Admins");
        assert_eq!(cfg.every_minutes(), 0);
        let live: Connector = serde_json::from_value(json!({
            "type": "active_directory", "url": "ldaps://dc01", "bind_dn": "svc@corp", "mode": "live"
        }))
        .unwrap();
        assert_eq!(Cfg::from(&live).unwrap().every_minutes(), LIVE_REFRESH_MINUTES);
    }
}
