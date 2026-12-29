//! The agent's built-in VNC server, for endpoints that don't run one.
//!
//! Most Linux desktops and every Windows edition come without a VNC server,
//! so a VNC session to port 5900 had nothing to connect to. When nothing
//! listens there, the agent starts this instead: the stream host captures
//! the screen with FFmpeg as raw frames and serves them over RFB 3.8 to the
//! browser's noVNC, through the session's WebSocket. Only changed 64×64
//! tiles are sent, zlib-compressed when the viewer supports it. Keyboard
//! and mouse go to the same injectors as the low-latency stream.
//!
//! There is no VNC password: the session is already authenticated and
//! authorized by the Management Server (and consented to on the endpoint),
//! and the "server" isn't reachable from the network, only through the
//! agent's tunnel. Security type None is offered and nothing else.
//!
//! Before the RFB greeting the host sends one line of JSON for the viewer
//! (the screens, or an error). The viewer can switch screens with message
//! type [`OD_CONTROL`], which the agent builds from a WebSocket text message;
//! the new size reaches noVNC as a DesktopSize update.

use std::collections::VecDeque;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{bail, Context, Result};
use flate2::{Compress, Compression, FlushCompress};
use od_core::protocol::StreamOptions;
use serde_json::json;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};
use tokio::sync::{mpsc, watch};

use super::screens::{self, Rect};
use super::{input, input_args, Capture, InputEvent};

/// RFB client message carrying a JSON control (`{"monitor": n}`). Built by
/// the agent from the viewer's WebSocket text messages; never sent to a
/// VNC server other than this one.
pub const OD_CONTROL: u8 = 250;

const TILE: u32 = 64;
const ENC_RAW: i32 = 0;
const ENC_ZLIB: i32 = 6;
const ENC_DESKTOP_SIZE: i32 = -223;

pub struct Host {
    pub rd: OwnedReadHalf,
    pub wr: Arc<tokio::sync::Mutex<OwnedWriteHalf>>,
    pub ffmpeg: PathBuf,
    pub base: Capture,
    pub layout: screens::Layout,
    pub injector: Option<input::Input>,
    pub input_note: Option<&'static str>,
    pub mapping: Arc<Mutex<screens::Mapping>>,
    pub opts: StreamOptions,
}

