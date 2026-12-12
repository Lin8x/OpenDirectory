//! Settings › Endpoint notifications: the text and delivery of every
//! notification the Endpoint Agent shows device users.
//!
//! Only what differs from the defaults is stored (meta key
//! `endpoint_notifications`) and sent to agents with each check-in. The
//! catalog (names, defaults, variables with sample values) comes from
//! `od_core::notify`, so the Admin Center can show previews.

use axum::{extract::State, Json};
use od_core::notify::{NotificationPolicy, ALL_KINDS, COMMON_VARIABLES, MAX_BODY, MAX_TITLE};
use serde_json::{json, Value};

use crate::auth::{Admin, Operator};
use crate::error::{ApiError, ApiResult};
use crate::AppState;

const META_KEY: &str = "endpoint_notifications";

/// The policy sent to agents. A broken stored value falls back to defaults.
pub fn load(s: &AppState) -> NotificationPolicy {
    s.db.meta_get(META_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
}

/// What agents get: like [`load`], with `{{organization}}` already filled
/// in, because agents don't know the organization's name.
pub fn for_agents(s: &AppState) -> NotificationPolicy {
    let mut p = load(s);
    let org = s.db.meta_get("organization").ok().flatten().unwrap_or_default();
    for t in &mut p.templates {
        for v in [&mut t.title, &mut t.body].into_iter().flatten() {
            *v = v.replace("{{organization}}", &org).replace("{{ organization }}", &org);
        }
    }
    p
}

fn view(p: &NotificationPolicy) -> Value {
    let types: Vec<Value> = ALL_KINDS
        .iter()
        .map(|k| {
            let i = k.info();
            let (title, body, delivery) = p.effective(*k);
            json!({
                "kind": k,
                "name": i.name,
                "description": i.description,
                "default": { "title": i.title, "body": i.body, "delivery": i.delivery },
                "title": title,
                "body": body,
                "delivery": delivery,
                "delivery_fixed": i.delivery_fixed,
                "variables": i.variables.iter().map(|(n, v)| json!({ "name": n, "sample": v })).collect::<Vec<_>>(),
            })
        })
        .collect();
    json!({
        "types": types,
        "common_variables": COMMON_VARIABLES.iter().map(|(n, v)| json!({ "name": n, "sample": v })).collect::<Vec<_>>(),
        "max_title": MAX_TITLE,
        "max_body": MAX_BODY,
        "templates": p.templates,
    })
}

pub async fn get_settings(State(s): State<AppState>, _op: Operator) -> Json<Value> {
    Json(view(&load(&s)))
}

/// Replace the changes. Send `{"templates": []}` to go back to all defaults.
pub async fn put_settings(State(s): State<AppState>, admin: Admin, Json(p): Json<NotificationPolicy>) -> ApiResult<Json<Value>> {
    let p = p.validate().map_err(ApiError::bad_request)?;
    let before = load(&s);
    s.db.meta_set(META_KEY, &serde_json::to_string(&p).map_err(anyhow::Error::from)?)?;
    if before != p {
        let changed: Vec<&str> = ALL_KINDS.iter().filter(|k| before.effective(**k) != p.effective(**k)).map(|k| k.info().name).collect();
        s.db.audit(admin.name(), "endpoint_notifications.update", "Endpoint notifications", &changed.join(", "));
    }
    Ok(Json(view(&p)))
}
