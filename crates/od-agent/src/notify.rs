//! Showing endpoint notifications the way the admins set them up
//! (Settings › Endpoint notifications in the Admin Center).
//!
//! Every notification the agent shows goes through [`show`] or [`ask`]: the
//! text comes from the template for its type, and the delivery decides
//! between a native OS notification ([`crate::desktop::notify`]), the
//! agent's own notification list, or both. The list is shown in the agent's
//! Contact IT window; when that window isn't available (Help desk is off for
//! this device), in-app notifications are sent as native ones instead, so
//! nothing is lost.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, RwLock};
use std::time::Duration;

use od_core::notify::{NotificationKind, NotificationPolicy, Rendered};
use serde::{Deserialize, Serialize};

use crate::state::data_dir;

const KEEP: usize = 50;

static POLICY: RwLock<Option<NotificationPolicy>> = RwLock::new(None);
static INBOX: Mutex<Option<Vec<InAppNotice>>> = Mutex::new(None);
static IN_APP: AtomicBool = AtomicBool::new(false);
static CONTACT: RwLock<String> = RwLock::new(String::new());

/// A notification kept in the agent's list.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InAppNotice {
    pub id: u64,
    pub kind: NotificationKind,
    pub title: String,
    pub body: String,
    pub at: chrono::DateTime<chrono::Utc>,
    #[serde(default)]
    pub read: bool,
}

fn inbox_path() -> std::path::PathBuf {
    data_dir().join("notifications.json")
}

/// Use the templates from the latest check-in.
pub fn set_policy(p: NotificationPolicy) {
    *POLICY.write().unwrap_or_else(|e| e.into_inner()) = Some(p);
}

/// Whether the agent's own window (the Contact IT page) is running, and the
/// help desk contact text for `{{it.contact}}`.
pub fn set_in_app(available: bool, contact: &str) {
    IN_APP.store(available, Ordering::Relaxed);
    *CONTACT.write().unwrap_or_else(|e| e.into_inner()) = contact.to_string();
}

fn policy() -> NotificationPolicy {
    POLICY.read().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default()
}

async fn render(kind: NotificationKind, vars: &[(&str, &str)]) -> Rendered {
    let user = crate::desktop::console_user().await.map(|u| u.name).unwrap_or_default();
    let device = sysinfo::System::host_name().unwrap_or_default();
    let contact = CONTACT.read().unwrap_or_else(|e| e.into_inner()).clone();
    let mut all: Vec<(&str, &str)> = vars.to_vec();
    all.extend([("user.name", user.as_str()), ("device.name", device.as_str()), ("it.contact", contact.as_str())]);
    policy().render(kind, &all)
}

/// Show a notification of this type. `true` when it reached the user in at
/// least one place.
pub async fn show(kind: NotificationKind, vars: &[(&str, &str)]) -> bool {
    let r = render(kind, vars).await;
    let in_app = r.delivery.in_app() && IN_APP.load(Ordering::Relaxed);
    // No agent window to keep it in: fall back to a native notification.
    let native = r.delivery.native() || (r.delivery.in_app() && !in_app);
    if in_app {
        push(&r);
    }
    let shown = native && crate::desktop::notify(&r.title, &r.body).await;
    shown || in_app
}

/// Ask the signed-in user a yes/no question of this type (always a dialog).
pub async fn ask(kind: NotificationKind, vars: &[(&str, &str)], yes: &str, no: &str, timeout: Duration) -> Option<bool> {
    let r = render(kind, vars).await;
    crate::desktop::ask(&r.title, &r.body, yes, no, timeout).await
}

fn with_inbox<T>(f: impl FnOnce(&mut Vec<InAppNotice>) -> T) -> T {
    let mut g = INBOX.lock().unwrap_or_else(|e| e.into_inner());
    let v = g.get_or_insert_with(|| std::fs::read(inbox_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default());
    f(v)
}

fn save(v: &[InAppNotice]) {
    let _ = od_core::private_fs::write(&inbox_path(), &serde_json::to_vec(v).unwrap_or_default());
}

fn push(r: &Rendered) {
    with_inbox(|v| {
        let id = v.last().map(|n| n.id + 1).unwrap_or(1);
        v.push(InAppNotice { id, kind: r.kind, title: r.title.clone(), body: r.body.clone(), at: chrono::Utc::now(), read: false });
        let n = v.len();
        if n > KEEP {
            v.drain(..n - KEEP);
        }
        save(v);
    });
}

/// Newest first, for the agent's window.
pub fn list() -> Vec<InAppNotice> {
    with_inbox(|v| v.iter().rev().cloned().collect())
}

/// Mark everything read (the user opened the list).
pub fn mark_read() {
    with_inbox(|v| {
        if v.iter().any(|n| !n.read) {
            v.iter_mut().for_each(|n| n.read = true);
            save(v);
        }
    });
}
