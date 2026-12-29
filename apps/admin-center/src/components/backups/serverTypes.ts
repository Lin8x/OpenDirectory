import type { Schedule, Storage } from "../../lib/backups";

export interface Retention { keep_last: number; max_age_days: number; keep_daily?: number; keep_weekly?: number; keep_monthly?: number }
/** A Management Server backup job. */
export interface Plan {
  id: string; name: string; kind: string; destination: Storage; repository: string | null; schedule: Schedule;
  retention: Retention; encrypt: boolean; has_passphrase: boolean; enabled: boolean; created_at: string; created_by: string;
  last_run_at: string | null; last_ok: boolean | null; last_message: string; next_run_at: string | null; warnings: string[];
  failures: number; last_success_at: string | null;
}
export interface PlanRun {
  id: string; kind: "backup" | "check" | "restore"; ok: boolean; started_at: string; finished_at: string; by: string; retry: number;
  repository: string; file: string; bytes: number; encrypted: boolean; contents: { users: number; groups: number; endpoints: number; policies: number } | null;
  server_version: string; error: string; removed: string[]; log: { at: string; text: string }[]; available: boolean;
}
export interface RemoteFile { name: string; size: number; modified: string | null }
export interface Verified { header: { created_at: string; domain: string | null; organization: string | null; encrypted: boolean; server_version: string }; users: number; groups: number; endpoints: number; policies: number }
