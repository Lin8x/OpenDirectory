//! Identity and access management: JSON policy documents, like AWS IAM.
//!
//! A **policy** is a document of statements. Each statement has an `Effect`
//! (`Allow` or `Deny`), the `Action`s it covers, the `Resource`s it covers
//! (as OpenDirectory Resource Names, ODRNs) and optional `Condition`s.
//! Policies are **attached** to users, security groups or roles. An
//! attachment can carry a scope, which limits the policy to some resources
//! (like a role assignment scope in Azure RBAC), so one managed policy such as
//! `HelpdeskAccess` can be reused for every office.
//!
//! Evaluation follows the AWS rules:
//! 1. Everything is denied by default (implicit deny).
//! 2. An `Allow` that matches grants access.
//! 3. An explicit `Deny` that matches always wins over any `Allow`.
//!
//! Domain Admins are like the AWS account root user: policies don't apply to
//! them. Accounts with the Domain Admin role are never in a policy's scope
//! (like AdminSDHolder in Active Directory).
//!
//! ODRN forms (all support `*` and `?` wildcards):
//! - `*`: every resource
//! - `odrn:endpoint/<id>`, `odrn:user/<id>`
//! - `odrn:ou/<id>`: objects directly in that OU (and the OU itself)
//! - `odrn:ou/<id>/*`: the OU, its child OUs, and everything in them
//! - `odrn:group/<id>`: the group's member users and computers
//! - `odrn:tag/<key>=<value>`: objects carrying that resource tag

use std::collections::{BTreeMap, HashMap, HashSet};
use std::net::IpAddr;

use chrono::{DateTime, Utc};
use od_core::{Endpoint, Group, OrgUnit, User};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::rbac::Permission;
use crate::AppState;

pub const POLICY_VERSION: &str = "2026-11-28";
const META_POLICIES: &str = "iam_policies";
const META_ATTACHMENTS: &str = "iam_attachments";
const META_ROLES: &str = "iam_roles";
const META_ROLE_SESSIONS: &str = "iam_role_sessions";
const META_TAGS: &str = "iam_tags";

// ------------------------------------------------------------------ catalog

/// What kind of object an action applies to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ResourceType {
    Endpoint,
    User,
    Ou,
    Group,
}

impl ResourceType {
    pub fn as_str(self) -> &'static str {
        match self {
            ResourceType::Endpoint => "endpoint",
            ResourceType::User => "user",
            ResourceType::Ou => "ou",
            ResourceType::Group => "group",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct ActionInfo {
    pub action: &'static str,
    pub permission: Permission,
    pub label: &'static str,
    pub description: &'static str,
    pub resource_type: ResourceType,
    pub group: &'static str,
}

pub const ACTIONS: [ActionInfo; 15] = [
    a(
        "endpoint:View",
        Permission::ViewEndpoints,
        "View endpoints",
        "See endpoints, their inventory, compliance and job history.",
        "Endpoints",
    ),
    a("endpoint:RemoteDesktop", Permission::RemoteDesktop, "Remote desktop", "Open VNC, RDP or the low-latency stream.", "Endpoints"),
    a(
        "endpoint:BackgroundSession",
        Permission::BackgroundSession,
        "Background session",
        "A separate, hidden desktop the signed-in user doesn't see.",
        "Endpoints",
    ),
    a("endpoint:RemoteShell", Permission::RemoteShell, "Remote shell", "Open an interactive shell.", "Endpoints"),
    a(
        "endpoint:RunActions",
        Permission::EndpointActions,
        "Endpoint actions",
        "Refresh inventory, restart the agent, scan or install updates, message the user.",
        "Endpoints",
    ),
    a("endpoint:RunScripts", Permission::RunScripts, "Run scripts", "Run ad-hoc and Script Library scripts.", "Endpoints"),
    a("endpoint:ReadLapsPassword", Permission::ReadLaps, "Read LAPS password", "Read and rotate the local admin password.", "Endpoints"),
    a("endpoint:HelpDeskChat", Permission::HelpDesk, "Help Desk chat", "Chat with the signed-in user.", "Endpoints"),
    a(
        "endpoint:CapturePackets",
        Permission::CapturePackets,
        "Packet capture",
        "See and download packets saved with security alerts.",
        "Endpoints",
    ),
    a(
        "endpoint:ManageServices",
        Permission::ManageServices,
        "Manage services",
        "Start, stop and configure services.",
        "Endpoint management",
    ),
    a("endpoint:ManageSoftware", Permission::ManageSoftware, "Manage software", "Install, update and remove apps.", "Endpoint management"),
    a("endpoint:ManageProcesses", Permission::ManageProcesses, "Manage processes", "End processes.", "Endpoint management"),
    a(
        "endpoint:ManageContainers",
        Permission::ManageContainers,
        "Manage containers",
        "Container and image actions, and container logs.",
        "Endpoint management",
    ),
    ActionInfo {
        action: "user:View",
        permission: Permission::ViewUsers,
        label: "View users",
        description: "See user accounts.",
        resource_type: ResourceType::User,
        group: "Accounts",
    },
    ActionInfo {
        action: "user:ResetPassword",
        permission: Permission::ResetPasswords,
        label: "Reset passwords",
        description: "Reset passwords (never for Domain Admins).",
        resource_type: ResourceType::User,
        group: "Accounts",
    },
];

const fn a(
    action: &'static str,
    permission: Permission,
    label: &'static str,
    description: &'static str,
    group: &'static str,
) -> ActionInfo {
    ActionInfo { action, permission, label, description, resource_type: ResourceType::Endpoint, group }
}

pub fn action_of(p: Permission) -> &'static str {
    ACTIONS.iter().find(|x| x.permission == p).map(|x| x.action).unwrap_or("")
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct ConditionKeyInfo {
    pub key: &'static str,
    pub kind: &'static str,
    pub description: &'static str,
}

pub const CONDITION_KEYS: [ConditionKeyInfo; 11] = [
    ConditionKeyInfo { key: "od:CurrentTime", kind: "date", description: "The time of the request (UTC)." },
    ConditionKeyInfo { key: "od:SourceIp", kind: "ip", description: "The IP address the request came from." },
    ConditionKeyInfo {
        key: "od:MultiFactorAuthPresent",
        kind: "bool",
        description: "Whether the account signed in with two-factor authentication.",
    },
    ConditionKeyInfo { key: "od:PrincipalName", kind: "string", description: "The signed-in account's username." },
    ConditionKeyInfo { key: "od:PrincipalTag/<key>", kind: "string", description: "A tag on the signed-in user account." },
    ConditionKeyInfo { key: "od:ResourceType", kind: "string", description: "endpoint, user, ou or group." },
    ConditionKeyInfo { key: "od:ResourceName", kind: "string", description: "The endpoint's hostname, username, OU or group name." },
    ConditionKeyInfo { key: "od:ResourceTag/<key>", kind: "string", description: "A tag on the resource." },
    ConditionKeyInfo { key: "od:ResourceOs", kind: "string", description: "Endpoint OS family: windows, macos, linux or android." },
    ConditionKeyInfo { key: "od:ResourceOnline", kind: "bool", description: "Whether the endpoint is online." },
    ConditionKeyInfo { key: "od:RoleName", kind: "string", description: "The role the account assumed, if any." },
];

pub const OPERATORS: [&str; 24] = [
    "StringEquals",
    "StringNotEquals",
    "StringEqualsIgnoreCase",
    "StringNotEqualsIgnoreCase",
    "StringLike",
    "StringNotLike",
    "NumericEquals",
    "NumericNotEquals",
    "NumericLessThan",
    "NumericLessThanEquals",
    "NumericGreaterThan",
    "NumericGreaterThanEquals",
    "DateEquals",
    "DateNotEquals",
    "DateLessThan",
    "DateLessThanEquals",
    "DateGreaterThan",
    "DateGreaterThanEquals",
    "Bool",
    "IpAddress",
    "NotIpAddress",
    "Null",
    "ForAnyValue:StringLike",
    "ForAnyValue:StringEquals",
];

// ------------------------------------------------------------------ documents

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Effect {
    Allow,
    Deny,
}

fn one_or_many<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum OneOrMany {
        One(String),
        Many(Vec<String>),
    }
    Ok(match Option::<OneOrMany>::deserialize(d)? {
        None => vec![],
        Some(OneOrMany::One(s)) => vec![s],
        Some(OneOrMany::Many(v)) => v,
    })
}

fn statements<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Statement>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum OneOrMany {
        One(Box<Statement>),
        Many(Vec<Statement>),
    }
    Ok(match OneOrMany::deserialize(d)? {
        OneOrMany::One(s) => vec![*s],
        OneOrMany::Many(v) => v,
    })
}

