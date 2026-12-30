//! Packets saved with a security alert: how agents send them, what they say,
//! and the file Wireshark opens. Packets start at the IP header.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use serde::{Deserialize, Serialize};

/// Full packets are cut here. Nothing on a normal network is longer.
pub const MAX_PACKET: usize = 1600;
/// At most this much is saved with one alert.
pub const MAX_COUNT: usize = 5000;
pub const MAX_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Packet {
    /// Microseconds since 1970.
    pub at: i64,
    /// Length on the network. `data` can be shorter.
    pub len: u32,
    #[serde(with = "b64")]
    pub data: Vec<u8>,
}

mod b64 {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(v: &[u8], s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&STANDARD.encode(v))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<u8>, D::Error> {
        STANDARD.decode(String::deserialize(d)?).map_err(serde::de::Error::custom)
    }
}

/// What the headers say.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Headers {
    pub from: IpAddr,
    pub to: IpAddr,
    /// 6 is TCP, 17 is UDP.
    pub protocol: u8,
    pub from_port: u16,
    pub to_port: u16,
    /// TCP flags.
    pub flags: u8,
    /// Where the contents start.
    pub end: usize,
}

pub const SYN: u8 = 2;
pub const ACK: u8 = 16;

impl Headers {
    /// Read an IP packet. None when it isn't one, or is cut off too early.
    pub fn read(b: &[u8]) -> Option<Headers> {
        let (from, to, protocol, at): (IpAddr, IpAddr, u8, usize) = match b.first()? >> 4 {
            4 => {
                let at = (b[0] & 15) as usize * 4;
                if at < 20 || b.len() < at {
                    return None;
                }
                let a = |i: usize| Ipv4Addr::new(b[i], b[i + 1], b[i + 2], b[i + 3]).into();
                // Later fragments have no ports.
                let later = u16::from_be_bytes([b[6], b[7]]) & 0x1fff != 0;
                (a(12), a(16), if later { 255 } else { b[9] }, at)
            }
            6 => {
                if b.len() < 40 {
                    return None;
                }
                let a = |i: usize| Ipv6Addr::from(<[u8; 16]>::try_from(&b[i..i + 16]).unwrap_or_default()).into();
                (a(8), a(24), b[6], 40)
            }
            _ => return None,
        };
        let mut h = Headers { from, to, protocol, from_port: 0, to_port: 0, flags: 0, end: at };
        let t = &b[at..];
        if matches!(protocol, 6 | 17) && t.len() >= 8 {
            h.from_port = u16::from_be_bytes([t[0], t[1]]);
            h.to_port = u16::from_be_bytes([t[2], t[3]]);
            h.end = at + 8;
            if protocol == 6 {
                h.flags = *t.get(13)?;
                h.end = at + (t[12] >> 4) as usize * 4;
            }
        } else if matches!(protocol, 1 | 58) {
            h.end = at + 8;
        }
        Some(h)
    }

    /// Contents that are kept without asking for full packets: DNS and DHCP.
    pub fn is_lookup(&self) -> bool {
        self.protocol == 17 && [self.from_port, self.to_port].iter().any(|p| matches!(p, 53 | 67 | 68))
    }

    pub fn protocol_name(&self) -> &'static str {
        match self.protocol {
            _ if self.is_lookup() => {
                if self.from_port == 53 || self.to_port == 53 {
                    "DNS"
                } else {
                    "DHCP"
                }
            }
            6 => "TCP",
            17 => "UDP",
            1 | 58 => "ICMP",
            _ => "IP",
        }
    }

    /// One line about the packet, as Wireshark would put it.
    pub fn info(&self) -> String {
        if !matches!(self.protocol, 6 | 17) {
            return String::new();
        }
        let names = [(2, "SYN"), (16, "ACK"), (1, "FIN"), (4, "RST"), (8, "PSH"), (32, "URG")];
        let flags: Vec<&str> = names.iter().filter(|(b, _)| self.flags & b != 0).map(|(_, n)| *n).collect();
        let ports = format!("{} → {}", self.from_port, self.to_port);
        if flags.is_empty() {
            ports
        } else {
            format!("{ports} [{}]", flags.join(", "))
        }
    }
}

/// How much of a packet to keep.
pub fn keep(b: &[u8], h: &Headers, full: bool) -> usize {
    if full || h.is_lookup() {
        b.len().min(MAX_PACKET)
    } else {
        h.end.min(b.len())
    }
}

