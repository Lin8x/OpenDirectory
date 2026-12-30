// Shared parts of Security Alerts: the list, an alert's details, closing one
// and the settings. Used by the Security Alerts page and an endpoint's tab.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Activity, ChevronRight, Monitor, ShieldCheck, Siren } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { get, post, put } from "../lib/api";
import { useCan, useSession } from "../lib/session";
import { ago, bytes, dateTime } from "../lib/format";
import type { AlertCategory, Endpoint, SecurityAlert, SecurityAlertList, SecurityAlertSettings, SecurityDetection } from "../lib/types";
import { Button, Callout, Card, CopyButton, Dialog, EmptyState, ErrorNote, Loading, Row, Table, Td, Textarea, useToast } from "./ui";
import { ListToolbar, NoMatches, useListView } from "./DataView";
import { SeverityBadge, plural, severityLabel, severityRank, useShowMore } from "./Vulnerabilities";

export const categoryLabel: Record<AlertCategory, string> = { traffic: "Suspicious traffic", sign_in: "Sign-ins", device: "Devices on the network", tamper: "Agent tampering" };
export const reasonLabel = { resolved: "Real, and dealt with", false_alarm: "False alarm", expected: "Expected here" } as const;
export const alertPlace = (a: SecurityAlert) => a.hostname || a.place || "Management Server";
const SEVERITIES = ["critical", "high", "medium", "low"] as const;

/** Sent when an alert was closed or changed here, so the count beside the page name follows. */
export const ALERTS_CHANGED = "od:security-alerts-changed";
export const useSecurityAlerts = (path: string | null) => useQuery<SecurityAlertList>(path, { poll: 30000 });

export function AlertsOff({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <EmptyState icon={<Siren />} title="Get told about suspicious activity"
        body={<>
          <p>OpenDirectory can watch connections, sign-ins, new devices and its own agents, and tell you when something needs a look.</p>
          <p className="mt-2">Each endpoint checks its own connections and reports only what stands out. On Linux it also saves the packet headers behind an alert, without contents. The server downloads a public list of harmful networks from Spamhaus once a day and sends nothing about you. Nothing is blocked automatically.</p>
        </>}
        action={me?.domain_admin ? <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true);
          try { await put("/settings/security-alerts", { ...(await get<SecurityAlertSettings>("/settings/security-alerts")), enabled: true }); toast("good", "Security Alerts is on"); onChanged(); }
          catch (e) { toast("bad", (e as Error).message); }
          finally { setBusy(false); }
        }}>Turn on</Button> : <span className="text-xs text-ink-3">A Domain Admin can turn it on.</span>} />
    </Card>
  );
}

export function AlertTable({ list, inEndpoint, onOpen }: { list: SecurityAlertList; inEndpoint?: boolean; onOpen: (a: SecurityAlert) => void }) {
  const category = (a: SecurityAlert) => list.detections.find((d) => d.id === a.detection)?.category ?? "traffic";
  const view = useListView(list.alerts, {
    id: inEndpoint ? "endpoint-security-alerts" : "security-alerts",
    search: (a) => [a.title, a.summary, alertPlace(a), ...a.facts.map((f) => f[1])],
    filters: [
      { kind: "enum", key: "category", label: "Type", get: category, options: Object.entries(categoryLabel).map(([value, label]) => ({ value, label })) },
      { kind: "enum", key: "severity", label: "Severity", get: (a) => a.severity, options: SEVERITIES.map((s) => ({ value: s, label: severityLabel[s] })) },
    ],
    sorts: {
      severity: { label: "Severity", get: (a) => severityRank(a.severity) * 1e11 + Date.parse(a.last_at) / 1000, type: "number" },
      title: { label: "What happened", get: (a) => a.title },
      where: { label: "Where", get: alertPlace },
      when: { label: "When", get: (a) => Date.parse(a.last_at), type: "number" },
    },
    defaultSort: { key: "severity", dir: "desc" },
  });
  const { shown, more } = useShowMore(view.rows);
  if (!view.total) return <EmptyState icon={<ShieldCheck />} title="Nothing needs your attention" body="No open alerts. What's watched lists what is covered and what can't be seen." />;
  return (
    <>
      <ListToolbar view={view} placeholder="Search alerts" noun={["alert", "alerts"]} />
      {!view.rows.length ? <NoMatches view={view} /> : <>
        <Table view={view} head={[{ key: "severity", label: "Severity" }, { key: "title", label: "What happened" }, ...(inEndpoint ? [] : [{ key: "where", label: "Where" }]), { key: "when", label: "When" }]}>
          {shown.map((a) => (
            <Row key={a.id} onClick={() => onOpen(a)}>
              <Td><SeverityBadge s={a.severity} /></Td>
              <Td><div className="font-medium">{a.title}</div><div className="text-xs text-ink-3">{a.summary}</div></Td>
              {!inEndpoint && <Td>{alertPlace(a)}<div className="text-xs text-ink-3">{categoryLabel[category(a)]}</div></Td>}
              <Td className="whitespace-nowrap text-ink-3"><span title={dateTime(a.last_at)}>{ago(a.last_at)}</span></Td>
            </Row>
          ))}
        </Table>
        {more}
      </>}
    </>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-1.5 mt-5 text-[13px] font-semibold">{children}</h3>;
const Pairs = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-[13px] narrow:grid-cols-1 narrow:gap-y-0.5">
    {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="min-w-0 [overflow-wrap:anywhere] narrow:mb-1.5">{v}</dd></div>)}
  </dl>
);

