// Security Alerts: suspicious sign-ins, devices and changes that someone
// should look at, what was closed, and what is watched.
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EyeOff, Settings2 } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { put } from "../lib/api";
import { useSession } from "../lib/session";
import { dateTime } from "../lib/format";
import type { SecurityAlert, SecurityAlertList, SecurityAlertSettings } from "../lib/types";
import { Button, Card, EmptyState, ErrorNote, Loading, PageHeader, Row, Switch, Table, Tabs, Td, useToast } from "../components/ui";
import { AlertDialog, AlertTable, AlertsOff, SettingsDialog, alertPlace, categoryLabel, reasonLabel, useSecurityAlerts } from "../components/SecurityAlerts";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";
import { plural, useShowMore } from "../components/Vulnerabilities";

type Tab = "open" | "closed" | "watched";

export default function SecurityAlerts() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab");
  const tab: Tab = wanted === "closed" || wanted === "watched" ? wanted : "open";
  const open = useSecurityAlerts("/security-alerts");
  const closed = useSecurityAlerts(tab === "closed" ? "/security-alerts?closed=true" : null);
  const settings = useQuery<SecurityAlertSettings>("/settings/security-alerts");
  const [alert, setAlert] = useState<SecurityAlert | null>(null);
  const [edit, setEdit] = useState(false);
  const reload = () => { void open.reload(); void closed.reload(); void settings.reload(); };
  const l = open.data;
  const header = (
    <PageHeader title="Security Alerts" subtitle="Suspicious traffic, sign-ins, devices and changes on your endpoints and network that someone should look at."
      actions={l?.enabled && me?.domain_admin ? <Button icon={<Settings2 className="size-4" />} disabled={!settings.data} onClick={() => setEdit(true)}>Settings…</Button> : undefined} />
  );
  if (open.loading && !l) return <>{header}<Loading /></>;
  if (open.error && !l) return <>{header}<ErrorNote message={`Couldn't load security alerts: ${open.error}`} onRetry={reload} /></>;
  if (!l) return null;
  if (!l.enabled && !l.alerts.length) return <>{header}<AlertsOff onChanged={reload} /></>;
  return (
    <>
      {header}
      {!l.enabled && <div className="mb-5"><AlertsOff onChanged={reload} /></div>}
      <Tabs value={tab} onChange={(t) => setParams(t === "open" ? {} : { tab: t }, { replace: true })}
        tabs={[{ id: "open", label: `Open (${l.alerts.length.toLocaleString()})` }, { id: "closed", label: "Closed" }, { id: "watched", label: "What's watched" }]} />
      {tab === "open" && <Card padded={false}><AlertTable list={l} onOpen={setAlert} /></Card>}
      {tab === "closed" && <ClosedList query={closed} onOpen={setAlert} />}
      {tab === "watched" && <Watched list={l} settings={settings.data} onChanged={settings.reload} />}
      {alert && <AlertDialog alert={alert} detections={l.detections} onClose={() => setAlert(null)} onChanged={reload} />}
      {edit && settings.data && <SettingsDialog settings={settings.data} onClose={() => setEdit(false)} onSaved={reload} />}
    </>
  );
}

function ClosedList({ query, onOpen }: { query: ReturnType<typeof useSecurityAlerts>; onOpen: (a: SecurityAlert) => void }) {
  const view = useListView(query.data?.alerts, {
    id: "security-alerts-closed",
    search: (a) => [a.title, a.summary, alertPlace(a), a.closed?.by, a.closed?.note],
    filters: [{ kind: "enum", key: "reason", label: "Reason", get: (a) => a.closed!.reason, options: Object.entries(reasonLabel).map(([value, label]) => ({ value, label })) }],
    sorts: {
      closed: { label: "Closed", get: (a) => Date.parse(a.closed!.at), type: "number" },
      title: { label: "Alert", get: (a) => a.title },
      reason: { label: "Reason", get: (a) => reasonLabel[a.closed!.reason] },
      by: { label: "By", get: (a) => a.closed!.by },
    },
    defaultSort: { key: "closed", dir: "desc" },
  });
  const { shown, more } = useShowMore(view.rows);
  if (query.loading && !query.data) return <Loading />;
  if (query.error && !query.data) return <ErrorNote message={query.error} onRetry={query.reload} />;
  return (
    <Card padded={false}>
      {view.total > 0 && <ListToolbar view={view} placeholder="Search closed alerts" noun={["alert", "alerts"]} />}
      {!view.total ? <EmptyState icon={<EyeOff />} title="Nothing closed yet" body="Alerts you close are kept here for 90 days." /> : !view.rows.length ? <NoMatches view={view} /> : (
        <Table view={view} head={[{ key: "closed", label: "Closed" }, { key: "title", label: "Alert" }, { key: "reason", label: "Reason" }, { key: "by", label: "By" }]}>
          {shown.map((a) => (
            <Row key={a.id} onClick={() => onOpen(a)}>
              <Td className="whitespace-nowrap text-ink-3">{dateTime(a.closed!.at)}</Td>
              <Td><div className="font-medium">{a.title}</div><div className="text-xs text-ink-3">{alertPlace(a)}</div></Td>
              <Td>{reasonLabel[a.closed!.reason]}{a.closed!.muted && <div className="text-xs text-ink-3">Won&apos;t alert again</div>}</Td>
              <Td className="text-ink-3">{a.closed!.by}</Td>
            </Row>
          ))}
        </Table>
      )}
      {more}
    </Card>
  );
}

