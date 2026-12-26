// Shared parts of vulnerability management: severity badges, the fix and
// automatic fixing dialogs, a CVE's details, and one endpoint's list.
// Used by the Vulnerabilities page, an endpoint's tab and the operator console.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Clock, Download, RefreshCw, ShieldAlert, ShieldCheck, Wrench } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { get, post, put, saveExport } from "../lib/api";
import { useCan, useSession } from "../lib/session";
import { ago, dateTime } from "../lib/format";
import type { AutoFixMode, AutoFixSettings, Endpoint, Group, OrgUnit, RunTargets, Severity, VulnAffected, VulnCounts, VulnEndpointDetail, VulnFinding, VulnPlan, VulnSettings } from "../lib/types";
import { Badge, Button, Callout, Card, Dialog, EmptyState, ErrorNote, Input, Loading, OsIcon, Row, Select, Spinner, Switch, Table, Td, cx, useToast } from "./ui";
import { ListToolbar, NoMatches, useListView, type ListView } from "./DataView";
import { NO_TARGETS, TargetPicker } from "./TargetPicker";

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "unrated"];
export const severityLabel: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low", unrated: "Not rated" };
export const severityRank = (s: Severity) => SEVERITIES.length - SEVERITIES.indexOf(s);
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const vulns = (n: number) => plural(n, "vulnerability", "vulnerabilities");

export function SeverityBadge({ s }: { s: Severity }) {
  if (s === "critical") return <span className="inline-flex rounded-full bg-bad px-2 py-[2px] text-[11px] font-semibold text-white dark:text-black">Critical</span>;
  return <Badge tone={s === "high" ? "bad" : s === "medium" ? "warn" : "neutral"}>{severityLabel[s]}</Badge>;
}
export const worst = (c: VulnCounts): Severity | null => SEVERITIES.find((s) => c[s] > 0) ?? null;
export const cvss = (cve: string, score: number | null) => `${cve}${score === null ? "" : ` · CVSS ${score.toFixed(1)}`}`;
export const Exploited = () => <div className="text-xs font-medium text-bad">Being exploited now</div>;

/** What is going on with a fix or scan on one endpoint right now, or null. */
export function FixProgress({ online, fixing, pending }: { online: boolean; fixing: boolean; pending: boolean }) {
  if (!fixing && !pending) return null;
  if (fixing && !online) return <span className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Clock className="size-3.5" />Waiting until it's online</span>;
  return <span role="status" className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Spinner className="size-3.5" />{fixing ? "Installing updates" : "Scanning"}</span>;
}

/** Long lists show their first rows, then more on request. */
export function useShowMore<T>(rows: T[], step = 100) {
  const [n, setN] = useState(step);
  const more = rows.length > n && (
    <div className="border-t border-line/70 p-3 text-center"><Button size="sm" onClick={() => setN(n + step * 2)}>Show more ({(rows.length - n).toLocaleString()} left)</Button></div>
  );
  return { shown: rows.slice(0, n), more };
}

