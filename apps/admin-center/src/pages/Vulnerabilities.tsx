// Vulnerabilities: known CVEs across every endpoint, fixing them on one, some
// or all endpoints, and automatic fixing.
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, Clock, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { post, put } from "../lib/api";
import { useSession } from "../lib/session";
import { ago, osLabel } from "../lib/format";
import type { OsFamily, VulnAffected, VulnEndpoint, VulnGroup, VulnSettings, VulnSummary } from "../lib/types";
import { Button, Callout, Card, Confirm, EmptyState, ErrorNote, Loading, OsIcon, PageHeader, Row, StatusDot, Table, Tabs, Td, cx, useToast } from "../components/ui";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";
import { NO_TARGETS } from "../components/TargetPicker";
import { AutoFixDialog, CveDialog, Exploited, ExportCsv, FixDialog, FixProgress, FixedList, SEVERITIES, ScanningOff, SeverityBadge, autoFixText, cvss, plural, severityLabel, severityRank, useShowMore, worst, type FixRequest } from "../components/Vulnerabilities";

type Tab = "cves" | "endpoints" | "fixed";
const isTab = (t: string | null): t is Tab => t === "cves" || t === "endpoints" || t === "fixed";

export default function Vulnerabilities() {
  const toast = useToast();
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const tab: Tab = isTab(params.get("tab")) ? (params.get("tab") as Tab) : "cves";
  const setTab = (t: Tab) => setParams(t === "cves" ? {} : { tab: t }, { replace: true });
  // Faster while endpoints are being fixed or scanned.
  const [busy, setBusy] = useState(false);
  const poll = busy ? 5000 : 30000;
  const sum = useQuery<VulnSummary>("/vulnerabilities/summary", { poll });
  const on = !!sum.data?.scanning;
  const eps = useQuery<VulnEndpoint[]>(on ? "/vulnerabilities/endpoints" : null, { poll });
  const cves = useQuery<VulnGroup[]>(on ? "/vulnerabilities" : null, { poll });
  const settings = useQuery<VulnSettings>("/settings/vulnerabilities");
  const working = (eps.data ?? []).some((e) => e.pending || (e.fix_job && e.online));
  useEffect(() => setBusy(working), [working]);
  const [fix, setFix] = useState<FixRequest | null>(null);
  const [cve, setCve] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [off, setOff] = useState(false);
  const reload = () => { void sum.reload(); void eps.reload(); void cves.reload(); void settings.reload(); };

  const view = useListView(cves.data, {
    id: "vulnerabilities",
    search: (g) => [g.cve, g.title, ...g.packages],
    filters: [
      { kind: "enum", key: "severity", label: "Severity", get: (g) => g.severity, options: SEVERITIES.map((s) => ({ value: s, label: severityLabel[s] })) },
      { kind: "toggle", key: "exploited", label: "Being exploited now", test: (g) => g.exploited },
      { kind: "toggle", key: "fixable", label: "Has a fix", test: (g) => g.fixable_endpoints > 0 },
      { kind: "date", key: "first", label: "First found", get: (g) => g.first_seen },
    ],
    sorts: {
      severity: { label: "Severity", get: (g) => (g.exploited ? 1000 : 0) + severityRank(g.severity) * 100 + (g.score ?? 0), type: "number" },
      title: { label: "Vulnerability", get: (g) => g.title || g.cve },
      app: { label: "App", get: (g) => g.packages[0] },
      endpoints: { label: "Endpoints", get: (g) => g.endpoints, type: "number" },
    },
    defaultSort: { key: "severity", dir: "desc" },
  });

  const s = sum.data;
  const header = (actions?: React.ReactNode) => (
    <PageHeader title="Vulnerabilities" guide="09-everyday-tasks#find-and-fix-vulnerabilities" term="cve" actions={actions}
      subtitle="Known security problems (CVEs) in the operating systems and apps on your endpoints, and the updates that fix them." />
  );
  if (sum.loading && !s) return <>{header()}<Loading /></>;
  if (sum.error && !s) return <>{header()}<ErrorNote message={`Couldn't load vulnerabilities: ${sum.error}`} onRetry={reload} /></>;
  if (!s) return null;
  if (!s.scanning) return <>{header()}<ScanningOff onChanged={reload} /></>;

  const only = (key: "severity" | "exploited" | "fixable") => {
    const active = tab === "cves" && (key === "severity" ? (view.values.severity as string[] | undefined)?.join() === "critical" : view.values[key] === true);
    setTab("cves");
    view.clear();
    if (!active) view.setFilter(key, key === "severity" ? ["critical"] : true);
  };
  const scan = async () => {
    try {
      const r = await post<{ targets: { online: boolean }[] }>("/vulnerabilities/scan", { targets: { ...NO_TARGETS, all_endpoints: true } });
      toast("good", r.targets.length ? `Scanning ${plural(r.targets.filter((t) => t.online).length, "online endpoint")}. Results update as each one reports.` : "No endpoint can be scanned yet. They need Endpoint Agent 0.25.0 or later.");
      reload();
    } catch (e) { toast("bad", (e as Error).message); }
  };
  const a = settings.data?.auto_fix;
  const fixingCount = (eps.data ?? []).filter((e) => e.fix_job).length;
  return (
    <>
      {header(<>
        <Button icon={<RefreshCw className="size-4" />} onClick={scan}>Scan now</Button>
        <Button variant="primary" icon={<Wrench className="size-4" />} disabled={!s.cves.fixable} onClick={() => setFix({})}>Fix all…</Button>
      </>)}
      <div className="space-y-5">
        <div className="elev-1 grid grid-cols-4 overflow-hidden rounded-xl bg-panel narrow:grid-cols-2">
          <Stat label="Being exploited now" value={s.cves.exploited} bad on={tab === "cves" && view.values.exploited === true} onClick={() => only("exploited")} />
          <Stat label="Critical" value={s.cves.critical} bad on={tab === "cves" && (view.values.severity as string[] | undefined)?.join() === "critical"} onClick={() => only("severity")} />
          <Stat label="Have a fix" value={s.cves.fixable} on={tab === "cves" && view.values.fixable === true} onClick={() => only("fixable")} />
          <Stat label="Endpoints affected" value={`${s.vulnerable} of ${s.endpoints}`} on={tab === "endpoints"} onClick={() => setTab("endpoints")} />
        </div>
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <CalendarClock className="size-5 shrink-0 text-accent" />
            <div className="min-w-0 flex-1 basis-56">
              <div className="text-[13px] font-semibold">Automatic fixing is {s.auto_fix ? "on" : "off"}</div>
              <div className="text-xs text-ink-3">{s.auto_fix ? (a ? autoFixText(a) : "") : "Vulnerabilities stay until someone chooses Fix."}</div>
            </div>
            {me?.domain_admin && <Button disabled={!settings.data} onClick={() => setAuto(true)}>{s.auto_fix ? "Change…" : "Set up…"}</Button>}
          </div>
        </Card>
        {fixingCount > 0 && <Callout>Fixing {plural(fixingCount, "endpoint")}. <button className="text-accent hover:underline" onClick={() => setTab("endpoints")}>Show progress</button></Callout>}
        {s.outdated_agents > 0 && <Callout>{plural(s.outdated_agents, "endpoint needs", "endpoints need")} Endpoint Agent 0.25.0 or later before {s.outdated_agents === 1 ? "it" : "they"} can be scanned.</Callout>}
        {s.problems.length > 0 && <Callout tone="warn" title="Some results are incomplete">{s.problems.map((p) => <div key={p}>{p}</div>)}</Callout>}
      </div>
      <div className="mt-5">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "cves", label: "By vulnerability" }, { id: "endpoints", label: "By endpoint" }, { id: "fixed", label: "Fixed" }]} />
      </div>
      {tab === "cves" && (
        <Card padded={false}>
          {cves.loading && !cves.data ? <Loading /> : cves.error && !cves.data ? <div className="p-4"><ErrorNote message={cves.error} onRetry={cves.reload} /></div> : !view.total ? <NothingOpen s={s} /> : <>
            <ListToolbar view={view} placeholder="Search CVE or app" noun={["vulnerability", "vulnerabilities"]}
              extra={<ExportCsv view={view} name="vulnerabilities" columns={[["CVE", (g) => g.cve], ["Severity", (g) => severityLabel[g.severity]], ["CVSS", (g) => g.score], ["Exploited", (g) => (g.exploited ? "yes" : "no")], ["Title", (g) => g.title], ["Apps", (g) => g.packages.join("; ")], ["Fixed in", (g) => g.fixed.join("; ")], ["Endpoints", (g) => g.endpoints], ["Endpoints with a fix", (g) => g.fixable_endpoints], ["First found", (g) => g.first_seen]]} />} />
            {view.rows.length === 0 ? <NoMatches view={view} /> : <CveTable view={view} onOpen={setCve} onFix={setFix} />}
          </>}
        </Card>
      )}
      {tab === "endpoints" && <EndpointTable query={eps} onFix={setFix} />}
      {tab === "fixed" && <FixedTab />}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
        <span>{s.last_scan ? `Last result ${ago(s.last_scan).toLowerCase()}. ` : ""}Endpoints report their apps when they change, and are checked against new vulnerabilities every day.</span>
        {me?.domain_admin && <button className="text-accent hover:underline" onClick={() => setOff(true)}>Turn off scanning</button>}
      </div>
      {cve && <CveDialog cve={cve} onClose={() => setCve(null)} onFix={(r) => { setCve(null); setFix(r); }} />}
      {fix && <FixDialog {...fix} onClose={() => setFix(null)} onStarted={() => { setBusy(true); reload(); }} />}
      {auto && settings.data && <AutoFixDialog settings={settings.data} onClose={() => setAuto(false)} onSaved={reload} />}
      <Confirm open={off} onClose={() => setOff(false)} title="Turn off vulnerability scanning?" confirmLabel="Turn off"
        body="Nothing is looked up anymore, and automatic fixing stops. You can turn it on again at any time."
        onConfirm={async () => {
          if (!settings.data) return;
          try { await put("/settings/vulnerabilities", { scanning: false, auto_fix: { ...settings.data.auto_fix, enabled: false } }); toast("good", "Scanning is off"); reload(); }
          catch (e) { toast("bad", (e as Error).message); }
        }} />
    </>
  );
}

