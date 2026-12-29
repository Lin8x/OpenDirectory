//! Security Alerts: the open and closed lists, closing one, and settings.
//! Delegated operators see the alerts of their own endpoints.

use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::Json;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::{Admin, Operator};
use crate::error::{ApiError, ApiResult};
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
}

#[derive(Deserialize)]
pub struct Filter {
    #[serde(default)]
    closed: bool,
    endpoint: Option<Uuid>,
}

pub async fn list(State(s): State<AppState>, op: Operator, Query(f): Query<Filter>) -> ApiResult<Json<List>> {
    let names: HashMap<Uuid, String> =
        s.db.list_endpoints()?.into_iter().filter(|e| op.access.sees_endpoint(e)).map(|e| (e.id, e.hostname)).collect();
    let alerts =
        s.db.security_alerts(f.closed)?
            .into_iter()
            .filter(|a| f.endpoint.is_none() || a.endpoint_id == f.endpoint)
            .filter(|a| op.access.domain_admin || a.endpoint_id.is_some_and(|id| names.contains_key(&id)))
            .map(|alert| View { hostname: alert.endpoint_id.and_then(|id| names.get(&id).cloned()), alert })
            .collect();
    Ok(Json(List { enabled: security::settings(&s.db).enabled, alerts, detections: &DETECTIONS }))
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
        let mut what = if v.enabled { "On".to_string() } else { "Off".into() };
        if !off.is_empty() {
            what += &format!("; not watching: {}", off.join(", "));
        }
        s.db.audit(admin.name(), "settings.security_alerts", "Security Alerts", &what);
    }
    Ok(Json(v))
}
