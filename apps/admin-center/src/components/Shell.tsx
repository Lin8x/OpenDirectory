import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useKeepScrollOnClick, useQuery, useScrollReset } from "../lib/hooks";
import {
  Activity, ArrowLeftRight, ArrowRight, Download, BookOpen, Boxes, DatabaseBackup, FlaskConical, FolderTree, Globe, GraduationCap, LayoutDashboard, LogOut, Menu, Monitor, MonitorCheck, Moon, Network, PlusCircle, ScrollText,
  BookMarked, FileLock2, KeyRound, LifeBuoy, PanelsTopLeft, Plug, Trash2, Search, Server, Settings as SettingsIcon, ShieldAlert, Siren, ShieldCheck, ShieldHalf, Smartphone, Sun, Terminal, Users as UsersIcon, UsersRound, CopyPlus, X } from "lucide-react";
import { useLearnMode, useSession } from "../lib/session";
import { desktop, get, isDesktop } from "../lib/api";
import type { SearchHit, SecurityAlertList, VulnSummary } from "../lib/types";
import { Avatar, Switch, Tile, cx } from "./ui";
import { SECTION_COLOR, sectionColor } from "../lib/sections";
import { useWindowShape, type NavStyle } from "../lib/windowShape";
import { BrandMark } from "../lib/branding";
import { DemoBanner } from "./Demo";
import { VersionStatus } from "../lib/updates";
import { useFeatures } from "../lib/features";
import { SessionBanners } from "./Access";
import { ALERTS_CHANGED } from "./SecurityAlerts";

const NAV: { section: string; items: { to: string; label: string; icon: ReactNode }[] }[] = [
  { section: "", items: [{ to: "/", label: "Overview", icon: <LayoutDashboard className="size-4" /> }] },
  {
    section: "Directory",
    items: [
      { to: "/users", label: "Users", icon: <UsersIcon className="size-4" /> },
      { to: "/groups", label: "Security Groups", icon: <UsersRound className="size-4" /> },
      { to: "/ous", label: "Organizational Units", icon: <FolderTree className="size-4" /> },
      { to: "/delegation", label: "Delegation of Control", icon: <ShieldHalf className="size-4" /> },
      { to: "/iam", label: "Access Policies", icon: <FileLock2 className="size-4" /> },
      { to: "/conditional-access", label: "Conditional Access", icon: <MonitorCheck className="size-4" /> },
      { to: "/password-policies", label: "Password Policies", icon: <KeyRound className="size-4" /> },
      { to: "/recycle-bin", label: "Recycle Bin", icon: <Trash2 className="size-4" /> },
    ],
  },
  {
    section: "Endpoints",
    items: [
      { to: "/endpoints", label: "Endpoints", icon: <Monitor className="size-4" /> },
      { to: "/mobile", label: "Mobile Devices", icon: <Smartphone className="size-4" /> },
      { to: "/enroll", label: "Enrollment", icon: <PlusCircle className="size-4" /> },
      { to: "/scripts", label: "Script Library", icon: <Terminal className="size-4" /> },
      { to: "/patches", label: "Patch Management", icon: <Download className="size-4" /> },
      { to: "/vulnerabilities", label: "Vulnerabilities", icon: <ShieldAlert className="size-4" /> },
      { to: "/backups", label: "Backups", icon: <DatabaseBackup className="size-4" /> },
      { to: "/helpdesk", label: "Help Desk", icon: <LifeBuoy className="size-4" /> },
    ],
  },
  { section: "Policy", items: [{ to: "/gpos", label: "Group Policy", icon: <ShieldCheck className="size-4" /> }] },
  {
    section: "Monitoring",
    items: [
      { to: "/security-alerts", label: "Security Alerts", icon: <Siren className="size-4" /> },
      { to: "/topology", label: "Topology Map", icon: <Network className="size-4" /> },
      { to: "/audit", label: "Audit Log", icon: <ScrollText className="size-4" /> },
      { to: "/replication", label: "Replication & Failover", icon: <CopyPlus className="size-4" /> },
    ],
  },
  {
    section: "Integrations",
    items: [
      { to: "/domain-controller", label: "Domain Controller", icon: <Server className="size-4" /> },
      { to: "/integrations?tab=windows", label: "Windows Services", icon: <Server className="size-4" /> },
      { to: "/integrations?tab=cloud", label: "Cloud & Alerts", icon: <Plug className="size-4" /> },
    ],
  },
  {
    section: "Administration",
    items: [
      { to: "/network-services", label: "Network Services", icon: <Globe className="size-4" /> },
      { to: "/lab", label: "Network Lab", icon: <FlaskConical className="size-4" /> },
    ],
  },
];

