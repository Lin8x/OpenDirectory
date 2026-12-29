/** Internet access for agents: the ways to reach this server from outside the local network. */
import type { Endpoint } from "./types";

export type WayKind = "port" | "cloudflare" | "tunnel" | "vpn";
export type WayState = "off" | "checking" | "working" | "failing";

export interface Check { name: string; ok: boolean | null; detail: string }
export interface Live { ok: boolean; checks: Check[]; checked_at: string; since: string }
export interface Way {
  kind: WayKind; enabled: boolean; url: string; agent_url: string;
  state: WayState;
  /** The latest check. The server repeats it every 30 seconds, or 10 while it fails. */
  live: Live | null;
  last_used: string | null;
  /** Endpoints whose last check-in came this way. */
  endpoints: number;
}

export interface GatewayView {
  enabled: boolean; port: number; public_url: string; status: string;
  cloudflare: { enabled: boolean; hostname: string; tunnel_id: string };
  relay_port: number; relay_status: string;
  vpn_detected: string | null; in_container: boolean;
  devices_with_certificates: number; endpoints: number;
  /** In the order agents try them. */
  ways: Way[];
  local_url: string; local_endpoints: number;
  role: "primary" | "replica";
  replicas: { name: string; online: boolean; addresses: string[] }[];
}

export const WAYS: Record<WayKind, { title: string; summary: string }> = {
  port: { title: "Port forwarding", summary: "Your router sends one port to this server." },
  cloudflare: { title: "Cloudflare Tunnel", summary: "No open port. Needs a domain on Cloudflare." },
  tunnel: { title: "Other tunnel or reverse proxy", summary: "Tailscale Funnel, ngrok, frp, Pangolin, Caddy or nginx." },
  vpn: { title: "VPN", summary: "Tailscale, WireGuard or ZeroTier on each device." },
};

export const STATE: Record<WayState, { label: string; tone: "neutral" | "good" | "bad" }> = {
  off: { label: "Off", tone: "neutral" },
  checking: { label: "Checking", tone: "neutral" },
  working: { label: "Working", tone: "good" },
  failing: { label: "Not working", tone: "bad" },
};

/** How an endpoint's last check-in reached the server. */
export const viaLabel = (via: string | undefined) => (via === "lan" ? "Local network" : WAYS[via as WayKind]?.title ?? "—");

const atLeast = (v: string, major: number, minor: number) => {
  const [a = 0, b = 0] = v.split(".").map(Number);
  return a > major || (a === major && b >= minor);
};

/** The other ways this endpoint can use when the one it's on stops working. */
export function backups(e: Endpoint, ways: Way[]): Way[] {
  return ways.filter((w) => w.enabled && w.kind !== e.connected_via && (w.kind === "port" || w.kind === "vpn" || atLeast(e.agent_version, 0, 26)));
}

export const isAddress = (v: string) => /^https:\/\/[A-Za-z0-9.\-:[\]]+$/.test(v.trim().replace(/\/+$/, ""));
