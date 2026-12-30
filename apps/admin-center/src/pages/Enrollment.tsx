import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, Download, FileDown, Loader2, PauseCircle, PlayCircle, RefreshCw, Server } from "lucide-react";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { del, post, saveBinary } from "../lib/api";
import { useSession } from "../lib/session";
import type { Endpoint, EnrollmentToken, OrgUnit } from "../lib/types";
import { ago, dateTime } from "../lib/format";
import { WAYS, type GatewayView, type WayKind } from "../lib/internetAccess";
import { Badge, Button, Callout, Card, CodeBlock, cx, Dialog, Explain, Field, Input, OsIcon, PageHeader, Select, Tabs, useToast } from "../components/ui";
import { OuSelect, ouPath } from "./Users";

/** Agent builds this Management Server holds (Settings > Endpoint Agent updates). */
interface AgentBuilds {
  version: string;
  builds: { platform: string; cached: boolean; sha256?: string }[];
}

export default function Enrollment() {
  const { me } = useSession();
  const nav = useNavigate();
  const tokens = useQuery<EnrollmentToken[]>("/enrollment-tokens");
  const ous = useQuery<OrgUnit[]>("/ous");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [os, setOs] = useState<"windows" | "macos" | "linux" | "android">("windows");
  const gateway = useQuery<GatewayView>("/internet-gateway", { poll: 15000 });
  /** Addresses left out of the command. */
  const [left, setLeft] = useState<("lan" | WayKind)[]>([]);
  const [source, setSource] = useState<"server" | "copied">("server");
  const agents = useQuery<AgentBuilds>("/agent-updates");
  const [preparing, setPreparing] = useState(false);
  // Watch for computers that enroll while this page is open.
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const [waiting, setWaiting] = useState(true);
  const endpoints = useQuery<Endpoint[]>("/endpoints", { poll: waiting ? 4000 : undefined });
  const [making, setMaking] = useState<string | null>(null);
  const [made, setMade] = useState<{ file: string; where: string | null; instructions: string } | null>(null);
  const fresh = (endpoints.data ?? []).filter((e) => new Date(e.enrolled_at).getTime() >= openedAt - 5000);
  const toast = useToast();

  const active = (tokens.data ?? []).filter((t) => (!t.expires_at || new Date(t.expires_at) > new Date()) && (t.max_uses === null || t.uses < t.max_uses));
  const tok = (tokens.data ?? []).find((t) => t.token === selected) ?? active[0];
  const ways = gateway.data?.ways.filter((w) => w.enabled) ?? [];
  // Every address the device gets, in the order it tries them. All are on
  // unless the admin leaves one out. `url` answers in a browser; `server` is
  // what the agent uses (a tunnel has its own prefix).
  const lanUrl = me?.server.endpoint_url ?? "";
  const choices = [
    { id: "lan" as "lan" | WayKind, title: "Local network", url: lanUrl, server: lanUrl, failing: false },
    ...ways.map((w) => ({ id: w.kind as "lan" | WayKind, title: WAYS[w.kind].title, url: w.url, server: w.agent_url, failing: w.state === "failing" })),
  ];
  const picked = choices.filter((c) => !left.includes(c.id));
  const over = picked.length ? picked : choices.slice(0, 1);
  const server = over.map((c) => c.server).join(",");
  const outside = over.filter((c) => c.id !== "lan");
  const fp = me?.server.tls_fingerprint;
  const fpArg = fp ? ` --fingerprint ${fp}` : "";
  const port = lanUrl.match(/:(\d+)$/)?.[1] ?? (lanUrl.startsWith("https") ? "443" : "80");

  const sha = (platform: string) => agents.data?.builds.find((b) => b.platform === platform && b.cached)?.sha256;
  const missing = (agents.data?.builds ?? []).filter((b) => !b.cached).map((b) => b.platform);

  // After a server update the builds for the new version aren't cached yet.
  // Get them once when the page opens, so the command carries real checksums.
  const getBuilds = async (quiet: boolean) => {
    setPreparing(true);
    try {
      const res = await post<{ platform: string; ok: boolean; error?: string }[]>("/agent-updates/fetch");
      const bad = res.filter((x) => !x.ok);
      if (bad.length) toast("bad", `Couldn't get: ${bad.map((b) => b.platform).join(", ")}. ${bad[0]?.error ?? ""}`);
      else if (!quiet) toast("good", "Every agent build is ready");
      void agents.reload();
    } catch (e) {
      if (!quiet) toast("bad", String(e));
    } finally { setPreparing(false); }
  };
  const [autoFetched, setAutoFetched] = useState(false);
  useEffect(() => {
    if (!autoFetched && source === "server" && missing.length > 0) {
      setAutoFetched(true);
      void getBuilds(true);
    }
  }, [autoFetched, source, missing.length]);

  const cmds = useMemo(() => {
    const t = tok?.token ?? "<TOKEN>";
    const enroll = `enroll --server ${server} --token ${t}${fpArg} --install`;
    // A download ticket can't enroll, so a proxy in between, or whatever
    // answers at a local address on another network, never sees the token.
    const key = tok?.download_ticket ?? t;
    const android = `1. On the phone, open ${over.length > 1 ? "one of these addresses" : "this address"} in the browser and install the app\n   (it comes from this Management Server; allow installing from the browser when asked):\n${over.map((c) => `   ${c.url}/api/v1/agent/downloads/android-agent.apk`).join("\n")}\n2. Open OpenDirectory Agent and enter:\n   Server:      ${server}\n   Token:       ${t}\n   Fingerprint: ${fp ?? "(none)"}\n3. Tap Enroll. It checks in about every 15 minutes, only on a network, so it barely touches the battery.`;
    // The agent comes from this Management Server. Its certificate is
    // self-signed (the agent pins it with --fingerprint), so the download skips
    // the CA check and the SHA-256 of the build is verified instead.
    // A tunnel or proxy has a public certificate, so there it is checked.
    const wait = over.length > 1 ? 6 : 15;
    const sources = (platform: string) => over.map((c) => ({ pinned: c.server === c.url, url: `${c.url}/api/v1/agent/downloads/${platform}?token=${key}` }));
    // The first address that answers.
    const curl = (platform: string) => sources(platform).map((d) => `curl -f${d.pinned ? "k" : ""}sSL --connect-timeout ${wait} -o opendirectory-agent "${d.url}"`).join(" ||\n  ") + " &&";
    // A build the server doesn't have yet has no known checksum. Then the
    // command leaves the check out rather than carrying a placeholder that
    // makes it fail; the agent still pins the server with --fingerprint.
    const macSums = sha("macos-arm64") && sha("macos-x64");
    if (source === "copied") {
      return { android,
        windows: `# In an elevated PowerShell (Run as Administrator), from the folder with opendirectory-agent.exe:\n.\\opendirectory-agent.exe ${enroll}`,
        macos: `# In Terminal, from the folder with opendirectory-agent:\nchmod +x opendirectory-agent\nsudo ./opendirectory-agent ${enroll}`,
        linux: `# As root, from the folder with opendirectory-agent:\nchmod +x opendirectory-agent\nsudo ./opendirectory-agent ${enroll}`,
      };
    }
    return { android,
      windows: [
        "# In an elevated PowerShell (Run as Administrator):",
        "[Net.ServicePointManager]::SecurityProtocol = 'Tls12'",
        ...(over.some((c) => c.server === c.url) ? ["[Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }"] : []),
        `$got = $false; foreach ($u in ${sources("windows-x64").map((d) => `"${d.url}"`).join(", ")}) { try { Invoke-WebRequest -UseBasicParsing $u -OutFile opendirectory-agent.exe -TimeoutSec 120 -ErrorAction Stop; $got = $true; break } catch { Write-Warning "$_" } }`,
        // One statement, so a failed download or checksum never runs the file:
        // pasted lines run one by one and a `throw` wouldn't stop the next line.
        sha("windows-x64")
          ? `if (-not $got -or (Get-FileHash opendirectory-agent.exe -ErrorAction SilentlyContinue).Hash -ne "${sha("windows-x64")}") { Write-Error "Download failed or checksum mismatch: not running opendirectory-agent.exe" } else { .\\opendirectory-agent.exe ${enroll} }`
          : `if (-not $got) { Write-Error "Download failed" } else { .\\opendirectory-agent.exe ${enroll} }`,
      ].join("\n"),
      // Each step runs only if the one before it worked (&&), so a failed
      // download or checksum stops with its error. No `exit`: pasted into an
      // interactive shell it would close the terminal and hide the error.
      macos: [
        "# In Terminal:",
        `arch=$([ "$(uname -m)" = arm64 ] && echo arm64 || echo x64)`,
        ...(macSums ? [`[ "$arch" = arm64 ] && sum=${sha("macos-arm64")} || sum=${sha("macos-x64")}`] : []),
        curl("macos-$arch"),
        ...(macSums ? [`echo "$sum  opendirectory-agent" | shasum -a 256 -c - &&`] : []),
        "chmod +x opendirectory-agent &&",
        `sudo ./opendirectory-agent ${enroll}`,
      ].join("\n"),
      linux: [
        "# In a terminal:",
        curl("linux-x64"),
        ...(sha("linux-x64") ? [`echo "${sha("linux-x64")}  opendirectory-agent" | sha256sum -c - &&`] : []),
        "chmod +x opendirectory-agent &&",
        `sudo ./opendirectory-agent ${enroll}`,
      ].join("\n"),
    };
  }, [tok, server, fpArg, fp, source, agents.data]);

  const makeFile = async (platform: "windows" | "macos" | "linux" | "conf") => {
    if (!tok) return;
    setMaking(platform); setMade(null);
    try {
      const res = await post<{ file_name: string; data: string; instructions: string }>(`/enrollment-tokens/${tok.token}/file`, { platform, server });
      const where = await saveBinary(res.file_name, res.data);
      setMade({ file: res.file_name, where, instructions: res.instructions });
      if (!waiting) { setOpenedAt(Date.now()); setWaiting(true); }
    } catch (e) { toast("bad", (e as Error).message); } finally { setMaking(null); }
  };

  return (
    <>
      <PageHeader title="Enrollment" guide="04-endpoints-and-agents#enrollment-how-a-computer-joins" term="enrollment" subtitle="Bring a device under management in three steps: create a token, install the Endpoint Agent on the device, and watch it check in. Works for Windows, macOS, Linux and Android." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card icon={<KeyRound />} title="1. Enrollment token" actions={<Button size="sm" variant="primary" needs="full" icon={<Plus className="size-3.5" />} onClick={() => setCreating(true)}>New token</Button>}>
            {active.length === 0 ? (
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-ink-2">You need an enrollment token. It lets devices join and can place them in an OU automatically.</p>
                <Button variant="primary" onClick={() => setCreating(true)}>Create token</Button>
              </div>
            ) : (
              <Field label="Use token">
                <Select value={tok?.token} onChange={(e) => setSelected(e.target.value)}>
                  {active.map((t) => <option key={t.token} value={t.token}>{t.description || "Untitled"} · {t.token}</option>)}
                </Select>
              </Field>
            )}
          </Card>
          <Card icon={<Download />} title="2. Install the Endpoint Agent">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Button size="sm" variant={source === "server" ? "primary" : "ghost"} onClick={() => setSource("server")}>Download from this server</Button>
              <Button size="sm" variant={source === "copied" ? "primary" : "ghost"} onClick={() => setSource("copied")}>I copied the file (offline)</Button>
            </div>
            <fieldset className="mb-3">
              <legend className="mb-1.5 text-[13px] font-medium">The device connects over</legend>
              <div className="flex flex-wrap items-center gap-2">
                {choices.map((c) => {
                  const on = over.some((o) => o.id === c.id);
                  return (
                    <label key={c.id} className={cx("flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]", on ? "border-accent bg-accent-soft" : "border-line")}>
                      <input type="checkbox" className="accent-[var(--accent)]" checked={on} disabled={on && over.length === 1}
                        onChange={() => setLeft(on ? [...left, c.id] : left.filter((x) => x !== c.id))} />
                      {c.title}{c.failing && <Badge tone="bad">Not working</Badge>}
                    </label>
                  );
                })}
                <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => nav("/internet-access")}>{ways.length ? "Add another way" : "Add internet access"}</Button>
              </div>
              <p className="mt-1.5 text-xs text-ink-3">{over.length > 1 ? "The device uses the first one that answers and keeps the others as backups, so the same command works on the local network and away from it."
                : outside.length ? "Turn on Local network as well to have the device prefer it when it's there."
                : ways.length ? "Only devices on the local network can enroll with this command." : "The device has to be on the local network to enroll. Add internet access to enroll and manage devices anywhere."}</p>
            </fieldset>
            <Tabs value={os} onChange={setOs} tabs={[
              { id: "windows", label: <span className="flex items-center gap-1.5"><OsIcon os="windows" className="size-3.5" />Windows</span> },
              { id: "macos", label: <span className="flex items-center gap-1.5"><OsIcon os="macos" className="size-3.5" />macOS</span> },
              { id: "linux", label: <span className="flex items-center gap-1.5"><OsIcon os="linux" className="size-3.5" />Linux</span> },
              { id: "android", label: <span className="flex items-center gap-1.5"><OsIcon os="android" className="size-3.5" />Android</span> },
            ]} />
            <CodeBlock code={cmds[os]} label={os === "windows" ? "PowerShell (Administrator)" : os === "android" ? "On the phone" : "Terminal"} />
            <div className="mt-3 space-y-2 text-sm text-ink-2">
              {source === "server" && <p>The computer downloads the Endpoint Agent from this Management Server, checks its SHA-256 and enrolls. It needs to reach {over.length > 1 ? "one of the addresses above" : <code className="font-mono text-xs">{over[0]!.url}</code>}, nothing else.</p>}
              {source === "server" && os !== "android" && <p>If the download times out or can't connect, the computer can't reach the Management Server{outside.length ? <>. See what works in <Link to="/internet-access" className="text-accent hover:underline">Internet access</Link>.</> : <>: allow inbound TCP {port} in the firewall of the computer running it (on Windows: <code className="font-mono text-xs">New-NetFirewallRule -DisplayName "OpenDirectory Management Server" -Direction Inbound -Protocol TCP -LocalPort {port} -Action Allow</code>).</>}</p>}
              {source === "server" && missing.length > 0 && (
                <Callout tone="warn" title="This server doesn't have every agent build yet">
                  <p>Missing: {missing.join(", ")}. The server gets the builds that match its version once, then keeps them for enrollment and agent updates.{preparing ? " Getting them now." : ""}</p>
                  <p>Until it has a build, the command for that OS skips the SHA-256 check; the agent still checks the server's certificate fingerprint. Wait for the build to get the checksum in the command.</p>
                  <Button size="sm" className="mt-2" loading={preparing} icon={<RefreshCw className="size-3.5" />} onClick={() => void getBuilds(false)}>Get agent builds</Button>
                </Callout>
              )}
              {source === "copied" && <p>Copy <code className="rounded bg-panel-2 px-1 font-mono text-xs">opendirectory-agent</code> for this OS to the computer with a USB drive or file share, for example from a computer that's already enrolled. It's a single file with no dependencies.</p>}
              {os === "windows" && <p>Installs the <b>OpenDirectory Endpoint Agent</b> Windows Service (automatic start, runs as SYSTEM, restarts on failure). Works on Windows 10 and 11 Home, Pro and Enterprise, and Windows Server.</p>}
              {os === "macos" && <p>Installs a launchd daemon at <code className="font-mono text-xs">/Library/LaunchDaemons/dev.opendirectory.agent.plist</code> that starts at boot and stays running.</p>}
              {os === "android" && <p>The browser warns about the server's self-signed certificate; that's expected. The app itself pins the fingerprint above, so it only ever talks to this server.</p>}
              {os === "android" && <p>The app runs no background service: Android's job scheduler wakes it about every 15 minutes when there's a network and the battery isn't low. It reports inventory and security status, shows the managed-device notice and gives the user a Help desk chat.</p>}
              {over.some((c) => c.id === "vpn") && <p>The VPN address works only while the device has the VPN connected.</p>}
              {os === "linux" && <p>Installs a systemd service <code className="font-mono text-xs">opendirectory-agent.service</code>, enabled at boot with automatic restart.</p>}
            </div>
          </Card>
          <Card icon={<FileDown />} title="Or hand out an enrollment file">
            <p className="mb-3 text-sm text-ink-2">No command needed: this Management Server builds a ready-to-run installer with the addresses you chose, the token above and its fingerprint built in. Copy it to the computer by USB, file share or email.</p>
            <div className="flex flex-wrap gap-2">
              {([
                ["windows", "windows", "Windows (.zip)"],
                ["macos", "macos", "macOS (.command)"],
                ["linux", "linux", "Linux (.sh)"],
              ] as const).map(([platform, icon, label]) => (
                <Button key={platform} size="sm" loading={making === platform} disabled={!tok || !!making} icon={<OsIcon os={icon} className="size-3.5" />} onClick={() => makeFile(platform)}>{label}</Button>
              ))}
              <Button size="sm" variant="ghost" loading={making === "conf"} disabled={!tok || !!making} icon={<Download className="size-3.5" />} onClick={() => makeFile("conf")}>enroll.conf for fleet packages</Button>
            </div>
            {made && <div className="mt-3"><Callout tone="good" title={made.where ? `Saved ${made.file} to ${made.where}` : `Downloaded ${made.file}`}>{made.instructions}</Callout></div>}
            {!tok && <p className="mt-2 text-xs text-ink-3">Create a token first.</p>}
          </Card>
          <Card icon={<CheckCircle2 />} title="3. Confirm it checked in" actions={waiting
            ? <Button size="sm" variant="ghost" icon={<PauseCircle className="size-3.5" />} onClick={() => setWaiting(false)}>Stop waiting</Button>
            : <Button size="sm" variant="ghost" icon={<PlayCircle className="size-3.5" />} onClick={() => { setOpenedAt(Date.now()); setWaiting(true); }}>Wait again</Button>}>
            {!waiting && fresh.length === 0 ? (
              <div className="space-y-2 text-sm text-ink-2">
                <p>Stopped waiting. Devices can still enroll with this token; they'll appear under <Link to="/endpoints" className="text-accent hover:underline">Endpoints</Link>.</p>
                {tok && <p>To stop new enrollments with it, <button className="text-bad hover:underline" onClick={async () => { await del(`/enrollment-tokens/${tok.token}`); toast("good", "Token revoked"); void tokens.reload(); }}>revoke the token "{tok.description || tok.token}"</button>.</p>}
              </div>
            ) : fresh.length === 0 ? (
              <div className="flex items-center gap-3 text-sm text-ink-2">
                <Loader2 className="size-4 animate-spin text-accent" />
                Waiting for a device to enroll. It shows up here within seconds of {os === "android" ? "tapping Enroll in the app" : "running the command or file"}.
              </div>
            ) : (
              <ul className="space-y-2">
                {fresh.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 text-sm">
                    <CheckCircle2 className="size-4 text-good" />
                    <OsIcon os={e.os} className="size-4" />
                    <Link to={`/endpoints/${e.id}`} className="font-medium text-accent hover:underline">{e.hostname}</Link>
                    <span className="text-ink-3">enrolled {ago(e.enrolled_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-5">
          <Card icon={<Server />} title="This Management Server">
            <dl className="space-y-3 text-sm">
              <div><dt className="text-xs text-ink-3">Local network address</dt><dd className="selectable font-mono text-[13px]">{me?.server.endpoint_url}</dd></div>
              <div><dt className="text-xs text-ink-3">Internet addresses</dt>{ways.length ? ways.map((w) => <dd key={w.kind} className="selectable break-words font-mono text-[13px]">{w.url}</dd>) : <dd>Off. <Link to="/internet-access" className="text-accent hover:underline">Set up</Link></dd>}</div>
              {fp && <div><dt className="flex items-center gap-1 text-xs text-ink-3">TLS fingerprint</dt><dd className="selectable break-all font-mono text-[11.5px] text-ink-2">{fp}</dd></div>}
            </dl>
            <div className="mt-3"><Explain term="fingerprint" /></div>
          </Card>
          <Callout tone="info" title="Windows Home is fully supported">Home editions can't join an Active Directory domain, but the Endpoint Agent manages them like any other endpoint: sign-in accounts, GPOs, inventory and scripts.</Callout>
          <Card icon={<KeyRound />} title="Tokens" padded={false}>
            <ul className="divide-y divide-line">
              {(tokens.data ?? []).length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-3">No tokens yet</li>}
              {(tokens.data ?? []).map((t) => {
                const expired = t.expires_at && new Date(t.expires_at) < new Date();
                const used = t.max_uses !== null && t.uses >= t.max_uses;
                return (
                  <li key={t.token} className="flex items-center gap-3 px-4 py-2.5">
                    <KeyRound className="size-4 text-ink-3" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{t.description || "Untitled"}</div>
                      <div className="font-mono text-xs text-ink-3">{t.token}</div>
                      <div className="text-xs text-ink-3">{t.uses}{t.max_uses ? `/${t.max_uses}` : ""} used · {t.expires_at ? `expires ${dateTime(t.expires_at)}` : "never expires"}{t.ou_id && ` · → ${ouPath(ous.data ?? [], t.ou_id)}`} · {ago(t.created_at)}</div>
                    </div>
                    {expired ? <Badge>Expired</Badge> : used ? <Badge>Used up</Badge> : <Badge tone="good">Active</Badge>}
                    <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={async () => { await del(`/enrollment-tokens/${t.token}`); toast("good", "Token revoked"); void tokens.reload(); }} aria-label="Revoke" />
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
      <NewToken open={creating} ous={ous.data ?? []} onClose={() => setCreating(false)} onCreated={(t) => { void tokens.reload(); setSelected(t.token); setCreating(false); }} />
    </>
  );
}

function NewToken({ open, ous, onClose, onCreated }: { open: boolean; ous: OrgUnit[]; onClose: () => void; onCreated: (t: EnrollmentToken) => void }) {
  const toast = useToast();
  const [desc, setDesc] = useState("");
  const [ou, setOu] = useState<string | null>(null);
  const [uses, setUses] = useState("");
  const [hours, setHours] = useState("168");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="New enrollment token"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
        setBusy(true);
        try { const t = await post<EnrollmentToken>("/enrollment-tokens", { description: desc, ou_id: ou, max_uses: uses ? Number(uses) : null, expires_in_hours: Number(hours) }); toast("good", "Token created"); onCreated(t); setDesc(""); setUses(""); }
        catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
      }}>Create token</Button></>}>
      <Field label="Description" hint="Where or what it's for."><Input autoFocus value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Front office laptops" /></Field>
      <Field label="Place new endpoints in" term="ou"><OuSelect ous={ous} value={ou} onChange={setOu} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Maximum uses" hint="Empty = unlimited"><Input type="number" min={1} value={uses} onChange={(e) => setUses(e.target.value)} placeholder="Unlimited" /></Field>
        <Field label="Expires after">
          <Select value={hours} onChange={(e) => setHours(e.target.value)}>
            <option value="1">1 hour</option><option value="24">1 day</option><option value="168">7 days</option><option value="720">30 days</option><option value="0">Never</option>
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}
