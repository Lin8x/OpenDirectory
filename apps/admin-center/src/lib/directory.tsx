// Objects synced from an existing Active Directory domain, so lists can
// badge them and live (read-only) ones can't be edited here.
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "./hooks";
import { Badge, Callout } from "../components/ui";

export interface DirLink {
  local_id: string | null;
  kind: "ou" | "user" | "group" | "computer";
  source: string;
  source_name: string;
  mode: "sync" | "live";
  dn: string;
  data: Record<string, unknown>;
  synced_at: string;
}

interface Ctx { links: DirLink[]; byId: Map<string, DirLink>; reload: () => void }
const LinksCtx = createContext<Ctx>({ links: [], byId: new Map(), reload: () => {} });

export function DirectoryLinksProvider({ children }: { children: ReactNode }) {
  const q = useQuery<DirLink[]>("/directory/links", { poll: 60000 });
  // Refresh on navigation, so a sync that just finished shows up.
  const { pathname } = useLocation();
  useEffect(() => { void q.reload(); }, [pathname]);
  const value = useMemo(() => {
    const links = q.data ?? [];
    return { links, byId: new Map(links.filter((l) => l.local_id).map((l) => [l.local_id!, l])), reload: () => void q.reload() };
  }, [q.data]);
  return <LinksCtx.Provider value={value}>{children}</LinksCtx.Provider>;
}

export const useDirectoryLinks = () => useContext(LinksCtx);

/** The link for one object, if it's synced from another directory. */
export function useLink(id: string | null | undefined) {
  const { byId } = useDirectoryLinks();
  return id ? byId.get(id) : undefined;
}

/** True when the object belongs to a read-only (AD-authoritative) connection. */
export function useReadOnly(id: string | null | undefined) {
  return useLink(id)?.mode === "live";
}

export function SyncedBadge({ id }: { id: string | null | undefined }) {
  const l = useLink(id);
  if (!l) return null;
  return (
    <span title={`${l.mode === "live" ? "Managed in" : "Synced from"} ${l.source_name}\n${l.dn}`}>
      <Badge tone={l.mode === "live" ? "accent" : "neutral"}>{l.mode === "live" ? "AD · read-only" : "From AD"}</Badge>
    </span>
  );
}

/** Explains where a synced object comes from, on its detail view. */
export function SyncedNote({ id }: { id: string | null | undefined }) {
  const l = useLink(id);
  if (!l) return null;
  const pw = l.kind === "user" ? " They sign in with their domain password, which is checked against the domain controller." : "";
  return (
    <div className="mb-4">
      <Callout tone="info" title={l.mode === "live" ? `Managed in ${l.source_name}` : `Synced from ${l.source_name}`}>
        <span className="selectable font-mono text-[11.5px] text-ink-3">{l.dn}</span>
        <div className="mt-1">
          {l.mode === "live"
            ? "This domain is connected read-only, with Active Directory as the authoritative source, so make changes in Active Directory. They show up here at the next sync."
            : "Active Directory values replace edits made here at the next sync."}
          {pw}
        </div>
      </Callout>
    </div>
  );
}

/** A compact marker for tree rows. */
export function SyncedDot({ id }: { id: string | null | undefined }) {
  const l = useLink(id);
  if (!l) return null;
  return <span title={`${l.mode === "live" ? "Managed in" : "Synced from"} ${l.source_name}`} className={`ml-auto size-1.5 shrink-0 rounded-full ${l.mode === "live" ? "bg-accent" : "bg-ink-3"}`} />;
}
