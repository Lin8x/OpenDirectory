// Backups of the Management Server itself: the directory, Group Policy,
// scripts, keys and certificate in one encrypted file. Listed in Replication
// & Failover; every job has a page with its full history.
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArchiveRestore, BarChart3, ChevronRight, Clock, Download, History, Plus, RotateCcw, Settings2, Upload } from "lucide-react";
import { del, post, put } from "../../lib/api";
import { useQuery } from "../../lib/hooks";
import { bytes } from "../../lib/format";
import { list, plural, scheduleText, when, type Repository, type Schedule, type Storage } from "../../lib/backups";
import { Badge, Button, Callout, Card, Confirm, Dialog, EmptyState, ErrorNote, Explain, Field, Input, Loading, PageHeader, Row, Select, Switch, Table, Tabs, Td, cx, useToast } from "../ui";
import { RepositoryDialog, STORAGE, StorageFields, storagePlace } from "./Repositories";
import { DownloadDialog, RestoreDialog } from "./ServerRestore";
import { Facts, NEW_SCHEDULE, ScheduleFields, StateBadge, Stats, Strip, byDay } from "./shared";
import type { Plan, PlanRun, Retention } from "./serverTypes";
import type { State } from "../../lib/backups";

const KEEP = "••••••••";
export const SERVER_TAB = "/replication?tab=backup";

function retentionText(r: Retention): string {
  const parts = [r.keep_last ? `the last ${r.keep_last}` : "", r.keep_daily ? `${r.keep_daily} daily` : "", r.keep_weekly ? `${r.keep_weekly} weekly` : "", r.keep_monthly ? `${r.keep_monthly} monthly` : ""].filter(Boolean);
  return `${parts.length ? `Keep ${list(parts)}` : "Keep all"}${r.max_age_days ? `, for at most ${plural(r.max_age_days, "day")}` : ""}`;
}
const stateOf = (p: Plan): State => (!p.enabled ? "disabled" : p.last_ok === false ? "failed" : p.last_ok ? "success" : "pending");
const place = (p: Plan, repos: Repository[] | null) => repos?.find((r) => r.id === p.repository)?.name ?? STORAGE[p.destination.type]?.label ?? p.kind;
const next = (p: Plan) => (p.enabled && p.next_run_at ? when(p.next_run_at) : p.enabled ? "Manual only" : "Disabled");

async function run(p: Plan, toast: ReturnType<typeof useToast>) {
  try { const r = await post<{ ok: boolean; message: string }>(`/backups/plans/${p.id}/run`); toast(r.ok ? "good" : "bad", r.message); } catch (e) { toast("bad", (e as Error).message); }
}

export function ServerBackupTab({ creating, onCreating }: { creating: boolean; onCreating: (v: boolean) => void }) {
  const plans = useQuery<Plan[]>("/backups/plans", { poll: 15000 });
  const repos = useQuery<Repository[]>("/device-backups/destinations");
  const [upload, setUpload] = useState(false);
  const [download, setDownload] = useState(false);
  if (plans.error && !plans.data) return <ErrorNote message={`Couldn't load server backups: ${plans.error}`} onRetry={plans.reload} />;
  if (!plans.data) return <Loading />;
  return (
    <div className="space-y-5">
      {!plans.data.length ? (
        <Card><EmptyState icon={<ArchiveRestore className="size-5" />} title="No server backup yet" body="Without one, losing this server means setting up the directory again." action={<Button variant="primary" onClick={() => onCreating(true)}>Create a backup job</Button>} /></Card>
      ) : (
        <Card icon={<ArchiveRestore />} title="Management Server backup" subtitle="The directory, Group Policy, scripts, keys and certificate in one file. Open a job for its full history." padded={false}>
          <Table head={["Job", "Status", "Last backup", "Next backup", "Restore points", ""]}>{plans.data.map((p) => <PlanRow key={p.id} plan={p} repo={place(p, repos.data)} onChanged={plans.reload} />)}</Table>
        </Card>
      )}
      <Callout>A replica copies every change within a minute, mistakes included. A backup lets you go back to before one. Use both.</Callout>
      <Card icon={<RotateCcw />} title="Restore or download">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-sm text-ink-2">To restore, open a job and pick a restore point, or use an <code className="font-mono">.odbackup</code> file. It's applied when the Management Server restarts, and the current data is kept in a <code className="font-mono">pre-restore</code> folder.</p>
          <div className="flex flex-wrap gap-2"><Button icon={<Upload className="size-4" />} onClick={() => setUpload(true)}>Restore from a file…</Button><Button icon={<Download className="size-4" />} onClick={() => setDownload(true)}>Download a backup now</Button></div>
        </div>
      </Card>
      <Explain>Backups contain the server's master key, which can decrypt every user's password and every endpoint backup. Keep them encrypted, and store the passphrase somewhere else: without it, an encrypted backup can't be restored.</Explain>
      <p className="text-[13px] text-ink-3">Looking for endpoints? They're in <Link to="/backups" className="text-accent hover:underline">Backups</Link>.</p>
      {creating && <PlanDialog plan={null} repos={repos.data ?? []} reloadRepos={() => void repos.reload()} onClose={() => onCreating(false)} onSaved={() => { onCreating(false); void plans.reload(); }} />}
      {upload && <RestoreDialog plan={null} onClose={() => setUpload(false)} />}
      {download && <DownloadDialog onClose={() => setDownload(false)} />}
    </div>
  );
}

