//! Identity and access management API: policies, attachments, roles,
//! resource tags, the policy simulator and Access Analyzer. See `crate::iam`.

use std::collections::{BTreeMap, HashSet};
use std::net::IpAddr;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{Duration, Utc};
use od_core::Role;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::auth::{Admin, Operator};
use crate::error::{ApiError, ApiResult};
use crate::iam::{
    self, Attachment, Decision, Effective, Finding, IamRole, Known, Policy, PolicyDocument, PrincipalKind, RequestContext, ResourceContext,
    RoleSession, Severity, TrustedPrincipal,
};
use crate::AppState;

// ------------------------------------------------------------------ catalog

pub async fn catalog(_admin: Admin) -> Json<Value> {
    Json(json!({
        "version": iam::POLICY_VERSION,
        "actions": iam::ACTIONS,
        "condition_keys": iam::CONDITION_KEYS,
        "operators": iam::OPERATORS,
        "resource_types": [
            {"type": "endpoint", "pattern": "odrn:endpoint/<id>"},
            {"type": "user", "pattern": "odrn:user/<id>"},
            {"type": "ou", "pattern": "odrn:ou/<id>", "subtree": "odrn:ou/<id>/*"},
            {"type": "group", "pattern": "odrn:group/<id>"},
            {"type": "tag", "pattern": "odrn:tag/<key>=<value>"},
        ],
    }))
}

// ------------------------------------------------------------------ policies

#[derive(Serialize)]
pub struct PolicyView {
    #[serde(flatten)]
    policy: Policy,
    attachments: Vec<Attachment>,
}

fn view(p: Policy, atts: &[Attachment]) -> PolicyView {
    let attachments = atts.iter().filter(|a| a.policy_id == p.id).cloned().collect();
    PolicyView { policy: p, attachments }
}

pub async fn list_policies(State(s): State<AppState>, _admin: Admin) -> ApiResult<Json<Vec<PolicyView>>> {
    let atts = iam::attachments(&s);
    Ok(Json(iam::all_policies(&s).into_iter().map(|p| view(p, &atts)).collect()))
}

pub async fn get_policy(State(s): State<AppState>, _admin: Admin, Path(id): Path<String>) -> ApiResult<Json<PolicyView>> {
    let atts = iam::attachments(&s);
    let p = iam::all_policies(&s).into_iter().find(|p| p.id == id).ok_or_else(|| ApiError::not_found("Policy"))?;
    Ok(Json(view(p, &atts)))
}

#[derive(Deserialize)]
pub struct PolicyInput {
    name: String,
    #[serde(default)]
    description: String,
    document: Value,
}

/// Ids of existing endpoints, users, OUs and groups.
type IdSets = (HashSet<Uuid>, HashSet<Uuid>, HashSet<Uuid>, HashSet<Uuid>);

fn known_sets(s: &AppState) -> ApiResult<IdSets> {
    Ok((
        s.db.list_endpoints()?.iter().map(|e| e.id).collect(),
        s.db.list_users()?.iter().map(|u| u.id).collect(),
        s.db.list_ous()?.iter().map(|o| o.id).collect(),
        s.db.list_groups()?.iter().map(|g| g.id).collect(),
    ))
}

fn parse_document(v: Value) -> Result<PolicyDocument, String> {
    if v.to_string().len() > 20_000 {
        return Err("A policy document can be at most 20,000 characters".into());
    }
    serde_json::from_value::<PolicyDocument>(v).map_err(|e| format!("The policy document isn't valid: {e}"))
}

fn check_doc(s: &AppState, v: Value) -> ApiResult<PolicyDocument> {
    let doc = parse_document(v).map_err(ApiError::bad_request)?;
    let (e, u, o, g) = known_sets(s)?;
    let known = Known { endpoints: &e, users: &u, ous: &o, groups: &g };
    let errors: Vec<String> =
        iam::validate(&doc, Some(&known)).into_iter().filter(|f| matches!(f.severity, Severity::Error)).map(|f| f.message).collect();
    if !errors.is_empty() {
        return Err(ApiError::bad_request(errors.join(". ")));
    }
    Ok(doc)
}

fn check_name(s: &AppState, name: &str, except: Option<&str>) -> ApiResult<String> {
    let name = name.trim();
    if name.is_empty() || name.len() > 128 {
        return Err(ApiError::bad_request("Give the policy a name (up to 128 characters)"));
    }
    if !name.chars().all(|c| c.is_alphanumeric() || " +=,.@-_()".contains(c)) {
        return Err(ApiError::bad_request("Policy names can use letters, digits, spaces and + = , . @ - _ ( )"));
    }
    if iam::all_policies(s).iter().any(|p| p.name.eq_ignore_ascii_case(name) && Some(p.id.as_str()) != except) {
        return Err(ApiError::bad_request("A policy with that name already exists"));
    }
    Ok(name.to_string())
}

