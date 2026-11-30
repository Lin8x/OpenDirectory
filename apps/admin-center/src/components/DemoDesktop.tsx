// A sample remote desktop for the demo directory's simulated endpoints, so
// the demo shows what a session looks like. Drawn in HTML for each OS (no
// screenshots or vendor artwork); windows open, close and minimize, and the
// Start menu, dock and clock work. Nothing connects anywhere.
import { useEffect, useState, type ReactNode } from "react";
import {
  AppWindow, Battery, Cpu, FileText, Folder, Globe, HardDrive, LayoutGrid, Mail, Minus, Search, Server, Settings, Square,
  Terminal, Volume2, Wifi, X,
} from "lucide-react";
import type { Endpoint } from "../lib/types";
import { bytes, uptime } from "../lib/format";
import { cx } from "./ui";

type Kind = "windows" | "winserver" | "macos" | "linux" | "tty";
interface Win { id: string; title: string; icon: ReactNode; x: number; y: number; w: number; h: number; body: ReactNode }

function kindOf(e: Endpoint): Kind {
  const n = `${e.inventory.os_name} ${e.inventory.os_edition}`.toLowerCase();
  if (e.os === "windows") return n.includes("server") ? "winserver" : "windows";
  if (e.os === "macos") return "macos";
  const server = /server|debian|rocky|alma|rhel/.test(n) || /^(HQ|RTM)-/.test(e.hostname);
  return server ? "tty" : "linux";
}

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return now;
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// ------------------------------------------------------------------ window contents

function FilesBody({ e, dark }: { e: Endpoint; dark?: boolean }) {
  return (
    <div className={cx("flex h-full text-[11px]", dark ? "text-white/85" : "text-[#1b1b1b]")}>
      <div className={cx("w-28 shrink-0 space-y-1 p-2", dark ? "bg-white/5" : "bg-black/[0.03]")}>
        {["Home", "Desktop", "Documents", "Downloads", "Finance (F:)"].map((x) => <div key={x} className="flex items-center gap-1.5 truncate"><Folder className="size-3 text-[#e8a33d]" />{x}</div>)}
      </div>
      <div className="flex-1 space-y-2 p-3">
        <div className="font-semibold">Devices and drives</div>
        {e.inventory.disks.map((d) => {
          const used = 1 - d.free_bytes / d.total_bytes;
          return (
            <div key={d.mount} className="flex items-center gap-2">
              <HardDrive className="size-5 opacity-70" />
              <div className="min-w-0 flex-1">
                <div>{d.mount} <span className="opacity-60">({d.file_system})</span></div>
                <div className={cx("mt-0.5 h-1.5 rounded", dark ? "bg-white/15" : "bg-black/10")}><div className={cx("h-1.5 rounded", used > 0.85 ? "bg-[#d13438]" : "bg-[#0a84ff]")} style={{ width: `${used * 100}%` }} /></div>
                <div className="opacity-60">{bytes(d.free_bytes)} free of {bytes(d.total_bytes)}</div>
              </div>
            </div>
          );
        })}
        <div className="pt-1 font-semibold">Recent files</div>
        {["Q4 freight forecast.xlsx", "Carrier contracts 2027.pdf", "Dispatch rota - December.docx"].map((f) => <div key={f} className="flex items-center gap-1.5"><FileText className="size-3 opacity-60" />{f}</div>)}
      </div>
    </div>
  );
}

