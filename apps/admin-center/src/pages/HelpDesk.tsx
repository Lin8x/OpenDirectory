import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, LifeBuoy, RotateCcw, Settings2 } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { patch, put } from "../lib/api";
import { useSession } from "../lib/session";
import type { HelpdeskTicket, TicketStatus } from "../lib/types";
import { ago } from "../lib/format";
import { Badge, Button, Card, Dialog, Field, Input, Loading, Select, cx, GuideLink, useToast } from "../components/ui";
import { HelpDeskChat } from "../components/HelpDeskChat";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";

export const ticketStatus: Record<TicketStatus, { label: string; tone: "accent" | "warn" | "neutral" | "good"; hint: string }> = {
  new: { label: "New", tone: "accent", hint: "Nobody from IT has answered yet" },
  open: { label: "Open", tone: "warn", hint: "The user wrote again and is waiting on IT" },
  pending: { label: "Pending", tone: "neutral", hint: "IT answered and is waiting on the user" },
  resolved: { label: "Resolved", tone: "good", hint: "Closed by IT, the user, or the idle timeout" },
};

/** Help desk: tickets people opened by chatting from their devices. */
export default function HelpDesk() {
  const toast = useToast();
  const { me } = useSession();
  const tickets = useQuery<HelpdeskTicket[]>("/helpdesk", { poll: 5000 });
  const settings = useQuery<{ idle_minutes: number }>("/helpdesk/settings");
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<number | null>(params.get("ticket") ? Number(params.get("ticket")) : null);
  const [showSettings, setShowSettings] = useState(false);
  const view = useListView(tickets.data, {
    id: "helpdesk",
    search: (t) => [t.hostname, t.requester, t.last.author, t.last.text, `#${t.id}`],
    filters: [
      { kind: "enum", key: "status", label: "Status", get: (t) => t.status, options: (Object.keys(ticketStatus) as TicketStatus[]).map((k) => ({ value: k, label: ticketStatus[k].label })) },
      { kind: "enum", key: "state", label: "Messages", get: (t) => [t.unread > 0 ? "unread" : "read"],
        options: [{ value: "unread", label: "Unread" }, { value: "read", label: "Read" }] },
      { kind: "enum", key: "endpoint", label: "Endpoint", get: (t) => t.hostname },
      { kind: "date", key: "last", label: "Last message", get: (t) => t.last.at },
      { kind: "date", key: "opened", label: "Opened", get: (t) => t.opened_at },
    ],
    sorts: {
      last: { label: "Last message", get: (t) => t.last.at, type: "date" },
      opened: { label: "Opened", get: (t) => t.opened_at, type: "date" },
      status: { label: "Status", get: (t) => ["new", "open", "pending", "resolved"].indexOf(t.status), type: "number" },
      hostname: { label: "Endpoint", get: (t) => t.hostname },
      requester: { label: "Requester", get: (t) => t.requester },
    },
    defaultSort: { key: "last", dir: "desc" },
  });
  const all = tickets.data ?? [];
  const cur = all.find((t) => t.id === sel) ?? null;
  const pick = (id: number) => { setSel(id); setParams({ ticket: String(id) }, { replace: true }); };
  const counts = (s: TicketStatus) => all.filter((t) => t.status === s).length;
  const setStatus = async (t: HelpdeskTicket, status: TicketStatus) => {
    try { await patch(`/helpdesk/tickets/${t.id}`, { status }); toast("good", `Ticket #${t.id} is now ${ticketStatus[status].label}`); void tickets.reload(); }
    catch (e) { toast("bad", (e as Error).message); }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-[22px] font-semibold tracking-tight">Help Desk<GuideLink to="06-end-user-experience#3-help-desk-chat" /></h1>
          <p className="max-w-3xl text-sm text-ink-2">Tickets people opened by chatting from their devices. Each conversation is a ticket for one person on one endpoint. Turn it on with the <Link to="/gpos" className="text-accent hover:underline">Help desk chat</Link> GPO setting; users then get a "Contact IT" shortcut (or the Help screen in the Android app).</p>
        </div>
        {me?.domain_admin && <Button icon={<Settings2 className="size-4" />} onClick={() => setShowSettings(true)}>Settings</Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {(Object.keys(ticketStatus) as TicketStatus[]).map((k) => (
          <button key={k} title={ticketStatus[k].hint} onClick={() => view.setFilter("status", [k])} className="flex items-center justify-between rounded-xl border border-line bg-panel px-4 py-3 text-left hover:border-accent/50">
            <span className="text-sm text-ink-2">{ticketStatus[k].label}</span><span className="text-lg font-semibold tabular-nums">{counts(k)}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Card icon={<LifeBuoy />} title="Tickets" padded={false}>
          {view.total > 0 && <ListToolbar view={view} placeholder="Search endpoint, person or message" sortPicker searchWidth="w-full" noun={["ticket", "tickets"]} />}
          {tickets.loading && !tickets.data ? <Loading /> : view.total === 0 ? (
            <div className="p-6 text-center text-sm text-ink-3"><LifeBuoy className="mx-auto mb-2 size-6" />No tickets yet.</div>
          ) : view.rows.length === 0 ? <NoMatches view={view} /> : (
            <ul className="divide-y divide-line">
              {view.rows.map((t) => (
                <li key={t.id}>
                  <button onClick={() => pick(t.id)} className={cx("w-full px-4 py-3 text-left hover:bg-panel-2", sel === t.id && "bg-panel-2")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{t.requester} <span className="font-normal text-ink-3">on {t.hostname || "Retired endpoint"}</span></span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {t.unread > 0 && <Badge tone="accent">{t.unread} unread</Badge>}
                        <Badge tone={ticketStatus[t.status].tone}>{ticketStatus[t.status].label}</Badge>
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-ink-3">{t.last.from_it ? "IT: " : ""}{t.last.text}</div>
                    <div className="text-[11px] text-ink-3">#{t.id} · {ago(t.last.at)}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title={cur ? <span>#{cur.id} · {cur.requester} on <Link to={`/endpoints/${cur.endpoint_id}`} className="hover:underline">{cur.hostname}</Link></span> : "Select a ticket"}
          subtitle={cur ? (cur.status === "resolved" ? `Resolved ${cur.resolved_at ? ago(cur.resolved_at) : ""}${cur.resolved_by ? ` by ${cur.resolved_by}` : ""}` : `Opened ${ago(cur.opened_at)} · ${ticketStatus[cur.status].hint}`) : undefined}
          actions={cur && (
            <div className="flex items-center gap-2">
              <Select aria-label="Status" value={cur.status} onChange={(e) => void setStatus(cur, e.target.value as TicketStatus)}>
                {(Object.keys(ticketStatus) as TicketStatus[]).map((k) => <option key={k} value={k}>{ticketStatus[k].label}</option>)}
              </Select>
              {cur.status === "resolved"
                ? <Button size="sm" icon={<RotateCcw className="size-4" />} onClick={() => void setStatus(cur, "open")}>Reopen</Button>
                : <Button size="sm" variant="primary" icon={<CheckCircle2 className="size-4" />} onClick={() => void setStatus(cur, "resolved")}>Mark resolved</Button>}
            </div>
          )}
          padded={false}>
          {cur ? <HelpDeskChat key={cur.id} ticketId={cur.id} endpointId={cur.endpoint_id} hostname={cur.hostname} onSent={() => void tickets.reload()} />
            : <p className="p-10 text-center text-sm text-ink-3">Pick a ticket on the left.</p>}
        </Card>
      </div>
      {showSettings && <SettingsDialog current={settings.data?.idle_minutes ?? 60} onClose={() => setShowSettings(false)} onSaved={() => { void settings.reload(); setShowSettings(false); }} />}
    </div>
  );
}

function SettingsDialog({ current, onClose, onSaved }: { current: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [minutes, setMinutes] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await put("/helpdesk/settings", { idle_minutes: Number(minutes) }); toast("good", "Help desk settings saved"); onSaved(); }
    catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="Help desk settings"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
      <Field label="Idle timeout (minutes)" hint="When a conversation has had no messages for this long, the user's next message opens a new ticket. Pending tickets (waiting on the user) are resolved automatically. Default: 60.">
        <Input type="number" min={5} max={20160} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </Field>
    </Dialog>
  );
}
