// Choose where something runs: all endpoints, or any mix of endpoints,
// security groups (their computer members) and OUs (with child OUs).
import { FolderTree, Globe, Monitor, UsersRound, X } from "lucide-react";
import type { Endpoint, Group, OrgUnit, RunTargets } from "../lib/types";
import { ouPath } from "../pages/Users";
import { osLabel } from "../lib/format";
import { AddPicker } from "./AddPicker";
import { OsIcon, Switch } from "./ui";

export const NO_TARGETS: RunTargets = { all_endpoints: false, endpoint_ids: [], group_ids: [], ou_ids: [] };

export function TargetPicker({ value, onChange, endpoints, groups, ous, hideAll }: {
  value: RunTargets; onChange: (t: RunTargets) => void; endpoints: Endpoint[]; groups: Group[]; ous: OrgUnit[];
  /** Leave out the "every endpoint" switch, when the caller offers that choice itself. */
  hideAll?: boolean;
}) {
  const chip = (key: string, icon: React.ReactNode, label: string, remove: () => void) => (
    <span key={key} className="inline-flex items-center gap-1.5 rounded-full bg-panel-2 px-2.5 py-1 text-xs">{icon}{label}
      <button onClick={remove} className="text-ink-3 hover:text-bad" aria-label={`Remove ${label}`}><X className="size-3" /></button></span>
  );
  const add = <K extends "endpoint_ids" | "group_ids" | "ou_ids">(k: K, ids: string[]) => onChange({ ...value, [k]: [...value[k], ...ids.filter((id) => !value[k].includes(id))] });
  const drop = <K extends "endpoint_ids" | "group_ids" | "ou_ids">(k: K, id: string) => onChange({ ...value, [k]: value[k].filter((x) => x !== id) });
  return (
    <div className="space-y-3">
      {!hideAll && <Switch checked={value.all_endpoints} onChange={(v) => onChange({ ...value, all_endpoints: v })} label={<span className="flex items-center gap-1.5"><Globe className="size-3.5" />Every endpoint in the domain</span>} />}
      {!value.all_endpoints && (
        <>
          <div className="flex min-h-8 flex-wrap gap-1.5">
            {value.endpoint_ids.map((id) => chip(id, <Monitor className="size-3" />, endpoints.find((e) => e.id === id)?.hostname ?? "Unknown", () => drop("endpoint_ids", id)))}
            {value.group_ids.map((id) => chip(id, <UsersRound className="size-3" />, groups.find((g) => g.id === id)?.name ?? "Unknown", () => drop("group_ids", id)))}
            {value.ou_ids.map((id) => chip(id, <FolderTree className="size-3" />, ouPath(ous, id), () => drop("ou_ids", id)))}
            {value.endpoint_ids.length + value.group_ids.length + value.ou_ids.length === 0 && <span className="text-xs text-ink-3">Nothing chosen yet.</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <AddPicker label="Add endpoints" items={endpoints.map((e) => ({ id: e.id, label: e.hostname, sub: osLabel[e.os], icon: <OsIcon os={e.os} className="size-3.5 shrink-0" /> }))} exclude={value.endpoint_ids} onAdd={(ids) => add("endpoint_ids", ids)} />
            <AddPicker label="Add groups" items={groups.map((g) => ({ id: g.id, label: g.name, sub: `${g.endpoint_ids.length} computers` }))} exclude={value.group_ids} onAdd={(ids) => add("group_ids", ids)} />
            <AddPicker label="Add OUs" items={ous.map((o) => ({ id: o.id, label: ouPath(ous, o.id) })).sort((a, b) => a.label.localeCompare(b.label))} exclude={value.ou_ids} onAdd={(ids) => add("ou_ids", ids)} />
          </div>
          <p className="text-xs text-ink-3">Groups target their computer members. OUs include their child OUs, like GPO links.</p>
        </>
      )}
    </div>
  );
}
