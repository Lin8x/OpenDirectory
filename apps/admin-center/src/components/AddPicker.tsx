import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Plus, Search } from "lucide-react";
import { Button, Dialog, cx } from "./ui";

export interface PickItem {
  id: string;
  label: string;
  /** Second line, such as a username, OU path or OS. */
  sub?: string;
  icon?: ReactNode;
  /** Extra text that search matches but that isn't shown. */
  keywords?: string;
}

const FIRST = 50;

/**
 * A "+ Add" button that opens a searchable list of candidates to tick, like
 * "Add members" in the Microsoft 365 admin center. Items already added
 * (`exclude`) are left out. `onAdd` gets the chosen ids.
 */
export function AddPicker({ label, title, items, exclude = [], onAdd, single, disabled, size = "sm", empty = "Nothing left to add.", hint }: {
  label: string;
  title?: string;
  items: PickItem[];
  exclude?: string[];
  onAdd: (ids: string[]) => void | Promise<void>;
  single?: boolean;
  disabled?: boolean;
  size?: "sm" | "md";
  empty?: string;
  hint?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} icon={<Plus className="size-3.5" />} disabled={disabled} onClick={() => setOpen(true)}>{label}</Button>
      {open && createPortal(<PickerDialog title={title ?? label} items={items} exclude={exclude} single={single} empty={empty} hint={hint}
        onClose={() => setOpen(false)} onAdd={async (ids) => { await onAdd(ids); setOpen(false); }} />, document.body)}
    </>
  );
}

function PickerDialog({ title, items, exclude, single, empty, hint, onClose, onAdd }: {
  title: string; items: PickItem[]; exclude: string[]; single?: boolean; empty: string; hint?: ReactNode;
  onClose: () => void; onAdd: (ids: string[]) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { search.current?.focus(); }, []);
  const candidates = useMemo(() => {
    const ex = new Set(exclude);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => !ex.has(i.id) && words.every((w) => `${i.label} ${i.sub ?? ""} ${i.keywords ?? ""}`.toLowerCase().includes(w)));
  }, [items, exclude, q]);
  const shown = all || q ? candidates : candidates.slice(0, FIRST);
  const add = async (ids: string[]) => { if (!ids.length) return; setBusy(true); try { await onAdd(ids); } finally { setBusy(false); } };
  const toggle = (id: string) => single ? void add([id]) : setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Dialog open onClose={onClose} title={title}
      footer={single ? <Button onClick={onClose}>Cancel</Button> : <>
        <span className="mr-auto text-xs text-ink-3">{sel.length ? `${sel.length} selected` : "Tick one or more"}</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!sel.length} onClick={() => add(sel)}>Add{sel.length ? ` (${sel.length})` : ""}</Button>
      </>}>
      <div className="space-y-2">
        {hint && <p className="text-xs text-ink-3">{hint}</p>}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search"
            aria-label="Search"
            className="h-[30px] w-full rounded-md border border-line bg-panel pl-8 pr-2.5 text-sm outline-none focus:border-accent"
            onKeyDown={(e) => { if (e.key === "Enter" && candidates.length === 1) { e.preventDefault(); void add(single ? [candidates[0].id] : [...new Set([...sel, candidates[0].id])]); } }} />
        </div>
        <div className="max-h-80 divide-y divide-line overflow-auto rounded-lg border border-line" role="listbox" aria-multiselectable={!single}>
          {candidates.length === 0 && <div className="px-3 py-6 text-center text-sm text-ink-3">{q ? "No matches" : empty}</div>}
          {shown.map((i) => {
            const on = sel.includes(i.id);
            return (
              <button key={i.id} type="button" role="option" aria-selected={on} onClick={() => toggle(i.id)}
                className={cx("flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-panel-2", on && "bg-accent-soft")}>
                {!single && <input type="checkbox" tabIndex={-1} readOnly checked={on} className="size-4 shrink-0" />}
                {i.icon}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.label}</span>
                  {i.sub && <span className="block truncate text-xs text-ink-3">{i.sub}</span>}
                </span>
              </button>
            );
          })}
          {shown.length < candidates.length && (
            <button type="button" className="w-full px-3 py-2 text-center text-sm font-medium text-accent hover:bg-panel-2" onClick={() => setAll(true)}>Show all ({candidates.length})</button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
