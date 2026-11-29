// Live, read-only view of an Active Directory domain, read straight from the
// domain controller. Nothing here is stored in OpenDirectory.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Folder, FolderClosed, Globe, Monitor, Search, User as UserIcon, UsersRound } from "lucide-react";
import { get } from "../lib/api";
import { Badge, Callout, Dialog, Input, Spinner, cx } from "./ui";

interface Node { dn: string; name: string; kind: "ou" | "container" | "user" | "group" | "computer" | "other"; detail: string; description: string; disabled: boolean; has_children: boolean; synced_id: string | null }
interface Browse { base: string; dn: string; parent: string | null; items: Node[]; truncated: boolean }

const ICON: Record<Node["kind"], React.ReactNode> = {
  ou: <Folder className="size-4 text-accent" />,
  container: <FolderClosed className="size-4 text-ink-3" />,
  user: <UserIcon className="size-4 text-ink-2" />,
  group: <UsersRound className="size-4 text-accent" />,
  computer: <Monitor className="size-4 text-ink-2" />,
  other: <Folder className="size-4 text-ink-3" />,
};
const KIND: Record<Node["kind"], string> = { ou: "Organizational unit", container: "Container", user: "User", group: "Security group", computer: "Computer", other: "Object" };
const LOCAL: Partial<Record<Node["kind"], (id: string) => string>> = {
  user: (id) => `/users?id=${id}`, group: (id) => `/groups?id=${id}`, ou: (id) => `/ous?id=${id}`, computer: (id) => `/endpoints/${id}`,
};

/** RDNs from the base down to `dn`, for the breadcrumb. */
function crumbs(base: string, dn: string): { dn: string; label: string }[] {
  if (!dn || dn.toLowerCase() === base.toLowerCase()) return [];
  const rel = dn.slice(0, dn.length - base.length).replace(/,$/, "");
  const parts = rel.split(/(?<!\\),/).reverse();
  const out: { dn: string; label: string }[] = [];
  let acc = base;
  for (const p of parts) { acc = `${p},${acc}`; out.push({ dn: acc, label: p.split("=").slice(1).join("=").replace(/\\/g, "") }); }
  return out;
}

export function DomainBrowser({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const [dn, setDn] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Browse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let live = true;
    setBusy(true); setErr(null);
    const params = new URLSearchParams();
    if (dn) params.set("dn", dn);
    if (query) params.set("q", query);
    get<Browse>(`/integrations/${id}/browse?${params}`)
      .then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setErr((e as Error).message); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [id, dn, query]);

  const domain = data?.base.split(",").filter((p) => /^dc=/i.test(p)).map((p) => p.slice(3)).join(".") ?? "";
  return (
    <Dialog open onClose={onClose} wide title={<span className="flex items-center gap-2"><Globe className="size-4" />{title}</span>}>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input className="pl-8" placeholder="Search the domain for a user, group, computer or OU" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setQuery(""); }} />
        </div>
      </form>
      {!query && data && (
        <nav className="mb-2 flex flex-wrap items-center gap-1 text-[13px]">
          <button className={cx("rounded px-1.5 py-0.5 hover:bg-fill", !dn && "font-semibold")} onClick={() => setDn("")}>{domain || data.base}</button>
          {crumbs(data.base, data.dn).map((c) => (
            <span key={c.dn} className="flex items-center gap-1"><ChevronRight className="size-3 text-ink-3" />
              <button className={cx("rounded px-1.5 py-0.5 hover:bg-fill", c.dn === data.dn && "font-semibold")} onClick={() => setDn(c.dn)}>{c.label}</button>
            </span>
          ))}
        </nav>
      )}
      {query && <p className="mb-2 text-[13px] text-ink-2">Results for “{query}” in {domain || "the domain"}</p>}
      <div className="max-h-[55vh] min-h-48 overflow-y-auto rounded-lg border border-line">
        {busy ? <div className="grid h-48 place-items-center"><Spinner /></div> : err ? <div className="p-4"><Callout tone="warn">{err}</Callout></div> : (
          <ul className="divide-y divide-line/70">
            {data?.items.map((n) => (
              <li key={n.dn} className={cx("flex items-center gap-3 px-3 py-2", n.has_children && "cursor-pointer hover:bg-fill/60")}
                onClick={() => { if (n.has_children) { setQuery(""); setQ(""); setDn(n.dn); } }} title={n.dn}>
                {ICON[n.kind]}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 truncate"><span className="font-medium">{n.name}</span>{n.disabled && <Badge>Disabled</Badge>}</div>
                  <div className="truncate text-xs text-ink-3">{[KIND[n.kind], n.detail, n.description].filter(Boolean).join(" · ")}</div>
                </div>
                {n.synced_id && LOCAL[n.kind] && <Link to={LOCAL[n.kind]!(n.synced_id)} onClick={(e) => { e.stopPropagation(); onClose(); }} className="shrink-0 text-xs font-medium text-accent hover:underline">Open here</Link>}
                {n.has_children && <ChevronRight className="size-4 shrink-0 text-ink-3" />}
              </li>
            ))}
            {data && data.items.length === 0 && <li className="px-4 py-10 text-center text-sm text-ink-3">{query ? "Nothing matches." : "This container is empty."}</li>}
          </ul>
        )}
      </div>
      <p className="mt-2 text-xs text-ink-3">{data?.truncated ? "Showing the first 1,000 objects. Search to narrow it down. " : ""}Read live from the domain controller. Nothing here is stored in OpenDirectory.</p>
    </Dialog>
  );
}
