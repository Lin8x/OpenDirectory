// The console for delegated operators: accounts that aren't Domain Admins
// but have been delegated some endpoints, OUs or groups. They see only what
// was delegated to them, and only the actions their permissions allow.
import { useState, type CSSProperties, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useParams, useLocation } from "react-router-dom";
import { ArrowLeft, KeyRound, TerminalSquare, LifeBuoy, LogOut, Monitor, MonitorPlay, Moon, RefreshCw, RotateCw, Search, Sun, UserCog, UsersRound, Info, Wrench, ShieldCheck } from "lucide-react";
import { BrandMark } from "../lib/branding";
import { VersionStatus } from "../lib/updates";
import { useQuery, useScrollReset } from "../lib/hooks";
import { post } from "../lib/api";
import { useCan as useCanBase, useLearnMode, useSession } from "../lib/session";
import { useFeatures } from "../lib/features";
import type { Endpoint, User } from "../lib/types";
import { ago, osLabel } from "../lib/format";
import { Avatar, Badge, Button, Card, Dialog, EmptyState, ErrorNote, Input, Loading, OsIcon, PageHeader, Select, StatusDot, Switch, cx, useToast, Tile } from "../components/ui";
import { PasswordGenerator } from "../components/PasswordGenerator";
import { meetsPolicy, type GenPolicy } from "../lib/password";
import { OpenSessionsHint, RemoteDesktopMenu } from "../components/SessionTabs";
import { useRemoteSessions } from "../lib/remoteSessions";
import { ManageTab } from "../components/manage/Manage";
import { HelpDeskChat } from "../components/HelpDeskChat";
import { EndpointVulnerabilities, useEndpointVulnerabilities } from "../components/Vulnerabilities";
import { MfaCard } from "../components/Mfa";
import { LapsCard } from "./EndpointDetail";
import HelpDesk from "./HelpDesk";
import { SessionBanners } from "../components/Access";
import { DemoBanner } from "../components/Demo";
import { useWindowShape } from "../lib/windowShape";
import { SECTION_COLOR, sectionColor } from "../lib/sections";

/** Permissions, minus the ones for features turned off in Settings › Features. */
function useCan() {
  const can = useCanBase();
  const { features } = useFeatures();
  return (p: Parameters<typeof can>[0]) => (p === "help_desk" && !features.helpdesk ? false : can(p));
}

export default function OperatorConsole() {
  const can = useCan();
  return (
    <OperatorShell>
      <Routes>
        <Route path="/" element={<MyDevices />} />
        <Route path="/endpoints" element={<Navigate to="/" replace />} />
        <Route path="/endpoints/:id" element={<OperatorDevice />} />
        {(can("view_users") || can("reset_passwords")) && <Route path="/users" element={<OperatorUsers />} />}
        {can("help_desk") && <Route path="/helpdesk" element={<HelpDesk />} />}
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </OperatorShell>
  );
}

// The operator console is about endpoints, so its home page and devices use that section's color.
const operatorColor = (path: string) => path === "/" ? SECTION_COLOR.Endpoints! : path === "/account" ? SECTION_COLOR.Administration! : sectionColor(path);

function OperatorShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { me, signOut } = useSession();
  const can = useCan();
  const { theme, setTheme } = useLearnMode();
  const dark = theme === "dark" || (theme === "system" && document.documentElement.classList.contains("dark"));
  const items = [
    { to: "/", label: "My devices", icon: <Monitor className="size-4" /> },
    ...(can("view_users") || can("reset_passwords") ? [{ to: "/users", label: "Users", icon: <UsersRound className="size-4" /> }] : []),
    ...(can("help_desk") ? [{ to: "/helpdesk", label: "Help Desk", icon: <LifeBuoy className="size-4" /> }] : []),
    { to: "/account", label: "My account", icon: <UserCog className="size-4" /> },
  ];
  const scroller = useScrollReset<HTMLElement>();
  // Layout follows the window (lib/windowShape.ts): sidebar when wide, an
  // icon rail when medium or short, bottom navigation in the phone layout.
  // The account panel (role, theme, updates, sign out) is a bottom sheet there.
  const { nav } = useWindowShape();
  const [account, setAccount] = useState(false);
  const footer = (
    <>
      <RoleSwitcher />
      <div className="space-y-1 border-t border-[var(--hairline)] px-2.5 py-2">
        <VersionStatus />
        <button onClick={() => setTheme(dark ? "light" : "dark")} className="flex h-[28px] w-full items-center gap-2 rounded-md px-2 text-[13px] text-ink hover:bg-fill narrow:h-11 narrow:text-[15px]">{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}{dark ? "Light theme" : "Dark theme"}</button>
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <Avatar name={me?.user.display_name || me?.user.username || "?"} className="size-7" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-semibold">{me?.user.display_name || me?.user.username}</div>
            <div className="truncate text-[11px] text-ink-3">{me?.assumed_role ? `Role: ${me.assumed_role.name}` : "Delegated operator"}</div>
          </div>
          <button title="Sign out" className="rounded-md p-1 text-ink-3 hover:bg-fill hover:text-ink narrow:p-2.5" onClick={() => void signOut()}><LogOut className="size-4" /></button>
        </div>
      </div>
    </>
  );
  return (
    <div className={cx("flex h-full overflow-hidden", nav === "bottom" && "flex-col")}>
      {nav === "sidebar" ? (
        <aside className="material-sidebar relative z-10 flex w-[232px] shrink-0 flex-col border-r border-[var(--hairline)] transition-[width] duration-200">
          <div className="flex items-center gap-2.5 px-4 pb-3 pt-4"><BrandMark sub={me?.domain} /></div>
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5">
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === "/"} className={({ isActive }) => cx("flex h-[28px] items-center gap-2 rounded-md px-2 text-[13px] text-ink transition-colors", isActive ? "bg-ink/[0.09] font-medium dark:bg-white/[0.12]" : "hover:bg-ink/[0.045] dark:hover:bg-white/[0.06]")}>
                <Tile color={operatorColor(i.to)}>{i.icon}</Tile>{i.label}
              </NavLink>
            ))}
          </nav>
          {footer}
        </aside>
      ) : nav === "rail" ? (
        <aside aria-label="Navigation" className="material-sidebar relative z-10 flex w-[76px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-[var(--hairline)] py-3 transition-[width] duration-200 short:w-[64px] short:py-1.5">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"} title={i.label} className={({ isActive }) => cx("flex w-[64px] flex-col items-center gap-0.5 rounded-xl py-1.5 short:w-[52px] short:py-2", isActive ? "bg-ink/[0.09] font-medium text-ink dark:bg-white/[0.12]" : "text-ink-2 hover:bg-ink/[0.045]")}>
              <Tile color={operatorColor(i.to)} className="size-[26px]">{i.icon}</Tile><span className="w-full truncate px-0.5 text-center text-[10.5px] leading-tight short:hidden">{i.label}</span>
            </NavLink>
          ))}
          <div className="flex-1" />
          <button onClick={() => setAccount(true)} aria-label="Account" title="Account, role and sign out" className="rounded-full"><Avatar name={me?.user.display_name || me?.user.username || "?"} className="size-8" /></button>
        </aside>
      ) : null}
      <main ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {nav === "bottom" && (
          <div className="material sticky top-0 z-20 box-content flex h-12 items-center gap-2 border-b border-[var(--hairline)] px-4 pt-[env(safe-area-inset-top)]">
            <div className="flex min-w-0 flex-1 items-center gap-2.5"><BrandMark className="size-7" sub={me?.domain} /></div>
            <button onClick={() => setAccount(true)} aria-label="Account" className="rounded-full p-1"><Avatar name={me?.user.display_name || me?.user.username || "?"} className="size-8" /></button>
          </div>
        )}
        <div className="very-short:hidden"><DemoBanner compact={nav !== "sidebar"} /></div>
        <SessionBanners settings="/account" />
        <div className="mx-auto max-w-[1280px] px-9 py-8 very-wide:max-w-[1560px] medium:px-6 medium:py-6 narrow:px-4 narrow:py-4 short:px-5 short:py-3 very-short:py-2" style={{ "--sec": operatorColor(pathname) } as CSSProperties}>{children}</div>
      </main>
      {nav === "bottom" && (
        <nav aria-label="Navigation" className="material z-20 flex shrink-0 border-t border-[var(--hairline)] pb-[env(safe-area-inset-bottom)] keyboard:hidden">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"} className={({ isActive }) => cx("flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium", isActive ? "text-accent" : "text-ink-3")}>
              <span className="[&_svg]:size-[22px]">{i.icon}</span><span className="max-w-full truncate">{i.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
      {account && nav !== "sidebar" && (
        <div className="anim-fade fixed inset-x-0 top-0 z-40 h-[var(--app-height,100dvh)] bg-black/20 dark:bg-black/40" onMouseDown={() => setAccount(false)}>
          <div role="dialog" aria-label="Account" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setAccount(false); }}
            className={cx("material elev-3 absolute overflow-y-auto", nav === "bottom" ? "anim-sheet inset-x-0 bottom-0 max-h-[88%] rounded-t-2xl pb-[env(safe-area-inset-bottom)]" : "anim-slide-left bottom-0 left-0 top-0 w-[300px] max-w-[85%] rounded-r-2xl")}>
            {footer}
          </div>
        </div>
      )}
    </div>
  );
}

