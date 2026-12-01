// In-app updates for the Admin Center.
//
// The Rust side (src-tauri/src/updates.rs) works out how the app was
// installed and updates it the right way for that install: Tauri's signed
// updater for installers, AppImage, .deb and .rpm, a verified self-swap for
// the portable .zip and the tarball, or the package manager's own update for
// Flatpak, Snap, Scoop, Chocolatey, the AUR, pacman and Nix.
//
// Automatic checks are on by default, once a day, with up to an hour of
// random delay so every Admin Center doesn't ask GitHub at the same moment.
// The app checks when it opens if the last check is older than the interval,
// and again on a timer while it stays open. "Notify me" shows a prompt;
// "download automatically" fetches and verifies the update first and then
// asks before installing.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Download, RefreshCw, Sparkles } from "lucide-react";
import { isDesktop } from "./api";
import { useLocalStorage } from "./hooks";
import { Button, Dialog, useToast } from "../components/ui";

const DAY = 24 * 60 * 60 * 1000;
const JITTER_MS = 60 * 60 * 1000;

export type Interval = "daily" | "weekly" | "manual";
export type Mode = "notify" | "download";
export type Channel = "stable" | "beta";

export interface AvailableUpdate { version: string; current: string; notes?: string | null; date?: string | null; downloaded?: boolean }
export interface InstallInfo {
  method: string;
  label: string;
  how: string;
  command: string | null;
  update_key_id: string;
  release_key_fingerprint: string;
  os_code_signed: boolean;
}
type Status = "idle" | "checking" | "up-to-date" | "available" | "downloading" | "verifying" | "installing" | "ready" | "done" | "error";
type ProgressEvent =
  | { event: "downloading"; data: { done: number; total: number | null } }
  | { event: "verifying" }
  | { event: "installing" }
  | { event: "log"; data: { line: string } }
  | { event: "done"; data: { restart: boolean; message: string | null } };

interface UpdatesCtx {
  supported: boolean;
  currentVersion: string | null;
  install: InstallInfo | null;
  interval: Interval;
  setInterval: (v: Interval) => void;
  mode: Mode;
  setMode: (v: Mode) => void;
  channel: Channel;
  setChannel: (v: Channel) => void;
  /** Kept for older callers: true unless checks are manual-only. */
  autoCheck: boolean;
  setAutoCheck: (v: boolean) => void;
  status: Status;
  lastChecked: number;
  lastVerified: number;
  error: string | null;
  message: string | null;
  log: string[];
  available: AvailableUpdate | null;
  progress: number | null;
  checkNow: () => Promise<void>;
  installNow: () => Promise<void>;
  openPrompt: () => void;
}

const Ctx = createContext<UpdatesCtx | null>(null);
export const useUpdates = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useUpdates outside UpdatesProvider");
  return c;
};

async function tauri() {
  const core = await import("@tauri-apps/api/core");
  return core;
}

export function intervalMs(i: Interval): number | null {
  return i === "daily" ? DAY : i === "weekly" ? 7 * DAY : null;
}

