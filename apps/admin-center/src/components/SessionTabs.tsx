// The session tab bar: the Admin Center plus one tab per open remote
// session (live, observe, background or remote shell). Sessions keep
// running on the tabs behind; the x on a tab ends its session, Ctrl+`
// cycles through the tabs, and + opens a new session on the endpoint you're
// looking at. The bar is always there once signed in, so opening the first
// session doesn't move the page.
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, Eye, EyeOff, Layers, LayoutDashboard, MonitorPlay, Plug, Plus, Terminal, X } from "lucide-react";
import { get } from "../lib/api";
import { useAllows, useCan } from "../lib/session";
import type { Endpoint } from "../lib/types";
import {
  KIND_LABEL, SESSION_LIMIT, SessionsContext, type ConnectOptions, type RemoteSession, type SessionKind, type SessionsCtx,
} from "../lib/remoteSessions";
import { ConnectDialog, RemoteSessionView, backgroundSupport } from "./RemoteViewer";
import { RemoteShell } from "./RemoteShell";
import { Dialog, MenuPanel, useToast, cx } from "./ui";
import { RemoteDesktop } from "./RemoteDesktop";

const ICON: Record<SessionKind, ReactNode> = {
  live: <MonitorPlay className="size-3.5" />, observe: <Eye className="size-3.5" />, bg: <EyeOff className="size-3.5" />, shell: <Terminal className="size-3.5" />,
};
/** Sessions the endpoint's user can see get a red dot. */
const userSees = (k: SessionKind) => k === "live";

export function RemoteSessions({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<RemoteSession[]>([]);
  const [view, setView] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ e: Endpoint; kind: Exclude<SessionKind, "shell"> } | null>(null);
  const toast = useToast();

  const open = useCallback((e: Endpoint, kind: SessionKind, opts?: ConnectOptions) => {
    setSessions((list) => {
      if (list.length >= SESSION_LIMIT) {
        setTimeout(() => toast("bad", `You have ${SESSION_LIMIT} sessions open, the most allowed. End one first.`), 0);
        return list;
      }
      const s: RemoteSession = { id: crypto.randomUUID(), kind, endpoint: e, opts, openedAt: Date.now() };
      setView(s.id);
      return [...list, s];
    });
  }, [toast]);
  const close = useCallback((id: string) => {
    setSessions((list) => {
      const i = list.findIndex((x) => x.id === id);
      const next = list.filter((x) => x.id !== id);
      // Closing the tab in front shows its neighbour, or the Admin Center.
      setView((v) => (v === id ? (next[Math.min(i, next.length - 1)]?.id ?? null) : v));
      return next;
    });
  }, []);
  const connect = useCallback((e: Endpoint, kind: SessionKind) => {
    if (kind === "shell") open(e, "shell");
    else setAsking({ e, kind });
  }, [open]);
  const ctx: SessionsCtx = useMemo(() => ({ sessions, view, show: setView, close, connect, open }), [sessions, view, close, connect, open]);

  // Ctrl+` cycles through the tabs (Admin Center first).
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      if (!ev.ctrlKey || ev.code !== "Backquote") return;
      ev.preventDefault();
      const ids: (string | null)[] = [null, ...sessions.map((s) => s.id)];
      const i = ids.indexOf(view);
      setView(ids[(i + (ev.shiftKey ? ids.length - 1 : 1)) % ids.length]);
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [sessions, view]);
  // Ask before closing the window with sessions open.
  useEffect(() => {
    if (!sessions.length) return;
    const h = (ev: BeforeUnloadEvent) => { ev.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sessions.length]);

  return (
    <SessionsContext.Provider value={ctx}>
      <div className="flex h-full flex-col">
        <TabBar />
        <div className="relative min-h-0 flex-1">
          <div className={cx("h-full", view && "invisible")} aria-hidden={!!view}>{children}</div>
          {sessions.map((s) => (
            <div key={s.id} className={cx("absolute inset-0", view === s.id ? "z-10" : "pointer-events-none invisible")} role="tabpanel" aria-label={`${KIND_LABEL[s.kind]} · ${s.endpoint.hostname}`}>
              {s.kind === "shell"
                ? <ShellView s={s} onEnd={() => close(s.id)} />
                : <RemoteSessionView s={s} front={view === s.id} onEnd={() => close(s.id)} />}
            </div>
          ))}
        </div>
      </div>
      {asking && <ConnectDialog endpoint={asking.e} kind={asking.kind} onClose={() => setAsking(null)} onConnect={(o) => { open(asking.e, asking.kind, o); setAsking(null); }} />}
    </SessionsContext.Provider>
  );
}

