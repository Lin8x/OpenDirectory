//! Keeps the packets of the last minutes in memory, so the ones behind an
//! alert can be saved with it. Everything else is dropped. Linux only so far.
#![cfg_attr(not(target_os = "linux"), allow(dead_code))]

use std::collections::VecDeque;
use std::net::IpAddr;

use od_core::netwatch::{is_private, NetworkFinding, HOST_SIGN_IN, LISTENER, SCAN};
use od_core::packets::{keep, Headers, Packet, MAX_BYTES, MAX_COUNT};

/// Memory for packets, contents and bookkeeping included.
const MAX_MEMORY: usize = 24 * 1024 * 1024;

struct Kept {
    h: Headers,
    packet: Packet,
}

const fn weight(data: usize) -> usize {
    data + std::mem::size_of::<Kept>()
}

/// The packets of the last minutes, oldest first.
pub struct Ring {
    packets: VecDeque<Kept>,
    memory: usize,
    pub keep_secs: i64,
    pub full: bool,
}

impl Ring {
    pub fn new(keep_secs: i64, full: bool) -> Ring {
        Ring { packets: VecDeque::new(), memory: 0, keep_secs, full }
    }

    /// `len` is the length on the network; `raw` can be cut.
    pub fn push(&mut self, at: i64, len: u32, raw: &[u8]) {
        let Some(h) = Headers::read(raw) else { return };
        let data = raw[..keep(raw, &h, self.full)].to_vec();
        self.memory += weight(data.len());
        self.packets.push_back(Kept { h, packet: Packet { at, len, data } });
        while self.packets.front().is_some_and(|p| self.memory > MAX_MEMORY || p.packet.at < at - self.keep_secs * 1_000_000) {
            if let Some(p) = self.packets.pop_front() {
                self.memory -= weight(p.packet.data.len());
            }
        }
    }

    /// The packets that belong to an alert, first ones first.
    pub fn matching(&self, f: &Filter, from: i64) -> Vec<Packet> {
        let mut bytes = 0;
        self.packets
            .iter()
            .filter(|p| p.packet.at >= from && f.matches(&p.h))
            .take(MAX_COUNT)
            .take_while(|p| {
                bytes += p.packet.data.len();
                bytes <= MAX_BYTES
            })
            .map(|p| p.packet.clone())
            .collect()
    }
}

/// Which packets belong to a finding.
#[derive(Debug, Clone)]
pub enum Filter {
    Address(IpAddr),
    /// Attempts on local addresses, and their answers.
    Local(u16),
    /// Connections to a port here.
    Port(u16),
}

impl Filter {
    pub fn of(f: &NetworkFinding) -> Option<Filter> {
        match (f.detection.as_str(), f.remote) {
            (SCAN, _) => Some(Filter::Local(f.port)),
            (LISTENER, _) => Some(Filter::Port(f.port)),
            // Failures come from everywhere. What matters is who got in.
            (HOST_SIGN_IN, Some(ip)) => Some(Filter::Address(ip)),
            (_, Some(ip)) => Some(Filter::Address(ip)),
            _ => None,
        }
    }

    fn matches(&self, h: &Headers) -> bool {
        let port = |p: u16| h.protocol == 6 && (h.from_port == p || h.to_port == p);
        match self {
            Filter::Address(ip) => h.from.to_canonical() == *ip || h.to.to_canonical() == *ip,
            Filter::Local(p) => port(*p) && is_private(h.from) && is_private(h.to),
            Filter::Port(p) => port(*p),
        }
    }
}

#[cfg(target_os = "linux")]
pub use linux::Capture;

#[cfg(target_os = "linux")]
mod linux {
    use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    use od_core::packets::MAX_PACKET;

    use super::*;

    /// Reads packets on its own thread until dropped.
    pub struct Capture {
        ring: Arc<Mutex<Ring>>,
        stop: Arc<AtomicBool>,
    }

    impl Drop for Capture {
        fn drop(&mut self) {
            self.stop.store(true, Ordering::Relaxed);
        }
    }