const csvCell = (v: unknown) => { const s = String(v ?? ""); const safe = /^[=+\-@\t]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
export function ExportCsv<T>({ view, name, columns }: { view: ListView<T>; name: string; columns: [string, (r: T) => unknown][] }) {
  const toast = useToast();
  return <Button size="sm" icon={<Download className="size-3.5" />} disabled={!view.rows.length} onClick={async () => {
    const lines = [columns.map((c) => c[0]), ...view.rows.map((r) => columns.map((c) => c[1](r)))].map((l) => l.map(csvCell).join(","));
    try {
      const path = await saveExport(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\n") + "\n");
      toast("good", path ? `Saved ${view.rows.length} rows to ${path}` : `Exported ${view.rows.length} rows`);
    } catch (e) { toast("bad", `Export failed: ${(e as Error).message}`); }
  }}>Export CSV</Button>;
}

function Choice({ name, checked, onChange, label, hint }: { name: string; checked: boolean; onChange: () => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1 text-sm narrow:py-2">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-[3px] size-4 shrink-0" />
      <span>{label}{hint && <span className="block text-xs text-ink-3">{hint}</span>}</span>
    </label>
  );
}
function Fieldset({ legend, children }: { legend: string; children: ReactNode }) {
  return <fieldset className="min-w-0"><legend className="mb-1 text-[13px] font-semibold">{legend}</legend>{children}</fieldset>;
}
const LIST = "max-h-56 divide-y divide-line/70 overflow-y-auto rounded-lg border border-line text-[13px]";

// ------------------------------------------------------------------ settings
export function autoFixText(a: AutoFixSettings): string {
  const what = a.min_severity === "unrated" ? "Everything with a fix"
    : `${severityLabel[a.min_severity]}${a.min_severity === "critical" ? "" : " and above"}${a.exploited ? ", plus anything being exploited" : ""}`;
  const t = a.targets;
  const where = t.all_endpoints ? "all endpoints" : [t.endpoint_ids.length && plural(t.endpoint_ids.length, "endpoint"), t.group_ids.length && plural(t.group_ids.length, "group"), t.ou_ids.length && plural(t.ou_ids.length, "OU")].filter(Boolean).join(", ");
  const days = { every_day: "every day", weekdays: "weekdays", weekends: "weekends" }[a.days];
  return `${what} · ${where} · ${days} ${a.from === a.to ? "at any time" : `${a.from} to ${a.to}`}`;
}

/** The empty state while scanning is off. Says what leaves the server first. */
export function ScanningOff({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <EmptyState icon={<ShieldAlert className="size-5" />} title="Find known vulnerabilities on your endpoints"
        body={<span className="block space-y-2">
          <span className="block">The Management Server compares each endpoint's operating system and installed apps with public vulnerability databases, then shows what to update.</span>
          <span className="block">It looks up app and package names with their versions at OSV and NVD, and downloads lists from Microsoft, Apple and CISA. Endpoint names, users and addresses are never sent.</span>
          <span className="block">Nothing is installed until you choose Fix or turn on automatic fixing.</span>
        </span>}
        action={me?.domain_admin ? <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true);
          try {
            const s = await get<VulnSettings>("/settings/vulnerabilities");
            await put("/settings/vulnerabilities", { ...s, scanning: true });
            toast("good", "Scanning is on. The first results take a few minutes.");
            onChanged();
          } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
        }}>Turn on scanning</Button> : <span className="text-[13px] text-ink-3">Ask a Domain Admin to turn on scanning.</span>} />
    </Card>
  );
}

