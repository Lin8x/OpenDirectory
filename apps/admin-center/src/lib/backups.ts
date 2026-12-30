// Endpoint backups: the shapes the server sends, and the names, rules and
// summaries that several screens share.
import type { Disk, Endpoint, OsFamily, Uuid } from "./types";

export type Platform = OsFamily | "proxmox_ve";
export type Content = "users" | "files" | "whole_computer" | "databases" | "containers" | "guests" | "proxmox_host" | "phone_files" | "contacts" | "command";
export type Preset = "everything" | "peoples_files" | "apps_and_databases" | "virtual_machines" | "disaster_recovery";
export type Frequency = "manual" | "hourly" | "daily" | "weekly" | "monthly" | "every" | "cron";
export type Unit = "minutes" | "hours" | "days" | "weeks" | "months";
export interface Schedule { frequency: Frequency; time: string; weekday: number; day_of_month: number; every: number; unit: Unit; cron: string }
export type KeepRule = "last" | "hourly" | "daily" | "weekly" | "monthly" | "yearly";
export type Keep = Record<KeepRule, number>;
export interface GuestChoice { pick: "all" | "only" | "except"; ids: number[]; mode: "snapshot" | "suspend" | "stop" }
export interface Selection { preset?: Preset | null; contents: Content[]; paths: string[]; exclude: string[]; command: string; guests: GuestChoice; locations?: Record<Uuid, EndpointLocations> }
/** One endpoint's own drives and folders, instead of the job's. */
export interface EndpointLocations { drives: string[]; paths: string[] }
export type Scope = { type: "endpoints"; ids: Uuid[] } | { type: "org_units"; ids: Uuid[] } | { type: "all" };
export interface JobInput { name: string; enabled: boolean; scope: Scope; what: Selection; destinations: Uuid[]; schedule: Schedule; keep: Keep }
export interface BackupJob extends JobInput { id: Uuid; auto_name: boolean; devices: { id: Uuid; hostname: string; contents: Content[]; drives?: string[]; agent_too_old: boolean }[] }

export type StorageType = "local" | "sftp" | "ftp" | "webdav" | "s3" | "http" | "google_drive" | "onedrive" | "dropbox" | "pbs";
export type Storage = { type: StorageType } & Record<string, string | number | boolean>;
export interface Repository { id: Uuid; name: string; kind: string; destination: Storage; warnings: string[]; devices: number; stored_bytes: number }

export interface BackupPart { id: string; content: Content; item: string; taken_at: string; total_bytes: number; added_bytes: number; files: number; unreadable: number }
export interface RestorePoint { id: Uuid; repo_id: Uuid; job_id: Uuid; job_name: string; taken_at: string; parts: BackupPart[]; protected: boolean; notes: string; problem: string }
export interface EndpointRepo { id: Uuid; endpoint_id: Uuid; hostname: string; destination_id: Uuid; stored_bytes: number; verified_at: string | null; verify_error: string; in_use: boolean }
export interface RunReport { run_id: Uuid; job_id: Uuid; repo_id: Uuid; state: "running" | "queued" | "done" | "failed"; started_at: string; message: string; parts: BackupPart[]; next_run_at: string | null }
export interface RunStatus { last: RunReport; at: string; last_success_at: string | null; failures: number; waiting_since: string | null; late: boolean }
export interface BackupOverview { repos: EndpointRepo[]; runs: RestorePoint[]; statuses: RunStatus[] }