    fn open() -> std::io::Result<OwnedFd> {
        let proto = (libc::ETH_P_ALL as u16).to_be() as i32;
        // SAFETY: plain system calls. The new descriptor is owned right away.
        unsafe {
            let fd = libc::socket(libc::AF_PACKET, libc::SOCK_DGRAM | libc::SOCK_CLOEXEC, proto);
            if fd < 0 {
                return Err(std::io::Error::last_os_error());
            }
            let fd = OwnedFd::from_raw_fd(fd);
            let set =
                |level, name, v: *const libc::c_void, len: usize| libc::setsockopt(fd.as_raw_fd(), level, name, v, len as libc::socklen_t);
            // Wake up now and then to see whether to stop.
            let wait = libc::timeval { tv_sec: 1, tv_usec: 0 };
            if set(libc::SOL_SOCKET, libc::SO_RCVTIMEO, (&wait as *const libc::timeval).cast(), std::mem::size_of_val(&wait)) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            let room: libc::c_int = 4 * 1024 * 1024;
            let on: libc::c_int = 1;
            set(libc::SOL_SOCKET, libc::SO_TIMESTAMP, (&on as *const libc::c_int).cast(), std::mem::size_of_val(&on));
            set(libc::SOL_SOCKET, libc::SO_RCVBUF, (&room as *const libc::c_int).cast(), std::mem::size_of_val(&room));
            Ok(fd)
        }
    }

    impl Capture {
        pub fn start(ring: Ring) -> std::io::Result<Capture> {
            let fd = open()?;
            // SAFETY: a constant, null-terminated name.
            let loopback = unsafe { libc::if_nametoindex(c"lo".as_ptr()) } as i32;
            let c = Capture { ring: Arc::new(Mutex::new(ring)), stop: Default::default() };
            let (ring, stop) = (c.ring.clone(), c.stop.clone());
            std::thread::Builder::new().name("packets".into()).spawn(move || read(&fd, loopback, &ring, &stop))?;
            Ok(c)
        }

        pub fn matching(&self, f: &Filter, from: i64) -> Vec<Packet> {
            self.ring.lock().unwrap_or_else(|e| e.into_inner()).matching(f, from)
        }
    }

    /// When the kernel got the packet, in microseconds since 1970.
    fn stamp(m: &libc::msghdr) -> Option<i64> {
        // SAFETY: the kernel filled in the control data and its length.
        unsafe {
            let c = libc::CMSG_FIRSTHDR(m);
            if c.is_null() || (*c).cmsg_level != libc::SOL_SOCKET || (*c).cmsg_type != libc::SCM_TIMESTAMP {
                return None;
            }
            let t = libc::CMSG_DATA(c).cast::<libc::timeval>().read_unaligned();
            #[allow(clippy::unnecessary_cast)] // 32 bits on some systems
            Some(t.tv_sec as i64 * 1_000_000 + t.tv_usec as i64)
        }
    }

