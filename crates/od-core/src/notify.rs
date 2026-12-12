//! Endpoint notifications: what the Endpoint Agent shows the people using a
//! device, and how.
//!
//! Each notification type has a title and message template with
//! `{{variable}}` placeholders, and a delivery channel: a native OS
//! notification (Windows toast, macOS Notification Center, a libnotify
//! desktop notification on Linux, an Android notification), the agent's own
//! in-app notification list, or both. Admins change them in the Admin Center
//! (Settings › Endpoint notifications); the server only stores what differs
//! from the defaults and sends it to agents with every check-in.
//!
//! Prompts that need an answer (the remote session request) always show as a
//! dialog. The "IT is connected" bar, the camera and microphone indicator and
//! blackout messages are not notifications and can't be changed here.

use serde::{Deserialize, Serialize};

/// Longest title, in characters.
pub const MAX_TITLE: usize = 120;
/// Longest message, in characters.
pub const MAX_BODY: usize = 500;

/// Every notification type the agent sends.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NotificationKind {
    /// "Send a message" from the Admin Center (the NotifyUser job).
    ItMessage,
    /// A technician answered a Contact IT chat.
    HelpdeskReply,
    /// Remote session consent is Notify: a session started.
    SessionStarted,
    /// Remote session consent is Ask: the user must allow the session.
    SessionRequest,
    /// A technician changed something (stopped a service, removed an app)
    /// and consent is Notify or Ask.
    ItChange,
    /// A type from a newer server; agents skip it.
    #[serde(other)]
    Unknown,
}

/// Where a notification shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Delivery {
    /// A native OS notification.
    Native,
    /// The agent's own notification list. Agents with no window (hidden
    /// agents, Android) send a native notification instead.
    InApp,
    /// A native notification that also stays in the agent's list.
    Both,
    /// A dialog the user must answer. Fixed for types that ask something.
    Prompt,
}

impl Delivery {
    pub fn native(self) -> bool {
        matches!(self, Delivery::Native | Delivery::Both)
    }
    pub fn in_app(self) -> bool {
        matches!(self, Delivery::InApp | Delivery::Both)
    }
}

/// The built-in text and delivery of one type, plus what admins can use.
#[derive(Debug, Clone, Serialize)]
pub struct NotificationType {
    pub kind: NotificationKind,
    pub name: &'static str,
    pub description: &'static str,
    pub title: &'static str,
    pub body: &'static str,
    pub delivery: Delivery,
    /// Variables this type fills in, with a sample value for previews.
    pub variables: Vec<(&'static str, &'static str)>,
    /// The delivery can't be changed (prompts).
    pub delivery_fixed: bool,
}

/// Variables every type can use, with sample values.
pub const COMMON_VARIABLES: &[(&str, &str)] =
    &[("user.name", "achen"), ("device.name", "LT-AVERY-01"), ("organization", "Contoso"), ("it.contact", "x4357")];

pub const ALL_KINDS: &[NotificationKind] = &[
    NotificationKind::ItMessage,
    NotificationKind::HelpdeskReply,
    NotificationKind::SessionStarted,
    NotificationKind::SessionRequest,
    NotificationKind::ItChange,
];