/** The drive a folder is on: the one with the longest matching mount point. */
export function driveOf<D extends { mount: string }>(path: string, drives: D[]): D | undefined {
  const win = /^([a-z]:|\\\\)/i.test(path), norm = (p: string) => { const x = (win ? p.replace(/\//g, "\\").toLowerCase() : p); return /[\\/]$/.test(x) ? x : x + (win ? "\\" : "/"); };
  return drives.filter((d) => norm(path).startsWith(norm(d.mount))).sort((a, b) => b.mount.length - a.mount.length)[0];
}

/** The first Endpoint Agent that can run backup jobs. */
export const MIN_AGENT = "0.26.0";
/** The first one that can back up drives besides the system drive. */
export const DRIVES_AGENT = "0.27.0";

export const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
export const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

export const platformOf = (e: Endpoint): Platform => (e.os === "linux" && e.inventory.proxmox_ve ? "proxmox_ve" : e.os);
export const platformLabel: Record<Platform, string> = { windows: "Windows", macos: "macOS", linux: "Linux", proxmox_ve: "Proxmox VE", android: "Android" };

const PCS: Platform[] = ["windows", "macos", "linux"];
/** In the order the job editor shows them. `on` matches `Content::available_on` in od-core. */
export const CONTENT: Record<Content, { label: string; about: string; on: Platform[] }> = {
  users: { label: "User profiles", about: "Each person's account, whole home folder and app settings, and a list of the apps installed.", on: PCS },
  files: { label: "Files and folders", about: "Any paths you list, on local or attached disks.", on: [...PCS, "proxmox_ve"] },
  whole_computer: { label: "Entire computer", about: "Every file on every built-in drive and partition. To recover, install the system, enroll it and restore the files.", on: PCS },
  databases: { label: "Databases", about: "PostgreSQL, MySQL, MariaDB, MongoDB and Redis, dumped consistently while they run. Not on Windows yet.", on: PCS },
  containers: { label: "Docker containers", about: "Volumes, bind mounts and the settings to recreate each container.", on: PCS },
  guests: { label: "Virtual machines and containers", about: "Every guest on a Proxmox VE host, or the ones you pick.", on: ["proxmox_ve"] },
  proxmox_host: { label: "Proxmox VE host configuration", about: "Cluster, storage, network and guest settings, to rebuild the host.", on: ["proxmox_ve"] },
  phone_files: { label: "Shared storage", about: "Photos, videos, downloads and other shared files.", on: ["android"] },
  contacts: { label: "Contacts and call log", about: "Saved as standard files. The phone asks its user to allow it.", on: ["android"] },
  command: { label: "Custom command", about: "Anything else: what a command prints is saved as the backup.", on: [...PCS, "proxmox_ve"] },
};
export const CONTENTS = Object.keys(CONTENT) as Content[];

/** Matches `Preset::contents` in od-core. */
export const PRESETS: Record<Preset, { label: string; about: string; contents: Content[] }> = {
  everything: { label: "Everything", about: "All that each endpoint allows", contents: ["whole_computer", "databases", "containers", "guests", "proxmox_host", "phone_files", "contacts"] },
  peoples_files: { label: "User data", about: "User profiles, shared storage and contacts", contents: ["users", "phone_files", "contacts"] },
  apps_and_databases: { label: "Applications and databases", about: "Databases and Docker containers", contents: ["databases", "containers"] },
  virtual_machines: { label: "Virtual machines", about: "Proxmox VE guests and the host configuration", contents: ["guests", "proxmox_host"] },
  disaster_recovery: { label: "Disaster recovery", about: "Entire computers and Proxmox VE hosts", contents: ["whole_computer", "guests", "proxmox_host"] },
};

/** Everything the selection asks for, whatever the endpoint. */
export const chosen = (s: Selection): Content[] => {
  const all = new Set([...(s.preset ? PRESETS[s.preset].contents : []), ...s.contents]);
  return CONTENTS.filter((c) => all.has(c));
};
export const contentsOn = (s: Selection, p: Platform) => chosen(s).filter((c) => CONTENT[c].on.includes(p));

export const isSystemDrive = (mount: string) => mount === "/" || mount.toLowerCase() === "c:\\";
export const isNetwork = (d: Disk) => /^(nfs|smb|cifs|afpfs|webdav|fuse\.sshfs|9p|ceph|glusterfs)/i.test(d.file_system);
/** The drives a job covers on an endpoint without choices of its own. Matches `Selection::for_device` in od-core. */
export const drivesOn = (s: Selection, e: Endpoint) =>
  contentsOn(s, platformOf(e)).includes("whole_computer") ? e.inventory.disks.filter((d) => isSystemDrive(d.mount) || (!d.removable && !isNetwork(d) && !d.mount.startsWith("/System/Volumes/"))).map((d) => d.mount) : [];
/** Everything an endpoint gets, its own choices included. */
export function contentsFor(s: Selection, e: Endpoint): Content[] {
  const all = contentsOn(s, platformOf(e)), own = s.locations?.[e.id];
  if (!own || e.os === "android") return all;
  const rest = all.filter((c) => c !== "whole_computer" && c !== "files");
  return [...(own.drives.some(isSystemDrive) ? ["whole_computer" as const] : []), ...(own.paths.length || own.drives.some((m) => !isSystemDrive(m)) ? ["files" as const] : []), ...rest];
}
export const selectionText = (s: Selection) =>
  [...(s.preset ? [PRESETS[s.preset].label] : []), ...s.contents.map((c) => CONTENT[c].label)].join(", ");

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function scheduleText(s: Pick<Schedule, "frequency" | "time" | "weekday"> & Partial<Schedule>): string {
  const n = s.every ?? 1, unit = s.unit ?? "hours", day = s.day_of_month ?? 1;
  switch (s.frequency) {
    case "manual": return "Manual only";
    case "hourly": return "Every hour";
    case "daily": return `Daily at ${s.time}`;
    case "weekly": return `${DAYS[s.weekday]}s at ${s.time}`;
    case "monthly": return `Monthly on ${day >= 31 ? "the last day" : `day ${day}`} at ${s.time}`;
    case "every": return `Every ${n === 1 ? unit.replace(/s$/, "") : `${n} ${unit}`}`;
    case "cron": return `Cron: ${s.cron}`;
  }
}

export const KEEP_RULES: [KeepRule, string][] = [["last", "Last"], ["hourly", "Hourly"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]];
export function keepText(k: Keep): string {
  const a = KEEP_RULES.filter(([r]) => k[r] > 0).map(([r, l]) => (r === "last" ? `the last ${k[r]}` : `${k[r]} ${l.toLowerCase()}`));
  return a.length ? `Keep ${list(a)}` : "Keep all restore points";
}

const HOUR = 36e5;
/**
 * The age in days of each restore point that a full schedule keeps, newest
 * first, or null when nothing is ever removed. Same rules as `Keep` in od-core.
 */
export function keptAges(s: Schedule, keep: Keep, now = new Date()): number[] | null {
  if (!KEEP_RULES.some(([r]) => keep[r] > 0)) return null;
  const unit = { minutes: HOUR / 60, hours: HOUR, days: 24 * HOUR, weeks: 168 * HOUR, months: 730 * HOUR }[s.unit];
  const step = { hourly: HOUR, daily: 24 * HOUR, weekly: 168 * HOUR, monthly: 730 * HOUR, manual: 168 * HOUR, cron: 24 * HOUR, every: Math.max(5 * HOUR / 60, s.every * unit) }[s.frequency];
  const years = Math.max(1, keep.yearly + 1, keep.monthly / 12 + 1, keep.weekly / 52 + 1);
  const all = Array.from({ length: Math.min(20000, Math.max(keep.last, Math.ceil(years * 8766 * HOUR / step))) }, (_, i) => new Date(now.getTime() - i * step));
  const day = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5);
  const period: Record<Exclude<KeepRule, "last">, (d: Date) => number> = {
    hourly: (d) => Math.floor(d.getTime() / HOUR), daily: day, weekly: (d) => Math.floor((day(d) + 3) / 7),
    monthly: (d) => d.getFullYear() * 12 + d.getMonth(), yearly: (d) => d.getFullYear(),
  };
  const kept = new Set<Date>(all.slice(0, keep.last));
  for (const [rule] of KEEP_RULES) {
    if (rule === "last" || !keep[rule]) continue;
    const of = period[rule], covered = new Set([...kept].map(of)), found = new Set<number>();
    for (const d of all) {
      const p = of(d);
      if (kept.has(d) || covered.has(p) || found.has(p)) continue;
      if (found.size >= keep[rule]) break;
      found.add(p); kept.add(d);
    }
  }
  return [...kept].map((d) => (now.getTime() - d.getTime()) / 864e5).sort((a, b) => a - b);
}
export function ageText(days: number): string {
  if (days < 1) return "less than a day";
  if (days < 14) return plural(Math.round(days), "day");
  if (days < 60) return plural(Math.round(days / 7), "week");
  if (days < 700) return plural(Math.round(days / 30.4), "month");
  return plural(Math.round(days / 365), "year");
}

/** Matches `auto_name` in od-core, which names the job in the end. */
export function autoName(names: string[]): string {
  let n = Math.min(names.length, 3);
  while (n > 1 && names.slice(0, n).join(", ").length > 40) n--;
  const rest = names.length - n;
  return rest ? `${names.slice(0, n).join(", ")} and ${plural(rest, "other")}` : list(names);
}

/** "Today, 02:41", "Yesterday, 02:39", "Sun 27 Dec, 02:44" */
export function when(t: string | Date | null | undefined): string {
  if (!t) return "Never";
  const d = new Date(t), now = new Date();
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const name = days === 0 ? "Today" : days === -1 ? "Yesterday" : days === 1 ? "Tomorrow"
    : d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  return `${name}, ${time}`;
}

export type State = "failed" | "queued" | "overdue" | "running" | "success" | "pending" | "disabled" | "none";
export const STATE: Record<State, { label: string; tone: "good" | "warn" | "bad" | "accent" | "neutral" }> = {
  failed: { label: "Failed", tone: "bad" }, queued: { label: "Queued", tone: "warn" }, overdue: { label: "Overdue", tone: "warn" },
  running: { label: "Running", tone: "accent" }, success: { label: "Success", tone: "good" }, pending: { label: "Pending", tone: "neutral" },
  disabled: { label: "Disabled", tone: "neutral" }, none: { label: "Not configured", tone: "warn" },
};

export interface EndpointSummary { endpoint: Endpoint; jobs: BackupJob[]; state: State; why: string; last: string | null; points: RestorePoint[]; stored: number }

/** How backups of one endpoint are doing, from the worst of its jobs. */
export function summarize(e: Endpoint, jobs: BackupJob[], o: BackupOverview): EndpointSummary {
  const mine = jobs.filter((j) => j.devices.some((d) => d.id === e.id && d.contents.length));
  const repos = o.repos.filter((r) => r.endpoint_id === e.id), ids = new Set(repos.map((r) => r.id));
  const points = o.runs.filter((r) => ids.has(r.repo_id)).sort((a, b) => b.taken_at.localeCompare(a.taken_at));
  const on = mine.filter((j) => j.enabled);
  const st = o.statuses.filter((s) => ids.has(s.last.repo_id) && on.some((j) => j.id === s.last.job_id));
  const old = on.some((j) => j.devices.some((d) => d.id === e.id && d.agent_too_old));
  const broken = repos.find((r) => r.verify_error);
  const find = (f: (s: RunStatus) => boolean) => st.find(f);
  let state: State = "pending", why = "";
  const failed = find((s) => s.failures > 0), queued = find((s) => !!s.waiting_since), late = find((s) => s.late), running = find((s) => s.last.state === "running");
  if (!mine.length) state = "none";
  else if (!on.length) state = "disabled";
  else if (old) why = `Needs Endpoint Agent ${MIN_AGENT} or later`;
  else if (broken) { state = "failed"; why = `Backup verification failed: ${broken.verify_error}`; }
  else if (failed) { state = "failed"; why = failed.last.message; }
  else if (queued) { state = "queued"; why = queued.last.message; }
  else if (late) { state = "overdue"; why = e.online ? "No backup for over a day after it was due" : "Offline since the backup was due"; }
  else if (running) state = "running";
  else if (st.some((s) => s.last_success_at)) state = "success";
  const last = points.find((p) => !p.problem)?.taken_at ?? null;
  return { endpoint: e, jobs: mine, state, why, last, points, stored: repos.reduce((n, r) => n + r.stored_bytes, 0) };
}