fn summary(doc: &PolicyDocument) -> String {
    doc.statement
        .iter()
        .map(|st| {
            let acts = if st.action.is_empty() { format!("NotAction {}", st.not_action.join(",")) } else { st.action.join(",") };
            let res = if st.resource.is_empty() { format!("NotResource {}", st.not_resource.join(",")) } else { st.resource.join(",") };
            let cond = if st.condition.is_empty() { String::new() } else { " when conditions match".into() };
            format!("{:?} {acts} on {res}{cond}", st.effect)
        })
        .collect::<Vec<_>>()
        .join("; ")
}

pub async fn create_policy(
    State(s): State<AppState>,
    admin: Admin,
    Json(inp): Json<PolicyInput>,
) -> ApiResult<(StatusCode, Json<PolicyView>)> {
    let name = check_name(&s, &inp.name, None)?;
    let document = check_doc(&s, inp.document)?;
    let now = Utc::now();
    let p = Policy {
        id: Uuid::new_v4().to_string(),
        name,
        description: inp.description.trim().chars().take(1000).collect(),
        managed: false,
        document,
        delegation: None,
        created_by: admin.name().to_string(),
        created_at: now,
        updated_at: now,
    };
    let mut all = iam::customer_policies(&s);
    if all.len() >= 1000 {
        return Err(ApiError::bad_request("You can have at most 1,000 customer-managed policies"));
    }
    all.push(p.clone());
    iam::save_customer_policies(&s, &all)?;
    s.db.audit(admin.name(), "iam.policy.create", &p.name, &summary(&p.document));
    Ok((StatusCode::CREATED, Json(view(p, &[]))))
}

pub async fn update_policy(
    State(s): State<AppState>,
    admin: Admin,
    Path(id): Path<String>,
    Json(inp): Json<PolicyInput>,
) -> ApiResult<Json<PolicyView>> {
    if id.starts_with("od-managed/") {
        return Err(ApiError::bad_request("OpenDirectory managed policies are read-only. Duplicate it to make your own version."));
    }
    let name = check_name(&s, &inp.name, Some(&id))?;
    let document = check_doc(&s, inp.document)?;
    let mut all = iam::customer_policies(&s);
    let p = all.iter_mut().find(|p| p.id == id).ok_or_else(|| ApiError::not_found("Policy"))?;
    let converted = p.delegation.is_some() && p.document != document;
    p.name = name;
    p.description = inp.description.trim().chars().take(1000).collect();
    if converted {
        // Edited by hand: it's a regular policy now, no longer the wizard's.
        p.delegation = None;
    }
    p.document = document;
    p.updated_at = Utc::now();
    let p = p.clone();
    iam::save_customer_policies(&s, &all)?;
    let note = if converted { " (converted from a Delegation of Control delegation)" } else { "" };
    s.db.audit(admin.name(), "iam.policy.update", &p.name, &format!("{}{note}", summary(&p.document)));
    Ok(Json(view(p, &iam::attachments(&s))))
}