function BrowserBody() {
  return (
    <div className="flex h-full flex-col bg-white text-[11px] text-[#1b1b1b]">
      <div className="flex items-center gap-2 border-b border-black/10 px-2 py-1"><Globe className="size-3 opacity-50" /><div className="flex-1 rounded-full bg-black/[0.05] px-2 py-0.5 opacity-70">https://portal.harborline.example/shipments</div></div>
      <div className="flex-1 overflow-hidden p-3">
        <div className="flex items-center justify-between"><b className="text-[13px] text-[#0b5394]">Harborline Portal</b><span className="opacity-60">Shipments today: 214</span></div>
        <table className="mt-2 w-full text-left">
          <thead className="opacity-60"><tr><th>Shipment</th><th>Destination</th><th>Status</th></tr></thead>
          <tbody>
            {[["HLF-20931", "Rotterdam", "In transit"], ["HLF-20932", "Hamburg", "Loading"], ["HLF-20933", "Antwerp", "Delivered"], ["HLF-20934", "Felixstowe", "Customs hold"], ["HLF-20935", "Le Havre", "In transit"]].map(([a, b, c]) => (
              <tr key={a} className="border-t border-black/5"><td className="py-0.5 font-mono">{a}</td><td>{b}</td><td className={c === "Customs hold" ? "text-[#c50f1f]" : c === "Delivered" ? "text-[#107c10]" : ""}>{c}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MailBody({ user }: { user: string }) {
  return (
    <div className="flex h-full bg-white text-[11px] text-[#1b1b1b]">
      <div className="w-40 shrink-0 border-r border-black/10">
        {[["IT Help Desk", "Your ticket #4471 was resolved"], ["Maya Okafor", "Re: Q4 freight forecast"], ["Dispatch", "December rota is out"], ["OpenDirectory", "Restart tonight at 22:00 for updates"]].map(([f, s], i) => (
          <div key={f} className={cx("border-b border-black/5 px-2 py-1.5", i === 1 && "bg-[#0a84ff]/10")}><div className="font-semibold">{f}</div><div className="truncate opacity-60">{s}</div></div>
        ))}
      </div>
      <div className="flex-1 p-3"><div className="text-[13px] font-semibold">Re: Q4 freight forecast</div><div className="mt-1 opacity-60">Maya Okafor to {user}</div><p className="mt-2 leading-relaxed">Thanks, the numbers look right. Can you add the Rotterdam depot volumes before Friday's review?</p></div>
    </div>
  );
}

function ServerManagerBody({ e }: { e: Endpoint }) {
  return (
    <div className="flex h-full bg-[#f3f3f3] text-[11px] text-[#1b1b1b]">
      <div className="w-32 shrink-0 space-y-1 bg-[#2b2b2b] p-2 text-white/85">{["Dashboard", "Local Server", "All Servers", "File and Storage Services", "Print Services"].map((x, i) => <div key={x} className={cx("truncate rounded px-1 py-0.5", i === 0 && "bg-white/15")}>{x}</div>)}</div>
      <div className="flex-1 space-y-2 p-3">
        <div className="text-[13px] font-semibold">Welcome to Server Manager</div>
        <div className="grid grid-cols-3 gap-2">
          {[["File and Storage Services", "1", false], ["Local Server", "1", true], ["All Servers", "3", false]].map(([t, n, warn]) => (
            <div key={t as string} className={cx("rounded border-t-4 bg-white p-2", warn ? "border-[#d13438]" : "border-[#107c10]")}><div className="font-semibold">{t} <span className="opacity-60">{n}</span></div><div className="mt-1 opacity-70">Manageability<br />Events<br />{warn ? <span className="text-[#d13438]">Services: 1 stopped</span> : "Services"}<br />Performance</div></div>
          ))}
        </div>
        <div className="rounded bg-white p-2"><b>Properties for {e.hostname}</b><div className="mt-1 grid grid-cols-2 gap-x-4 opacity-80"><span>Domain: corp.harborline.example</span><span>IPv4: {e.inventory.interfaces[0]?.ips[0]}</span><span>Processors: {e.inventory.cpu_model}</span><span>Memory: {bytes(e.inventory.memory_bytes)}</span><span>Uptime: {uptime(e.inventory.uptime_secs)}</span><span>Windows Update: 1 pending</span></div></div>
      </div>
    </div>
  );
}

function TermBody({ e, lines }: { e: Endpoint; lines?: string[] }) {
  const h = e.hostname.toLowerCase();
  return (
    <div className="h-full bg-[#1e1e2e] p-2 font-mono text-[11px] leading-relaxed text-[#cdd6f4]">
      {(lines ?? [`$ uptime`, ` up ${uptime(e.inventory.uptime_secs)},  load average: 0.42, 0.37, 0.31`, `$ df -h /`, `/dev/nvme0n1p2  ${bytes(e.inventory.disks[0]?.total_bytes ?? 0)}  ${Math.round((1 - (e.inventory.disks[0]?.free_bytes ?? 0) / (e.inventory.disks[0]?.total_bytes || 1)) * 100)}% /`, `$ git pull`, `Already up to date.`]).map((l, i) => <div key={i} className="whitespace-pre">{l}</div>)}
      <div><span className="text-[#a6e3a1]">you@{h}</span>:<span className="text-[#89b4fa]">~</span>$ <span className="animate-pulse">▌</span></div>
    </div>
  );
}

// ------------------------------------------------------------------ the desktop

export function DemoDesktop({ endpoint: e, background }: { endpoint: Endpoint; background: boolean }) {
  const kind = kindOf(e);
  const now = useClock();
  const user = e.inventory.logged_in_users[0] ?? "hl-admin";
  const initial = (): Win[] => {
    if (background) {
      if (kind === "winserver") return [{ id: "sm", title: "Server Manager", icon: <Server className="size-3.5" />, x: 8, y: 8, w: 70, h: 72, body: <ServerManagerBody e={e} /> }];
      return [{ id: "term", title: `Terminal: ${user}@${e.hostname.toLowerCase()} (virtual display :99)`, icon: <Terminal className="size-3.5" />, x: 14, y: 12, w: 58, h: 52, body: <TermBody e={e} lines={["$ echo $DISPLAY", ":99", "$ # A separate session: the person at the computer doesn't see this desktop."]} /> }];
    }
    switch (kind) {
      case "windows": return [
        { id: "mail", title: "Mail", icon: <Mail className="size-3.5" />, x: 4, y: 5, w: 52, h: 58, body: <MailBody user={user} /> },
        { id: "browser", title: "Harborline Portal - Browser", icon: <Globe className="size-3.5" />, x: 34, y: 18, w: 56, h: 62, body: <BrowserBody /> },
      ];
      case "winserver": return [{ id: "sm", title: "Server Manager", icon: <Server className="size-3.5" />, x: 6, y: 6, w: 76, h: 76, body: <ServerManagerBody e={e} /> }];
      case "macos": return [
        { id: "files", title: "Finder", icon: <Folder className="size-3.5" />, x: 6, y: 12, w: 48, h: 52, body: <FilesBody e={e} /> },
        { id: "term", title: `Terminal: ${user}`, icon: <Terminal className="size-3.5" />, x: 42, y: 30, w: 50, h: 46, body: <TermBody e={e} /> },
      ];
      default: return [
        { id: "files", title: "Files", icon: <Folder className="size-3.5" />, x: 10, y: 10, w: 50, h: 56, body: <FilesBody e={e} dark /> },
        { id: "term", title: `${user}@${e.hostname.toLowerCase()}: ~`, icon: <Terminal className="size-3.5" />, x: 40, y: 28, w: 52, h: 48, body: <TermBody e={e} /> },
      ];
    }
  };
  const [wins, setWins] = useState<Win[]>(initial);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [front, setFront] = useState<string | null>(null);
  const [start, setStart] = useState(false);
  useEffect(() => { setWins(initial()); setHidden(new Set()); }, [e.id, background]); // eslint-disable-line react-hooks/exhaustive-deps

  const apps: { id: string; label: string; icon: ReactNode; make: () => Win }[] = [
    { id: "files", label: kind === "macos" ? "Finder" : kind.startsWith("win") ? "File Explorer" : "Files", icon: <Folder className="size-4" />, make: () => ({ id: "files", title: kind === "macos" ? "Finder" : "Files", icon: <Folder className="size-3.5" />, x: 12, y: 10, w: 50, h: 56, body: <FilesBody e={e} dark={kind === "linux"} /> }) },
    { id: "browser", label: "Browser", icon: <Globe className="size-4" />, make: () => ({ id: "browser", title: "Harborline Portal - Browser", icon: <Globe className="size-3.5" />, x: 26, y: 14, w: 58, h: 64, body: <BrowserBody /> }) },
    { id: "term", label: kind.startsWith("win") ? "Terminal" : "Terminal", icon: <Terminal className="size-4" />, make: () => ({ id: "term", title: kind.startsWith("win") ? "Windows PowerShell" : `${user}@${e.hostname.toLowerCase()}`, icon: <Terminal className="size-3.5" />, x: 30, y: 26, w: 50, h: 46, body: <TermBody e={e} lines={kind.startsWith("win") ? ["PS C:\\Users\\" + user + "> hostname", e.hostname] : undefined} /> }) },
    ...(kind === "winserver" ? [{ id: "sm", label: "Server Manager", icon: <Server className="size-4" />, make: () => initial()[0] }] : [{ id: "mail", label: "Mail", icon: <Mail className="size-4" />, make: () => ({ id: "mail", title: "Mail", icon: <Mail className="size-3.5" />, x: 8, y: 8, w: 52, h: 58, body: <MailBody user={user} /> }) }]),
  ];
  const launch = (id: string) => {
    setStart(false);
    if (wins.some((w) => w.id === id)) {
      setHidden((h) => { const n = new Set(h); if (n.has(id) || front !== id) n.delete(id); else n.add(id); return n; });
      setFront(id);
      return;
    }
    const a = apps.find((x) => x.id === id);
    if (a) { setWins((w) => [...w, a.make()]); setFront(id); }
  };
  const close = (id: string) => setWins((w) => w.filter((x) => x.id !== id));
  const minimize = (id: string) => setHidden((h) => new Set(h).add(id));
  const order = [...wins].sort((a, b) => (a.id === front ? 1 : 0) - (b.id === front ? 1 : 0));

  if (kind === "tty" && !background) return <TtyScreen e={e} />;

  const mac = kind === "macos";
  const win = kind === "windows" || kind === "winserver";
  const wallpaper = background ? "bg-[#202734]"
    : mac ? "bg-[radial-gradient(ellipse_at_30%_20%,#f6a96b_0%,#c6538c_40%,#3a2a73_80%)]"
    : win ? (kind === "winserver" ? "bg-[#0b3a5c]" : "bg-[radial-gradient(ellipse_at_60%_40%,#7cc0ff_0%,#1f6fd1_35%,#0b2a6b_80%)]")
    : "bg-[radial-gradient(ellipse_at_50%_100%,#e95420_0%,#77216f_45%,#2c001e_85%)]";

  return (
    <div className={cx("relative h-full w-full select-none overflow-hidden", wallpaper)} onClick={() => setStart(false)}>
      {/* Top bars: macOS menu bar, GNOME-style top bar. */}
      {(mac || kind === "linux") && (
        <div className={cx("absolute inset-x-0 top-0 z-20 flex h-[3.2%] min-h-5 items-center gap-3 px-3 text-[11px]", mac ? "bg-white/25 text-black backdrop-blur" : "bg-black/80 text-white")}>
          {mac ? <><b>Finder</b><span>File</span><span>Edit</span><span>View</span><span>Go</span><span>Window</span></> : <span className="rounded-full bg-white/15 px-2">Activities</span>}
          <span className={cx(!mac && "absolute left-1/2 -translate-x-1/2")}>{!mac && now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} {!mac && time(now)}</span>
          <span className="ml-auto flex items-center gap-2"><Wifi className="size-3" /><Volume2 className="size-3" />{e.inventory.model.toLowerCase().includes("book") || e.inventory.model.includes("XPS") ? <Battery className="size-3.5" /> : null}{mac && `${now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} ${time(now)}`}</span>
        </div>
      )}
      {/* Desktop icons */}
      {win && !background && (
        <div className="absolute left-2 top-2 space-y-3 text-center text-[10px] text-white [text-shadow:0_1px_2px_#000]">
          {[["Recycle Bin", <AppWindow key="r" className="mx-auto size-6" />], ["Finance (F:)", <Folder key="f" className="mx-auto size-6 text-[#f3c14b]" />]].map(([l, i]) => <div key={l as string} className="w-16">{i}<div>{l}</div></div>)}
        </div>
      )}
      {background && (
        <div className="absolute right-3 top-[5%] z-10 rounded-md bg-black/40 px-2 py-1 text-[10px] text-white/80">Background session · {kind === "winserver" ? "Remote Desktop Services session 3" : "virtual display :99"} · the user doesn't see this</div>
      )}
      {/* Windows */}
      {order.filter((w) => !hidden.has(w.id)).map((w) => (
        <div key={w.id} onMouseDown={() => setFront(w.id)}
          className={cx("absolute z-10 flex flex-col overflow-hidden shadow-2xl", mac ? "rounded-xl" : win ? "rounded-lg" : "rounded-xl")}
          style={{ left: `${w.x}%`, top: `${w.y + (mac || kind === "linux" ? 3 : 0)}%`, width: `${w.w}%`, height: `${w.h}%` }}>
          <div className={cx("flex h-6 shrink-0 items-center gap-1.5 px-2 text-[11px]", mac ? "bg-[#ececec] text-black/70" : win ? "bg-[#f3f3f3] text-black/80" : "bg-[#2d2d2d] text-white/85")}>
            {mac && (
              <span className="flex gap-1.5">
                <button className="size-2.5 rounded-full bg-[#ff5f57]" onClick={() => close(w.id)} aria-label="Close" />
                <button className="size-2.5 rounded-full bg-[#febc2e]" onClick={() => minimize(w.id)} aria-label="Minimize" />
                <span className="size-2.5 rounded-full bg-[#28c840]" />
              </span>
            )}
            {!mac && w.icon}
            <span className={cx("flex-1 truncate", mac && "text-center")}>{w.title}</span>
            {!mac && (
              <span className="flex items-center">
                <button className="grid h-6 w-7 place-items-center hover:bg-black/10" onClick={() => minimize(w.id)} aria-label="Minimize"><Minus className="size-3" /></button>
                <span className="grid h-6 w-7 place-items-center"><Square className="size-2.5" /></span>
                <button className={cx("grid h-6 w-7 place-items-center", win ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-white/15")} onClick={() => close(w.id)} aria-label="Close"><X className="size-3" /></button>
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1">{w.body}</div>
        </div>
      ))}
      {/* Start menu */}
      {start && win && (
        <div className="absolute bottom-[7%] left-1/2 z-30 w-[42%] -translate-x-1/2 rounded-xl bg-[#f3f3f3]/95 p-3 text-[11px] text-black shadow-2xl backdrop-blur" onClick={(ev) => ev.stopPropagation()}>
          <div className="flex items-center gap-2 rounded-full bg-white px-3 py-1 opacity-70"><Search className="size-3" />Search for apps, settings and documents</div>
          <div className="mt-2 font-semibold">Pinned</div>
          <div className="mt-1 grid grid-cols-4 gap-2">{apps.map((a) => <button key={a.id} className="rounded p-2 text-center hover:bg-black/5" onClick={() => launch(a.id)}><span className="mx-auto block w-fit text-[#0067c0]">{a.icon}</span>{a.label}</button>)}
            <span className="rounded p-2 text-center"><Settings className="mx-auto size-4 text-[#0067c0]" />Settings</span></div>
          <div className="mt-3 flex items-center justify-between border-t border-black/10 pt-2"><span>{user}</span><span className="opacity-60">Domain: CORP</span></div>
        </div>
      )}
      {/* Taskbar / dock */}
      {win ? (
        <div className="absolute inset-x-0 bottom-0 z-20 flex h-[6%] min-h-8 items-center bg-[#f3f3f3]/90 px-2 text-[11px] text-black backdrop-blur" onClick={(ev) => ev.stopPropagation()}>
          <div className={cx("flex flex-1 items-center gap-1", kind === "windows" ? "justify-center" : "justify-start")}>
            <button className="grid size-7 place-items-center rounded hover:bg-black/5" onClick={() => setStart((s) => !s)} aria-label="Start"><LayoutGrid className="size-4 text-[#0067c0]" /></button>
            {apps.map((a) => (
              <button key={a.id} onClick={() => launch(a.id)} className="relative grid size-7 place-items-center rounded hover:bg-black/5" title={a.label}>
                {a.icon}{wins.some((w) => w.id === a.id) && <span className={cx("absolute bottom-0 h-0.5 rounded", front === a.id && !hidden.has(a.id) ? "w-3 bg-[#0067c0]" : "w-1.5 bg-black/40")} />}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-right leading-tight"><Wifi className="size-3" /><Volume2 className="size-3" /><div>{time(now)}<br />{now.toLocaleDateString()}</div></div>
        </div>
      ) : (
        <div className={cx("absolute z-20 flex gap-1.5 rounded-2xl border border-white/20 bg-white/20 p-1.5 backdrop-blur", mac ? "bottom-1.5 left-1/2 -translate-x-1/2" : "left-1.5 top-1/2 -translate-y-1/2 flex-col")}>
          {apps.map((a) => (
            <button key={a.id} onClick={() => launch(a.id)} title={a.label} className="relative grid size-8 place-items-center rounded-xl bg-white/80 text-[#333] hover:bg-white">
              {a.icon}{wins.some((w) => w.id === a.id) && <span className={cx("absolute size-1 rounded-full bg-white", mac ? "-bottom-1" : "-left-1")} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Linux servers have no desktop: the console shows a text screen. */
function TtyScreen({ e }: { e: Endpoint }) {
  const inv = e.inventory;
  const d = inv.disks[0];
  return (
    <div className="h-full w-full overflow-hidden bg-black p-3 font-mono text-[12px] leading-relaxed text-[#c8c8c8]">
      <div>{inv.os_name} {inv.os_version} {e.hostname.toLowerCase()} tty1</div>
      <div className="mt-3">{e.hostname.toLowerCase()} login: root</div>
      <div>Password:</div>
      <div>Last login: {new Date(Date.now() - 86400_000).toUTCString()} on tty1</div>
      <div className="mt-2">  System load:  0.37{"            "}Processes:{"            "}214</div>
      <div>  Usage of /:   {d ? Math.round((1 - d.free_bytes / d.total_bytes) * 100) : 0}% of {d ? bytes(d.total_bytes) : "?"}{"     "}Users logged in:{"      "}1</div>
      <div>  Memory usage: 43%{"              "}IPv4 address for {inv.interfaces[0]?.name}: {inv.interfaces[0]?.ips[0]}</div>
      <div>  Uptime:       {uptime(inv.uptime_secs)}</div>
      <div className="mt-2 flex items-center gap-1"><Cpu className="size-3" /> {inv.cpu_cores} cores · {inv.cpu_model}</div>
      <div className="mt-2 text-[#e5c07b]">This server has no graphical desktop, so remote desktop shows its text console. The remote shell is usually the better tool here.</div>
      <div className="mt-2">root@{e.hostname.toLowerCase()}:~# <span className="animate-pulse">▌</span></div>
    </div>
  );
}
