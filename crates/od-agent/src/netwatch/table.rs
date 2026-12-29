//! The operating system's list of TCP connections and who owns them.

use std::net::SocketAddr;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Conn {
    pub pid: u32,
    pub local: SocketAddr,
    pub remote: SocketAddr,
    pub listening: bool,
}

#[derive(Default)]
pub struct Reader {
    /// Which process has each socket. Only looked up for new sockets.
    #[cfg(target_os = "linux")]
    owners: std::collections::HashMap<u64, u32>,
}

#[cfg(target_os = "linux")]
mod linux {
    use std::collections::{HashMap, HashSet};
    use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

    use super::*;

    fn address(s: &str) -> Option<SocketAddr> {
        let (ip, port) = s.split_once(':')?;
        // The kernel prints each 32-bit word in the machine's byte order.
        let words: Vec<u32> = (0..ip.len() / 8).map(|i| u32::from_str_radix(ip.get(i * 8..i * 8 + 8)?, 16).ok()).collect::<Option<_>>()?;
        let bytes: Vec<u8> = words.iter().flat_map(|w| w.to_ne_bytes()).collect();
        let ip: IpAddr = match bytes.len() {
            4 => Ipv4Addr::from(<[u8; 4]>::try_from(bytes).ok()?).into(),
            16 => Ipv6Addr::from(<[u8; 16]>::try_from(bytes).ok()?).into(),
            _ => return None,
        };
        Some(SocketAddr::new(ip.to_canonical(), u16::from_str_radix(port, 16).ok()?))
    }

    /// Socket and inode for each line of /proc/net/tcp.
    pub fn parse(text: &str) -> Vec<(Conn, u64)> {
        text.lines()
            .skip(1)
            .filter_map(|l| {
                let f: Vec<&str> = l.split_whitespace().collect();
                let inode: u64 = f.get(9)?.parse().ok()?;
                // Closed sockets have no owner any more.
                (inode != 0).then_some(())?;
                Some((Conn { pid: 0, local: address(f[1])?, remote: address(f[2])?, listening: f[3] == "0A" }, inode))
            })
            .collect()
    }

    fn owners(wanted: &HashSet<u64>, into: &mut HashMap<u64, u32>) {
        for p in std::fs::read_dir("/proc").into_iter().flatten().flatten() {
            let Some(pid) = p.file_name().to_str().and_then(|n| n.parse::<u32>().ok()) else { continue };
            for fd in std::fs::read_dir(p.path().join("fd")).into_iter().flatten().flatten() {
                let Ok(link) = std::fs::read_link(fd.path()) else { continue };
                let inode = link.to_str().and_then(|l| l.strip_prefix("socket:[")?.strip_suffix(']')?.parse().ok());
                if let Some(i) = inode.filter(|i| wanted.contains(i)) {
                    // Child processes can hold the same socket: name the program that
                    // started them, but not systemd, which hands sockets to services.
                    let o = into.entry(i).or_insert(pid);
                    if *o == 1 || (pid != 1 && pid < *o) {
                        *o = pid;
                    }
                }
            }
        }
    }

    impl Reader {
        pub fn read(&mut self) -> anyhow::Result<Vec<Conn>> {
            let mut all = parse(&std::fs::read_to_string("/proc/net/tcp")?);
            // Missing when IPv6 is turned off.
            all.extend(parse(&std::fs::read_to_string("/proc/net/tcp6").unwrap_or_default()));
            let now: HashSet<u64> = all.iter().map(|x| x.1).collect();
            self.owners.retain(|i, _| now.contains(i));
            let new: HashSet<u64> = now.into_iter().filter(|i| !self.owners.contains_key(i)).collect();
            if !new.is_empty() {
                owners(&new, &mut self.owners);
                // Sockets of the kernel or another container have no owner here.
                for i in new {
                    self.owners.entry(i).or_insert(0);
                }
            }
            Ok(all.into_iter().map(|(c, i)| Conn { pid: self.owners[&i], ..c }).collect())
        }
    }

    #[cfg(all(test, target_endian = "little"))]
    mod tests {
        #[test]
        fn reads_proc_net_tcp() {
            let t = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n\
                \x20  0: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 4242 1 0 100 0 0 10 0\n\
                \x20  1: 0A00020A:D431 427100CB:01BB 01 00000000:00000000 00:00000000 00000000  1000        0 4243 1 0 20 4 30 10 -1\n\
                \x20  2: 0000000000000000FFFF00000A00020A:D431 0000000000000000FFFF0000427100CB:01BB 06 00000000:00000000 00:00000000 00000000  1000        0 0 1\n";
            let r = super::parse(t);
            assert_eq!(r.len(), 2);
            assert_eq!((r[0].0.local.to_string(), r[0].0.listening), ("127.0.0.1:8080".into(), true));
            assert_eq!((r[1].0.remote.to_string(), r[1].1), ("203.0.113.66:443".into(), 4243));
            assert_eq!(super::address("0000000000000000FFFF0000427100CB:01BB").unwrap().to_string(), "203.0.113.66:443");
        }
    }
}

