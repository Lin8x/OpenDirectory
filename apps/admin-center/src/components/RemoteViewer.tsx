// Remote desktop in the browser, three ways:
//  - Stream: the agent encodes the screen on the endpoint's GPU and the
//    browser decodes it with WebCodecs. Lowest latency, for games and
//    creative apps.
//  - RDP: Windows Remote Desktop through the server's guacd gateway.
//  - VNC: the endpoint's own VNC server (macOS Screen Sharing, x11vnc...),
//    or the agent's built-in one when it has none, in noVNC.
// Every option goes through the agent's outbound tunnel; the endpoint opens
// no inbound port.
//
// Background mode opens a separate, hidden desktop session instead of the
// signed-in user's screen: a virtual display the agent starts (Linux, over
// the stream) or a separate Remote Desktop Services session (Windows Server,
// over RDP). The user keeps working and sees nothing.
//
// Sessions open as tabs next to the Admin Center (see SessionTabs). This
// file has the dialog that asks how to connect, and the session view: the
// session bar (screen and quality pickers, Ctrl+Alt+Del, screenshot, full
// screen, end) above the picture.
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, MoreHorizontal, ZoomIn, ZoomOut, EyeOff, Gamepad2, Keyboard, Maximize, MonitorPlay, Eye, Plug, RotateCw, X } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { apiBase, isDesktop, post } from "../lib/api";
import { useQuery } from "../lib/hooks";
import type { Endpoint } from "../lib/types";
import { Button, Callout, Dialog, Field, Input, Select, Switch, cx } from "./ui";
import { useDemo } from "./Demo";
import { DemoDesktop } from "./DemoDesktop";
import { SessionLimit } from "./SessionLimit";
import { ZOOM_MAX, ZOOM_MIN, ZoomView, coarsePointer, type ZoomApi } from "./ZoomView";
import {
  ALL_SCREENS, KIND_LABEL, MAIN_SCREEN, PRESETS, VNC_BUILTIN_MIN_AGENT, agentAtLeast,
  type ConnectOptions, type Preset, type Protocol, type RemoteSession, type SessionKind,
} from "../lib/remoteSessions";

interface Caps { vnc: boolean; rdp: boolean; stream: boolean; rdp_note: string | null }
interface Started { session_id: string; ticket: string; ws_path: string }
/** One of the endpoint's screens, as the agent reports it. */
export interface Screen { index: number; name: string; x: number; y: number; width: number; height: number; primary: boolean }

const DESKTOPS = [
  ["auto", "Automatic (first one installed)"], ["plasma", "KDE Plasma"], ["xfce", "Xfce"], ["mate", "MATE"],
  ["cinnamon", "Cinnamon"], ["lxqt", "LXQt"], ["openbox", "Openbox"], ["xterm", "Terminal only (xterm)"],
] as const;
const RESOLUTIONS = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440], [3840, 2160]] as const;

/** Why this app can't play the stream's H.264 video, if it can't. The
 * Linux desktop app's web engine (WebKitGTK) decodes through GStreamer,
 * which needs an H.264 decoder plugin installed. */
async function h264Unavailable(): Promise<string | null> {
  const VD = (window as unknown as { VideoDecoder?: typeof VideoDecoder }).VideoDecoder;
  let ok = false;
  try { ok = !!VD && !!(await VD.isConfigSupported({ codec: "avc1.640028", optimizeForLatency: true })).supported; } catch { ok = false; }
  if (ok) return null;
  if (isDesktop && /Linux/.test(navigator.userAgent)) {
    return "This computer can't play the stream's H.264 video yet: the Admin Center's web engine needs GStreamer's H.264 decoder. Install it (Ubuntu/Debian: sudo apt install gstreamer1.0-libav; Fedora: sudo dnf install gstreamer1-plugin-libav; Arch: sudo pacman -S gst-libav), then restart the Admin Center. Or choose VNC, or open the web console in Chrome, Edge or Firefox.";
  }
  return "This browser can't decode the stream's H.264 video (no WebCodecs). Use a current Chrome, Edge, Safari or Firefox over HTTPS, or choose VNC.";
}

/** Where background mode works, and how. */
export function backgroundSupport(e: Endpoint): { ok: boolean; proto?: Protocol; note: string } {
  if (e.os === "linux") return { ok: true, proto: "stream", note: "The agent starts a virtual display with its own desktop session. Needs Xvfb (or Xvnc, or KDE's KWin) and FFmpeg on the endpoint." };
  if (e.os === "windows") {
    const what = `${e.inventory.os_name} ${e.inventory.os_edition}`.toLowerCase();
    const multi = what.includes("server") || what.includes("multi-session") || what.includes("virtual desktops");
    return multi
      ? { ok: true, proto: "rdp", note: "Opens a separate Remote Desktop Services session. Sign in with an account that isn't the one at the console." }
      : { ok: false, note: "Windows 10 and 11 allow one interactive session, so a second sign-in would disconnect the user. Background mode on Windows needs Windows Server (or Enterprise multi-session)." };
  }
  return { ok: false, note: "macOS has no supported way for a management agent to start a second, hidden desktop session." };
}