impl NotificationKind {
    /// The built-in defaults. These match what agents showed before the
    /// templates could be changed.
    pub fn info(self) -> NotificationType {
        use NotificationKind::*;
        let t = |name, description, title, body, delivery, variables: Vec<(&'static str, &'static str)>| NotificationType {
            kind: self,
            name,
            description,
            title,
            body,
            delivery,
            variables,
            delivery_fixed: delivery == Delivery::Prompt,
        };
        match self {
            ItMessage => t(
                "Message from IT",
                "Sent with Send a message on an endpoint.",
                "{{message.title}}",
                "{{message.body}}",
                Delivery::Native,
                vec![
                    ("message.title", "Printer maintenance tonight"),
                    ("message.body", "The 3rd floor printers are offline from 18:00 to 20:00."),
                ],
            ),
            HelpdeskReply => t(
                "Help Desk chat reply",
                "When a technician answers a Contact IT chat.",
                "{{technician.name}} from IT{{more}}",
                "{{message.body}}",
                Delivery::Native,
                vec![
                    ("technician.name", "Jordan Smith"),
                    ("message.body", "Try signing out and back in, then open Outlook again."),
                    ("more", " (+2 more)"),
                ],
            ),
            SessionStarted => t(
                "Remote session started",
                "Remote session consent is Notify: tells the user a session started.",
                "Remote session started",
                "{{technician.name}} from IT started a {{session.type}} session on this device.",
                Delivery::Native,
                vec![("technician.name", "Jordan Smith"), ("session.type", "remote desktop")],
            ),
            SessionRequest => t(
                "Remote session request",
                "Remote session consent is Ask: the user must allow the session.",
                "Allow remote session?",
                "{{technician.name}} from IT wants to start a {{session.type}} session on this device. Allow it?",
                Delivery::Prompt,
                vec![("technician.name", "Jordan Smith"), ("session.type", "remote desktop")],
            ),
            ItChange => t(
                "Change made by IT",
                "When a technician stops a service, removes an app or similar, and consent is Notify or Ask.",
                "Change made by IT",
                "{{technician.name}} from IT: {{change.summary}}",
                Delivery::Native,
                vec![("technician.name", "Jordan Smith"), ("change.summary", "Restart the Print Spooler service")],
            ),
            Unknown => t("Unknown", "", "", "", Delivery::Native, vec![]),
        }
    }
}

/// One admin change to a type. Missing fields keep the default.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NotificationTemplate {
    pub kind: NotificationKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delivery: Option<Delivery>,
}

/// Everything admins changed. Empty means all defaults.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct NotificationPolicy {
    #[serde(default)]
    pub templates: Vec<NotificationTemplate>,
}

/// A notification ready to show.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Rendered {
    pub kind: NotificationKind,
    pub title: String,
    pub body: String,
    pub delivery: Delivery,
}

impl NotificationPolicy {
    /// The title, message and delivery in force for `kind`.
    pub fn effective(&self, kind: NotificationKind) -> (String, String, Delivery) {
        let info = kind.info();
        let o = self.templates.iter().find(|t| t.kind == kind);
        let title = o.and_then(|t| t.title.clone()).unwrap_or_else(|| info.title.to_string());
        let body = o.and_then(|t| t.body.clone()).unwrap_or_else(|| info.body.to_string());
        let delivery = if info.delivery_fixed { info.delivery } else { o.and_then(|t| t.delivery).unwrap_or(info.delivery) };
        (title, body, delivery)
    }

    /// Fill in the templates for `kind`. Unknown variables become empty.
    pub fn render(&self, kind: NotificationKind, vars: &[(&str, &str)]) -> Rendered {
        let (title, body, delivery) = self.effective(kind);
        let mut t = fill(&title, vars);
        if t.trim().is_empty() {
            // A title can't be empty in most notification systems.
            t = kind.info().name.to_string();
        }
        Rendered { kind, title: t, body: fill(&body, vars), delivery }
    }

    /// Check an admin's changes. Drops entries equal to the defaults and
    /// returns the cleaned policy, or what's wrong.
    pub fn validate(&self) -> Result<NotificationPolicy, String> {
        let mut out: Vec<NotificationTemplate> = Vec::new();
        for t in &self.templates {
            if t.kind == NotificationKind::Unknown || !ALL_KINDS.contains(&t.kind) {
                return Err("Unknown notification type".into());
            }
            if out.iter().any(|o| o.kind == t.kind) {
                return Err(format!("{} is listed twice", t.kind.info().name));
            }
            let info = t.kind.info();
            let known: Vec<&str> = info.variables.iter().chain(COMMON_VARIABLES).map(|(n, _)| *n).collect();
            for (field, v, max) in [("Title", &t.title, MAX_TITLE), ("Message", &t.body, MAX_BODY)] {
                let Some(v) = v else { continue };
                if v.chars().count() > max {
                    return Err(format!("{}: {field} is longer than {max} characters", info.name));
                }
                if field == "Title" && v.trim().is_empty() {
                    return Err(format!("{}: the title can't be empty", info.name));
                }
                for name in variables(v) {
                    if !known.contains(&name) {
                        return Err(format!("{}: {{{{{name}}}}} isn't a variable for this notification", info.name));
                    }
                }
            }
            if info.delivery_fixed && t.delivery.is_some_and(|d| d != info.delivery) {
                return Err(format!("{} always shows as a prompt", info.name));
            }
            if !info.delivery_fixed && t.delivery == Some(Delivery::Prompt) {
                return Err(format!("{} can't be a prompt", info.name));
            }
            let keep = NotificationTemplate {
                kind: t.kind,
                title: t.title.clone().filter(|v| v != info.title),
                body: t.body.clone().filter(|v| v != info.body),
                delivery: t.delivery.filter(|d| *d != info.delivery),
            };
            if keep.title.is_some() || keep.body.is_some() || keep.delivery.is_some() {
                out.push(keep);
            }
        }
        out.sort_by_key(|t| t.kind);
        Ok(NotificationPolicy { templates: out })
    }
}