#[cfg(windows)]
impl Reader {
    pub fn read(&mut self) -> anyhow::Result<Vec<Conn>> {
        use std::net::{Ipv4Addr, Ipv6Addr};
        use windows_sys::Win32::NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_ALL,
        };
        use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_INET6};
        const LISTEN: u32 = 2;
        const TIME_WAIT: u32 = 11;

        /// The rows after the table's leading count.
        fn rows<T: Copy>(family: u16) -> anyhow::Result<Vec<T>> {
            let mut size = 64 * 1024u32;
            for _ in 0..6 {
                // u64 keeps the buffer aligned for the rows.
                let mut buf = vec![0u64; (size as usize).div_ceil(8) + 512];
                size = (buf.len() * 8) as u32;
                // SAFETY: the buffer is `size` bytes and the call writes no more than that.
                let r = unsafe { GetExtendedTcpTable(buf.as_mut_ptr().cast(), &mut size, 0, family as u32, TCP_TABLE_OWNER_PID_ALL, 0) };
                match r {
                    0 => {
                        let base = buf.as_ptr().cast::<u8>();
                        // SAFETY: the table starts with a u32 count, then that many rows of 4-byte aligned T.
                        let n = unsafe { *base.cast::<u32>() } as usize;
                        let n = n.min((buf.len() * 8 - 4) / std::mem::size_of::<T>());
                        return Ok((0..n)
                            .map(|i| unsafe { base.add(4 + i * std::mem::size_of::<T>()).cast::<T>().read_unaligned() })
                            .collect());
                    }
                    122 => continue, // the table grew: ERROR_INSUFFICIENT_BUFFER
                    e => anyhow::bail!("GetExtendedTcpTable failed with {e}"),
                }
            }
            anyhow::bail!("the connection table keeps growing")
        }
        let port = |p: u32| u16::from_be(p as u16);
        let v4 = |a: u32, p: u32| SocketAddr::new(Ipv4Addr::from(a.to_ne_bytes()).into(), port(p));
        let v6 = |a: [u8; 16], p: u32| SocketAddr::new(std::net::IpAddr::from(Ipv6Addr::from(a)).to_canonical(), port(p));
        let mut out = Vec::new();
        for r in rows::<MIB_TCPROW_OWNER_PID>(AF_INET)?.into_iter().filter(|r| r.dwState != TIME_WAIT) {
            let listening = r.dwState == LISTEN;
            out.push(Conn {
                pid: r.dwOwningPid,
                local: v4(r.dwLocalAddr, r.dwLocalPort),
                remote: v4(r.dwRemoteAddr, r.dwRemotePort),
                listening,
            });
        }
        // Missing when IPv6 is turned off.
        for r in rows::<MIB_TCP6ROW_OWNER_PID>(AF_INET6).unwrap_or_default().into_iter().filter(|r| r.dwState != TIME_WAIT) {
            let listening = r.dwState == LISTEN;
            out.push(Conn {
                pid: r.dwOwningPid,
                local: v6(r.ucLocalAddr, r.dwLocalPort),
                remote: v6(r.ucRemoteAddr, r.dwRemotePort),
                listening,
            });
        }
        Ok(out)
    }
}

#[cfg(target_os = "macos")]
impl Reader {
    pub fn read(&mut self) -> anyhow::Result<Vec<Conn>> {
        let out =
            std::process::Command::new("/usr/sbin/lsof").args(["-nP", "-iTCP", "-FpnT"]).stdin(std::process::Stdio::null()).output()?;
        Ok(lsof(&String::from_utf8_lossy(&out.stdout)))
    }
}

/// Parse `lsof -nP -iTCP -FpnT`.
#[cfg(any(target_os = "macos", test))]
fn lsof(text: &str) -> Vec<Conn> {
    let address = |s: &str| -> Option<SocketAddr> {
        let (ip, port) = s.rsplit_once(':')?;
        let ip = match ip.trim_matches(['[', ']']) {
            "*" => std::net::Ipv6Addr::UNSPECIFIED.into(),
            // Link-local addresses can carry the interface after a %.
            x => x.split('%').next()?.parse::<std::net::IpAddr>().ok()?.to_canonical(),
        };
        Some(SocketAddr::new(ip, port.parse().ok()?))
    };
    let none = SocketAddr::new(std::net::Ipv6Addr::UNSPECIFIED.into(), 0);
    let (mut out, mut pid, mut name): (Vec<Conn>, u32, &str) = (vec![], 0, "");
    for l in text.lines() {
        if let Some(p) = l.strip_prefix('p') {
            pid = p.parse().unwrap_or(0);
        } else if let Some(n) = l.strip_prefix('n') {
            name = n;
        } else if let Some(state) = l.strip_prefix("TST=") {
            let (local, remote) = name.split_once("->").map(|(a, b)| (a, Some(b))).unwrap_or((name, None));
            let remote = remote.map_or(Some(none), address);
            if let (Some(local), Some(remote)) = (address(local), remote) {
                if state == "LISTEN" || remote.port() != 0 {
                    out.push(Conn { pid, local, remote, listening: state == "LISTEN" });
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_lsof() {
        let t = "p310\nf5\nn*:22\nTST=LISTEN\nTQR=0\nf7\nn[::1]:8021\nTST=LISTEN\np911\nf12\nn10.0.0.4:50112->203.0.113.66:443\nTST=ESTABLISHED\nTQR=0\n";
        let r = lsof(t);
        assert_eq!(r.len(), 3);
        assert_eq!((r[0].pid, r[0].local.port(), r[0].listening), (310, 22, true));
        assert_eq!((r[2].pid, r[2].remote.to_string(), r[2].listening), (911, "203.0.113.66:443".into(), false));
    }
}
