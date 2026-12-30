// Backups of endpoints: how each one is doing, the jobs, and where they go.
// (The Management Server's own backup is in Replication & Failover.)
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, DatabaseBackup, MonitorDown, Plus } from "lucide-react";
import { post } from "../lib/api";
import { bytes } from "../lib/format";
import { useQuery } from "../lib/hooks";
import { STATE, keepText, platformLabel, platformOf, plural, scheduleText, selectionText, summarize, when, type BackupJob, type BackupOverview, type EndpointSummary, type Repository, type State } from "../lib/backups";
import type { Endpoint, OrgUnit } from "../lib/types";
import { ouPath } from "./Users";
import { Badge, Button, Card, EmptyState, ErrorNote, Loading, OsIcon, PageHeader, Row, Table, Tabs, Td, useToast } from "../components/ui";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";
import { backUpNow } from "../components/backups/EndpointBackups";
import { RepositoriesTab } from "../components/backups/Repositories";
import { RestoreDialog } from "../components/backups/Restore";
import { StateBadge, Stats, Strip, pointDays } from "../components/backups/shared";

type Tab = "endpoints" | "jobs" | "repositories";
const isTab = (t: string | null): t is Tab => t === "endpoints" || t === "jobs" || t === "repositories";
const ORDER: State[] = ["failed", "queued", "overdue", "pending", "none", "disabled", "running", "success"];

export default function Backups() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = isTab(params.get("tab")) ? (params.get("tab") as Tab) : "endpoints";
  const setTab = (t: Tab) => setParams(t === "endpoints" ? {} : { tab: t }, { replace: true });
  const overview = useQuery<BackupOverview>("/device-backups", { poll: 15000 });
  const jobs = useQuery<BackupJob[]>("/device-backups/jobs", { poll: 30000 });
  const repos = useQuery<Repository[]>("/device-backups/destinations", { poll: 60000 });
  const endpoints = useQuery<Endpoint[]>("/endpoints", { poll: 30000 });
  const ous = useQuery<OrgUnit[]>("/ous");
  const [restore, setRestore] = useState(false);
  const all = [overview, jobs, repos, endpoints, ous], failed = all.find((q) => q.error && !q.data);
  const reload = () => all.forEach((q) => void q.reload());
  const add = () => nav("/backups/jobs/new");
  const header = (ready: boolean) => (
    <PageHeader title="Backups" subtitle="Back up any endpoint or virtual machine, on any schedule, to any repository." actions={ready && <>
      {!!overview.data?.runs.length && <Button needs="full" icon={<MonitorDown className="size-4" />} onClick={() => setRestore(true)}>Restore to another endpoint</Button>}
      <Button variant="primary" needs="full" icon={<Plus className="size-4" />} onClick={add}>New backup job</Button></>} />
  );
  if (failed) return <>{header(false)}<ErrorNote message={`Couldn't load backups: ${failed.error}`} onRetry={reload} /></>;
  if (!overview.data || !jobs.data || !repos.data || !endpoints.data || !ous.data) return <>{header(false)}<Loading /></>;
  const repoName = (id: string) => repos.data!.find((d) => d.id === overview.data!.repos.find((r) => r.id === id)?.destination_id)?.name ?? "Repository";
  const sums = endpoints.data.filter((e) => !e.unenrolled_at).map((e) => summarize(e, jobs.data!, overview.data!));
  return (
    <>
      {header(true)}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "endpoints", label: "Endpoints" }, { id: "jobs", label: "Backup jobs" }, { id: "repositories", label: "Backup repositories" }]} />
      {tab === "endpoints" && (jobs.data.length || overview.data.runs.length ? <EndpointsTab sums={sums} ous={ous.data} stored={repos.data.reduce((n, r) => n + r.stored_bytes, 0)} reload={() => void overview.reload()} />
        : <Card><EmptyState icon={<DatabaseBackup className="size-5" />} title="No backup jobs yet" body="A backup job sets the endpoints, backup scope, repositories, schedule and retention policy." action={<Button variant="primary" onClick={add}>Create a backup job</Button>} /></Card>)}
      {tab === "jobs" && <JobsTab jobs={jobs.data} repos={repos.data} ous={ous.data} overview={overview.data} onNew={add} reload={() => { void overview.reload(); void jobs.reload(); }} />}
      {tab === "repositories" && <RepositoriesTab query={repos} />}
      <p className="mt-5 text-[13px] text-ink-3">Looking for the backup of this Management Server? It's in <Link to="/replication?tab=backup" className="text-accent hover:underline">Replication &amp; Failover</Link>.</p>
      {restore && <RestoreDialog overview={overview.data} endpoints={endpoints.data} toOther repoName={repoName} onClose={() => setRestore(false)} />}
    </>
  );
}