export function UpdatesProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  // Older builds stored a boolean "check when the app opens".
  const [legacyAuto] = useLocalStorage<boolean>("od.updates.autoCheck", true);
  const [interval, setIntervalPref] = useLocalStorage<Interval>("od.updates.interval", legacyAuto ? "daily" : "manual");
  const [mode, setMode] = useLocalStorage<Mode>("od.updates.mode", "notify");
  const [channel, setChannel] = useLocalStorage<Channel>("od.updates.channel", "stable");
  const [remindAfter, setRemindAfter] = useLocalStorage<number>("od.updates.remindAfter", 0);
  const [lastChecked, setLastChecked] = useLocalStorage<number>("od.updates.lastChecked", 0);
  // Result of the last successful check, so "Up to date" / "Update
  // available" shows right away on launch instead of waiting for a new one.
  const [lastResult, setLastResult] = useLocalStorage<{ current: string; update: AvailableUpdate | null } | null>("od.updates.lastResult", null);
  const [lastVerified, setLastVerified] = useLocalStorage<number>("od.updates.lastVerified", 0);
  const [jitter] = useLocalStorage<number>("od.updates.jitter", Math.floor(Math.random() * JITTER_MS));
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [install, setInstall] = useState<InstallInfo | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!isDesktop) return;
    import("@tauri-apps/api/app").then((m) => m.getVersion()).then(setCurrentVersion).catch(() => {});
    tauri().then((c) => c.invoke<InstallInfo>("update_install_info")).then(setInstall).catch(() => {});
  }, []);

  const channelFor = useCallback(async (onEvent: (e: ProgressEvent) => void) => {
    const { Channel: C } = await tauri();
    const ch = new C<ProgressEvent>();
    ch.onmessage = onEvent;
    return ch;
  }, []);

  const onProgress = useCallback((e: ProgressEvent) => {
    if (e.event === "downloading") {
      setStatus("downloading");
      setProgress(e.data.total ? Math.min(100, Math.round((e.data.done / e.data.total) * 100)) : null);
    } else if (e.event === "verifying") setStatus("verifying");
    else if (e.event === "installing") setStatus("installing");
    else if (e.event === "log") setLog((l) => [...l.slice(-200), e.data.line]);
    else if (e.event === "done") {
      setStatus(e.data.restart ? "ready" : "done");
      setMessage(e.data.message);
      setProgress(100);
    }
  }, []);

  const download = useCallback(async () => {
    const { invoke } = await tauri();
    const ch = await channelFor(onProgress);
    const meta = await invoke<AvailableUpdate>("update_download", { onProgress: ch });
    setAvailable(meta);
    setStatus("available");
    setLastVerified(Date.now());
  }, [channelFor, onProgress, setLastVerified]);

  const runCheck = useCallback(async (manual: boolean) => {
    if (!isDesktop || busyRef.current) return;
    busyRef.current = true;
    setStatus("checking");
    setError(null);
    setMessage(null);
    try {
      const { invoke } = await tauri();
      const u = await invoke<AvailableUpdate | null>("update_check", { channel });
      setLastChecked(Date.now());
      if (u) {
        setAvailable(u);
        setLastResult({ current: u.current, update: u });
        setStatus("available");
        // "Download automatically, then ask": fetch and verify now, ask after.
        if (mode === "download" && !manual && install?.method === "bundle") {
          try { await download(); } catch { /* fall back to asking first */ setStatus("available"); }
        }
        if (manual || Date.now() >= remindAfter) setPromptOpen(true);
      } else {
        setAvailable(null);
        setStatus("up-to-date");
        setLastResult({ current: await import("@tauri-apps/api/app").then((m) => m.getVersion()).catch(() => ""), update: null });
        if (manual) {
          const v = await import("@tauri-apps/api/app").then((m) => m.getVersion()).catch(() => "");
          toast("good", v ? `You're up to date (v${v}).` : "You're up to date.");
        }
      }
    } catch (e) {
      setStatus("error");
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setLastChecked(Date.now());
      if (manual) toast("bad", friendlyUpdateError(msg));
    } finally {
      busyRef.current = false;
    }
  }, [channel, mode, install, remindAfter, download, toast, setLastChecked, setLastResult]);

  // Automatic checks: on open when the last one is older than the interval
  // (plus this install's fixed jitter), then on a timer while the app is open.
  useEffect(() => {
    const every = intervalMs(interval);
    if (!isDesktop || every == null || !install) return;
    const due = lastChecked + every + jitter;
    const wait = Math.max(3000, due - Date.now());
    const t = setTimeout(() => void runCheck(false), Math.min(wait, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [interval, lastChecked, jitter, install, runCheck]);

  // Restore the last known result once the running version is known. It only
  // counts if it was made for this version (after an update it is stale).
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !currentVersion || !lastResult) return;
    restored.current = true;
    if (lastResult.current !== currentVersion) return;
    setStatus((s) => (s !== "idle" ? s : lastResult.update ? "available" : "up-to-date"));
    if (lastResult.update) setAvailable((a) => a ?? lastResult.update);
  }, [currentVersion, lastResult]);

  const installNow = useCallback(async () => {
    setError(null);
    setLog([]);
    setMessage(null);
    try {
      const { invoke } = await tauri();
      const ch = await channelFor(onProgress);
      setStatus("downloading");
      setProgress(available?.downloaded ? 100 : 0);
      await invoke("update_install", { onProgress: ch });
      setLastVerified(Date.now());
    } catch (e) {
      setStatus("error");
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast("bad", `Update failed: ${msg}`);
    }
  }, [available, channelFor, onProgress, setLastVerified, toast]);

  // Restart once the new version is installed.
  useEffect(() => {
    if (status !== "ready") return;
    const t = setTimeout(() => void tauri().then((c) => c.invoke("update_restart")), 800);
    return () => clearTimeout(t);
  }, [status]);

  const remindLater = () => {
    setRemindAfter(Date.now() + DAY);
    setPromptOpen(false);
  };

  const value: UpdatesCtx = {
    supported: isDesktop,
    currentVersion,
    install,
    interval,
    setInterval: setIntervalPref,
    mode,
    setMode,
    channel,
    setChannel,
    autoCheck: interval !== "manual",
    setAutoCheck: (v) => setIntervalPref(v ? "daily" : "manual"),
    status,
    lastChecked,
    lastVerified,
    error,
    message,
    log,
    available,
    progress,
    checkNow: () => runCheck(true),
    installNow,
    openPrompt: () => setPromptOpen(true),
  };

  const busy = ["downloading", "verifying", "installing", "ready"].includes(status);
  const label =
    status === "downloading" ? (progress != null ? `Downloading… ${progress}%` : "Downloading…") :
    status === "verifying" ? "Checking the signature…" :
    status === "installing" ? "Installing…" :
    status === "ready" ? "Restarting…" :
    available?.downloaded ? "Install now" : "Update now";
  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog
        open={promptOpen && !!available}
        onClose={() => (busy ? undefined : status === "done" ? setPromptOpen(false) : remindLater())}
        title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-accent" />Update available</span>}
        footer={
          status === "done" ? (
            <Button variant="primary" onClick={() => setPromptOpen(false)}>OK</Button>
          ) : (
            <>
              <Button variant="ghost" disabled={busy} onClick={remindLater}>Remind me later</Button>
              <Button variant="primary" icon={<Download className="size-4" />} loading={busy} onClick={installNow}>{label}</Button>
            </>
          )
        }
      >
        <p className="text-sm">
          OpenDirectory Admin Center <b>{available?.version}</b> is {available?.downloaded ? "downloaded, verified and ready to install" : "available"}. You have {available?.current}.
        </p>
        {available?.notes && (
          <div className="selectable max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-panel-2 p-3 text-xs text-ink-2">{available.notes}</div>
        )}
        {install && <p className="text-xs text-ink-3"><b>Installed with {install.label}.</b> {install.how}</p>}
        <p className="text-xs text-ink-3">
          If this computer hosts the directory, its database is saved first, and the Management Server restarts with the app. Endpoints reconnect on their own within a minute.
        </p>
        {(status === "downloading" || status === "verifying" || status === "installing") && (
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-accent transition-all" style={{ width: `${progress ?? 30}%` }} />
          </div>
        )}
        {log.length > 0 && <pre className="selectable max-h-32 overflow-y-auto rounded-md bg-panel-2 p-2 text-[11px] text-ink-3">{log.join("\n")}</pre>}
        {message && <p className="text-sm text-good">{message}</p>}
        {error && <p className="text-sm text-bad">{error}</p>}
      </Dialog>
    </Ctx.Provider>
  );
}

