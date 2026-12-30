import { useEffect, useRef, useState } from "react";
import { MfaCard } from "../components/Mfa";
import { post, put, saveBinary, setToken } from "../lib/api";
import { useQuery } from "../lib/hooks";
import type { OrgUnit } from "../lib/types";
import { useBranding, type Branding } from "../lib/branding";
import { CheckCircle2, Circle, CircleDot, RefreshCw, Server, ArrowUpCircle, Globe, Info, KeyRound, Link2, MonitorUp, Palette, Power, RotateCcw, SlidersHorizontal, Stamp, ToggleRight } from "lucide-react";
import { autostartEnabled, setAutostart } from "../lib/autostart";
import { friendlyUpdateError, useUpdates } from "../lib/updates";
import { useNavigate } from "react-router-dom";
import { ago } from "../lib/format";
import { STATE, WAYS, type GatewayView } from "../lib/internetAccess";
import { desktop, isDesktop } from "../lib/api";
import { useLearnMode, useSession } from "../lib/session";
import { APP_ICONS, iconNote, iconUrl } from "../lib/appIcon";
import { SERVER_MODE, useFeatures } from "../lib/features";
import { EndpointNotificationsCard } from "../components/EndpointNotifications";
import { EndpointProtectionCard } from "../components/EndpointProtection";
import { Badge, Button, Callout, Card, CodeBlock, Dialog, Explain, Field, Input, PageHeader, Select, Switch, useToast } from "../components/ui";
import { SETTING_COLOR } from "../lib/sections";

export default function Settings() {
  const { me, connection, setConnection } = useSession();
  const { learn, setLearn, ui, setUi } = useLearnMode();
  const s = me?.server;
  const gateway = useQuery<GatewayView>("/internet-gateway");
  const vpn = gateway.data?.ways.find((w) => w.kind === "vpn" && w.enabled)?.url;
  const [overVpn, setOverVpn] = useState(false);
  const address = (overVpn && vpn) || (s?.endpoint_url ?? "");
  return (
    <>
      <PageHeader title="Server & connection" guide="05-gateway-and-updates" subtitle="Details other admins and endpoints need to reach this Management Server, and your Admin Center preferences." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card icon={<Server />} color={SETTING_COLOR.server} title="Management Server">
          <dl className="space-y-3 text-sm">
            <Row k="Organization" v={me?.organization} />
            <Row k="Domain" v={me?.domain} />
            <Row k="Version" v={s?.version} />
            <Row k="Data directory" v={<span className="selectable font-mono text-xs">{s?.data_dir}</span>} />
            <Row k="Hosted" v={connection?.mode === "local" ? "On this computer" : connection?.mode === "remote" ? "Remote server" : "Development server"} />
          </dl>
          {isDesktop && <Button className="mt-4" onClick={async () => setConnection(await desktop.disconnect())}>Disconnect / change server</Button>}
        </Card>
        <Card icon={<Link2 />} color={SETTING_COLOR.server} title="Connect another Admin Center or od CLI">
          <div className="space-y-3">
            {vpn && <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-3">Connect over</span>
              <Button size="sm" variant={overVpn ? "ghost" : "primary"} aria-pressed={!overVpn} onClick={() => setOverVpn(false)}>Local network</Button>
              <Button size="sm" variant={overVpn ? "primary" : "ghost"} aria-pressed={overVpn} onClick={() => setOverVpn(true)}>VPN</Button>
            </div>}
            <CodeBlock label="Server address" code={address} />
            <CodeBlock label="Web console (open in any browser)" code={`${address}/`} />
            {s?.tls_fingerprint && <CodeBlock label="TLS fingerprint" code={s.tls_fingerprint} />}
            <CodeBlock label="od CLI (odctl in the Linux packages)" code={`od login --server ${address} ${s?.tls_fingerprint ? `--fingerprint ${s.tls_fingerprint} ` : ""}--username ${me?.user.username}`} />
            <p className="text-sm text-ink-3">{overVpn ? "The other computer needs the same VPN connected." : "The other computer must be on the local network. From outside it, use a VPN; the Admin Center isn't served over the internet."}</p>
            <Explain term="fingerprint" />
          </div>
        </Card>
        <MfaCard />
        <Card icon={<SlidersHorizontal />} color={SETTING_COLOR.updates} title="Preferences">
          <div className="space-y-4">
            <Switch checked={learn} onChange={setLearn} label="Learn mode: show explanations throughout the app" />
            <Field label="Interface" hint="Classic mimics the console layout of Active Directory Users and Computers and Group Policy Management: a tree, a details list, right-click menus and property sheets.">
              <Select value={ui} onChange={(e) => setUi(e.target.value as "modern" | "classic")} className="w-48">
                <option value="modern">Modern</option><option value="classic">Classic (console)</option>
              </Select>
            </Field>
          </div>
        </Card>
        <AppearanceCard />
        <BrandingCard />
        <UpdatesCard />
        <ServerUpdatesCard />
        <SsoCard />
        <FeaturesCard />
        <RemoteAccessCard />
        <EndpointNotificationsCard />
        <EndpointProtectionCard />
        <AgentUpdatesCard />
        <InternetAccessCard />
        <StartupCard hosting={connection?.mode === "local"} />
      </div>
      <div className="mt-5"><ResetCard hosting={isDesktop && connection?.mode === "local"} /></div>
    </>
  );
}