// In the desktop app the viewer connects to a one-time loopback bridge
// (ws_bridge), which already is a full ws:// URL.
const wsUrl = (path: string) => (path.startsWith("ws") ? path : `${apiBase().replace(/^http/, "ws")}${path}`);

const screenLabel = (s: Screen) => `Screen ${s.index + 1}${s.primary ? " (main)" : ""} · ${s.width}×${s.height}`;

// ------------------------------------------------------------------ connect dialog

/** Asks how to connect, then opens the session in a new tab. */
export function ConnectDialog({ endpoint, kind, onClose, onConnect }: { endpoint: Endpoint; kind: Exclude<SessionKind, "shell">; onClose: () => void; onConnect: (o: ConnectOptions) => void }) {
  const caps = useQuery<Caps>("/remote/capabilities");
  const bgSupport = backgroundSupport(endpoint);
  const bg = kind === "bg";
  const [proto, setProto] = useState<Protocol>("stream");
  const [runAs, setRunAs] = useState("console_user");
  const [account, setAccount] = useState("");
  const [desktopEnv, setDesktopEnv] = useState("auto");
  const [res, setRes] = useState("1920x1080");
  const [preset, setPreset] = useState<Preset>("balanced");
  const [encoder, setEncoder] = useState("auto");
  const [monitor, setMonitor] = useState(endpoint.os === "windows" ? MAIN_SCREEN : ALL_SCREENS);
  const [viewOnly, setViewOnly] = useState(kind === "observe");
  const [rdpUser, setRdpUser] = useState("");
  const [rdpPass, setRdpPass] = useState("");
  const [rdpDomain, setRdpDomain] = useState("");
  const effProto: Protocol = bg ? (bgSupport.proto ?? "stream") : proto;
  const c = caps.data;
  const oldAgent = !agentAtLeast(endpoint.agent_version, VNC_BUILTIN_MIN_AGENT);

  const go = () => {
    const [width, height] = res.split("x").map(Number);
    onConnect({
      proto: effProto, preset, encoder, monitor, viewOnly: kind === "observe" || viewOnly,
      ...(effProto === "rdp" ? { rdp: { username: rdpUser, password: rdpPass, domain: rdpDomain } } : {}),
      ...(bg ? { background: { run_as: runAs === "account" ? account.trim() : runAs, desktop: desktopEnv, width, height } } : {}),
    });
  };
  const title = `${KIND_LABEL[kind]} · ${endpoint.hostname}`;
  const blocked = bg && (!bgSupport.ok || (runAs === "account" && !account.trim()));
  return (
    <Dialog open onClose={onClose} wide title={<span className="flex items-center gap-2">{kind === "bg" ? <EyeOff className="size-4" /> : kind === "observe" ? <Eye className="size-4" /> : <MonitorPlay className="size-4" />}{title}</span>}
      footer={<>
        <span className="mr-auto text-xs text-ink-3">{!endpoint.online ? "The endpoint is offline; the session starts when it next checks in." : bg ? "The signed-in user isn't asked or notified. Recorded in the Audit Log." : "If the endpoint's consent policy asks its user, the session starts once they allow it."}</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={bg ? <EyeOff className="size-4" /> : <Plug className="size-4" />} disabled={blocked} onClick={go}>{bg ? "Start background session" : "Connect"}</Button>
      </>}>
      <div className="space-y-4">
        {kind === "observe" && <Callout tone="info">View only: you see the user's real screen, and no clicks or keystrokes are sent. It follows the endpoint's remote session consent policy and is recorded in the Audit Log.</Callout>}
        {bg && <Callout tone={bgSupport.ok ? "info" : "warn"}>{bgSupport.note}{bgSupport.ok && " The session ends, and the apps in it are closed, when you end it."}</Callout>}
        {bg && bgSupport.proto === "stream" && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Run as" hint={runAs === "console_user" ? "Their apps, settings and files. Apps that allow one copy per user (some browsers) may refuse a second one." : runAs === "system" ? "Needs the Remote shell permission too." : undefined}>
              <Select value={runAs} onChange={(e) => setRunAs(e.target.value)}>
                <option value="console_user">The signed-in user</option>
                <option value="account">Another local account…</option>
                <option value="system">root</option>
              </Select>
            </Field>
            {runAs === "account" && <Field label="Account name"><Input value={account} onChange={(e) => setAccount(e.target.value)} autoComplete="off" placeholder="e.g. itadmin" /></Field>}
            <Field label="Desktop">
              <Select value={desktopEnv} onChange={(e) => setDesktopEnv(e.target.value)}>
                {DESKTOPS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Resolution">
              <Select value={res} onChange={(e) => setRes(e.target.value)}>
                {RESOLUTIONS.map(([w, h]) => <option key={w} value={`${w}x${h}`}>{w} × {h}</option>)}
              </Select>
            </Field>
          </div>
        )}
        {!bg && (
          <div className="grid gap-2 sm:grid-cols-3">
            {([
              ["stream", "Low-latency stream", "GPU-encoded video for games, video and creative apps (needs FFmpeg on the endpoint)"],
              ["rdp", "Remote Desktop (RDP)", endpoint.os === "windows" ? "Full Windows Remote Desktop session" : "Needs an RDP server such as xrdp"],
              ["vnc", "VNC", oldAgent ? (endpoint.os === "macos" ? "macOS Screen Sharing" : "Needs a VNC server on the endpoint (update the agent for the built-in one)") : endpoint.os === "macos" ? "macOS Screen Sharing, or the agent's built-in VNC server" : "The endpoint's VNC server, or the agent's built-in one if it has none"],
            ] as const).map(([id, label, sub]) => {
              const off = id === "rdp" && c && !c.rdp;
              return (
                <button key={id} type="button" disabled={!!off} onClick={() => setProto(id)}
                  className={cx("rounded-lg border p-3 text-left transition", proto === id ? "border-accent bg-accent-soft" : "border-line hover:bg-panel-2", off && "cursor-not-allowed opacity-50")}>
                  <div className="text-sm font-medium">{label}</div>
                  <div className="mt-0.5 text-xs text-ink-3">{off ? c?.rdp_note : sub}</div>
                </button>
              );
            })}
          </div>
        )}
        {(effProto === "stream" || effProto === "vnc") && !bg && (
          <Field label="Screen" hint="On an endpoint with more than one screen. You can switch screens in the session bar while connected.">
            <Select value={monitor} onChange={(e) => setMonitor(Number(e.target.value))}>
              <option value={ALL_SCREENS}>All screens</option>
              <option value={MAIN_SCREEN}>Main screen</option>
            </Select>
          </Field>
        )}
        {effProto === "stream" && (!bg || bgSupport.ok) && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quality" hint="You can change it in the session bar while connected.">
              <Select value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
                {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            <Field label="Video encoder" hint="Automatic picks the first GPU encoder that works, then falls back to software.">
              <Select value={encoder} onChange={(e) => setEncoder(e.target.value)}>
                <option value="auto">Automatic</option>
                <option value="nvenc">NVIDIA NVENC</option>
                <option value="amf">AMD AMF (Windows)</option>
                <option value="qsv">Intel Quick Sync</option>
                <option value="vaapi">VAAPI (Linux, AMD/Intel)</option>
                <option value="videotoolbox">Apple VideoToolbox</option>
                <option value="software">Software (x264)</option>
              </Select>
            </Field>
          </div>
        )}
        {effProto === "rdp" && (!bg || bgSupport.ok) && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Username"><Input value={rdpUser} onChange={(e) => setRdpUser(e.target.value)} autoComplete="off" placeholder="e.g. the LAPS account" /></Field>
            <Field label="Password"><Input type="password" value={rdpPass} onChange={(e) => setRdpPass(e.target.value)} autoComplete="off" /></Field>
            <Field label="Domain (optional)"><Input value={rdpDomain} onChange={(e) => setRdpDomain(e.target.value)} autoComplete="off" /></Field>
          </div>
        )}
        {kind === "live" && <Switch checked={viewOnly} onChange={setViewOnly} label="View only (don't send keyboard or mouse)" />}
      </div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ session view

/** Controls a player offers to the session bar. */
interface PlayerCtl {
  cad?: () => void;
  monitor?: (i: number) => void;
  quality?: (p: Preset) => void;
  shot?: () => string | null;
}

/** A remote desktop session in its tab: starts it, then shows the picture
 * under the session bar. Ending the tab ends the session. */
export function RemoteSessionView({ s, front, onEnd }: { s: RemoteSession; front: boolean; onEnd: () => void }) {
  const opts = s.opts!;
  const endpoint = s.endpoint;
  const bg = s.kind === "bg";
  const demo = useDemo();
  const [started, setStarted] = useState<Started | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("Starting the session…");
  const [info, setInfo] = useState<string | null>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [monitor, setMonitor] = useState<number>(opts.monitor);
  const [preset, setPreset] = useState<Preset>(opts.preset);
  const [game, setGame] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const frame = useRef<HTMLDivElement>(null);
  const ctl = useRef<PlayerCtl>({});
  const zoomApi = useRef<ZoomApi>(null);
  const [showMore, setShowMore] = useState(false);
  // On phones, secondary controls hide until "More controls" is tapped.
  const more = showMore ? "" : "max-sm:hidden";
  const [zoom, setZoom] = useState(1);
  // On phones and tablets, say how to zoom and click, for a few seconds.
  const [touchHint, setTouchHint] = useState(false);
  useEffect(() => {
    if (!started || !coarsePointer()) return;
    setTouchHint(true);
    const t = setTimeout(() => setTouchHint(false), 6000);
    return () => clearTimeout(t);
  }, [started]);
  const viewOnly = opts.viewOnly;

  // Start (deferred so React's development double-mount doesn't open two sessions).
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setErr(null); setEnded(null); setStarted(null); setScreens([]); setStatus("Starting the session…");
      if (demo) { setStarted({ session_id: "demo", ticket: "", ws_path: "" }); setStatus("Connected to the sample desktop (simulated)"); return; }
      try {
        if (opts.proto === "stream") {
          const why = await h264Unavailable();
          if (why) { setErr(why); return; }
        }
        const p = PRESETS[preset];
        const body = {
          protocol: opts.proto,
          ...(opts.proto === "stream" ? { stream: { encoder: opts.encoder, fps: p.fps, bitrate_kbps: p.bitrate_kbps, max_height: bg ? 0 : p.max_height, input: !viewOnly, ...(bg ? {} : { monitor }) } } : {}),
          ...(opts.proto === "vnc" ? { stream: { fps: 20, input: !viewOnly, monitor } } : {}),
          ...(opts.proto === "rdp" ? { rdp: opts.rdp } : {}),
          ...(opts.background ? { background: opts.background } : {}),
        };
        const st = await post<Started>(`/endpoints/${endpoint.id}/remote-desktop`, body);
        if (isDesktop) st.ws_path = await invoke<string>("ws_bridge", { path: st.ws_path });
        // The RDP password is used once, by the server; don't keep it here.
        if (opts.rdp) opts.rdp.password = "";
        if (!live) return;
        setStatus(endpoint.online ? "Waiting for the endpoint…" : "Waiting for the endpoint to check in…");
        setStartedAt(Date.now());
        setStarted(st);
      } catch (e) { if (live) setErr((e as Error).message); }
    }, 0);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const onClose = useCallback((why?: string) => { setStarted(null); setEnded(why ?? "The session ended."); }, []);
  const onScreens = useCallback((list: Screen[], current: number) => { setScreens(list); setMonitor(current); }, []);

  const fullscreen = async () => {
    const el = frame.current;
    if (!el) return;
    await el.requestFullscreen?.().catch(() => {});
    // Capture Esc, Windows key and Alt+Tab while full screen (Chrome, Edge).
    const kb = (navigator as unknown as { keyboard?: { lock?: () => Promise<void> } }).keyboard;
    await kb?.lock?.().catch(() => {});
  };
  const screenshot = () => {
    const url = ctl.current.shot?.();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `${endpoint.hostname}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.png`;
    a.click();
  };
  const connected = !!started;
  const proto = opts.proto;
  const pill = s.kind === "live" ? { tone: "bg-[#ff453a]/20 text-[#ff8a80]", text: viewOnly ? "User's screen · view only" : "User's screen" }
    : s.kind === "observe" ? { tone: "bg-white/10 text-white/80", text: "View only · nothing is sent" }
    : { tone: "bg-white/10 text-white/80", text: "Hidden from the user" };
  const barBtn = "flex h-7 items-center gap-1 rounded-md bg-white/10 px-2 text-xs text-white/90 hover:bg-white/20 disabled:opacity-40";
  const barSel = "h-7 rounded-md border border-white/15 bg-[#2a2a2d] px-1.5 text-xs text-white/90 outline-none";

  return (
    <div ref={frame} className="flex h-full flex-col bg-[#111114] text-[#f5f5f7]">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-[#333] bg-[#1f1f22] px-3 py-2 text-sm">
        <b className="flex min-w-0 items-center gap-1.5 font-semibold max-sm:flex-1"><span className="contents">{bg ? <EyeOff className="size-4" /> : s.kind === "observe" ? <Eye className="size-4" /> : <MonitorPlay className="size-4 shrink-0" />}</span><span className="truncate">{KIND_LABEL[s.kind]} · {endpoint.hostname}</span></b>
        {started && started.session_id !== "demo" && <span className={more}><SessionLimit startedAt={startedAt} dark /></span>}
        <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-medium", pill.tone, more)}>{pill.text}</span>
        <span className={cx("rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/80", more)}>{proto === "stream" ? "Stream" : proto.toUpperCase()}</span>
        <span className={cx("min-w-0 flex-1 basis-24 truncate text-xs text-white/55", more)} title={info ?? undefined}>{ended ? "Ended" : err ? "Couldn't start" : status}{info ? ` · ${info}` : ""}</span>
        {connected && proto === "stream" && !bg && (
          <select className={cx(barSel, more)} aria-label="Quality" value={preset} onChange={(e) => { const p = e.target.value as Preset; setPreset(p); ctl.current.quality?.(p); }}>
            {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.short}</option>)}
          </select>
        )}
        {connected && screens.length > 1 && (
          <select className={cx(barSel, more)} aria-label="Screen" value={monitor} onChange={(e) => { const i = Number(e.target.value); setMonitor(i); ctl.current.monitor?.(i); }}>
            <option value={ALL_SCREENS}>All screens</option>
            {screens.map((x) => <option key={x.index} value={x.index}>{screenLabel(x)}</option>)}
          </select>
        )}
        {connected && proto === "stream" && !viewOnly && (
          <button className={cx(barBtn, game && "bg-accent text-white", more)} title="Lock the mouse to the stream (relative movement for games). Press Esc to release." onClick={() => setGame((g) => !g)}><Gamepad2 className="size-3.5" />Game mode</button>
        )}
        {connected && proto !== "stream" && !viewOnly && <button className={cx(barBtn, more)} onClick={() => ctl.current.cad?.()}><Keyboard className="size-3.5" />Ctrl+Alt+Del</button>}
        {connected && <button className={cx(barBtn, more)} title="Save a screenshot of what you see" aria-label="Screenshot" onClick={screenshot}><Camera className="size-3.5" /></button>}
        {connected && (
          <span className="flex items-center gap-0.5" role="group" aria-label="Zoom">
            <button className={barBtn} aria-label="Zoom out" title="Zoom out (Ctrl+wheel or pinch)" disabled={zoom <= ZOOM_MIN + 0.01} onClick={() => zoomApi.current?.zoomOut()}><ZoomOut className="size-3.5" /></button>
            <button className={cx(barBtn, "min-w-[3.25rem] justify-center tabular-nums")} title={zoom > 1.01 ? "Fit to the window" : "Fitted to the window"} onClick={() => zoomApi.current?.fit()}>{zoom > 1.01 ? `${Math.round(zoom * 100)}%` : "Fit"}</button>
            <button className={barBtn} aria-label="Zoom in" title="Zoom in (Ctrl+wheel or pinch)" disabled={zoom >= ZOOM_MAX - 0.01} onClick={() => zoomApi.current?.zoomIn()}><ZoomIn className="size-3.5" /></button>
            <button className={cx(barBtn, more)} title="Actual size: one remote pixel per screen pixel" onClick={() => zoomApi.current?.actual()}>1:1</button>
          </span>
        )}
        {connected && <button className={cx(barBtn, more)} onClick={fullscreen}><Maximize className="size-3.5" />Full screen</button>}
        {/* Phones: the bar is one row; the rest of the controls are one tap away. */}
        <button className={cx(barBtn, "sm:hidden", showMore && "bg-white/25")} aria-label={showMore ? "Fewer controls" : "More controls"} aria-expanded={showMore} onClick={() => setShowMore((m) => !m)}><MoreHorizontal className="size-3.5" /></button>
        <button className="flex h-7 items-center gap-1 rounded-md bg-[#ff453a] px-2.5 text-xs font-medium text-white hover:bg-[#ff5c52]" aria-label="End session" onClick={onEnd}><X className="size-3.5" /><span className="max-sm:hidden">End session</span></button>
      </div>
      <div className="relative min-h-0 flex-1 bg-black">
        {started && (
          <ZoomView ref={zoomApi} onZoom={setZoom} input={!viewOnly}>
            {started.session_id === "demo" && <DemoDesktop endpoint={endpoint} background={bg} />}
            {started.session_id !== "demo" && proto === "stream" && <StreamPlayer started={started} viewOnly={viewOnly} game={game} front={front} onGameEnd={() => setGame(false)} setStatus={setStatus} setInfo={setInfo} onClose={onClose} onScreens={onScreens} ctl={ctl} />}
            {started.session_id !== "demo" && proto === "vnc" && <VncPlayer started={started} viewOnly={viewOnly} endpoint={endpoint} setStatus={setStatus} onClose={onClose} onScreens={onScreens} ctl={ctl} />}
            {started.session_id !== "demo" && proto === "rdp" && <RdpPlayer started={started} viewOnly={viewOnly} setStatus={setStatus} onClose={onClose} ctl={ctl} />}
          </ZoomView>
        )}
        {started && touchHint && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 mx-auto w-fit max-w-[92%] rounded-full bg-black/75 px-4 py-2 text-center text-xs text-white shadow-lg">
            Pinch to zoom · drag to move around{viewOnly ? "" : " · tap to click · hold to right-click"}
          </div>
        )}
        {!connected && (err || ended) && (
          <div className="absolute inset-0 grid place-items-center p-6">
            <div className="max-w-lg space-y-3 rounded-xl bg-panel p-5 text-ink shadow-xl">
              <div className="text-sm font-semibold">{err ? "The session didn't start" : "The session ended"}</div>
              <p className="whitespace-pre-wrap text-sm text-ink-2">{err ?? ended}</p>
              {proto === "rdp" && <p className="text-xs text-ink-3">To sign in again, open a new Remote Desktop session from the endpoint (the password isn't kept).</p>}
              <div className="flex gap-2">
                {proto !== "rdp" && <Button variant="primary" icon={<RotateCw className="size-4" />} onClick={() => setAttempt((n) => n + 1)}>Connect again</Button>}
                <Button onClick={onEnd}>Close tab</Button>
              </div>
            </div>
          </div>
        )}
        {!connected && !err && !ended && <div className="absolute inset-0 grid place-items-center text-sm text-white/60">{status}</div>}
      </div>
    </div>
  );
}

