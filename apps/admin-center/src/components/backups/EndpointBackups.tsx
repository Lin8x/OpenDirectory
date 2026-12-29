// The Backups tab of an endpoint: restore points, jobs and recent problems.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Archive, CalendarClock, ChevronRight, Clock, DatabaseBackup, HardDriveUpload, MonitorDown, TriangleAlert } from "lucide-react";
import { del, patch, post, put } from "../../lib/api";
import { ago, bytes } from "../../lib/format";
import { useQuery } from "../../lib/hooks";
import { CONTENT, keepText, list, platformLabel, platformOf, plural, scheduleText, summarize, when, type BackupJob, type BackupOverview, type EndpointSummary, type Repository, type RestorePoint } from "../../lib/backups";
import type { Endpoint } from "../../lib/types";
import { Badge, Button, Callout, Card, Confirm, Dialog, EmptyState, ErrorNote, Loading, Row, Table, Td, useToast } from "../ui";
import { RestoreDialog, partName } from "./Restore";
import { Facts, StateBadge } from "./shared";

/** Start every job that covers an endpoint. */
export async function backUpNow(s: EndpointSummary, toast: (tone: "good" | "bad" | "info", text: string) => void) {
  let started = 0, error = "";
  for (const j of s.jobs.filter((x) => x.enabled)) {
    try { started += (await post<{ started: number }>(`/device-backups/jobs/${j.id}/run`, { endpoints: [s.endpoint.id] })).started; } catch (e) { error = (e as Error).message; }
  }
  if (started) toast("good", s.endpoint.online ? `${s.endpoint.hostname}: backup started` : `${s.endpoint.hostname} is offline. The backup starts when it's back.`);
  else toast("bad", error || s.why || "No enabled job covers this endpoint");
}