function Stat({ label, value, bad, on, onClick }: { label: string; value: number | string; bad?: boolean; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cx("border-line/70 px-4 py-3 text-left transition-colors hover:bg-fill/60 [&:not(:first-child)]:border-l narrow:odd:border-l-0 narrow:[&:nth-child(n+3)]:border-t", on && "bg-accent-soft")}>
      <span className={cx("block text-2xl font-semibold tabular-nums short:text-lg", bad && !!value && "text-bad")}>{typeof value === "number" ? value.toLocaleString() : value}</span>
      <span className="text-xs text-ink-3">{label}</span>
    </button>
  );
}

function NothingOpen({ s }: { s: VulnSummary }) {
  if (!s.scanned) return <EmptyState icon={<Clock className="size-5" />} title="Waiting for the first scan" body="Each Endpoint Agent reports its installed apps, then the Management Server looks them up. The first results take a few minutes." />;
  return <EmptyState icon={<ShieldCheck className="size-5" />} title="No known vulnerabilities" body={`${plural(s.scanned, "endpoint was", "endpoints were")} compared with the current vulnerability lists.`} />;
}

function CveTable({ view, onOpen, onFix }: { view: ReturnType<typeof useListView<VulnGroup>>; onOpen: (cve: string) => void; onFix: (r: FixRequest) => void }) {
  const { shown, more } = useShowMore(view.rows);
  return <>
    <Table view={view} head={[{ label: "Severity", sort: "severity" }, { label: "Vulnerability", sort: "title" }, { label: "App", sort: "app", className: "narrow:hidden" }, { label: "Endpoints", sort: "endpoints", className: "narrow:hidden" }, { label: "", className: "narrow:hidden" }]}>
      {shown.map((g) => {
        const update = g.fixed.length === 1 ? `Update to ${g.fixed[0]}` : g.fixed.length ? `${g.fixed.length} different updates` : "No fix released yet";
        const button = g.fixable_endpoints > 0
          ? <Button size="sm" onClick={(e) => { e.stopPropagation(); onFix({ cves: [g.cve], label: g.packages.slice(0, 2).join(", ") }); }}>Fix on {plural(g.fixable_endpoints, "endpoint")}…</Button>
          : <span className="text-xs text-ink-3">{g.fixed.length ? "Install by hand" : "Waiting for a fix"}</span>;
        return (
          <Row key={g.cve} onClick={() => onOpen(g.cve)}>
            <Td className="!align-top narrow:!pr-0"><SeverityBadge s={g.severity} /></Td>
            <Td className="!align-top">
              <button type="button" className="block text-left font-medium [overflow-wrap:anywhere] hover:underline">{g.title || g.cve}</button>
              <div className="text-xs text-ink-3">{cvss(g.cve, g.score)}</div>
              {g.exploited && <Exploited />}
              <div className="hidden pt-1 text-xs text-ink-3 narrow:block">{g.packages.slice(0, 3).join(", ")} · {plural(g.endpoints, "endpoint")}<div className="pt-2">{button}</div></div>
            </Td>
            <Td className="!align-top narrow:hidden"><div className="[overflow-wrap:anywhere]">{g.packages.slice(0, 3).join(", ")}{g.packages.length > 3 && ` and ${g.packages.length - 3} more`}</div><div className="text-xs text-ink-3 [overflow-wrap:anywhere]">{update}</div></Td>
            <Td className="!align-top tabular-nums narrow:hidden">{g.endpoints}</Td>
            <Td className="whitespace-nowrap text-right !align-top narrow:hidden">{button}</Td>
          </Row>
        );
      })}
    </Table>{more}
  </>;
}

