// A backup job: which endpoints, what, where to, when, and what is kept.
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Archive, Boxes, CalendarClock, ChevronRight, Database, Files, Folder, HardDrive, HardDriveUpload, Info, Layers, LifeBuoy, ListChecks, Monitor, Plus, Search, Users } from "lucide-react";
import { del, post, put } from "../../lib/api";
import { useQuery } from "../../lib/hooks";
import {
  CONTENT, CONTENTS, DRIVES_AGENT, KEEP_RULES, MIN_AGENT, PRESETS, ageText, autoName, chosen, contentsFor, keepText, keptAges, list, platformLabel, platformOf, plural, scheduleText,
  type BackupJob, type BackupOverview, type Content, type GuestChoice, type JobInput, type Keep, type Platform, type Preset, type Repository, type Schedule,
} from "../../lib/backups";
import type { Disk, Endpoint, OrgUnit } from "../../lib/types";
import { ouPath } from "../../pages/Users";
import { Button, Callout, Card, Confirm, ErrorNote, Field, Input, Loading, OsIcon, PageHeader, Select, Textarea, cx, useToast } from "../ui";
import { Locations } from "./Locations";
import { RepositoryDialog, RepositoryPlace } from "./Repositories";
import { Choice, NEW_SCHEDULE, Option, ScheduleFields } from "./shared";

const PRESET_ICON: Record<Preset, React.ReactNode> = { everything: <Layers />, peoples_files: <Users />, apps_and_databases: <Database />, virtual_machines: <Boxes />, disaster_recovery: <LifeBuoy /> };
const ALL_GUESTS: GuestChoice = { pick: "all", ids: [], mode: "snapshot" };
const NEW_JOB: JobInput = {
  name: "", enabled: true, scope: { type: "endpoints", ids: [] },
  what: { preset: null, contents: [], paths: [], exclude: [], command: "", guests: ALL_GUESTS },
  destinations: [], schedule: NEW_SCHEDULE, keep: { last: 3, hourly: 0, daily: 7, weekly: 4, monthly: 6, yearly: 0 },
};
const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);
const flip = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

export default function JobEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const jobs = useQuery<BackupJob[]>("/device-backups/jobs");
  const repos = useQuery<Repository[]>("/device-backups/destinations");
  const endpoints = useQuery<Endpoint[]>("/endpoints");
  const ous = useQuery<OrgUnit[]>("/ous");
  const overview = useQuery<BackupOverview>("/device-backups");
  const failed = [jobs, repos, endpoints, ous].find((q) => q.error && !q.data);
  if (failed) return <ErrorNote message={`Couldn't load the backup job: ${failed.error}`} onRetry={() => void failed.reload()} />;
  if (!jobs.data || !repos.data || !endpoints.data || !ous.data) return <Loading />;
  const job = id ? jobs.data.find((j) => j.id === id) : null;
  if (id && !job) return <ErrorNote message="This backup job no longer exists." />;
  const from = params.get("endpoint");
  const start: JobInput = job
    ? { name: job.auto_name ? "" : job.name, enabled: job.enabled, scope: job.scope, what: { ...job.what, guests: job.what.guests ?? ALL_GUESTS }, destinations: job.destinations, schedule: { ...NEW_SCHEDULE, ...job.schedule }, keep: job.keep }
    : { ...NEW_JOB, scope: { type: "endpoints", ids: from ? [from] : [] }, what: { ...NEW_JOB.what, preset: from ? "everything" : null }, destinations: repos.data.slice(0, 1).map((r) => r.id) };
  return <Editor key={id ?? "new"} job={job ?? null} start={start} others={jobs.data.filter((j) => j.id !== id).map((j) => j.name.toLowerCase())}
    repos={repos.data} reloadRepos={() => void repos.reload()} endpoints={endpoints.data.filter((e) => !e.unenrolled_at)} ous={ous.data} overview={overview.data} />;
}

