import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Activity, AlertTriangle, Check as CheckIcon, ChevronRight, Cloud, Globe, LifeBuoy, Network, Router, ShieldCheck, Waypoints } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { post, put } from "../lib/api";
import { useSession } from "../lib/session";
import { ago, dateTime } from "../lib/format";
import { isAddress, STATE, WAYS, type Check, type GatewayView, type Way, type WayKind, type WayState } from "../lib/internetAccess";
import { Badge, Button, Callout, Card, CodeBlock, cx, ErrorNote, Field, Input, Loading, PageHeader, Spinner, Tabs, useToast } from "../components/ui";

const ICON: Record<WayKind, ReactNode> = { port: <Router />, cloudflare: <Cloud />, tunnel: <Waypoints />, vpn: <ShieldCheck /> };

function Crumbs({ here }: { here?: string }) {
  const link = "text-accent hover:underline";
  return (
    <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-1 text-[13px] text-ink-3">
      <Link to="/settings" className={link}>Settings</Link><ChevronRight className="size-3.5" />
      {here ? <><Link to="/internet-access" className={link}>Internet access</Link><ChevronRight className="size-3.5" /><span aria-current="page">{here}</span></> : <span aria-current="page">Internet access</span>}
    </nav>
  );
}

/** A status that never relies on colour alone. */
function StateBadge({ state }: { state: WayState }) {
  const { label, tone } = STATE[state];
  return <Badge tone={tone}>{state === "checking" ? <Spinner className="size-3" /> : state !== "off" && <span className="size-1.5 rounded-full bg-current" />}{label}</Badge>;
}

const people = (n: number) => `${n} endpoint${n === 1 ? "" : "s"} connected`;
const firstProblem = (w: Way) => w.live?.checks.find((c) => c.ok === false)?.detail;

