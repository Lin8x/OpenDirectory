//! Security Alerts on the endpoint: what the server tells each agent to
//! watch for, and what an agent reports. Agents compare their own connections
//! and send only what matches; nothing else leaves the endpoint.

use std::collections::BTreeSet;
use std::net::IpAddr;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// A program reached a network on the threat list.
pub const THREAT_LIST: &str = "threat_list";
/// A program tried many addresses on the local network.
pub const SCAN: &str = "network_scan";
/// A program that wasn't seen before accepts connections from the network.
pub const LISTENER: &str = "new_listener";
/// A program contacts the same address at regular intervals.
pub const BEACON: &str = "regular_contact";
/// Repeated failed sign-ins to the endpoint itself, over SSH or Remote Desktop.
pub const HOST_SIGN_IN: &str = "endpoint_sign_in";
/// Everything agents watch for.
pub const AGENT_DETECTIONS: [&str; 5] = [THREAT_LIST, SCAN, LISTENER, BEACON, HOST_SIGN_IN];

/// When agents save the packets behind an alert.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SavePackets {
    #[default]
    Off,
    /// From the alert on.
    After,
    /// From just before the alert, which needs all packet headers of the last minutes in memory.
    Before,
}

/// Answer to `GET /agent/network-watch`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct WatchConfig {
    #[serde(default)]
    pub enabled: bool,
    /// Detections that are turned off.
    #[serde(default)]
    pub off: BTreeSet<String>,
    #[serde(default)]
    pub packets: SavePackets,
    /// Whole packets, not just headers, DNS and DHCP.
    #[serde(default)]
    pub full_packets: bool,
    #[serde(default)]
    pub list_version: String,
    /// The threat list, unless the agent already has this version.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub networks: Option<Vec<String>>,
}

/// The program behind a finding. Fields the agent couldn't read are empty.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Program {
    pub pid: u32,
    pub path: String,
    /// With values that look like passwords hidden.
    pub command: String,
    pub user: String,
    pub parent: String,
    pub started: Option<DateTime<Utc>>,
    pub sha256: String,
}

/// One thing an agent found, sent with `POST /agent/network-findings`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct NetworkFinding {
    pub detection: String,
    pub program: Program,
    /// The address contacted, if there is one.
    pub remote: Option<IpAddr>,
    pub port: u16,
    /// Connections seen, or addresses tried.
    pub count: u32,
    /// Some of the addresses tried.
    pub sample: Vec<IpAddr>,
    pub interval_secs: u32,
    /// For sign-ins: the account, what it signed in to, and whether one worked in the end.
    pub account: String,
    pub service: String,
    pub worked: bool,
    pub at: DateTime<Utc>,
}

/// Is this address on a private or local network?
pub fn is_private(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(v) => v.is_private() || v.is_loopback() || v.is_link_local() || (v.octets()[0] == 100 && v.octets()[1] & 0xc0 == 64),
        IpAddr::V6(v) => v.is_loopback() || v.segments()[0] & 0xfe00 == 0xfc00 || v.segments()[0] & 0xffc0 == 0xfe80,
    }
}

fn key(ip: IpAddr) -> (bool, u128) {
    match ip.to_canonical() {
        IpAddr::V4(v) => (false, u32::from(v) as u128),
        IpAddr::V6(v) => (true, u128::from(v)),
    }
}

/// Networks in CIDR notation, for fast lookups.
#[derive(Debug, Clone, Default)]
pub struct Networks {
    ranges: Vec<((bool, u128), (bool, u128))>,
}

impl Networks {
    /// Entries that aren't networks are left out.
    pub fn new<'a>(list: impl IntoIterator<Item = &'a str>) -> Networks {
        let mut ranges: Vec<_> = list
            .into_iter()
            .filter_map(|n| {
                let (ip, bits) = n.trim().split_once('/')?;
                let (ip, bits): (IpAddr, u32) = (ip.parse().ok()?, bits.parse().ok()?);
                let width = if ip.is_ipv4() { 32 } else { 128 };
                if bits == 0 || bits > width {
                    return None;
                }
                let (six, n) = key(ip);
                let host = if bits == width { 0 } else { (1u128 << (width - bits)) - 1 };
                Some(((six, n & !host), (six, n | host)))
            })
            .collect();
        ranges.sort_unstable();
        // Overlapping entries become one, so looking at one range is enough.
        let mut merged: Vec<((bool, u128), (bool, u128))> = Vec::with_capacity(ranges.len());
        for r in ranges {
            match merged.last_mut() {
                Some(l) if r.0 <= l.1 => l.1 = l.1.max(r.1),
                _ => merged.push(r),
            }
        }
        Networks { ranges: merged }
    }

    pub fn contains(&self, ip: IpAddr) -> bool {
        let k = key(ip);
        let i = self.ranges.partition_point(|r| r.0 <= k);
        i > 0 && k <= self.ranges[i - 1].1
    }

    pub fn len(&self) -> usize {
        self.ranges.len()
    }

    pub fn is_empty(&self) -> bool {
        self.ranges.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn networks_match_their_own_addresses_only() {
        let n = Networks::new(["203.0.113.0/24", "198.51.100.0/22", "198.51.100.128/25", "2001:db8:5::/48", "nonsense", "0.0.0.0/0"]);
        assert_eq!(n.len(), 3);
        for (ip, yes) in [
            ("203.0.113.0", true),
            ("203.0.113.255", true),
            ("203.0.114.0", false),
            ("198.51.103.9", true),
            ("::ffff:203.0.113.7", true),
            ("2001:db8:5:ffff::1", true),
            ("2001:db8:6::1", false),
            ("::cb00:7107", false),
        ] {
            assert_eq!(n.contains(ip.parse().unwrap()), yes, "{ip}");
        }
    }

    #[test]
    fn private_addresses() {
        for (ip, yes) in
            [("10.1.2.3", true), ("100.64.0.1", true), ("100.128.0.1", false), ("fd00::1", true), ("fe80::1", true), ("8.8.8.8", false)]
        {
            assert_eq!(is_private(ip.parse().unwrap()), yes, "{ip}");
        }
    }
}
