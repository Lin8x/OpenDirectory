// Open remote sessions. Each one is a tab next to the Admin Center (the
// session tab bar), so a technician can work on several endpoints and come
// back to the Admin Center without ending them. Sessions live only in this
// window; closing a tab ends its session.
import { createContext, useContext } from "react";
import type { Endpoint } from "./types";

export type SessionKind = "live" | "observe" | "bg" | "shell";
export type Protocol = "stream" | "rdp" | "vnc";

export const PRESETS = {
  balanced: { label: "Balanced: 1080p, 60 fps, 15 Mbit/s", short: "Balanced", fps: 60, bitrate_kbps: 15000, max_height: 1080 },
  speed: { label: "Fast network not needed: 720p, 60 fps, 6 Mbit/s", short: "Low bandwidth", fps: 60, bitrate_kbps: 6000, max_height: 720 },
  quality: { label: "Best quality: native resolution, 60 fps, 30 Mbit/s", short: "Best quality", fps: 60, bitrate_kbps: 30000, max_height: 0 },
  smooth: { label: "Competitive games: native, 120 fps, 40 Mbit/s", short: "Games, 120 fps", fps: 120, bitrate_kbps: 40000, max_height: 0 },
  office: { label: "Office work, low bandwidth: 1080p, 30 fps, 4 Mbit/s", short: "Office work", fps: 30, bitrate_kbps: 4000, max_height: 1080 },
} as const;
export type Preset = keyof typeof PRESETS;

/** Screen choice sent to the agent: -1 all screens, -2 the main screen, or a screen's index. */
export const ALL_SCREENS = -1;
export const MAIN_SCREEN = -2;

export interface ConnectOptions {
  proto: Protocol;
  preset: Preset;
  encoder: string;
  monitor: number;
  viewOnly: boolean;
  rdp?: { username: string; password: string; domain: string };
  background?: { run_as: string; desktop: string; width: number; height: number };
}

export interface RemoteSession {
  id: string;
  kind: SessionKind;
  endpoint: Endpoint;
  opts?: ConnectOptions;
  openedAt: number;
}

export interface SessionsCtx {
  sessions: RemoteSession[];
  /** The tab in front; null is the Admin Center. */
  view: string | null;
  show: (id: string | null) => void;
  close: (id: string) => void;
  /** Ask how to connect (desktop kinds), or open a shell tab straight away. */
  connect: (e: Endpoint, kind: SessionKind) => void;
  /** Open a tab for a session that's ready to start. */
  open: (e: Endpoint, kind: SessionKind, opts?: ConnectOptions) => void;
}

export const SessionsContext = createContext<SessionsCtx | null>(null);

/** Remote sessions, or null outside the signed-in app (e.g. tests). */
export function useRemoteSessions() {
  return useContext(SessionsContext);
}

/** Per-technician limit on open sessions (as in the mockup). */
export const SESSION_LIMIT = 10;

export const KIND_LABEL: Record<SessionKind, string> = {
  live: "Live session",
  observe: "Observe screen",
  bg: "Background session",
  shell: "Remote shell",
};

/** Whether the agent is at least this version (x.y.z). */
export function agentAtLeast(have: string, want: string) {
  const p = (v: string) => v.split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const [a, b] = [p(have), p(want)];
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}
/** The first agent with the built-in VNC server and the screen picker. */
export const VNC_BUILTIN_MIN_AGENT = "0.22.0";
