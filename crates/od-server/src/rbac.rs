//! Delegated administration, like AD's Delegation of Control Wizard, on top
//! of IAM-style policies (see `crate::iam`).
//!
//! A Domain Admin creates **delegations**. Each one grants a *trustee* (a user
//! or a security group) a set of *permissions* over a *scope* (specific
//! endpoints, OUs with or without their child OUs, or security groups), and
//! can expire, which makes it a time-limited (temporary) admin account.
//! Since 0.15 a delegation is stored as a customer-managed policy attached
//! to the trustee; delegations saved by older versions are migrated on first
//! use. Access checks evaluate every policy that applies (explicit deny wins,
//! everything else is denied by default).
//!
//! A delegated operator can sign in to the Admin Center, but every API answer
//! is filtered to their scope: endpoints, users, OUs and groups outside it
//! don't exist as far as they can tell (404, never 403, so names don't leak).
//! Everything that isn't explicitly delegable stays Domain Admins only.

use std::collections::{BTreeMap, HashSet};
use std::net::IpAddr;
use std::sync::Mutex;

use chrono::{DateTime, Utc};
use od_core::{Endpoint, Group, OrgUnit, Role, User};

use crate::iam::{self, Attachment, DirectoryView, Effective, IamRole, Policy, PrincipalKind, RequestContext, RoleSession, WizardOrigin};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;

const META_KEY: &str = "delegations";

/// What a delegation allows inside its scope.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    /// See the endpoints, their inventory, compliance and job history.
    ViewEndpoints,
    /// Open a remote desktop session (VNC, RDP or the low-latency stream).
    RemoteDesktop,
    /// Background mode: a separate, hidden desktop session that the
    /// signed-in user doesn't see. Doesn't include seeing their screen.
    BackgroundSession,
    /// Open an interactive remote shell.
    RemoteShell,
    /// Refresh inventory, restart the agent, scan or install updates, message the user.
    EndpointActions,
    /// Run ad-hoc scripts and Script Library scripts on endpoints in scope.
    RunScripts,
    /// Read and rotate the LAPS password.
    ReadLaps,
    /// Chat with the signed-in user through Help Desk.
    HelpDesk,
    /// See user accounts in scope.
    ViewUsers,
    /// Reset passwords of accounts in scope (never Domain Admins).
    ResetPasswords,
    /// Start, stop, restart and set the startup type of services.
    ManageServices,
    /// Install, update or remove apps (winget, apt, dnf, brew and so on).
    ManageSoftware,
    /// End processes.
    ManageProcesses,
    /// Container and image actions, and reading container logs.
    ManageContainers,
    /// See and download the packets saved with security alerts.
    CapturePackets,
}

