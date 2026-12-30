// Conditional Access: how much accounts can do from each machine. The server
// decides and enforces (crates/od-server/src/access.rs); this only shows it.
export type Level = "blocked" | "view" | "help_desk" | "endpoint_admin" | "full";
export type Risk = "low" | "medium" | "high";

export const LEVELS: { id: Level; label: string; body: string }[] = [
  { id: "blocked", label: "Blocked", body: "Can't sign in to the Admin Center." },
  { id: "view", label: "View only", body: "Look at endpoints, users and reports. Change nothing." },
  { id: "help_desk", label: "Help desk", body: "Also Help Desk chat and remote help that the user agrees to." },
  { id: "endpoint_admin", label: "Endpoint admin", body: "Also manage one endpoint at a time and reset standard users' passwords." },
  { id: "full", label: "Full access", body: "Everything the account is allowed to do." },
];
export const rank = (l: Level) => LEVELS.findIndex((x) => x.id === l);
export const levelInfo = (l: Level) => LEVELS[rank(l)]!;

export interface AccessMachine { key: string; name: string; risk: Risk | null; why: string[] }
/** What a session comes down to, and what that comes from. */
export interface AccessDecision { level: Level; parts: { label: string; level: Level }[]; machine: AccessMachine }

export interface MachineRow extends AccessMachine {
  kind: "endpoint" | "server" | "replica" | "unidentified";
  detail: string;
  /** What an admin chose. Null: the default. */
  chosen: Level | null;
  level: Level;
  /** After its risk. */
  effective: Level;
  max: Level;
  risk_by_hand: boolean;
  accounts: Record<string, Level>;
  last_sign_in: { at: string; username: string } | null;
}
export interface AccessAccount { id: string; username: string; name: string; domain_admin: boolean; level: Level }
export interface ConditionalAccess {
  mode: "off" | "report" | "on";
  confirm_by: string | null;
  high_risk: Level;
  medium_risk: Level;
  machines: MachineRow[];
  accounts: AccessAccount[];
  current: { key: string; name: string; server: string; keeps_full: boolean; mfa: boolean; decision: AccessDecision };
}
export interface AccessSignIn { at: string; user_id: string; username: string; machine: string; machine_name: string; through: string; level: Level; blocked: string }