const backups = (runs: PlanRun[]) => runs.filter((r) => r.kind === "backup");
const daily = (runs: PlanRun[]) => byDay(14, backups(runs).map((r) => ({ at: r.started_at, ok: r.ok })));
const held = (runs: PlanRun[]) => backups(runs).filter((r) => r.ok && r.available);

function PlanRow({ plan: p, repo, onChanged }: { plan: Plan; repo: string; onChanged: () => void }) {
  const nav = useNavigate(), toast = useToast();
  const runs = useQuery<PlanRun[]>(`/backups/plans/${p.id}/runs`);
  const [busy, setBusy] = useState(false);
  const kept = held(runs.data ?? []);
  return (
    <Row onClick={() => nav(`/replication/backup/${p.id}`)}>
      <Td><div className="font-medium">{p.name}</div><div className="text-xs text-ink-3">{scheduleText(p.schedule)} to {repo}</div></Td>
      <Td><StateBadge state={stateOf(p)} />{p.last_ok === false && <div className="mt-0.5 max-w-56 truncate text-xs text-ink-3" title={p.last_message}>{p.last_message}</div>}</Td>
      <Td className="whitespace-nowrap">{when(p.last_success_at)}{runs.data && <Strip days={daily(runs.data)} label="Backups in the last 14 days" />}</Td>
      <Td className="whitespace-nowrap">{next(p)}</Td>
      <Td className="whitespace-nowrap">{runs.data ? kept.length : "…"}{kept.length > 0 && <div className="text-xs text-ink-3">{bytes(kept.reduce((n, r) => n + r.bytes, 0))}</div>}</Td>
      <Td className="text-right"><span onClick={(e) => e.stopPropagation()}><Button size="sm" loading={busy} onClick={async () => { setBusy(true); await run(p, toast); setBusy(false); void runs.reload(); onChanged(); }}>Back up now</Button></span></Td>
    </Row>
  );
}

const KIND = { backup: "Backup", check: "Restore check", restore: "Restore" };
const seconds = (r: PlanRun) => Math.max(0, Math.round((new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()) / 1000));
const duration = (n: number) => (n < 1 ? "Under a second" : n < 60 ? plural(n, "second") : `${Math.floor(n / 60)} min ${n % 60} s`);
const day = (r: PlanRun) => new Date(r.started_at).toLocaleDateString([], { month: "short", day: "numeric" });
const starter = (r: PlanRun) => (r.retry ? `Automatic retry ${r.retry} of 3` : r.by);
/** With decimals, so the growth of a small file shows. */
const size = (n: number) => (n >= 1024 ** 2 && n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : bytes(n));
const contents = (c: NonNullable<PlanRun["contents"]>) => `${plural(c.users, "user")}, ${plural(c.groups, "group")}, ${plural(c.endpoints, "endpoint")}, ${plural(c.policies, "GPO")}`;

