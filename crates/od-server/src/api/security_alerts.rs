//! Security Alerts: the open and closed lists, closing one, and settings.
//! Delegated operators see the alerts of their own endpoints.

use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::Json;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use od_core::netwatch::{NetworkFinding, SavePackets, WatchConfig};
use od_core::packets::{Headers, Packet};
use od_core::OsFamily;

use crate::auth::{Admin, EndpointCaller, Operator};
use crate::error::{ApiError, ApiResult};
use crate::rbac::Permission;
use crate::security::{self, Alert, Detection, Reason, Settings, DETECTIONS};
use crate::AppState;

#[derive(Serialize)]
pub struct View {
    #[serde(flatten)]
    alert: Alert,
    /// The endpoint's current name.
    hostname: Option<String>,
}

#[derive(Serialize)]
pub struct List {
    enabled: bool,
    alerts: Vec<View>,
    detections: &'static [Detection],
    threat_list: Option<security::ThreatListInfo>,
    /// Endpoints whose agent watches connections, of those that can.
    agents_watching: usize,
    agents: usize,
}

#[derive(Deserialize)]
pub struct Filter {
    #[serde(default)]
    closed: bool,
    endpoint: Option<Uuid>,
}

pub async fn list(State(s): State<AppState>, op: Operator, Query(f): Query<Filter>) -> ApiResult<Json<List>> {
    let endpoints: Vec<_> = s.db.list_endpoints()?.into_iter().filter(|e| op.access.sees_endpoint(e)).collect();
    let watching = s.db.network_watching()?;
    let can: Vec<Uuid> = endpoints.iter().filter(|e| e.unenrolled_at.is_none() && e.os != OsFamily::Android).map(|e| e.id).collect();
    let names: HashMap<Uuid, String> = endpoints.into_iter().map(|e| (e.id, e.hostname)).collect();
    let alerts =
        s.db.security_alerts(f.closed)?
            .into_iter()
            .filter(|a| f.endpoint.is_none() || a.endpoint_id == f.endpoint)
            .filter(|a| op.access.domain_admin || a.endpoint_id.is_some_and(|id| names.contains_key(&id)))
            .map(|alert| View { hostname: alert.endpoint_id.and_then(|id| names.get(&id).cloned()), alert })
            .collect();
    Ok(Json(List {
        enabled: security::settings(&s.db).enabled,
        alerts,
        detections: &DETECTIONS,
        threat_list: security::threat_list_info(&s.db),
        agents_watching: can.iter().filter(|id| watching.contains(id)).count(),
        agents: can.len(),
    }))
}

#[derive(Deserialize)]
pub struct Close {
    reason: Reason,
    #[serde(default)]
    note: String,
}

pub async fn close(State(s): State<AppState>, admin: Admin, Path(id): Path<i64>, Json(c): Json<Close>) -> ApiResult<Json<Alert>> {
    let a = s.db.security_alert(id)?.ok_or_else(|| ApiError::not_found("Alert"))?;
    let note: String = c.note.trim().chars().take(1000).collect();
    if !s.db.security_close(id, admin.name(), c.reason, &note)? {
        return Err(ApiError::conflict("Someone already closed this alert"));
    }
    let why = match c.reason {
        Reason::Resolved => "Real, dealt with",
        Reason::FalseAlarm => "False alarm",
        Reason::Expected => "Expected, won't alert again",
    };
    s.db.audit(admin.name(), "security.close", &a.title, &if note.is_empty() { why.to_string() } else { format!("{why}: {note}") });
    Ok(Json(s.db.security_alert(id)?.ok_or_else(|| ApiError::not_found("Alert"))?))
}

/// Alert again for something that was closed as expected.
pub async fn unmute(State(s): State<AppState>, admin: Admin, Path(id): Path<i64>) -> ApiResult<Json<Alert>> {
    let a = s.db.security_alert(id)?.ok_or_else(|| ApiError::not_found("Alert"))?;
    if s.db.security_unmute(id)? {
        s.db.audit(admin.name(), "security.unmute", &a.title, "Alerts again");
    }
    Ok(Json(s.db.security_alert(id)?.ok_or_else(|| ApiError::not_found("Alert"))?))
}

#[derive(Deserialize)]
pub struct Have {
    #[serde(default)]
    have: String,
}

pub async fn agent_config(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Query(q): Query<Have>,
) -> ApiResult<Json<WatchConfig>> {
    Ok(Json(security::agent_config(&s, auth.id, &q.have)?))
}

pub async fn agent_findings(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Json(found): Json<Vec<NetworkFinding>>,
) -> Json<serde_json::Value> {
    let alerts: Vec<Option<i64>> = found.iter().take(100).map(|f| security::network_found(&s, auth.id, f)).collect();
    Json(serde_json::json!({ "alerts": alerts }))
}