pub async fn serve(h: Host) -> Result<()> {
    let Host { rd, wr, ffmpeg, base, layout, mut injector, input_note, mapping, opts } = h;
    let fps = opts.fps.clamp(5, 30);
    let (mut cap, mut region, mut shown) = base.select(&layout, opts.monitor);
    let set_mapping = |region| *mapping.lock().unwrap_or_else(|e| e.into_inner()) = screens::Mapping { region, desktop: layout.desktop };
    set_mapping(region);

    let hello = json!({
        "screens": layout.screens,
        "monitor": shown,
        "input": opts.input && input_note.is_none(),
        "input_note": input_note,
        "capture": cap.label(),
    });
    let mut w = wr.lock().await;
    w.write_all(format!("{hello}\n").as_bytes()).await?;

    // Handshake: version, then security (None only), then init.
    let mut rd = BufReader::new(rd);
    w.write_all(b"RFB 003.008\n").await?;
    let mut ver = [0u8; 12];
    rd.read_exact(&mut ver).await.context("read the viewer's RFB version")?;
    let minor: u32 = std::str::from_utf8(&ver[8..11]).ok().and_then(|v| v.parse().ok()).unwrap_or(3);
    let mut grab = match Grab::start(&ffmpeg, &cap, fps).await {
        Ok(g) => g,
        Err(e) => {
            // Tell noVNC why, as a security failure with a reason.
            let why = format!("{e:#}");
            if minor >= 7 {
                w.write_all(&[0]).await?;
            } else {
                w.write_all(&0u32.to_be_bytes()).await?;
            }
            w.write_all(&(why.len() as u32).to_be_bytes()).await?;
            w.write_all(why.as_bytes()).await?;
            return Err(e);
        }
    };
    if minor >= 7 {
        w.write_all(&[1, 1]).await?; // one type: None
        let mut choice = [0u8; 1];
        rd.read_exact(&mut choice).await?;
        if choice[0] != 1 {
            bail!("the viewer chose an unsupported VNC security type {}", choice[0]);
        }
        if minor >= 8 {
            w.write_all(&0u32.to_be_bytes()).await?;
        }
    } else {
        w.write_all(&1u32.to_be_bytes()).await?;
    }
    let mut shared = [0u8; 1];
    rd.read_exact(&mut shared).await?;
    let mut pf = PixelFormat::default();
    let name = hostname();
    let mut init = Vec::with_capacity(24 + name.len());
    init.extend_from_slice(&(grab.w as u16).to_be_bytes());
    init.extend_from_slice(&(grab.h as u16).to_be_bytes());
    init.extend_from_slice(&pf.encode());
    init.extend_from_slice(&(name.len() as u32).to_be_bytes());
    init.extend_from_slice(name.as_bytes());
    w.write_all(&init).await?;
    drop(w);

    // Client messages arrive on their own task (reads aren't cancel-safe).
    let (tx, mut rx) = mpsc::unbounded_channel::<Msg>();
    let reader = tokio::spawn(async move {
        if let Err(e) = read_messages(rd, tx).await {
            tracing::debug!("VNC viewer: {e:#}");
        }
    });

    let mut st =
        State { encodings: vec![], pending: None, sent: None, resized: false, zlib: Compress::new(Compression::fast(), true), buttons: 0 };
    let res: Result<()> = async {
        loop {
            tokio::select! {
                m = rx.recv() => {
                    let Some(m) = m else { break };
                    match m {
                        Msg::PixelFormat(p) => { pf = p; st.sent = None; }
                        Msg::Encodings(e) => st.encodings = e,
                        Msg::Update(incremental) => st.pending = Some(st.pending.map_or(incremental, |p| p && incremental)),
                        Msg::Key(down, keysym) => {
                            if let (Some(inj), Some(code)) = (injector.as_mut(), keysym_code(keysym)) {
                                inj.apply(&InputEvent::Key { code: code.into(), d: down });
                            }
                        }
                        Msg::Pointer(mask, x, y) => {
                            if let Some(inj) = injector.as_mut() {
                                let m = *mapping.lock().unwrap_or_else(|e| e.into_inner());
                                st.pointer(inj, &m, mask, x, y, grab.w, grab.h);
                            }
                        }
                        Msg::Control(text) => {
                            let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
                            let Some(want) = v["monitor"].as_i64() else { continue };
                            let (c, r, s) = base.select(&layout, Some(want as i32));
                            if s == shown {
                                continue;
                            }
                            let next = Grab::start(&ffmpeg, &c, fps).await?;
                            if (next.w, next.h) != (grab.w, grab.h) && !st.encodings.contains(&ENC_DESKTOP_SIZE) {
                                tracing::warn!("VNC viewer can't change size; staying on the current screen");
                                continue;
                            }
                            st.resized = (next.w, next.h) != (grab.w, grab.h);
                            grab = next;
                            (cap, region, shown) = (c, r, s);
                            set_mapping(region);
                            st.sent = None;
                            tracing::info!("VNC: now showing {} ({}x{})", if shown < 0 { "all screens".into() } else { format!("screen {}", shown + 1) }, grab.w, grab.h);
                        }
                    }
                }
                r = grab.frames.changed() => {
                    if r.is_err() {
                        let t = grab.tail.lock().unwrap_or_else(|e| e.into_inner()).iter().cloned().collect::<Vec<_>>().join("\n");
                        bail!("screen capture ended: {t}");
                    }
                }
            }
            st.send_update(&wr, &grab, &pf).await?;
        }
        Ok(())
    }
    .await;
    reader.abort();
    let _ = cap;
    res
}