impl Permission {
    pub const ALL: [Permission; 15] = [
        Permission::ViewEndpoints,
        Permission::RemoteDesktop,
        Permission::BackgroundSession,
        Permission::RemoteShell,
        Permission::EndpointActions,
        Permission::RunScripts,
        Permission::ReadLaps,
        Permission::HelpDesk,
        Permission::ViewUsers,
        Permission::ResetPasswords,
        Permission::ManageServices,
        Permission::ManageSoftware,
        Permission::ManageProcesses,
        Permission::ManageContainers,
        Permission::CapturePackets,
    ];
    pub fn is_endpoint(self) -> bool {
        !matches!(self, Permission::ViewUsers | Permission::ResetPasswords)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrusteeKind {
    User,
    Group,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScopeKind {
    Endpoint,
    Ou,
    Group,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScopeItem {
    pub kind: ScopeKind,
    pub id: Uuid,
    /// For OUs: also everything in child OUs (inheritance). Defaults to on.
    #[serde(default = "yes")]
    pub include_children: bool,
}
fn yes() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Delegation {
    pub id: Uuid,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub trustee_kind: TrusteeKind,
    pub trustee_id: Uuid,
    pub scope: Vec<ScopeItem>,
    pub permissions: Vec<Permission>,
    /// Access ends at this time (temporary admin). `None` never expires.
    #[serde(default)]
    pub expires_at: Option<DateTime<Utc>>,
    #[serde(default = "yes")]
    pub enabled: bool,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
}

impl Delegation {
    pub fn active(&self, now: DateTime<Utc>) -> bool {
        self.enabled && !matches!(self.expires_at, Some(t) if t <= now)
    }
}

// ------------------------------------------------------------------ delegations as policies

/// The policy document a delegation stands for.
pub fn delegation_document(d: &Delegation) -> iam::PolicyDocument {
    let mut condition = BTreeMap::new();
    if let Some(t) = d.expires_at {
        condition.insert(
            "DateLessThan".to_string(),
            BTreeMap::from([("od:CurrentTime".to_string(), iam::ConditionValues(vec![t.to_rfc3339()]))]),
        );
    }
    let resource = d
        .scope
        .iter()
        .map(|i| match i.kind {
            ScopeKind::Endpoint => format!("odrn:endpoint/{}", i.id),
            ScopeKind::Ou if i.include_children => format!("odrn:ou/{}/*", i.id),
            ScopeKind::Ou => format!("odrn:ou/{}", i.id),
            ScopeKind::Group => format!("odrn:group/{}", i.id),
        })
        .collect();
    iam::PolicyDocument {
        version: iam::POLICY_VERSION.into(),
        statement: vec![iam::Statement {
            sid: Some("DelegatedControl".into()),
            effect: iam::Effect::Allow,
            action: d.permissions.iter().map(|p| iam::action_of(*p).to_string()).collect(),
            not_action: vec![],
            resource,
            not_resource: vec![],
            condition,
        }],
    }
}

fn principal(kind: TrusteeKind) -> PrincipalKind {
    match kind {
        TrusteeKind::User => PrincipalKind::User,
        TrusteeKind::Group => PrincipalKind::Group,
    }
}

fn to_delegation(p: &Policy) -> Option<Delegation> {
    let o = p.delegation.as_ref()?;
    Some(Delegation {
        id: Uuid::parse_str(&p.id).ok()?,
        name: p.name.clone(),
        description: p.description.clone(),
        trustee_kind: o.trustee_kind,
        trustee_id: o.trustee_id,
        scope: o.scope.clone(),
        permissions: o.permissions.clone(),
        expires_at: o.expires_at,
        enabled: o.enabled,
        created_by: p.created_by.clone(),
        created_at: p.created_at,
    })
}

/// Write delegations into policies and attachments. Delegations not in `all`
/// that came from the wizard are removed with their attachments.
fn write_delegations(s: &AppState, all: &[Delegation], mut policies: Vec<Policy>, mut atts: Vec<Attachment>) -> anyhow::Result<()> {
    let now = Utc::now();
    let keep: HashSet<String> = all.iter().map(|d| d.id.to_string()).collect();
    let gone: HashSet<String> = policies.iter().filter(|p| p.delegation.is_some() && !keep.contains(&p.id)).map(|p| p.id.clone()).collect();
    policies.retain(|p| !gone.contains(&p.id));
    atts.retain(|a| !gone.contains(&a.policy_id));
    for d in all {
        let id = d.id.to_string();
        let origin = WizardOrigin {
            trustee_kind: d.trustee_kind,
            trustee_id: d.trustee_id,
            scope: d.scope.clone(),
            permissions: d.permissions.clone(),
            expires_at: d.expires_at,
            enabled: d.enabled,
        };
        let old = policies.iter().position(|p| p.id == id);
        // The wizard owns the attachment to its trustee; other attachments made in IAM stay.
        if let Some(o) = old.and_then(|i| policies[i].delegation.clone()) {
            atts.retain(|a| !(a.policy_id == id && a.principal_kind == principal(o.trustee_kind) && a.principal_id == o.trustee_id));
        }
        let doc = delegation_document(d);
        match old {
            Some(i) => {
                let p = &mut policies[i];
                p.name = d.name.clone();
                p.description = d.description.clone();
                p.document = doc;
                p.delegation = Some(origin);
                p.updated_at = now;
            }
            None => policies.push(Policy {
                id: id.clone(),
                name: d.name.clone(),
                description: d.description.clone(),
                managed: false,
                document: doc,
                delegation: Some(origin),
                created_by: d.created_by.clone(),
                created_at: d.created_at,
                updated_at: now,
            }),
        }
        if d.enabled {
            atts.retain(|a| !(a.policy_id == id && a.principal_kind == principal(d.trustee_kind) && a.principal_id == d.trustee_id));
            atts.push(Attachment {
                id: Uuid::new_v4(),
                policy_id: id,
                principal_kind: principal(d.trustee_kind),
                principal_id: d.trustee_id,
                scope: vec![],
                created_by: d.created_by.clone(),
                created_at: now,
            });
        }
    }
    iam::save_customer_policies(s, &policies)?;
    iam::save_attachments(s, &atts)
}

static MIGRATION: Mutex<()> = Mutex::new(());

/// Move delegations saved by older versions (the `delegations` meta key)
/// into policies. Runs once; the original JSON is kept in `delegations_migrated`.
pub fn migrate_legacy(s: &AppState) {
    let pending = |s: &AppState| s.db.meta_get(META_KEY).ok().flatten().filter(|r| r.trim() != "[]" && !r.trim().is_empty());
    if pending(s).is_none() {
        return;
    }
    let _g = MIGRATION.lock().unwrap_or_else(|e| e.into_inner());
    let Some(raw) = pending(s) else { return };
    let legacy: Vec<Delegation> = serde_json::from_str(&raw).unwrap_or_default();
    let policies = iam::raw_customer_policies(s);
    let atts = iam::raw_attachments(s);
    let mut all: Vec<Delegation> = policies.iter().filter_map(to_delegation).collect();
    let n = legacy.len();
    for d in legacy {
        if !all.iter().any(|x| x.id == d.id) {
            all.push(d);
        }
    }
    if write_delegations(s, &all, policies, atts).is_ok() {
        let _ = s.db.meta_set("delegations_migrated", &raw);
        let _ = s.db.meta_set(META_KEY, "[]");
        s.db.audit("OpenDirectory", "iam.migrate", "Delegation of Control", &format!("Converted {n} delegation(s) to access policies"));
    }
}

/// Delegations made with the Delegation of Control wizard.
pub fn load(s: &AppState) -> Vec<Delegation> {
    iam::customer_policies(s).iter().filter_map(to_delegation).collect()
}

pub fn save(s: &AppState, all: &[Delegation]) -> anyhow::Result<()> {
    write_delegations(s, all, iam::customer_policies(s), iam::attachments(s))
}

/// The delegations that apply to a user right now.
pub fn for_user(s: &AppState, user: &User) -> Vec<Delegation> {
    let now = Utc::now();
    load(s)
        .into_iter()
        .filter(|d| d.active(now))
        .filter(|d| match d.trustee_kind {
            TrusteeKind::User => d.trustee_id == user.id,
            TrusteeKind::Group => user.group_ids.contains(&d.trustee_id),
        })
        .collect()
}

// ------------------------------------------------------------------ access

/// What a signed-in console account may do. Domain Admins can do everything.
#[derive(Clone)]
pub struct Access {
    pub domain_admin: bool,
    effective: Vec<Effective>,
    view: DirectoryView,
    ctx: RequestContext,
    /// Roles this account may switch to.
    pub assumable_roles: Vec<IamRole>,
    /// The role this console session has assumed, if any.
    pub assumed_role: Option<(IamRole, RoleSession)>,
}

impl Access {
    pub fn full() -> Access {
        Access {
            domain_admin: true,
            effective: vec![],
            view: DirectoryView::default(),
            ctx: RequestContext { now: Utc::now(), ..Default::default() },
            assumable_roles: vec![],
            assumed_role: None,
        }
    }

    pub fn resolve(s: &AppState, user: &User) -> anyhow::Result<Access> {
        Access::resolve_for(s, user, None, None)
    }

    /// Resolve for a console session: `token_hash` picks up an assumed role,
    /// `source_ip` feeds the `od:SourceIp` condition key.
    pub fn resolve_for(s: &AppState, user: &User, token_hash: Option<&str>, source_ip: Option<IpAddr>) -> anyhow::Result<Access> {
        if user.role == Role::Admin {
            return Ok(Access::full());
        }
        let groups = s.db.list_groups()?;
        let roles = iam::roles(s);
        let assumable_roles = iam::assumable(&roles, &groups, user);
        let assumed_role = token_hash
            .and_then(|t| iam::active_role_session(s, t))
            .and_then(|rs| assumable_roles.iter().find(|r| r.id == rs.role_id).cloned().map(|r| (r, rs)));
        let policies = iam::all_policies(s);
        let atts = iam::attachments(s);
        let effective = iam::effective_for(&policies, &atts, &groups, user, assumed_role.as_ref().map(|r| &r.0));
        let view = DirectoryView::load(s)?;
        let principal_tags = iam::tags(s).get(&format!("user/{}", user.id)).cloned().unwrap_or_default();
        let ctx = RequestContext {
            now: Utc::now(),
            source_ip,
            mfa: crate::api::mfa::enabled(s, user.id),
            username: user.username.clone(),
            principal_tags,
            role_name: assumed_role.as_ref().map(|r| r.0.name.clone()),
        };
        Ok(Access { domain_admin: false, effective, view, ctx, assumable_roles, assumed_role })
    }

    /// Signed in, but nothing allowed and no role to switch to: can't use the console.
    pub fn is_empty(&self) -> bool {
        !self.domain_admin && !self.effective.iter().any(|e| e.statement.effect == iam::Effect::Allow) && self.assumable_roles.is_empty()
    }

    /// The statements in force, with where each came from.
    pub fn effective(&self) -> &[Effective] {
        &self.effective
    }

    pub fn endpoint(&self, e: &Endpoint, p: Permission) -> bool {
        self.domain_admin
            || iam::evaluate(&self.effective, iam::action_of(p), &self.view.endpoint(e), &self.ctx).decision == iam::Decision::Allowed
    }

    /// A user account in scope. Domain Admins are never in a delegated scope
    /// (like AdminSDHolder protecting privileged accounts in AD).
    pub fn user(&self, u: &User, p: Permission) -> bool {
        if self.domain_admin {
            return true;
        }
        if u.role == Role::Admin {
            return false;
        }
        iam::evaluate(&self.effective, iam::action_of(p), &self.view.user(u), &self.ctx).decision == iam::Decision::Allowed
    }

    /// OUs the operator may see (to show names and the tree they manage).
    pub fn ou(&self, ou: &OrgUnit) -> bool {
        self.domain_admin || iam::reaches(&self.effective, &self.view.ou(ou), &self.ctx)
    }

    pub fn group(&self, gr: &Group) -> bool {
        self.domain_admin || iam::reaches(&self.effective, &self.view.group(gr), &self.ctx)
    }

    /// Every permission held anywhere, for the UI to decide what to show.
    pub fn permissions(&self) -> Vec<Permission> {
        if self.domain_admin {
            return Permission::ALL.to_vec();
        }
        Permission::ALL.iter().copied().filter(|p| self.has_any(*p)).collect()
    }

    pub fn has_any(&self, p: Permission) -> bool {
        if self.domain_admin {
            return true;
        }
        let a = iam::action_of(p);
        self.effective.iter().any(|e| iam::could_allow(e, a, &self.ctx))
            && !self.effective.iter().any(|e| iam::denies_everywhere(e, a, &self.ctx))
    }

    /// Any endpoint-related permission implies seeing that endpoint.
    pub fn sees_endpoint(&self, e: &Endpoint) -> bool {
        self.domain_admin || Permission::ALL.iter().filter(|p| p.is_endpoint()).any(|p| self.endpoint(e, *p))
    }

    pub fn sees_user(&self, u: &User) -> bool {
        self.user(u, Permission::ViewUsers) || self.user(u, Permission::ResetPasswords)
    }
}
