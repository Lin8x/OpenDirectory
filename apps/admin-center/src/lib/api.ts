// Transport to the Management Server. Inside the Admin Center desktop app,
// requests go through the Rust side (which handles TLS pinning and the
// embedded server). In a plain browser during development, they use fetch.

import { invoke } from "@tauri-apps/api/core";

export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
// In a browser the API is on the same origin (web mode, served by the
// Management Server). During development VITE_OD_SERVER points at the dev server.
const DEV_SERVER = (import.meta.env.VITE_OD_SERVER as string | undefined) ?? (import.meta.env.DEV ? "http://127.0.0.1:8080" : "");

export class ApiError extends Error {
  /** Machine-readable reason, e.g. "mfa_required". */
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

let token: string | null = localStorage.getItem("od.session");
let onUnauthorized: (() => void) | null = null;

export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem("od.session", t); else localStorage.removeItem("od.session");
}
export function getToken() { return token; }
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }
let onMfaEnrollment: (() => void) | null = null;
let onLimited: (() => void) | null = null;
/** Called when Conditional Access refused something on this machine. */
export function setLimitedHandler(fn: () => void) { onLimited = fn; }
export function setMfaEnrollmentHandler(fn: () => void) { onMfaEnrollment = fn; }

interface RawResponse { status: number; body: unknown }

async function send(method: string, path: string, body?: unknown): Promise<RawResponse> {
  if (isDesktop) {
    return invoke<RawResponse>("api_request", { method, path, body: body ?? null, token });
  }
  const res = await fetch(`${DEV_SERVER}/api/v1${path}`, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed: unknown = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed };
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: RawResponse;
  try {
    res = await send(method, path, body);
  } catch (e) {
    throw new ApiError(0, typeof e === "string" ? e : (e as Error).message || "Can't reach the Management Server");
  }
  if (res.status >= 200 && res.status < 300) return res.body as T;
  const msg = (res.body && typeof res.body === "object" && "error" in res.body) ? String((res.body as { error: unknown }).error) : `Request failed (${res.status})`;
  const code = (res.body && typeof res.body === "object" && "code" in res.body) ? String((res.body as { code: unknown }).code) : undefined;
  if (res.status === 401 && token) onUnauthorized?.();
  if (code === "mfa_enrollment_required") onMfaEnrollment?.();
  if (code === "machine_limited") onLimited?.();
  throw new ApiError(res.status, msg, code);
}

/** Base URL of the API for WebSockets in the browser. */
export function apiBase() { return DEV_SERVER || window.location.origin; }

export const get = <T,>(p: string) => api<T>("GET", p);
export const post = <T,>(p: string, b?: unknown) => api<T>("POST", p, b ?? {});
export const put = <T,>(p: string, b: unknown) => api<T>("PUT", p, b);
export const patch = <T,>(p: string, b: unknown) => api<T>("PATCH", p, b);
export const del = (p: string) => api<null>("DELETE", p);

// ---- Desktop-only connection management ----
export interface ConnectionState {
  /** "demo": the demo directory, with sample data, hosted on this computer. */
  mode: "local" | "remote" | "demo" | null;
  url: string | null;
  fingerprint: string | null;
  data_dir: string | null;
  endpoint_url: string | null;
  error: string | null;
}
export const desktop = {
  status: () => invoke<ConnectionState>("connection_status"),
  hostLocally: (listenPort: number) => invoke<ConnectionState>("host_locally", { listenPort }),
  connectRemote: (url: string, fingerprint: string) => invoke<ConnectionState>("connect_remote", { url, fingerprint }),
  disconnect: () => invoke<ConnectionState>("disconnect"),
  /** Open the demo directory (created with sample data the first time). */
  hostDemo: () => invoke<ConnectionState>("host_demo"),
  /** Erase the demo directory and create it again with fresh sample data. */
  resetDemo: () => invoke<ConnectionState>("reset_demo"),
  /** Domain Admins of the directory hosted on this computer ("Forgot password?"). */
  recoveryAccounts: () => invoke<{ username: string; display_name: string; enabled: boolean }[]>("recovery_accounts"),
  /** Break-glass reset; the OS shows its own administrator prompt first. */
  recoveryReset: (username: string, password: string) => invoke<void>("recovery_reset", { username, password }),
  /** Factory reset of the hosted directory; the OS shows its administrator prompt first. */
  factoryReset: (ticket: string) => invoke<ConnectionState>("factory_reset", { ticket }),
};

/** Saves binary data given as base64 (e.g. a backup file). Same locations as saveExport. */
export async function saveBinary(fileName: string, base64: string): Promise<string | null> {
  if (isDesktop) return invoke<string>("save_export", { fileName, contents: base64, base64: true });
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bin], { type: "application/octet-stream" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}

/** Saves a text export. Desktop: Downloads folder (returns the path). Browser: a normal download. */
export async function saveExport(fileName: string, contents: string): Promise<string | null> {
  if (isDesktop) return invoke<string>("save_export", { fileName, contents });
  const url = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}