// ------------------------------------------------------------ capture

/// FFmpeg capturing raw BGRX frames; the newest frame wins.
struct Grab {
    _child: tokio::process::Child,
    frames: watch::Receiver<Option<Arc<Vec<u8>>>>,
    w: u32,
    h: u32,
    tail: Arc<Mutex<VecDeque<String>>>,
}

impl Grab {
    async fn start(ffmpeg: &std::path::Path, cap: &Capture, fps: u32) -> Result<Grab> {
        let mut a: Vec<String> = ["-hide_banner", "-loglevel", "info", "-nostats", "-fflags", "nobuffer"].map(String::from).to_vec();
        a.extend(input_args(cap, fps));
        if let Some(vf) = raw_filter(cap) {
            a.extend(["-vf".into(), vf.into()]);
        }
        a.extend(["-an", "-f", "rawvideo", "-pix_fmt", "bgr0", "pipe:1"].map(String::from));
        tracing::info!("VNC host: {} {}", ffmpeg.display(), a.join(" "));
        let mut cmd = tokio::process::Command::new(ffmpeg);
        cmd.args(&a).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
        cap.env(&mut cmd);
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        let mut child = cmd.spawn().context("start FFmpeg")?;
        let mut out = child.stdout.take().expect("piped");
        let mut lines = BufReader::new(child.stderr.take().expect("piped")).lines();
        let tail = Arc::new(Mutex::new(VecDeque::<String>::new()));
        let keep = |t: &Arc<Mutex<VecDeque<String>>>, l: &str| {
            let mut t = t.lock().unwrap_or_else(|e| e.into_inner());
            t.push_back(l.to_string());
            if t.len() > 12 {
                t.pop_front();
            }
        };
        // FFmpeg prints the output size before the first frame.
        let size = tokio::time::timeout(Duration::from_secs(20), async {
            let mut output = false;
            while let Ok(Some(l)) = lines.next_line().await {
                keep(&tail, &l);
                if l.starts_with("Output #0") {
                    output = true;
                } else if output && l.contains("Video:") {
                    if let Some(s) = parse_size(&l) {
                        return Some(s);
                    }
                }
            }
            None
        })
        .await
        .ok()
        .flatten();
        let Some((w, h)) = size else {
            let _ = child.start_kill();
            let t = tail.lock().unwrap_or_else(|e| e.into_inner()).iter().cloned().collect::<Vec<_>>().join("\n");
            bail!("The endpoint's screen couldn't be captured for VNC. FFmpeg said:\n{t}");
        };
        let t2 = tail.clone();
        tokio::spawn(async move {
            while let Ok(Some(l)) = lines.next_line().await {
                keep(&t2, &l);
            }
        });
        let (tx, frames) = watch::channel(None);
        let n = w as usize * h as usize * 4;
        tokio::spawn(async move {
            loop {
                let mut buf = vec![0u8; n];
                if out.read_exact(&mut buf).await.is_err() {
                    break;
                }
                if tx.send(Some(Arc::new(buf))).is_err() {
                    break;
                }
            }
        });
        Ok(Grab { _child: child, frames, w, h, tail })
    }
}

/// Filters to get system-memory frames out of GPU captures.
fn raw_filter(cap: &Capture) -> Option<&'static str> {
    match cap {
        Capture::DdaGrab { .. } => Some("hwdownload,format=bgra"),
        Capture::KmsGrab => Some("hwmap=derive_device=vaapi,scale_vaapi=format=nv12,hwdownload,format=nv12"),
        _ => None,
    }
}

/// The `WxH` in FFmpeg's "Stream #0:0: Video: rawvideo (...), bgr0(...), 3840x1080, ..." line.
fn parse_size(line: &str) -> Option<(u32, u32)> {
    line.split(", ").find_map(|part| {
        let word = part.split_whitespace().next()?;
        let (w, h) = word.split_once('x')?;
        let (w, h) = (w.parse::<u32>().ok()?, h.parse::<u32>().ok()?);
        (w >= 16 && h >= 16 && w <= 16384 && h <= 16384).then_some((w, h))
    })
}