/** Plain-language reason an update check failed. */
export function friendlyUpdateError(e: string | null): string {
  if (!e) return "Couldn't check for updates.";
  if (/release JSON|404|Not Found/i.test(e)) return "Couldn't tell whether you're up to date: the latest release was published without update information.";
  if (/network|dns|connect|timed? ?out|offline/i.test(e)) return "Couldn't reach GitHub to check for updates. Check your internet connection.";
  return `Couldn't check for updates: ${e}`;
}

/**
 * Always-visible version and update status: "v0.15.0 · Up to date" or
 * "Update available: 0.16.0". `floating` pins it to the top-right corner of
 * the start and sign-in screens; `sidebar` is a row for the app's sidebars.
 * Clicking it checks again, or opens the update prompt when one is waiting.
 */
export function VersionStatus({ variant = "sidebar" }: { variant?: "floating" | "sidebar" }) {
  const u = useUpdates();
  const version = u.currentVersion ?? __APP_VERSION__;
  const busy = ["downloading", "verifying", "installing", "ready"].includes(u.status);
  let dot = "bg-ink-3/50";
  let text: string;
  let action: (() => void) | undefined = () => void u.checkNow();
  let title = "Check for updates";
  if (!u.supported) {
    text = "Updates with the server";
    action = undefined;
    title = "The web console is served by the Management Server and updates with it.";
  } else if (u.status === "available") {
    dot = "bg-accent"; text = `Update available: ${u.available?.version}`; action = u.openPrompt; title = "See the update";
  } else if (busy) {
    dot = "bg-accent"; text = u.status === "downloading" && u.progress != null ? `Updating… ${u.progress}%` : "Updating…"; action = u.openPrompt; title = "Show progress";
  } else if (u.status === "checking") {
    text = "Checking…"; action = undefined;
  } else if (u.status === "up-to-date" || u.status === "done") {
    dot = "bg-good"; text = "Up to date"; title = u.lastChecked ? `Checked ${new Date(u.lastChecked).toLocaleString()}. Click to check again.` : "Click to check again.";
  } else if (u.status === "error") {
    dot = "bg-warn"; text = "Couldn't check"; title = `${friendlyUpdateError(u.error)} Click to try again.`;
  } else {
    text = "Check for updates";
  }
  const body = (
    <>
      <span className={`size-1.5 shrink-0 rounded-full ${dot}${u.status === "checking" ? " animate-pulse" : ""}`} />
      <span className="shrink-0 tabular-nums">v{version}</span>
      <span aria-hidden className="text-ink-3/60">·</span>
      <span className={`truncate ${u.status === "available" || busy ? "font-medium text-accent" : u.status === "error" ? "text-warn" : ""}`}>{text}</span>
      {u.status === "available" && <Download className="size-3 shrink-0 text-accent" />}
      {u.status === "checking" && <RefreshCw className="size-3 shrink-0 animate-spin" />}
    </>
  );
  const cls = variant === "floating"
    ? "material elev-1 fixed right-4 top-4 z-20 flex max-w-[22rem] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-ink-3"
    : "flex h-[24px] w-full min-w-0 items-center gap-1.5 rounded-md px-2 text-[11px] text-ink-3";
  return action ? (
    <button type="button" title={title} onClick={action} className={`${cls} text-left transition hover:text-ink-2${variant === "sidebar" ? " hover:bg-fill" : ""}`}>{body}</button>
  ) : (
    <div title={title} className={cls}>{body}</div>
  );
}
