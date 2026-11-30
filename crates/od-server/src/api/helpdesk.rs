//! Help desk: chat between the person at a device and IT. Users write from
//! the agent's local "Contact IT" page (or the Android app); admins answer
//! from the Admin Center. Messages reach the device at its next check-in,
//! which a reply triggers right away.
//!
//! Each conversation is a ticket for one person at one endpoint, with a
//! status: New (nobody from IT has answered), Open (the user wrote again
//! after IT answered), Pending (waiting on the user) and Resolved. A
//! technician or the device's user can resolve it, and a Pending ticket
//! resolves itself after the idle timeout (an hour by default). The user's
//! next message after a ticket is resolved or idle opens a new ticket.

use axum::extract::{Path, State};
use axum::Json;
use od_core::policy::Setting;
use od_core::protocol::{ChatMessage, ChatPost};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::{Admin, EndpointCaller, Operator};
use crate::db::HelpdeskTicket;
use crate::error::{ApiError, ApiResult};
use crate::rbac::Permission;
use crate::AppState;

const MAX_LEN: usize = 4000;

fn clean(text: &str) -> ApiResult<String> {
    let t = text.trim();
    if t.is_empty() {
        return Err(ApiError::bad_request("The message is empty"));
    }
    if t.chars().count() > MAX_LEN {
        return Err(ApiError::bad_request(format!("Messages are limited to {MAX_LEN} characters")));
    }
    Ok(t.chars().filter(|c| !c.is_control() || *c == '\n' || *c == '\t').collect())
}

/// The device's user sends a message to IT.
pub async fn agent_post(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(p): Json<ChatPost>,
) -> ApiResult<Json<ChatMessage>> {
    let e = s.db.get_endpoint(auth.id)?.ok_or_else(|| ApiError::not_found("Endpoint"))?;
    if !super::policies::endpoint_settings(&s, &e)?.iter().any(|st| matches!(st, Setting::HelpDesk { enabled: true, .. })) {
        return Err(ApiError::forbidden("Help desk chat isn't turned on for this device"));
    }
    let text = clean(&p.text)?;
    let author: String = p.author.trim().chars().filter(|c| !c.is_control()).take(64).collect();
    let author = if author.is_empty() { "Device user".to_string() } else { author };
    let m = s.db.add_chat(auth.id, false, &author, &text)?;
    // The audit entry (and any webhook) says a message arrived, not what it says.
    s.db.audit(&author, "helpdesk.message", &e.hostname, "New help desk message from the device's user");
    Ok(Json(m))
}

/// The device's user ends their conversation with IT.
#[derive(Deserialize, Default)]
pub struct AgentClose {
    #[serde(default)]
    author: String,
}

pub async fn agent_close(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(p): Json<AgentClose>,
) -> ApiResult<Json<serde_json::Value>> {
    let e = s.db.get_endpoint(auth.id)?.ok_or_else(|| ApiError::not_found("Endpoint"))?;
    let author: String = p.author.trim().chars().filter(|c| !c.is_control()).take(64).collect();
    let author = if author.is_empty() { "Device user".to_string() } else { author };
    let open: Vec<i64> =
        s.db.list_tickets()?
            .into_iter()
            .filter(|t| t.endpoint_id == auth.id && t.status != "resolved" && t.requester == author)
            .map(|t| t.id)
            .collect();
    for t in &open {
        s.db.set_ticket_status(*t, "resolved", &author)?;
    }
    if !open.is_empty() {
        s.db.audit(&author, "helpdesk.resolve", &e.hostname, "The device's user ended the help desk chat");
    }
    Ok(Json(serde_json::json!({ "resolved": open.len() })))
}

#[derive(Serialize)]
pub struct Ticket {
    #[serde(flatten)]
    ticket: HelpdeskTicket,
    hostname: String,
}

fn sweep(s: &AppState) {
    if !s.replication.is_replica() {
        if let Err(e) = s.db.close_idle_tickets() {
            tracing::warn!("help desk: closing idle tickets failed: {e:#}");
        }
    }
}

/// Every ticket on endpoints this operator can help.
pub async fn threads(State(s): State<AppState>, op: Operator) -> ApiResult<Json<Vec<Ticket>>> {
    sweep(&s);
    let names: std::collections::HashMap<Uuid, String> =
        s.db.list_endpoints()?.into_iter().filter(|e| op.access.endpoint(e, Permission::HelpDesk)).map(|e| (e.id, e.hostname)).collect();
    Ok(Json(
        s.db.list_tickets()?
            .into_iter()
            .filter_map(|t| names.get(&t.endpoint_id).map(|h| Ticket { hostname: h.clone(), ticket: t }))
            .collect(),
    ))
}