fn hostname() -> String {
    sysinfo::System::host_name().unwrap_or_else(|| "OpenDirectory".into())
}

// ------------------------------------------------------------ RFB messages

#[derive(Debug, Clone, Copy, PartialEq)]
struct PixelFormat {
    bpp: u8,
    depth: u8,
    big_endian: bool,
    true_colour: bool,
    max: [u16; 3],
    shift: [u8; 3],
}

impl Default for PixelFormat {
    /// What the capture produces: 32-bit little-endian 0x00RRGGBB.
    fn default() -> Self {
        PixelFormat { bpp: 32, depth: 24, big_endian: false, true_colour: true, max: [255; 3], shift: [16, 8, 0] }
    }
}

impl PixelFormat {
    fn encode(&self) -> [u8; 16] {
        let mut b = [0u8; 16];
        b[0] = self.bpp;
        b[1] = self.depth;
        b[2] = self.big_endian as u8;
        b[3] = self.true_colour as u8;
        for i in 0..3 {
            b[4 + i * 2..6 + i * 2].copy_from_slice(&self.max[i].to_be_bytes());
        }
        b[10..13].copy_from_slice(&self.shift);
        b
    }
    fn parse(b: &[u8]) -> PixelFormat {
        let m = |i: usize| u16::from_be_bytes([b[4 + i * 2], b[5 + i * 2]]);
        PixelFormat {
            bpp: b[0],
            depth: b[1],
            big_endian: b[2] != 0,
            true_colour: b[3] != 0,
            max: [m(0), m(1), m(2)],
            shift: [b[10], b[11], b[12]],
        }
    }
    /// Append one rectangle of a BGRX frame in this format.
    fn pixels(&self, frame: &[u8], fw: u32, r: Rect, out: &mut Vec<u8>) {
        let bytes = (self.bpp / 8).max(1) as usize;
        out.reserve(r.w as usize * r.h as usize * bytes);
        let fast = *self == PixelFormat::default();
        // noVNC asks for R, G, B, X in memory order.
        let rgbx = self.bpp == 32 && !self.big_endian && self.max == [255; 3] && self.shift == [0, 8, 16];
        let scale = |c: u8, max: u16| if max == 255 { c as u32 } else { (c as u32 * max as u32 + 127) / 255 };
        for y in r.y as u32..r.y as u32 + r.h {
            let start = ((y * fw + r.x as u32) * 4) as usize;
            let row = &frame[start..start + r.w as usize * 4];
            if fast {
                out.extend_from_slice(row);
                continue;
            }
            for px in row.as_chunks::<4>().0 {
                if rgbx {
                    out.extend_from_slice(&[px[2], px[1], px[0], 0]);
                    continue;
                }
                let v = scale(px[2], self.max[0]) << self.shift[0]
                    | scale(px[1], self.max[1]) << self.shift[1]
                    | scale(px[0], self.max[2]) << self.shift[2];
                match (bytes, self.big_endian) {
                    (4, false) => out.extend_from_slice(&v.to_le_bytes()),
                    (4, true) => out.extend_from_slice(&v.to_be_bytes()),
                    (2, false) => out.extend_from_slice(&(v as u16).to_le_bytes()),
                    (2, true) => out.extend_from_slice(&(v as u16).to_be_bytes()),
                    _ => out.push(v as u8),
                }
            }
        }
    }
}

#[derive(Debug)]
enum Msg {
    PixelFormat(PixelFormat),
    Encodings(Vec<i32>),
    /// FramebufferUpdateRequest; true = incremental.
    Update(bool),
    Key(bool, u32),
    Pointer(u8, u16, u16),
    Control(String),
}