function ShellView({ s, onEnd }: { s: RemoteSession; onEnd: () => void }) {
  return (
    <div className="flex h-full flex-col bg-[#111114] text-[#f5f5f7]">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-[#333] bg-[#1f1f22] px-3 py-2 text-sm">
        <b className="flex items-center gap-1.5 font-semibold"><Terminal className="size-4" />Remote shell · {s.endpoint.hostname}</b>
        <span className="text-xs text-white/55">Every session is in the Audit Log</span>
        <span className="flex-1" />
        <button className="flex h-7 items-center gap-1 rounded-md bg-[#ff453a] px-2.5 text-xs font-medium text-white hover:bg-[#ff5c52]" onClick={onEnd}><X className="size-3.5" />End session</button>
      </div>
      <div className="min-h-0 flex-1 p-3 [&_.text-ink-3]:text-white/55"><RemoteShell endpoint={s.endpoint} autoConnect fill /></div>
    </div>
  );
}

/** How many session tabs fit next to Admin Center, More and +. */
const tabsThatFit = () => Math.max(2, Math.min(8, Math.floor((window.innerWidth - (window.innerWidth < 600 ? 160 : 420)) / 190)));

function TabBar() {
  const ctx = useContextStrict();
  const { sessions, view, show, close } = ctx;
  const [menu, setMenu] = useState<"more" | "plus" | null>(null);
  const [fit, setFit] = useState(tabsThatFit);
  useEffect(() => { const h = () => setFit(tabsThatFit()); window.addEventListener("resize", h); return () => window.removeEventListener("resize", h); }, []);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const h = (e: MouseEvent) => { if (!bar.current?.contains(e.target as Node)) setMenu(null); };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [menu]);

  // The tab in front plus the most recent ones that fit; the rest under More.
  const shown = new Set(sessions.slice(-fit).map((s) => s.id));
  if (view && !shown.has(view) && sessions.length) { shown.delete(sessions[sessions.length - fit]?.id ?? ""); shown.add(view); }
  const hidden = sessions.filter((s) => !shown.has(s.id));
  const label = (s: RemoteSession) => `${KIND_LABEL[s.kind]} · ${s.endpoint.hostname}`;

  return (
    <div ref={bar} role="tablist" aria-label="Open sessions" className={cx("relative z-30 flex h-9 shrink-0 items-end gap-0.5 border-b border-[#333] bg-[#1a1a1d] px-2 text-xs text-[#b8b8bf] narrow:h-8 short:h-8", !sessions.length && "very-short:hidden")}>
      <button role="tab" aria-selected={view === null} onClick={() => show(null)}
        className={cx("flex h-[30px] items-center gap-1.5 rounded-t-lg px-3", view === null ? "bg-[#2f2f34] text-white shadow-[inset_0_2px_0_var(--color-accent)]" : "hover:bg-[#2a2a2e] hover:text-white")}>
        <LayoutDashboard className="size-3.5" />Admin Center
      </button>
      {sessions.filter((s) => shown.has(s.id)).map((s) => (
        <div key={s.id} role="tab" aria-selected={view === s.id} tabIndex={0} title={label(s)} onClick={() => show(s.id)} onKeyDown={(e) => { if (e.key === "Enter") show(s.id); }}
          className={cx("group flex h-[30px] max-w-[230px] cursor-pointer items-center gap-1.5 rounded-t-lg pl-2.5 pr-1", view === s.id ? "bg-[#2f2f34] text-white shadow-[inset_0_2px_0_var(--color-accent)]" : "hover:bg-[#2a2a2e] hover:text-white")}>
          {ICON[s.kind]}<span className="truncate">{label(s)}</span>
          {userSees(s.kind) && <i className="size-[7px] shrink-0 rounded-full bg-[#ff453a] shadow-[0_0_0_3px_rgb(255_69_58/0.2)]" aria-label="The user can see this session" />}
          <button aria-label="End this session" title="End session" onClick={(e) => { e.stopPropagation(); close(s.id); }} className="grid size-[18px] shrink-0 place-items-center rounded text-[#999] hover:bg-[#4a4a50] hover:text-white"><X className="size-3" /></button>
        </div>
      ))}
      {hidden.length > 0 && (
        <button onClick={() => setMenu(menu === "more" ? null : "more")} aria-haspopup="menu"
          className={cx("mb-0.5 ml-1 flex h-[26px] items-center gap-1 rounded-lg bg-[#2a2a2e] px-2 text-[#ddd]", (menu === "more" || hidden.some((s) => s.id === view)) && "bg-[#3a3a40] text-white")}>
          <Layers className="size-3.5" />{hidden.length} more{hidden.some((s) => userSees(s.kind)) && <i className="size-[7px] rounded-full bg-[#ff453a]" />}<ChevronDown className="size-3" />
        </button>
      )}
      <button onClick={() => setMenu(menu === "plus" ? null : "plus")} aria-haspopup="menu" aria-label="New session tab" title="New session tab"
        className={cx("mb-0.5 ml-1 grid h-[26px] w-7 place-items-center rounded-lg hover:bg-[#2a2a2e] hover:text-white", menu === "plus" && "bg-[#2a2a2e] text-white")}><Plus className="size-4" /></button>
      <span className="mb-2 ml-auto hidden whitespace-nowrap pl-3 text-[11px] text-[#77777f] lg:inline">
        {sessions.length >= 8 && <span className="text-[#ffcc66]">{sessions.length} of {SESSION_LIMIT} open · </span>}Ctrl+` switches tabs
      </span>
      {menu === "more" && (
        <MenuPanel label="Open sessions" onClose={() => setMenu(null)} className="left-1/2 top-9 w-[min(420px,94vw)] -translate-x-1/2">
          <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-ink-3">All open sessions · {sessions.length} of {SESSION_LIMIT}</div>
          {sessions.map((s) => (
            <div key={s.id} className={cx("flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] hover:bg-fill", view === s.id && "bg-accent-soft")}>
              <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => { show(s.id); setMenu(null); }}>{ICON[s.kind]}<span className="truncate">{label(s)}</span>{userSees(s.kind) && <i className="size-[7px] rounded-full bg-bad" />}</button>
              <button aria-label="End this session" title="End session" onClick={() => close(s.id)} className="grid size-6 place-items-center rounded-md text-ink-3 hover:bg-fill hover:text-ink"><X className="size-3.5" /></button>
            </div>
          ))}
          <div className="mt-1 flex items-center gap-2 border-t border-line px-2.5 pb-1 pt-2 text-[11.5px] text-ink-3">
            <button className="rounded-md bg-fill px-2 py-1 text-ink hover:bg-ink/10" onClick={() => { sessions.filter((s) => s.id !== view).forEach((s) => close(s.id)); setMenu(null); }}>End all except the one in front</button>
            <span>Sessions also end at the time limit in <Link className="text-accent" to="/settings" onClick={() => { show(null); setMenu(null); }}>Settings › Remote access</Link>.</span>
          </div>
        </MenuPanel>
      )}
      {menu === "plus" && <PlusMenu onDone={() => setMenu(null)} />}
    </div>
  );
}

/** The + menu: a new session on the endpoint you're looking at. */
function PlusMenu({ onDone }: { onDone: () => void }) {
  const ctx = useContextStrict();
  const can = useCan();
  const loc = useLocation();
  const front = ctx.sessions.find((s) => s.id === ctx.view);
  const id = front?.endpoint.id ?? loc.pathname.match(/^\/endpoints\/([0-9a-f-]{36})/)?.[1];
  const [e, setE] = useState<Endpoint | null>(front?.endpoint ?? null);
  useEffect(() => { if (id && !front) get<Endpoint>(`/endpoints/${id}`).then(setE).catch(() => setE(null)); }, [id, front]);
  const item = (kind: SessionKind, sub: string) => (
    <button key={kind} role="menuitem" className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-fill" onClick={() => { if (e) ctx.connect(e, kind); onDone(); }}>
      <span className="mt-0.5">{ICON[kind]}</span><span><b className="block text-[13px] font-medium">{KIND_LABEL[kind]}</b><small className="text-[11.5px] text-ink-3">{sub}</small></span>
    </button>
  );
  const bg = e && backgroundSupport(e).ok;
  return (
    <MenuPanel label="New session tab" onClose={onDone} className="left-1/2 top-9 w-[min(360px,94vw)] -translate-x-1/2">
      {e && e.os !== "android" ? (
        <>
          <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-ink-3">New tab on {e.hostname}</div>
          {can("remote_desktop") && item("live", "See and control the user's screen")}
          {can("remote_desktop") && item("observe", "Watch the user's screen; nothing is sent")}
          {can("background_session") && bg && item("bg", "A separate, hidden desktop")}
          {can("remote_shell") && item("shell", `${e.os === "windows" ? "PowerShell as SYSTEM" : "Login shell as root"}`)}
        </>
      ) : (
        <p className="px-2.5 py-2 text-[12.5px] text-ink-2">Open an endpoint first, then use + to start a session on it. <Link className="text-accent" to="/endpoints" onClick={() => { ctx.show(null); onDone(); }}>Go to Endpoints</Link></p>
      )}
      <div className="mt-1 border-t border-line px-2.5 pb-1 pt-2 text-[11.5px] text-ink-3">{ctx.sessions.length} of {SESSION_LIMIT} tabs open.</div>
    </MenuPanel>
  );
}

function useContextStrict(): SessionsCtx {
  const c = useContext(SessionsContext);
  if (!c) throw new Error("RemoteSessions provider missing");
  return c;
}

/** The endpoint page's "Remote desktop" menu: live session, observe screen
 * (view only), background session, or your own RDP/VNC/SSH app. Each
 * session opens in a new tab. */
export function RemoteDesktopMenu({ endpoint: e, attended = true, background = true }: { endpoint: Endpoint; attended?: boolean; background?: boolean }) {
  const ctx = useContextStrict();
  const allows = useAllows();
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (ev: MouseEvent) => { if (!ref.current?.contains(ev.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);
  if (e.os === "android") return null;
  const support = backgroundSupport(e);
  const bg = allows("endpoint_admin") ? support : { ok: false, note: "Needs a machine with endpoint admin access." };
  const item = (kind: Exclude<SessionKind, "shell">, title: string, sub: string, ok: boolean) => (
    <button key={kind} role="menuitem" disabled={!ok} onClick={() => { setOpen(false); ctx.connect(e, kind); }}
      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
      <span className="mt-0.5 text-accent">{ICON[kind]}</span><span><b className="block text-[13px] font-medium">{title}</b><small className="block text-[11.5px] leading-snug text-ink-3">{sub}</small></span>
    </button>
  );
  return (
    <span ref={ref} className="relative inline-flex">
      <button onClick={() => setOpen((o) => !o)} disabled={!allows("help_desk")} title={allows("help_desk") ? undefined : "Needs a machine with help desk access"} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex h-[30px] items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-medium text-accent-ink shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45">
        <MonitorPlay className="size-4" />Remote desktop<ChevronDown className="size-3.5" />
      </button>
      {open && (
        <MenuPanel label="Remote desktop" onClose={() => setOpen(false)} className="left-0 top-9 w-[360px]">
          {attended && item("live", "Live session", "See and control the signed-in user's screen. Follows the endpoint's consent policy (ask, notify or no prompt).", true)}
          {attended && item("observe", "Observe screen (view only)", "Watch the user's real screen to see the problem without interrupting. No clicks or keystrokes are sent.", true)}
          {background && item("bg", "Background session", bg.ok ? "A separate, hidden desktop session. The user keeps working and sees nothing." : bg.note, bg.ok)}
          <div className="my-1 border-t border-line" />
          <button role="menuitem" onClick={() => { setOpen(false); setOwn(true); }} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-fill">
            <span className="mt-0.5 text-accent"><Plug className="size-3.5" /></span><span><b className="block text-[13px] font-medium">Use your own RDP, VNC or SSH app</b><small className="block text-[11.5px] text-ink-3">A local tunnel for Remote Desktop Connection, Remmina and the like (desktop app).</small></span>
          </button>
          <div className="px-2.5 pb-1 pt-1.5 text-[11px] text-ink-3">Sessions open in a new tab next to the Admin Center and are recorded in the Audit Log.</div>
        </MenuPanel>
      )}
      <Dialog open={own} onClose={() => setOwn(false)} title={`Your own app · ${e.hostname}`} wide><RemoteDesktop endpoint={e} /></Dialog>
    </span>
  );
}

/** Open sessions on this endpoint, with a way back to them. */
export function OpenSessionsHint({ endpoint }: { endpoint: Endpoint }) {
  const ctx = useContextStrict();
  const mine = ctx.sessions.filter((s) => s.endpoint.id === endpoint.id);
  if (!mine.length) return null;
  const last = mine[mine.length - 1];
  return (
    <button onClick={() => ctx.show(last.id)} className="inline-flex h-[30px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-accent hover:bg-fill" title="Switch to the session tab">
      {userSees(last.kind) && <i className="size-[7px] rounded-full bg-bad" />}{mine.length === 1 ? `${KIND_LABEL[last.kind]} open · Switch to it` : `${mine.length} sessions open · Switch`}
    </button>
  );
}