fn ticket_endpoint(s: &AppState, op: &Operator, id: i64) -> ApiResult<od_core::Endpoint> {
    let eid = s.db.ticket_endpoint(id)?.ok_or_else(|| ApiError::not_found("Ticket"))?;
    let e = super::endpoints::visible(s, op, eid)?;
    op.need_endpoint(&e, Permission::HelpDesk)?;
    Ok(e)
}

/// The messages of one ticket. Reading them marks them read.
pub async fn ticket_messages(State(s): State<AppState>, op: Operator, Path(id): Path<i64>) -> ApiResult<Json<Vec<ChatMessage>>> {
    ticket_endpoint(&s, &op, id)?;
    let v = s.db.ticket_messages(id)?;
    if !s.replication.is_replica() {
        s.db.mark_ticket_read(id)?;
    }
    Ok(Json(v))
}

pub async fn ticket_reply(
    State(s): State<AppState>,
    op: Operator,
    Path(id): Path<i64>,
    Json(r): Json<Reply>,
) -> ApiResult<Json<ChatMessage>> {
    let e = ticket_endpoint(&s, &op, id)?;
    let text = clean(&r.text)?;
    let who = if op.user.display_name.trim().is_empty() { op.name().to_string() } else { op.user.display_name.clone() };
    let (m, _) = s.db.add_chat_to(e.id, Some(id), true, &who, &text)?;
    s.db.mark_ticket_read(id)?;
    s.hub.wake(e.id);
    s.db.audit(op.name(), "helpdesk.reply", &e.hostname, &format!("Replied to help desk ticket #{id}"));
    Ok(Json(m))
}

#[derive(Deserialize)]
pub struct StatusInput {
    status: String,
}

pub async fn set_status(
    State(s): State<AppState>,
    op: Operator,
    Path(id): Path<i64>,
    Json(p): Json<StatusInput>,
) -> ApiResult<Json<serde_json::Value>> {
    let e = ticket_endpoint(&s, &op, id)?;
    let status = p.status.trim().to_lowercase();
    if !["new", "open", "pending", "resolved"].contains(&status.as_str()) {
        return Err(ApiError::bad_request("Status must be new, open, pending or resolved"));
    }
    let who = if op.user.display_name.trim().is_empty() { op.name().to_string() } else { op.user.display_name.clone() };
    s.db.set_ticket_status(id, &status, &who)?;
    let action = if status == "resolved" { "helpdesk.resolve" } else { "helpdesk.status" };
    s.db.audit(op.name(), action, &e.hostname, &format!("Set help desk ticket #{id} to {status}"));
    Ok(Json(serde_json::json!({ "id": id, "status": status })))
}

#[derive(Serialize, Deserialize)]
pub struct Settings {
    /// Minutes without a message before a conversation ends.
    idle_minutes: i64,
}

pub async fn get_settings(State(s): State<AppState>, _op: Operator) -> ApiResult<Json<Settings>> {
    Ok(Json(Settings { idle_minutes: s.db.helpdesk_idle_minutes() }))
}

pub async fn put_settings(State(s): State<AppState>, admin: Admin, Json(p): Json<Settings>) -> ApiResult<Json<Settings>> {
    if !(5..=60 * 24 * 14).contains(&p.idle_minutes) {
        return Err(ApiError::bad_request("The idle timeout must be between 5 minutes and 14 days"));
    }
    s.db.meta_set("helpdesk_idle_minutes", &p.idle_minutes.to_string())?;
    s.db.audit(admin.name(), "helpdesk.settings", "Help desk", &format!("Idle timeout set to {} minutes", p.idle_minutes));
    Ok(Json(Settings { idle_minutes: p.idle_minutes }))
}

/// The whole conversation with one device. Reading it marks it read.
pub async fn messages(State(s): State<AppState>, op: Operator, Path(id): Path<Uuid>) -> ApiResult<Json<Vec<ChatMessage>>> {
    let e = super::endpoints::visible(&s, &op, id)?;
    op.need_endpoint(&e, Permission::HelpDesk)?;
    let v = s.db.chat_after(id, 0, 500)?;
    if !s.replication.is_replica() {
        s.db.mark_chat_read(id)?;
    }
    Ok(Json(v))
}

#[derive(serde::Deserialize)]
pub struct Reply {
    text: String,
}

pub async fn reply(State(s): State<AppState>, admin: Operator, Path(id): Path<Uuid>, Json(r): Json<Reply>) -> ApiResult<Json<ChatMessage>> {
    let e = super::endpoints::visible(&s, &admin, id)?;
    admin.need_endpoint(&e, Permission::HelpDesk)?;
    let text = clean(&r.text)?;
    let who = if admin.user.display_name.trim().is_empty() { admin.name().to_string() } else { admin.user.display_name.clone() };
    let m = s.db.add_chat(id, true, &who, &text)?;
    s.db.mark_chat_read(id)?;
    s.hub.wake(id);
    s.db.audit(admin.name(), "helpdesk.reply", &e.hostname, "Replied in help desk chat");
    Ok(Json(m))
}