function asText(a: SecurityAlert, d?: SecurityDetection) {
  return [a.title, `${severityLabel[a.severity]} · ${alertPlace(a)}`, a.summary, "", ...[...a.facts, ...a.analysis].map(([k, v]) => `${k}: ${v}`),
    ...(d?.technique ? [`MITRE ATT&CK: ${d.technique[0]} ${d.technique[1]}`] : []), "", ...a.timeline.map((t) => `${dateTime(t.at)}  ${t.text}`)].join("\n");
}

export function AlertDialog({ alert: a, detections, onClose, onChanged }: { alert: SecurityAlert; detections: SecurityDetection[]; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { me } = useSession();
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState<keyof typeof reasonLabel>("resolved");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const canSee = useCan()("capture_packets");
  const d = detections.find((x) => x.id === a.detection);
  const fromNetwork = d?.source === "Endpoint Agent" && d.category !== "tamper";
  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    try { await post(`/security-alerts/${a.id}/${path}`, body); toast("good", done); window.dispatchEvent(new Event(ALERTS_CHANGED)); onChanged(); onClose(); }
    catch (e) { toast("bad", (e as Error).message); }
    finally { setBusy(false); }
  };
  if (closing) return (
    <Dialog open onClose={onClose} title={`Close: ${a.title}`} footer={<>
      <Button onClick={() => setClosing(false)}>Back</Button>
      <Button variant="primary" loading={busy} onClick={() => void act("close", { reason, note }, "Alert closed")}>Close alert</Button>
    </>}>
      <fieldset>
        <legend className="mb-1 text-[13px] font-semibold">What was it?</legend>
        {([["resolved", ""], ["false_alarm", "You're told again if it happens again."], ["expected", "Don't alert again for the same thing. You can undo this in Closed."]] as const).map(([v, hint]) => (
          <label key={v} className="flex cursor-pointer items-start gap-2.5 py-1 text-sm narrow:py-2">
            <input type="radio" name="reason" checked={reason === v} onChange={() => setReason(v)} className="mt-[3px] size-4 shrink-0" />
            <span>{reasonLabel[v]}{hint && <span className="block text-xs text-ink-3">{hint}</span>}</span>
          </label>
        ))}
      </fieldset>
      <label className="mt-4 block text-[13px] font-semibold">Note (optional)<Textarea className="mt-1 font-normal" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <p className="mt-2 text-xs text-ink-3">Saved in the Audit Log with your name.</p>
    </Dialog>
  );
  return (
    <Dialog open onClose={onClose} title={a.title} footer={<>
      <Button onClick={onClose}>Done</Button>
      {me?.domain_admin && !a.closed && <Button variant="primary" onClick={() => setClosing(true)}>Close alert…</Button>}
      {me?.domain_admin && a.closed?.muted && <Button loading={busy} onClick={() => void act("unmute", {}, "You're told again if it happens again")}>Alert again</Button>}
    </>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-3"><SeverityBadge s={a.severity} />{d && categoryLabel[d.category]} · {alertPlace(a)} · {ago(a.last_at)}</div>
      {a.closed && <div className="mb-3"><Callout title={`Closed by ${a.closed.by}`}>{reasonLabel[a.closed.reason]}, {dateTime(a.closed.at)}{a.closed.note && <div className="mt-1">{a.closed.note}</div>}</Callout></div>}
      <p className="mb-3 text-sm">{a.summary}</p>
      {a.facts.length > 0 && <Pairs rows={a.facts} />}
      {fromNetwork && <>
        <Heading>Packets</Heading>
        {a.packets ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-[13px]">
            <Activity className="size-4 shrink-0 text-ink-3" />
            <div className="min-w-0 flex-1"><div className="font-medium">{plural(a.packets.count, "packet")} saved</div><div className="text-xs text-ink-3">{bytes(a.packets.bytes)}, kept for 7 days</div></div>
            {canSee ? <Link to={`/security-alerts/${a.id}/packets`} onClick={onClose} className="font-medium text-accent hover:underline narrow:py-2">View packets</Link> : <span className="text-xs text-ink-3">Needs the Packet capture permission</span>}
          </div>
        ) : <p className="text-[13px] text-ink-3">None saved. They arrive a few minutes after the alert, from Linux endpoints only so far, and are kept for 7 days.</p>}
      </>}
      <Heading>Timeline</Heading>
      <ul className="divide-y divide-line/70 rounded-lg border border-line text-[13px]">
        {a.timeline.map((t, i) => <li key={i} className="flex gap-3 px-3 py-1.5"><time className="w-36 shrink-0 text-xs leading-5 text-ink-3">{dateTime(t.at)}</time><span className="min-w-0 [overflow-wrap:anywhere]">{t.text}</span></li>)}
      </ul>
      {a.count > a.timeline.length && <p className="mt-1 text-xs text-ink-3">Happened {a.count.toLocaleString()} times. The first and the latest are shown.</p>}
      {d && <>
        <Heading>What to do</Heading>
        <ul className="space-y-1 text-[13px]">{d.advice.map((x) => <li key={x} className="flex gap-1.5"><ChevronRight className="mt-0.5 size-4 shrink-0 text-accent" />{x}</li>)}</ul>
        <Heading>Could it be harmless?</Heading>
        <p className="text-[13px]">{d.harmless}</p>
      </>}
      <details className="mt-5 border-t border-line/70 pt-3">
        <summary className="cursor-pointer text-[13px] font-semibold narrow:py-2">Details for analysis</summary>
        <div className="mt-2 space-y-3">
          <Pairs rows={[...a.analysis.map(([k, v]): [string, ReactNode] => [k, k === "SHA-256" ? <><span className="font-mono text-xs">{v}</span><a className="block text-accent hover:underline" target="_blank" rel="noreferrer" href={`https://www.virustotal.com/gui/file/${v}`}>Look it up on VirusTotal</a></> : v]), ["First seen", dateTime(a.first_at)], ["Last seen", dateTime(a.last_at)],
            ...(d?.technique ? [["MITRE ATT&CK", <a key="t" className="text-accent hover:underline" target="_blank" rel="noreferrer" href={`https://attack.mitre.org/techniques/${d.technique[0].replace(".", "/")}/`}>{d.technique.join(" ")}</a>] as [string, ReactNode]] : [])]} />
          <CopyButton text={asText(a, d)} label="Copy all details" />
        </div>
      </details>
      {a.endpoint_id && a.hostname && <Link to={`/endpoints/${a.endpoint_id}?tab=security`} onClick={onClose} className="mt-4 inline-flex items-center gap-1.5 text-[13px] text-accent hover:underline"><Monitor className="size-4" />Open {a.hostname}</Link>}
    </Dialog>
  );
}