/// The `{{name}}` placeholders in a template.
pub fn variables(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = s;
    while let Some(i) = rest.find("{{") {
        let after = &rest[i + 2..];
        let Some(j) = after.find("}}") else { break };
        out.push(after[..j].trim());
        rest = &after[j + 2..];
    }
    out
}

/// Replace `{{name}}` with its value. Unknown names become empty.
pub fn fill(s: &str, vars: &[(&str, &str)]) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find("{{") {
        out.push_str(&rest[..i]);
        let after = &rest[i + 2..];
        let Some(j) = after.find("}}") else {
            out.push_str(&rest[i..]);
            return out;
        };
        let name = after[..j].trim();
        if let Some((_, v)) = vars.iter().find(|(n, _)| *n == name) {
            out.push_str(v);
        }
        rest = &after[j + 2..];
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_match_old_text() {
        let p = NotificationPolicy::default();
        let r = p.render(NotificationKind::SessionStarted, &[("technician.name", "Jordan"), ("session.type", "remote desktop")]);
        assert_eq!(r.title, "Remote session started");
        assert_eq!(r.body, "Jordan from IT started a remote desktop session on this device.");
        assert_eq!(r.delivery, Delivery::Native);
        let r = p.render(NotificationKind::HelpdeskReply, &[("technician.name", "Jordan"), ("message.body", "Hi"), ("more", "")]);
        assert_eq!(r.title, "Jordan from IT");
    }

    #[test]
    fn overrides_and_validation() {
        let p = NotificationPolicy {
            templates: vec![NotificationTemplate {
                kind: NotificationKind::ItChange,
                title: Some("Heads up from {{organization}} IT".into()),
                body: None,
                delivery: Some(Delivery::Both),
            }],
        }
        .validate()
        .unwrap();
        let r = p.render(
            NotificationKind::ItChange,
            &[("organization", "Contoso"), ("technician.name", "Jo"), ("change.summary", "Stop service")],
        );
        assert_eq!(r.title, "Heads up from Contoso IT");
        assert_eq!(r.body, "Jo from IT: Stop service");
        assert_eq!(r.delivery, Delivery::Both);

        let bad = |t: NotificationTemplate| NotificationPolicy { templates: vec![t] }.validate().is_err();
        let base = NotificationTemplate { kind: NotificationKind::ItMessage, title: None, body: None, delivery: None };
        assert!(bad(NotificationTemplate { body: Some("{{nope}}".into()), ..base.clone() }));
        assert!(bad(NotificationTemplate { title: Some(" ".into()), ..base.clone() }));
        assert!(bad(NotificationTemplate { body: Some("x".repeat(MAX_BODY + 1)), ..base.clone() }));
        assert!(bad(NotificationTemplate { delivery: Some(Delivery::Prompt), ..base.clone() }));
        assert!(bad(NotificationTemplate { kind: NotificationKind::SessionRequest, delivery: Some(Delivery::Native), ..base.clone() }));
        // Entries equal to the defaults are dropped.
        let same = NotificationTemplate { title: Some("{{message.title}}".into()), delivery: Some(Delivery::Native), ..base };
        assert!(NotificationPolicy { templates: vec![same] }.validate().unwrap().templates.is_empty());
    }

    #[test]
    fn fill_handles_odd_input() {
        assert_eq!(fill("a {{x}} b {{ y }} {{z", &[("x", "1"), ("y", "2")]), "a 1 b 2 {{z");
        assert_eq!(variables("{{a}} {{ b }}"), vec!["a", "b"]);
    }
}