/** Every way in with its live status, each opening its own page. */
export function InternetAccess() {
  const g = useQuery<GatewayView>("/internet-gateway", { poll: 5000 });
  const v = g.data;
  const on = v?.ways.filter((w) => w.enabled) ?? [];
  const down = on.filter((w) => w.state === "failing");
  const up = on.filter((w) => w.state === "working");
  return (
    <>
      <Crumbs />
      <PageHeader title="Internet access for agents" guide="05-gateway-and-updates#the-internet-gateway" subtitle="Let devices check in and enroll over the internet as well as the local network. Turn on as many ways as you like; more than one gives devices a backup." />
      {!v ? (g.error ? <ErrorNote message={g.error} onRetry={g.reload} /> : <Loading />) : <div className="space-y-5">
        {down.length > 0 && (
          <Callout tone="warn" title={`${down.map((w) => WAYS[w.kind].title).join(" and ")} ${down.length > 1 ? "aren't" : "isn't"} working`}>
            {up.length ? <>Devices outside the local network switch to {WAYS[up[0]!.kind].title} on their own.</> : "Devices outside the local network can't reach this server until one of them works again. They keep their settings and keep trying."}
          </Callout>
        )}
        <Card icon={<Globe />} title="Ways to reach this server" subtitle="Devices try these from top to bottom and switch on their own when one stops working." padded={false}>
          <ul className="divide-y divide-line">
            <li className="flex items-center gap-3 px-4 py-3">
              <span className="text-accent [&>svg]:size-5"><Network /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Local network</span>
                <span className="block break-words text-xs text-ink-3">{v.local_url} · {people(v.local_endpoints)}</span>
              </span>
              <Badge tone="good">Always on</Badge>
              <span className="size-4" />
            </li>
            {v.ways.map((w) => (
              <li key={w.kind}>
                <Link to={`/internet-access/${w.kind}`} className="flex items-center gap-3 px-4 py-3 hover:bg-panel-2">
                  <span className="text-accent [&>svg]:size-5">{ICON[w.kind]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{WAYS[w.kind].title}</span>
                    <span className="block break-words text-xs text-ink-3">{w.enabled ? `${w.url} · ${people(w.endpoints)}` : WAYS[w.kind].summary}</span>
                    {w.state === "failing" && <span className="block break-words text-xs text-bad">{firstProblem(w)}</span>}
                  </span>
                  <StateBadge state={w.state} />
                  <ChevronRight className="size-4 text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card icon={<LifeBuoy />} title="Failover">
          <div className="space-y-2 text-sm text-ink-2">
            <p>A device moves to the next working address by itself when one stops answering, and goes back to the local network within 5 minutes of it being reachable (an hour on Android).</p>
            {v.role === "replica" ? <p>This is a replica server. What you turn on here leads to this server, so devices outside the local network can reach it if the primary is down.</p>
              : v.replicas.length === 0 ? <p>Every address here leads to this one server. To keep devices connected if the server itself goes down, add a <Link to="/replication" className="text-accent hover:underline">replica server</Link>.</p>
              : <>
                <p>If this server goes down, devices use a replica server:</p>
                <ul className="divide-y divide-line">
                  {v.replicas.map((r) => (
                    <li key={r.name} className="flex items-start gap-3 py-2">
                      <span className="min-w-0 flex-1"><span className="block font-medium text-ink">{r.name}</span><span className="block break-words text-xs text-ink-3">{r.addresses.join(", ") || "Not joined yet"}</span>
                        {r.addresses.length === 1 && <span className="block text-xs text-warn">Local network only. To let devices reach it from outside, turn on internet access in that server's own Admin Center.</span>}</span>
                      <Badge tone={r.online ? "good" : "bad"}>{r.online ? "Online" : "Offline"}</Badge>
                    </li>
                  ))}
                </ul>
              </>}
          </div>
        </Card>
        <p className="text-sm text-ink-3">{v.devices_with_certificates} of {v.endpoints} endpoints have a device certificate, which every way except the VPN needs. They get it at their first check-in.</p>
      </div>}
    </>
  );
}

export function InternetAccessWay() {
  const { kind } = useParams();
  const g = useQuery<GatewayView>("/internet-gateway", { poll: 5000 });
  if (!kind || !(kind in WAYS)) return <Navigate to="/internet-access" replace />;
  const k = kind as WayKind;
  return (
    <>
      <Crumbs here={WAYS[k].title} />
      {!g.data ? (g.error ? <ErrorNote message={g.error} onRetry={g.reload} /> : <Loading />)
        : <WayPage key={k} kind={k} v={g.data} onChange={(d) => g.setData?.(d)} reload={() => g.reload()} />}
    </>
  );
}

function WayPage({ kind, v, onChange, reload }: { kind: WayKind; v: GatewayView; onChange: (v: GatewayView) => void; reload: () => void }) {
  const toast = useToast();
  const way = v.ways.find((w) => w.kind === kind) as Way;
  const [url, setUrl] = useState(way.url || (kind === "vpn" ? v.vpn_detected ?? "" : ""));
  const [port, setPort] = useState(v.port);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const clean = url.trim().replace(/\/+$/, "");
  const changed = kind !== "cloudflare" && (clean !== way.url || (kind === "port" && port !== v.port));
  const ready = kind === "cloudflare" ? !!v.cloudflare.hostname && (way.enabled || !!v.cloudflare.tunnel_id) : isAddress(clean) && (kind !== "port" || (port > 0 && port < 65536));

  const test = async () => {
    setBusy("test");
    try { await post<Check[]>(`/internet-gateway/ways/${kind}/test`); reload(); }
    catch (e) { toast("bad", (e as Error).message); }
    finally { setBusy(null); }
  };
  const save = async (enabled: boolean) => {
    setBusy("save");
    try {
      // Turning off keeps the saved address, not one that's half typed.
      const r = kind === "port"
        ? await put<GatewayView>("/internet-gateway", { enabled, port: enabled ? port : v.port, public_url: enabled ? clean : way.url })
        : await put<GatewayView>(`/internet-gateway/ways/${kind}`, { enabled, url: enabled ? clean : way.url });
      onChange(r);
      const listening = kind === "vpn" ? "Listening" : kind === "port" ? r.status : r.relay_status;
      if (enabled && !listening.startsWith("Listening")) toast("bad", listening);
      else {
        toast("good", `${WAYS[kind].title} is ${enabled ? "on" : "off"}`);
        if (enabled) await test();
      }
    } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(null); }
  };

  const steps = kind === "port" ? <PortSteps url={url} setUrl={setUrl} port={port} setPort={setPort} />
    : kind === "cloudflare" ? <CloudflareSteps v={v} way={way} on={way.enabled} onCreated={reload} />
    : kind === "tunnel" ? <TunnelSteps url={url} setUrl={setUrl} relay={v.relay_port} />
    : <VpnSteps url={url} setUrl={setUrl} detected={v.vpn_detected} />;

  return (
    <>
      <PageHeader title={WAYS[kind].title} guide="05-gateway-and-updates#the-internet-gateway" subtitle={WAYS[kind].summary}
        actions={<><StateBadge state={way.state} />
          {way.enabled && <Button disabled={!!busy} onClick={() => void save(false)}>Turn off</Button>}</>} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-5">{steps}</div>
        <div className="space-y-5">
          <Card icon={<Activity />} title={way.enabled ? "Live status" : "Turn on"}>
            <div className="space-y-3 text-sm">
              <div>
                <div className="text-xs text-ink-3">Address for agents</div>
                <div className={cx("selectable break-words", ready && "font-mono text-[13px]")}>{!ready ? "Finish the steps first." : kind === "cloudflare" ? way.url : clean}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!way.enabled ? <Button variant="primary" loading={!!busy} disabled={!ready} onClick={() => void save(true)}>Turn on and test</Button> : <>
                  {changed && <Button variant="primary" loading={busy === "save"} disabled={!ready || !!busy} onClick={() => void save(true)}>Save and test</Button>}
                  <Button loading={busy === "test"} disabled={!!busy || changed} onClick={() => void test()}>Test now</Button>
                </>}
              </div>
              {busy === "test" && <p className="flex items-center gap-2 text-ink-2" role="status"><Spinner />Connecting the way an agent would…</p>}
              {way.enabled && !way.live && busy !== "test" && <p className="flex items-center gap-2 text-ink-2"><Spinner />Checking…</p>}
              {way.enabled && way.live && <LiveStatus way={way} port={v.port} relay={v.relay_port} />}
            </div>
          </Card>
          <Card icon={<ShieldCheck />} title="What this opens">
            <p className="text-sm text-ink-2">{ABOUT[kind]} Retiring an endpoint ends its access.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

const ABOUT: Record<WayKind, string> = {
  port: "The port serves only Endpoint Agents, never the Admin Center or sign-in. Each agent presents its own device certificate and pins this server's fingerprint.",
  cloudflare: "Agents encrypt their traffic to this server inside the tunnel, so Cloudflare can't read it. Each one also presents its own device certificate. No port is open on your router, and the Admin Center isn't served here.",
  tunnel: "Agents encrypt their traffic to this server inside the tunnel, so the tunnel or proxy can't read it. Each one also presents its own device certificate. The Admin Center isn't served here.",
  vpn: "Nothing is open to the internet. Agents use the server's normal port inside the VPN and pin its fingerprint, as on the local network.",
};

/** What the server's own checks found, kept up to date, and who is using it. */
function LiveStatus({ way, port, relay }: { way: Way; port: number; relay: number }) {
  const live = way.live!;
  const working = way.state === "working";
  return (
    <div className="space-y-3">
      <p className="text-ink-2">{working ? "Working" : "Not working"}{live.ok === working && <> since {dateTime(live.since)}</>}. Checked {ago(live.checked_at)}, and again every {live.ok ? 30 : 10} seconds.</p>
      {working && !live.ok && <Callout tone="info" title="Devices are connected">This server's own check fails, but devices are checking in this way, so it works. Some routers can't reach their own public address from inside.</Callout>}
      <Checks checks={live.checks} kind={way.kind} port={port} relay={relay} working={working} />
      <p className="text-xs text-ink-3">{people(way.endpoints)}. {way.last_used ? `Last check-in this way: ${ago(way.last_used)}.` : "No device has checked in this way yet."}</p>
    </div>
  );
}

function Checks({ checks, kind, port, relay, working }: { checks: Check[]; kind: WayKind; port: number; relay: number; working: boolean }) {
  const bad = checks.find((c) => c.ok === false);
  const why: Record<WayKind, ReactNode> = {
    port: <>Check that your router forwards TCP port {port} to this server and that its firewall allows it. Some routers can't connect to their own public address from inside, so if the rule is right, try the address from another network, such as a phone on mobile data.</>,
    cloudflare: <>Check that the connector from step 3 is running. A new DNS record can also take a few minutes to work.</>,
    tunnel: <>Check that the tunnel or proxy is running, leads to port {relay} on this server, allows WebSockets and has a valid public certificate.</>,
    vpn: <>Check that this server is connected to the VPN and that the address and port are right.</>,
  };
  return (
    <div aria-live="polite">
      <ul className="divide-y divide-line">
        {checks.map((c) => (
          <li key={c.name} className="flex gap-2.5 py-2">
            <span className={cx("mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full", c.ok ? "bg-good text-white" : c.ok === false ? "bg-bad text-white" : "bg-fill")}>
              {c.ok ? <CheckIcon className="size-3" /> : c.ok === false ? <AlertTriangle className="size-2.5" /> : null}
            </span>
            <span className="min-w-0"><span className="block">{c.name}<span className="sr-only">{c.ok ? ": passed" : c.ok === false ? ": failed" : ": not checked"}</span></span>{c.detail && <span className="block break-words text-xs text-ink-3">{c.detail}</span>}</span>
          </li>
        ))}
      </ul>
      {bad && !working && <Callout tone="warn" title="What to check">{checks[0]?.ok === false ? why[kind] : checks[1]?.ok === false ? "The address leads to a different server, so agents refuse it. Correct the address, the forwarding rule or the tunnel's target." : "Don't use this address until it leads to the agent port only."}</Callout>}
    </div>
  );
}

function PortSteps({ url, setUrl, port, setPort }: { url: string; setUrl: (v: string) => void; port: number; setPort: (v: number) => void }) {
  const { me } = useSession();
  const host = me?.server.endpoint_url.replace(/^https?:\/\//, "").replace(/:\d+$/, "");
  return <>
    <Card title="1. Forward the port"><p className="text-sm text-ink-2">On your router or firewall, forward TCP port {port} to this server, <code className="font-mono text-xs">{host}</code>. Routers call this port forwarding, virtual server or NAT.</p></Card>
    <Card title="2. Enter the public address">
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Public address" hint="The DNS name or public IP your router forwards to this server, with the port."><Input value={url} placeholder={`https://od.example.com:${port}`} onChange={(e) => setUrl(e.target.value)} /></Field>
        <Field label="Port"><Input type="number" min={1} max={65535} value={port} onChange={(e) => setPort(Number(e.target.value))} /></Field>
      </div>
    </Card>
  </>;
}

const PERMISSIONS = "Account · Cloudflare Tunnel · Edit\nZone · DNS · Edit";

function CloudflareSteps({ v, way, on, onCreated }: { v: GatewayView; way: Way; on: boolean; onCreated: () => void }) {
  const toast = useToast();
  const cf = v.cloudflare;
  const [token, setToken] = useState("");
  const [name, setName] = useState(cf.hostname.split(".")[0] || "od-agents");
  const [domain, setDomain] = useState(cf.hostname.split(".").slice(1).join("."));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [os, setOs] = useState<"linux" | "windows" | "macos" | "docker">(v.in_container ? "docker" : "linux");
  const [again, setAgain] = useState(false);
  // The connector's secret stays in this page only.
  useEffect(() => () => setSecret(null), []);
  const created = !again && (on || !!cf.tunnel_id);
  const create = async () => {
    setBusy(true); setError(null);
    try {
      const r = await post<{ hostname: string; connector_token: string }>("/internet-gateway/cloudflare", { api_token: token, name, domain, docker: v.in_container });
      setToken(""); setSecret(r.connector_token); setAgain(false); onCreated();
      toast("good", "Tunnel created");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const cmd = {
    linux: `sudo cloudflared service install ${secret}`,
    windows: `cloudflared.exe service install ${secret}`,
    macos: `sudo cloudflared service install ${secret}`,
    docker: `services:\n  cloudflared:\n    image: cloudflare/cloudflared:latest\n    restart: unless-stopped\n    command: tunnel --no-autoupdate run\n    environment:\n      TUNNEL_TOKEN: ${secret}`,
  }[os];
  return <>
    <Card title="1. Create an API token">
      <p className="mb-3 text-sm text-ink-2">In Cloudflare, open <b>My Profile &gt; API Tokens</b>, choose <b>Create Custom Token</b> and add these permissions, limited to your account and domain.</p>
      <CodeBlock code={PERMISSIONS} label="Permissions" />
    </Card>
    <Card title="2. Create the tunnel">
      {created ? (
        <div className="space-y-3 text-sm text-ink-2">
          <p><b>Created.</b> The tunnel and the DNS record <code className="font-mono text-xs">{cf.hostname}</code> are in your Cloudflare account. You can delete the API token there now.</p>
          <Button size="sm" onClick={() => setAgain(true)}>Set up again</Button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <Field label="API token" hint="Used once to create the tunnel and its DNS record. It isn't saved."><Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="od-agents" /></Field>
            <Field label="Domain on Cloudflare"><Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" /></Field>
          </div>
          {error && <Callout tone="warn" title="The tunnel wasn't created">{error}</Callout>}
          <Button type="submit" variant="primary" loading={busy} disabled={!token.trim() || !name.trim() || !domain.trim()}>Create tunnel</Button>
        </form>
      )}
    </Card>
    <Card title="3. Run the connector">
      {secret ? <div className="space-y-3 text-sm text-ink-2">
        <p>{v.in_container ? "Add this service to the compose file this server runs from, then start it." : <>Install <b>cloudflared</b> on the computer running this server, then run this.</>} It keeps running after a restart. It holds the tunnel's secret and is shown only now.</p>
        {!v.in_container && <Tabs value={os} onChange={setOs} tabs={[{ id: "linux", label: "Linux" }, { id: "windows", label: "Windows" }, { id: "macos", label: "macOS" }]} />}
        <CodeBlock code={cmd} label={os === "docker" ? "compose.yaml" : os === "windows" ? "Command Prompt (Administrator)" : "Terminal"} />
      </div> : <p className="text-sm text-ink-3">{created ? "The connector's command was shown once. To see it again, choose Set up again in step 2; it reuses the same tunnel." : "The command appears here after step 2."}</p>}
      {created && <p className="mt-3 flex items-center gap-2 text-sm" role="status">
        {way.live?.ok ? <><Badge tone="good">Connected</Badge>The connector is running.</> : <><Spinner />Waiting for the connector. This updates by itself once it's running.</>}
      </p>}
    </Card>
  </>;
}

function TunnelSteps({ url, setUrl, relay }: { url: string; setUrl: (v: string) => void; relay: number }) {
  const { me } = useSession();
  const host = me?.server.endpoint_url.replace(/^https?:\/\//, "").replace(/:\d+$/, "");
  return <>
    <Card title="1. Point it at this server">
      <p className="mb-3 text-sm text-ink-2">Send the tunnel or reverse proxy to port {relay} on this server. It must allow WebSockets. The port answers once this is turned on.</p>
      <div className="space-y-3">
        <CodeBlock label="Tailscale Funnel" code={`tailscale funnel --bg https+insecure://localhost:${relay}`} />
        <CodeBlock label="ngrok" code={`ngrok http https://localhost:${relay}`} />
        <CodeBlock label="Caddyfile" code={`od-agents.example.com {\n  reverse_proxy https://${host}:${relay} {\n    transport http {\n      tls_insecure_skip_verify\n    }\n  }\n}`} />
      </div>
      <p className="mt-3 text-sm text-ink-3">The proxy doesn't need to check this server's self-signed certificate. Agents do that themselves, inside the tunnel.</p>
    </Card>
    <Card title="2. Enter the public address"><Field label="Public address" hint="The https:// address the tunnel or proxy gives you."><Input value={url} placeholder="https://od-agents.example.com" onChange={(e) => setUrl(e.target.value)} /></Field></Card>
  </>;
}

function VpnSteps({ url, setUrl, detected }: { url: string; setUrl: (v: string) => void; detected: string | null }) {
  return <>
    <Card title="1. Check this server's VPN address">
      <div className="space-y-3">
        {detected && <Callout tone="good" title="Tailscale found on this server">Its address is <span className="font-mono text-xs">{detected}</span>.</Callout>}
        <Field label="VPN address" hint="For WireGuard or ZeroTier, enter this server's address in the VPN, with the port."><Input value={url} placeholder="https://100.64.0.5:8443" onChange={(e) => setUrl(e.target.value)} /></Field>
      </div>
    </Card>
    <Card title="2. Connect your devices to the VPN"><p className="text-sm text-ink-2">Install the same VPN on each device that leaves the local network and sign it in. Agents learn this address at their next check-in. If this server runs in Docker, install the VPN on the Docker host.</p></Card>
  </>;
}
