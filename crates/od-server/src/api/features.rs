//! Optional Admin Center features (Settings › Features).
//!
//! **Server mode** turns off the service desk tools so the Admin Center only
//! shows the directory and the services this server runs. Turning a feature
//! off hides it in the Admin Center for everyone; its data and API stay as
//! they are, so turning it back on restores everything.

use axum::{extract::State, Json};
use serde::{Deserialize, Serialize};

use crate::auth::{Admin, Operator};
use crate::error::ApiResult;
use crate::AppState;

const META_KEY: &str = "features";

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Features {
    /// Help desk tickets and chat (the Help Desk page and its Overview cards).
    #[serde(default = "on")]
    pub helpdesk: bool,
}

fn on() -> bool {
    true
}

impl Default for Features {
    fn default() -> Self {
        Self { helpdesk: true }
    }
}

impl Features {
    /// Server mode: every optional feature is off.
    fn server_mode(&self) -> bool {
        !self.helpdesk
    }
}

fn load(s: &AppState) -> Features {
    s.db.meta_get(META_KEY).ok().flatten().and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default()
}

pub async fn get_features(State(s): State<AppState>, _op: Operator) -> Json<Features> {
    Json(load(&s))
}

pub async fn put_features(State(s): State<AppState>, admin: Admin, Json(f): Json<Features>) -> ApiResult<Json<Features>> {
    let before = load(&s);
    s.db.meta_set(META_KEY, &serde_json::to_string(&f).map_err(anyhow::Error::from)?)?;
    if before != f {
        let what = if f.server_mode() {
            "Server mode on: help desk hidden".to_string()
        } else {
            format!("Help desk {}", if f.helpdesk { "on" } else { "off" })
        };
        s.db.audit(admin.name(), "features.update", "Admin Center features", &what);
    }
    Ok(Json(f))
}