    fn read(fd: &OwnedFd, loopback: i32, ring: &Mutex<Ring>, stop: &AtomicBool) {
        const BATCH: usize = 64;
        let mut data = vec![[0u8; MAX_PACKET]; BATCH];
        // SAFETY: these are plain C structures for which all zeros is valid.
        let mut from: Vec<libc::sockaddr_ll> = vec![unsafe { std::mem::zeroed() }; BATCH];
        // Room for a timestamp with each packet, aligned for its header.
        let mut control = vec![[0u64; 8]; BATCH];
        while !stop.load(Ordering::Relaxed) {
            let mut iov: Vec<libc::iovec> =
                data.iter_mut().map(|d| libc::iovec { iov_base: d.as_mut_ptr().cast(), iov_len: MAX_PACKET }).collect();
            let mut msgs: Vec<libc::mmsghdr> = iov
                .iter_mut()
                .zip(from.iter_mut())
                .zip(control.iter_mut())
                .map(|((v, a), c)| {
                    // SAFETY: as above.
                    let mut m: libc::mmsghdr = unsafe { std::mem::zeroed() };
                    m.msg_hdr.msg_iov = v;
                    m.msg_hdr.msg_iovlen = 1;
                    m.msg_hdr.msg_control = c.as_mut_ptr().cast();
                    m.msg_hdr.msg_controllen = std::mem::size_of_val(c) as _;
                    m.msg_hdr.msg_name = (a as *mut libc::sockaddr_ll).cast();
                    m.msg_hdr.msg_namelen = std::mem::size_of::<libc::sockaddr_ll>() as libc::socklen_t;
                    m
                })
                .collect();
            // SAFETY: every message points at its own live buffer and address. MSG_TRUNC
            // makes the call say how long the packet was; it still writes only iov_len bytes.
            let n = unsafe {
                libc::recvmmsg(
                    fd.as_raw_fd(),
                    msgs.as_mut_ptr(),
                    BATCH as libc::c_uint,
                    (libc::MSG_WAITFORONE | libc::MSG_TRUNC) as _,
                    std::ptr::null_mut(),
                )
            };
            if n <= 0 {
                let e = std::io::Error::last_os_error();
                // Interfaces come and go; anything else that isn't the timeout ends it.
                if n == 0 || matches!(e.raw_os_error(), Some(libc::EAGAIN | libc::EINTR | libc::ENETDOWN)) {
                    continue;
                }
                tracing::warn!("reading packets: {e}");
                return;
            }
            let now = chrono::Utc::now().timestamp_micros();
            let got: Vec<(usize, i64)> =
                msgs[..n as usize].iter().map(|m| (m.msg_len as usize, stamp(&m.msg_hdr).unwrap_or(now))).collect();
            {
                let mut ring = ring.lock().unwrap_or_else(|e| e.into_inner());
                for (i, (len, at)) in got.iter().enumerate().filter(|(i, _)| from[*i].sll_ifindex != loopback) {
                    ring.push(*at, *len as u32, &data[i][..(*len).min(MAX_PACKET)]);
                }
            }
            // Let packets gather instead of waking up for each. This also limits what a
            // flood can cost: past about 60,000 packets a second, some are missed.
            std::thread::sleep(std::time::Duration::from_millis(if n as usize == BATCH { 1 } else { 5 }));
        }
    }
}

/// Not built for this system yet.
#[cfg(not(target_os = "linux"))]
pub struct Capture;

#[cfg(not(target_os = "linux"))]
impl Capture {
    pub fn start(_: Ring) -> std::io::Result<Capture> {
        Err(std::io::ErrorKind::Unsupported.into())
    }
    pub fn matching(&self, _: &Filter, _: i64) -> Vec<Packet> {
        vec![]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tcp(from: [u8; 4], to: [u8; 4], port: u16) -> Vec<u8> {
        let mut b = vec![0u8; 60];
        (b[0], b[9], b[32]) = (0x45, 6, 5 << 4);
        b[12..16].copy_from_slice(&from);
        b[16..20].copy_from_slice(&to);
        b[22..24].copy_from_slice(&port.to_be_bytes());
        b
    }

    #[test]
    fn keeps_recent_headers_and_finds_the_right_ones() {
        let mut r = Ring::new(120, false);
        let s = 1_000_000;
        r.push(0, 60, &tcp([10, 0, 0, 4], [203, 0, 113, 66], 443));
        r.push(100 * s, 1500, &tcp([203, 0, 113, 66], [10, 0, 0, 4], 443));
        r.push(110 * s, 60, &tcp([10, 0, 0, 4], [10, 0, 0, 9], 445));
        r.push(130 * s, 60, &tcp([10, 0, 0, 4], [198, 51, 100, 1], 443));
        let bad = Filter::Address([203, 0, 113, 66].into());
        let m = r.matching(&bad, 0);
        assert_eq!((m.len(), m[0].len, m[0].data.len()), (1, 1500, 40), "the oldest is gone and contents aren't kept");
        assert!(r.matching(&bad, 101 * s).is_empty());
        assert_eq!(r.matching(&Filter::Local(445), 0).len(), 1);
        for _ in 0..400_000 {
            r.push(131 * s, 60, &tcp([10, 0, 0, 4], [10, 0, 0, 9], 445));
        }
        assert!(r.memory <= MAX_MEMORY && r.packets.len() > 50_000, "{} packets", r.packets.len());
        assert_eq!(r.memory, r.packets.iter().map(|p| weight(p.packet.data.len())).sum::<usize>());
    }
}