export function AutoFixDialog({ settings, onClose, onSaved }: { settings: VulnSettings; onClose: () => void; onSaved: (s: VulnSettings) => void }) {
  const toast = useToast();
  const eps = useQuery<Endpoint[]>("/endpoints");
  const groups = useQuery<Group[]>("/groups");
  const ous = useQuery<OrgUnit[]>("/ous");
  // Opened from "Set up", so it starts switched on. Nothing changes until Save.
  const [a, setA] = useState<AutoFixSettings>({ ...settings.auto_fix, enabled: true });
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<AutoFixSettings>) => setA((v) => ({ ...v, ...p }));
  const none = !a.targets.all_endpoints && !a.targets.endpoint_ids.length && !a.targets.group_ids.length && !a.targets.ou_ids.length;
  const severities: [Severity, string][] = [["critical", "Critical only"], ["high", "High and above"],
    ...(a.min_severity === "medium" || a.min_severity === "low" ? [[a.min_severity, `${severityLabel[a.min_severity]} and above`] as [Severity, string]] : []), ["unrated", "Everything with a fix"]];
  const waits = [...new Set([0, 3, 7, a.wait_days])].sort((x, y) => x - y);
  return (
    <Dialog open onClose={onClose} title="Automatic fixing" footer={<><Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" loading={busy} disabled={a.enabled && (none || !a.from || !a.to)} onClick={async () => {
        setBusy(true);
        try {
          const s = await put<VulnSettings>("/settings/vulnerabilities", { ...settings, auto_fix: a });
          toast("good", a.enabled ? "Automatic fixing is on" : "Automatic fixing is off");
          onSaved(s); onClose();
        } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
      }}>Save</Button></>}>
      <p className="text-[13px] text-ink-3">Installs the updates that fix reported vulnerabilities, without anyone choosing Fix.</p>
      <Switch checked={a.enabled} onChange={(enabled) => set({ enabled })} label={<b>Fix vulnerabilities automatically</b>} />
      {a.enabled && <>
        <Fieldset legend="What to fix">
          {severities.map(([v, l]) => <Choice key={v} name="auto-sev" checked={a.min_severity === v} onChange={() => set({ min_severity: v })} label={l} />)}
          {a.min_severity !== "unrated" && <div className="pt-1.5 [&_button]:text-left"><Switch checked={a.exploited} onChange={(exploited) => set({ exploited })} label="Also fix anything being exploited now, whatever its severity" /></div>}
        </Fieldset>
        <Fieldset legend="Which endpoints">
          <Choice name="auto-scope" checked={a.targets.all_endpoints} onChange={() => set({ targets: { ...a.targets, all_endpoints: true } })} label="All endpoints" />
          <Choice name="auto-scope" checked={!a.targets.all_endpoints} onChange={() => set({ targets: { ...a.targets, all_endpoints: false } })} label="Only these" />
          {!a.targets.all_endpoints && <div className="pl-[26px] pt-1.5"><TargetPicker hideAll value={a.targets} onChange={(targets) => set({ targets })} endpoints={eps.data ?? []} groups={groups.data ?? []} ous={ous.data ?? []} /></div>}
        </Fieldset>
        <Fieldset legend="Maintenance window">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <div className="w-32"><Select aria-label="Days" value={a.days} onChange={(e) => set({ days: e.target.value as AutoFixSettings["days"] })}>
              <option value="every_day">Every day</option><option value="weekdays">Weekdays</option><option value="weekends">Weekends</option>
            </Select></div>
            from <div className="w-32"><Input type="time" aria-label="From" value={a.from} onChange={(e) => set({ from: e.target.value })} /></div>
            to <div className="w-32"><Input type="time" aria-label="To" value={a.to} onChange={(e) => set({ to: e.target.value })} /></div>
          </div>
          <p className="mt-1.5 text-xs text-ink-3">In the Management Server's time zone. An endpoint that's off then is fixed in the next window it's online for.</p>
        </Fieldset>
        <Fieldset legend="Wait before installing a new fix">
          <div className="w-32"><Select aria-label="Wait" value={a.wait_days} onChange={(e) => set({ wait_days: Number(e.target.value) })}>
            {waits.map((d) => <option key={d} value={d}>{d ? plural(d, "day") : "Don't wait"}</option>)}
          </Select></div>
          <p className="mt-1.5 text-xs text-ink-3">Waiting avoids bad updates.{a.exploited && " Vulnerabilities being exploited now never wait."}</p>
        </Fieldset>
        <Fieldset legend="Restart">
          <Choice name="auto-restart" checked={!a.restart} onChange={() => set({ restart: false })} label="Never restart automatically" hint="Fixes that need a restart finish at the next one." />
          <Choice name="auto-restart" checked={a.restart} onChange={() => set({ restart: true })} label="Restart when a fix needs it" hint="Signed-in people get a one-minute warning." />
        </Fieldset>
      </>}
    </Dialog>
  );
}

// ------------------------------------------------------------------- fixing
export interface FixRequest {
  /** One endpoint; otherwise all of them. */
  endpoint?: { id: string; hostname: string };
  /** Only these CVEs; otherwise everything with a fix. */
  cves?: string[];
  /** What is being fixed, for the title. */
  label?: string;
}

