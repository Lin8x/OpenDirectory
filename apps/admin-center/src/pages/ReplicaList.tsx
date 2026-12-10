// Replica servers as a list that stays usable at 100+ replicas: the
// Replication page shows the first 5 (problems first) with a search box and a
// "Show all" expander, and /replication/replicas is the full list with a
// status filter.
import { ArrowLeft, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { del } from "../lib/api";
import { ago } from "../lib/format";
import { useQuery } from "../lib/hooks";
import { Badge, Button, Card, Confirm, EmptyState, Input, Loading, PageHeader, Tabs, useToast } from "../components/ui";
import type { ReplicationStatus } from "./Replication";

export type Replica = ReplicationStatus["replicas"][number];
type Health = "sync" | "stale" | "new";

/** How many replicas the Replication page shows before "Show all". */
export const REPLICA_PREVIEW = 5;

export const health = (r: Replica): Health => (r.online ? "sync" : r.last_seen ? "stale" : "new");
const HEALTH_LABEL: Record<Health, string> = { sync: "In sync", stale: "Not syncing", new: "Not joined" };
const HEALTH_TONE: Record<Health, "good" | "warn" | "neutral"> = { sync: "good", stale: "warn", new: "neutral" };
const HEALTH_ORDER: Record<Health, number> = { stale: 0, new: 1, sync: 2 };

/** Problems first, then by name, so the short list surfaces what needs attention. */
export function sortReplicas(list: Replica[]) {
  return [...list].sort((a, b) => HEALTH_ORDER[health(a)] - HEALTH_ORDER[health(b)] || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function matchReplica(r: Replica, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [r.name, r.url ?? "", r.version, HEALTH_LABEL[health(r)]].some((v) => v.toLowerCase().includes(s));
}

export function ReplicaSearch({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={`relative ${className ?? "w-56"}`}>
      <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
      <Input type="search" aria-label="Search replica servers" placeholder="Search name, address, version" value={value} onChange={(e) => onChange(e.target.value)} className="pl-7" />
    </div>
  );
}

export function ReplicaRows({ items, onRemove }: { items: Replica[]; onRemove: (r: Replica) => void }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((r) => {
        const h = health(r);
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className={`size-2.5 rounded-full ${h === "sync" ? "bg-good" : h === "stale" ? "bg-warn" : "bg-ink-3"}`} />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{r.name} {r.version && <span className="text-xs font-normal text-ink-3">v{r.version}</span>}</div>
              <div className="truncate text-xs text-ink-3">{r.url ?? "Waiting for it to join"} · {r.last_seen ? `last copy ${ago(r.last_seen)}` : `added ${ago(r.created_at)}`}</div>
            </div>
            <Badge tone={HEALTH_TONE[h]}>{HEALTH_LABEL[h]}</Badge>
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} aria-label={`Remove ${r.name}`} onClick={() => onRemove(r)} />
          </li>
        );
      })}
    </ul>
  );
}

export function RemoveReplica({ replica, onClose, onDone }: { replica: Replica | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  return (
    <Confirm open={!!replica} onClose={onClose} danger title={`Remove ${replica?.name}?`} confirmLabel="Remove"
      body="It stops receiving copies and agents stop using it. It keeps its last copy until you reset it."
      onConfirm={async () => {
        if (!replica) return;
        try { await del(`/replication/replicas/${replica.id}`); toast("good", "Replica removed"); onDone(); } catch (e) { toast("bad", (e as Error).message); }
      }} />
  );
}

/** Full list page: /replication/replicas */
export default function ReplicaList() {
  const st = useQuery<ReplicationStatus>("/replication", { poll: 15000 });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | Health>("all");
  const [removing, setRemoving] = useState<Replica | null>(null);
  const all = useMemo(() => sortReplicas(st.data?.replicas ?? []), [st.data]);
  const count = (h: Health) => all.filter((r) => health(r) === h).length;
  const shown = all.filter((r) => (filter === "all" || health(r) === filter) && matchReplica(r, q));

  return (
    <>
      <div className="mb-2"><Link to="/replication" className="inline-flex items-center gap-1 text-[13px] text-accent hover:underline"><ArrowLeft className="size-3.5" />Replication &amp; Failover</Link></div>
      <PageHeader title="Replica servers" subtitle={st.data ? `${all.length} replica server${all.length === 1 ? "" : "s"} · ${count("sync")} in sync` : undefined} />
      {!st.data ? <Loading /> : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Tabs value={filter} onChange={setFilter} tabs={[
              { id: "all", label: `All ${all.length}` },
              { id: "stale", label: `Not syncing ${count("stale")}` },
              { id: "new", label: `Not joined ${count("new")}` },
              { id: "sync", label: `In sync ${count("sync")}` },
            ]} />
            <ReplicaSearch value={q} onChange={setQ} className="w-72" />
          </div>
          <Card padded={false}>
            {shown.length ? <ReplicaRows items={shown} onRemove={setRemoving} />
              : <EmptyState icon={<Search className="size-5" />} title="No replica servers match" body={q ? `Nothing matches "${q}".` : "No replica servers in this state."} />}
          </Card>
          {shown.length > 0 && <p className="mt-2 text-xs text-ink-3">Showing {shown.length} of {all.length}. Servers that aren't syncing are listed first.</p>}
        </>
      )}
      <RemoveReplica replica={removing} onClose={() => setRemoving(null)} onDone={() => void st.reload()} />
    </>
  );
}