const FIRST = 15;
export function EndpointBackups({ endpoint: e }: { endpoint: Endpoint }) {
  const toast = useToast(), nav = useNavigate();
  const own = useQuery<BackupOverview>(`/endpoints/${e.id}/backups`, { poll: 10000 });
  const jobs = useQuery<BackupJob[]>("/device-backups/jobs", { poll: 30000 });
  const repos = useQuery<Repository[]>("/device-backups/destinations");
  const endpoints = useQuery<Endpoint[]>("/endpoints");
  const [restore, setRestore] = useState<{ point?: RestorePoint; toOther?: boolean } | null>(null);
  const [open, setOpen] = useState<RestorePoint | null>(null);
  const [remove, setRemove] = useState<RestorePoint | null>(null);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const err = own.error ?? jobs.error;
  if (err && (!own.data || !jobs.data)) return <ErrorNote message={`Couldn't load backups: ${err}`} onRetry={() => { void own.reload(); void jobs.reload(); }} />;
  if (!own.data || !jobs.data) return <Loading />;
  const s = summarize(e, jobs.data, own.data), o = own.data;
  const repoOf = (id: string) => o.repos.find((r) => r.id === id);
  const repoName = (id: string) => repos.data?.find((d) => d.id === repoOf(id)?.destination_id)?.name ?? "Repository";
  const act = async (id: string, f: () => Promise<unknown>, ok: string) => { setBusy(id); try { await f(); toast("good", ok); void own.reload(); } catch (x) { toast("bad", (x as Error).message); } finally { setBusy(""); } };
  const url = (p: RestorePoint) => `/device-backups/repos/${p.repo_id}/runs/${p.id}`;
  const protect = (p: RestorePoint) => act(p.id, () => patch(url(p), { protected: !p.protected }), p.protected ? "No longer protected" : "Protected. It stays until you unprotect it.");
  const waiting = o.statuses.filter((x) => x.waiting_since), bad = o.statuses.filter((x) => x.failures > 0);
  const create = `/backups/jobs/new?endpoint=${e.id}`;

  if (!s.jobs.length && !s.points.length) return (
    <>
      <Card><EmptyState icon={<DatabaseBackup className="size-5" />} title={`${e.hostname} has no backup job`} body="Add it to an existing backup job, or create one for it."
        action={<div className="flex flex-wrap justify-center gap-2"><Button variant="primary" onClick={() => nav(create)}>Create backup job</Button>{jobs.data.length > 0 && <Button onClick={() => setAdding(true)}>Add to existing job</Button>}</div>} /></Card>
      {adding && <AddToJob endpoint={e} jobs={jobs.data} onClose={() => setAdding(false)} />}
    </>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StateBadge state={s.state} />
        <span className="text-[13px] text-ink-2">Last backup: {when(s.last)} · {plural(s.points.length, "restore point")} · {bytes(s.stored)} stored</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {s.points.length > 0 && <Button icon={<MonitorDown className="size-4" />} onClick={() => setRestore({ toOther: true })}>Restore to another endpoint</Button>}
          {s.jobs.some((j) => j.enabled) && <Button variant="primary" loading={busy === "run"} onClick={async () => { setBusy("run"); await backUpNow(s, toast); setBusy(""); void own.reload(); }}>Back up now</Button>}
        </div>
      </div>
      {s.state === "pending" && s.why && <Callout tone="warn">{s.why}.</Callout>}
      {waiting.map((w) => (
        <Callout key={w.last.job_id + w.last.repo_id} tone="warn" title={`Pending upload: ${jobs.data!.find((j) => j.id === w.last.job_id)?.name ?? "backup job"}`}>
          <Clock className="mr-1 inline size-3.5" />{w.last.message || "The repository can't be reached."} The backup is kept on the endpoint since {when(w.waiting_since)} and is sent when {repoName(w.last.repo_id)} answers.
        </Callout>
      ))}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card icon={<Archive />} title="Restore points" subtitle={platformOf(e) === "proxmox_ve" ? "Each entry holds every guest that was backed up. Guests restore one by one or together." : undefined} padded={false}>
          {!s.points.length ? <EmptyState icon={<Clock className="size-5" />} title="No restore points yet" body={o.statuses.some((x) => x.last.state === "running") ? "The first backup is running." : "The first one is made at the next scheduled time, or when you choose Back up now."} /> : <>
            <Table head={["Created", "Contents", "Repository", ""]}>
              {(all ? s.points : s.points.slice(0, FIRST)).map((p) => (
                <Row key={p.repo_id + p.id} onClick={() => setOpen(p)}>
                  <Td className="whitespace-nowrap"><div className="font-medium">{when(p.taken_at)}</div>{p.protected && <Badge tone="accent">Protected</Badge>} {p.problem && <Badge tone="warn">Incomplete</Badge>}</Td>
                  <Td>{[...new Set(p.parts.map((x) => CONTENT[x.content]?.label ?? x.content))].join(", ")}<div className="text-xs text-ink-3">{bytes(p.parts.reduce((n, x) => n + x.total_bytes, 0))}</div></Td>
                  <Td>{repoName(p.repo_id)}</Td>
                  <Td className="whitespace-nowrap text-right"><span className="inline-flex gap-1" onClick={(ev) => ev.stopPropagation()}>
                    <Button size="sm" variant="ghost" loading={busy === p.id} onClick={() => void protect(p)}>{p.protected ? "Unprotect" : "Protect"}</Button><Button size="sm" onClick={() => setRestore({ point: p })}>Restore</Button></span></Td>
                </Row>
              ))}
            </Table>
            {s.points.length > FIRST && <div className="border-t border-line/70 px-4 py-2.5"><button className="text-[13px] font-medium text-accent hover:underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${s.points.length}`}</button></div>}
          </>}
        </Card>
        <div className="space-y-5">
          <Card icon={<CalendarClock />} title="Backup jobs" padded={false}>
            {s.jobs.length ? <div className="divide-y divide-line/70">{s.jobs.map((j) => {
              const next = o.statuses.filter((x) => x.last.job_id === j.id).map((x) => x.last.next_run_at).find(Boolean);
              return <Link key={j.id} to={`/backups/jobs/${j.id}`} className="flex items-center gap-2 px-4 py-2.5 text-[13px] hover:bg-fill/60"><span className="min-w-0 flex-1"><span className="font-medium">{j.name}</span>{!j.enabled && <Badge className="ml-1.5">Disabled</Badge>}<span className="block text-xs text-ink-3">{scheduleText(j.schedule)}<br />{keepText(j.keep)}{j.enabled && next && <><br />Next backup: {when(next)}</>}</span></span><ChevronRight className="size-4 text-ink-3" /></Link>;
            })}</div> : <p className="px-4 py-3 text-[13px] text-ink-3">No job covers this endpoint any more. Its restore points are kept.</p>}
            <div className="flex flex-wrap gap-2 border-t border-line/70 px-4 py-2.5"><Button size="sm" onClick={() => nav(create)}>Create job</Button>{jobs.data.some((j) => !s.jobs.includes(j)) && <Button size="sm" onClick={() => setAdding(true)}>Add to existing job</Button>}</div>
          </Card>
          <Card icon={<HardDriveUpload />} title="Repositories" padded={false}>
            <div className="divide-y divide-line/70">{o.repos.map((r) => <div key={r.id} className="space-y-1 px-4 py-2.5 text-[13px]"><div className="flex items-center justify-between gap-2"><span className="font-medium">{repoName(r.id)}</span><span className="text-xs text-ink-3">{bytes(r.stored_bytes)}</span></div>
              <div className={r.verify_error ? "text-xs text-bad" : "text-xs text-ink-3"}>{r.verify_error ? `Verification failed ${ago(r.verified_at)}: ${r.verify_error}` : r.verified_at ? `Verified ${ago(r.verified_at)}` : "Not verified yet"}</div>
              <Button size="sm" loading={busy === r.id} onClick={() => { setBusy(r.id); post<{ ok: boolean; message: string }>(`/device-backups/repos/${r.id}/verify`).then((v) => toast(v.ok ? "good" : "bad", v.ok ? "All stored data is intact" : v.message)).catch((x: Error) => toast("bad", x.message)).finally(() => { setBusy(""); void own.reload(); }); }}>Verify all data</Button></div>)}
              {!o.repos.length && <p className="px-4 py-3 text-[13px] text-ink-3">Nothing is stored yet.</p>}</div>
          </Card>
          <Card icon={<TriangleAlert />} title="Failures">
            {bad.length ? <ul className="space-y-2 text-[13px]">{bad.map((b) => <li key={b.last.job_id + b.last.repo_id}><b className="font-medium">{when(b.at)}</b>, {plural(b.failures, "failure")} in a row<div className="selectable break-words text-xs text-ink-2">{b.last.message}</div></li>)}</ul> : <p className="text-[13px] text-ink-3">The latest backup had no problems. Earlier ones are in the <Link className="text-accent hover:underline" to="/audit">Audit Log</Link>.</p>}
          </Card>
        </div>
      </div>
      {restore && endpoints.data && <RestoreDialog overview={o} endpoints={endpoints.data} source={e.id} point={restore.point} toOther={restore.toOther} repoName={repoName} onClose={() => setRestore(null)} />}
      {open && <Dialog open wide onClose={() => setOpen(null)} title={`Restore point: ${when(open.taken_at)}`} footer={<>
        <Button className="mr-auto" disabled={open.protected} title={open.protected ? "Unprotect it first" : undefined} onClick={() => { setRemove(open); setOpen(null); }}>Delete</Button><Button onClick={() => setOpen(null)}>Close</Button><Button variant="primary" onClick={() => { setRestore({ point: open }); setOpen(null); }}>Restore</Button></>}>
        {open.problem && <Callout tone="warn" title="Incomplete">{open.problem} Retention removes it once there's a newer complete backup.</Callout>}
        <Facts rows={[["Created", new Date(open.taken_at).toLocaleString()], ["Endpoint", `${e.hostname} (${platformLabel[platformOf(e)]})`], ["Backup job", open.job_name], ["Repository", repoName(open.repo_id)], ["Protected", open.protected ? "Yes, retention doesn't remove it" : "No"], ["Encrypted", "Yes, on the endpoint"]]} />
        <Table head={["Item", "Size", "New data", "Files"]}>{open.parts.map((x) => <Row key={x.id}><Td>{partName(x)}{x.unreadable > 0 && <div className="text-xs text-warn">{plural(x.unreadable, "file")} couldn't be read</div>}</Td><Td>{bytes(x.total_bytes)}</Td><Td>{bytes(x.added_bytes)}</Td><Td>{x.files.toLocaleString()}</Td></Row>)}</Table>
      </Dialog>}
      <Confirm open={!!remove} onClose={() => setRemove(null)} danger title="Delete this restore point?" confirmLabel="Delete restore point" body={<>The backup of {e.hostname} from <b>{when(remove?.taken_at)}</b> is removed from {remove && repoName(remove.repo_id)}. This can't be undone.</>}
        onConfirm={() => act(remove!.id, () => del(url(remove!)), "Restore point deleted")} />
      {adding && <AddToJob endpoint={e} jobs={jobs.data.filter((j) => !s.jobs.includes(j))} onClose={() => { setAdding(false); void jobs.reload(); }} />}
    </div>
  );
}

function AddToJob({ endpoint: e, jobs, onClose }: { endpoint: Endpoint; jobs: BackupJob[]; onClose: () => void }) {
  const toast = useToast(), nav = useNavigate();
  const [busy, setBusy] = useState("");
  const add = async (j: BackupJob) => {
    // A job by OU or with nothing for this kind of endpoint needs a decision.
    if (j.scope.type !== "endpoints" || j.scope.ids.includes(e.id)) return nav(`/backups/jobs/${j.id}`);
    setBusy(j.id);
    const { name, auto_name, enabled, what, destinations, schedule, keep } = j;
    try {
      const r = await put<BackupJob>(`/device-backups/jobs/${j.id}`, { name: auto_name ? "" : name, enabled, what, destinations, schedule, keep, scope: { type: "endpoints", ids: [...j.scope.ids, e.id] } });
      const got = r.devices.find((d) => d.id === e.id)?.contents ?? [];
      if (got.length) { toast("good", `${e.hostname} added to ${r.name}: ${list(got.map((c) => CONTENT[c].label.toLowerCase()))}`); onClose(); }
      else { toast("info", "Nothing in this job applies to this kind of endpoint yet. Choose what to back up."); nav(`/backups/jobs/${j.id}`); }
    } catch (x) { toast("bad", (x as Error).message); } finally { setBusy(""); }
  };
  return (
    <Dialog open onClose={onClose} title={`Add ${e.hostname} to a backup job`} footer={<Button onClick={onClose}>Cancel</Button>}>
      <div className="space-y-1.5">{jobs.map((j) => <button key={j.id} disabled={!!busy} onClick={() => void add(j)} className="flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-left text-[13px] hover:border-accent/60 disabled:opacity-60"><DatabaseBackup className="size-4 text-ink-3" /><span className="flex-1"><span className="font-medium">{j.name}</span><span className="block text-xs text-ink-3">{scheduleText(j.schedule)}{j.scope.type === "org_units" ? " · by organizational unit, opens the job" : ""}</span></span><ChevronRight className="size-4 text-ink-3" /></button>)}</div>
    </Dialog>
  );
}
