import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Monitor, PlusCircle } from "lucide-react";
import { useQuery } from "../lib/hooks";
import type { Endpoint, OrgUnit, VulnEndpoint } from "../lib/types";
import { backups, viaLabel, WAYS, type GatewayView } from "../lib/internetAccess";
import { ago, osLabel } from "../lib/format";
import { Badge, Button, Card, EmptyState, ErrorNote, Explain, Loading, OsIcon, PageHeader, Row, StatusDot, Table, Td } from "../components/ui";
import { ouFilter, ouPath } from "./Users";
import { SeverityBadge, worst } from "../components/Vulnerabilities";
import { recentTamper } from "../components/EndpointProtection";
import { ipKey, ListToolbar, NoMatches, useListView } from "../components/DataView";
import { useDirectoryLinks } from "../lib/directory";

export function complianceSummary(e: Endpoint) {
  const bad = e.compliance.filter((c) => c.state === "non_compliant" || c.state === "failed").length;
  if (!e.compliance.length) return <Badge>Pending</Badge>;
  return bad ? <Badge tone="warn">{bad} issue{bad > 1 ? "s" : ""}</Badge> : <Badge tone="good">Compliant</Badge>;
}

export default function Endpoints() {
  const eps = useQuery<Endpoint[]>("/endpoints", { poll: 10000 });
  const gateway = useQuery<GatewayView>("/internet-gateway");
  const spare = (e: Endpoint) => backups(e, gateway.data?.ways ?? []);
  const ous = useQuery<OrgUnit[]>("/ous");
  const vulns = useQuery<VulnEndpoint[]>("/vulnerabilities/endpoints", { poll: 60000 });
  const found = new Map((vulns.data ?? []).filter((v) => v.scanned_at).map((v) => [v.id, v.counts]));
  const nav = useNavigate();
  const [params] = useSearchParams();
  const ouList = ous.data ?? [];
  const ipv4 = (e: Endpoint) => e.inventory.interfaces[0]?.ips.find((i) => !i.includes(":")) ?? e.public_ip;
  const issues = (e: Endpoint) => e.compliance.filter((c) => c.state === "non_compliant" || c.state === "failed").length;
  const view = useListView(eps.data, {
    id: "endpoints",
    search: (e) => [e.hostname, e.inventory.serial_number, e.inventory.model, e.inventory.manufacturer, e.inventory.os_name, e.public_ip, ...e.inventory.interfaces.flatMap((i) => [i.mac, ...i.ips]), ...e.inventory.logged_in_users],
    filters: [
      { kind: "enum", key: "os", label: "OS", get: (e) => e.os, options: (["windows", "macos", "linux", "android"] as const).map((o) => ({ value: o, label: osLabel[o], icon: <OsIcon os={o} className="size-3.5" /> })) },
      { kind: "enum", key: "status", label: "Status", get: (e) => (e.unenrolled_at ? "left" : e.online ? "online" : "offline"), options: [{ value: "online", label: "Online" }, { value: "offline", label: "Offline" }, { value: "left", label: "Left management" }] },
      { kind: "enum", key: "tamper", label: "Tamper", get: (e) => (recentTamper(e) ? "tamper" : "none"), options: [{ value: "tamper", label: "Tamper event (7 days)" }, { value: "none", label: "No tamper events" }] },
      { kind: "enum", key: "compliance", label: "Compliance", get: (e) => (!e.compliance.length ? "pending" : issues(e) ? "issues" : "compliant"), options: [{ value: "compliant", label: "Compliant" }, { value: "issues", label: "Non-compliant" }, { value: "pending", label: "Pending" }] },
      { kind: "enum", key: "version", label: "OS version", get: (e) => [e.inventory.os_name, e.inventory.os_version].filter(Boolean).join(" ") || null },
      ouFilter(ouList, (e: Endpoint) => e.ou_id),
      { kind: "date", key: "seen", label: "Last seen", get: (e) => (e.online ? new Date().toISOString() : e.last_seen_at) },
    ],
    sorts: {
      hostname: { label: "Endpoint", get: (e) => e.hostname },
      os: { label: "Operating system", get: (e) => `${e.inventory.os_name || e.os} ${e.inventory.os_version}` },
      serial: { label: "Serial number", get: (e) => e.inventory.serial_number },
      ip: { label: "IP address", get: (e) => ipKey(ipv4(e)) },
      via: { label: "Connection", get: (e) => viaLabel(e.connected_via) },
      ou: { label: "OU", get: (e) => (e.ou_id ? ouPath(ouList, e.ou_id) : null) },
      compliance: { label: "Compliance", get: (e) => (e.compliance.length ? issues(e) : -1), type: "number" },
      vulnerabilities: { label: "Vulnerabilities", get: (e) => { const c = found.get(e.id); return c ? c.critical * 1e6 + c.high * 1e3 + c.total : -1; }, type: "number" },
      seen: { label: "Last seen", get: (e) => (e.online ? new Date(Date.now() + 1000).toISOString() : e.last_seen_at), type: "date" },
    },
    defaultSort: { key: "hostname", dir: "asc" },
    initial: params.get("filter") === "noncompliant" ? { compliance: ["issues"] } : undefined,
  });
  const list = view.rows;

  return (
    <>
      <PageHeader title="Endpoints" guide="04-endpoints-and-agents" term="endpoint" subtitle="Every managed device, its live status, hardware and policy compliance."
        actions={<Button variant="primary" icon={<PlusCircle className="size-4" />} onClick={() => nav("/enroll")}>Enroll endpoint</Button>} />
      <Card padded={false}>
        <ListToolbar view={view} placeholder="Hostname, serial number, IP, MAC or user" noun={["endpoint", "endpoints"]} />
        {eps.loading && !eps.data ? <Loading /> : eps.error ? <div className="p-4"><ErrorNote message={eps.error} onRetry={eps.reload} /></div> : (
          <Table view={view} head={[{ label: "Endpoint", sort: "hostname" }, { label: "Operating system", sort: "os" }, { label: "Serial number", sort: "serial" }, { label: "IP address", sort: "ip" }, { label: "OU", sort: "ou" }, { label: "Compliance", sort: "compliance" }, ...(found.size ? [{ label: "Vulnerabilities", sort: "vulnerabilities", className: "hidden very-wide:table-cell" }] : []), { label: "Connection", sort: "via", className: "hidden wide:table-cell" }, { label: "Last seen", sort: "seen" }]}
            empty={list.length === 0 && (view.total > 0 ? <NoMatches view={view} /> : <EmptyState icon={<Monitor className="size-5" />} title={eps.data?.length ? "No matching endpoints" : "No endpoints enrolled yet"}
              body="Install the Endpoint Agent on a Windows, macOS, Linux or Android device." action={<Button variant="primary" onClick={() => nav("/enroll")}>Enroll your first endpoint</Button>} />)}>
            {list.map((e) => (
              <Row key={e.id} onClick={() => nav(`/endpoints/${e.id}`)}>
                <Td><div className="flex items-center gap-2.5"><StatusDot online={e.online} /><span className="grid size-8 place-items-center rounded-lg bg-panel-2"><OsIcon os={e.os} /></span>
                  <div><div className="flex items-center gap-1.5 font-medium">{e.hostname}{recentTamper(e) && <Badge tone="warn">Tamper</Badge>}</div><div className="text-xs text-ink-3">{[e.inventory.manufacturer, e.inventory.model].filter(Boolean).join(" ") || "—"}</div></div></div></Td>
                <Td><div className="text-ink-2">{e.inventory.os_name || e.os}</div><div className="text-xs text-ink-3">{e.inventory.os_edition || e.inventory.os_version}</div></Td>
                <Td className="font-mono text-[12.5px] text-ink-2">{e.inventory.serial_number || "—"}</Td>
                <Td className="font-mono text-[12.5px] text-ink-2">{ipv4(e)}</Td>
                <Td className="text-ink-2">{ouPath(ous.data ?? [], e.ou_id)}</Td>
                <Td>{complianceSummary(e)}{/* No room for its own column on most windows. */}{!!found.get(e.id)?.total && <Link to={`/endpoints/${e.id}?tab=vulnerabilities`} onClick={(ev) => ev.stopPropagation()} title="Vulnerabilities" className="mt-1 block very-wide:hidden"><Found counts={found.get(e.id)} /></Link>}</Td>
                {found.size > 0 && <Td className="hidden very-wide:table-cell"><Found counts={found.get(e.id)} /></Td>}
                <Td className="hidden wide:table-cell">{viaLabel(e.connected_via)}{!e.unenrolled_at && spare(e).length > 0 && <span className="block text-xs text-ink-3" title={`Backup: ${spare(e).map((w) => WAYS[w.kind].title).join(", ")}`}>+ {spare(e).length} backup{spare(e).length === 1 ? "" : "s"}</span>}</Td>
                <Td className="text-ink-3">{e.unenrolled_at ? <Badge tone="bad">Left management</Badge> : e.online ? <span className="text-good">Online</span> : ago(e.last_seen_at)}</Td>
              </Row>
            ))}
          </Table>
        )}
      </Card>
      <StagedComputers ous={ouList} />
      <div className="mt-5"><Explain term="agent" /></div>
    </>
  );
}