// The destinations the compact navigation shows directly. Everything else
// is one tap away under More, so every layout can still reach every page.
const BOTTOM = ["/", "/users", "/endpoints", "/gpos"];
const RAIL = ["/", "/users", "/groups", "/endpoints", "/gpos", "/helpdesk", "/audit"];
const ALL_ITEMS = NAV.flatMap((g) => g.items);
const SHORT_LABEL: Record<string, string> = { "/groups": "Groups", "/gpos": "Policy", "/audit": "Audit", "/helpdesk": "Help Desk" };

/**
 * The Admin Center frame. It follows the window's real width and height
 * (lib/windowShape.ts), never the device type:
 *  - narrow (phone-shaped): one pane, a bottom navigation bar, bottom sheets
 *  - medium, short-wide and very-short: a navigation rail on the side
 *  - wide and very-wide: the full sidebar, with content kept at a readable width
 * The page itself (<main> and its children) always stays in the same place
 * in the tree, so switching layout keeps the open screen, the selection,
 * the scroll position and anything being typed.
 */
export default function Shell({ children }: { children: ReactNode }) {
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const { nav, shape } = useWindowShape();
  const loc = useLocation();

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  // Closing More when the page changes, so a tap on a destination lands on it.
  useEffect(() => { setMore(false); }, [loc.pathname, loc.search]);

  const scroller = useScrollReset<HTMLElement>();
  const content = useRef<HTMLDivElement>(null);
  useKeepScrollOnClick(scroller, content);
  const compactBanners = shape !== "wide" && shape !== "very-wide";
  return (
    <div className={cx("flex h-full overflow-hidden", nav === "bottom" ? "flex-col" : "flex-row")}>
      <NavPane mode={nav} onSearch={() => setPalette(true)} onMore={() => setMore(true)} />
      <main ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
        {nav === "bottom" && <TopBar onSearch={() => setPalette(true)} />}
        <div className="very-short:hidden"><DemoBanner compact={compactBanners} /></div>
        <ReplicaBanner />
        <SessionBanners />
        <div ref={content} style={{ "--sec": sectionColor(loc.pathname) } as CSSProperties}
          className="mx-auto max-w-[1280px] px-9 py-8 transition-[padding] duration-200 motion-reduce:transition-none very-wide:max-w-[1560px] medium:px-6 medium:py-6 narrow:px-4 narrow:py-4 short:px-5 short:py-3 very-short:py-2">
          {children}
        </div>
      </main>
      {nav === "bottom" && <BottomBar onMore={() => setMore(true)} />}
      {more && <MoreSheet mode={nav} onClose={() => setMore(false)} onSearch={() => { setMore(false); setPalette(true); }} />}
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
}

function useNavItems() {
  const { features } = useFeatures();
  const loc = useLocation();
  const hidden = (to: string) => to === "/helpdesk" && !features.helpdesk;
  const active = (to: string, isActive: boolean) =>
    isActive && (!to.includes("?") || loc.search === to.slice(to.indexOf("?")) || (!loc.search && to.endsWith("=windows")));
  return { hidden, active };
}

/** Sidebar on wide windows, navigation rail on medium, short and very short ones, nothing in the phone layout (it has a bottom bar). */
function NavPane({ mode, onSearch, onMore }: { mode: NavStyle; onSearch: () => void; onMore: () => void }) {
  const { me } = useSession();
  const { hidden, active } = useNavItems();
  if (mode === "bottom") return null;
  if (mode === "rail") {
    const items = RAIL.filter((to) => !hidden(to)).map((to) => ALL_ITEMS.find((i) => i.to === to)!);
    return (
      <aside aria-label="Navigation" className="material-sidebar relative z-10 flex w-[76px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-[var(--hairline)] py-3 pl-[env(safe-area-inset-left)] transition-[width] duration-200 motion-reduce:transition-none short:w-[64px] short:py-1.5">
        <button onClick={onSearch} aria-label="Search" title="Search" className="grid size-10 shrink-0 place-items-center rounded-xl bg-fill text-ink-2 hover:text-ink short:size-9">
          <Search className="size-[18px]" />
        </button>
        <nav className="flex w-full flex-1 flex-col items-center gap-0.5 pt-2 short:pt-1">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"} title={i.label}
              className={({ isActive }) => cx(RAIL_ITEM, active(i.to, isActive) ? RAIL_ON : RAIL_OFF)}>
              <Tile color={sectionColor(i.to)} className="size-[26px]">{i.icon}</Tile>
              <span className="w-full truncate px-0.5 text-center text-[10.5px] leading-tight short:hidden">{SHORT_LABEL[i.to] ?? i.label}</span>
            </NavLink>
          ))}
          <button onClick={onMore} title="All pages and account" className={cx(RAIL_ITEM, RAIL_OFF)}>
            <Menu className="size-[18px] text-accent" /><span className="text-[10.5px] leading-tight short:hidden">More</span>
          </button>
        </nav>
        <button onClick={onMore} aria-label="Account" title={me?.user.display_name} className="mt-1 shrink-0 rounded-full very-short:hidden">
          <Avatar name={me?.user.display_name ?? "?"} className="size-8 text-[11px]" />
        </button>
      </aside>
    );
  }
  return (
    <aside className="material-sidebar relative z-10 flex w-[244px] shrink-0 flex-col border-r border-[var(--hairline)] transition-[width] duration-200 motion-reduce:transition-none">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <BrandMark sub={me?.domain} />
      </div>
      <button onClick={onSearch} className="mx-3 mb-1 flex h-[28px] items-center gap-1.5 rounded-lg bg-fill px-2 text-[13px] text-ink-3 transition hover:text-ink-2">
        <Search className="size-[15px]" /><span className="flex-1 text-left">Search</span><kbd className="font-sans text-[11px] tracking-wide text-ink-3">{IS_MAC ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <FullNav itemClass={SIDEBAR_ITEM} on={SIDEBAR_ON} off={SIDEBAR_OFF} />
      <div className="space-y-0.5 border-t border-[var(--hairline)] px-2.5 py-2">
        <FooterLinks itemClass={SIDEBAR_ITEM} on={SIDEBAR_ON} off={SIDEBAR_OFF} />
        <VersionStatus />
        <AccountButton />
      </div>
    </aside>
  );
}

