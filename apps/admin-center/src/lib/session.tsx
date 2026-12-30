import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { knownIcon, type AppIcon } from "./appIcon";
import { desktop, get, getToken, isDesktop, post, setLimitedHandler, setMfaEnrollmentHandler, setToken, setUnauthorizedHandler, type ConnectionState } from "./api";
import type { ServerInfo, User } from "./types";
import { useLocalStorage } from "./hooks";
import { rank, type AccessDecision, type Level } from "./access";

export type Phase = "loading" | "connect" | "unreachable" | "setup" | "login" | "mfa" | "ready";

/** Delegable permissions (see Delegation of Control). */
export type Permission =
  | "view_endpoints" | "remote_desktop" | "background_session" | "remote_shell" | "endpoint_actions" | "run_scripts" | "read_laps" | "help_desk"
  | "view_users" | "reset_passwords" | "manage_services" | "manage_software" | "manage_processes" | "manage_containers" | "capture_packets";

export interface Me {
  user: User; organization: string | null; domain: string | null; server: ServerInfo;
  /** False for delegated operators, who get the operator console. */
  domain_admin: boolean;
  permissions: Permission[];
  /** Access policies in force (delegations are policies too). */
  delegations: { id: string; name: string; permissions: Permission[]; expires_at: string | null; via?: string; managed?: boolean; deny?: boolean }[];
  /** Roles this account can switch to, and the one in use. */
  assumable_roles?: { id: string; name: string; description: string; max_session_minutes: number; require_mfa: boolean }[];
  assumed_role?: { id: string; name: string; expires_at: string } | null;
  mfa_enabled: boolean;
  mfa_enrollment_required: boolean;
  /** When this account can't continue without MFA, while it still has time to set it up. */
  mfa_setup_by?: string | null;
  /** What Conditional Access leaves of the account's access on this machine, when that is less than everything. */
  limit?: AccessDecision | null;
}

/** Whether the signed-in account holds a permission anywhere in its scope. */
export function useCan() {
  const { me } = useSession();
  return (p: Permission) => !!me && (me.domain_admin || me.permissions.includes(p));
}
/** Whether this machine's limit allows a level. Without a limit, everything is allowed. */
export function useAllows() {
  // Buttons outside a session, such as in the update window, have no limit.
  const limit = useContext(Ctx)?.me?.limit;
  return (l: Level) => !limit || rank(limit.level) >= rank(l);
}
export interface DemoInfo { password: string; accounts: { username: string; display_name: string; description: string }[] }
interface SetupInfo { needs_setup: boolean; organization: string | null; domain: string | null; server: ServerInfo; demo?: DemoInfo }

interface SessionCtx {
  phase: Phase;
  me: Me | null;
  setup: SetupInfo | null;
  connection: ConnectionState | null;
  error: string | null;
  refresh: () => Promise<void>;
  /** Update the account's details without leaving the page. */
  refreshMe: () => Promise<void>;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  setConnection: (c: ConnectionState) => void;
}

const Ctx = createContext<SessionCtx | null>(null);
export const useSession = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [setup, setSetup] = useState<SetupInfo | null>(null);
  const [connection, setConn] = useState<ConnectionState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    if (isDesktop) {
      const c = await desktop.status();
      setConn(c);
      if (!c.mode) { setPhase("connect"); return; }
      if (c.error) { setError(c.error); setPhase("unreachable"); return; }
    }
    try {
      const s = await get<SetupInfo>("/setup");
      setSetup(s);
      if (s.needs_setup) { setPhase("setup"); return; }
    } catch (e) {
      setError((e as Error).message);
      setPhase("unreachable");
      return;
    }
    if (!getToken()) { setPhase("login"); return; }
    try {
      const m = await get<Me>("/auth/me");
      setMe(m);
      setPhase(m.mfa_enrollment_required ? "mfa" : "ready");
    } catch {
      setToken(null);
      setPhase("login");
    }
  }, []);

  const refreshMe = useCallback(async () => {
    if (!getToken()) return;
    try {
      const m = await get<Me>("/auth/me");
      setMe(m);
      if (m.mfa_enrollment_required) setPhase("mfa");
    } catch { /* the next request says what's wrong */ }
  }, []);
  // Limits can change while someone is signed in.
  useEffect(() => {
    if (phase !== "ready") return;
    const t = setInterval(() => void refreshMe(), 60_000);
    return () => clearInterval(t);
  }, [phase, refreshMe]);

  useEffect(() => {
    setLimitedHandler(() => void refreshMe());
    setUnauthorizedHandler(() => { setToken(null); setMe(null); setPhase("login"); });
    setMfaEnrollmentHandler(() => setPhase("mfa"));
    void refresh();
  }, [refresh, refreshMe]);

  const signIn = useCallback(async (t: string) => { setToken(t); await refresh(); }, [refresh]);
  const signOut = useCallback(async () => {
    try { await post("/auth/logout"); } catch { /* already gone */ }
    setToken(null); setMe(null); setPhase("login");
  }, []);
  const setConnection = useCallback((c: ConnectionState) => { setConn(c); setToken(null); void refresh(); }, [refresh]);

  return <Ctx.Provider value={{ phase, me, setup, connection, error, refresh, refreshMe, signIn, signOut, setConnection }}>{children}</Ctx.Provider>;
}

// Learn mode and theme preferences.
export type UiMode = "modern" | "classic";
interface PrefsCtx { learn: boolean; setLearn: (v: boolean) => void; theme: "light" | "dark" | "system"; setTheme: (t: "light" | "dark" | "system") => void; ui: UiMode; setUi: (u: UiMode) => void; appIcon: AppIcon; setAppIcon: (i: AppIcon) => void }
const Prefs = createContext<PrefsCtx>({ learn: true, setLearn: () => {}, theme: "system", setTheme: () => {}, ui: "modern", setUi: () => {}, appIcon: "default", setAppIcon: () => {} });
export const useLearnMode = () => useContext(Prefs);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [learn, setLearn] = useLocalStorage("od.learn", true);
  const [theme, setTheme] = useLocalStorage<"light" | "dark" | "system">("od.theme", "system");
  const [ui, setUi] = useLocalStorage<UiMode>("od.ui", "modern");
  const [savedIcon, setAppIcon] = useLocalStorage<string>("od.appIcon", "default");
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && mq.matches));
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  return <Prefs.Provider value={{ learn, setLearn, theme, setTheme, ui, setUi, appIcon: knownIcon(savedIcon), setAppIcon }}>{children}</Prefs.Provider>;
}