export default function ServerBackupJob() {
  const { id } = useParams(), nav = useNavigate(), toast = useToast();
  const plans = useQuery<Plan[]>("/backups/plans", { poll: 15000 });
  const repos = useQuery<Repository[]>("/device-backups/destinations");
  const runs = useQuery<PlanRun[]>(`/backups/plans/${id}/runs`, { poll: 15000 });
  const [filter, setFilter] = useState<"all" | "failed" | "other">("all");
  const [shown, setShown] = useState(10);
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [remove, setRemove] = useState(false);
  const [restore, setRestore] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const err = plans.error ?? runs.error;
  if (err && (!plans.data || !runs.data)) return <ErrorNote message={`Couldn't load the backup job: ${err}`} onRetry={() => { void plans.reload(); void runs.reload(); }} />;
  if (!plans.data || !runs.data) return <Loading />;
  const p = plans.data.find((x) => x.id === id);
  if (!p) return <ErrorNote message="This backup job no longer exists." />;
  const reload = () => { void plans.reload(); void runs.reload(); };
  const all = runs.data, repo = place(p, repos.data), kept = held(all);
  const month = backups(all).filter((r) => Date.now() - new Date(r.started_at).getTime() < 30 * 864e5), good = month.filter((r) => r.ok), failures = all.filter((r) => !r.ok);
  const rows = filter === "all" ? all : filter === "failed" ? failures : all.filter((r) => r.kind !== "backup");
  const graph = [...good].reverse().slice(-60), max = Math.max(1, ...graph.map((r) => r.bytes));
  const current = all.find((r) => r.id === open);
  const backUp = async () => { setBusy("run"); await run(p, toast); setBusy(""); reload(); };
  const check = async (r: PlanRun) => {
    setBusy("check");
    try { await post(`/backups/plans/${p.id}/restore`, { name: r.file, verify_only: true }); toast("good", "The backup is intact and can be restored"); } catch (e) { toast("bad", (e as Error).message); }
    setBusy(""); setOpen(null); reload();
  };
  return (
    <>
      <nav className="mb-3 flex items-center gap-1 text-sm text-ink-3"><Link to={SERVER_TAB} className="hover:text-ink">Server Backup</Link><ChevronRight className="size-3.5" /><span className="truncate">{p.name}</span></nav>
      <PageHeader title={p.name} subtitle={`Management Server backup job. ${scheduleText(p.schedule)} to ${repo}.`} actions={<>
        <Button onClick={() => setRemove(true)}>Delete</Button><Button onClick={() => setEdit(true)}>Edit</Button><Button variant="primary" loading={busy === "run"} onClick={() => void backUp()}>Back up now</Button></>} />
      {p.last_ok === false && <div className="mb-5"><Callout tone="warn" title={`The last backup failed${p.failures > 1 ? ` (${p.failures} in a row)` : ""}`}>{p.last_message}{p.enabled && p.next_run_at && ` Next try: ${when(p.next_run_at)}.`}</Callout></div>}
      {p.warnings.map((w) => <p key={w} className="mb-3 flex gap-1.5 text-xs text-warn"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{w}</p>)}
      <Stats items={[
        { value: when(p.last_success_at), label: "Last successful backup", tone: p.last_success_at ? "good" : undefined }, { value: next(p), label: "Next backup" },
        { value: month.length ? `${good.length} of ${month.length}` : "None yet", label: "Succeeded in the last 30 days", tone: month.length && good.length < month.length ? "warn" : undefined },
        { value: size(kept.reduce((n, r) => n + r.bytes, 0)), label: `${plural(kept.length, "restore point")} stored` },
      ]} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card icon={<History />} title="History" subtitle="Every backup, retry, restore and check" padded={false}>
          <div className="px-4 pt-3 [&_[role=tablist]]:mb-3"><Tabs value={filter} onChange={(f) => { setFilter(f); setShown(10); }} tabs={[{ id: "all", label: "All" }, { id: "failed", label: `Failed (${failures.length})` }, { id: "other", label: "Restores and checks" }]} /></div>
          {!rows.length ? <EmptyState icon={<Clock className="size-5" />} title={all.length ? "Nothing here" : "No backups yet"} body={all.length ? "No entry matches this filter." : p.next_run_at && p.enabled ? `The first one runs ${when(p.next_run_at)}. Its result and details appear here.` : "Choose Back up now to make the first one."} /> : <>
            <Table head={["Started", "Result", "Duration and size", "Started by", ""]}>{rows.slice(0, shown).map((r) => (
              <Row key={r.id} onClick={() => setOpen(r.id)}>
                <Td className="whitespace-nowrap"><div className="font-medium">{when(r.started_at)}</div><div className="text-xs text-ink-3">{KIND[r.kind]}</div></Td>
                <Td><Badge tone={r.ok ? "good" : "bad"}>{r.ok ? "Success" : "Failed"}</Badge>{r.error && <div className="mt-0.5 max-w-64 truncate text-xs text-ink-3" title={r.error}>{r.error}</div>}</Td>
                <Td className="whitespace-nowrap">{duration(seconds(r))}<div className="text-xs text-ink-3">{r.ok && r.bytes ? size(r.bytes) : "Nothing stored"}</div></Td>
                <Td>{starter(r)}</Td>
                <Td className="text-right"><Button size="sm" onClick={() => setOpen(r.id)}>Details</Button></Td>
              </Row>))}</Table>
            {rows.length > shown && <div className="border-t border-line/70 px-4 py-2.5"><Button size="sm" onClick={() => setShown(shown + 20)}>Show {Math.min(20, rows.length - shown)} more</Button></div>}
          </>}
        </Card>
        <div className="space-y-5">
          {graph.length > 1 && <Card icon={<BarChart3 />} title="Backup size" subtitle="Last 30 days">
            <div className="flex h-24 items-end gap-[2px]" role="img" aria-label={`Backup size went from ${size(graph[0]!.bytes)} to ${size(graph[graph.length - 1]!.bytes)}`}>{graph.map((r) => <i key={r.id} title={`${when(r.started_at)}: ${size(r.bytes)}`} className="min-w-0 max-w-3 flex-1 rounded-t-[2px] bg-accent" style={{ height: `${Math.max(3, (r.bytes / max) * 100)}%` }} />)}</div>
            <div className="mt-2 flex justify-between text-xs text-ink-3"><span>{day(graph[0]!)}: {size(graph[0]!.bytes)}</span><span>{day(graph[graph.length - 1]!)}: {size(graph[graph.length - 1]!.bytes)}</span></div>
          </Card>}
          <Card icon={<Settings2 />} title="Configuration"><Facts rows={[
            ["Repository", <>{repo}<div className="break-all text-xs text-ink-3">{storagePlace(p.destination)}</div></>], ["Schedule", scheduleText(p.schedule)], ["Next backup", next(p)], ["Retention", retentionText(p.retention)],
            ["Encryption", p.encrypt ? "On, with a passphrase" : <span className="text-warn">Off</span>], ["If it fails", "Retries after 5 minutes, 15 minutes and an hour, then alerts Slack, Teams and webhooks"], ["Created", `${when(p.created_at)}${p.created_by ? ` by ${p.created_by}` : ""}`],
          ]} /></Card>
        </div>
      </div>
      {current && <RunDialog run={current} busy={busy === "check"} onClose={() => setOpen(null)} onCheck={() => void check(current)} onRestore={() => { setOpen(null); setRestore(current.file); }} />}
      {edit && <PlanDialog plan={p} repos={repos.data ?? []} reloadRepos={() => void repos.reload()} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
      {restore && <RestoreDialog plan={p} file={restore} onClose={() => { setRestore(null); reload(); }} />}
      <Confirm open={remove} onClose={() => setRemove(false)} danger title={`Delete ${p.name}?`} confirmLabel="Delete job" body="Scheduled backups stop and this job's history is deleted. The backup files stay in the repository, and can be restored with Restore from a file."
        onConfirm={async () => { try { await del(`/backups/plans/${p.id}`); toast("good", "Backup job deleted"); nav(SERVER_TAB); } catch (e) { toast("bad", (e as Error).message); } }} />
    </>
  );
}

function RunDialog({ run: r, busy, onClose, onCheck, onRestore }: { run: PlanRun; busy: boolean; onClose: () => void; onCheck: () => void; onRestore: () => void }) {
  const usable = r.kind === "backup" && r.ok && r.available, clock = (t: string) => new Date(t).toLocaleTimeString([], { hour12: false });
  const rows: [string, React.ReactNode][] = [["Started", new Date(r.started_at).toLocaleString()], ["Finished", new Date(r.finished_at).toLocaleString()], ["Duration", duration(seconds(r))], ["Started by", starter(r)], ["Repository", r.repository]];
  if (r.file) rows.push(["File", <span className="break-all font-mono text-xs">{r.file}</span>]);
  if (r.bytes) rows.push(["Size", size(r.bytes)]);
  if (r.contents) rows.push(["Contents", contents(r.contents)]);
  if (r.ok) rows.push(["Encrypted", r.encrypted ? "Yes" : "No"]);
  if (r.server_version) rows.push(["Server version", r.server_version]);
  if (r.kind === "backup" && r.ok) rows.push(["Restore point", r.available ? "Available" : "No longer in the repository"]);
  if (r.removed.length) rows.push(["Retention removed", <span className="break-all font-mono text-xs">{r.removed.join(", ")}</span>]);
  return (
    <Dialog open wide onClose={onClose} title={`${KIND[r.kind]}: ${when(r.started_at)}`} footer={<><Button onClick={onClose}>Close</Button>{usable && <><Button loading={busy} onClick={onCheck}>Check backup</Button><Button variant="primary" onClick={onRestore}>Restore</Button></>}</>}>
      {r.error && <Callout tone="warn" title="What went wrong">{r.error}</Callout>}
      <Facts rows={rows} />
      {r.log.length > 0 && <div><h3 className="mb-1.5 text-[13px] font-semibold">Log</h3><pre className="selectable overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-panel-2 px-3 py-2.5 font-mono text-xs leading-relaxed">{r.log.map((l) => `${clock(l.at)}  ${l.text}`).join("\n")}</pre></div>}
    </Dialog>
  );
}

function PlanDialog({ plan, repos, reloadRepos, onClose, onSaved }: { plan: Plan | null; repos: Repository[]; reloadRepos: () => void; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(plan?.name ?? "Management Server backup");
  const [repo, setRepo] = useState(plan ? plan.repository ?? "" : repos[0]?.id ?? "");
  // Jobs from before shared repositories keep storage of their own.
  const [dest, setDest] = useState<Storage | null>(plan && !plan.repository ? plan.destination : null);
  const [schedule, setSchedule] = useState<Schedule>({ ...NEW_SCHEDULE, ...plan?.schedule });
  const [retention, setRetention] = useState<Retention>(plan?.retention ?? { keep_last: 14, max_age_days: 0, keep_daily: 0, keep_weekly: 0, keep_monthly: 0 });
  const [encrypt, setEncrypt] = useState(plan?.encrypt ?? true);
  const [pass, setPass] = useState(plan?.has_passphrase ? KEEP : "");
  const [pass2, setPass2] = useState(plan?.has_passphrase ? KEEP : "");
  const [enabled, setEnabled] = useState(plan?.enabled ?? true);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const passOk = !encrypt || (pass === KEEP && pass2 === KEEP) || (pass.length >= 12 && pass === pass2);
  const num = (k: keyof Retention) => ({ type: "number", min: 0, value: retention[k] ?? 0, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRetention({ ...retention, [k]: Math.max(0, Math.round(Number(e.target.value)) || 0) }) });
  const save = async () => {
    setBusy(true); setError("");
    const body = { name, ...(dest ? { destination: dest } : { repository: repo }), schedule, retention, encrypt, passphrase: pass === KEEP ? "" : pass, enabled };
    try { if (plan) await put(`/backups/plans/${plan.id}`, body); else await post("/backups/plans", body); toast("good", "Backup job saved"); onSaved(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} wide title={plan ? `Edit ${plan.name}` : "New Management Server backup job"}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name.trim() || !passOk || (!dest && !repo)} onClick={() => void save()}>{plan ? "Save" : "Create job"}</Button></>}>
      <p className="text-[13px] text-ink-3">Backs up the directory, Group Policy, scripts, keys and certificate. Everything needed to rebuild this server.</p>
      <Field label="Job name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="flex items-end gap-2">
        <div className="flex-1"><Field label="Backup repository"><Select value={dest ? "own" : repo} onChange={(e) => { if (e.target.value === "own") setDest(plan!.destination); else { setDest(null); setRepo(e.target.value); } }}>
          {!repos.length && !dest && <option value="">No repositories yet</option>}{plan && !plan.repository && <option value="own">Only for this job: {STORAGE[plan.destination.type]?.label}</option>}{repos.map((r) => <option key={r.id} value={r.id}>{r.name} · {STORAGE[r.destination.type]?.label}</option>)}</Select></Field></div>
        <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Add repository</Button>
      </div>
      <p className="!mt-1.5 text-xs text-ink-3">Pick storage that isn't on this server, so the backup survives if the server is lost.</p>
      {dest && <div className="space-y-3 rounded-xl border border-line p-3"><StorageFields value={dest} onChange={setDest} /></div>}
      <ScheduleFields value={schedule} onChange={setSchedule} clock="server's local time" />
      <div className="grid gap-3 sm:grid-cols-2 narrow:grid-cols-1">
        <Field label="Restore points to keep" hint="0 keeps every backup."><Input {...num("keep_last")} /></Field>
        <Field label="Delete backups older than (days)" hint="0 means no age limit."><Input {...num("max_age_days")} /></Field>
      </div>
      <details className="rounded-xl border border-line p-3 text-[13px]" open={!!(retention.keep_daily || retention.keep_weekly || retention.keep_monthly)}>
        <summary className="cursor-pointer text-ink-2">Also keep daily, weekly and monthly restore points</summary>
        <div className="mt-3 grid grid-cols-3 gap-3"><Field label="Daily"><Input {...num("keep_daily")} /></Field><Field label="Weekly"><Input {...num("keep_weekly")} /></Field><Field label="Monthly"><Input {...num("keep_monthly")} /></Field></div>
      </details>
      <div className="rounded-xl border border-line p-3">
        <Switch checked={encrypt} onChange={setEncrypt} label={<span><b>Encrypt backups</b> (recommended)</span>} />
        {encrypt ? <div className="mt-3 grid gap-3 sm:grid-cols-2 narrow:grid-cols-1">
          <Field label="Passphrase" hint="At least 12 characters. Keep it somewhere else: without it, the backup can't be restored."><Input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} onFocus={() => { if (pass === KEEP) { setPass(""); setPass2(""); } }} /></Field>
          <Field label="Confirm passphrase" hint={pass2 && pass !== pass2 ? "Passphrases don't match" : undefined}><Input type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>
        </div> : <p className="mt-2 text-xs text-warn">Unencrypted backups contain the key that decrypts every user's password. Anyone who gets the file gets your directory.</p>}
      </div>
      <Switch checked={enabled} onChange={setEnabled} label="Enabled (scheduled backups run)" />
      <p className={cx("text-xs", error ? "text-bad" : "text-ink-3")}>{error || "Failed backups are retried after 5 minutes, 15 minutes and an hour. After three failures in a row, an alert goes to the Audit Log and to any webhook, Slack or Teams integration. If the server was off when a backup was due, it runs as soon as the server starts."}</p>
      {adding && <RepositoryDialog repository={null} onClose={() => setAdding(false)} onSaved={(r) => { setAdding(false); reloadRepos(); setDest(null); setRepo(r.id); }} />}
    </Dialog>
  );
}
