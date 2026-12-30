// The packets saved with a security alert, with why some of them matter.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { get, saveBinary } from "../lib/api";
import { bytes } from "../lib/format";
import type { AlertPackets as Packets } from "../lib/types";
import { Button, Card, ErrorNote, Loading, PageHeader, Table, Td, cx, useToast } from "../components/ui";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";
import { plural, useShowMore } from "../components/Vulnerabilities";

const clock = (at: number) => `${new Date(at / 1000).toLocaleTimeString(undefined, { hour12: false })}.${String(Math.floor(at / 1000) % 1000).padStart(3, "0")}`;

export default function AlertPackets() {
  const { id } = useParams();
  const toast = useToast();
  const q = useQuery<Packets>(`/security-alerts/${id}/packets`);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  const view = useListView(d?.rows, {
    id: "alert-packets",
    search: (p) => [p.from, p.to, p.protocol, p.info, p.why],
    filters: [
      { kind: "enum", key: "why", label: "Explanation", get: (p) => (p.why ? "yes" : "no"), options: [{ value: "yes", label: "With an explanation" }, { value: "no", label: "Without" }] },
      { kind: "enum", key: "protocol", label: "Protocol", get: (p) => p.protocol, options: ["TCP", "UDP", "DNS", "DHCP", "ICMP", "IP"].map((v) => ({ value: v, label: v })) },
    ],
    sorts: { at: { label: "Time", get: (p) => p.at, type: "number" }, bytes: { label: "Bytes", get: (p) => p.bytes, type: "number" } },
    defaultSort: { key: "at", dir: "asc" },
  });
  const { shown, more } = useShowMore(view.rows);
  const download = async () => {
    setBusy(true);
    try {
      const f = await get<{ name: string; data: string }>(`/security-alerts/${id}/packets/file`);
      const path = await saveBinary(f.name, f.data);
      toast("good", path ? `Saved to ${path}` : `Downloaded ${f.name}`);
    } catch (e) { toast("bad", (e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Link to="/security-alerts" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"><ArrowLeft className="size-4" />Security Alerts</Link>
      <PageHeader title="Suspicious packets" subtitle={d ? `${d.title} · ${d.hostname}` : undefined}
        actions={d && <Button icon={<Download className="size-4" />} loading={busy} onClick={() => void download()}>Download .pcapng</Button>} />
      {q.loading && !d ? <Loading /> : q.error && !d ? <ErrorNote message={q.error} onRetry={q.reload} /> : d && <>
        <Card padded={false} title={`${plural(d.count, "packet")}, ${bytes(d.bytes)}`} subtitle={`${new Date(d.first / 1000).toLocaleDateString()}, ${clock(d.first)} to ${clock(d.last)}`}>
          <ListToolbar view={view} placeholder="Search packets" noun={["packet", "packets"]} />
          {!view.rows.length ? <NoMatches view={view} /> : (
            <Table view={view} head={[{ key: "at", label: "Time" }, "From", "To", "Protocol", { key: "bytes", label: "Bytes" }, "Packet"]}>
              {shown.map((p, i) => (
                <tr key={i} className={cx("border-t border-line/70", p.why && "bg-warn/10")}>
                  <Td className="whitespace-nowrap font-mono text-xs text-ink-3">{clock(p.at)}</Td>
                  <Td className="font-mono text-xs">{p.from}</Td>
                  <Td className="font-mono text-xs">{p.to}</Td>
                  <Td>{p.protocol}</Td>
                  <Td className="tabular-nums">{p.bytes.toLocaleString()}</Td>
                  <Td><span className="font-mono text-xs">{p.info}</span>{p.why && <div className="text-xs font-medium">{p.why}</div>}</Td>
                </tr>
              ))}
            </Table>
          )}
          {more}
          {d.count > d.rows.length && <p className="border-t border-line/70 px-4 py-3 text-xs text-ink-3">{plural(d.count - d.rows.length, "more packet")}. Download the file to see them all in Wireshark.</p>}
        </Card>
        <p className="mt-3 text-xs text-ink-3">Only packets that match this alert were saved. They are encrypted on the Management Server and deleted after 7 days. Viewing and downloading need the Packet capture permission and are in the Audit Log.</p>
      </>}
    </>
  );
}