/** "Switch role": use a role's permissions for a limited time. */
function RoleSwitcher() {
  const { me, refresh } = useSession();
  const toast = useToast();
  const roles = me?.assumable_roles ?? [];
  if (!roles.length) return null;
  const active = me?.assumed_role;
  const go = async (id: string | null) => {
    try {
      if (id) await post(`/iam/roles/${id}/assume`); else await post("/iam/roles/release");
      toast("good", id ? "Switched role" : "Back to your own permissions");
      await refresh();
    } catch (e) { toast("bad", (e as Error).message); }
  };
  return (
    <div className="border-t border-[var(--hairline)] px-4 py-2.5">
      <div className="mb-1 text-[11px] text-ink-3">{active ? `In role ${active.name} until ${new Date(active.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Switch role"}</div>
      <Select value={active?.id ?? ""} onChange={(e) => void go(e.target.value || null)}>
        <option value="">My own permissions</option>
        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}{r.require_mfa ? " (2FA)" : ""}</option>)}
      </Select>
    </div>
  );
}

function MyDevices() {
  const eps = useQuery<Endpoint[]>("/endpoints", { poll: 10000 });
  const can = useCan();
  const [q, setQ] = useState("");
  if (eps.loading && !eps.data) return <Loading />;
  if (eps.error && !eps.data) return <ErrorNote message={eps.error} onRetry={eps.reload} />;
  const list = (eps.data ?? []).filter((e) => !q || e.hostname.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-5">
      <PageHeader title="My devices" subtitle="The endpoints delegated to you. Open one to connect to it or manage it." />
      <div className="relative max-w-sm"><Search className="absolute left-2.5 top-2.5 size-4 text-ink-3" /><Input className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search devices" /></div>
      {list.length === 0 ? (
        <EmptyState icon={<Monitor className="size-6" />} title="No devices" body="Nothing has been delegated to you yet, or nothing matches the search. Ask a Domain Admin to delegate devices to your account." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => (
            <Link key={e.id} to={`/endpoints/${e.id}`} className="group rounded-xl border border-line bg-panel p-4 transition hover:border-accent hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-xl border border-line"><OsIcon os={e.os} className="size-5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 truncate font-medium">{e.hostname}<StatusDot online={e.online} /></div>
                  <div className="truncate text-xs text-ink-3">{e.inventory.os_name || osLabel[e.os]} · {e.online ? "Online" : `Seen ${ago(e.last_seen_at)}`}</div>
                </div>
              </div>
              {(can("remote_desktop") || can("background_session")) && e.os !== "android" && <div className="mt-3 flex items-center gap-1.5 text-sm text-accent"><MonitorPlay className="size-4" />Connect</div>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function OperatorDevice() {
  const { id } = useParams();
  const ep = useQuery<Endpoint>(`/endpoints/${id}`, { poll: 8000 });
  const can = useCan();
  const toast = useToast();
  const sessions = useRemoteSessions();
  const vulns = useEndpointVulnerabilities(ep.data && ep.data.os !== "android" ? ep.data.id : null);
  if (ep.loading && !ep.data) return <Loading />;
  if (ep.error && !ep.data) return <ErrorNote message={ep.error} onRetry={ep.reload} />;
  const e = ep.data!;
  const manageTools = ([["services", "manage_services"], ["software", "manage_software"], ["processes", "manage_processes"], ["containers", "manage_containers"]] as const)
    .filter(([, p]) => can(p)).map(([t]) => t);
  const job = async (type: string, msg: string) => {
    try { await post(`/endpoints/${e.id}/jobs`, { type }); toast("good", msg); } catch (err) { toast("bad", (err as Error).message); }
  };
  return (
    <div className="space-y-5">
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft className="size-4" />My devices</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="grid size-14 place-items-center rounded-2xl border border-line bg-panel"><OsIcon os={e.os} className="size-7" /></div>
          <div>
            <h1 className="flex items-center gap-2.5 text-[22px] font-semibold tracking-tight">{e.hostname}<StatusDot online={e.online} /></h1>
            <p className="text-sm text-ink-2">{e.inventory.os_name} · {e.online ? <span className="text-good">Online</span> : `Last seen ${ago(e.last_seen_at)}`}</p>
          </div>
        </div>
        {can("endpoint_actions") && (
          <div className="flex gap-2">
            <Button needs="endpoint_admin" icon={<RefreshCw className="size-4" />} onClick={() => job("refresh_inventory", "Inventory refresh requested")}>Refresh inventory</Button>
            {e.os !== "android" && <Button needs="endpoint_admin" icon={<RotateCw className="size-4" />} onClick={() => job("restart_agent", "Agent restart requested")}>Restart agent</Button>}
          </div>
        )}
      </div>
      {e.os !== "android" && (can("remote_desktop") || can("background_session") || can("remote_shell")) && (
        <div className="flex flex-wrap items-center gap-2">
          {(can("remote_desktop") || can("background_session")) && <RemoteDesktopMenu endpoint={e} attended={can("remote_desktop")} background={can("background_session")} />}
          {can("remote_shell") && <Button needs="endpoint_admin" icon={<TerminalSquare className="size-4" />} onClick={() => sessions?.connect(e, "shell")}>Remote shell</Button>}
          <OpenSessionsHint endpoint={e} />
        </div>
      )}
      {can("read_laps") && <LapsCard id={e.id} />}
      {e.os !== "android" && manageTools.length > 0 && <Card icon={<Wrench />} title="Manage" padded={false}><div className="p-4"><ManageTab endpoint={e} tools={manageTools} /></div></Card>}
      {vulns.data?.scanning && <section className="space-y-3"><h2 className="text-[15px] font-semibold">Vulnerabilities</h2><EndpointVulnerabilities key={e.id} endpoint={e} query={vulns} /></section>}
      {can("help_desk") && <Card icon={<LifeBuoy />} title="Help desk" padded={false}><HelpDeskChat endpointId={e.id} hostname={e.hostname} /></Card>}
      <Card icon={<Info />} title="About this device">
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div><div className="text-xs text-ink-3">Model</div>{[e.inventory.manufacturer, e.inventory.model].filter(Boolean).join(" ") || "—"}</div>
          <div><div className="text-xs text-ink-3">Signed in</div>{e.inventory.logged_in_users?.join(", ") || "Nobody"}</div>
          <div><div className="text-xs text-ink-3">Agent</div>{e.agent_version}</div>
        </div>
      </Card>
    </div>
  );
}

function OperatorUsers() {
  const users = useQuery<User[]>("/users");
  const can = useCan();
  const toast = useToast();
  const [reset, setReset] = useState<User | null>(null);
  const [pw, setPw] = useState("");
  const rules = useQuery<{ source: string; rules: GenPolicy }>(reset ? `/users/${reset.id}/resultant-password-policy` : null).data;
  const [must, setMust] = useState(true);
  if (users.loading && !users.data) return <Loading />;
  if (users.error && !users.data) return <ErrorNote message={users.error} onRetry={users.reload} />;
  return (
    <div className="space-y-5">
      <PageHeader title="Users" subtitle="Accounts in the OUs and groups delegated to you." />
      <Card padded={false}>
        {(users.data ?? []).length === 0 ? <div className="p-6 text-sm text-ink-3">No accounts are in your delegated scope.</div> : (
          <div className="divide-y divide-line">
            {users.data!.map((u) => (
              <div key={u.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={u.display_name || u.username} className="size-8" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{u.display_name || u.username}</div>
                  <div className="truncate text-xs text-ink-3">{u.username}{u.email ? ` · ${u.email}` : ""}</div>
                </div>
                {!u.enabled && <Badge tone="warn">Disabled</Badge>}
                {can("reset_passwords") && <Button size="sm" needs="endpoint_admin" icon={<KeyRound className="size-3.5" />} onClick={() => { setReset(u); setPw(""); setMust(true); }}>Reset password</Button>}
              </div>
            ))}
          </div>
        )}
      </Card>
      <Dialog open={!!reset} onClose={() => setReset(null)} title={`Reset password for ${reset?.username}`}
        footer={<><Button onClick={() => setReset(null)}>Cancel</Button><Button variant="primary" disabled={!meetsPolicy(pw, rules?.rules)} onClick={async () => {
          try { await post(`/users/${reset!.id}/password`, { password: pw, must_change_password: must }); toast("good", "Password reset"); setReset(null); } catch (e) { toast("bad", (e as Error).message); }
        }}>Reset</Button></>}>
        <div className="space-y-3">
          {reset && <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-ink">New password</span>
            <PasswordGenerator value={pw} onChange={setPw} policy={rules?.rules} avoid={[reset.username, reset.display_name]} autoFocus />
            {rules && <p className="text-xs text-ink-3">Rules from <b>{rules.source}</b>: at least {rules.rules.min_length} characters{rules.rules.complexity ? ", three of upper-case, lower-case, numbers and symbols" : ""}.</p>}
          </div>}
          <Switch checked={must} onChange={setMust} label="Must change it at next sign-in" />
        </div>
      </Dialog>
    </div>
  );
}

function Account() {
  const { me } = useSession();
  return (
    <div className="space-y-5">
      <PageHeader title="My account" subtitle={`Signed in as ${me?.user.username}`} />
      <MfaCard />
      <Card icon={<ShieldCheck />} title={me?.assumed_role ? `Policies of role ${me.assumed_role.name}` : "Access policies that apply to you"} subtitle="Ask a Domain Admin if you need more, or less. An explicit deny always wins.">
        <div className="space-y-2">
          {me?.delegations.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-2 text-sm">
              <b>{d.name}</b>
              {d.deny && <Badge tone="warn">Has deny rules</Badge>}
              {d.via && <span className="text-xs text-ink-3">via {d.via}</span>}
              {d.permissions.map((p) => <Badge key={p}>{PERMISSION_LABELS[p] ?? p}</Badge>)}
              {d.expires_at && <span className="text-xs text-ink-3">until {new Date(d.expires_at).toLocaleString()}</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export const PERMISSION_LABELS: Record<string, string> = {
  view_endpoints: "View endpoints",
  remote_desktop: "Remote desktop",
  background_session: "Background mode",
  remote_shell: "Remote shell",
  endpoint_actions: "Endpoint actions",
  run_scripts: "Run scripts",
  read_laps: "Read LAPS password",
  help_desk: "Help desk chat",
  view_users: "View users",
  reset_passwords: "Reset passwords",
  manage_services: "Manage services",
  manage_software: "Manage software",
  manage_processes: "End processes",
  manage_containers: "Manage containers",
  capture_packets: "Packet capture",
};