function AppearanceCard() {
  const { theme, setTheme, appIcon, setAppIcon } = useLearnMode();
  return (
    <Card icon={<Palette />} color={SETTING_COLOR.appearance} title="Appearance" subtitle="How the Admin Center looks on this device">
      <div className="space-y-4">
        <Field label="Theme">
          <Select value={theme} onChange={(e) => setTheme(e.target.value as "light" | "dark" | "system")} className="w-48">
            <option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option>
          </Select>
        </Field>
        <div role="group" aria-labelledby="app-icon-label">
          <div id="app-icon-label" className="mb-1.5 text-xs font-medium text-ink-2">App icon</div>
          <div className="grid grid-cols-4 gap-1">
            {APP_ICONS.map(([id, name]) => (
              <button key={id} type="button" aria-pressed={appIcon === id} onClick={() => setAppIcon(id)}
                className={`flex flex-col items-center gap-1.5 rounded-xl px-1 pb-2 pt-3 text-xs hover:bg-fill ${appIcon === id ? "bg-accent-soft font-semibold ring-2 ring-accent" : ""}`}>
                <img src={iconUrl(id)} className="size-14 drop-shadow" alt="" />{name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-3">{iconNote()}</p>
        </div>
      </div>
    </Card>
  );
}

function BrandingCard() {
  const { brand, reload, preview } = useBranding();
  const toast = useToast();
  const [b, setB] = useState<Branding>(brand);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setB(brand), [brand.logo, brand.accent, brand.product_name, brand.support_contact]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => preview(null), [preview]);
  const change = (n: Branding) => { setB(n); preview(n); };
  return (
    <Card icon={<Stamp />} color={SETTING_COLOR.appearance} title="Branding" subtitle="Your logo, color and name across the Admin Center and its sign-in screen">
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="grid size-16 place-items-center rounded-xl border border-line bg-panel-2"><img src={b.logo || "/logo.svg"} className="max-h-12 max-w-12 object-contain" alt="Logo preview" /></div>
          <div className="flex flex-wrap gap-2">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0]; if (!f) return;
              if (f.size > 512 * 1024) { toast("bad", "Logos are limited to 512 KB"); return; }
              const r = new FileReader(); r.onload = () => change({ ...b, logo: String(r.result) }); r.readAsDataURL(f);
            }} />
            <Button size="sm" onClick={() => file.current?.click()}>Upload logo</Button>
            {b.logo && <Button size="sm" variant="ghost" onClick={() => change({ ...b, logo: "" })}>Use default</Button>}
          </div>
        </div>
        <p className="text-xs text-ink-3">PNG, JPEG, WebP or SVG up to 512 KB. A square logo on a transparent background looks best.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Accent color">
            <div className="flex items-center gap-2">
              <input type="color" value={b.accent || "#3a63f3"} onChange={(e) => change({ ...b, accent: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-line bg-panel" aria-label="Accent color" />
              <Input value={b.accent} placeholder="#3a63f3" onChange={(e) => change({ ...b, accent: e.target.value })} className="font-mono" />
            </div>
          </Field>
          <Field label="Product name" hint="Shown instead of “Admin Center”"><Input value={b.product_name} placeholder="Contoso IT" onChange={(e) => change({ ...b, product_name: e.target.value })} /></Field>
        </div>
        <Field label="Support contact" hint="Shown on the sign-in screen, e.g. an email or phone number"><Input value={b.support_contact} placeholder="it-help@contoso.com" onChange={(e) => change({ ...b, support_contact: e.target.value })} /></Field>
        <div className="flex gap-2">
          <Button variant="primary" loading={busy} onClick={async () => {
            setBusy(true);
            try { await put("/branding", b); preview(null); reload(); toast("good", "Branding saved"); } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
          }}>Save branding</Button>
          <Button variant="ghost" onClick={() => { preview(null); setB(brand); }}>Reset</Button>
        </div>
      </div>
    </Card>
  );
}

function StartupCard({ hosting }: { hosting: boolean }) {
  const [on, setOn] = useState<boolean | null>(null);
  const toast = useToast();
  useEffect(() => { void autostartEnabled().then(setOn); }, []);
  if (!isDesktop) return null;
  return (
    <Card icon={<Power />} color={SETTING_COLOR.updates} title="Startup">
      <div className="space-y-3">
        <Switch checked={!!on} disabled={on === null} onChange={async (v) => {
          try { await setAutostart(v); setOn(v); toast("good", v ? "The Admin Center will start when you sign in" : "Launch at startup turned off"); } catch (e) { toast("bad", String(e)); }
        }} label="Launch the Admin Center at startup (in the tray)" />
        {hosting && !on && <p className="text-xs text-warn">This computer hosts the directory. Without launch at startup, endpoints can't check in after a restart until someone opens the app.</p>}
        <p className="text-xs text-ink-3">On a server that runs with nobody signed in, install the Management Server as a system service instead:</p>
        <CodeBlock code="sudo opendirectory-server install-service" />
        <p className="text-xs text-ink-3">Windows: run <code className="font-mono">opendirectory-server.exe install-service</code> from an elevated prompt. Then create the domain with <code className="font-mono">od init</code> or connect this Admin Center to it.</p>
      </div>
    </Card>
  );
}

function UpdatesCard() {
  const u = useUpdates();
  const toast = useToast();
  if (!u.supported) return null;
  const line =
    u.status === "checking" ? "Checking…" :
    u.status === "up-to-date" ? `You're up to date (v${u.currentVersion}).` :
    u.status === "available" ? `Version ${u.available?.version} is available.` :
    u.status === "downloading" ? "Downloading the update…" :
    u.status === "error" ? friendlyUpdateError(u.error) : null;
  const diagnostics = () => {
    const text = [
      `OpenDirectory Admin Center ${u.currentVersion ?? "?"}`,
      `Installed with: ${u.install?.label ?? "?"} (${u.install?.method ?? "?"})`,
      `Platform: ${navigator.platform}`,
      `Update channel: ${u.channel}, checks: ${u.interval}, mode: ${u.mode}`,
      `Last update check: ${u.lastChecked ? new Date(u.lastChecked).toISOString() : "never"}`,
      `Update status: ${u.status}${u.error ? ` (${u.error})` : ""}`,
      `Update key: ${u.install?.update_key_id ?? "?"}`,
    ].join("\n");
    void navigator.clipboard.writeText(text).then(() => toast("good", "Copied diagnostics. They leave out names, addresses and secrets."));
  };
  return (
    <Card icon={<Info />} color={SETTING_COLOR.updates} title="About and updates">
      <div className="space-y-4">
        <dl className="space-y-3 text-sm">
          <Row k="Admin Center version" v={u.currentVersion} />
          <Row k="Installed with" v={u.install?.label} />
          <Row k="Status" v={u.status === "up-to-date" ? <span className="text-good">Up to date</span> : u.status === "available" ? <span className="text-accent">Update available: {u.available?.version}</span> : u.status === "error" ? <span className="text-warn">Unknown</span> : u.status === "checking" ? "Checking…" : "Not checked yet"} />
          <Row k="Last checked" v={u.lastChecked ? ago(new Date(u.lastChecked).toISOString()) : "Never"} />
        </dl>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Check for updates">
            <Select value={u.interval} onChange={(e) => u.setInterval(e.target.value as typeof u.interval)}>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
              <option value="manual">Only when I click Check</option>
            </Select>
          </Field>
          <Field label="When an update is found">
            <Select value={u.mode} onChange={(e) => u.setMode(e.target.value as typeof u.mode)}>
              <option value="notify">Tell me</option>
              <option value="download">Download it, then ask before installing</option>
            </Select>
          </Field>
          <Field label="Channel">
            <Select value={u.channel} onChange={(e) => u.setChannel(e.target.value as typeof u.channel)}>
              <option value="stable">Stable</option>
              <option value="beta">Beta (earlier, less tested)</option>
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {u.status === "available" ? (
            <Button variant="primary" onClick={u.openPrompt}>Update now to {u.available?.version}</Button>
          ) : (
            <Button icon={<RefreshCw className="size-4" />} loading={u.status === "checking"} onClick={u.checkNow}>Check for updates</Button>
          )}
          <Button variant="ghost" onClick={diagnostics}>Copy diagnostics</Button>
          {line && <span className="text-sm text-ink-3">{line}</span>}
        </div>
        {u.available?.notes && (
          <details className="text-sm"><summary className="cursor-pointer text-ink-2">Release notes for {u.available.version}</summary>
            <div className="selectable mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-panel-2 p-3 text-xs text-ink-2">{u.available.notes}</div>
          </details>
        )}
        {u.install && (
          <div className="space-y-2 rounded-lg border border-line p-3 text-xs text-ink-3">
            <p><b className="text-ink-2">How updates install here.</b> {u.install.how}</p>
            {u.install.command && <CodeBlock label="Or run it yourself" code={u.install.command} />}
          </div>
        )}
        <div className="space-y-1 rounded-lg border border-line p-3 text-xs">
          <p className="font-medium text-ink-2">Verification</p>
          <p className="text-good">Updates are installed only after their signature matches the official OpenDirectory update key ({u.install?.update_key_id}){u.lastVerified ? `; last verified ${ago(new Date(u.lastVerified).toISOString())}` : ""}.</p>
          <p className="text-ink-3">Release key fingerprint (for checking downloads yourself): <span className="selectable font-mono">{u.install?.release_key_fingerprint}</span>. See docs/verify.md.</p>
          {u.install && !u.install.os_code_signed && <p className="text-warn">This build isn't code-signed by Apple or Microsoft yet, so the first launch shows a security prompt. The checks above still apply.</p>}
        </div>
      </div>
    </Card>
  );
}

interface ServerUpdates {
  current: string;
  latest: { version: string; notes?: string | null; date?: string | null } | null;
  checked_at: string | null;
  error: string | null;
  installing: string | null;
  deployment: { kind: string; label: string; how: string; command: string | null; can_install: boolean };
  settings: { auto_check: boolean; channel: "stable" | "beta" };
  update_key_id: string;
  release_key_fingerprint: string;
}

/** Updates for the Management Server itself (Docker, package, service or binary). */
function ServerUpdatesCard() {
  const toast = useToast();
  const q = useQuery<ServerUpdates>("/server/updates", { poll: 15000 });
  const [busy, setBusy] = useState<"check" | "install" | null>(null);
  const d = q.data;
  if (!d || d.deployment.kind === "desktop") return null;
  const save = async (settings: ServerUpdates["settings"]) => {
    try { await put("/server/updates/settings", settings); q.reload(); } catch (e) { toast("bad", String(e)); }
  };
  const check = async () => {
    setBusy("check");
    try { const r = await post<ServerUpdates>("/server/updates/check", {}); q.reload(); toast("good", r.latest ? `Management Server ${r.latest.version} is available.` : `The Management Server is up to date (v${r.current}).`); }
    catch (e) { toast("bad", String(e)); } finally { setBusy(null); }
  };
  const install = async () => {
    setBusy("install");
    try { await post("/server/updates/install", {}); toast("good", "Updating the Management Server. It restarts in a moment, and this page reconnects on its own."); q.reload(); }
    catch (e) { toast("bad", String(e)); } finally { setBusy(null); }
  };
  return (
    <Card icon={<ArrowUpCircle />} color={SETTING_COLOR.updates} title="Management Server updates">
      <div className="space-y-4">
        <dl className="space-y-3 text-sm">
          <Row k="Server version" v={d.current} />
          <Row k="Runs as" v={d.deployment.label} />
          <Row k="Status" v={d.installing ? `Installing ${d.installing}…` : d.latest ? <span className="text-accent">Update available: {d.latest.version}</span> : d.checked_at ? <span className="text-good">Up to date</span> : "Not checked yet"} />
          <Row k="Last checked" v={d.checked_at ? ago(d.checked_at) : "Never"} />
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          <Switch checked={d.settings.auto_check} onChange={(v) => save({ ...d.settings, auto_check: v })} label="Check for updates every day" />
          <Field label="Channel">
            <Select value={d.settings.channel} onChange={(e) => save({ ...d.settings, channel: e.target.value as "stable" | "beta" })}>
              <option value="stable">Stable</option>
              <option value="beta">Beta</option>
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {d.latest && d.deployment.can_install ? (
            <Button variant="primary" loading={busy === "install" || !!d.installing} onClick={install}>Update now to {d.latest.version}</Button>
          ) : (
            <Button icon={<RefreshCw className="size-4" />} loading={busy === "check"} onClick={check}>Check for updates</Button>
          )}
        </div>
        {d.latest?.notes && (
          <details className="text-sm"><summary className="cursor-pointer text-ink-2">Release notes for {d.latest.version}</summary>
            <div className="selectable mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-panel-2 p-3 text-xs text-ink-2">{d.latest.notes}</div>
          </details>
        )}
        <p className="text-xs text-ink-3">{d.deployment.how}</p>
        {d.deployment.command && <CodeBlock label={d.deployment.can_install ? "Or run it yourself" : "Run this to update"} code={d.deployment.command} />}
        {d.error && <p className="text-xs text-warn">{friendlyUpdateError(d.error)}</p>}
        <p className="text-xs text-ink-3">Downloads are installed only after their signature matches the official OpenDirectory key ({d.update_key_id}). The directory database is saved first and put back automatically if the new version can't upgrade it.</p>
      </div>
    </Card>
  );
}

interface SsoSettings { enabled: boolean; issuer: string; client_id: string; has_client_secret: boolean; button_label: string; username_claim: string; redirect_uri: string }

/** Optional OpenID Connect single sign-on for the web console. */
/** Choices for how long a remote session may run, in minutes (0 = no limit). */
export const SESSION_LIMITS: [number, string][] = [[30, "30 minutes"], [60, "1 hour"], [120, "2 hours (default)"], [240, "4 hours"], [480, "8 hours"], [0, "No limit"]];

function FeaturesCard() {
  const toast = useToast();
  const { features, serverMode, save } = useFeatures();
  const [busy, setBusy] = useState(false);
  const apply = async (f: typeof features, msg: string) => {
    setBusy(true);
    try { await save(f); toast("good", msg); } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card icon={<ToggleRight />} color={SETTING_COLOR.features} title="Features" subtitle="Turn off tools this server doesn't need. They're hidden for every admin; their data is kept and comes back when you turn them on.">
      <div id="features" className="space-y-3">
        <Switch checked={serverMode} disabled={busy} label="Server mode: only the directory and the services this server runs"
          onChange={(v) => void apply(v ? SERVER_MODE : { ...features, helpdesk: true }, v ? "Server mode is on. The help desk is hidden; its tickets are kept." : "Server mode is off.")} />
        <Switch checked={features.helpdesk} disabled={busy} label="Help desk tickets and chat"
          onChange={(v) => void apply({ ...features, helpdesk: v }, v ? "Help desk is on." : "Help desk is hidden. Its tickets are kept.")} />
        <p className="text-xs text-ink-3">Whether endpoints show the Contact IT shortcut is still set by the Help desk chat GPO setting. Users, groups, OUs, Group Policy, endpoints, Network Services, replication and backups are always on.</p>
      </div>
    </Card>
  );
}

function RemoteAccessCard() {
  const toast = useToast();
  const q = useQuery<{ session_max_minutes: number }>("/remote/settings");
  const [busy, setBusy] = useState(false);
  if (!q.data) return null;
  const cur = q.data.session_max_minutes;
  const opts = SESSION_LIMITS.some(([m]) => m === cur) ? SESSION_LIMITS : [...SESSION_LIMITS, [cur, `${cur} minutes`] as [number, string]];
  const save = async (m: number) => {
    setBusy(true);
    try { await put("/remote/settings", { session_max_minutes: m }); q.setData({ session_max_minutes: m }); toast("good", m ? `Remote sessions now end after ${opts.find(([x]) => x === m)?.[1].replace(" (default)", "")}.` : "Remote sessions no longer end on their own."); }
    catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card icon={<MonitorUp />} color={SETTING_COLOR.remoteAccess} title="Remote access" subtitle="Applies to remote desktop, remote shell and port tunnels">
      <Field label="End remote sessions automatically after" hint="Protects against sessions left open by mistake. The technician sees a warning 5 minutes before, and the end is recorded in the Audit Log. Reconnecting starts a new session.">
        <Select value={cur} disabled={busy} onChange={(e) => void save(Number(e.target.value))} className="w-56">
          {opts.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
        </Select>
      </Field>
    </Card>
  );
}

function SsoCard() {
  const toast = useToast();
  const q = useQuery<SsoSettings>("/sso/oidc");
  const [form, setForm] = useState<SsoSettings | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) setForm(q.data); }, [q.data]);
  if (!form) return null;
  const set = (k: keyof SsoSettings, v: string | boolean) => setForm({ ...form, [k]: v });
  const save = async () => {
    setBusy(true);
    try { await put("/sso/oidc", { ...form, client_secret: secret || null }); setSecret(""); q.reload(); toast("good", form.enabled ? "Single sign-on is on." : "Single sign-on is off."); }
    catch (e) { toast("bad", String(e)); } finally { setBusy(false); }
  };
  return (
    <Card icon={<KeyRound />} color={SETTING_COLOR.security} title="Single sign-on (OpenID Connect)" subtitle="Optional. Lets admins sign in to the web console with Microsoft Entra ID, Google, Okta, Keycloak, Authentik or another OpenID Connect provider.">
      <div className="space-y-3">
        <Switch checked={form.enabled} onChange={(v) => set("enabled", v)} label="Offer single sign-on on the web console's sign-in page" />
        <Field label="Issuer URL" hint="For Entra ID: https://login.microsoftonline.com/<tenant ID>/v2.0"><Input value={form.issuer} onChange={(e) => set("issuer", e.target.value)} placeholder="https://idp.example.com" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Client ID"><Input value={form.client_id} onChange={(e) => set("client_id", e.target.value)} /></Field>
          <Field label="Client secret" hint={form.has_client_secret ? "Saved. Leave empty to keep it." : "Leave empty for public clients."}><Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Button text"><Input value={form.button_label} onChange={(e) => set("button_label", e.target.value)} placeholder="Sign in with single sign-on" /></Field>
          <Field label="Match accounts by">
            <Select value={form.username_claim} onChange={(e) => set("username_claim", e.target.value)}>
              <option value="preferred_username">preferred_username</option><option value="email">email</option><option value="upn">upn</option><option value="sub">sub</option>
            </Select>
          </Field>
        </div>
        <CodeBlock label="Redirect URI to register with your provider" code={form.redirect_uri} />
        <p className="text-xs text-ink-3">Accounts aren't created from single sign-on: the name or email from the provider must match an existing OpenDirectory account. Disabled accounts, access policies and the two-factor policy still apply. Set OD_PUBLIC_URL if the console is reached through a reverse proxy, so the redirect URI uses that address.</p>
        <Button variant="primary" loading={busy} onClick={save}>Save</Button>
      </div>
    </Card>
  );
}

/** Admin Center preferences kept in this browser/app (not the session). */
function clearLocalPreferences() {
  for (const k of Object.keys(localStorage)) if (k.startsWith("od.") && k !== "od.session") localStorage.removeItem(k);
}

/** Password again plus the domain typed out, shared by both resets. */
function ConfirmFields({ domain, pw, setPw, typed, setTyped }: { domain: string; pw: string; setPw: (v: string) => void; typed: string; setTyped: (v: string) => void }) {
  return (
    <>
      <Field label="Your password" hint="Confirms it's you."><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
      <Field label={`Type ${domain} to confirm`}><Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={domain} autoComplete="off" /></Field>
    </>
  );
}

function ResetCard({ hosting }: { hosting: boolean }) {
  const [open, setOpen] = useState<"settings" | "factory" | null>(null);
  return (
    <Card icon={<RotateCcw />} color={SETTING_COLOR.updates} title="Reset" subtitle="Start over without reinstalling">
      <div className="space-y-4 text-sm">
        <div className="flex items-start justify-between gap-4">
          <div><b>Reset settings to defaults</b><p className="text-ink-3">Restores server settings and this app's preferences. Users, groups, OUs, computers, GPOs, scripts and certificates are kept.</p></div>
          <Button onClick={() => setOpen("settings")}>Reset settings…</Button>
        </div>
        <div className="flex items-start justify-between gap-4 border-t border-line pt-4">
          <div><b>Factory reset</b><p className="text-ink-3">Erases everything: the directory, GPOs, enrolled endpoints, keys, certificates and the audit log, then opens the setup wizard.</p></div>
          <Button variant="danger" onClick={() => setOpen("factory")}>Factory reset…</Button>
        </div>
      </div>
      {open === "settings" && <ResetSettingsDialog onClose={() => setOpen(null)} />}
      {open === "factory" && <FactoryResetDialog hosting={hosting} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function ResetSettingsDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const { data } = useQuery<{ domain: string; reset: string[] }>("/maintenance/reset-settings");
  const [prefs, setPrefs] = useState(true);
  const [pw, setPw] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const domain = data?.domain ?? "";
  return (
    <Dialog open onClose={onClose} title="Reset settings to defaults"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} disabled={!pw || typed.trim().toLowerCase() !== domain} onClick={async () => {
        setBusy(true); setErr(null);
        try {
          await post("/maintenance/reset-settings", { password: pw, confirm: typed });
          if (prefs) { clearLocalPreferences(); window.location.reload(); return; }
          toast("good", "Settings were reset to their defaults."); onClose();
        } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Reset settings</Button></>}>
      <p className="text-sm">These go back to their defaults. The directory itself is kept.</p>
      <ul className="list-disc pl-5 text-sm text-ink-2">{data?.reset.map((r) => <li key={r}>{r}</li>)}</ul>
      <Callout tone="warn">All backup jobs (server and endpoints) and integrations are deleted, with the credentials saved in them. Backup repositories and restore points stay. Network services (DNS, DHCP, RADIUS, LDAP) turn off.</Callout>
      <Switch checked={prefs} onChange={setPrefs} label="Also reset this Admin Center's preferences (theme, layout, Learn mode)" />
      <ConfirmFields domain={domain} pw={pw} setPw={setPw} typed={typed} setTyped={setTyped} />
      {err && <Callout tone="warn">{err}</Callout>}
    </Dialog>
  );
}

function FactoryResetDialog({ hosting, onClose }: { hosting: boolean; onClose: () => void }) {
  const { me } = useSession();
  const domain = me?.domain ?? "";
  const [step, setStep] = useState<"backup" | "confirm">("backup");
  const [pass, setPass] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!hosting) {
    return (
      <Dialog open onClose={onClose} title="Factory reset" footer={<Button onClick={onClose}>Close</Button>}>
        <p className="text-sm">A factory reset erases the server's data, so it can only be done on the Management Server host itself, not over the network. Stop the server, then run this as root (Administrator on Windows):</p>
        <CodeBlock label="On the server host" code={"sudo systemctl stop opendirectory-server\nsudo opendirectory-server factory-reset\nsudo systemctl start opendirectory-server"} />
        <p className="text-sm text-ink-3">Make a backup first in Replication &amp; Failover, Server Backup, if you might need anything.</p>
      </Dialog>
    );
  }
  return (
    <Dialog open onClose={onClose} title="Factory reset"
      footer={step === "backup" ? (
        <><Button onClick={onClose}>Cancel</Button><Button onClick={() => setStep("confirm")}>{saved ? "Next" : "Skip backup"}</Button></>
      ) : (
        <><Button onClick={() => setStep("backup")}>Back</Button><Button variant="danger" loading={busy} disabled={!pw || typed.trim().toLowerCase() !== domain} onClick={async () => {
          setBusy(true); setErr(null);
          try {
            const t = await post<{ ticket: string }>("/maintenance/factory-reset", { password: pw, confirm: typed });
            await desktop.factoryReset(t.ticket);
            setToken(null); clearLocalPreferences(); window.location.reload();
          } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
        }}>Erase everything</Button></>
      )}>
      {step === "backup" ? (
        <>
          <p className="text-sm"><b>Step 1 of 2: back up first.</b> A backup is the only way to get this directory back after the reset.</p>
          <Field label="Backup passphrase" hint="Encrypts the backup file. Leave empty for an unencrypted backup."><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></Field>
          <Button loading={busy} onClick={async () => {
            setBusy(true); setErr(null);
            try {
              const r = await post<{ file_name: string; data: string }>("/backups/download", { passphrase: pass || null });
              setSaved((await saveBinary(r.file_name, r.data)) ?? r.file_name);
            } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          }}>Download backup</Button>
          {saved && <Callout tone="good">Saved to {saved}</Callout>}
          {err && <Callout tone="warn">{err}</Callout>}
        </>
      ) : (
        <>
          <p className="text-sm"><b>Step 2 of 2.</b> This erases {domain}: users, groups, OUs, GPOs, enrolled endpoints, scripts, keys, certificates and the audit log. Enrolled endpoints stop being managed. Afterwards the setup wizard opens.</p>
          <ConfirmFields domain={domain} pw={pw} setPw={setPw} typed={typed} setTyped={setTyped} />
          <Callout>Your computer will then ask for its administrator password in its own window. OpenDirectory never sees that password.</Callout>
          {err && <Callout tone="warn">{err}</Callout>}
        </>
      )}
    </Dialog>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><dt className="shrink-0 text-ink-3">{k}</dt><dd className="min-w-0 break-all text-right">{v ?? "—"}</dd></div>;
}

interface AgentUpdateStatus {
  policy: UpdatePolicy;
  version: string;
  builds: { platform: string; cached: boolean; size?: number }[];
  versions: [string, number][];
  outdated: number;
  manual: number;
  rollout: Rollout | null;
}
interface UpdatePolicy { mode: "off" | "pilot" | "staged" | "all"; pilot_ou_ids: string[]; wait_hours: number; stop_on_failure: boolean }
interface Rollout {
  version: string;
  stage: number;
  since: string;
  paused: { at: string; reason: string } | null;
  next_at: string | null;
  stages: { total: number; updated: number; failed: number }[];
  failures: { id: string; hostname: string; reason: string }[];
}
const ROLLOUT: { id: UpdatePolicy["mode"]; label: string; body: string }[] = [
  { id: "all", label: "As fast as possible", body: "Every endpoint updates at its next check-in." },
  { id: "staged", label: "In stages", body: "A few endpoints first, then more, then everyone." },
  { id: "pilot", label: "Pilot OUs only", body: "Everyone else waits until you change this." },
  { id: "off", label: "Off", body: "You update agents yourself." },
];

/** How far the new agent is, while it rolls out in stages. */
function RolloutProgress({ r, pilots, reload }: { r: Rollout; pilots: string; reload: () => void }) {
  const toast = useToast();
  const nav = useNavigate();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const sum = (k: "total" | "updated" | "failed") => r.stages.reduce((n, s) => n + s[k], 0);
  const act = async (action: "pause" | "resume" | "everyone", done: string) => {
    setBusy(true);
    try { await post("/agent-updates/rollout", { action }); toast("good", done); setAsk(false); reload(); } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };
  const [total, updated, failed] = [sum("total"), sum("updated"), sum("failed")];
  const done = updated === total;
  const LABEL = [pilots ? `Pilot OUs: ${pilots}` : "Pilot OUs", "25% of endpoints", "Everyone else"];
  return (
    <div className="mt-4 space-y-3 rounded-[10px] border border-line p-3.5 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-56"><b className="font-semibold">{done ? `Agent ${r.version} is on every endpoint` : r.paused ? `Agent ${r.version} is paused` : `Agent ${r.version} is rolling out`}</b>
          <div className="text-xs text-ink-3">{updated} of {total} endpoints updated, {failed ? `${failed} failed` : "none failed"}</div></div>
        {!done && (r.paused ? <Button size="sm" needs="full" disabled={busy} onClick={() => void act("resume", "The rollout continues")}>Resume</Button> : <Button size="sm" needs="full" disabled={busy} onClick={() => void act("pause", "Paused. Endpoints that are updating now still finish.")}>Pause</Button>)}
        {!done && (r.stage < 2 || r.paused) && <Button size="sm" needs="full" disabled={busy} onClick={() => setAsk(true)}>Update everyone now</Button>}
      </div>
      {r.paused && <Callout tone="warn">{r.paused.reason}</Callout>}
      <ul className="space-y-2">
        {r.stages.map((s, i) => {
          const ready = i <= r.stage, full = ready && s.updated === s.total;
          return (
            <li key={i} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2">
              {full ? <CheckCircle2 className="size-4 text-good" /> : ready ? <CircleDot className="size-4 text-accent" /> : <Circle className="size-4 text-ink-3" />}
              <span className="truncate font-medium">{LABEL[i]}</span>
              <span className="text-ink-3">{ready ? (s.total ? `${s.updated} of ${s.total} updated` : "No endpoints") : i === r.stage + 1 && r.next_at && !r.paused ? `Starts ${new Date(r.next_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} at the earliest` : `${s.total} waiting`}</span>
            </li>
          );
        })}
      </ul>
      {r.failures.length > 0 && <div><b className="font-semibold">Didn&apos;t update</b><ul className="mt-1 space-y-1">{r.failures.slice(0, 10).map((f) => <li key={f.id}><button className="text-accent hover:underline" onClick={() => nav(`/endpoints/${f.id}`)}>{f.hostname}</button> <span className="text-ink-3">{f.reason}</span></li>)}</ul>{r.failures.length > 10 && <p className="text-ink-3">and {r.failures.length - 10} more</p>}</div>}
      <Dialog open={ask} onClose={() => setAsk(false)} title={`Update every endpoint to ${r.version} now?`} footer={<><Button onClick={() => setAsk(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={() => void act("everyone", "Every endpoint updates at its next check-in")}>Update everyone</Button></>}>
        <p className="text-[13px] text-ink-2">This skips the remaining stages. {total - updated} endpoint{total - updated === 1 ? "" : "s"} will update at the next check-in.</p>
      </Dialog>
    </div>
  );
}

/** Endpoint Agent updates: rollout ring and build status. */
function AgentUpdatesCard() {
  const st = useQuery<AgentUpdateStatus>("/agent-updates", { poll: 30000 });
  const ous = useQuery<OrgUnit[]>("/ous");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const s = st.data;
  const [pilot, setPilot] = useState(false);
  if (!s) return null;
  const mode = pilot ? "pilot" : s.policy.mode;
  const save = async (p: UpdatePolicy) => {
    try { await put("/agent-updates", p); toast("good", "Agent update rollout saved"); void st.reload(); } catch (e) { toast("bad", (e as Error).message); }
  };
  return (
    <Card icon={<ArrowUpCircle />} color={SETTING_COLOR.updates} title="Endpoint Agent updates" subtitle={`Agents older than ${s.version} update themselves from this server, then restart. A failed update rolls back on its own.`}>
      <div className={mode === "pilot" || mode === "staged" ? "grid gap-4 md:grid-cols-2" : ""}>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-[13px] font-semibold">Rollout</legend>
          {ROLLOUT.map((o) => (
            <label key={o.id} className="flex gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-fill/60">
              <input type="radio" name="agent-rollout" className="mt-0.5" checked={mode === o.id} onChange={() => {
                // Pilot OUs only starts once an OU is ticked.
                if (o.id === "pilot" && s.policy.pilot_ou_ids.length === 0) { setPilot(true); return; }
                setPilot(false);
                void save({ ...s.policy, mode: o.id });
              }} />
              <span>{o.label}<small className="block text-xs text-ink-3">{o.body}</small></span>
            </label>
          ))}
        </fieldset>
        <div className="space-y-4">
        {(mode === "pilot" || mode === "staged") && (
          <Field label="Pilot OUs" hint={mode === "staged" ? "Endpoints in these OUs (and their child OUs) update first. Without any, the first stage is empty and updates start with 25% of endpoints." : "Only endpoints in these OUs (and their child OUs) update."}>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
              {(ous.data ?? []).map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={s.policy.pilot_ou_ids.includes(o.id)} onChange={(e) => {
                    const ids = e.target.checked ? [...s.policy.pilot_ou_ids, o.id] : s.policy.pilot_ou_ids.filter((x) => x !== o.id);
                    if (!ids.length && mode === "pilot") { toast("bad", "Pilot OUs only needs at least one OU"); return; }
                    setPilot(false);
                    void save({ ...s.policy, mode, pilot_ou_ids: ids });
                  }} />{o.name}
                </label>
              ))}
              {(ous.data ?? []).length === 0 && <p className="text-xs text-ink-3">Create an OU first.</p>}
            </div>
          </Field>
        )}
        {mode === "staged" && (
          <>
            <Field label="Wait between stages">
              <Select value={s.policy.wait_hours} onChange={(e) => void save({ ...s.policy, wait_hours: Number(e.target.value) })}>
                <option value={4}>4 hours</option><option value={24}>1 day</option><option value={72}>3 days</option><option value={168}>1 week</option>
                {![4, 24, 72, 168].includes(s.policy.wait_hours) && <option value={s.policy.wait_hours}>{s.policy.wait_hours} hours</option>}
              </Select>
            </Field>
            <Switch checked={s.policy.stop_on_failure} onChange={(v) => void save({ ...s.policy, stop_on_failure: v })} label={<span className="text-left text-[13px]">Stop if updates fail<small className="block text-xs text-ink-3">Pauses when more than 5% of a stage rolls back or stops checking in. It&apos;s in the Audit Log, and in webhook alerts if you use them.</small></span>} />
          </>
        )}
        </div>
      </div>
      {s.rollout && <RolloutProgress r={s.rollout} pilots={(ous.data ?? []).filter((o) => s.policy.pilot_ou_ids.includes(o.id)).map((o) => o.name).join(", ")} reload={() => void st.reload()} />}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-3">Agent builds for {s.version}:</span>
        {s.builds.map((b) => <Badge key={b.platform} tone={b.cached ? "good" : "neutral"}>{b.platform}{b.cached ? "" : " (not downloaded)"}</Badge>)}
        <Button size="sm" loading={busy} icon={<RefreshCw className="size-3.5" />} onClick={async () => {
          setBusy(true);
          try {
            const r = await post<{ platform: string; ok: boolean; error?: string }[]>("/agent-updates/fetch");
            const bad = r.filter((x) => !x.ok);
            toast(bad.length ? "bad" : "good", bad.length ? `Couldn't download: ${bad.map((b) => b.platform).join(", ")}. ${bad[0]?.error ?? ""}` : "Downloaded every agent build");
            void st.reload();
          } finally { setBusy(false); }
        }}>Download now</Button>
      </div>
      <div className="mt-3 text-sm">
        {s.outdated === 0 ? <span className="text-good">Every endpoint runs agent {s.version}.</span> : <span>{s.outdated} endpoint(s) run an older agent: {s.versions.filter(([v]) => v !== s.version).map(([v, n]) => `${n} on ${v}`).join(", ")}.</span>}
      </div>
      {s.manual > 0 && <div className="mt-2"><Explain>{s.manual} endpoint(s) run an agent from before automatic updates (0.11 or older). Update those once by running the install command again; after that they update themselves. Builds download on demand from the GitHub release; on a network without internet access, upload them with POST /api/v1/agent-updates/upload/&lt;platform&gt;.</Explain></div>}
    </Card>
  );
}

/** The ways agents reach this server from outside; each has its own page. */
function InternetAccessCard() {
  const g = useQuery<GatewayView>("/internet-gateway", { poll: 10000 });
  const nav = useNavigate();
  if (!g.data) return null;
  const on = g.data.ways.filter((w) => w.enabled);
  return (
    <Card icon={<Globe />} color={SETTING_COLOR.remoteAccess} title="Internet access for agents" subtitle="Let devices check in and enroll over the internet as well as the local network.">
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {on.length === 0 && <><Badge>Off</Badge><span className="text-ink-3">Port forwarding, Cloudflare Tunnel, another tunnel or a VPN</span></>}
          {on.map((w) => <Badge key={w.kind} tone={STATE[w.state].tone}>{WAYS[w.kind].title}: {STATE[w.state].label.toLowerCase()}</Badge>)}
        </div>
        <Button variant={on.length ? "secondary" : "primary"} onClick={() => nav("/internet-access")}>{on.length ? "Manage internet access" : "Set up internet access"}</Button>
      </div>
    </Card>
  );
}