export function SettingsDialog({ settings, onClose, onSaved }: { settings: SecurityAlertSettings; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [notify, setNotify] = useState(settings.notify);
  const [packets, setPackets] = useState(settings.packets);
  const [full, setFull] = useState(settings.full_packets);
  const [busy, setBusy] = useState(false);
  const save = async (v: Partial<SecurityAlertSettings>, done: string) => {
    setBusy(true);
    try { await put("/settings/security-alerts", { ...settings, notify, packets, full_packets: full, ...v }); toast("good", done); onSaved(); onClose(); }
    catch (e) { toast("bad", (e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="Security Alerts settings" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={() => void save({}, "Saved")}>Save</Button></>}>
      <fieldset>
        <legend className="mb-1 text-[13px] font-semibold">Send to Slack, Teams or a webhook</legend>
        {([["critical", "Critical only"], ["high", "High and above"], ["low", "Everything"], [null, "Nothing"]] as const).map(([v, label]) => (
          <label key={label} className="flex cursor-pointer items-start gap-2.5 py-1 text-sm narrow:py-2">
            <input type="radio" name="notify" checked={notify === v} onChange={() => setNotify(v)} className="mt-[3px] size-4 shrink-0" />{label}
          </label>
        ))}
        <p className="mt-1 text-xs text-ink-3">Sent as <code>security.alert</code> to the connections in <Link to="/integrations?tab=cloud" className="text-accent hover:underline">Cloud &amp; Alerts</Link> that include that event.</p>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="mb-1 text-[13px] font-semibold">Save the suspicious packets</legend>
        {([["before", "From just before the alert", "Endpoints keep about the last 3 minutes of packet headers in memory. Only those that match an alert are saved, and the rest is dropped."],
          ["after", "From the alert on, for 5 minutes", "Lighter on endpoints, but misses what set off the alert."], ["off", "Don't save packets", ""]] as const).map(([v, label, hint]) => (
          <label key={v} className="flex cursor-pointer items-start gap-2.5 py-1 text-sm narrow:py-2">
            <input type="radio" name="packets" checked={packets === v} onChange={() => setPackets(v)} className="mt-[3px] size-4 shrink-0" />
            <span>{label}{hint && <span className="block text-xs text-ink-3">{hint}</span>}</span>
          </label>
        ))}
        <p className="mt-1 text-xs text-ink-3">Linux endpoints only so far.</p>
      </fieldset>
      {packets !== "off" && <fieldset className="mt-5">
        <legend className="mb-1 text-[13px] font-semibold">What&apos;s in them</legend>
        {([[false, "Headers, DNS and DHCP only", "Who talked to whom, when and how much."], [true, "Full packets", "Can include readable content from unencrypted connections. Encrypted content stays unreadable."]] as const).map(([v, label, hint]) => (
          <label key={label} className="flex cursor-pointer items-start gap-2.5 py-1 text-sm narrow:py-2">
            <input type="radio" name="full" checked={full === v} onChange={() => setFull(v)} className="mt-[3px] size-4 shrink-0" />
            <span>{label}<span className="block text-xs text-ink-3">{hint}</span></span>
          </label>
        ))}
      </fieldset>}
      <div className="mt-5 border-t border-line/70 pt-4"><Button loading={busy} onClick={() => void save({ enabled: false }, "Security Alerts is off")}>Turn off Security Alerts</Button><p className="mt-1 text-xs text-ink-3">Alerts you already have are kept.</p></div>
    </Dialog>
  );
}

/** One endpoint's Security Alerts tab. */
export function EndpointSecurityAlerts({ endpoint, query }: { endpoint: Endpoint; query: ReturnType<typeof useSecurityAlerts> }) {
  const [id, setId] = useState<number | null>(null);
  const l = query.data;
  if (query.loading && !l) return <Loading />;
  if (query.error && !l) return <ErrorNote message={query.error} onRetry={query.reload} />;
  if (!l) return null;
  if (!l.enabled && !l.alerts.length) return <AlertsOff onChanged={query.reload} />;
  const a = l.alerts.find((x) => x.id === id);
  return (
    <Card padded={false}>
      <AlertTable key={endpoint.id} list={l} inEndpoint onOpen={(x) => setId(x.id)} />
      {a && <AlertDialog alert={a} detections={l.detections} onClose={() => setId(null)} onChanged={query.reload} />}
    </Card>
  );
}