/// `{"StringEquals": {"od:ResourceOs": ["windows", "linux"]}}`. Values can be
/// strings, numbers, booleans or arrays of them.
pub type Conditions = BTreeMap<String, BTreeMap<String, ConditionValues>>;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(transparent)]
pub struct ConditionValues(pub Vec<String>);

impl<'de> Deserialize<'de> for ConditionValues {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        fn scalar(v: &Value) -> Option<String> {
            match v {
                Value::String(s) => Some(s.clone()),
                Value::Bool(b) => Some(b.to_string()),
                Value::Number(n) => Some(n.to_string()),
                _ => None,
            }
        }
        let v = Value::deserialize(d)?;
        let out = match &v {
            Value::Array(a) => a.iter().map(scalar).collect::<Option<Vec<_>>>(),
            other => scalar(other).map(|s| vec![s]),
        };
        out.map(ConditionValues).ok_or_else(|| serde::de::Error::custom("condition values must be strings, numbers or booleans"))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Statement {
    #[serde(rename = "Sid", default, skip_serializing_if = "Option::is_none")]
    pub sid: Option<String>,
    #[serde(rename = "Effect")]
    pub effect: Effect,
    #[serde(rename = "Action", default, deserialize_with = "one_or_many", skip_serializing_if = "Vec::is_empty")]
    pub action: Vec<String>,
    #[serde(rename = "NotAction", default, deserialize_with = "one_or_many", skip_serializing_if = "Vec::is_empty")]
    pub not_action: Vec<String>,
    #[serde(rename = "Resource", default, deserialize_with = "one_or_many", skip_serializing_if = "Vec::is_empty")]
    pub resource: Vec<String>,
    #[serde(rename = "NotResource", default, deserialize_with = "one_or_many", skip_serializing_if = "Vec::is_empty")]
    pub not_resource: Vec<String>,
    #[serde(rename = "Condition", default, skip_serializing_if = "BTreeMap::is_empty")]
    pub condition: Conditions,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PolicyDocument {
    #[serde(rename = "Version", default = "version")]
    pub version: String,
    #[serde(rename = "Statement", deserialize_with = "statements")]
    pub statement: Vec<Statement>,
}
fn version() -> String {
    POLICY_VERSION.into()
}

/// A delegation created with the Delegation of Control wizard, kept with the
/// policy it became so the wizard can edit it again.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WizardOrigin {
    pub trustee_kind: crate::rbac::TrusteeKind,
    pub trustee_id: Uuid,
    pub scope: Vec<crate::rbac::ScopeItem>,
    pub permissions: Vec<Permission>,
    #[serde(default)]
    pub expires_at: Option<DateTime<Utc>>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Policy {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    /// Built in and read-only ("OpenDirectory managed"), like AWS managed policies.
    #[serde(default)]
    pub managed: bool,
    pub document: PolicyDocument,
    /// Set while the policy is maintained by the Delegation of Control wizard.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delegation: Option<WizardOrigin>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PrincipalKind {
    User,
    Group,
    Role,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Attachment {
    pub id: Uuid,
    pub policy_id: String,
    pub principal_kind: PrincipalKind,
    pub principal_id: Uuid,
    /// Limit the policy to these resources (ODRN patterns). Empty: the
    /// policy's own resources apply unchanged.
    #[serde(default)]
    pub scope: Vec<String>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrustedPrincipal {
    pub kind: PrincipalKind,
    pub id: Uuid,
}

/// A role: a set of permissions that trusted users or groups assume for a
/// limited time ("Switch role"). While assumed, only the role's policies apply.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IamRole {
    pub id: Uuid,
    pub name: String,
    #[serde(default)]
    pub description: String,
    /// Who may assume the role (users and groups).
    pub trusted: Vec<TrustedPrincipal>,
    pub max_session_minutes: u32,
    /// Only accounts signed in with two-factor authentication may assume it.
    #[serde(default)]
    pub require_mfa: bool,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoleSession {
    pub token_hash: String,
    pub role_id: Uuid,
    pub user_id: Uuid,
    pub started_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

/// Resource tags: `"endpoint/<id>" -> {"env": "prod"}`.
pub type TagStore = BTreeMap<String, BTreeMap<String, String>>;

// ------------------------------------------------------------------ storage

fn get_json<T: serde::de::DeserializeOwned + Default>(s: &AppState, key: &str) -> T {
    s.db.meta_get(key).ok().flatten().and_then(|j| serde_json::from_str(&j).ok()).unwrap_or_default()
}
fn set_json<T: Serialize>(s: &AppState, key: &str, v: &T) -> anyhow::Result<()> {
    s.db.meta_set(key, &serde_json::to_string(v)?)
}

pub(crate) fn raw_customer_policies(s: &AppState) -> Vec<Policy> {
    get_json(s, META_POLICIES)
}
pub(crate) fn raw_attachments(s: &AppState) -> Vec<Attachment> {
    get_json(s, META_ATTACHMENTS)
}

/// Customer-managed policies (stored).
pub fn customer_policies(s: &AppState) -> Vec<Policy> {
    crate::rbac::migrate_legacy(s);
    get_json(s, META_POLICIES)
}
pub fn save_customer_policies(s: &AppState, v: &[Policy]) -> anyhow::Result<()> {
    set_json(s, META_POLICIES, &v)
}
/// Managed and customer policies together.
pub fn all_policies(s: &AppState) -> Vec<Policy> {
    let mut v = managed_policies();
    v.extend(customer_policies(s));
    v
}
pub fn attachments(s: &AppState) -> Vec<Attachment> {
    crate::rbac::migrate_legacy(s);
    get_json(s, META_ATTACHMENTS)
}
pub fn save_attachments(s: &AppState, v: &[Attachment]) -> anyhow::Result<()> {
    set_json(s, META_ATTACHMENTS, &v)
}
pub fn roles(s: &AppState) -> Vec<IamRole> {
    get_json(s, META_ROLES)
}
pub fn save_roles(s: &AppState, v: &[IamRole]) -> anyhow::Result<()> {
    set_json(s, META_ROLES, &v)
}
pub fn role_sessions(s: &AppState) -> Vec<RoleSession> {
    get_json(s, META_ROLE_SESSIONS)
}
pub fn save_role_sessions(s: &AppState, v: &[RoleSession]) -> anyhow::Result<()> {
    set_json(s, META_ROLE_SESSIONS, &v)
}
pub fn tags(s: &AppState) -> TagStore {
    get_json(s, META_TAGS)
}
pub fn save_tags(s: &AppState, t: &TagStore) -> anyhow::Result<()> {
    set_json(s, META_TAGS, t)
}

/// The active role session for a console session token, if any.
pub fn active_role_session(s: &AppState, token_hash: &str) -> Option<RoleSession> {
    let now = Utc::now();
    role_sessions(s).into_iter().find(|r| r.token_hash == token_hash && r.expires_at > now)
}

// ------------------------------------------------------------------ managed policies

fn stmt(sid: &str, effect: Effect, actions: &[&str]) -> Statement {
    Statement {
        sid: Some(sid.into()),
        effect,
        action: actions.iter().map(|s| s.to_string()).collect(),
        not_action: vec![],
        resource: vec!["*".into()],
        not_resource: vec![],
        condition: BTreeMap::new(),
    }
}

/// Built-in policies. Their resources are `*`: attach them with a scope (an
/// OU, group, endpoint or tag) to limit where they apply.
pub fn managed_policies() -> Vec<Policy> {
    let at: DateTime<Utc> = DateTime::parse_from_rfc3339("2026-11-28T00:00:00Z").map(|d| d.with_timezone(&Utc)).unwrap_or_default();
    let mk = |name: &str, description: &str, statements: Vec<Statement>| Policy {
        id: format!("od-managed/{name}"),
        name: name.into(),
        description: description.into(),
        managed: true,
        document: PolicyDocument { version: POLICY_VERSION.into(), statement: statements },
        delegation: None,
        created_by: "OpenDirectory".into(),
        created_at: at,
        updated_at: at,
    };
    let mut deny_mfa = stmt(
        "DenyRemoteAccessWithoutMfa",
        Effect::Deny,
        &["endpoint:RemoteDesktop", "endpoint:BackgroundSession", "endpoint:RemoteShell", "endpoint:RunScripts"],
    );
    deny_mfa
        .condition
        .insert("Bool".into(), BTreeMap::from([("od:MultiFactorAuthPresent".to_string(), ConditionValues(vec!["false".into()]))]));
    vec![
        mk(
            "DelegatedAdministratorAccess",
            "Every delegable permission. Domain-wide settings stay with Domain Admins.",
            vec![stmt("FullDelegatedAccess", Effect::Allow, &["*"])],
        ),
        mk("ReadOnlyAccess", "See endpoints and user accounts without changing anything.", vec![stmt("ReadOnly", Effect::Allow, &["endpoint:View", "user:View"])]),
        mk(
            "HelpdeskAccess",
            "Tier 1 support: remote desktop, Help Desk chat and password resets.",
            vec![stmt(
                "Helpdesk",
                Effect::Allow,
                &["endpoint:View", "endpoint:RemoteDesktop", "endpoint:HelpDeskChat", "user:View", "user:ResetPassword"],
            )],
        ),
        mk(
            "EndpointOperatorAccess",
            "Tier 2 support: remote tools, scripts, LAPS and endpoint management, without containers.",
            vec![stmt(
                "EndpointOperator",
                Effect::Allow,
                &[
                    "endpoint:View",
                    "endpoint:RemoteDesktop",
                    "endpoint:RemoteShell",
                    "endpoint:RunActions",
                    "endpoint:RunScripts",
                    "endpoint:ReadLapsPassword",
                    "endpoint:ManageServices",
                    "endpoint:ManageSoftware",
                    "endpoint:ManageProcesses",
                ],
            )],
        ),
        mk(
            "RemoteDesktopUsers",
            "Remote desktop to endpoints, like the built-in Remote Desktop Users group.",
            vec![stmt("RemoteDesktop", Effect::Allow, &["endpoint:View", "endpoint:RemoteDesktop"])],
        ),
        mk(
            "BackgroundSessionAccess",
            "Work in a hidden background desktop without seeing the user's screen.",
            vec![stmt("BackgroundOnly", Effect::Allow, &["endpoint:View", "endpoint:BackgroundSession"])],
        ),
        mk(
            "LapsPasswordReaders",
            "Read and rotate local administrator passwords.",
            vec![stmt("Laps", Effect::Allow, &["endpoint:View", "endpoint:ReadLapsPassword"])],
        ),
        mk(
            "SoftwareManagementAccess",
            "Install and remove apps and run updates.",
            vec![stmt("Software", Effect::Allow, &["endpoint:View", "endpoint:ManageSoftware", "endpoint:RunActions"])],
        ),
        mk(
            "ContainerOperatorAccess",
            "Manage containers and read their logs.",
            vec![stmt("Containers", Effect::Allow, &["endpoint:View", "endpoint:ManageContainers"])],
        ),
        mk(
            "RequireMfaForRemoteAccess",
            "A guardrail: denies remote desktop, background sessions, shells and scripts unless the account signed in with two-factor authentication.",
            vec![deny_mfa],
        ),
    ]
}

// ------------------------------------------------------------------ matching

/// Glob match with `*` (any run of characters) and `?` (one character).
pub fn glob(pattern: &str, text: &str, ignore_case: bool) -> bool {
    let (p, t): (Vec<char>, Vec<char>) = if ignore_case {
        (pattern.to_lowercase().chars().collect(), text.to_lowercase().chars().collect())
    } else {
        (pattern.chars().collect(), text.chars().collect())
    };
    let (mut pi, mut ti, mut star, mut mark) = (0usize, 0usize, None::<usize>, 0usize);
    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star = Some(pi);
            mark = ti;
            pi += 1;
        } else if let Some(sp) = star {
            pi = sp + 1;
            mark += 1;
            ti = mark;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

fn cidr_contains(cidr: &str, ip: IpAddr) -> Option<bool> {
    let (addr, bits) = match cidr.split_once('/') {
        Some((a, b)) => (a.trim().parse::<IpAddr>().ok()?, b.trim().parse::<u8>().ok()?),
        None => {
            let a = cidr.trim().parse::<IpAddr>().ok()?;
            (a, if a.is_ipv4() { 32 } else { 128 })
        }
    };
    let ip = match (addr, ip) {
        (IpAddr::V4(_), IpAddr::V6(v6)) => v6.to_ipv4_mapped().map(IpAddr::V4).unwrap_or(IpAddr::V6(v6)),
        _ => ip,
    };
    Some(match (addr, ip) {
        (IpAddr::V4(n), IpAddr::V4(i)) => {
            if bits > 32 {
                return None;
            }
            let mask = if bits == 0 { 0 } else { u32::MAX << (32 - bits) };
            (u32::from(n) & mask) == (u32::from(i) & mask)
        }
        (IpAddr::V6(n), IpAddr::V6(i)) => {
            if bits > 128 {
                return None;
            }
            let mask = if bits == 0 { 0 } else { u128::MAX << (128 - bits) };
            (u128::from(n) & mask) == (u128::from(i) & mask)
        }
        _ => false,
    })
}

fn parse_time(s: &str) -> Option<DateTime<Utc>> {
    if let Ok(d) = DateTime::parse_from_rfc3339(s) {
        return Some(d.with_timezone(&Utc));
    }
    if let Ok(d) = chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d") {
        return d.and_hms_opt(0, 0, 0).map(|n| n.and_utc());
    }
    s.parse::<i64>().ok().and_then(|e| DateTime::from_timestamp(e, 0))
}

/// Who is asking, and how.
#[derive(Debug, Clone, Default)]
pub struct RequestContext {
    pub now: DateTime<Utc>,
    pub source_ip: Option<IpAddr>,
    pub mfa: bool,
    pub username: String,
    pub principal_tags: BTreeMap<String, String>,
    pub role_name: Option<String>,
}

/// The object an action is about.
#[derive(Debug, Clone)]
pub struct ResourceContext {
    pub kind: ResourceType,
    pub name: String,
    /// Every ODRN that names this object (its own, its OUs, groups, tags).
    pub odrns: Vec<String>,
    pub tags: BTreeMap<String, String>,
    pub os: Option<String>,
    pub online: Option<bool>,
}

impl ResourceContext {
    pub fn primary(&self) -> &str {
        self.odrns.first().map(String::as_str).unwrap_or("")
    }
}

/// Replace `${od:PrincipalName}` and `${od:PrincipalTag/key}` policy variables.
fn substitute(v: &str, ctx: &RequestContext) -> String {
    if !v.contains("${") {
        return v.to_string();
    }
    let mut out = String::new();
    let mut rest = v;
    while let Some(i) = rest.find("${") {
        out.push_str(&rest[..i]);
        let after = &rest[i + 2..];
        match after.find('}') {
            Some(j) => {
                let var = &after[..j];
                let val = if var.eq_ignore_ascii_case("od:PrincipalName") {
                    ctx.username.clone()
                } else if let Some(k) = var.strip_prefix("od:PrincipalTag/") {
                    ctx.principal_tags.get(k).cloned().unwrap_or_default()
                } else {
                    format!("${{{var}}}")
                };
                out.push_str(&val);
                rest = &after[j + 1..];
            }
            None => {
                out.push_str(&rest[i..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

fn is_resource_key(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.starts_with("od:resource")
}

/// The value(s) of a condition key; `None` when the key isn't present.
fn key_values(key: &str, ctx: &RequestContext, res: Option<&ResourceContext>) -> Option<Vec<String>> {
    let k = key.to_ascii_lowercase();
    match k.as_str() {
        "od:currenttime" => Some(vec![ctx.now.to_rfc3339()]),
        "od:sourceip" => ctx.source_ip.map(|i| vec![i.to_string()]),
        "od:multifactorauthpresent" => Some(vec![ctx.mfa.to_string()]),
        "od:principalname" | "od:username" => Some(vec![ctx.username.clone()]),
        "od:rolename" => ctx.role_name.clone().map(|r| vec![r]),
        "od:resourcetype" => res.map(|r| vec![r.kind.as_str().to_string()]),
        "od:resourcename" => res.map(|r| vec![r.name.clone()]),
        "od:resourceos" => res.and_then(|r| r.os.clone()).map(|o| vec![o]),
        "od:resourceonline" => res.and_then(|r| r.online).map(|o| vec![o.to_string()]),
        _ => {
            if let Some(t) = key.get("od:PrincipalTag/".len()..).filter(|_| k.starts_with("od:principaltag/")) {
                ctx.principal_tags.get(t).map(|v| vec![v.clone()])
            } else if let Some(t) = key.get("od:ResourceTag/".len()..).filter(|_| k.starts_with("od:resourcetag/")) {
                res.and_then(|r| r.tags.get(t)).map(|v| vec![v.clone()])
            } else {
                None
            }
        }
    }
}

fn known_key(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    CONDITION_KEYS.iter().any(|c| c.key.to_ascii_lowercase() == k)
        || (k.starts_with("od:principaltag/") && k.len() > 16)
        || (k.starts_with("od:resourcetag/") && k.len() > 15)
        || k == "od:username"
}

fn known_operator(op: &str) -> bool {
    let base = op.strip_suffix("IfExists").unwrap_or(op);
    let base = base.strip_prefix("ForAnyValue:").or_else(|| base.strip_prefix("ForAllValues:")).unwrap_or(base);
    OPERATORS.contains(&base)
}

fn negated(op: &str) -> bool {
    op.contains("Not")
}

/// Evaluate one operator/key/values triple. `None` means the answer depends
/// on a resource that isn't known yet (summary mode).
fn eval_condition(
    op: &str,
    key: &str,
    values: &[String],
    ctx: &RequestContext,
    res: Option<&ResourceContext>,
    summary: bool,
) -> Option<bool> {
    if summary && res.is_none() && is_resource_key(key) {
        return None;
    }
    let present = key_values(key, ctx, res);
    let if_exists = op.ends_with("IfExists");
    let base = op.strip_suffix("IfExists").unwrap_or(op);
    let base = base.strip_prefix("ForAnyValue:").or_else(|| base.strip_prefix("ForAllValues:")).unwrap_or(base);
    if base == "Null" {
        let want_null = values.iter().any(|v| v.eq_ignore_ascii_case("true"));
        return Some(present.is_none() == want_null);
    }
    let Some(actual) = present else {
        // AWS: a missing key fails the condition, except IfExists and negated operators.
        return Some(if_exists || negated(base));
    };
    let values: Vec<String> = values.iter().map(|v| substitute(v, ctx)).collect();
    let any = |f: &dyn Fn(&str, &str) -> bool| actual.iter().any(|a| values.iter().any(|v| f(a, v)));
    let num = |s: &str| s.parse::<f64>().ok();
    let date = |s: &str| parse_time(s);
    let cmp_num = |f: fn(f64, f64) -> bool| any(&|a, v| matches!((num(a), num(v)), (Some(x), Some(y)) if f(x, y)));
    let cmp_date = |f: fn(DateTime<Utc>, DateTime<Utc>) -> bool| any(&|a, v| matches!((date(a), date(v)), (Some(x), Some(y)) if f(x, y)));
    Some(match base {
        "StringEquals" => any(&|a, v| a == v),
        "StringNotEquals" => !any(&|a, v| a == v),
        "StringEqualsIgnoreCase" => any(&|a, v| a.eq_ignore_ascii_case(v)),
        "StringNotEqualsIgnoreCase" => !any(&|a, v| a.eq_ignore_ascii_case(v)),
        "StringLike" => any(&|a, v| glob(v, a, false)),
        "StringNotLike" => !any(&|a, v| glob(v, a, false)),
        "NumericEquals" => cmp_num(|x, y| x == y),
        "NumericNotEquals" => !cmp_num(|x, y| x == y),
        "NumericLessThan" => cmp_num(|x, y| x < y),
        "NumericLessThanEquals" => cmp_num(|x, y| x <= y),
        "NumericGreaterThan" => cmp_num(|x, y| x > y),
        "NumericGreaterThanEquals" => cmp_num(|x, y| x >= y),
        "DateEquals" => cmp_date(|x, y| x == y),
        "DateNotEquals" => !cmp_date(|x, y| x == y),
        "DateLessThan" => cmp_date(|x, y| x < y),
        "DateLessThanEquals" => cmp_date(|x, y| x <= y),
        "DateGreaterThan" => cmp_date(|x, y| x > y),
        "DateGreaterThanEquals" => cmp_date(|x, y| x >= y),
        "Bool" => any(&|a, v| a.eq_ignore_ascii_case(v)),
        "IpAddress" => any(&|a, v| a.parse::<IpAddr>().ok().and_then(|ip| cidr_contains(v, ip)).unwrap_or(false)),
        "NotIpAddress" => !any(&|a, v| a.parse::<IpAddr>().ok().and_then(|ip| cidr_contains(v, ip)).unwrap_or(false)),
        _ => false,
    })
}

/// All conditions of a statement (AND across operators and keys, OR across values).
fn eval_conditions(c: &Conditions, ctx: &RequestContext, res: Option<&ResourceContext>, summary: bool) -> Option<bool> {
    let mut unknown = false;
    for (op, keys) in c {
        for (key, vals) in keys {
            match eval_condition(op, key, &vals.0, ctx, res, summary) {
                Some(false) => return Some(false),
                None => unknown = true,
                Some(true) => {}
            }
        }
    }
    if unknown {
        None
    } else {
        Some(true)
    }
}

pub fn action_matches(st: &Statement, action: &str) -> bool {
    if !st.action.is_empty() {
        st.action.iter().any(|p| glob(p, action, true))
    } else {
        !st.not_action.iter().any(|p| glob(p, action, true))
    }
}

fn resource_matches(patterns: &[String], res: &ResourceContext, ctx: &RequestContext) -> bool {
    patterns.iter().any(|p| {
        let p = substitute(p, ctx);
        res.odrns.iter().any(|o| glob(&p, o, false))
    })
}

fn statement_resource_matches(st: &Statement, res: &ResourceContext, ctx: &RequestContext) -> bool {
    if !st.resource.is_empty() {
        resource_matches(&st.resource, res, ctx)
    } else {
        !resource_matches(&st.not_resource, res, ctx)
    }
}

/// One statement in force for a principal, with where it came from.
#[derive(Debug, Clone)]
pub struct Effective {
    pub policy_id: String,
    pub policy_name: String,
    pub index: usize,
    pub statement: Statement,
    /// From the attachment: limits where the statement applies.
    pub scope: Vec<String>,
    /// How the policy reached the principal ("user alex", "group Helpdesk", "role Tier2").
    pub via: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Decision {
    Allowed,
    ExplicitDeny,
    ImplicitDeny,
}

#[derive(Debug, Clone, Serialize)]
pub struct MatchedStatement {
    pub policy_id: String,
    pub policy_name: String,
    pub statement_index: usize,
    pub sid: Option<String>,
    pub effect: Effect,
    pub via: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Evaluation {
    pub decision: Decision,
    pub matched: Vec<MatchedStatement>,
    pub reason: String,
}

fn matched(e: &Effective) -> MatchedStatement {
    MatchedStatement {
        policy_id: e.policy_id.clone(),
        policy_name: e.policy_name.clone(),
        statement_index: e.index,
        sid: e.statement.sid.clone(),
        effect: e.statement.effect,
        via: e.via.clone(),
    }
}

fn label(e: &Effective) -> String {
    match &e.statement.sid {
        Some(s) => format!("{} (statement {s})", e.policy_name),
        None => format!("{} (statement {})", e.policy_name, e.index + 1),
    }
}

/// The full evaluation, with the statements that decided it.
pub fn evaluate(effective: &[Effective], action: &str, res: &ResourceContext, ctx: &RequestContext) -> Evaluation {
    let applies = |e: &&Effective| {
        action_matches(&e.statement, action)
            && statement_resource_matches(&e.statement, res, ctx)
            && (e.scope.is_empty() || resource_matches(&e.scope, res, ctx))
            && eval_conditions(&e.statement.condition, ctx, Some(res), false).unwrap_or(false)
    };
    let hits: Vec<&Effective> = effective.iter().filter(applies).collect();
    let denies: Vec<&Effective> = hits.iter().copied().filter(|e| e.statement.effect == Effect::Deny).collect();
    if !denies.is_empty() {
        return Evaluation {
            decision: Decision::ExplicitDeny,
            reason: format!(
                "Explicitly denied by {}. An explicit deny always wins.",
                denies.iter().map(|e| label(e)).collect::<Vec<_>>().join(", ")
            ),
            matched: denies.into_iter().map(matched).collect(),
        };
    }
    if !hits.is_empty() {
        return Evaluation {
            decision: Decision::Allowed,
            reason: format!("Allowed by {}.", hits.iter().map(|e| label(e)).collect::<Vec<_>>().join(", ")),
            matched: hits.into_iter().map(matched).collect(),
        };
    }
    Evaluation {
        decision: Decision::ImplicitDeny,
        reason: if effective.is_empty() {
            "No policies apply to this account, so everything is denied by default.".into()
        } else {
            "No statement allows this action on this resource, so it's denied by default (implicit deny).".into()
        },
        matched: vec![],
    }
}

// ------------------------------------------------------------------ directory snapshot

/// What the evaluator needs to know about the directory to name resources.
#[derive(Clone, Default)]
pub struct DirectoryView {
    ou_parent: HashMap<Uuid, Option<Uuid>>,
    ou_name: HashMap<Uuid, String>,
    /// group id -> (member users, member endpoints)
    group_members: Vec<(Uuid, HashSet<Uuid>, HashSet<Uuid>)>,
    group_name: HashMap<Uuid, String>,
    tags: TagStore,
}

impl DirectoryView {
    pub fn load(s: &AppState) -> anyhow::Result<DirectoryView> {
        let ous = s.db.list_ous()?;
        let groups = s.db.list_groups()?;
        Ok(DirectoryView::new(&ous, &groups, tags(s)))
    }

    pub fn new(ous: &[OrgUnit], groups: &[Group], tags: TagStore) -> DirectoryView {
        DirectoryView {
            ou_parent: ous.iter().map(|o| (o.id, o.parent_id)).collect(),
            ou_name: ous.iter().map(|o| (o.id, o.name.clone())).collect(),
            group_members: groups
                .iter()
                .map(|g| (g.id, g.member_ids.iter().copied().collect(), g.endpoint_ids.iter().copied().collect()))
                .collect(),
            group_name: groups.iter().map(|g| (g.id, g.name.clone())).collect(),
            tags,
        }
    }

    fn ou_odrns(&self, ou: Option<Uuid>, out: &mut Vec<String>) {
        let Some(id) = ou else { return };
        out.push(format!("odrn:ou/{id}"));
        let mut cur = Some(id);
        let mut seen = HashSet::new();
        while let Some(c) = cur {
            if !seen.insert(c) {
                break;
            }
            out.push(format!("odrn:ou/{c}/*"));
            cur = self.ou_parent.get(&c).copied().flatten();
        }
    }

    fn tags_for(&self, key: &str, out: &mut Vec<String>) -> BTreeMap<String, String> {
        let t = self.tags.get(key).cloned().unwrap_or_default();
        out.extend(t.iter().map(|(k, v)| format!("odrn:tag/{k}={v}")));
        t
    }

    pub fn endpoint(&self, e: &Endpoint) -> ResourceContext {
        let mut odrns = vec![format!("odrn:endpoint/{}", e.id)];
        self.ou_odrns(e.ou_id, &mut odrns);
        odrns.extend(self.group_members.iter().filter(|g| g.2.contains(&e.id)).map(|g| format!("odrn:group/{}", g.0)));
        let tags = self.tags_for(&format!("endpoint/{}", e.id), &mut odrns);
        let os = serde_json::to_value(e.os).ok().and_then(|v| v.as_str().map(String::from));
        ResourceContext { kind: ResourceType::Endpoint, name: e.hostname.clone(), odrns, tags, os, online: Some(e.online) }
    }

    pub fn user(&self, u: &User) -> ResourceContext {
        let mut odrns = vec![format!("odrn:user/{}", u.id)];
        self.ou_odrns(u.ou_id, &mut odrns);
        odrns.extend(self.group_members.iter().filter(|g| g.1.contains(&u.id)).map(|g| format!("odrn:group/{}", g.0)));
        let tags = self.tags_for(&format!("user/{}", u.id), &mut odrns);
        ResourceContext { kind: ResourceType::User, name: u.username.clone(), odrns, tags, os: None, online: None }
    }

    pub fn ou(&self, o: &OrgUnit) -> ResourceContext {
        let mut odrns = vec![];
        self.ou_odrns(Some(o.id), &mut odrns);
        let tags = self.tags_for(&format!("ou/{}", o.id), &mut odrns);
        ResourceContext { kind: ResourceType::Ou, name: o.name.clone(), odrns, tags, os: None, online: None }
    }

    pub fn group(&self, g: &Group) -> ResourceContext {
        let mut odrns = vec![format!("odrn:group/{}", g.id)];
        let tags = self.tags_for(&format!("group/{}", g.id), &mut odrns);
        ResourceContext { kind: ResourceType::Group, name: g.name.clone(), odrns, tags, os: None, online: None }
    }

    pub fn ou_name(&self, id: Uuid) -> Option<&str> {
        self.ou_name.get(&id).map(String::as_str)
    }
    pub fn group_name(&self, id: Uuid) -> Option<&str> {
        self.group_name.get(&id).map(String::as_str)
    }
}

// ------------------------------------------------------------------ principals

/// The statements in force for a user: policies attached to them and to
/// their groups. When a role session is given, only the role's policies.
pub fn effective_for(
    policies: &[Policy],
    attachments: &[Attachment],
    groups: &[Group],
    user: &User,
    role: Option<&IamRole>,
) -> Vec<Effective> {
    let mut out = vec![];
    let group_names: HashMap<Uuid, &str> = groups.iter().map(|g| (g.id, g.name.as_str())).collect();
    for at in attachments {
        let via = match (role, at.principal_kind) {
            (Some(r), PrincipalKind::Role) if at.principal_id == r.id => format!("role {}", r.name),
            (Some(_), _) => continue,
            (None, PrincipalKind::User) if at.principal_id == user.id => format!("user {}", user.username),
            (None, PrincipalKind::Group) if member_of(groups, user, at.principal_id) => {
                format!("group {}", group_names.get(&at.principal_id).copied().unwrap_or("?"))
            }
            _ => continue,
        };
        let Some(p) = policies.iter().find(|p| p.id == at.policy_id) else { continue };
        for (i, st) in p.document.statement.iter().enumerate() {
            out.push(Effective {
                policy_id: p.id.clone(),
                policy_name: p.name.clone(),
                index: i,
                statement: st.clone(),
                scope: at.scope.clone(),
                via: via.clone(),
            });
        }
    }
    out
}

pub fn member_of(groups: &[Group], user: &User, group: Uuid) -> bool {
    user.group_ids.contains(&group) || groups.iter().any(|g| g.id == group && g.member_ids.contains(&user.id))
}

/// Roles this user may assume.
pub fn assumable(roles: &[IamRole], groups: &[Group], user: &User) -> Vec<IamRole> {
    roles
        .iter()
        .filter(|r| {
            r.trusted.iter().any(|t| match t.kind {
                PrincipalKind::User => t.id == user.id,
                PrincipalKind::Group => member_of(groups, user, t.id),
                PrincipalKind::Role => false,
            })
        })
        .cloned()
        .collect()
}

// ------------------------------------------------------------------ summary helpers

/// Could this statement allow the action somewhere (ignoring the resource)?
pub fn could_allow(e: &Effective, action: &str, ctx: &RequestContext) -> bool {
    e.statement.effect == Effect::Allow
        && action_matches(&e.statement, action)
        && eval_conditions(&e.statement.condition, ctx, None, true).unwrap_or(true)
}

/// Does this statement deny the action everywhere, whatever the resource?
pub fn denies_everywhere(e: &Effective, action: &str, ctx: &RequestContext) -> bool {
    e.statement.effect == Effect::Deny
        && action_matches(&e.statement, action)
        && e.scope.is_empty()
        && e.statement.resource.iter().any(|r| r == "*")
        && eval_conditions(&e.statement.condition, ctx, None, true).unwrap_or(false)
}

/// Does any Allow statement reach this object (with any action)? Used to show
/// OU and group names to operators.
pub fn reaches(effective: &[Effective], res: &ResourceContext, ctx: &RequestContext) -> bool {
    effective.iter().any(|e| {
        e.statement.effect == Effect::Allow
            && statement_resource_matches(&e.statement, res, ctx)
            && (e.scope.is_empty() || resource_matches(&e.scope, res, ctx))
            && eval_conditions(&e.statement.condition, ctx, Some(res), false).unwrap_or(false)
    })
}

/// When the statement stops applying because of a `DateLessThan od:CurrentTime` condition.
pub fn expiry(doc: &PolicyDocument) -> Option<DateTime<Utc>> {
    doc.statement
        .iter()
        .filter(|s| s.effect == Effect::Allow)
        .filter_map(|s| {
            ["DateLessThan", "DateLessThanEquals"]
                .iter()
                .filter_map(|op| s.condition.get(*op))
                .filter_map(|m| m.iter().find(|(k, _)| k.eq_ignore_ascii_case("od:CurrentTime")).map(|(_, v)| v))
                .flat_map(|v| v.0.iter().filter_map(|x| parse_time(x)))
                .max()
        })
        .max()
}

// ------------------------------------------------------------------ validation

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Error,
    Warning,
    Suggestion,
}

#[derive(Debug, Clone, Serialize)]
pub struct Finding {
    pub severity: Severity,
    /// Statement index, when the finding is about one statement.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub statement: Option<usize>,
    pub message: String,
}

fn finding(severity: Severity, statement: Option<usize>, message: impl Into<String>) -> Finding {
    Finding { severity, statement, message: message.into() }
}

/// Existing objects, to flag resources that name deleted things.
pub struct Known<'a> {
    pub endpoints: &'a HashSet<Uuid>,
    pub users: &'a HashSet<Uuid>,
    pub ous: &'a HashSet<Uuid>,
    pub groups: &'a HashSet<Uuid>,
}

/// Check an ODRN pattern's syntax; returns the object it names, if any.
pub fn check_odrn(p: &str) -> Result<Option<(&'static str, Uuid)>, String> {
    if p == "*" {
        return Ok(None);
    }
    let Some(rest) = p.strip_prefix("odrn:") else {
        return Err(format!("\"{p}\" isn't a resource name. Use * or odrn:<type>/<id>, such as odrn:ou/<id>/*."));
    };
    if rest == "*" {
        return Ok(None);
    }
    let (kind, tail) = rest.split_once('/').ok_or_else(|| format!("\"{p}\" needs a type and id, such as odrn:endpoint/<id>"))?;
    let kind: &'static str = match kind {
        "endpoint" => "endpoint",
        "user" => "user",
        "ou" => "ou",
        "group" => "group",
        "tag" => {
            if !tail.contains('=') && tail != "*" {
                return Err(format!("\"{p}\": a tag resource looks like odrn:tag/<key>=<value>"));
            }
            return Ok(None);
        }
        "*" => return Ok(None),
        other => return Err(format!("\"{p}\": unknown resource type \"{other}\" (use endpoint, user, ou, group or tag)")),
    };
    let id = tail.strip_suffix("/*").unwrap_or(tail);
    if id.contains('*') || id.contains('?') || id.contains("${") {
        return Ok(None);
    }
    if tail.ends_with("/*") && kind != "ou" {
        return Err(format!("\"{p}\": only OUs have a subtree (/*)"));
    }
    Uuid::parse_str(id).map(|u| Some((kind, u))).map_err(|_| format!("\"{p}\": \"{id}\" isn't a valid id"))
}

pub fn validate(doc: &PolicyDocument, known: Option<&Known>) -> Vec<Finding> {
    let mut out = vec![];
    if doc.version != POLICY_VERSION {
        out.push(finding(Severity::Warning, None, format!("Version should be \"{POLICY_VERSION}\"")));
    }
    if doc.statement.is_empty() {
        out.push(finding(Severity::Error, None, "A policy needs at least one statement"));
    }
    if doc.statement.len() > 100 {
        out.push(finding(Severity::Error, None, "A policy can have at most 100 statements"));
    }
    let mut sids = HashSet::new();
    for (i, st) in doc.statement.iter().enumerate() {
        let at = Some(i);
        if let Some(sid) = &st.sid {
            if !sid.chars().all(|c| c.is_ascii_alphanumeric()) {
                out.push(finding(Severity::Warning, at, format!("Sid \"{sid}\" should use only letters and digits")));
            }
            if !sids.insert(sid.clone()) {
                out.push(finding(Severity::Error, at, format!("Sid \"{sid}\" is used twice")));
            }
        }
        match (st.action.is_empty(), st.not_action.is_empty()) {
            (true, true) => out.push(finding(Severity::Error, at, "Add an Action (or NotAction)")),
            (false, false) => out.push(finding(Severity::Error, at, "Use Action or NotAction, not both")),
            _ => {}
        }
        match (st.resource.is_empty(), st.not_resource.is_empty()) {
            (true, true) => out.push(finding(Severity::Error, at, "Add a Resource (or NotResource)")),
            (false, false) => out.push(finding(Severity::Error, at, "Use Resource or NotResource, not both")),
            _ => {}
        }
        for act in st.action.iter().chain(&st.not_action) {
            if !ACTIONS.iter().any(|x| glob(act, x.action, true)) {
                out.push(finding(Severity::Error, at, format!("\"{act}\" matches no OpenDirectory action")));
            }
        }
        for r in st.resource.iter().chain(&st.not_resource) {
            match check_odrn(r) {
                Err(e) => out.push(finding(Severity::Error, at, e)),
                Ok(Some((kind, id))) => {
                    if let Some(k) = known {
                        let exists = match kind {
                            "endpoint" => k.endpoints.contains(&id),
                            "user" => k.users.contains(&id),
                            "ou" => k.ous.contains(&id),
                            _ => k.groups.contains(&id),
                        };
                        if !exists {
                            out.push(finding(Severity::Warning, at, format!("{r} names a {kind} that no longer exists")));
                        }
                    }
                }
                Ok(None) => {}
            }
        }
        for (op, keys) in &st.condition {
            if !known_operator(op) {
                out.push(finding(Severity::Error, at, format!("Unknown condition operator \"{op}\"")));
                continue;
            }
            let base = op.strip_suffix("IfExists").unwrap_or(op);
            for (key, vals) in keys {
                if !known_key(key) {
                    out.push(finding(Severity::Error, at, format!("Unknown condition key \"{key}\"")));
                }
                if vals.0.is_empty() {
                    out.push(finding(Severity::Error, at, format!("{op} {key} has no values")));
                }
                for v in &vals.0 {
                    if base.starts_with("Date") && !v.contains("${") && parse_time(v).is_none() {
                        out.push(finding(Severity::Error, at, format!("\"{v}\" isn't a date (use 2026-12-31T17:00:00Z)")));
                    }
                    if base.contains("IpAddress") && cidr_contains(v, IpAddr::from([0, 0, 0, 0])).is_none() {
                        out.push(finding(Severity::Error, at, format!("\"{v}\" isn't an IP address or CIDR range")));
                    }
                    if (base == "Bool" || base == "Null") && !(v.eq_ignore_ascii_case("true") || v.eq_ignore_ascii_case("false")) {
                        out.push(finding(Severity::Error, at, format!("{op} takes true or false, not \"{v}\"")));
                    }
                    if base.starts_with("Numeric") && v.parse::<f64>().is_err() {
                        out.push(finding(Severity::Error, at, format!("\"{v}\" isn't a number")));
                    }
                }
            }
        }
        if st.effect == Effect::Allow {
            let all_actions = st.action.iter().any(|a| a == "*");
            let all_res = st.resource.iter().any(|r| r == "*" || r == "odrn:*");
            if all_actions && all_res && st.condition.is_empty() {
                out.push(finding(
                    Severity::Warning,
                    at,
                    "Grants every delegable action on every resource. Attach it with a scope, or name resources.",
                ));
            } else if all_res {
                out.push(finding(
                    Severity::Suggestion,
                    at,
                    "Resource is *. Attach this policy with a scope, or name OUs, groups, endpoints or tags to follow least privilege.",
                ));
            }
            if !st.not_action.is_empty() {
                out.push(finding(Severity::Warning, at, "Allow with NotAction grants every other action, including ones added later"));
            }
            if !st.not_resource.is_empty() {
                out.push(finding(Severity::Warning, at, "Allow with NotResource grants access to everything else"));
            }
        }
    }
    out
}

// ------------------------------------------------------------------ tests

#[cfg(test)]
mod tests {
    use super::*;

    fn doc(j: Value) -> PolicyDocument {
        serde_json::from_value(j).unwrap()
    }

    fn ctx() -> RequestContext {
        RequestContext {
            now: parse_time("2026-11-28T12:00:00Z").unwrap(),
            source_ip: Some("10.0.0.5".parse().unwrap()),
            mfa: false,
            username: "alex".into(),
            principal_tags: BTreeMap::from([("dept".into(), "sales".into())]),
            role_name: None,
        }
    }

    fn res(odrns: &[&str], tags: &[(&str, &str)]) -> ResourceContext {
        ResourceContext {
            kind: ResourceType::Endpoint,
            name: "PC-01".into(),
            odrns: odrns.iter().map(|s| s.to_string()).chain(tags.iter().map(|(k, v)| format!("odrn:tag/{k}={v}"))).collect(),
            tags: tags.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
            os: Some("windows".into()),
            online: Some(true),
        }
    }

    fn eff(d: &PolicyDocument, scope: &[&str]) -> Vec<Effective> {
        d.statement
            .iter()
            .enumerate()
            .map(|(i, s)| Effective {
                policy_id: "p".into(),
                policy_name: "P".into(),
                index: i,
                statement: s.clone(),
                scope: scope.iter().map(|s| s.to_string()).collect(),
                via: "user alex".into(),
            })
            .collect()
    }

    #[test]
    fn glob_works() {
        assert!(glob("endpoint:*", "endpoint:View", false));
        assert!(glob("ENDPOINT:manage*", "endpoint:ManageServices", true));
        assert!(!glob("endpoint:Manage*", "endpoint:View", true));
        assert!(glob("odrn:ou/abc/*", "odrn:ou/abc/*", false));
        assert!(glob("a?c", "abc", false));
        assert!(!glob("a?c", "abbc", false));
        assert!(glob("*", "", false));
    }

    #[test]
    fn cidr() {
        assert_eq!(cidr_contains("10.0.0.0/8", "10.1.2.3".parse().unwrap()), Some(true));
        assert_eq!(cidr_contains("192.168.1.0/24", "10.1.2.3".parse().unwrap()), Some(false));
        assert_eq!(cidr_contains("::1", "::1".parse().unwrap()), Some(true));
        assert_eq!(cidr_contains("10.0.0.0/8", "::ffff:10.0.0.1".parse().unwrap()), Some(true));
        assert_eq!(cidr_contains("nope", "::1".parse().unwrap()), None);
    }

    #[test]
    fn default_deny_allow_and_explicit_deny() {
        let r = res(&["odrn:endpoint/1", "odrn:ou/sales", "odrn:ou/sales/*"], &[("env", "prod")]);
        assert_eq!(evaluate(&[], "endpoint:View", &r, &ctx()).decision, Decision::ImplicitDeny);

        let d = doc(serde_json::json!({
            "Version": POLICY_VERSION,
            "Statement": [
                {"Effect": "Allow", "Action": "endpoint:*", "Resource": "odrn:ou/sales/*"},
                {"Sid": "NoShellOnProd", "Effect": "Deny", "Action": ["endpoint:RemoteShell"], "Resource": "odrn:tag/env=prod"}
            ]
        }));
        let e = eff(&d, &[]);
        assert_eq!(evaluate(&e, "endpoint:View", &r, &ctx()).decision, Decision::Allowed);
        let ev = evaluate(&e, "endpoint:RemoteShell", &r, &ctx());
        assert_eq!(ev.decision, Decision::ExplicitDeny);
        assert_eq!(ev.matched[0].sid.as_deref(), Some("NoShellOnProd"));
        assert_eq!(evaluate(&e, "user:View", &r, &ctx()).decision, Decision::ImplicitDeny);
        let other = res(&["odrn:endpoint/2", "odrn:ou/hr", "odrn:ou/hr/*"], &[]);
        assert_eq!(evaluate(&e, "endpoint:View", &other, &ctx()).decision, Decision::ImplicitDeny);
    }

    #[test]
    fn attachment_scope_limits_policy() {
        let d = doc(serde_json::json!({"Statement": {"Effect": "Allow", "Action": "*", "Resource": "*"}}));
        let e = eff(&d, &["odrn:ou/sales/*"]);
        let inside = res(&["odrn:endpoint/1", "odrn:ou/sales/*"], &[]);
        let outside = res(&["odrn:endpoint/2", "odrn:ou/hr/*"], &[]);
        assert_eq!(evaluate(&e, "endpoint:View", &inside, &ctx()).decision, Decision::Allowed);
        assert_eq!(evaluate(&e, "endpoint:View", &outside, &ctx()).decision, Decision::ImplicitDeny);
    }

    #[test]
    fn conditions() {
        let r = res(&["odrn:endpoint/1"], &[("dept", "sales")]);
        let mk = |c: Value| {
            eff(&doc(serde_json::json!({"Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*", "Condition": c}]})), &[])
        };
        let ok = |c: Value| evaluate(&mk(c), "endpoint:View", &r, &ctx()).decision == Decision::Allowed;
        assert!(ok(serde_json::json!({"DateLessThan": {"od:CurrentTime": "2026-12-01T00:00:00Z"}})));
        assert!(!ok(serde_json::json!({"DateLessThan": {"od:CurrentTime": "2026-11-01"}})));
        assert!(ok(serde_json::json!({"IpAddress": {"od:SourceIp": ["192.168.0.0/16", "10.0.0.0/8"]}})));
        assert!(!ok(serde_json::json!({"NotIpAddress": {"od:SourceIp": "10.0.0.0/8"}})));
        assert!(!ok(serde_json::json!({"Bool": {"od:MultiFactorAuthPresent": true}})));
        assert!(ok(serde_json::json!({"StringEquals": {"od:ResourceOs": ["linux", "windows"]}})));
        assert!(ok(serde_json::json!({"StringEquals": {"od:ResourceTag/dept": "${od:PrincipalTag/dept}"}})));
        assert!(!ok(serde_json::json!({"StringEquals": {"od:ResourceTag/missing": "x"}})));
        assert!(ok(serde_json::json!({"StringEqualsIfExists": {"od:ResourceTag/missing": "x"}})));
        assert!(ok(serde_json::json!({"Null": {"od:ResourceTag/missing": true}})));
        assert!(ok(serde_json::json!({"StringLike": {"od:ResourceName": "PC-*"}})));
        assert!(ok(serde_json::json!({"Bool": {"od:ResourceOnline": "true"}})));
    }

    #[test]
    fn mfa_guardrail_denies() {
        let p = managed_policies().into_iter().find(|p| p.name == "RequireMfaForRemoteAccess").unwrap();
        let mut e = eff(&p.document, &[]);
        e.extend(eff(&doc(serde_json::json!({"Statement": {"Effect": "Allow", "Action": "*", "Resource": "*"}})), &[]));
        let r = res(&["odrn:endpoint/1"], &[]);
        assert_eq!(evaluate(&e, "endpoint:RemoteDesktop", &r, &ctx()).decision, Decision::ExplicitDeny);
        assert_eq!(evaluate(&e, "endpoint:View", &r, &ctx()).decision, Decision::Allowed);
        let mut c = ctx();
        c.mfa = true;
        assert_eq!(evaluate(&e, "endpoint:RemoteDesktop", &r, &c).decision, Decision::Allowed);
    }

    #[test]
    fn not_action_and_not_resource() {
        let d =
            doc(serde_json::json!({"Statement": [{"Effect": "Allow", "NotAction": "endpoint:Manage*", "NotResource": "odrn:ou/hr/*"}]}));
        let e = eff(&d, &[]);
        let r = res(&["odrn:endpoint/1", "odrn:ou/it/*"], &[]);
        assert_eq!(evaluate(&e, "endpoint:View", &r, &ctx()).decision, Decision::Allowed);
        assert_eq!(evaluate(&e, "endpoint:ManageServices", &r, &ctx()).decision, Decision::ImplicitDeny);
        let hr = res(&["odrn:endpoint/2", "odrn:ou/hr/*"], &[]);
        assert_eq!(evaluate(&e, "endpoint:View", &hr, &ctx()).decision, Decision::ImplicitDeny);
    }

    #[test]
    fn validation() {
        let bad = doc(serde_json::json!({"Version": "1", "Statement": [
            {"Sid": "A", "Effect": "Allow", "Action": "endpoint:Fly", "Resource": "odrn:printer/1"},
            {"Sid": "A", "Effect": "Allow", "Action": "*", "Resource": "odrn:ou/not-a-uuid",
             "Condition": {"DateLessThan": {"od:CurrentTime": "soon"}, "Bogus": {"od:SourceIp": "1.2.3.4"}, "IpAddress": {"od:SourceIp": "x"}}}
        ]}));
        let f = validate(&bad, None);
        let errors: Vec<&str> = f.iter().filter(|x| matches!(x.severity, Severity::Error)).map(|x| x.message.as_str()).collect();
        assert!(errors.iter().any(|m| m.contains("endpoint:Fly")), "{errors:?}");
        assert!(errors.iter().any(|m| m.contains("printer")));
        assert!(errors.iter().any(|m| m.contains("used twice")));
        assert!(errors.iter().any(|m| m.contains("not-a-uuid")));
        assert!(errors.iter().any(|m| m.contains("soon")));
        assert!(errors.iter().any(|m| m.contains("Bogus")));
        assert!(errors.iter().any(|m| m.contains("\"x\"")));
        for p in managed_policies() {
            let f = validate(&p.document, None);
            assert!(!f.iter().any(|x| matches!(x.severity, Severity::Error)), "{}: {f:?}", p.name);
        }
    }

    #[test]
    fn parses_single_statement_and_scalar_values() {
        let d = doc(
            serde_json::json!({"Statement": {"Effect": "Deny", "Action": "*", "Resource": "*", "Condition": {"Bool": {"od:MultiFactorAuthPresent": false}}}}),
        );
        assert_eq!(d.version, POLICY_VERSION);
        assert_eq!(d.statement[0].condition["Bool"]["od:MultiFactorAuthPresent"].0, vec!["false"]);
        let out = serde_json::to_value(&d).unwrap();
        assert_eq!(out["Statement"][0]["Action"], serde_json::json!(["*"]));
    }

    #[test]
    fn expiry_is_read_from_conditions() {
        let d = doc(
            serde_json::json!({"Statement": {"Effect": "Allow", "Action": "*", "Resource": "*", "Condition": {"DateLessThan": {"od:CurrentTime": "2026-12-01T00:00:00Z"}}}}),
        );
        assert_eq!(expiry(&d), parse_time("2026-12-01T00:00:00Z"));
    }
}
