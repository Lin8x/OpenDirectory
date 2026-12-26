//! Vulnerability management: what the Endpoint Agent reports about installed
//! software, and what the Management Server finds in it.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// The oldest Endpoint Agent that reports its software and fixes findings.
pub const MIN_AGENT: &str = "0.25.0";

/// Package managers a [`PackageFix`] can name.
const FIX_MANAGERS: &[&str] = &["apt", "dnf", "winget", "brew", "brew_cask"];

/// One installed package or app.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct InstalledPackage {
    pub name: String,
    pub version: String,
    /// The source package it was built from (Debian and Ubuntu), which is
    /// what their security trackers name.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub source: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub source_version: String,
    /// apt, dnf, winget, brew, brew_cask, or empty when no package manager
    /// on the endpoint can update it.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub manager: String,
    /// The package manager's own id, when it isn't `name`.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
    /// The version an update would install, if one is available now.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub candidate: String,
}

impl InstalledPackage {
    pub fn package_id(&self) -> &str {
        if self.id.is_empty() {
            &self.name
        } else {
            &self.id
        }
    }
}

/// A security advisory the package manager itself says applies (dnf).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Advisory {
    pub cve: String,
    pub package: String,
    /// The version that fixes it.
    pub fixed: String,
    /// The vendor's rating, such as Important.
    #[serde(default)]
    pub severity: String,
}

/// Everything the server needs to look for known vulnerabilities.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SoftwareSnapshot {
    /// `ID` from os-release (ubuntu, debian, fedora…), `windows` or `macos`.
    pub platform: String,
    /// `VERSION_ID`, the macOS version, or the Windows build with its update
    /// revision, such as 10.0.26200.9445.
    pub version: String,
    /// The Ubuntu release a derivative (Mint, Pop!_OS…) is built on.
    #[serde(default)]
    pub ubuntu_codename: String,
    #[serde(default)]
    pub arch: String,
    /// Windows Server rather than a client edition.
    #[serde(default)]
    pub server: bool,
    pub packages: Vec<InstalledPackage>,
    #[serde(default)]
    pub advisories: Vec<Advisory>,
    /// A newer kernel is installed but the old one is still running.
    #[serde(default)]
    pub kernel_restart: bool,
    #[serde(default)]
    pub notes: Vec<String>,
}

/// One package to update with the package manager that owns it.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct PackageFix {
    pub manager: String,
    pub name: String,
}

impl PackageFix {
    pub fn validate(&self) -> Result<(), String> {
        if !FIX_MANAGERS.contains(&self.manager.as_str()) {
            return Err(format!("{:?} isn't a package manager this can use", self.manager));
        }
        crate::manage::check_name("package name", &self.name, ".-_+@/:~")
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    /// Nobody has rated it yet.
    #[default]
    Unrated,
    Low,
    Medium,
    High,
    Critical,
}

impl Severity {
    /// The CVSS v3 qualitative scale.
    pub fn from_score(s: f64) -> Severity {
        match s {
            s if s >= 9.0 => Severity::Critical,
            s if s >= 7.0 => Severity::High,
            s if s >= 4.0 => Severity::Medium,
            s if s > 0.0 => Severity::Low,
            _ => Severity::Unrated,
        }
    }
    /// A vendor's word for it (Red Hat's Important and Moderate, and so on).
    pub fn from_word(w: &str) -> Severity {
        match w.trim().to_ascii_lowercase().as_str() {
            "critical" => Severity::Critical,
            "important" | "high" => Severity::High,
            "moderate" | "medium" => Severity::Medium,
            "low" | "negligible" => Severity::Low,
            _ => Severity::Unrated,
        }
    }
}

/// A known vulnerability on one endpoint.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Finding {
    pub endpoint_id: Uuid,
    pub cve: String,
    /// The affected package, app or operating system.
    pub package: String,
    pub installed: String,
    /// The version that fixes it. Empty: no fix is available yet.
    pub fixed: String,
    pub severity: Severity,
    pub score: Option<f64>,
    /// Listed as exploited in the wild (CISA KEV, Microsoft or Apple).
    pub exploited: bool,
    pub title: String,
    /// Where it was matched: osv, nvd, msrc, apple or dnf.
    pub source: String,
    /// Packages to update. Empty with `os_update` false means an update has
    /// to be installed by hand.
    #[serde(default)]
    pub packages: Vec<PackageFix>,
    /// Fixed by an operating system update.
    #[serde(default)]
    pub os_update: bool,
    /// The fix only takes effect after a restart.
    #[serde(default)]
    pub needs_restart: bool,
}

impl Finding {
    /// Can the agent install the fix?
    pub fn fixable(&self) -> bool {
        !self.fixed.is_empty() && (self.os_update || !self.packages.is_empty())
    }
}

/// Compare dotted versions number by number ("26.00" > "25.01").
pub fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    let parts = |v: &str| -> Vec<u64> {
        let mut p: Vec<u64> = v
            .trim()
            .trim_start_matches(['v', 'V'])
            .split(|c: char| !c.is_ascii_digit())
            .filter(|s| !s.is_empty())
            .map(|s| s.parse().unwrap_or(u64::MAX))
            .collect();
        while p.last() == Some(&0) {
            p.pop();
        }
        p
    };
    parts(a).cmp(&parts(b))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cmp::Ordering::*;

    #[test]
    fn versions_compare_by_number() {
        assert_eq!(compare_versions("146.0", "146.0.1"), Less);
        assert_eq!(compare_versions("26.00", "25.01"), Greater);
        assert_eq!(compare_versions("10.0.26200.9445", "10.0.26200.10248"), Less);
        assert_eq!(compare_versions("27.2", "27.2.0"), Equal);
    }

    #[test]
    fn fixes_cant_smuggle_options() {
        let f = |m: &str, n: &str| PackageFix { manager: m.into(), name: n.into() }.validate();
        assert!(f("apt", "libssl3t64").is_ok());
        assert!(f("winget", "Mozilla.Firefox").is_ok());
        assert!(f("apt", "--allow-downgrades").is_err());
        assert!(f("apt", "a b").is_err());
        assert!(f("sh", "x").is_err());
    }
}