const CANT_SEE = [
  "What's inside encrypted traffic, such as web pages and messages. Only the address, port, program and time.",
  "The packets behind an alert on Windows and macOS. Only Linux endpoints save them so far.",
  "Very short connections. Agents look every 10 seconds, or 30 on a Mac, so some can come and go unseen.",
  "Traffic of devices without the Endpoint Agent, and connections made by apps on Android phones.",
  "Programs that were already listening when Security Alerts was turned on.",
  "Lookups by programs that use their own encrypted DNS.",
  "Failed sign-ins on an endpoint's own sign-in screen, and SSH sign-ins to a Mac.",
  "New devices on networks where another DHCP server gives out the addresses.",
];

function Watched({ list, settings, onChanged }: { list: SecurityAlertList; settings: SecurityAlertSettings | null | undefined; onChanged: () => void }) {
  const toast = useToast();
  const { me } = useSession();
  const [busy, setBusy] = useState("");
  const set = async (id: string, on: boolean) => {
    if (!settings) return;
    setBusy(id);
    try { await put("/settings/security-alerts", { ...settings, off: on ? settings.off.filter((x) => x !== id) : [...settings.off, id] }); onChanged(); }
    catch (e) { toast("bad", (e as Error).message); }
    finally { setBusy(""); }
  };
  return (
    <div className="space-y-5">
      <Card padded={false}>
        <Table head={["Watches for", "Seen by", "Covers", "On"]}>
          {list.detections.map((d) => (
            <Row key={d.id}>
              <Td><div className="font-medium">{d.name}</div><div className="text-xs text-ink-3">{categoryLabel[d.category]}</div></Td>
              <Td>{d.source}</Td>
              <Td className="text-ink-3">{d.covers}{d.source === "Endpoint Agent" && d.category === "traffic" && <div className="text-xs">{list.agents_watching} of {plural(list.agents, "endpoint")}</div>}</Td>
              <Td><Switch checked={!!settings && !settings.off.includes(d.id)} disabled={!me?.domain_admin || !settings || !!busy} onChange={(v) => void set(d.id, v)} label={<span className="sr-only">{d.name}</span>} /></Td>
            </Row>
          ))}
        </Table>
        <p className="border-t border-line/70 px-4 py-3 text-xs text-ink-3">
          {list.threat_list ? <>Threat list: {list.threat_list.networks.toLocaleString()} networks from <a className="text-accent hover:underline" target="_blank" rel="noreferrer" href="https://www.spamhaus.org/drop/">Spamhaus DROP</a>, {dateTime(list.threat_list.published)}. {list.threat_list.copyright}</> : "The threat list hasn't been downloaded yet. The Management Server needs to reach www.spamhaus.org."}
        </p>
      </Card>
      <Card title="What this can't see">
        <ul className="space-y-1.5 text-[13px]">{CANT_SEE.map((t) => <li key={t} className="flex gap-2"><EyeOff className="mt-0.5 size-4 shrink-0 text-ink-3" />{t}</li>)}</ul>
        <p className="mt-3 text-xs text-ink-3">This doesn&apos;t replace antivirus. No alerts doesn&apos;t prove that nothing is wrong.</p>
      </Card>
    </div>
  );
}