async fn read_messages(mut rd: BufReader<OwnedReadHalf>, tx: mpsc::UnboundedSender<Msg>) -> Result<()> {
    loop {
        let t = rd.read_u8().await?;
        let m = match t {
            0 => {
                let mut b = [0u8; 19];
                rd.read_exact(&mut b).await?;
                Msg::PixelFormat(PixelFormat::parse(&b[3..]))
            }
            2 => {
                let mut b = [0u8; 3];
                rd.read_exact(&mut b).await?;
                let n = u16::from_be_bytes([b[1], b[2]]) as usize;
                let mut e = vec![0u8; n * 4];
                rd.read_exact(&mut e).await?;
                Msg::Encodings(e.as_chunks::<4>().0.iter().map(|c| i32::from_be_bytes([c[0], c[1], c[2], c[3]])).collect())
            }
            3 => {
                let mut b = [0u8; 9];
                rd.read_exact(&mut b).await?;
                Msg::Update(b[0] != 0)
            }
            4 => {
                let mut b = [0u8; 7];
                rd.read_exact(&mut b).await?;
                Msg::Key(b[0] != 0, u32::from_be_bytes([b[3], b[4], b[5], b[6]]))
            }
            5 => {
                let mut b = [0u8; 5];
                rd.read_exact(&mut b).await?;
                Msg::Pointer(b[0], u16::from_be_bytes([b[1], b[2]]), u16::from_be_bytes([b[3], b[4]]))
            }
            6 => {
                // Clipboard text: not supported, skip it.
                let mut b = [0u8; 7];
                rd.read_exact(&mut b).await?;
                let n = i32::from_be_bytes([b[3], b[4], b[5], b[6]]).unsigned_abs() as u64;
                if n > 16 * 1024 * 1024 {
                    bail!("oversized clipboard message");
                }
                tokio::io::copy(&mut (&mut rd).take(n), &mut tokio::io::sink()).await?;
                continue;
            }
            OD_CONTROL => {
                let n = rd.read_u32().await? as usize;
                if n > 4096 {
                    bail!("oversized control message");
                }
                let mut b = vec![0u8; n];
                rd.read_exact(&mut b).await?;
                Msg::Control(String::from_utf8_lossy(&b).into_owned())
            }
            other => bail!("unsupported VNC client message {other}"),
        };
        if tx.send(m).is_err() {
            return Ok(());
        }
    }
}

struct State {
    encodings: Vec<i32>,
    /// An update the viewer asked for; true = only changes.
    pending: Option<bool>,
    /// The frame the viewer has.
    sent: Option<Arc<Vec<u8>>>,
    /// The picture changed size: send DesktopSize first.
    resized: bool,
    zlib: Compress,
    buttons: u8,
}

