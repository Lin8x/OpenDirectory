// The drives and folders that a job backs up on each endpoint.
import { useState } from "react";
import { HardDrive, Search, Usb } from "lucide-react";
import { drivesOn, isSystemDrive, list, plural, type EndpointLocations, type JobInput } from "../../lib/backups";
import { bytes } from "../../lib/format";
import type { Disk, Endpoint } from "../../lib/types";
import { Button, Field, OsIcon, Textarea } from "../ui";
import { Option } from "./shared";

const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);

export function Locations({ what, jobPaths, members, onChange }: { what: JobInput["what"]; jobPaths: string[]; members: Endpoint[]; onChange: (l: Record<string, EndpointLocations>) => void }) {
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const all = what.locations ?? {};
  const pcs = members.filter((e) => e.os !== "android");
  const found = pcs.filter((e) => e.hostname.toLowerCase().includes(q.trim().toLowerCase()));
  // The ones with their own choices first, so they aren't lost in a long list.
  // Only those from the start: a row must not jump away when it's customized.
  const [first] = useState(() => new Set(Object.keys(all)));
  const shown = [...found.filter((e) => first.has(e.id)), ...found.filter((e) => !first.has(e.id))].slice(0, 50);
  const reset = (id: string) => { const { [id]: _, ...rest } = all; onChange(rest); setOpen(""); };
  if (!pcs.length) return <p className="text-sm text-ink-3">{members.length ? "Phones have no drives to choose from." : "Select endpoints to see their drives."}</p>;
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      {pcs.length > 8 && <div className="relative border-b border-line/70"><Search className="absolute left-2.5 top-2 size-4 text-ink-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search endpoints" aria-label="Search endpoints" className="h-8 w-full bg-transparent pl-8 pr-3 text-[13px] outline-none" /></div>}
      <ul className="max-h-[32rem] divide-y divide-line/70 overflow-y-auto">
        {shown.map((e) => {
          const own = all[e.id], drives = own?.drives ?? drivesOn(what, e), paths = own?.paths ?? (what.contents.includes("files") ? jobPaths : []);
          const text = [...drives, ...paths];
          return (
            <li key={e.id} className="px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <OsIcon os={e.os} className="size-4 shrink-0" />
                <div className="min-w-0 flex-1 text-[13px]"><div className="truncate font-medium">{e.hostname}</div><div className="truncate text-xs text-ink-3">{own ? "Custom" : "Same as the job"}: {text.length ? list(text) : "no drives or folders"}</div></div>
                <Button size="sm" aria-expanded={open === e.id} onClick={() => { if (open === e.id) return setOpen(""); if (!own) onChange({ ...all, [e.id]: { drives, paths } }); setOpen(e.id); }}>{open === e.id ? "Done" : own ? "Edit" : "Customize"}</Button>
              </div>
              {own && open === e.id && <Pick e={e} value={own} onChange={(v) => onChange({ ...all, [e.id]: v })} onReset={() => reset(e.id)} />}
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-3 text-xs text-ink-3">Nothing matches.</li>}
      </ul>
      {found.length > shown.length && <p className="border-t border-line/70 px-3 py-1.5 text-xs text-ink-3">{plural(found.length - shown.length, "more endpoint")}. Search to find them.</p>}
    </div>
  );
}

function Pick({ e, value, onChange, onReset }: { e: Endpoint; value: EndpointLocations; onChange: (v: EndpointLocations) => void; onReset: () => void }) {
  const [text, setText] = useState(value.paths.join("\n"));
  const disks = e.inventory.disks.filter((d) => !d.mount.startsWith("/System/Volumes/"));
  // Picked earlier and not connected now: kept, so it isn't dropped quietly.
  const gone = value.drives.filter((m) => !disks.some((d) => d.mount === m));
  const flip = (m: string) => onChange({ ...value, drives: value.drives.includes(m) ? value.drives.filter((x) => x !== m) : [...value.drives, m] });
  const about = (d: Disk) => [`${bytes(d.total_bytes - d.free_bytes)} used of ${bytes(d.total_bytes)}`, d.file_system, isSystemDrive(d.mount) ? "System drive" : d.removable ? "Removable" : ""].filter(Boolean).join(" · ");
  return (
    <div className="mt-3 space-y-3 pl-[26px] narrow:pl-0">
      <div className="space-y-1.5" role="group" aria-label={`Drives and partitions of ${e.hostname}`}>
        {disks.map((d) => <Option key={d.mount} checked={value.drives.includes(d.mount)} onChange={() => flip(d.mount)} title={<span className="inline-flex items-center gap-1.5">{d.removable ? <Usb className="size-3.5 text-ink-3" /> : <HardDrive className="size-3.5 text-ink-3" />}<span className="font-mono text-xs">{d.mount}</span></span>} about={about(d)} />)}
        {gone.map((m) => <Option key={m} checked onChange={() => flip(m)} title={<span className="font-mono text-xs">{m}</span>} about={<span className="text-warn">Not connected at the last check-in. The backup fails until it is, or until you clear it here.</span>} />)}
        {!disks.length && !gone.length && <p className="text-xs text-ink-3">{e.hostname} hasn't reported its drives yet. Type folders below.</p>}
      </div>
      <Field label="Folders and files, one per line" hint="Only on this endpoint, on any drive it can reach."><Textarea rows={2} className="font-mono !text-xs" placeholder={e.os === "windows" ? "D:\\Projects" : "/srv/projects"} value={text} onChange={(x) => { setText(x.target.value); onChange({ ...value, paths: lines(x.target.value) }); }} /></Field>
      <Button size="sm" onClick={onReset}>Use the job's choices</Button>
    </div>
  );
}