/** Every page, grouped by section: the sidebar and the More sheet both use it. */
function FullNav({ itemClass, on, off }: { itemClass: string; on: string; off: string }) {
  const { hidden, active } = useNavItems();
  return (
    <nav className="flex-1 overflow-y-auto px-2.5 pb-3">
      {NAV.map((g) => (
        <div key={g.section} className="mt-3.5 first:mt-1.5">
          {g.section && <div className="px-2 pb-0.5 text-[11px] font-semibold text-ink-3">{g.section}</div>}
          {g.items.filter((i) => !hidden(i.to)).map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"} className={({ isActive }) => cx(itemClass, active(i.to, isActive) ? on : off)}>
              <Tile color={SECTION_COLOR[g.section]}>{i.icon}</Tile>{i.label}{i.to === "/vulnerabilities" && <CriticalCount />}{i.to === "/security-alerts" && <AlertCount />}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Open alerts that are High or worse, beside the page's name. */
function AlertCount() {
  const { data, reload } = useQuery<SecurityAlertList>("/security-alerts", { poll: 60000 });
  useEffect(() => {
    const changed = () => void reload();
    window.addEventListener(ALERTS_CHANGED, changed);
    return () => window.removeEventListener(ALERTS_CHANGED, changed);
  }, [reload]);
  const n = data?.alerts.filter((a) => a.severity === "high" || a.severity === "critical").length;
  return n ? <span className="ml-auto pr-1 text-xs font-semibold tabular-nums text-bad" title={`${n} high or critical`}>{n.toLocaleString()}<span className="sr-only"> high or critical</span></span> : null;
}

/** Open critical vulnerabilities, beside the page's name. */
function CriticalCount() {
  const n = useQuery<VulnSummary>("/vulnerabilities/summary", { poll: 60000 }).data?.cves.critical;
  return n ? <span className="ml-auto pr-1 text-xs font-semibold tabular-nums text-bad" title={`${n} critical`}>{n.toLocaleString()}<span className="sr-only"> critical</span></span> : null;
}

function FooterLinks({ itemClass, on, off }: { itemClass: string; on: string; off: string }) {
  const { learn, setLearn } = useLearnMode();
  return (
    <>
      <NavLink to="/learn" className={({ isActive }) => cx(itemClass, isActive ? on : off)}><Tile color={SECTION_COLOR[""]}><BookOpen /></Tile>Learn</NavLink>
      <NavLink to="/guide" className={({ isActive }) => cx(itemClass, isActive ? on : off)}><Tile color={SECTION_COLOR[""]}><BookMarked /></Tile>Guide</NavLink>
      <div className={cx(itemClass, "justify-between text-ink")}>
        <span className="flex items-center gap-2"><Tile color={SECTION_COLOR[""]}><GraduationCap /></Tile>Learn mode</span>
        <Switch checked={learn} onChange={setLearn} />
      </div>
    </>
  );
}

/** Theme, settings, classic interface, switch server and sign out. */
function AccountActions({ done, itemClass = MENU_ITEM }: { done: () => void; itemClass?: string }) {
  const { signOut, connection, setConnection } = useSession();
  const { theme, setTheme, setUi } = useLearnMode();
  const dark = theme === "dark" || (theme === "system" && document.documentElement.classList.contains("dark"));
  return (
    <>
      <button onClick={() => { setTheme(dark ? "light" : "dark"); done(); }} className={itemClass}>{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}{dark ? "Light theme" : "Dark theme"}</button>
      <NavLink to="/settings" onClick={done} className={itemClass}><SettingsIcon className="size-4" />Server &amp; connection</NavLink>
      <button onClick={() => { done(); setUi("classic"); }} className={itemClass}><PanelsTopLeft className="size-4" />Classic interface</button>
      {isDesktop && connection?.mode === "remote" && <button onClick={async () => { done(); setConnection(await desktop.disconnect()); }} className={itemClass}><ArrowLeftRight className="size-4" />Switch server</button>}
      <button onClick={() => void signOut()} className={itemClass}><LogOut className="size-4" />Sign out</button>
    </>
  );
}

function AccountButton() {
  const { me } = useSession();
  const [menu, setMenu] = useState(false);
  return (
    <div className="relative pt-1">
      <button onClick={() => setMenu((m) => !m)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-fill">
        <Avatar name={me?.user.display_name ?? "?"} className="size-7 text-[11px]" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-semibold">{me?.user.display_name}</div>
          <div className="truncate text-[11px] text-ink-3">Domain Admin</div>
        </div>
      </button>
      {menu && (
        <div className="anim-pop material elev-3 absolute bottom-12 left-0 right-0 z-30 rounded-[10px] p-[5px]" onMouseLeave={() => setMenu(false)}>
          <AccountActions done={() => setMenu(false)} />
        </div>
      )}
    </div>
  );
}

/** Phone layout: a slim header with the domain and Search. */
function TopBar({ onSearch }: { onSearch: () => void }) {
  const { me } = useSession();
  return (
    <div className="material sticky top-0 z-20 flex h-12 items-center gap-2 border-b border-[var(--hairline)] px-4 pt-[env(safe-area-inset-top)] box-content">
      <div className="flex min-w-0 flex-1 items-center gap-2.5"><BrandMark className="size-7" sub={me?.domain} /></div>
      <button onClick={onSearch} aria-label="Search" className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-fill hover:text-ink"><Search className="size-5" /></button>
    </div>
  );
}

/** Phone layout: bottom navigation with large touch targets. Hidden while the on-screen keyboard is open, so the field being typed in keeps the room. */
function BottomBar({ onMore }: { onMore: () => void }) {
  const { active } = useNavItems();
  const items = BOTTOM.map((to) => ALL_ITEMS.find((i) => i.to === to)!);
  return (
    <nav aria-label="Navigation" className="material z-20 flex shrink-0 border-t border-[var(--hairline)] pb-[env(safe-area-inset-bottom)] keyboard:hidden">
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.to === "/"}
          className={({ isActive }) => cx(TAB_ITEM, active(i.to, isActive) ? "text-accent" : "text-ink-3")}>
          <span className="[&_svg]:size-[22px]">{i.icon}</span>
          <span className="max-w-full truncate">{SHORT_LABEL[i.to] ?? i.label}</span>
        </NavLink>
      ))}
      <button onClick={onMore} className={cx(TAB_ITEM, "text-ink-3")}><Menu className="size-[22px]" /><span>More</span></button>
    </nav>
  );
}

/** Every page and the account actions: a bottom sheet in the phone layout, a side panel next to the rail. */
function MoreSheet({ mode, onClose, onSearch }: { mode: NavStyle; onClose: () => void; onSearch: () => void }) {
  const { me } = useSession();
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const sheet = mode === "bottom";
  return (
    <div className="anim-fade fixed inset-x-0 top-0 z-40 h-[var(--app-height,100dvh)] bg-black/20 dark:bg-black/40" onMouseDown={onClose}>
      <div role="dialog" aria-label="All pages"
        onMouseDown={(e) => e.stopPropagation()}
        className={cx("material elev-3 absolute flex flex-col overflow-hidden",
          sheet ? "anim-sheet inset-x-0 bottom-0 max-h-[88%] rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
                : "anim-slide-left bottom-0 left-0 top-0 w-[300px] max-w-[85%] rounded-r-2xl pl-[env(safe-area-inset-left)]")}>
        {sheet && <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-ink-3/40" />}
        <div className="flex items-center gap-3 px-4 pb-2 pt-3">
          <Avatar name={me?.user.display_name ?? "?"} className="size-9 text-[12px]" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[14px] font-semibold">{me?.user.display_name}</div>
            <div className="truncate text-[12px] text-ink-3">Domain Admin · {me?.domain}</div>
          </div>
          <button onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-fill text-ink-3 hover:text-ink"><X className="size-4" /></button>
        </div>
        <button onClick={onSearch} className="mx-4 mb-1 flex h-10 shrink-0 items-center gap-2 rounded-xl bg-fill px-3 text-[14px] text-ink-3"><Search className="size-4" />Search</button>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <FullNav itemClass={SHEET_ITEM} on={SIDEBAR_ON} off={SIDEBAR_OFF} />
          <div className="space-y-0.5 border-t border-[var(--hairline)] px-2.5 py-2">
            <FooterLinks itemClass={SHEET_ITEM} on={SIDEBAR_ON} off={SIDEBAR_OFF} />
            <div className="px-1 py-1"><VersionStatus /></div>
            <AccountActions done={onClose} itemClass={cx(SHEET_ITEM, SIDEBAR_OFF, "w-full text-left")} />
          </div>
        </div>
      </div>
    </div>
  );
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
// macOS source-list rows: 28pt tall, accent-tinted symbols, gray selection.
const SIDEBAR_ITEM = "flex h-[28px] items-center gap-2 rounded-md px-2 text-[13px] transition-colors";
const SIDEBAR_ON = "bg-ink/[0.09] font-medium text-ink dark:bg-white/[0.12]";
const SIDEBAR_OFF = "text-ink hover:bg-ink/[0.045] dark:hover:bg-white/[0.06]";
// Touch-sized rows for the More sheet (44pt, the HIG minimum).
const SHEET_ITEM = "flex h-11 items-center gap-3 rounded-lg px-2 text-[15px] transition-colors";
// Navigation rail destinations (Material 3 rail: icon over a short label).
const RAIL_ITEM = "flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl py-1.5 transition-colors short:w-[52px] short:py-2";
const RAIL_ON = "bg-ink/[0.09] font-medium text-ink dark:bg-white/[0.12]";
const RAIL_OFF = "text-ink-2 hover:bg-ink/[0.045] dark:hover:bg-white/[0.06]";
// Bottom navigation tabs: the whole cell is the touch target.
const TAB_ITEM = "flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium";
// macOS menu rows: accent highlight with white text on hover.
const MENU_ITEM = "flex h-[26px] w-full items-center gap-2 rounded-[5px] px-2 text-left text-[13px] text-ink hover:bg-accent hover:text-accent-ink";

const HIT_ICON: Record<SearchHit["type"], ReactNode> = {
  user: <UsersIcon className="size-4" />, group: <UsersRound className="size-4" />, endpoint: <Monitor className="size-4" />,
  ou: <FolderTree className="size-4" />, policy: <ShieldCheck className="size-4" />,
};
const QUICK = [
  { label: "Enroll an endpoint", to: "/enroll", icon: <PlusCircle className="size-4" /> },
  { label: "Create a user", to: "/users?new=1", icon: <UsersIcon className="size-4" /> },
  { label: "Create a Group Policy Object", to: "/gpos/new", icon: <ShieldCheck className="size-4" /> },
  { label: "Run a script from the library", to: "/scripts", icon: <Terminal className="size-4" /> },
  { label: "View audit log", to: "/audit", icon: <Activity className="size-4" /> },
  { label: "Learn the concepts", to: "/learn", icon: <Boxes className="size-4" /> },
  { label: "Open the Beginner's Guide", to: "/guide", icon: <BookOpen className="size-4" /> },
];

const PAGES = [
  { label: "Overview", to: "/" }, { label: "Users", to: "/users" }, { label: "Security Groups", to: "/groups" },
  { label: "Organizational Units", to: "/ous" }, { label: "Delegation of Control (delegated admins)", to: "/delegation" }, { label: "Access Policies (IAM, roles, policy simulator)", to: "/iam" }, { label: "Conditional Access (limit accounts by machine and risk)", to: "/conditional-access" }, { label: "Access Analyzer", to: "/iam?tab=analyzer" }, { label: "Endpoints", to: "/endpoints" }, { label: "Mobile Devices", to: "/mobile" }, { label: "Enrollment", to: "/enroll" },
  { label: "Script Library", to: "/scripts" }, { label: "Patch Management", to: "/patches" }, { label: "Vulnerabilities (CVEs)", to: "/vulnerabilities" }, { label: "Help Desk (chat with users)", to: "/helpdesk" }, { label: "Group Policy", to: "/gpos" }, { label: "Audit Log", to: "/audit" }, { label: "Backups (endpoints, backup jobs, repositories)", to: "/backups" }, { label: "Server Backup (Management Server backup and restore)", to: "/replication?tab=backup" }, { label: "Recycle Bin", to: "/recycle-bin" }, { label: "Password Policies", to: "/password-policies" }, { label: "Network Lab", to: "/lab" }, { label: "Domain Controller (Samba AD DC)", to: "/domain-controller" }, { label: "Replication & Failover (replica servers)", to: "/replication" }, { label: "Network Services (DNS, DHCP, CA, RADIUS)", to: "/network-services" }, { label: "Security Alerts (suspicious activity)", to: "/security-alerts" }, { label: "Topology Map", to: "/topology" }, { label: "Windows Services (integrations)", to: "/integrations?tab=windows" }, { label: "Cloud & Alerts (integrations)", to: "/integrations?tab=cloud" },
  { label: "Learn", to: "/learn" }, { label: "Beginner's Guide", to: "/guide" }, { label: "Server & connection settings", to: "/settings" },
];

function CommandPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [sel, setSel] = useState(0);
  const nav = useNavigate();
  const { features } = useFeatures();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const t = setTimeout(() => { get<SearchHit[]>(`/search?q=${encodeURIComponent(q)}`).then(setHits).catch(() => setHits([])); }, 120);
    return () => clearTimeout(t);
  }, [q]);

  const needle = q.trim().toLowerCase();
  const items = needle
    ? [
        ...QUICK.filter((x) => x.label.toLowerCase().includes(needle)).map((x) => ({ ...x, sub: "Action" })),
        ...PAGES.filter((x) => (features.helpdesk || x.to !== "/helpdesk") && x.label.toLowerCase().includes(needle)).map((x) => ({ ...x, icon: <ArrowRight className="size-4" />, label: `Go to ${x.label}`, sub: "Page" })),
        ...hits.map((h) => ({ label: h.title, sub: h.subtitle, icon: HIT_ICON[h.type], to: hitPath(h) })),
      ]
    : QUICK.map((x) => ({ ...x, sub: "" }));

  const go = (to: string) => { nav(to); onClose(); };
  return (
    <div className="anim-fade fixed inset-x-0 top-0 z-50 h-[var(--app-height,100dvh)] bg-black/10 pt-[14vh] dark:bg-black/30 narrow:px-2 narrow:pt-[max(0.5rem,env(safe-area-inset-top))] short:pt-2" onMouseDown={onClose}>
      <div className="anim-pop material elev-3 mx-auto w-full max-w-[640px] overflow-hidden rounded-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-[var(--hairline)] px-4">
          <Search className="size-5 text-ink-3" />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} placeholder="Search or jump to… users, endpoints (hostname, serial, IP), groups, GPOs, pages"
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              if (e.key === "Tab") e.preventDefault();
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === "Enter" && items[sel]) go(items[sel].to);
            }}
            className="h-[54px] flex-1 bg-transparent text-[20px] narrow:h-12 narrow:text-[17px] short:h-11 font-light tracking-[-0.01em] outline-none placeholder:text-ink-3" />
        </div>
        <div className="max-h-80 overflow-y-auto p-2 narrow:max-h-[calc(var(--app-height,100dvh)-5rem)] short:max-h-[calc(var(--app-height,100dvh)-4rem)]">
          {!q.trim() && <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold text-ink-3">Quick actions</div>}
          {items.length === 0 && <div className="px-3 py-6 text-center text-sm text-ink-3">No matches</div>}
          {items.map((it, i) => (
            <button key={i} onMouseEnter={() => setSel(i)} onClick={() => go(it.to)}
              className={cx("flex w-full items-center gap-3 rounded-lg px-2.5 py-[7px] text-left text-[13px]", i === sel ? "bg-accent text-accent-ink" : "text-ink")}>
              <span className={i === sel ? "text-accent-ink" : "text-accent"}>{it.icon}</span><span className="flex-1 truncate">{it.label}</span>
              {it.sub && <span className={cx("truncate text-xs", i === sel ? "text-accent-ink/80" : "text-ink-3")}>{it.sub}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function hitPath(h: SearchHit) {
  switch (h.type) {
    case "user": return `/users?id=${h.id}`;
    case "group": return `/groups?id=${h.id}`;
    case "endpoint": return `/endpoints/${h.id}`;
    case "ou": return `/ous?id=${h.id}`;
    case "policy": return `/gpos/${h.id}`;
  }
}

/** Tells admins when they're on a read-only replica or a superseded primary. */
export function ReplicaBanner() {
  const st = useQuery<{ role: string; primary: { url: string } | null; superseded: boolean }>("/replication", { poll: 60000 });
  const s = st.data;
  if (!s || (s.role !== "replica" && !s.superseded)) return null;
  return (
    <div className="border-b border-warn/25 bg-warn-soft px-9 py-2 text-[13px] medium:px-6 narrow:px-4 short:px-4 short:py-1">
      {s.superseded
        ? <>Another server was promoted to primary. Changes made here no longer reach endpoints. <Link className="underline" to="/replication">Fix this</Link></>
        : <>You're on a read-only replica server. Make changes on the primary{s.primary ? ` (${s.primary.url})` : ""}. <Link className="underline" to="/replication">Replication & Failover</Link></>}
    </div>
  );
}