/// A .pcapng file. Each packet can carry a comment.
pub fn pcapng<'a>(packets: impl IntoIterator<Item = (&'a Packet, &'a str)>) -> Vec<u8> {
    fn block(out: &mut Vec<u8>, kind: u32, body: &[u8]) {
        let len = (body.len() + 12) as u32;
        out.extend(kind.to_le_bytes());
        out.extend(len.to_le_bytes());
        out.extend(body);
        out.extend(len.to_le_bytes());
    }
    fn pad(v: &mut Vec<u8>) {
        v.resize(v.len().div_ceil(4) * 4, 0);
    }
    let mut out = Vec::new();
    let mut section = Vec::new();
    section.extend(0x1a2b_3c4du32.to_le_bytes());
    section.extend([1, 0, 0, 0]); // version 1.0
    section.extend((-1i64).to_le_bytes()); // length not given
    block(&mut out, 0x0a0d_0d0a, &section);
    let mut interface = Vec::new();
    interface.extend([101, 0, 0, 0]); // packets start at the IP header
    interface.extend(0u32.to_le_bytes()); // no length limit
    block(&mut out, 1, &interface);
    for (p, comment) in packets {
        let at = p.at as u64;
        let mut b = Vec::with_capacity(p.data.len() + 40);
        b.extend(0u32.to_le_bytes());
        b.extend(((at >> 32) as u32).to_le_bytes());
        b.extend((at as u32).to_le_bytes());
        b.extend((p.data.len() as u32).to_le_bytes());
        b.extend(p.len.max(p.data.len() as u32).to_le_bytes());
        b.extend(&p.data);
        pad(&mut b);
        if !comment.is_empty() {
            b.extend(1u16.to_le_bytes());
            b.extend((comment.len() as u16).to_le_bytes());
            b.extend(comment.as_bytes());
            pad(&mut b);
            b.extend([0; 4]);
        }
        block(&mut out, 6, &b);
    }
    out
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// A small IPv4 TCP packet with contents.
    pub fn tcp(from: [u8; 4], to: [u8; 4], ports: (u16, u16), flags: u8, contents: &[u8]) -> Vec<u8> {
        let mut b = vec![0u8; 40];
        b[0] = 0x45;
        b[2..4].copy_from_slice(&((40 + contents.len()) as u16).to_be_bytes());
        b[8] = 64;
        b[9] = 6;
        b[12..16].copy_from_slice(&from);
        b[16..20].copy_from_slice(&to);
        b[20..22].copy_from_slice(&ports.0.to_be_bytes());
        b[22..24].copy_from_slice(&ports.1.to_be_bytes());
        b[32] = 5 << 4;
        b[33] = flags;
        b.extend(contents);
        b
    }

    #[test]
    fn reads_headers_and_drops_contents() {
        let b = tcp([10, 0, 0, 4], [203, 0, 113, 66], (50412, 443), SYN | ACK, b"secret");
        let h = Headers::read(&b).unwrap();
        assert_eq!((h.to.to_string().as_str(), h.info().as_str()), ("203.0.113.66", "50412 → 443 [SYN, ACK]"));
        assert_eq!((keep(&b, &h, false), keep(&b, &h, true)), (40, 46));
        let mut udp = b.clone();
        udp[9] = 17;
        udp[22..24].copy_from_slice(&53u16.to_be_bytes());
        let h = Headers::read(&udp).unwrap();
        assert_eq!((h.protocol_name(), keep(&udp, &h, false)), ("DNS", 46));
        for n in 0..b.len() {
            let _ = Headers::read(&b[..n]).map(|h| keep(&b[..n], &h, false));
        }
        assert!(Headers::read(b"").is_none() && Headers::read(&[0x4f; 20]).is_none());
    }

    #[test]
    fn writes_pcapng() {
        let p = Packet { at: 1_798_378_004_000_001, len: 90, data: tcp([10, 0, 0, 4], [10, 0, 0, 5], (1, 2), SYN, b"abc") };
        let f = pcapng([(&p, "First contact"), (&p, "")]);
        assert_eq!(&f[..4], &[0x0a, 0x0d, 0x0d, 0x0a]);
        // Every block says its length at both ends.
        let (mut i, mut kinds) = (0, vec![]);
        while i < f.len() {
            let u = |at: usize| u32::from_le_bytes(f[at..at + 4].try_into().unwrap());
            let len = u(i + 4) as usize;
            assert_eq!((len % 4, u(i + len - 4) as usize), (0, len));
            kinds.push(u(i));
            i += len;
        }
        assert_eq!(kinds, [0x0a0d_0d0a, 1, 6, 6]);
    }
}