/// The packets behind an alert, from the endpoint the alert is about.
pub async fn agent_packets(
    State(s): State<AppState>,
    EndpointCaller(auth): EndpointCaller,
    Path(alert): Path<i64>,
    Json(packets): Json<Vec<Packet>>,
) -> ApiResult<Json<serde_json::Value>> {
    let v = security::settings(&s.db);
    let a = s.db.security_alert(alert)?.filter(|a| a.endpoint_id == Some(auth.id)).ok_or_else(|| ApiError::not_found("Alert"))?;
    if v.enabled && v.packets != SavePackets::Off && a.closed.is_none() && !s.replication.is_replica() {
        s.db.packets_save(&s.sealer, alert, packets)?;
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}

/// The alert, its packets and why some of them matter, for someone who may see packets.
fn saved_packets(s: &AppState, op: &Operator, id: i64) -> ApiResult<(Alert, String, Vec<Packet>, Vec<&'static str>)> {
    let a = s.db.security_alert(id)?.ok_or_else(|| ApiError::not_found("Alert"))?;
    let e = a.endpoint_id.map(|e| s.db.get_endpoint(e)).transpose()?.flatten().ok_or_else(|| ApiError::not_found("Alert"))?;
    op.need_endpoint(&e, Permission::CapturePackets)?;
    let packets = s.db.packets(&s.sealer, id)?;
    if packets.is_empty() {
        return Err(ApiError::not_found("Packets"));
    }
    let why = security::explain(&a.detection, &packets);
    Ok((a, e.hostname, packets, why))
}

#[derive(Serialize)]
pub struct PacketRow {
    /// Microseconds since 1970.
    at: i64,
    from: String,
    to: String,
    protocol: &'static str,
    bytes: u32,
    info: String,
    why: &'static str,
}

/// Rows shown on the page. The file has them all.
const SHOWN: usize = 1000;

pub async fn packets(State(s): State<AppState>, op: Operator, Path(id): Path<i64>) -> ApiResult<Json<serde_json::Value>> {
    let (a, host, packets, why) = saved_packets(&s, &op, id)?;
    s.db.audit(op.name(), "security.packets", &host, &format!("Viewed the packets of: {}", a.title));
    let rows: Vec<PacketRow> = packets
        .iter()
        .zip(&why)
        .take(SHOWN)
        .filter_map(|(p, why)| {
            let h = Headers::read(&p.data)?;
            let name = h.is_lookup().then(|| crate::netsvc::dns::parse_question(p.data.get(h.end..)?)).flatten().map(|q| q.name);
            let info =
                name.map(|n| format!("{} {n}", if h.from_port == 53 { "Answer for" } else { "Lookup of" })).unwrap_or_else(|| h.info());
            Some(PacketRow {
                at: p.at,
                from: h.from.to_string(),
                to: h.to.to_string(),
                protocol: h.protocol_name(),
                bytes: p.len,
                info,
                why,
            })
        })
        .collect();
    Ok(Json(serde_json::json!({
        "title": a.title, "hostname": host, "endpoint_id": a.endpoint_id, "count": packets.len(),
        "bytes": packets.iter().map(|p| p.data.len()).sum::<usize>(),
        "first": packets.first().map(|p| p.at), "last": packets.last().map(|p| p.at), "rows": rows,
    })))
}

/// All packets as a .pcapng file, for Wireshark.
pub async fn packets_file(State(s): State<AppState>, op: Operator, Path(id): Path<i64>) -> ApiResult<Json<serde_json::Value>> {
    use base64::Engine;
    let (a, host, packets, why) = saved_packets(&s, &op, id)?;
    s.db.audit(op.name(), "security.packets", &host, &format!("Downloaded the packets of: {}", a.title));
    let file = od_core::packets::pcapng(packets.iter().zip(why));
    Ok(Json(serde_json::json!({
        "name": format!("alert-{id}-{host}.pcapng"), "data": base64::engine::general_purpose::STANDARD.encode(file),
    })))
}

pub async fn get_settings(State(s): State<AppState>, _op: Operator) -> Json<Settings> {
    Json(security::settings(&s.db))
}

pub async fn put_settings(State(s): State<AppState>, admin: Admin, Json(v): Json<Settings>) -> ApiResult<Json<Settings>> {
    if let Some(x) = v.off.iter().find(|x| security::detection(x).is_none()) {
        return Err(ApiError::bad_request(format!("There is no detection called {x}")));
    }
    let before = security::settings(&s.db);
    security::save_settings(&s, &v)?;
    if before != v {
        let off: Vec<&str> = v.off.iter().filter_map(|x| security::detection(x)).map(|d| d.name).collect();
        let packets = match (v.packets, v.full_packets) {
            (SavePackets::Off, _) => "no packets saved",
            (_, false) => "packet headers saved",
            (_, true) => "full packets saved",
        };
        let mut what = if v.enabled { "On".to_string() } else { "Off".into() };
        if !off.is_empty() {
            what += &format!("; not watching: {}", off.join(", "));
        }
        what += &format!("; {packets}");
        s.db.audit(admin.name(), "settings.security_alerts", "Security Alerts", &what);
    }
    Ok(Json(v))
}