/** Shows exactly what will be updated and where, then queues it. */
export function FixDialog({ endpoint, cves, label, onClose, onStarted }: FixRequest & { onClose: () => void; onStarted: () => void }) {
  const toast = useToast();
  const [what, setWhat] = useState<"all" | "high" | "exploited">("all");
  const [skip, setSkip] = useState<string[]>([]);
  const [reboot, setReboot] = useState(false);
  const [plan, setPlan] = useState<VulnPlan | null>(null);
  const [updates, setUpdates] = useState<VulnPlan["updates"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const everything = !endpoint && !cves;
  const scope = { cves: cves ?? [], ...(everything && what === "high" ? { min_severity: "high" } : {}), ...(everything && what === "exploited" ? { exploited_only: true } : {}) };
  const scopeKey = JSON.stringify(scope);
  const all: RunTargets = endpoint ? { ...NO_TARGETS, endpoint_ids: [endpoint.id] } : { ...NO_TARGETS, all_endpoints: true };
  const chosen = (plan?.targets ?? []).filter((t) => !skip.includes(t.id));
  const chosenKey = chosen.map((t) => t.id).join();
  const run = (targets: RunTargets, dry_run: boolean) => post<VulnPlan>("/vulnerabilities/fix", { ...scope, targets, dry_run, reboot });

  useEffect(() => {
    let live = true;
    setPlan(null); setUpdates(null); setError(null);
    run(all, true).then((p) => { if (live) { setPlan(p); setUpdates(p.updates); } }, (e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [scopeKey, endpoint?.id]);
  // Leaving endpoints out changes what gets updated.
  useEffect(() => {
    if (!plan) return;
    if (chosen.length === plan.targets.length) { setUpdates(plan.updates); return; }
    if (!chosen.length) { setUpdates([]); return; }
    let live = true;
    run({ ...NO_TARGETS, endpoint_ids: chosen.map((t) => t.id) }, true).then((p) => { if (live) setUpdates(p.updates); }, (e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [plan, chosenKey]);

  const restart = chosen.filter((t) => t.needs_restart).length;
  const reasons = [...(plan?.skipped ?? []).reduce((m, s) => m.set(s.reason, [...(m.get(s.reason) ?? []), s.hostname]), new Map<string, string[]>())];
  return (
    <Dialog open onClose={onClose} title={endpoint ? `Fix ${endpoint.hostname}` : cves ? `Fix ${label ?? cves.join(", ")} on every endpoint` : "Fix vulnerabilities on all endpoints"}
      footer={<><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!chosen.length} onClick={async () => {
          setBusy(true);
          try {
            // Exactly the endpoints shown, even if others have reported since.
            const r = await run({ ...NO_TARGETS, endpoint_ids: chosen.map((t) => t.id) }, false);
            toast("good", `Fixing ${endpoint ? endpoint.hostname : plural(r.targets.length, "endpoint")}`);
            onStarted(); onClose();
          } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
        }}>{chosen.length ? `Fix ${plural(chosen.length, "endpoint")}` : "Fix"}</Button></>}>
      <p className="text-[13px] text-ink-3">Installs the updates that fix what was found, then scans again to confirm.</p>
      {everything && <Fieldset legend="What to fix">
        <Choice name="fix-what" checked={what === "all"} onChange={() => setWhat("all")} label="Everything with a fix" />
        <Choice name="fix-what" checked={what === "high"} onChange={() => setWhat("high")} label="Critical and High" />
        <Choice name="fix-what" checked={what === "exploited"} onChange={() => setWhat("exploited")} label="Only what's being exploited now" />
      </Fieldset>}
      {error ? <ErrorNote message={error} /> : !plan ? <Loading label="Working out what to update…" /> : !plan.targets.length && !plan.skipped.length ? <p className="text-sm text-ink-3">Nothing to fix with this choice.</p> : <>
        {!endpoint && plan.targets.length > 0 && <Fieldset legend="Endpoints">
          <div className={LIST}>
            {plan.targets.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 narrow:py-3">
                <input type="checkbox" className="size-4 shrink-0" checked={!skip.includes(t.id)} onChange={() => setSkip((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))} />
                <span className="min-w-0 flex-1 truncate">{t.hostname}{!t.online && <span className="text-ink-3"> · offline, fixed when it's back</span>}</span>
                <span className="shrink-0 text-ink-3">{plural(t.fixes, "fix", "fixes")}</span>
              </label>
            ))}
          </div>
        </Fieldset>}
        {endpoint && plan.targets[0] && !plan.targets[0].online && <Callout tone="warn">{endpoint.hostname} is offline. The fix waits and runs when it's back online.</Callout>}
        {plan.targets.length > 0 && <Fieldset legend="What will be updated">
          <div className={LIST} aria-busy={!updates}>
            {updates?.length ? updates.map((u) => (
              <div key={`${u.package}|${u.version}`} className="flex items-baseline gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 break-words">{u.package}</span>
                <span className="max-w-[60%] break-all text-right font-mono text-xs">{u.version}</span>
                {!endpoint && <span className="w-9 shrink-0 text-right text-ink-3">× {u.endpoints}</span>}
              </div>
            )) : <div className="px-3 py-2 text-ink-3">Nothing</div>}
          </div>
        </Fieldset>}
        {restart > 0 && <Fieldset legend="Restart">
          <Choice name="fix-restart" checked={!reboot} onChange={() => setReboot(false)} label="Don't restart"
            hint={endpoint ? "It won't be fully fixed until the next restart." : `${plural(restart, "endpoint")} won't be fully fixed until the next restart.`} />
          <Choice name="fix-restart" checked={reboot} onChange={() => setReboot(true)} label="Restart when an update needs it" hint="Signed-in people get a one-minute warning." />
        </Fieldset>}
        {reasons.length > 0 && <Callout title="Not included">{reasons.map(([r, hosts]) => <div key={r}>{hosts.slice(0, 5).join(", ")}{hosts.length > 5 && ` and ${hosts.length - 5} more`}: {r}</div>)}</Callout>}
        {plan.no_fix > 0 && !cves && <Callout>{vulns(plan.no_fix)} can't be fixed from here yet, so {plan.no_fix === 1 ? "it stays" : "they stay"} on the list.</Callout>}
      </>}
    </Dialog>
  );
}

const MANAGER: Record<string, string> = { apt: "apt", dnf: "dnf", winget: "winget", brew: "Homebrew" };
function howFixed(f: VulnFinding): string {
  if (!f.fixed) return "No fix released yet";
  const by = f.os_update ? (f.source === "msrc" ? "Windows Update" : "Software Update") : f.packages.length ? MANAGER[f.packages[0]!.manager] ?? f.packages[0]!.manager : null;
  return by ? `Update with ${by}${f.needs_restart ? ", then restart" : ""}` : "Install the update by hand";
}

/** Everything about one CVE, and every endpoint it is open on. */
export function CveDialog({ cve, onClose, onFix }: { cve: string; onClose: () => void; onFix?: (r: FixRequest) => void }) {
  const q = useQuery<VulnAffected[]>(`/vulnerabilities/cve/${encodeURIComponent(cve)}`);
  const rows = q.data ?? [];
  const f = rows[0];
  const hosts = new Set(rows.map((r) => r.endpoint_id)).size;
  const fixable = new Set(rows.filter((r) => r.fixable).map((r) => r.endpoint_id)).size;
  const uniq = (v: string[]) => [...new Set(v.filter(Boolean))];
  const field = (l: string, v: ReactNode) => <><dt className="text-ink-3">{l}</dt><dd className="min-w-0 break-words">{v}</dd></>;
  return (
    <Dialog open onClose={onClose} title={f?.title || cve} footer={<><Button onClick={onClose}>Close</Button>
      {onFix && fixable > 0 && <Button variant="primary" onClick={() => onFix({ cves: [cve], label: uniq(rows.map((r) => r.package)).slice(0, 2).join(", ") })}>Fix on {plural(fixable, "endpoint")}…</Button>}</>}>
      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <ErrorNote message={q.error} onRetry={q.reload} /> : !f ? <p className="text-sm text-ink-3">{cve} isn't open on any endpoint anymore.</p> : <>
        <div className="flex flex-wrap items-center gap-2 text-sm"><SeverityBadge s={f.severity} /><span>{f.score === null ? "No CVSS score yet" : `CVSS ${f.score.toFixed(1)} out of 10`}</span></div>
        {f.exploited && <Callout tone="warn" title="Being exploited now">CISA, Microsoft or Apple reports that attackers are using this. Fix it first.</Callout>}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-[13px]">
          {field("CVE", cve)}
          {field("Affects", uniq(rows.map((r) => r.package)).join(", "))}
          {field("How it's fixed", uniq(rows.map(howFixed)).join("; "))}
          {field("First found", dateTime(rows.map((r) => r.first_seen).sort()[0]))}
          {field("Read more", <a href={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve)}`} target="_blank" rel="noreferrer" className="text-accent hover:underline">Full description at NVD</a>)}
        </dl>
        <Fieldset legend={`${plural(hosts, "endpoint")} affected`}>
          <div className={LIST}>
            {rows.slice(0, 200).map((r) => (
              <div key={r.endpoint_id + r.package} className="flex items-center gap-2.5 px-3 py-2">
                <OsIcon os={r.os} className="size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{r.hostname}{!r.online && <span className="text-ink-3"> · offline</span>}</div>
                  <div className="break-all font-mono text-[11.5px] text-ink-3">{r.package} {r.installed}{r.fixed && ` → ${r.fixed}`}</div>
                </div>
                <Link to={`/endpoints/${r.endpoint_id}?tab=vulnerabilities`} onClick={onClose} className="shrink-0 text-accent hover:underline">Open</Link>
              </div>
            ))}
            {rows.length > 200 && <div className="px-3 py-2 text-ink-3">and {(rows.length - 200).toLocaleString()} more</div>}
          </div>
        </Fieldset>
      </>}
    </Dialog>
  );
}

// -------------------------------------------------------------- one endpoint
/** Polls faster while something is happening on the endpoint. */
export function useEndpointVulnerabilities(id: string | null) {
  const [busy, setBusy] = useState(false);
  const q = useQuery<VulnEndpointDetail>(id ? `/endpoints/${id}/vulnerabilities` : null, { poll: busy ? 3000 : 20000 });
  const now = !!q.data && (!!q.data.fix_job || q.data.pending);
  useEffect(() => setBusy(now), [now]);
  return q;
}

export function EndpointVulnerabilities({ endpoint: e, query: q }: { endpoint: Endpoint; query: ReturnType<typeof useEndpointVulnerabilities> }) {
  const toast = useToast();
  const { me } = useSession();
  const act = useCan()("endpoint_actions");
  const settings = useQuery<VulnSettings>("/settings/vulnerabilities");
  const [sel, setSel] = useState<string[]>([]);
  const [cve, setCve] = useState<string | null>(null);
  const [fix, setFix] = useState<FixRequest | null>(null);
  const [auto, setAuto] = useState(false);
  const [asked, setAsked] = useState(false);
  const d = q.data;
  const view = useListView(d?.findings, {
    id: `vulnerabilities-${e.id}`,
    search: (f) => [f.cve, f.package, f.title],
    filters: [
      { kind: "enum", key: "severity", label: "Severity", get: (f) => f.severity, options: SEVERITIES.map((s) => ({ value: s, label: severityLabel[s] })) },
      { kind: "toggle", key: "exploited", label: "Being exploited now", test: (f) => f.exploited },
      { kind: "toggle", key: "fixable", label: "Has a fix", test: (f) => f.fixable },
    ],
    sorts: {
      severity: { label: "Severity", get: (f) => severityRank(f.severity) * 100 + (f.score ?? 0) + (f.exploited ? 1000 : 0), type: "number" },
      name: { label: "Vulnerability", get: (f) => `${f.package} ${f.title}` },
      first: { label: "First found", get: (f) => f.first_seen, type: "date" },
    },
    defaultSort: { key: "severity", dir: "desc" },
  });
  const { shown, more } = useShowMore(view.rows);
  useEffect(() => { setAsked(false); }, [d?.reported_at]);
  if (q.loading && !d) return <Loading />;
  if (q.error && !d) return <ErrorNote message={`Couldn't load vulnerabilities: ${q.error}`} onRetry={q.reload} />;
  if (!d) return null;
  if (!d.scanning) return <ScanningOff onChanged={q.reload} />;
  if (!d.supported) return <Card><EmptyState icon={<ShieldAlert className="size-5" />} title="This agent is too old to report vulnerabilities"
    body={`${e.hostname} runs Endpoint Agent ${e.agent_version}. Agent 0.25.0 or later reports the installed apps and can install fixes.`} /></Card>;

  const open = d.findings;
  const fixable = [...new Set(open.filter((f) => f.fixable).map((f) => f.cve))];
  const visible = [...new Set(view.rows.filter((f) => f.fixable).map((f) => f.cve))];
  const picked = sel.filter((c) => fixable.includes(c));
  const allPicked = visible.length > 0 && visible.every((c) => picked.includes(c));
  const working = d.fix_job || d.pending || asked;
  const scan = async () => {
    try {
      await post("/vulnerabilities/scan", { targets: { ...NO_TARGETS, endpoint_ids: [e.id] } });
      setAsked(e.online);
      toast("good", e.online ? "Scan started" : `${e.hostname} is offline. It's scanned when it's back online.`);
      void q.reload();
    } catch (err) { toast("bad", (err as Error).message); }
  };
  const target = { id: e.id, hostname: e.hostname };
  return (
    <div className="space-y-5">
      {!e.online && <Callout tone="warn">{e.hostname} is offline. A fix you start now waits and runs when it's back online.</Callout>}
      {d.last_fix && !d.last_fix.ok && !d.fix_job && (
        <Callout tone="warn" title={`The last fix failed ${ago(d.last_fix.finished_at).toLowerCase()}`}>
          {d.last_fix.output ? <details className="mt-1"><summary className="cursor-pointer text-accent">Show the output</summary><pre className="selectable mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{d.last_fix.output}</pre></details> : "The endpoint reported no details."}
        </Callout>
      )}
      {d.last_fix?.ok && !d.fix_job && e.inventory.patches?.reboot_required && open.some((f) => f.needs_restart && f.fixable) && <Callout>Restart {e.hostname} to finish the last fix.</Callout>}
      {d.problems.length > 0 && <Callout tone="warn" title="The last scan is incomplete">{d.problems.map((p) => <div key={p}>{p}</div>)}</Callout>}
      <Card padded={false}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
          <div>
            <h3 className="text-[13px] font-semibold">{open.length ? `${vulns(open.length)}, ${open.filter((f) => f.fixable).length.toLocaleString()} with a fix` : d.scanned_at ? "Nothing found" : "Not scanned yet"}</h3>
            <p className="mt-0.5 text-xs text-ink-3">{d.scanned_at ? `Scanned ${ago(d.scanned_at).toLowerCase()}` : e.online ? "The first results take a few minutes." : "It's scanned when it's back online."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {working && <FixProgress online={e.online} fixing={!!d.fix_job} pending />}
            {act && !working && <Button icon={<RefreshCw className="size-4" />} onClick={scan}>Scan now</Button>}
            {act && !d.fix_job && fixable.length > 0 && <Button variant="primary" icon={<Wrench className="size-4" />} onClick={() => setFix({ endpoint: target, cves: picked.length ? picked : undefined })}>{picked.length ? `Fix ${picked.length} selected…` : "Fix all…"}</Button>}
          </div>
        </header>
        {open.length === 0 ? (d.scanned_at ? <EmptyState icon={<ShieldCheck className="size-5" />} title="No known vulnerabilities" body="The operating system and apps on this endpoint were compared with the current vulnerability lists." />
          : <EmptyState icon={<Clock className="size-5" />} title="Waiting for the first scan" body="The Endpoint Agent reports the installed apps, then the Management Server looks them up." />) : <>
          <ListToolbar view={view} placeholder="Search CVE or app" noun={["vulnerability", "vulnerabilities"]}
            extra={<ExportCsv view={view} name={`vulnerabilities-${e.hostname}`} columns={[["CVE", (f) => f.cve], ["Severity", (f) => severityLabel[f.severity]], ["CVSS", (f) => f.score], ["Exploited", (f) => (f.exploited ? "yes" : "no")], ["App", (f) => f.package], ["Title", (f) => f.title], ["Installed", (f) => f.installed], ["Fixed in", (f) => f.fixed], ["First found", (f) => f.first_seen]]} />} />
          {view.rows.length === 0 ? <NoMatches view={view} /> : <Table view={view} head={[
            ...(act ? [{ label: <input type="checkbox" className="size-4 align-middle" aria-label="Select all with a fix" checked={allPicked} disabled={!visible.length} onChange={() => setSel(allPicked ? [] : visible)} />, className: "w-10 !pr-0" }] : []),
            { label: "Vulnerability", sort: "name" }, { label: "Severity", sort: "severity" }, { label: "Installed", className: "narrow:hidden" }, { label: "Fixed in", className: "narrow:hidden" }]}>
            {shown.map((f) => (
              <Row key={f.cve + f.package} onClick={() => setCve(f.cve)} selected={picked.includes(f.cve)}>
                {act && <Td className="w-10 !pr-0 !align-top"><input type="checkbox" className="mt-0.5 size-4" aria-label={`Select ${f.cve}`} disabled={!f.fixable} checked={picked.includes(f.cve)} onClick={(ev) => ev.stopPropagation()}
                  onChange={() => setSel((s) => (s.includes(f.cve) ? s.filter((x) => x !== f.cve) : [...s, f.cve]))} /></Td>}
                <Td className="!align-top">
                  <button type="button" className="block text-left font-medium [overflow-wrap:anywhere] hover:underline">{f.package}{f.title && `: ${f.title}`}</button>
                  <div className="text-xs text-ink-3">{cvss(f.cve, f.score)}</div>
                  {f.exploited && <Exploited />}
                  <div className="hidden text-xs text-ink-3 narrow:block">{f.fixed ? <>Fixed in <span className="break-all font-mono">{f.fixed}</span></> : "No fix released yet"}</div>
                </Td>
                <Td className="!align-top"><SeverityBadge s={f.severity} /></Td>
                <Td className="break-words !align-top font-mono text-xs narrow:hidden">{f.installed}</Td>
                <Td className={cx("break-words !align-top text-xs narrow:hidden", f.fixed && "font-mono")}>{f.fixed || <span className="text-ink-3">No fix released yet</span>}{f.fixed && !f.fixable && <div className="font-sans text-ink-3">Install by hand</div>}</Td>
              </Row>
            ))}
          </Table>}
          {more}
        </>}
      </Card>
      {d.fixed.length > 0 && <Card title="Fixed" subtitle="In the last 90 days" padded={false}><FixedList rows={d.fixed} /></Card>}
      <Card title="Automatic fixing for this endpoint" subtitle={settings.data ? (settings.data.auto_fix.enabled ? `Organization setting: ${autoFixText(settings.data.auto_fix)}` : "Off for the organization") : undefined}
        actions={me?.domain_admin && settings.data && <Button size="sm" onClick={() => setAuto(true)}>Organization setting…</Button>}>
        <fieldset disabled={!act}>
          <legend className="sr-only">Automatic fixing for this endpoint</legend>
          {([["follow", "Follow the organization setting", ""], ["always", "Always fix automatically", "Uses the same severity and maintenance window, even when the organization setting is off or leaves this endpoint out."],
            ["never", "Never fix automatically", "For endpoints where updates need planning. You can still choose Fix."]] as [AutoFixMode, string, string][]).map(([m, l, h]) => (
            <Choice key={m} name="ep-auto" checked={d.auto_mode === m} label={l} hint={h || undefined} onChange={async () => {
              try { await put(`/endpoints/${e.id}/vulnerabilities/auto-fix`, { mode: m }); q.setData({ ...d, auto_mode: m }); toast("good", "Saved"); }
              catch (err) { toast("bad", (err as Error).message); }
            }} />
          ))}
        </fieldset>
      </Card>
      {cve && <CveDialog cve={cve} onClose={() => setCve(null)} onFix={act && !d.fix_job && fixable.includes(cve) ? () => { setFix({ endpoint: target, cves: [cve] }); setCve(null); } : undefined} />}
      {fix && <FixDialog {...fix} onClose={() => setFix(null)} onStarted={() => { setSel([]); void q.reload(); }} />}
      {auto && settings.data && <AutoFixDialog settings={settings.data} onClose={() => setAuto(false)} onSaved={settings.setData} />}
    </div>
  );
}

/** Fixed vulnerabilities, newest first. With hostnames for all endpoints. */
export function FixedList({ rows, hosts }: { rows: (VulnFinding & { hostname?: string })[]; hosts?: boolean }) {
  const { shown, more } = useShowMore(rows, 50);
  return <>
    <Table head={[{ label: "When" }, { label: "Vulnerability" }, ...(hosts ? [{ label: "Endpoint" }] : []), { label: "Fixed by", className: "narrow:hidden" }]}>
      {shown.map((f) => (
        <Row key={f.endpoint_id + f.cve + f.package}>
          <Td className="whitespace-nowrap !align-top text-ink-3" ><span title={dateTime(f.fixed_at)}>{ago(f.fixed_at)}</span></Td>
          <Td className="!align-top"><div className="font-medium">{f.cve}</div><div className="text-xs text-ink-3 [overflow-wrap:anywhere]">{f.package}{f.title && `: ${f.title}`}</div><div className="hidden text-xs text-ink-3 narrow:block">{f.fixed_by || "Updated another way"}</div></Td>
          {hosts && <Td className="!align-top"><Link to={`/endpoints/${f.endpoint_id}?tab=vulnerabilities`} className="hover:underline">{f.hostname}</Link></Td>}
          <Td className="!align-top text-ink-2 narrow:hidden">{f.fixed_by || <span className="text-ink-3">Updated another way</span>}</Td>
        </Row>
      ))}
    </Table>{more}
  </>;
}
