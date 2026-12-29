/** Internet access for agents: the ways to reach this server from outside the local network. */
export type WayKind = "port" | "cloudflare" | "tunnel" | "vpn";

export interface Way { kind: WayKind; enabled: boolean; url: string; agent_url: string }

export interface GatewayView {
  enabled: boolean; port: number; public_url: string; status: string;
  cloudflare: { enabled: boolean; hostname: string; tunnel_id: string };
  relay_port: number; relay_status: string;
  vpn_detected: string | null; in_container: boolean;
  devices_with_certificates: number; endpoints: number;
  /** In the order agents try them. */
  ways: Way[];
}

export interface Check { name: string; ok: boolean | null; detail: string }

export const WAYS: Record<WayKind, { title: string; summary: string }> = {
  port: { title: "Port forwarding", summary: "Your router sends one port to this server." },
  cloudflare: { title: "Cloudflare Tunnel", summary: "No open port. Needs a domain on Cloudflare." },
  tunnel: { title: "Other tunnel or reverse proxy", summary: "Tailscale Funnel, ngrok, frp, Pangolin, Caddy or nginx." },
  vpn: { title: "VPN", summary: "Tailscale, WireGuard or ZeroTier on each device." },
};

/** How an endpoint's last check-in reached the server. */
export const viaLabel = (via: string | undefined) => (via === "lan" ? "Local network" : WAYS[via as WayKind]?.title ?? "—");

export const isAddress = (v: string) => /^https:\/\/[A-Za-z0-9.\-:[\]]+$/.test(v.trim().replace(/\/+$/, ""));