function EndpointTable({ query, onFix }: { query: ReturnType<typeof useQuery<VulnEndpoint[]>>; onFix: (r: FixRequest) => void }) {
  const nav = useNavigate();
  const view = useListView(query.data, {
    id: "vulnerable-endpoints",
    search: (e) => [e.hostname],
    filters: [
      { kind: "enum", key: "worst", label: "Worst severity", get: (e) => worst(e.counts) ?? "clear", options: [...SEVERITIES.map((s) => ({ value: s as string, label: severityLabel[s] })), { value: "clear", label: "Nothing found" }] },
      { kind: "enum", key: "os", label: "OS", get: (e) => e.os, format: (o) => osLabel[o as OsFamily] ?? o },
      { kind: "enum", key: "state", label: "Status", get: (e) => [...(e.fix_job ? ["fixing"] : []), ...(e.fix_failed ? ["failed"] : []), ...(!e.supported ? ["old"] : !e.scanned_at ? ["waiting"] : [])],
        options: [{ value: "fixing", label: "Being fixed" }, { value: "failed", label: "Last fix failed" }, { value: "waiting", label: "Not scanned yet" }, { value: "old", label: "Agent too old" }] },
      { kind: "enum", key: "auto", label: "Automatic fixing", get: (e) => e.auto_mode, options: [{ value: "follow", label: "Follows the organization" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }] },
    ],
    sorts: {
      worst: { label: "Worst", get: (e) => e.counts.exploited * 1e9 + e.counts.critical * 1e6 + e.counts.high * 1e3 + e.counts.total, type: "number" },
      hostname: { label: "Endpoint", get: (e) => e.hostname },
      found: { label: "Found", get: (e) => e.counts.total, type: "number" },
      scanned: { label: "Last scan", get: (e) => e.scanned_at, type: "date" },
    },
    defaultSort: { key: "worst", dir: "desc" },
  });
  const { shown, more } = useShowMore(view.rows);
  if (query.loading && !query.data) return <Loading />;
  if (query.error && !query.data) return <ErrorNote message={query.error} onRetry={query.reload} />;
  if (!view.total) return <Card><EmptyState icon={<ShieldCheck className="size-5" />} title="No endpoints yet" body="Enroll endpoints to scan them for vulnerabilities." /></Card>;
  return (
    <Card padded={false}>
      <ListToolbar view={view} placeholder="Search endpoints" noun={["endpoint", "endpoints"]}
        extra={<ExportCsv view={view} name="vulnerable-endpoints" columns={[["Endpoint", (e) => e.hostname], ["OS", (e) => osLabel[e.os]], ...SEVERITIES.map((s): [string, (e: VulnEndpoint) => unknown] => [severityLabel[s], (e) => e.counts[s]]), ["Exploited", (e) => e.counts.exploited], ["With a fix", (e) => e.counts.fixable], ["Last scan", (e) => e.scanned_at]]} />} />
      {view.rows.length === 0 ? <NoMatches view={view} /> : <Table view={view} head={[{ label: "Worst", sort: "worst" }, { label: "Endpoint", sort: "hostname" }, { label: "Found", sort: "found", className: "narrow:hidden" }, { label: "Last scan", sort: "scanned", className: "narrow:hidden" }, { label: "", className: "narrow:hidden" }]}>
        {shown.map((e) => {
          const w = worst(e.counts);
          const action = e.fix_job || e.pending ? <FixProgress online={e.online} fixing={!!e.fix_job} pending={e.pending} />
            : <span className="inline-flex items-center gap-2">{e.fix_failed && <span className="text-xs text-warn">Last fix failed</span>}
              {e.supported && e.counts.fixable > 0 && <Button size="sm" onClick={(ev) => { ev.stopPropagation(); onFix({ endpoint: { id: e.id, hostname: e.hostname } }); }}>Fix {e.counts.fixable.toLocaleString()}…</Button>}</span>;
          const scanned = !e.supported ? "Agent too old" : e.scanned_at ? ago(e.scanned_at) : "Not scanned yet";
          return (
            <Row key={e.id} onClick={() => nav(`/endpoints/${e.id}?tab=vulnerabilities`)}>
              <Td className="!align-top narrow:!pr-0">{w ? <SeverityBadge s={w} /> : e.scanned_at ? <span className="text-xs font-medium text-good">Clear</span> : <span className="text-xs text-ink-3">Unknown</span>}</Td>
              <Td className="!align-top">
                <button type="button" className="flex items-center gap-2 font-medium hover:underline"><OsIcon os={e.os} className="size-4" />{e.hostname}<StatusDot online={e.online} /></button>
                {e.counts.exploited > 0 && <div className="text-xs font-medium text-bad">{e.counts.exploited} being exploited now</div>}
                <div className="hidden pt-1 text-xs text-ink-3 narrow:block">{e.scanned_at && `${e.counts.total.toLocaleString()} found, ${e.counts.fixable.toLocaleString()} with a fix · `}{scanned}<div className="pt-2 empty:hidden">{action}</div></div>
              </Td>
              <Td className="!align-top narrow:hidden">{e.scanned_at ? <>{e.counts.total.toLocaleString()}<div className="text-xs text-ink-3">{e.counts.fixable.toLocaleString()} with a fix</div></> : <span className="text-ink-3">—</span>}</Td>
              <Td className="!align-top text-ink-3 narrow:hidden">{scanned}</Td>
              <Td className="whitespace-nowrap text-right !align-top narrow:hidden">{action}</Td>
            </Row>
          );
        })}
      </Table>}
      {more}
    </Card>
  );
}

