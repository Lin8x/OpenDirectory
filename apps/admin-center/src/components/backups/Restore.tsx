// Restore a restore point, or a part of it, to the endpoint it came from or
// to another one. A test restore reads everything back and changes nothing.
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, File, Folder, FolderUp } from "lucide-react";
import { get, post } from "../../lib/api";
import { bytes } from "../../lib/format";
import { useQuery } from "../../lib/hooks";
import { CONTENT, MIN_AGENT, platformLabel, platformOf, plural, when, type BackupOverview, type BackupPart, type Content, type RestorePoint } from "../../lib/backups";
import type { Endpoint, Job } from "../../lib/types";
import { Button, Callout, Dialog, Field, Input, Loading, Select, Spinner, cx } from "../ui";
import { Option } from "./shared";

const FILES: Content[] = ["users", "files", "whole_computer", "containers", "proxmox_host", "phone_files"];
/** Restoring these over a running system would break it. */
const SYSTEM: Content[] = ["whole_computer", "proxmox_host"];
const group = (c: Content) => (FILES.includes(c) ? "files" : c);
const key = (r: RestorePoint) => `${r.repo_id}/${r.id}`;

export function RestoreDialog({ overview, endpoints, source, point, toOther, repoName, onClose }: {
  overview: BackupOverview; endpoints: Endpoint[]; repoName: (repoId: string) => string;
  source?: string; point?: RestorePoint; toOther?: boolean; onClose: () => void;
}) {
  const sources = useMemo(() => [...new Map(overview.repos.filter((r) => overview.runs.some((x) => x.repo_id === r.id)).map((r) => [r.endpoint_id, r.hostname]))].sort((a, b) => a[1].localeCompare(b[1])), [overview]);
  const [src, setSrc] = useState(source ?? sources[0]?.[0] ?? "");
  const points = useMemo(() => {
    const ids = overview.repos.filter((r) => r.endpoint_id === src).map((r) => r.id);
    return overview.runs.filter((r) => ids.includes(r.repo_id)).sort((a, b) => b.taken_at.localeCompare(a.taken_at));
  }, [overview, src]);
  const [chosen, setChosen] = useState(point ? key(point) : "");
  const p = points.find((x) => key(x) === chosen) ?? points[0];
  const targets = useMemo(() => endpoints.filter((e) => !e.unenrolled_at).sort((a, b) => a.hostname.localeCompare(b.hostname)), [endpoints]);
  const [to, setTo] = useState(toOther ? "" : src);
  const [sel, setSel] = useState<string[]>([]);
  const [path, setPath] = useState("");
  const [where, setWhere] = useState<"folder" | "original">(toOther ? "original" : "folder");
  const [folder, setFolder] = useState("");
  const [asUser, setAsUser] = useState("");
  const [existing, setExisting] = useState<"keep_both" | "replace" | "skip">("keep_both");
  const [apps, setApps] = useState(false);
  const [job, setJob] = useState<{ job: Job; test: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pointKey = p ? key(p) : "";
  // One part, or the people's files when moving to another endpoint.
  useEffect(() => {
    const parts = p?.parts ?? [], first = parts.length === 1 ? parts : toOther ? parts.filter((x) => x.content === "users" || x.content === "phone_files") : [];
    setSel(first.map((x) => x.id)); setPath(""); setError("");
  }, [pointKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const parts = p?.parts.filter((x) => sel.includes(x.id)) ?? [];
  const groups = [...new Set(parts.map((x) => group(x.content)))];
  const one = parts.length === 1 && group(parts[0]!.content) === "files" ? parts[0]! : null;
  const target = targets.find((e) => e.id === to), origin = endpoints.find((e) => e.id === src);
  const sameOs = !target || !origin || target.os === origin.os;
  const people = parts.some((x) => x.content === "users");
  const original = where === "original";
  const isDb = groups[0] === "databases", isGuest = groups[0] === "guests";
  const full = /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(folder.trim());

  const problem = !p ? "There are no restore points yet"
    : !to ? "Select the target endpoint"
    : !parts.length ? "Select what to restore"
    : !original && !full ? "Enter the folder's full path"
    : original && groups.length > 1 ? "Restore files, databases and virtual machines one kind at a time, or choose an alternate location"
    : original && parts.some((x) => SYSTEM.includes(x.content)) && !path ? "Pick a file or folder, or choose an alternate location. An entire system can't be restored over the one that's running"
    : original && parts.some((x) => x.content === "command") ? "Choose an alternate location for the output of a custom command"
    : original && isGuest && target && platformOf(target) !== "proxmox_ve" ? "Virtual machines go back to a Proxmox VE host. Choose an alternate location to save the backup file instead" : "";

  const start = async (test: boolean) => {
    setBusy(true); setError("");
    try {
      const options = { folder: original ? "" : folder.trim(), as_user: original && one?.content === "users" ? asUser.trim() : "", existing: original && isDb ? "replace" : isGuest && existing === "skip" ? "keep_both" : existing, apps: people && sameOs && apps, test };
      const j = await post<Job>(`/device-backups/repos/${p!.repo_id}/runs/${p!.id}/restore`, { endpoint: to, parts: sel, path: one ? path : "", options });
      setJob({ job: j, test });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  if (job) return <Progress key={job.job.id} {...job} target={target!} busy={busy} error={error} onBack={() => { setJob(null); setError(""); }} onRestore={() => void start(false)} onClose={onClose} />;
  return (
    <Dialog open wide onClose={onClose} title={toOther ? "Restore to another endpoint" : p ? `Restore from ${when(p.taken_at)}` : "Restore"}
      footer={<><Button onClick={onClose}>Cancel</Button><Button disabled={!!problem} loading={busy} onClick={() => void start(false)}>Restore without testing</Button><Button variant="primary" disabled={!!problem} loading={busy} onClick={() => void start(true)}>Run test restore</Button></>}>
      {!p ? <p className="text-sm text-ink-3">There are no restore points yet.</p> : <>
        {(toOther || !point) && <div className="grid gap-3 sm:grid-cols-2 narrow:grid-cols-1">
          <Field label="Source endpoint"><Select value={src} onChange={(e) => { setSrc(e.target.value); setChosen(""); }}>{sources.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select></Field>
          <Field label="Restore point"><Select value={pointKey} onChange={(e) => setChosen(e.target.value)}>{points.map((x) => <option key={key(x)} value={key(x)}>{when(x.taken_at)} · {repoName(x.repo_id)}{x.problem ? " · incomplete" : ""}</option>)}</Select></Field>
        </div>}
        {p.problem && <Callout tone="warn" title="This restore point is incomplete">{p.problem}</Callout>}

        <fieldset className="space-y-1.5"><legend className="mb-1.5 text-[13px] font-medium">Items to restore</legend>
          {p.parts.map((x) => <Option key={x.id} checked={sel.includes(x.id)} onChange={() => { setSel(sel.includes(x.id) ? sel.filter((i) => i !== x.id) : [...sel, x.id]); setPath(""); }}
            title={partName(x)} about={`${bytes(x.total_bytes)}${x.files > 1 ? ` · ${plural(x.files, "file")}` : ""}${x.unreadable ? ` · ${plural(x.unreadable, "file")} couldn't be read` : ""}`} />)}
        </fieldset>
        {one && <Browser key={`${pointKey}/${one.id}`} point={p} part={one} value={path} onChange={setPath} />}

        <Field label="Target endpoint" hint={target && !target.online ? `${target.hostname} is offline. The restore starts when it's back.` : undefined}>
          <Select value={to} onChange={(e) => setTo(e.target.value)}>{!to && <option value="">Select an endpoint</option>}{targets.map((e) => <option key={e.id} value={e.id}>{e.hostname}{e.id === src ? " (where it came from)" : ""} · {platformLabel[platformOf(e)]}</option>)}</Select>
        </Field>
        {!sameOs && <Callout tone="info">{target!.hostname} runs {platformLabel[platformOf(target!)]} and the backup is from {platformLabel[platformOf(origin!)]}. Files are copied, but most app settings won't work there.</Callout>}

        <fieldset className="space-y-1.5"><legend className="mb-1.5 text-[13px] font-medium">Restore destination</legend>
          <Option type="radio" name="where" checked={!original} onChange={() => setWhere("folder")} title="Alternate location" about="A folder you choose. Nothing that's there now is replaced.">
            <Field label="Folder" hint="The full path on the target endpoint. It's created if it doesn't exist."><Input className="font-mono" value={folder} placeholder={target?.os === "windows" ? "C:\\Restored" : target?.os === "android" ? "/storage/emulated/0/Restored" : "/srv/restored"} onChange={(e) => setFolder(e.target.value)} /></Field>
          </Option>
          <Option type="radio" name="where" checked={original} onChange={() => setWhere("original")} title={isGuest ? "Proxmox VE" : isDb ? "The database server" : "Original location"}
            about={isGuest ? "Recreates the virtual machine or container. It isn't started." : isDb ? "Loads the backup into the running database server." : people ? "Each person's files go back to their own home folder." : "Where the files came from."}>
            {isGuest && <><Option type="radio" name="guest" checked={existing !== "replace"} onChange={() => setExisting("keep_both")} title="Keep the current one" about="If its ID is in use, the restored guest gets the next free ID and new network addresses." />
              <Option type="radio" name="guest" checked={existing === "replace"} onChange={() => setExisting("replace")} title="Overwrite the current one" about="Everything on it since this backup is lost." /></>}
            {isDb && <Callout tone="warn">The databases in the backup replace the ones on the server. Changes made since then are lost.</Callout>}
            {groups[0] === "files" && <Field label="If a file already exists" hint={existing === "replace" ? "Changes made to those files since the backup are lost." : undefined}><Select value={existing} onChange={(e) => setExisting(e.target.value as typeof existing)}><option value="keep_both">Keep both</option><option value="replace">Overwrite</option><option value="skip">Skip</option></Select></Field>}
            {one?.content === "users" && <Field label="Restore to a different account (optional)" hint="The account must exist on the target endpoint. If the backup holds more than one person, pick that person's folder above first."><Input value={asUser} placeholder="Same person" onChange={(e) => setAsUser(e.target.value)} /></Field>}
          </Option>
        </fieldset>
        {people && <Option checked={apps && sameOs} disabled={!sameOs} onChange={() => setApps(!apps)} title="Applications" about={sameOs ? "Install the same applications in their current versions, as far as the package manager has them." : "Not available between different operating systems."} />}
        {problem && <p className="text-xs text-ink-3">{problem}.</p>}
        {error && <Callout tone="warn" title="The restore didn't start">{error}</Callout>}
        <p className="text-xs leading-relaxed text-ink-3">A test restore reads every file back, checks it and lists what would happen. It changes nothing on the endpoint. Saved browser passwords, Windows Hello, keychains and app licenses are tied to the old device and need signing in again. Restoring needs Endpoint Agent {MIN_AGENT} or later.</p>
      </>}
    </Dialog>
  );
}

export const partName = (x: BackupPart) => (x.item ? `${x.content === "guests" ? "Guest " : ""}${x.item}` : CONTENT[x.content]?.label ?? x.content);

interface Entry { name: string; folder: boolean; size: number }
function Browser({ point, part, value, onChange }: { point: RestorePoint; part: BackupPart; value: string; onChange: (p: string) => void }) {
  const [open, setOpen] = useState(false);
  const [dir, setDir] = useState("");
  const q = useQuery<Entry[]>(open ? `/device-backups/repos/${point.repo_id}/runs/${point.id}/browse?part=${encodeURIComponent(part.id)}&path=${encodeURIComponent(dir)}` : null);
  const [stale, setStale] = useState(true);
  useEffect(() => setStale(true), [dir]);
  useEffect(() => { if (q.data || q.error) setStale(false); }, [q.data, q.error]);
  const go = (d: string) => { setDir(d); q.setData(null); };
  const crumbs = dir ? dir.split("/") : [];
  const join = (n: string) => (dir ? `${dir}/${n}` : n);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 text-[13px]"><span className="text-ink-3">Restore:</span><span className="selectable min-w-0 break-all font-mono text-xs">{value || "everything in it"}</span>
        <Button size="sm" onClick={() => setOpen(!open)}>{open ? "Hide files" : "Browse files"}</Button>{value && <Button size="sm" variant="ghost" onClick={() => onChange("")}>Everything</Button>}</div>
      {open && <div className="overflow-hidden rounded-lg border border-line">
        <div className="flex flex-wrap items-center gap-0.5 border-b border-line/70 px-2.5 py-1.5 text-xs">
          <button className="rounded px-1 text-accent hover:underline" onClick={() => go("")}>{CONTENT[part.content].label}</button>
          {crumbs.map((c, i) => <span key={i} className="flex items-center gap-0.5"><ChevronRight className="size-3 text-ink-3" /><button className="rounded px-1 text-accent hover:underline" onClick={() => go(crumbs.slice(0, i + 1).join("/"))}>{c}</button></span>)}
        </div>
        <div className="max-h-56 overflow-y-auto py-1">
          {q.error && !stale ? <p className="px-3 py-3 text-xs text-bad">{q.error}</p> : !q.data ? <div className="px-3 py-3"><Loading label="Opening the backup…" /></div> : <>
            {dir && <button onClick={() => go(crumbs.slice(0, -1).join("/"))} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-fill/60"><FolderUp className="size-4 text-ink-3" />Up</button>}
            {!q.data.length && <p className="px-3 py-2 text-xs text-ink-3">This folder is empty.</p>}
            {q.data.map((e) => { const p = join(e.name); return (
              <div key={e.name} className={cx("flex items-center gap-2 px-3 py-1 text-[13px]", value === p && "bg-accent-soft/60")}>
                <button disabled={!e.folder} onClick={() => go(p)} className={cx("flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left", e.folder && "hover:underline")}>{e.folder ? <Folder className="size-4 shrink-0 text-accent" /> : <File className="size-4 shrink-0 text-ink-3" />}<span className="truncate">{e.name}</span></button>
                {!e.folder && <span className="text-xs text-ink-3">{bytes(e.size)}</span>}
                <Button size="sm" variant="ghost" onClick={() => onChange(p)} aria-label={`Select ${e.name}`}>{value === p ? "Selected" : "Select"}</Button>
              </div>); })}
          </>}
        </div>
      </div>}
    </div>
  );
}

function Progress({ job: first, test, target, busy, error, onBack, onRestore, onClose }: { job: Job; test: boolean; target: Endpoint; busy: boolean; error: string; onBack: () => void; onRestore: () => void; onClose: () => void }) {
  const [j, setJ] = useState(first);
  const done = j.status !== "queued" && j.status !== "running", ok = j.status === "succeeded";
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => { get<Job>(`/jobs/${first.id}`).then(setJ).catch(() => {}); }, 2000);
    return () => clearInterval(t);
  }, [done, first.id]);
  const what = test ? "Test restore" : "Restore";
  return (
    <Dialog open wide onClose={onClose} title={`${what} to ${target.hostname}`} footer={<>
      {done && <Button onClick={onBack}>Back</Button>}<Button variant={done && test && ok ? "secondary" : "primary"} onClick={onClose}>Close</Button>
      {done && test && ok && <Button variant="primary" loading={busy} onClick={onRestore}>Restore to {target.hostname}</Button>}</>}>
      {!done ? <>
        <p className="flex items-center gap-2 text-sm"><Spinner />{j.status === "running" ? `${what} is running on ${target.hostname}…` : target.online ? `Waiting for ${target.hostname} to start…` : `${target.hostname} is offline. It starts when the endpoint is back.`}</p>
        <p className="text-xs text-ink-3">You can close this. The result also appears in the endpoint's job history under Remote scripts, and in the Audit Log.</p>
      </> : <Callout tone={ok ? "good" : "warn"} title={ok ? (test ? `Test passed. Nothing on ${target.hostname} was changed` : "Restore finished") : j.status === "cancelled" ? "Cancelled" : test ? "The test found a problem" : "The restore failed"}>
        <pre className="selectable mt-1 whitespace-pre-wrap break-words font-sans text-[13px]">{j.output || "No details."}</pre>
      </Callout>}
      {error && <Callout tone="warn" title="The restore didn't start">{error}</Callout>}
    </Dialog>
  );
}