pub async fn delete_policy(State(s): State<AppState>, admin: Admin, Path(id): Path<String>) -> ApiResult<StatusCode> {
    if id.starts_with("od-managed/") {
        return Err(ApiError::bad_request("OpenDirectory managed policies can't be deleted. Detach it instead."));
    }
    let mut all = iam::customer_policies(&s);
    let i = all.iter().position(|p| p.id == id).ok_or_else(|| ApiError::not_found("Policy"))?;
    let p = all.remove(i);
    let mut atts = iam::attachments(&s);
    let n = atts.len();
    atts.retain(|a| a.policy_id != id);
    let detached = n - atts.len();
    iam::save_customer_policies(&s, &all)?;
    iam::save_attachments(&s, &atts)?;
    s.db.audit(admin.name(), "iam.policy.delete", &p.name, &format!("Detached from {detached} principal(s)"));
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct ValidateInput {
    document: Value,
}

/// Policy validation, like IAM Access Analyzer's policy checks: errors block
/// saving, warnings and suggestions point at risky or broad grants.
pub async fn validate(State(s): State<AppState>, _admin: Admin, Json(inp): Json<ValidateInput>) -> ApiResult<Json<Value>> {
    let doc = match parse_document(inp.document) {
        Ok(d) => d,
        Err(e) => return Ok(Json(json!({ "valid": false, "findings": [{"severity": "error", "message": e}] }))),
    };
    let (e, u, o, g) = known_sets(&s)?;
    let findings = iam::validate(&doc, Some(&Known { endpoints: &e, users: &u, ous: &o, groups: &g }));
    let valid = !findings.iter().any(|f| matches!(f.severity, Severity::Error));
    Ok(Json(json!({ "valid": valid, "findings": findings, "document": doc })))
}

// ------------------------------------------------------------------ attachments

pub async fn list_attachments(State(s): State<AppState>, _admin: Admin) -> ApiResult<Json<Vec<Attachment>>> {
    Ok(Json(iam::attachments(&s)))
}

#[derive(Deserialize)]
pub struct AttachInput {
    policy_id: String,
    principal_kind: PrincipalKind,
    principal_id: Uuid,
    #[serde(default)]
    scope: Vec<String>,
}

fn principal_name(s: &AppState, kind: PrincipalKind, id: Uuid) -> ApiResult<String> {
    Ok(match kind {
        PrincipalKind::User => {
            let u = s.db.get_user(id)?.ok_or_else(|| ApiError::bad_request("That user does not exist"))?;
            if u.role == Role::Admin {
                return Err(ApiError::bad_request("Domain Admins already have full control; policies don't apply to them"));
            }
            format!("user {}", u.username)
        }
        PrincipalKind::Group => {
            let g = s.db.get_group(id)?.ok_or_else(|| ApiError::bad_request("That group does not exist"))?;
            if g.name == "Domain Admins" {
                return Err(ApiError::bad_request("Domain Admins already have full control"));
            }
            format!("group {}", g.name)
        }
        PrincipalKind::Role => {
            let r = iam::roles(s).into_iter().find(|r| r.id == id).ok_or_else(|| ApiError::bad_request("That role does not exist"))?;
            format!("role {}", r.name)
        }
    })
}

fn check_scope(scope: &[String]) -> ApiResult<Vec<String>> {
    if scope.len() > 100 {
        return Err(ApiError::bad_request("A scope can list at most 100 resources"));
    }
    let mut out = vec![];
    for p in scope.iter().map(|p| p.trim()).filter(|p| !p.is_empty()) {
        iam::check_odrn(p).map_err(ApiError::bad_request)?;
        if !out.iter().any(|x: &String| x == p) {
            out.push(p.to_string());
        }
    }
    Ok(out)
}

pub async fn attach(State(s): State<AppState>, admin: Admin, Json(inp): Json<AttachInput>) -> ApiResult<(StatusCode, Json<Attachment>)> {
    let p = iam::all_policies(&s)
        .into_iter()
        .find(|p| p.id == inp.policy_id)
        .ok_or_else(|| ApiError::bad_request("That policy does not exist"))?;
    let who = principal_name(&s, inp.principal_kind, inp.principal_id)?;
    let scope = check_scope(&inp.scope)?;
    let mut atts = iam::attachments(&s);
    if atts
        .iter()
        .any(|a| a.policy_id == p.id && a.principal_kind == inp.principal_kind && a.principal_id == inp.principal_id && a.scope == scope)
    {
        return Err(ApiError::bad_request("That policy is already attached there"));
    }
    if atts.iter().filter(|a| a.principal_kind == inp.principal_kind && a.principal_id == inp.principal_id).count() >= 50 {
        return Err(ApiError::bad_request("A user, group or role can have at most 50 attached policies"));
    }
    let a = Attachment {
        id: Uuid::new_v4(),
        policy_id: p.id.clone(),
        principal_kind: inp.principal_kind,
        principal_id: inp.principal_id,
        scope,
        created_by: admin.name().to_string(),
        created_at: Utc::now(),
    };
    atts.push(a.clone());
    iam::save_attachments(&s, &atts)?;
    let scope = if a.scope.is_empty() { String::new() } else { format!(", limited to {}", a.scope.join(", ")) };
    s.db.audit(admin.name(), "iam.policy.attach", &p.name, &format!("To {who}{scope}"));
    Ok((StatusCode::CREATED, Json(a)))
}

pub async fn detach(State(s): State<AppState>, admin: Admin, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let mut atts = iam::attachments(&s);
    let i = atts.iter().position(|a| a.id == id).ok_or_else(|| ApiError::not_found("Attachment"))?;
    let a = atts.remove(i);
    iam::save_attachments(&s, &atts)?;
    // Keep the wizard's view in step: detaching its trustee switches the delegation off.
    let mut pols = iam::customer_policies(&s);
    if let Some(p) = pols.iter_mut().find(|p| p.id == a.policy_id) {
        if let Some(o) = p.delegation.as_mut() {
            if crate::rbac::TrusteeKind::User == o.trustee_kind && a.principal_kind == PrincipalKind::User && o.trustee_id == a.principal_id
                || crate::rbac::TrusteeKind::Group == o.trustee_kind
                    && a.principal_kind == PrincipalKind::Group
                    && o.trustee_id == a.principal_id
            {
                o.enabled = false;
                iam::save_customer_policies(&s, &pols)?;
            }
        }
    }
    let name = iam::all_policies(&s).into_iter().find(|p| p.id == a.policy_id).map(|p| p.name).unwrap_or(a.policy_id.clone());
    let who = principal_name(&s, a.principal_kind, a.principal_id).unwrap_or_else(|_| "a deleted principal".into());
    s.db.audit(admin.name(), "iam.policy.detach", &name, &format!("From {who}"));
    Ok(StatusCode::NO_CONTENT)
}

// ------------------------------------------------------------------ roles

pub async fn list_roles(State(s): State<AppState>, _admin: Admin) -> ApiResult<Json<Vec<IamRole>>> {
    Ok(Json(iam::roles(&s)))
}

#[derive(Deserialize)]
pub struct RoleInput {
    name: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    trusted: Vec<TrustedPrincipal>,
    #[serde(default = "sixty")]
    max_session_minutes: u32,
    #[serde(default)]
    require_mfa: bool,
}
fn sixty() -> u32 {
    60
}

fn check_role(s: &AppState, inp: &RoleInput, except: Option<Uuid>) -> ApiResult<()> {
    let name = inp.name.trim();
    if name.is_empty() || name.len() > 64 || !name.chars().all(|c| c.is_alphanumeric() || "+=,.@-_ ".contains(c)) {
        return Err(ApiError::bad_request("Give the role a name (up to 64 letters, digits, spaces or + = , . @ - _)"));
    }
    if iam::roles(s).iter().any(|r| r.name.eq_ignore_ascii_case(name) && Some(r.id) != except) {
        return Err(ApiError::bad_request("A role with that name already exists"));
    }
    if !(15..=720).contains(&inp.max_session_minutes) {
        return Err(ApiError::bad_request("The maximum session length must be between 15 minutes and 12 hours"));
    }
    for t in &inp.trusted {
        if t.kind == PrincipalKind::Role {
            return Err(ApiError::bad_request("Only users and groups can be trusted to assume a role"));
        }
        principal_name(s, t.kind, t.id)?;
    }
    Ok(())
}

pub async fn create_role(State(s): State<AppState>, admin: Admin, Json(inp): Json<RoleInput>) -> ApiResult<(StatusCode, Json<IamRole>)> {
    check_role(&s, &inp, None)?;
    let r = IamRole {
        id: Uuid::new_v4(),
        name: inp.name.trim().to_string(),
        description: inp.description.trim().to_string(),
        trusted: inp.trusted,
        max_session_minutes: inp.max_session_minutes,
        require_mfa: inp.require_mfa,
        created_by: admin.name().to_string(),
        created_at: Utc::now(),
    };
    let mut all = iam::roles(&s);
    all.push(r.clone());
    iam::save_roles(&s, &all)?;
    s.db.audit(
        admin.name(),
        "iam.role.create",
        &r.name,
        &format!("Trusted: {} principal(s), {} min sessions", r.trusted.len(), r.max_session_minutes),
    );
    Ok((StatusCode::CREATED, Json(r)))
}

pub async fn update_role(
    State(s): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
    Json(inp): Json<RoleInput>,
) -> ApiResult<Json<IamRole>> {
    check_role(&s, &inp, Some(id))?;
    let mut all = iam::roles(&s);
    let r = all.iter_mut().find(|r| r.id == id).ok_or_else(|| ApiError::not_found("Role"))?;
    r.name = inp.name.trim().to_string();
    r.description = inp.description.trim().to_string();
    r.trusted = inp.trusted;
    r.max_session_minutes = inp.max_session_minutes;
    r.require_mfa = inp.require_mfa;
    let r = r.clone();
    iam::save_roles(&s, &all)?;
    s.db.audit(
        admin.name(),
        "iam.role.update",
        &r.name,
        &format!("Trusted: {} principal(s), {} min sessions", r.trusted.len(), r.max_session_minutes),
    );
    Ok(Json(r))
}

pub async fn delete_role(State(s): State<AppState>, admin: Admin, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let mut all = iam::roles(&s);
    let i = all.iter().position(|r| r.id == id).ok_or_else(|| ApiError::not_found("Role"))?;
    let r = all.remove(i);
    iam::save_roles(&s, &all)?;
    let mut atts = iam::attachments(&s);
    atts.retain(|a| !(a.principal_kind == PrincipalKind::Role && a.principal_id == id));
    iam::save_attachments(&s, &atts)?;
    let mut sessions = iam::role_sessions(&s);
    sessions.retain(|x| x.role_id != id);
    iam::save_role_sessions(&s, &sessions)?;
    s.db.audit(admin.name(), "iam.role.delete", &r.name, "");
    Ok(StatusCode::NO_CONTENT)
}

/// "Switch role": this console session uses the role's policies until it expires.
pub async fn assume_role(State(s): State<AppState>, op: Operator, Path(id): Path<Uuid>) -> ApiResult<Json<Value>> {
    if op.access.domain_admin {
        return Err(ApiError::bad_request("Domain Admins already have full control"));
    }
    let r = op.access.assumable_roles.iter().find(|r| r.id == id).cloned().ok_or_else(|| ApiError::not_found("Role"))?;
    if r.require_mfa && !crate::api::mfa::enabled(&s, op.user.id) {
        return Err(ApiError::forbidden("This role requires two-factor sign-in. Set it up, sign in again, then switch role."));
    }
    let now = Utc::now();
    let expires_at = now + Duration::minutes(r.max_session_minutes as i64);
    let mut sessions = iam::role_sessions(&s);
    sessions.retain(|x| x.token_hash != op.token_hash && x.expires_at > now);
    sessions.push(RoleSession { token_hash: op.token_hash.clone(), role_id: r.id, user_id: op.user.id, started_at: now, expires_at });
    iam::save_role_sessions(&s, &sessions)?;
    s.db.audit(op.name(), "iam.role.assume", &r.name, &format!("Until {}", expires_at.format("%Y-%m-%d %H:%M UTC")));
    Ok(Json(json!({ "role": r.name, "expires_at": expires_at })))
}

pub async fn release_role(State(s): State<AppState>, op: Operator) -> ApiResult<StatusCode> {
    let mut sessions = iam::role_sessions(&s);
    let now = Utc::now();
    let had: Vec<RoleSession> = sessions.iter().filter(|x| x.token_hash == op.token_hash && x.expires_at > now).cloned().collect();
    sessions.retain(|x| x.token_hash != op.token_hash && x.expires_at > now);
    iam::save_role_sessions(&s, &sessions)?;
    if let Some(rs) = had.first() {
        let name = iam::roles(&s).into_iter().find(|r| r.id == rs.role_id).map(|r| r.name).unwrap_or_default();
        s.db.audit(op.name(), "iam.role.release", &name, "");
    }
    Ok(StatusCode::NO_CONTENT)
}

// ------------------------------------------------------------------ tags

pub async fn list_tags(State(s): State<AppState>, _admin: Admin) -> ApiResult<Json<iam::TagStore>> {
    Ok(Json(iam::tags(&s)))
}

pub async fn set_tags(
    State(s): State<AppState>,
    admin: Admin,
    Path((kind, id)): Path<(String, Uuid)>,
    Json(tags): Json<BTreeMap<String, String>>,
) -> ApiResult<Json<BTreeMap<String, String>>> {
    let name = match kind.as_str() {
        "endpoint" => s.db.get_endpoint(id)?.map(|e| e.hostname),
        "user" => s.db.get_user(id)?.map(|u| u.username),
        "ou" => s.db.get_ou(id)?.map(|o| o.name),
        "group" => s.db.get_group(id)?.map(|g| g.name),
        _ => return Err(ApiError::bad_request("Tags go on endpoints, users, OUs or groups")),
    }
    .ok_or_else(|| ApiError::not_found("Object"))?;
    if tags.len() > 50 {
        return Err(ApiError::bad_request("An object can have at most 50 tags"));
    }
    let mut clean = BTreeMap::new();
    for (k, v) in tags {
        let k = k.trim().to_string();
        let v = v.trim().to_string();
        if k.is_empty() || k.len() > 128 || !k.chars().all(|c| c.is_alphanumeric() || " _.:/+-@".contains(c)) {
            return Err(ApiError::bad_request(format!("\"{k}\" isn't a valid tag key (letters, digits, spaces and _ . : / + - @)")));
        }
        if v.len() > 256 || v.contains('*') || v.contains('?') {
            return Err(ApiError::bad_request(format!("The value of {k} can be up to 256 characters, without * or ?")));
        }
        clean.insert(k, v);
    }
    let mut all = iam::tags(&s);
    let key = format!("{kind}/{id}");
    if clean.is_empty() {
        all.remove(&key);
    } else {
        all.insert(key, clean.clone());
    }
    iam::save_tags(&s, &all)?;
    let list: Vec<String> = clean.iter().map(|(k, v)| format!("{k}={v}")).collect();
    s.db.audit(admin.name(), "iam.tags.update", &name, &if list.is_empty() { "Removed all tags".into() } else { list.join(", ") });
    Ok(Json(clean))
}

// ------------------------------------------------------------------ simulator

#[derive(Deserialize, Default)]
pub struct SimContext {
    #[serde(default)]
    source_ip: Option<String>,
    #[serde(default)]
    mfa: Option<bool>,
    #[serde(default)]
    current_time: Option<String>,
}

#[derive(Deserialize)]
pub struct SimTarget {
    kind: String,
    id: Uuid,
}

#[derive(Deserialize)]
pub struct SimulateInput {
    principal_kind: PrincipalKind,
    principal_id: Uuid,
    /// Empty: every action that applies to each resource.
    #[serde(default)]
    actions: Vec<String>,
    resources: Vec<SimTarget>,
    #[serde(default)]
    context: SimContext,
    /// A draft policy, evaluated as if attached to the principal.
    #[serde(default)]
    policy: Option<Value>,
    #[serde(default)]
    policy_scope: Vec<String>,
    /// When testing an edit, leave the saved version of this policy out.
    #[serde(default)]
    replace_policy_id: Option<String>,
}

#[derive(Serialize)]
struct SimResult {
    action: String,
    resource_kind: String,
    resource_id: Uuid,
    resource_name: String,
    resource_odrn: String,
    #[serde(flatten)]
    eval: iam::Evaluation,
}

pub async fn simulate(State(s): State<AppState>, _admin: Admin, Json(inp): Json<SimulateInput>) -> ApiResult<Json<Value>> {
    if inp.resources.is_empty() || inp.resources.len() > 200 {
        return Err(ApiError::bad_request("Choose between 1 and 200 endpoints or users to test against"));
    }
    let groups = s.db.list_groups()?;
    let mut policies = iam::all_policies(&s);
    let mut atts = iam::attachments(&s);
    if let Some(id) = &inp.replace_policy_id {
        atts.retain(|a| &a.policy_id != id || a.principal_id != inp.principal_id);
    }
    // A draft policy becomes a temporary attachment to the principal.
    if let Some(v) = inp.policy {
        let doc = parse_document(v).map_err(ApiError::bad_request)?;
        let scope = check_scope(&inp.policy_scope)?;
        policies.push(Policy {
            id: "draft".into(),
            name: "Draft policy".into(),
            description: String::new(),
            managed: false,
            document: doc,
            delegation: None,
            created_by: String::new(),
            created_at: Utc::now(),
            updated_at: Utc::now(),
        });
        atts.push(Attachment {
            id: Uuid::nil(),
            policy_id: "draft".into(),
            principal_kind: inp.principal_kind,
            principal_id: inp.principal_id,
            scope,
            created_by: String::new(),
            created_at: Utc::now(),
        });
    }
    let roles = iam::roles(&s);
    let now = match &inp.context.current_time {
        Some(t) if !t.trim().is_empty() => chrono::DateTime::parse_from_rfc3339(t.trim())
            .map(|d| d.with_timezone(&Utc))
            .map_err(|_| ApiError::bad_request("The simulated time must look like 2026-12-31T17:00:00Z"))?,
        _ => Utc::now(),
    };
    let source_ip = match &inp.context.source_ip {
        Some(ip) if !ip.trim().is_empty() => {
            Some(ip.trim().parse::<IpAddr>().map_err(|_| ApiError::bad_request("The simulated source IP isn't an IP address"))?)
        }
        _ => None,
    };
    let all_tags = iam::tags(&s);
    let (principal_name, effective, domain_admin, mfa, username, ptags, role_name): (
        String,
        Vec<Effective>,
        bool,
        bool,
        String,
        _,
        Option<String>,
    ) = match inp.principal_kind {
        PrincipalKind::User => {
            let u = s.db.get_user(inp.principal_id)?.ok_or_else(|| ApiError::not_found("User"))?;
            let eff = iam::effective_for(&policies, &atts, &groups, &u, None);
            let tags = all_tags.get(&format!("user/{}", u.id)).cloned().unwrap_or_default();
            (u.username.clone(), eff, u.role == Role::Admin, crate::api::mfa::enabled(&s, u.id), u.username, tags, None)
        }
        PrincipalKind::Group => {
            let g = groups.iter().find(|g| g.id == inp.principal_id).ok_or_else(|| ApiError::not_found("Group"))?;
            // A hypothetical member who belongs to this group only.
            let member = phantom_user(format!("member of {}", g.name), vec![g.id]);
            let eff = iam::effective_for(&policies, &atts, &groups, &member, None);
            (format!("group {}", g.name), eff, false, false, member.username, BTreeMap::new(), None)
        }
        PrincipalKind::Role => {
            let r = roles.iter().find(|r| r.id == inp.principal_id).ok_or_else(|| ApiError::not_found("Role"))?;
            let nobody = phantom_user(format!("session of {}", r.name), vec![]);
            let eff = iam::effective_for(&policies, &atts, &groups, &nobody, Some(r));
            (format!("role {}", r.name), eff, false, r.require_mfa, nobody.username, BTreeMap::new(), Some(r.name.clone()))
        }
    };
    let ctx = RequestContext { now, source_ip, mfa: inp.context.mfa.unwrap_or(mfa), username, principal_tags: ptags, role_name };
    let dv = iam::DirectoryView::load(&s)?;
    let mut results = vec![];
    for t in &inp.resources {
        let (res, protected): (ResourceContext, bool) = match t.kind.as_str() {
            "endpoint" => (dv.endpoint(&s.db.get_endpoint(t.id)?.ok_or_else(|| ApiError::not_found("Endpoint"))?), false),
            "user" => {
                let u = s.db.get_user(t.id)?.ok_or_else(|| ApiError::not_found("User"))?;
                (dv.user(&u), u.role == Role::Admin)
            }
            _ => return Err(ApiError::bad_request("Test against endpoints or users")),
        };
        let kind = if t.kind == "endpoint" { iam::ResourceType::Endpoint } else { iam::ResourceType::User };
        let actions: Vec<String> = if inp.actions.is_empty() {
            iam::ACTIONS.iter().filter(|a| a.resource_type == kind).map(|a| a.action.to_string()).collect()
        } else {
            inp.actions
                .iter()
                .filter(|a| iam::ACTIONS.iter().any(|x| x.action.eq_ignore_ascii_case(a) && x.resource_type == kind))
                .cloned()
                .collect()
        };
        for action in actions {
            let eval = if domain_admin {
                iam::Evaluation {
                    decision: Decision::Allowed,
                    matched: vec![],
                    reason: "Domain Admins have full control. Policies don't apply to them (like the AWS account root user).".into(),
                }
            } else if protected {
                iam::Evaluation {
                    decision: Decision::ImplicitDeny,
                    matched: vec![],
                    reason: "Domain Admin accounts are protected (like AdminSDHolder) and are never in a delegated scope.".into(),
                }
            } else {
                iam::evaluate(&effective, &action, &res, &ctx)
            };
            results.push(SimResult {
                action,
                resource_kind: t.kind.clone(),
                resource_id: t.id,
                resource_name: res.name.clone(),
                resource_odrn: res.primary().to_string(),
                eval,
            });
        }
    }
    let mut considered: Vec<Value> = vec![];
    let mut seen = HashSet::new();
    for e in &effective {
        if seen.insert((e.policy_id.clone(), e.via.clone(), e.scope.clone())) {
            considered.push(json!({ "policy_id": e.policy_id, "policy_name": e.policy_name, "via": e.via, "scope": e.scope }));
        }
    }
    Ok(Json(json!({
        "principal": principal_name,
        "domain_admin": domain_admin,
        "context": { "current_time": ctx.now, "source_ip": ctx.source_ip, "mfa": ctx.mfa },
        "policies": considered,
        "results": results,
    })))
}

// ------------------------------------------------------------------ Access Analyzer

#[derive(Serialize)]
struct AnalyzerFinding {
    severity: Severity,
    category: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    policy_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    policy_name: Option<String>,
    message: String,
}

pub async fn analyzer(State(s): State<AppState>, _admin: Admin) -> ApiResult<Json<Value>> {
    let (e, u, o, g) = known_sets(&s)?;
    let known = Known { endpoints: &e, users: &u, ous: &o, groups: &g };
    let policies = iam::all_policies(&s);
    let atts = iam::attachments(&s);
    let roles = iam::roles(&s);
    let users = s.db.list_users()?;
    let groups = s.db.list_groups()?;
    let now = Utc::now();
    let mut out = vec![];
    let f = |severity, category, p: Option<&Policy>, message: String| AnalyzerFinding {
        severity,
        category,
        policy_id: p.map(|p| p.id.clone()),
        policy_name: p.map(|p| p.name.clone()),
        message,
    };
    let who = |a: &Attachment| -> Option<String> {
        match a.principal_kind {
            PrincipalKind::User => users.iter().find(|x| x.id == a.principal_id).map(|x| format!("user {}", x.username)),
            PrincipalKind::Group => groups.iter().find(|x| x.id == a.principal_id).map(|x| format!("group {}", x.name)),
            PrincipalKind::Role => roles.iter().find(|x| x.id == a.principal_id).map(|x| format!("role {}", x.name)),
        }
    };
    for p in policies.iter().filter(|p| !p.managed) {
        for x in iam::validate(&p.document, Some(&known)) {
            if !matches!(x.severity, Severity::Suggestion) {
                out.push(f(x.severity, "policy_check", Some(p), with_stmt(&x)));
            }
        }
        if !atts.iter().any(|a| a.policy_id == p.id) {
            out.push(f(Severity::Suggestion, "unused", Some(p), "Not attached to any user, group or role".into()));
        }
        if let Some(t) = iam::expiry(&p.document).filter(|t| *t <= now) {
            if atts.iter().any(|a| a.policy_id == p.id) {
                out.push(f(
                    Severity::Suggestion,
                    "expired",
                    Some(p),
                    format!("Expired on {} but is still attached. Detach or delete it to tidy up.", t.format("%Y-%m-%d %H:%M UTC")),
                ));
            }
        }
    }
    for a in &atts {
        let p = policies.iter().find(|p| p.id == a.policy_id);
        let Some(p) = p else {
            out.push(f(Severity::Warning, "orphaned", None, "An attachment points at a policy that no longer exists".into()));
            continue;
        };
        let Some(name) = who(a) else {
            out.push(f(Severity::Warning, "orphaned", Some(p), "Attached to a user, group or role that no longer exists".into()));
            continue;
        };
        for sc in &a.scope {
            if let Ok(Some((kind, id))) = iam::check_odrn(sc) {
                let exists = match kind {
                    "endpoint" => e.contains(&id),
                    "user" => u.contains(&id),
                    "ou" => o.contains(&id),
                    _ => g.contains(&id),
                };
                if !exists {
                    out.push(f(
                        Severity::Warning,
                        "orphaned",
                        Some(p),
                        format!("The attachment to {name} is limited to a {kind} that no longer exists"),
                    ));
                }
            }
        }
        let broad = p.document.statement.iter().any(|st| {
            st.effect == iam::Effect::Allow
                && st.action.iter().any(|x| x == "*")
                && st.resource.iter().any(|r| r == "*")
                && st.condition.is_empty()
        });
        if broad && a.scope.is_empty() {
            out.push(f(
                Severity::Warning,
                "broad_access",
                Some(p),
                format!("Gives {name} every delegable permission over the whole directory. Limit the attachment to an OU, group or tag."),
            ));
        }
        let remote = ["endpoint:RemoteShell", "endpoint:RunScripts"];
        let grants_remote =
            p.document.statement.iter().any(|st| st.effect == iam::Effect::Allow && remote.iter().any(|r| iam::action_matches(st, r)));
        let ip_bound = p.document.statement.iter().any(|st| st.condition.keys().any(|k| k.contains("IpAddress")));
        if grants_remote && !ip_bound && a.principal_kind != PrincipalKind::Role {
            let mfa_guard = atts.iter().any(|b| {
                b.policy_id == "od-managed/RequireMfaForRemoteAccess"
                    && b.principal_kind == a.principal_kind
                    && b.principal_id == a.principal_id
            });
            if !mfa_guard && matches!(crate::api::mfa::policy(&s).require, crate::api::mfa::MfaRequirement::Optional) {
                out.push(f(
                    Severity::Suggestion,
                    "remote_access",
                    Some(p),
                    format!("Lets {name} run shells or scripts from any network without requiring two-factor sign-in. Consider attaching RequireMfaForRemoteAccess or an od:SourceIp condition."),
                ));
            }
        }
    }
    for r in &roles {
        if r.trusted.is_empty() {
            out.push(f(Severity::Suggestion, "role", None, format!("Nobody is trusted to assume role {}", r.name)));
        }
        if !atts.iter().any(|a| a.principal_kind == PrincipalKind::Role && a.principal_id == r.id) {
            out.push(f(Severity::Suggestion, "role", None, format!("Role {} has no policies attached, so it grants nothing", r.name)));
        }
    }
    let order = |x: &Severity| match x {
        Severity::Error => 0,
        Severity::Warning => 1,
        Severity::Suggestion => 2,
    };
    out.sort_by_key(|x| order(&x.severity));
    Ok(Json(json!({ "findings": out, "analyzed_at": now, "policies": policies.len(), "attachments": atts.len(), "roles": roles.len() })))
}

fn with_stmt(x: &Finding) -> String {
    match x.statement {
        Some(i) => format!("Statement {}: {}", i + 1, x.message),
        None => x.message.clone(),
    }
}

#[derive(Deserialize)]
pub struct WhoQuery {
    kind: String,
    id: Uuid,
}

/// Who can do what on one endpoint or user (Access Analyzer's resource view).
pub async fn who_has_access(State(s): State<AppState>, _admin: Admin, Query(q): Query<WhoQuery>) -> ApiResult<Json<Value>> {
    let dv = iam::DirectoryView::load(&s)?;
    let (res, kind, protected) = match q.kind.as_str() {
        "endpoint" => {
            (dv.endpoint(&s.db.get_endpoint(q.id)?.ok_or_else(|| ApiError::not_found("Endpoint"))?), iam::ResourceType::Endpoint, false)
        }
        "user" => {
            let u = s.db.get_user(q.id)?.ok_or_else(|| ApiError::not_found("User"))?;
            (dv.user(&u), iam::ResourceType::User, u.role == Role::Admin)
        }
        _ => return Err(ApiError::bad_request("Choose an endpoint or a user")),
    };
    let groups = s.db.list_groups()?;
    let policies = iam::all_policies(&s);
    let atts = iam::attachments(&s);
    let roles = iam::roles(&s);
    let all_tags = iam::tags(&s);
    let mut rows = vec![];
    let users = s.db.list_users()?;
    let mut principals: Vec<(String, Vec<Effective>, RequestContext)> = vec![];
    for u in users.iter().filter(|u| u.role != Role::Admin && u.enabled) {
        let ctx = RequestContext {
            now: Utc::now(),
            source_ip: None,
            mfa: crate::api::mfa::enabled(&s, u.id),
            username: u.username.clone(),
            principal_tags: all_tags.get(&format!("user/{}", u.id)).cloned().unwrap_or_default(),
            role_name: None,
        };
        principals.push((format!("user {}", u.username), iam::effective_for(&policies, &atts, &groups, u, None), ctx));
    }
    for r in &roles {
        let ctx = RequestContext { now: Utc::now(), mfa: r.require_mfa, role_name: Some(r.name.clone()), ..Default::default() };
        let nobody = phantom_user(String::new(), vec![]);
        principals.push((format!("role {}", r.name), iam::effective_for(&policies, &atts, &groups, &nobody, Some(r)), ctx));
    }
    if !protected {
        for (name, eff, ctx) in principals {
            if eff.is_empty() {
                continue;
            }
            let mut allowed = vec![];
            for a in iam::ACTIONS.iter().filter(|a| a.resource_type == kind) {
                let ev = iam::evaluate(&eff, a.action, &res, &ctx);
                if ev.decision == Decision::Allowed {
                    let via: Vec<String> = ev.matched.iter().map(|m| format!("{} via {}", m.policy_name, m.via)).collect();
                    allowed.push(json!({ "action": a.action, "label": a.label, "via": via }));
                }
            }
            if !allowed.is_empty() {
                rows.push(json!({ "principal": name, "actions": allowed }));
            }
        }
    }
    Ok(Json(json!({ "resource": res.name, "odrn": res.primary(), "protected": protected, "principals": rows })))
}

/// A stand-in account for simulating a group member or a role session.
fn phantom_user(username: String, group_ids: Vec<Uuid>) -> od_core::User {
    od_core::User {
        id: Uuid::nil(),
        username,
        display_name: String::new(),
        email: String::new(),
        title: String::new(),
        department: String::new(),
        ou_id: None,
        enabled: true,
        role: Role::User,
        must_change_password: false,
        password_set_at: None,
        last_login_at: None,
        created_at: Utc::now(),
        group_ids,
    }
}