function FixedTab() {
  const q = useQuery<VulnAffected[]>("/vulnerabilities/fixed?limit=1000", { poll: 15000 });
  const view = useListView(q.data, {
    id: "fixed-vulnerabilities",
    search: (f) => [f.cve, f.package, f.title, f.hostname, f.fixed_by],
    filters: [
      { kind: "enum", key: "severity", label: "Severity", get: (f) => f.severity, options: SEVERITIES.map((s) => ({ value: s, label: severityLabel[s] })) },
      { kind: "enum", key: "endpoint", label: "Endpoint", get: (f) => f.hostname },
      { kind: "enum", key: "by", label: "Fixed by", get: (f) => f.fixed_by || "Updated another way" },
      { kind: "date", key: "at", label: "When", get: (f) => f.fixed_at },
    ],
  });
  if (q.loading && !q.data) return <Loading />;
  if (q.error && !q.data) return <ErrorNote message={q.error} onRetry={q.reload} />;
  return (
    <Card padded={false}>
      {!view.total ? <EmptyState icon={<Wrench className="size-5" />} title="Nothing fixed yet" body="A vulnerability moves here when a scan confirms that the endpoint no longer has it. The list goes back 90 days." /> : <>
        <ListToolbar view={view} placeholder="Search fixed vulnerabilities" noun={["fix", "fixes"]}
          extra={<ExportCsv view={view} name="fixed-vulnerabilities" columns={[["Fixed", (f) => f.fixed_at], ["CVE", (f) => f.cve], ["Severity", (f) => severityLabel[f.severity]], ["App", (f) => f.package], ["Endpoint", (f) => f.hostname], ["Fixed by", (f) => f.fixed_by], ["First found", (f) => f.first_seen]]} />} />
        {view.rows.length ? <FixedList rows={view.rows} hosts /> : <NoMatches view={view} />}
      </>}
    </Card>
  );
}