function Found({ counts }: { counts?: VulnEndpoint["counts"] }) {
  if (!counts) return <span className="text-ink-3">—</span>;
  const w = worst(counts);
  return w ? <span className="flex items-center gap-1.5"><SeverityBadge s={w} /><span className="tabular-nums text-ink-3">{counts.total.toLocaleString()}</span></span> : <Badge tone="good">Clear</Badge>;
}

/** Computer accounts from Active Directory that no agent has enrolled as yet. */
function StagedComputers({ ous }: { ous: OrgUnit[] }) {
  const { links } = useDirectoryLinks();
  const nav = useNavigate();
  const staged = links.filter((l) => l.kind === "computer" && !l.local_id)
    .sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)));
  if (!staged.length) return null;
  return (
    <Card className="mt-5" padded={false} icon={<Monitor />} title="Computer accounts not enrolled yet"
      subtitle="Pre-staged from Active Directory. When an agent with the same host name enrolls, it joins the account's OU and groups."
      actions={<Button size="sm" onClick={() => nav("/enroll")}>Enroll</Button>}>
      <Table head={[{ label: "Computer" }, { label: "Operating system" }, { label: "OU" }, { label: "Last domain sign-in" }, { label: "Source" }]}>
        {staged.map((l) => (
          <Row key={l.source + l.dn}>
            <Td><div className="font-medium">{String(l.data.name ?? "")}</div><div className="text-xs text-ink-3">{String(l.data.dns_hostname || "")}</div></Td>
            <Td><div className="text-ink-2">{String(l.data.os || "—")}</div><div className="text-xs text-ink-3">{String(l.data.os_version || "")}</div></Td>
            <Td className="text-ink-2">{ouPath(ous, (l.data.ou_id as string) ?? null)}</Td>
            <Td className="text-ink-3">{l.data.last_logon ? ago(String(l.data.last_logon)) : "Never"}</Td>
            <Td><div className="flex items-center gap-1.5 text-ink-2">{l.source_name}{l.data.enabled === false && <Badge>Disabled</Badge>}</div></Td>
          </Row>
        ))}
      </Table>
    </Card>
  );
}