impl State {
    async fn send_update(&mut self, wr: &tokio::sync::Mutex<OwnedWriteHalf>, grab: &Grab, pf: &PixelFormat) -> Result<()> {
        let Some(incremental) = self.pending else { return Ok(()) };
        let Some(cur) = grab.frames.borrow().clone() else { return Ok(()) };
        if cur.len() != grab.w as usize * grab.h as usize * 4 {
            return Ok(());
        }
        let prev = self.sent.as_ref().filter(|p| incremental && !self.resized && p.len() == cur.len());
        let rects = match prev {
            Some(p) if Arc::ptr_eq(p, &cur) => return Ok(()),
            Some(p) => changed(p, &cur, grab.w, grab.h),
            None => vec![Rect { x: 0, y: 0, w: grab.w, h: grab.h }],
        };
        if rects.is_empty() {
            self.sent = Some(cur);
            return Ok(());
        }
        let zlib = self.encodings.contains(&ENC_ZLIB);
        let n = rects.len() + self.resized as usize;
        let mut msg = Vec::with_capacity(64 * 1024);
        msg.extend_from_slice(&[0, 0]);
        msg.extend_from_slice(&(n as u16).to_be_bytes());
        if self.resized {
            rect_header(&mut msg, Rect { x: 0, y: 0, w: grab.w, h: grab.h }, ENC_DESKTOP_SIZE);
        }
        let mut px = Vec::new();
        for r in rects {
            rect_header(&mut msg, r, if zlib { ENC_ZLIB } else { ENC_RAW });
            px.clear();
            pf.pixels(&cur, grab.w, r, &mut px);
            if zlib {
                let z = deflate(&mut self.zlib, &px);
                msg.extend_from_slice(&(z.len() as u32).to_be_bytes());
                msg.extend_from_slice(&z);
            } else {
                msg.extend_from_slice(&px);
            }
        }
        wr.lock().await.write_all(&msg).await?;
        self.pending = None;
        self.resized = false;
        self.sent = Some(cur);
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn pointer(&mut self, inj: &mut input::Input, m: &screens::Mapping, mask: u8, x: u16, y: u16, w: u32, h: u32) {
        let nx = x as f64 / (w.saturating_sub(1)).max(1) as f64;
        let ny = y as f64 / (h.saturating_sub(1)).max(1) as f64;
        let (gx, gy) = m.map(nx, ny);
        inj.apply(&InputEvent::Move { x: gx, y: gy });
        let old = self.buttons;
        // RFB bits: 0 left, 1 middle, 2 right, 3-6 wheel, 7 back.
        for (bit, b) in [(0u8, 0u8), (1, 1), (2, 2), (7, 3)] {
            let (was, now) = (old >> bit & 1 == 1, mask >> bit & 1 == 1);
            if was != now {
                inj.apply(&InputEvent::Button { b, d: now });
            }
        }
        for (bit, dx, dy) in [(3u8, 0.0, -1.0), (4, 0.0, 1.0), (5, -1.0, 0.0), (6, 1.0, 0.0)] {
            if mask >> bit & 1 == 1 && old >> bit & 1 == 0 {
                inj.apply(&InputEvent::Wheel { dx, dy });
            }
        }
        self.buttons = mask;
    }
}

fn rect_header(msg: &mut Vec<u8>, r: Rect, enc: i32) {
    for v in [r.x as u16, r.y as u16, r.w as u16, r.h as u16] {
        msg.extend_from_slice(&v.to_be_bytes());
    }
    msg.extend_from_slice(&enc.to_be_bytes());
}

/// The changed tiles between two frames, joined into runs along each row.
fn changed(a: &[u8], b: &[u8], w: u32, h: u32) -> Vec<Rect> {
    let mut out = vec![];
    let stride = w as usize * 4;
    let mut ty = 0;
    while ty < h {
        let th = TILE.min(h - ty);
        let mut run: Option<Rect> = None;
        let mut tx = 0;
        while tx < w {
            let tw = TILE.min(w - tx);
            let dirty = (ty..ty + th).any(|y| {
                let s = y as usize * stride + tx as usize * 4;
                a[s..s + tw as usize * 4] != b[s..s + tw as usize * 4]
            });
            match (&mut run, dirty) {
                (Some(r), true) => r.w += tw,
                (None, true) => run = Some(Rect { x: tx as i32, y: ty as i32, w: tw, h: th }),
                (Some(_), false) => out.extend(run.take()),
                (None, false) => {}
            }
            tx += tw;
        }
        out.extend(run);
        ty += th;
    }
    out
}

/// Compress with the connection's one zlib stream, ending at a sync flush
/// so the viewer can decode this rectangle on its own.
fn deflate(z: &mut Compress, input: &[u8]) -> Vec<u8> {
    let start = z.total_in();
    let mut out = Vec::with_capacity(input.len() / 3 + 1024);
    loop {
        let used = (z.total_in() - start) as usize;
        if out.capacity() - out.len() < 1024 {
            out.reserve(out.capacity().max(64 * 1024));
        }
        if z.compress_vec(&input[used..], &mut out, FlushCompress::Sync).is_err() {
            break;
        }
        // Done once all input is in and the flush didn't fill the buffer.
        if (z.total_in() - start) as usize == input.len() && out.len() < out.capacity() {
            break;
        }
    }
    out
}

/// The key (as a KeyboardEvent.code, for the injectors) for an X keysym,
/// on a US layout. Shifted symbols map to their key; the viewer sends
/// Shift itself.
fn keysym_code(k: u32) -> Option<&'static str> {
    const LETTERS: [&str; 26] = [
        "KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP",
        "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX", "KeyY", "KeyZ",
    ];
    const DIGITS: [&str; 10] = ["Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
    const NUMPAD: [&str; 10] =
        ["Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];
    const FKEYS: [&str; 15] = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13", "F14", "F15"];
    Some(match k {
        0x61..=0x7a => LETTERS[(k - 0x61) as usize],
        0x41..=0x5a => LETTERS[(k - 0x41) as usize],
        0x30..=0x39 => DIGITS[(k - 0x30) as usize],
        0x20 => "Space",
        0x21 => "Digit1",
        0x40 => "Digit2",
        0x23 => "Digit3",
        0x24 => "Digit4",
        0x25 => "Digit5",
        0x5e => "Digit6",
        0x26 => "Digit7",
        0x2a => "Digit8",
        0x28 => "Digit9",
        0x29 => "Digit0",
        0x2d | 0x5f => "Minus",
        0x3d | 0x2b => "Equal",
        0x5b | 0x7b => "BracketLeft",
        0x5d | 0x7d => "BracketRight",
        0x5c | 0x7c => "Backslash",
        0x3b | 0x3a => "Semicolon",
        0x27 | 0x22 => "Quote",
        0x2c | 0x3c => "Comma",
        0x2e | 0x3e => "Period",
        0x2f | 0x3f => "Slash",
        0x60 | 0x7e => "Backquote",
        0xff08 => "Backspace",
        0xff09 | 0xfe20 => "Tab",
        0xff0d => "Enter",
        0xff1b => "Escape",
        0xffff => "Delete",
        0xff50 => "Home",
        0xff51 => "ArrowLeft",
        0xff52 => "ArrowUp",
        0xff53 => "ArrowRight",
        0xff54 => "ArrowDown",
        0xff55 => "PageUp",
        0xff56 => "PageDown",
        0xff57 => "End",
        0xff63 => "Insert",
        0xff61 => "PrintScreen",
        0xff13 => "Pause",
        0xff14 => "ScrollLock",
        0xff7f => "NumLock",
        0xffe5 => "CapsLock",
        0xff67 => "ContextMenu",
        0xffe1 => "ShiftLeft",
        0xffe2 => "ShiftRight",
        0xffe3 => "ControlLeft",
        0xffe4 => "ControlRight",
        0xffe9 | 0xffe7 => "AltLeft",
        0xffea | 0xffe8 | 0xfe03 => "AltRight",
        0xffeb => "MetaLeft",
        0xffec => "MetaRight",
        0xffbe..=0xffcc => FKEYS[(k - 0xffbe) as usize],
        0xffb0..=0xffb9 => NUMPAD[(k - 0xffb0) as usize],
        0xff9e => "Numpad0",
        0xff9c => "Numpad1",
        0xff99 => "Numpad2",
        0xff9b => "Numpad3",
        0xff96 => "Numpad4",
        0xff9d => "Numpad5",
        0xff98 => "Numpad6",
        0xff95 => "Numpad7",
        0xff97 => "Numpad8",
        0xff9a => "Numpad9",
        0xff8d => "NumpadEnter",
        0xffaa => "NumpadMultiply",
        0xffab => "NumpadAdd",
        0xffad => "NumpadSubtract",
        0xffae | 0xff9f => "NumpadDecimal",
        0xffaf => "NumpadDivide",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ffmpeg_output_size() {
        let l = "  Stream #0:0: Video: rawvideo (BGR[0] / 0x30524742), bgr0(pc, gbr/unknown/unknown, progressive), 3840x1080, q=2-31, 1327104 kb/s, 10 fps, 10 tbn";
        assert_eq!(parse_size(l), Some((3840, 1080)));
        assert_eq!(parse_size("  Stream #0:0: Video: rawvideo, bgr0, 1920x1080 [SAR 1:1 DAR 16:9], 15 fps"), Some((1920, 1080)));
        assert_eq!(parse_size("Output #0, rawvideo, to 'pipe:1':"), None);
    }

    #[test]
    fn only_changed_tiles_are_sent() {
        let (w, h) = (200u32, 100u32);
        let a = vec![0u8; (w * h * 4) as usize];
        let mut b = a.clone();
        assert!(changed(&a, &b, w, h).is_empty());
        // One pixel in the second tile of the first row, and one in the last tile of the second row.
        b[(10 * w + 70) as usize * 4] = 1;
        b[(70 * w + 199) as usize * 4 + 2] = 9;
        let r = changed(&a, &b, w, h);
        assert_eq!(r, vec![Rect { x: 64, y: 0, w: 64, h: 64 }, Rect { x: 192, y: 64, w: 8, h: 36 }]);
        // Neighbours join into one run.
        b[(10 * w + 130) as usize * 4] = 1;
        assert_eq!(changed(&a, &b, w, h)[0], Rect { x: 64, y: 0, w: 128, h: 64 });
    }

    #[test]
    fn pixel_formats() {
        // One pixel: B=1, G=2, R=3.
        let f = [1u8, 2, 3, 0];
        let r = Rect { x: 0, y: 0, w: 1, h: 1 };
        let mut out = vec![];
        PixelFormat::default().pixels(&f, 1, r, &mut out);
        assert_eq!(out, [1, 2, 3, 0]);
        // noVNC: red at shift 0.
        let novnc = PixelFormat { shift: [0, 8, 16], ..PixelFormat::default() };
        out.clear();
        novnc.pixels(&f, 1, r, &mut out);
        assert_eq!(out, [3, 2, 1, 0]);
        assert_eq!(PixelFormat::parse(&novnc.encode()), novnc);
        // 16-bit RGB565, big-endian.
        let p = PixelFormat { bpp: 16, depth: 16, big_endian: true, true_colour: true, max: [31, 63, 31], shift: [11, 5, 0] };
        out.clear();
        p.pixels(&[0, 0, 255, 0], 1, r, &mut out);
        assert_eq!(out, [0xf8, 0x00]);
    }

    #[test]
    fn zlib_rectangles_decode() {
        use flate2::{Decompress, FlushDecompress};
        let mut z = Compress::new(Compression::fast(), true);
        let mut d = Decompress::new(true);
        for round in 0..3u8 {
            let data: Vec<u8> = (0..200_000u32).map(|i| (i % 251) as u8 ^ round).collect();
            let c = deflate(&mut z, &data);
            let mut out = Vec::with_capacity(data.len());
            d.decompress_vec(&c, &mut out, FlushDecompress::Sync).unwrap();
            assert_eq!(out, data, "round {round}");
        }
    }

    #[test]
    fn keysyms() {
        assert_eq!(keysym_code(0x61), Some("KeyA"));
        assert_eq!(keysym_code(0x41), Some("KeyA"));
        assert_eq!(keysym_code(0x21), Some("Digit1"));
        assert_eq!(keysym_code(0xffe3), Some("ControlLeft"));
        assert_eq!(keysym_code(0xffff), Some("Delete"));
        assert_eq!(keysym_code(0xffc9), Some("F12"));
        // Every code is one the injectors know.
        for k in (0x20..0x7f).chain(0xfe00..=0xffff) {
            if let Some(c) = keysym_code(k) {
                assert!(super::super::keys::lookup(c).is_some(), "{k:#x} -> {c}");
            }
        }
    }
}