function Editor({ job, start, others, repos, reloadRepos, endpoints, ous, overview }: {
  job: BackupJob | null; start: JobInput; others: string[]; repos: Repository[]; reloadRepos: () => void; endpoints: Endpoint[]; ous: OrgUnit[]; overview: BackupOverview | null;
}) {
  const nav = useNavigate();
  const toast = useToast();
  const [j, setJ] = useState(start);
  // Typed text is kept as typed; the job gets the clean lines.
  const [text, setText] = useState({ paths: start.what.paths.join("\n"), exclude: start.what.exclude.join("\n"), guests: start.what.guests.ids.join(", ") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [repo, setRepo] = useState<Repository | "new" | null>(null);
  const drives = useQuery<Disk[]>("/device-backups/drives").data ?? [];
  const set = (v: Partial<JobInput>) => { setJ((x) => ({ ...x, ...v })); setError(""); };
  const setWhat = (v: Partial<JobInput["what"]>) => set({ what: { ...j.what, ...v } });

  const within = useMemo(() => {
    const inside = (ou: string | null, ids: string[]): boolean => {
      for (let cur = ou, n = 0; cur && n < 32; n++) { if (ids.includes(cur)) return true; cur = ous.find((o) => o.id === cur)?.parent_id ?? null; }
      return false;
    };
    return (e: Endpoint) => j.scope.type === "all" || (j.scope.type === "endpoints" ? j.scope.ids.includes(e.id) : inside(e.ou_id, j.scope.ids));
  }, [j.scope, ous]);
  const members = endpoints.filter(within);
  const platforms = [...new Set(members.map(platformOf))];
  const picked = chosen(j.what);
  const custom = Object.keys(j.what.locations ?? {}).length > 0;
  const uncovered = members.filter((e) => (picked.length || custom) && !contentsFor(j.what, e).length);
  const ownChoices = members.filter((e) => start.what.locations?.[e.id]);
  const outdated = members.filter((e) => job?.devices.find((d) => d.id === e.id)?.agent_too_old);
  const suggested = j.scope.type === "all" ? "All endpoints"
    : autoName(j.scope.type === "endpoints" ? j.scope.ids.map((i) => endpoints.find((e) => e.id === i)?.hostname ?? "").filter(Boolean) : j.scope.ids.map((i) => ous.find((o) => o.id === i)?.name ?? "").filter(Boolean));
  const nameTaken = !!j.name.trim() && others.includes(j.name.trim().toLowerCase());
  const guests = text.guests.split(/[\s,;]+/).filter(Boolean);
  const guestsOk = guests.every((g) => /^\d+$/.test(g));
  const usesGuests = picked.includes("guests") && platforms.includes("proxmox_ve");

  const problem = j.scope.type !== "all" && !j.scope.ids.length ? "Select at least one endpoint or organizational unit"
    : !picked.length && !custom ? "Choose what to back up"
    : j.what.contents.includes("files") && !lines(text.paths).length && !custom ? "Add at least one file or folder"
    : j.what.contents.includes("command") && !j.what.command.trim() ? "Enter the command to run"
    : usesGuests && j.what.guests.pick !== "all" && (!guests.length || !guestsOk) ? "Enter guest IDs as numbers, for example 100, 105"
    : !j.destinations.length ? "Select a backup repository"
    : nameTaken ? "Another backup job has that name" : "";

  const locations = Object.fromEntries(Object.entries(j.what.locations ?? {}).filter(([id]) => members.some((e) => e.id === id)));
  const body = (): JobInput => ({ ...j, name: j.name.trim(), what: { ...j.what, locations, paths: lines(text.paths), exclude: lines(text.exclude), guests: { ...j.what.guests, ids: guestsOk ? guests.map(Number) : [] } } });
  const save = async (patch: Partial<JobInput> = {}, message?: string) => {
    setBusy(true); setError("");
    try {
      const b = { ...body(), ...patch };
      const r = job ? await put<BackupJob>(`/device-backups/jobs/${job.id}`, b) : await post<BackupJob>("/device-backups/jobs", b);
      toast("good", message ?? (job ? "Backup job saved" : `${r.name} created. ${b.schedule.frequency === "manual" ? "It runs when you choose Run now." : `It runs ${scheduleText(b.schedule).toLowerCase()}.`}`));
      nav("/backups?tab=jobs");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const title = job ? job.name : "New backup job";
  return (
    <>
      <nav className="mb-3 flex items-center gap-1 text-sm text-ink-3"><Link to="/backups?tab=jobs" className="hover:text-ink">Backup jobs</Link><ChevronRight className="size-3.5" /><span className="truncate">{title}</span></nav>
      <PageHeader title={title} subtitle={`${scheduleText(j.schedule)}. ${keepText(j.keep)}.`} actions={<>
        {job && <><Button loading={busy} onClick={() => void save({ enabled: !j.enabled }, j.enabled ? "Backup job disabled" : "Backup job enabled")} disabled={!!problem}>{j.enabled ? "Disable" : "Enable"}</Button><Button onClick={() => setRemoving(true)}>Delete</Button></>}
        <Button onClick={() => nav(-1)}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!!problem} title={problem || undefined} onClick={() => void save()}>{job ? "Save" : "Create job"}</Button>
      </>} />
      {error && <div className="mb-4"><Callout tone="warn" title="The job wasn't saved">{error}</Callout></div>}
      {job && !job.enabled && <div className="mb-4"><Callout tone="warn">This job is disabled, so it doesn't run. Its restore points are kept.</Callout></div>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <Card icon={<Monitor />} title="Endpoints">
            <div className="space-y-4">
              <Field label="Job name" hint={nameTaken ? "Another backup job has that name." : j.name ? undefined : "Leave it empty to name the job after its endpoints."}><Input value={j.name} placeholder={suggested || "Named after the endpoints you choose"} onChange={(e) => set({ name: e.target.value })} /></Field>
              <Choice label="Endpoints" value={j.scope.type} onChange={(t) => t !== j.scope.type && set({ scope: t === "all" ? { type: "all" } : { type: t, ids: [] } })}
                options={[["endpoints", "Select endpoints"], ["org_units", "By organizational unit"], ["all", "All endpoints"]]} />
              {j.scope.type === "endpoints" && <Tree noun="endpoints" value={j.scope.ids} onChange={(ids) => set({ scope: { type: "endpoints", ids } })}
                items={endpoints.map((e) => ({ id: e.id, label: e.hostname, sub: platformLabel[platformOf(e)], icon: <OsIcon os={e.os} className="size-4" /> }))} />}
              {j.scope.type === "org_units" && <><Tree noun="organizational units" value={j.scope.ids} onChange={(ids) => set({ scope: { type: "org_units", ids } })}
                items={ous.map((o) => ({ id: o.id, label: ouPath(ous, o.id), sub: "", icon: <Folder className="size-4 text-ink-3" /> })).sort((a, b) => a.label.localeCompare(b.label))} />
                <p className="text-xs text-ink-3">Includes the units inside them, and endpoints that join later.</p></>}
              {j.scope.type === "all" && <p className="text-xs text-ink-3">Endpoints enrolled later are included automatically.</p>}
            </div>
          </Card>

          <Card icon={<Files />} title="Backup scope" subtitle={platforms.length ? `Choices that fit ${list(platforms.map((p) => platformLabel[p]))}` : "Select endpoints to narrow this down"}>
            <ScopeFields j={j} setWhat={setWhat} text={text} setText={(t) => { setText((x) => ({ ...x, ...t })); setError(""); }} platforms={platforms} picked={picked} guestsOk={guestsOk} known={knownGuests(overview, members)} />
            {uncovered.length > 0 && <div className="mt-3"><Callout tone="warn">Nothing chosen here applies to {list(uncovered.slice(0, 5).map((e) => e.hostname).concat(uncovered.length > 5 ? [plural(uncovered.length - 5, "other")] : []))}, so {uncovered.length > 1 ? "they stay" : "it stays"} without a backup.</Callout></div>}
          </Card>

          {/* Only for jobs that already have such choices, so they can be seen and cleared. */}
          {ownChoices.length > 0 && <Card icon={<HardDrive />} title="Endpoints with their own drives" subtitle="These don't follow the backup scope above">
            <Locations what={j.what} jobPaths={lines(text.paths)} members={ownChoices} onChange={(locations) => setWhat({ locations })} />
          </Card>}

          <Card icon={<HardDriveUpload />} title="Backup repositories" subtitle="The drive, share or cloud storage that backups go to. Select more than one for an off-site copy (3-2-1 rule)." actions={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setRepo("new")}>Add repository</Button>}>
            {repos.length ? <div className="space-y-1.5">{repos.map((r) => <Option key={r.id} checked={j.destinations.includes(r.id)} onChange={() => set({ destinations: flip(j.destinations, r.id) })} title={r.name} about={<RepositoryPlace repository={r} drives={drives} />}>
              <Button size="sm" onClick={() => setRepo(r)}>{r.destination.type === "local" ? "Change drive or folder" : "Edit repository"}</Button>
            </Option>)}</div>
              : <p className="text-sm text-ink-3">No backup repositories yet. Add the storage that backups go to.</p>}
          </Card>

          <Card icon={<CalendarClock />} title="Schedule">
            <ScheduleFields value={j.schedule} onChange={(schedule: Schedule) => set({ schedule })} clock="endpoint's local time" />
            <p className="mt-3 text-xs text-ink-3">If an endpoint is off when a backup is due, the backup runs once as soon as it's on again.</p>
          </Card>

          <Card icon={<Archive />} title="Retention policy" subtitle="Older restore points are pruned with the same rules as Proxmox VE"><Retention keep={j.keep} schedule={j.schedule} onChange={(keep) => set({ keep })} /></Card>
        </div>

        <div className="space-y-5">
          <Card icon={<ListChecks />} title="Summary">
            {members.length ? <ul className="space-y-1.5 text-[13px]">
              {members.slice(0, 8).map((e) => { const c = contentsFor(j.what, e); return <li key={e.id}><b className="font-medium">{e.hostname}</b>: {c.length ? <span className="text-ink-2">{c.map((x) => CONTENT[x].label).join(", ")}</span> : <span className="text-warn">nothing selected</span>}</li>; })}
              {members.length > 8 && <li className="text-ink-3">and {plural(members.length - 8, "more endpoint")}</li>}
            </ul> : <p className="text-[13px] text-ink-3">No endpoints selected yet.</p>}
            {problem && <p className="mt-3 border-t border-line/70 pt-3 text-xs text-ink-3">Still needed: {problem.charAt(0).toLowerCase() + problem.slice(1)}.</p>}
          </Card>
          {outdated.length > 0 && <Callout tone="warn" title={`Update ${plural(outdated.length, "endpoint")}`}>{list(outdated.slice(0, 5).map((e) => e.hostname))} {outdated.length > 1 ? "need" : "needs"} Endpoint Agent {outdated.some((e) => job?.devices.find((d) => d.id === e.id)?.drives?.length) ? DRIVES_AGENT : MIN_AGENT} or later. Agents update by themselves unless that's turned off, and backups start afterwards.</Callout>}
          <Limits platforms={platforms} picked={picked} guests={j.what.guests} />
          <Card icon={<Info />} title="How it works">
            <ul className="list-disc space-y-1.5 pl-4 text-[13px] leading-relaxed text-ink-2">
              <li><b>Encryption:</b> every endpoint encrypts its backups before they leave it. The repository can't read them. This server keeps the keys, so back up the server too.</li>
              <li><b>Backup cache:</b> if the repository or this server can't be reached, the endpoint keeps the encrypted backup and sends it later. It stops before its disk is full.</li>
              <li><b>Verification:</b> part of the stored data is read back and checked every week.</li>
              <li><b>Alerts:</b> 3 failures in a row, a backup more than a day overdue or a failed verification go to the Audit Log and to Slack, Teams and webhooks.</li>
            </ul>
          </Card>
        </div>
      </div>

      {repo && <RepositoryDialog repository={repo === "new" ? null : repo} onClose={() => setRepo(null)} onSaved={(r) => { setRepo(null); reloadRepos(); if (!j.destinations.includes(r.id)) set({ destinations: [...j.destinations, r.id] }); }} />}
      <Confirm open={removing} onClose={() => setRemoving(false)} danger title={`Delete ${job?.name ?? ""}?`} confirmLabel="Delete job" body="Its scheduled backups stop. Restore points already made are kept, and you can delete them on each endpoint's Backups tab."
        onConfirm={async () => { try { await del(`/device-backups/jobs/${job!.id}`); toast("good", "Backup job deleted"); nav("/backups?tab=jobs"); } catch (e) { toast("bad", (e as Error).message); } }} />
    </>
  );
}

function knownGuests(o: BackupOverview | null, members: Endpoint[]): string[] {
  if (!o) return [];
  const repos = new Set(o.repos.filter((r) => members.some((e) => e.id === r.endpoint_id)).map((r) => r.id));
  return [...new Set(o.runs.filter((r) => repos.has(r.repo_id)).flatMap((r) => r.parts.filter((p) => p.content === "guests").map((p) => p.item)))].sort((a, b) => parseInt(a) - parseInt(b));
}

function Tree({ items, value, onChange, noun }: { items: { id: string; label: string; sub: string; icon: React.ReactNode }[]; value: string[]; onChange: (ids: string[]) => void; noun: string }) {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => `${i.label} ${i.sub}`.toLowerCase().includes(q.trim().toLowerCase()));
  if (!items.length) return <p className="text-sm text-ink-3">There are no {noun} yet.</p>;
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      {items.length > 8 && <div className="relative border-b border-line/70"><Search className="absolute left-2.5 top-2 size-4 text-ink-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${noun}`} aria-label={`Search ${noun}`} className="h-8 w-full bg-transparent pl-8 pr-3 text-[13px] outline-none" /></div>}
      <div className="max-h-60 overflow-y-auto py-1">
        {shown.map((i) => (
          <label key={i.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[13px] hover:bg-fill/60">
            <input type="checkbox" className="size-4 shrink-0" checked={value.includes(i.id)} onChange={() => onChange(flip(value, i.id))} />{i.icon}<span className="min-w-0 flex-1 truncate">{i.label}</span><span className="text-xs text-ink-3">{i.sub}</span>
          </label>
        ))}
        {!shown.length && <p className="px-3 py-3 text-xs text-ink-3">Nothing matches.</p>}
      </div>
      <div className="border-t border-line/70 px-3 py-1.5 text-xs text-ink-3">{value.length ? `${value.length} selected` : "None selected"}</div>
    </div>
  );
}

type Texts = { paths: string; exclude: string; guests: string };
function ScopeFields({ j, setWhat, text, setText, platforms, picked, guestsOk, known }: {
  j: JobInput; setWhat: (v: Partial<JobInput["what"]>) => void; text: Texts; setText: (t: Partial<Texts>) => void; platforms: Platform[]; picked: Content[]; guestsOk: boolean; known: string[];
}) {
  const w = j.what, preset = w.preset ?? null;
  const fits = (c: Content) => !platforms.length || CONTENT[c].on.some((p) => platforms.includes(p));
  const included = preset ? PRESETS[preset].contents : [];
  const toggle = (c: Content) => {
    // Leaving out a part of a preset turns it into a choice of its own.
    if (included.includes(c)) setWhat({ preset: null, contents: picked.filter((x) => x !== c) });
    else setWhat({ contents: flip(w.contents, c) });
  };
  const more: Partial<Record<Content, React.ReactNode>> = {
    files: <Field label="Paths, one per line" hint="A path that doesn't exist on an endpoint is skipped there."><Textarea rows={3} className="font-mono !text-xs" placeholder={"C:\\Data\n/srv"} value={text.paths} onChange={(e) => setText({ paths: e.target.value })} /></Field>,
    command: <Field label="Command" hint="Runs with full rights on the endpoint, in PowerShell on Windows and a shell elsewhere. If it exits with an error, the backup fails."><Input className="font-mono" placeholder="tar c /opt/app/config" value={w.command} onChange={(e) => setWhat({ command: e.target.value })} /></Field>,
    guests: <>
      <Choice label="Guests" value={w.guests.pick} onChange={(pick) => setWhat({ guests: { ...w.guests, pick } })} options={[["all", "All, including new ones"], ["only", "Only these"], ["except", "All except"]]} />
      {w.guests.pick !== "all" && <Field label="Guest IDs" hint={!guestsOk ? <span className="text-bad">Use the numbers from Proxmox VE, separated by commas.</span> : known.length ? `Seen in earlier backups: ${known.join(", ")}` : "The numbers from Proxmox VE, separated by commas."}><Input placeholder="100, 105" value={text.guests} onChange={(e) => setText({ guests: e.target.value })} /></Field>}
      <Field label="Mode"><Select value={w.guests.mode} onChange={(e) => setWhat({ guests: { ...w.guests, mode: e.target.value as GuestChoice["mode"] } })}><option value="snapshot">Snapshot: guests keep running</option><option value="suspend">Suspend: a brief pause</option><option value="stop">Stop: shut down first, most consistent</option></Select></Field>
    </>,
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-1.5 sm:grid-cols-2 narrow:grid-cols-1" role="group" aria-label="Presets">
        {(Object.keys(PRESETS) as Preset[]).filter((p) => p === preset || PRESETS[p].contents.some(fits)).map((p) => (
          <button key={p} type="button" aria-pressed={preset === p} onClick={() => setWhat(preset === p ? { preset: null } : { preset: p, contents: w.contents.filter((c) => (c === "files" || c === "command") && !PRESETS[p].contents.includes(c)) })}
            className={cx("flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0", preset === p ? "border-accent bg-accent-soft/50 [&_svg]:text-accent" : "border-line hover:border-accent/60 [&_svg]:text-ink-3")}>
            {PRESET_ICON[p]}<span><span className="block text-[13px] font-medium">{PRESETS[p].label}</span><span className="block text-xs text-ink-3">{PRESETS[p].about}</span></span>
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-3">{preset === "everything" ? "Endpoints added to this job later are backed up completely too." : preset ? "Change anything below to make it your own." : "Or choose the parts yourself."}</p>
      <div className="space-y-1.5">
        {CONTENTS.map((c) => {
          const on = picked.includes(c), fit = fits(c);
          // What a preset covers on other kinds of endpoint isn't shown.
          if (!fit && !w.contents.includes(c)) return null;
          if (c === "users" && picked.includes("whole_computer") && !w.contents.includes("users")) return null;
          const where = CONTENT[c].on.filter((p) => platforms.includes(p));
          return <Option key={c} checked={on} onChange={() => toggle(c)} title={CONTENT[c].label}
            about={<>{CONTENT[c].about}{!fit ? <span className="block text-warn">None of the selected endpoints has this.</span> : where.length < platforms.length && <span className="block">Applies to {list(where.map((p) => platformLabel[p]))}.</span>}</>}>{more[c]}</Option>;
        })}
      </div>
      {picked.some((c) => ["users", "files", "whole_computer", "phone_files"].includes(c)) && <Field label="Exclusions, one pattern per line" hint="Caches and temporary files in user profiles are always left out."><Textarea rows={3} className="font-mono !text-xs" placeholder={"*.tmp\nnode_modules"} value={text.exclude} onChange={(e) => setText({ exclude: e.target.value })} /></Field>}
    </div>
  );
}

function Retention({ keep, schedule, onChange }: { keep: Keep; schedule: Schedule; onChange: (k: Keep) => void }) {
  const ages = useMemo(() => keptAges(schedule, keep), [schedule, keep]);
  const max = ages?.[ages.length - 1] || 1;
  return (
    <>
      <div className="grid grid-cols-6 gap-2 narrow:grid-cols-3">
        {KEEP_RULES.map(([r, label]) => <Field key={r} label={label}><Input type="number" min={0} max={999} value={keep[r]} onChange={(e) => onChange({ ...keep, [r]: Math.min(999, Math.max(0, Math.round(Number(e.target.value)) || 0)) })} /></Field>)}
      </div>
      {!ages ? <p className="mt-3 text-xs text-warn">Nothing is removed. Storage use keeps growing until the repository is full.</p> : (
        <div className="mt-4">
          <div aria-hidden="true" className="relative h-5 border-b border-line">{ages.slice(0, 400).map((d) => <i key={d} className="absolute bottom-0 h-3 w-[2px] rounded-full bg-accent" style={{ left: `${99.5 - 99 * Math.sqrt(d / max)}%` }} />)}</div>
          <div className="mt-1 flex justify-between text-xs text-ink-3"><span>{ageText(max)} ago</span><span>Now</span></div>
          <p className="mt-2 text-[13px] text-ink-2"><b>About {plural(ages.length, "restore point")} per endpoint once full</b>, going back {ageText(max)}. When a new backup finishes, the ones no rule keeps are removed. Protected restore points always stay and don't count.</p>
        </div>
      )}
    </>
  );
}

function Limits({ platforms, picked, guests }: { platforms: Platform[]; picked: Content[]; guests: GuestChoice }) {
  const has = (p: Platform) => platforms.includes(p), out: [string, string][] = [];
  if (has("windows")) out.push(["Windows", "Files that a program has locked are skipped and counted, so close large mail or database files first. Databases aren't dumped on Windows yet: use a custom command for them."]);
  if (has("macos")) out.push(["macOS", "The agent needs Full Disk Access to read people's folders. To recover a Mac, reinstall macOS, then restore."]);
  if (has("android")) out.push(["Android", "The agent can copy shared files and, with permission, contacts and the call log. It can't copy other apps' data or messages, or the whole phone."]);
  if (has("proxmox_ve") && picked.includes("guests")) out.push(["Proxmox VE", `${guests.mode === "snapshot" ? "Containers need storage that supports snapshots for this mode. " : ""}Bind mounts are never included. On a Proxmox Backup Server they are stored as encrypted data, so restore them here and not from Proxmox VE.`]);
  if (picked.includes("containers") && (has("windows") || has("macos"))) out.push(["Docker Desktop", "Volumes are kept inside Docker's own virtual machine and can't be read. The job names them and fails. Use bind mounts, or a custom command that exports the volumes."]);
  if (picked.some((c) => c === "users" || c === "files" || c === "whole_computer" || c === "phone_files")) out.push(["Privacy", "Administrators can open the files in these backups. If your managed-device notice says that IT can't read files, update it."]);
  if (!out.length) return null;
  return <Card icon={<Info />} title="Limitations"><ul className="space-y-1.5 text-[13px] leading-relaxed text-ink-2">{out.map(([t, x]) => <li key={t}><b>{t}:</b> {x}</li>)}</ul></Card>;
}