interface PlayerProps { started: Started; viewOnly: boolean; setStatus: (s: string) => void; onClose: (why?: string) => void; ctl: React.MutableRefObject<PlayerCtl> }

// ------------------------------------------------------------------ low-latency stream

/** SPS bytes after the NAL header give the avc1 codec string. */
function codecFromAu(au: Uint8Array): string | null {
  for (let i = 0; i + 7 < au.length; i++) {
    if (au[i] === 0 && au[i + 1] === 0 && au[i + 2] === 1 && (au[i + 3] & 0x1f) === 7) {
      const h = (b: number) => b.toString(16).padStart(2, "0");
      return `avc1.${h(au[i + 4])}${h(au[i + 5])}${h(au[i + 6])}`;
    }
  }
  return null;
}

function frameMsg(type: number, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(body.length + 5);
  out[0] = type;
  new DataView(out.buffer).setUint32(1, body.length);
  out.set(body, 5);
  return out;
}
const INPUT = 10, CONTROL = 11;

function StreamPlayer({ started, viewOnly, game, front, onGameEnd, setStatus, setInfo, onClose, onScreens, ctl }: PlayerProps & { game: boolean; front: boolean; onGameEnd: () => void; setInfo: (s: string | null) => void; onScreens: (s: Screen[], current: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ws = useRef<WebSocket | null>(null);
  const enc = useRef(new TextEncoder());

  const send = useCallback((ev: object) => {
    const w = ws.current;
    if (!w || w.readyState !== 1 || viewOnly) return;
    w.send(frameMsg(INPUT, enc.current.encode(JSON.stringify(ev))));
  }, [viewOnly]);

  useEffect(() => {
    if (!("VideoDecoder" in window)) {
      onClose("This browser can't decode the stream (no WebCodecs). Use a current Chrome, Edge, Safari or Firefox, over HTTPS.");
      return;
    }
    const cv = canvas.current!;
    const ctx = cv.getContext("2d", { alpha: false, desynchronized: true }) as CanvasRenderingContext2D;
    let decoder: VideoDecoder | null = null;
    let configured = "";
    let needKey = true;
    let buf = new Uint8Array(0);
    let frames = 0, bytes = 0, last = performance.now();
    let closedWhy: string | undefined;
    let encoderLabel = "";

    const newDecoder = () => {
      if (decoder && decoder.state !== "closed") decoder.close();
      decoder = new VideoDecoder({
        output: (f) => {
          if (cv.width !== f.displayWidth || cv.height !== f.displayHeight) { cv.width = f.displayWidth; cv.height = f.displayHeight; }
          ctx.drawImage(f, 0, 0);
          f.close();
          frames++;
        },
        error: (e) => { console.warn("decoder", e); needKey = true; configured = ""; },
      });
    };
    newDecoder();

    const onFrame = (body: Uint8Array) => {
      const key = (body[0] & 1) === 1;
      const ts = Number(new DataView(body.buffer, body.byteOffset + 1, 8).getBigUint64(0));
      const au = body.subarray(9);
      bytes += au.length;
      if (key) {
        const codec = codecFromAu(au);
        if (codec && (codec !== configured || decoder!.state !== "configured")) {
          if (decoder!.state === "closed") newDecoder();
          // The browser picks hardware decoding when it has it.
          decoder!.configure({ codec, optimizeForLatency: true });
          configured = codec;
        }
        needKey = false;
      }
      if (needKey || decoder!.state !== "configured") return;
      // Falling behind: drop to the next keyframe instead of adding delay.
      if (!key && decoder!.decodeQueueSize > 4) { needKey = true; return; }
      decoder!.decode(new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp: ts, data: au }));
    };

    const sock = new WebSocket(wsUrl(started.ws_path));
    sock.binaryType = "arraybuffer";
    ws.current = sock;
    const control = (o: object) => { if (sock.readyState === 1) sock.send(frameMsg(CONTROL, enc.current.encode(JSON.stringify(o)))); };
    ctl.current = {
      monitor: (i) => control({ monitor: i }),
      quality: (p) => { const q = PRESETS[p]; control({ quality: { fps: q.fps, bitrate_kbps: q.bitrate_kbps, max_height: q.max_height } }); },
      shot: () => (cv.width ? cv.toDataURL("image/png") : null),
    };
    sock.onmessage = (e) => {
      if (typeof e.data === "string") return;
      const chunk = new Uint8Array(e.data as ArrayBuffer);
      const merged = new Uint8Array(buf.length + chunk.length);
      merged.set(buf); merged.set(chunk, buf.length);
      let off = 0;
      while (merged.length - off >= 5) {
        const len = new DataView(merged.buffer, off + 1, 4).getUint32(0);
        if (merged.length - off - 5 < len) break;
        const type = merged[off];
        const body = merged.subarray(off + 5, off + 5 + len);
        off += 5 + len;
        if (type === 2) onFrame(body);
        else if (type === 1) {
          // Hello: sent at the start and whenever the picture changes
          // (another screen, new quality); a new keyframe follows.
          const h = JSON.parse(new TextDecoder().decode(body));
          encoderLabel = h.background ? `${h.background} · ${h.encoder}` : `${h.encoder} · ${h.capture}`;
          setStatus(h.input ? "Connected" : `Connected, view only${h.input_note ? ` (${h.input_note})` : ""}`);
          if (Array.isArray(h.screens)) onScreens(h.screens as Screen[], typeof h.monitor === "number" ? h.monitor : ALL_SCREENS);
          needKey = true; configured = "";
        } else if (type === 3) {
          const s = JSON.parse(new TextDecoder().decode(body));
          if (s.error) closedWhy = s.message; else setStatus(s.message);
        }
      }
      buf = merged.slice(off);
    };
    sock.onclose = () => onClose(closedWhy ?? (frames === 0 && !encoderLabel ? "The stream didn't start. The endpoint's user may have declined, or remote desktop is off for it." : undefined));
    const stats = setInterval(() => {
      const now = performance.now();
      const s = (now - last) / 1000;
      if (frames > 0) setInfo(`${encoderLabel} · ${Math.round(frames / s)} fps · ${((bytes * 8) / s / 1e6).toFixed(1)} Mbit/s · ${cv.width}×${cv.height}`);
      frames = 0; bytes = 0; last = now;
    }, 1000);
    return () => { clearInterval(stats); sock.onclose = null; sock.close(); ctl.current = {}; if (decoder && decoder.state !== "closed") decoder.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started.ws_path]);

  // Pointer lock for game mode.
  useEffect(() => {
    const cv = canvas.current!;
    if (game) cv.requestPointerLock?.();
    else if (document.pointerLockElement === cv) document.exitPointerLock();
    const onChange = () => { if (document.pointerLockElement !== cv && game) onGameEnd(); };
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, [game, onGameEnd]);
  // Let go of held keys when the tab goes to the back.
  useEffect(() => { if (!front) send({ t: "r" }); }, [front, send]);

  // Where on the picture a pointer event lands (the canvas is letterboxed).
  const pos = (e: React.PointerEvent | React.WheelEvent) => {
    const cv = canvas.current!;
    const r = cv.getBoundingClientRect();
    const scale = Math.min(r.width / (cv.width || 1), r.height / (cv.height || 1));
    const w = cv.width * scale, h = cv.height * scale;
    const x = (e.clientX - r.left - (r.width - w) / 2) / w;
    const y = (e.clientY - r.top - (r.height - h) / 2) / h;
    return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
  };

  return (
    <canvas ref={canvas} tabIndex={0}
      className="h-full w-full cursor-default bg-black object-contain outline-none"
      onContextMenu={(e) => e.preventDefault()}
      onPointerMove={(e) => {
        if (document.pointerLockElement === canvas.current) send({ t: "rm", dx: e.movementX, dy: e.movementY });
        else send({ t: "m", ...pos(e) });
      }}
      onPointerDown={(e) => { canvas.current?.focus(); e.preventDefault(); if (document.pointerLockElement !== canvas.current) send({ t: "m", ...pos(e) }); send({ t: "b", b: e.button, d: true }); }}
      onPointerUp={(e) => { e.preventDefault(); send({ t: "b", b: e.button, d: false }); }}
      onWheel={(e) => send({ t: "w", dx: e.deltaX / 100, dy: e.deltaY / 100 })}
      onKeyDown={(e) => { e.preventDefault(); if (!e.repeat) send({ t: "k", code: e.code, d: true }); }}
      onKeyUp={(e) => { e.preventDefault(); send({ t: "k", code: e.code, d: false }); }}
      onBlur={() => send({ t: "r" })}
    />
  );
}

// ------------------------------------------------------------------ VNC (noVNC)

/** The session WebSocket as noVNC's channel, minus our text messages: the
 * agent's built-in VNC server sends its screens (or an error) as JSON text
 * before RFB starts, and takes `{"monitor": n}` as text to switch screens. */
class FilteredChannel {
  binaryType: BinaryType = "arraybuffer";
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  private ws: WebSocket;
  constructor(ws: WebSocket, onText: (t: string) => void) {
    this.ws = ws;
    ws.binaryType = "arraybuffer";
    ws.onopen = (e) => this.onopen?.(e);
    ws.onmessage = (e) => { if (typeof e.data === "string") onText(e.data); else this.onmessage?.(e); };
    ws.onclose = (e) => this.onclose?.(e);
    ws.onerror = (e) => this.onerror?.(e);
  }
  get protocol() { return this.ws.protocol; }
  get readyState() { return this.ws.readyState; }
  send(d: ArrayBufferLike | ArrayBufferView | string) { this.ws.send(d as ArrayBuffer); }
  close() { this.ws.close(); }
}

function VncPlayer({ started, viewOnly, endpoint, setStatus, onClose, onScreens, ctl }: PlayerProps & { endpoint: Endpoint; onScreens: (s: Screen[], current: number) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [needPw, setNeedPw] = useState(false);
  const [pw, setPw] = useState("");
  const rfbRef = useRef<{ sendCredentials: (c: { password: string; username?: string }) => void; disconnect: () => void } | null>(null);
  useEffect(() => {
    let rfb: import("@novnc/novnc").default | null = null;
    let cancelled = false;
    let builtIn = false;
    let failure: string | null = null;
    let connected = false;
    const ws = new WebSocket(wsUrl(started.ws_path));
    const chan = new FilteredChannel(ws, (text) => {
      try {
        const m = JSON.parse(text);
        if (m.error) { failure = m.error; return; }
        builtIn = true;
        if (Array.isArray(m.screens)) onScreens(m.screens as Screen[], typeof m.monitor === "number" ? m.monitor : ALL_SCREENS);
        if (!m.input && !viewOnly && m.input_note) setStatus(`Connected, view only (${m.input_note})`);
      } catch { /* not ours */ }
    });
    ctl.current = {
      monitor: (i) => { if (builtIn && ws.readyState === 1) ws.send(JSON.stringify({ monitor: i })); },
      shot: () => { try { return rfb?.toDataURL("image/png") ?? null; } catch { return null; } },
    };
    void import("@novnc/novnc").then(({ default: RFB }) => {
      if (cancelled) return;
      rfb = new RFB(host.current!, chan as unknown as WebSocket);
      rfb.scaleViewport = true;
      rfb.resizeSession = false;
      rfb.viewOnly = viewOnly;
      rfb.focusOnClick = true;
      rfbRef.current = rfb;
      ctl.current.cad = () => rfb?.sendCtrlAltDel();
      rfb.addEventListener("connect", () => { connected = true; setStatus(builtIn ? "Connected · built-in VNC server" : "Connected"); });
      rfb.addEventListener("credentialsrequired", () => { setNeedPw(true); setStatus("The VNC server wants a password"); });
      rfb.addEventListener("securityfailure", (e) => { failure = (e as CustomEvent).detail?.reason || failure; setStatus(`Sign-in failed: ${(e as CustomEvent).detail?.reason ?? ""}`); });
      rfb.addEventListener("disconnect", (e) => {
        if ((e as CustomEvent).detail?.clean && !failure) { onClose(); return; }
        if (failure) { onClose(failure); return; }
        if (!connected) {
          onClose(agentAtLeast(endpoint.agent_version, VNC_BUILTIN_MIN_AGENT)
            ? "The VNC connection closed before it started. The endpoint's user may have declined, or remote desktop is off for it."
            : `The VNC connection closed: nothing on the endpoint listens on port 5900. Its agent (${endpoint.agent_version || "unknown version"}) is older than ${VNC_BUILTIN_MIN_AGENT}, which brings a built-in VNC server. Update the agent, turn on a VNC server (macOS: System Settings › General › Sharing › Screen Sharing), or use the Low-latency stream.`);
          return;
        }
        onClose("The VNC connection closed.");
      });
    }).catch((e) => onClose(`The VNC viewer didn't load: ${(e as Error).message}`));
    return () => { cancelled = true; ctl.current = {}; try { rfb?.disconnect(); } catch { /* gone */ } if (!rfb) ws.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started.ws_path]);
  return (
    <>
      <div ref={host} className="h-full w-full" />
      {needPw && (
        <form className="absolute inset-x-0 top-6 mx-auto w-72 space-y-2 rounded-lg bg-panel p-4 text-ink shadow-xl" onSubmit={(e) => { e.preventDefault(); rfbRef.current?.sendCredentials({ password: pw }); setNeedPw(false); setPw(""); }}>
          <Field label="VNC password"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></Field>
          <Button type="submit" variant="primary" className="w-full">Send</Button>
        </form>
      )}
    </>
  );
}

// ------------------------------------------------------------------ RDP (Guacamole)

function RdpPlayer({ started, viewOnly, setStatus, onClose, ctl }: PlayerProps) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let client: import("guacamole-common-js").default.Client | null = null;
    let kb: import("guacamole-common-js").default.Keyboard | null = null;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    void import("guacamole-common-js").then(({ default: Guacamole }) => {
      if (cancelled) return;
      const el = host.current!;
      const tunnel = new Guacamole.WebSocketTunnel(wsUrl(started.ws_path));
      const c = new Guacamole.Client(tunnel);
      client = c;
      const display = c.getDisplay();
      const de = display.getElement();
      el.appendChild(de);
      const fit = () => {
        const w = display.getWidth(), h = display.getHeight();
        if (w && h && el.clientWidth) display.scale(Math.min(el.clientWidth / w, el.clientHeight / h));
      };
      display.onresize = fit;
      ro = new ResizeObserver(fit);
      ro.observe(el);
      ctl.current.shot = () => { try { return display.flatten().toDataURL("image/png"); } catch { return null; } };
      const states = ["Idle", "Connecting…", "Waiting for the endpoint…", "Connected", "Disconnecting…", "Disconnected"];
      c.onstatechange = (s) => { setStatus(states[s] ?? ""); if (s === 5) onClose(); };
      c.onerror = (st) => onClose(st.message || "The Remote Desktop connection failed. Check the username and password, and that Remote Desktop is on.");
      if (!viewOnly) {
        const mouse = new Guacamole.Mouse(de);
        mouse.onEach(["mousedown", "mousemove", "mouseup"], (e) => c.sendMouseState(e.state, true));
        kb = new Guacamole.Keyboard(el);
        el.tabIndex = 0;
        kb.onkeydown = (ks) => { c.sendKeyEvent(1, ks); return false; };
        kb.onkeyup = (ks) => c.sendKeyEvent(0, ks);
        de.addEventListener("mousedown", () => el.focus());
        // Ctrl+Alt+Del keysyms: Control_L, Alt_L, Delete.
        ctl.current.cad = () => { for (const k of [0xffe3, 0xffe9, 0xffff]) c.sendKeyEvent(1, k); for (const k of [0xffff, 0xffe9, 0xffe3]) c.sendKeyEvent(0, k); };
      }
      const w = Math.round(el.clientWidth * (window.devicePixelRatio || 1));
      const h = Math.round(el.clientHeight * (window.devicePixelRatio || 1));
      c.connect(`ticket=${encodeURIComponent(started.ticket)}&width=${w}&height=${h}&dpi=${Math.round(96 * (window.devicePixelRatio || 1))}`);
    });
    return () => { cancelled = true; ro?.disconnect(); kb?.reset(); ctl.current = {}; try { client?.disconnect(); } catch { /* gone */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started.ws_path]);
  return <div ref={host} className="grid h-full w-full place-items-center overflow-hidden outline-none" />;
}