function EndpointsTab({ sums, ous, stored, reload }: { sums: EndpointSummary[]; ous: OrgUnit[]; stored: number; reload: () => void }) {
  const nav = useNavigate(), toast = useToast();
  const [busy, setBusy] = useState("");
  const view = useListView(sums, {
    id: "backups", search: (s) => [s.endpoint.hostname, platformLabel[platformOf(s.endpoint)], ouPath(ous, s.endpoint.ou_id), ...s.jobs.map((j) => j.name)],
    filters: [{ kind: "enum", key: "state", label: "Status", get: (s) => s.state, options: ORDER.map((s) => ({ value: s, label: STATE[s].label })) },
      { kind: "enum", key: "os", label: "System", get: (s) => platformOf(s.endpoint), options: Object.entries(platformLabel).map(([value, label]) => ({ value, label })) }],
    sorts: { name: { label: "Endpoint", get: (s) => s.endpoint.hostname }, state: { label: "Status", get: (s) => ORDER.indexOf(s.state), type: "number" }, last: { label: "Last backup", get: (s) => s.last ?? "" } },
    defaultSort: { key: "state", dir: "asc" },
  });
  const count = (...st: State[]) => sums.filter((s) => st.includes(s.state)).length;
  const now = view.values.state as string[] | undefined;
  const only = (...st: State[]) => ({ active: now?.join() === st.join(), onClick: () => { const on = now?.join() === st.join(); view.clear(); if (!on) view.setFilter("state", st); } });
  return (
    <>
      <Stats items={[
        { value: count("success", "running"), label: "Success", tone: "good", ...only("running", "success") },
        { value: count("failed", "overdue"), label: "Failed or overdue", tone: count("failed", "overdue") ? "bad" : undefined, ...only("failed", "overdue") },
        { value: count("queued"), label: "Queued", tone: count("queued") ? "warn" : undefined, ...only("queued") },
        { value: count("none"), label: "Not configured", tone: count("none") ? "warn" : undefined, ...only("none") },
      ]} />
      <Card padded={false}>
        <ListToolbar view={view} placeholder="Search endpoints" noun={["endpoint", "endpoints"]} extra={<span className="text-xs text-ink-3">{bytes(stored)} in all repositories</span>} />
        <Table view={view} head={[{ label: "Endpoint", sort: "name" }, { label: "Status", sort: "state" }, { label: "Last backup", sort: "last" }, "Jobs", ""]} empty={!view.rows.length && <NoMatches view={view} />}>
          {view.rows.map((s) => { const e = s.endpoint; return (
            <Row key={e.id} onClick={() => nav(`/endpoints/${e.id}?tab=backups`)}>
              <Td><div className="flex items-center gap-2.5"><OsIcon os={e.os} className="size-4 shrink-0" /><div><div className="font-medium">{e.hostname}</div><div className="text-xs text-ink-3">{platformLabel[platformOf(e)]}{e.ou_id ? ` · ${ouPath(ous, e.ou_id)}` : ""}</div></div></div></Td>
              <Td><StateBadge state={s.state} />{s.why && <div className="mt-0.5 line-clamp-2 max-w-72 text-xs text-ink-3" title={s.why}>{s.why}</div>}</Td>
              <Td className="whitespace-nowrap">{s.last ? when(s.last) : <span className="text-ink-3">Never</span>}{s.points.length > 0 && <Strip days={pointDays(s.points)} label="Restore points of the last 7 days" />}</Td>
              <Td>{s.jobs.length ? s.jobs.map((j) => <div key={j.id}>{j.name}</div>) : <span className="text-ink-3">None</span>}</Td>
              <Td className="text-right"><span onClick={(ev) => ev.stopPropagation()}>{s.state === "none" ? <Button size="sm" onClick={() => nav(`/backups/jobs/new?endpoint=${e.id}`)}>Create backup job</Button>
                : s.state !== "disabled" && <Button size="sm" loading={busy === e.id} onClick={async () => { setBusy(e.id); await backUpNow(s, toast); setBusy(""); reload(); }}>Back up now</Button>}</span></Td>
            </Row>); })}
        </Table>
      </Card>
    </>
  );
}

function JobsTab({ jobs, repos, ous, overview, onNew, reload }: { jobs: BackupJob[]; repos: Repository[]; ous: OrgUnit[]; overview: BackupOverview; onNew: () => void; reload: () => void }) {
  const nav = useNavigate(), toast = useToast();
  const [busy, setBusy] = useState("");
  if (!jobs.length) return <Card><EmptyState icon={<CalendarClock className="size-5" />} title="No backup jobs yet" body="One job can cover a single endpoint, an organizational unit or all endpoints." action={<Button variant="primary" onClick={onNew}>Create a backup job</Button>} /></Card>;
  const run = async (j: BackupJob) => {
    setBusy(j.id);
    try { const r = await post<{ started: number }>(`/device-backups/jobs/${j.id}/run`); toast(r.started ? "good" : "bad", r.started ? `${j.name}: started on ${plural(r.started, "endpoint")}. Endpoints that are offline start when they're back.` : "No endpoint in this job can run it yet."); reload(); } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(""); }
  };
  const failing = (j: BackupJob) => overview.statuses.filter((s) => s.last.job_id === j.id && s.failures > 0).length;
  return (
    <Card padded={false}><Table head={["Job", "Endpoints", "Repository", "Schedule and retention", ""]}>{jobs.map((j) => (
      <Row key={j.id} onClick={() => nav(`/backups/jobs/${j.id}`)}>
        <Td><div className="flex flex-wrap items-center gap-1.5"><span className="font-medium">{j.name}</span>{!j.enabled && <Badge>Disabled</Badge>}{j.enabled && failing(j) > 0 && <Badge tone="bad">Failing on {failing(j)}</Badge>}</div><div className="text-xs text-ink-3">{selectionText(j.what)}</div></Td>
        <Td>{plural(j.devices.length, "endpoint")}<div className="line-clamp-2 max-w-56 text-xs text-ink-3">{j.scope.type === "all" ? "All endpoints" : j.scope.type === "org_units" ? j.scope.ids.map((i) => ouPath(ous, i)).join(", ") : j.devices.map((d) => d.hostname).join(", ")}</div></Td>
        <Td>{j.destinations.map((d) => repos.find((r) => r.id === d)?.name ?? "Removed").join(", ")}</Td>
        <Td>{scheduleText(j.schedule)}<div className="text-xs text-ink-3">{keepText(j.keep)}</div></Td>
        <Td className="text-right"><span onClick={(e) => e.stopPropagation()}><Button size="sm" disabled={!j.enabled} loading={busy === j.id} onClick={() => void run(j)}>Run now</Button></span></Td>
      </Row>))}</Table></Card>
  );
}
