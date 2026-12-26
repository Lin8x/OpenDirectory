import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bell, CheckCircle2, Circle, Clock, Download, FolderTree, HardDrive, Info, KeyRound, LifeBuoy, Monitor, OctagonAlert, ShieldAlert, ShieldCheck, Terminal, TriangleAlert, Users, UserX, UsersRound, Wifi, ListChecks, ScrollText } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useFeatures } from "../lib/features";
import type { AlertSeverity, Overview as OverviewT } from "../lib/types";
import { ago, bytes, uptime } from "../lib/format";
import { Badge, Card, ErrorNote, Explain, Loading, OsIcon, Tabs, cx, GuideLink } from "../components/ui";

const STEPS: { key: string; title: string; body: string; to: string }[] = [
  { key: "created_user", title: "Add your users", body: "Create accounts for the people in your organization.", to: "/users?new=1" },
  { key: "created_group", title: "Create a security group", body: "Groups decide who can sign in where.", to: "/groups?new=1" },
  { key: "enrolled_endpoint", title: "Enroll your first endpoint", body: "Install the Endpoint Agent on a Windows, Mac or Linux computer.", to: "/enroll" },
  { key: "configured_sign_in", title: "Let a group sign in to computers", body: "A GPO with Sign-in accounts gives directory users logins on endpoints.", to: "/gpos/new?preset=signin" },
  { key: "created_policy", title: "Create your own GPO", body: "Screen lock, firewall, software and more, on every OS.", to: "/gpos/new" },
  { key: "ran_script", title: "Run a remote script", body: "Check or fix something on an endpoint without leaving your desk.", to: "/scripts" },
];

export default function Overview() {
  const { me } = useSession();
  const { data, error, loading, reload } = useQuery<OverviewT>("/overview", { poll: 10000 });
  const [sev, setSev] = useState<AlertSeverity | "all">("all");
  const { features } = useFeatures();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return null;
  const c = data.counts;
  const h = data.health;
  const done = STEPS.filter((s) => data.getting_started[s.key]).length;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const scanned = h.patching.up_to_date + h.patching.pending;
  const patchPct = scanned ? (h.patching.up_to_date / scanned) * 100 : 0;
  const compliancePct = c.endpoints ? (h.security.compliant / c.endpoints) * 100 : 0;
  const waiting = h.helpdesk.new + h.helpdesk.open;
  const helpdesk = features.helpdesk;
  const alertsTotal = h.alert_counts.critical + h.alert_counts.warning + h.alert_counts.info;
  const alerts = sev === "all" ? h.alerts : h.alerts.filter((a) => a.severity === sev);
  const pct = (n: number) => `${Math.round(n)}%`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[22px] font-semibold tracking-tight">{greet}, {me?.user.display_name.split(" ")[0]}<GuideLink to="README" /></h1>
        <p className="mt-1 text-sm text-ink-2">{data.organization} · {data.domain}</p>
      </div>
      <Explain term="management_server" />

      <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${helpdesk ? "2xl:grid-cols-6" : "2xl:grid-cols-5"}`}>
        <Kpi to="/endpoints" icon={<Wifi className="size-4" />} label="Endpoints online" value={`${h.availability.online}/${c.endpoints}`}
          sub={c.endpoints ? `${pct(h.availability.online_pct)} available · ${h.availability.offline} offline` : "None enrolled yet"} tone={h.availability.offline > 0 ? "warn" : "good"} />
        <Kpi to="#alerts" icon={<Bell className="size-4" />} label="Active alerts" value={alertsTotal}
          sub={`${h.alert_counts.critical} critical · ${h.alert_counts.warning} warning`} tone={h.alert_counts.critical ? "bad" : h.alert_counts.warning ? "warn" : "good"} />
        <Kpi to="/patches" icon={<Download className="size-4" />} label="Patch compliance" value={scanned ? pct(patchPct) : "—"}
          sub={`${h.patching.security_updates} security update${h.patching.security_updates === 1 ? "" : "s"} missing`} tone={h.patching.security ? "warn" : "good"} />
        <Kpi to="/endpoints?filter=noncompliant" icon={c.endpoints_noncompliant ? <ShieldAlert className="size-4" /> : <ShieldCheck className="size-4" />} label="Policy compliance"
          value={c.endpoints ? pct(compliancePct) : "—"} sub={c.endpoints_noncompliant ? `${c.endpoints_noncompliant} non-compliant endpoint${c.endpoints_noncompliant === 1 ? "" : "s"}` : "All endpoints compliant"} tone={c.endpoints_noncompliant ? "warn" : "good"} />
        {helpdesk && <Kpi to="/helpdesk" icon={<LifeBuoy className="size-4" />} label="Tickets waiting" value={waiting}
          sub={h.helpdesk.oldest_waiting ? `Oldest ${ago(h.helpdesk.oldest_waiting)} · ${h.helpdesk.pending} pending` : `${h.helpdesk.pending} pending on users`} tone={waiting ? "warn" : undefined} />}
        <Kpi to="/users" icon={<Users className="size-4" />} label="Users" value={c.users}
          sub={`${c.users_enabled} enabled · ${h.identity.failed_sign_ins_24h} failed sign-ins (24h)`} tone={h.identity.failed_sign_ins_24h >= 5 ? "warn" : undefined} />
      </div>

      {done < STEPS.length && (
        <Card icon={<ListChecks />} title="Get started" subtitle={`${done} of ${STEPS.length} done`} actions={<Progress value={done / STEPS.length} />}>
          <ol className="-my-1 grid gap-x-6 divide-line sm:grid-cols-2">
            {STEPS.map((s) => {
              const ok = data.getting_started[s.key];
              return (
                <li key={s.key}>
                  <Link to={s.to} className="group flex items-center gap-3 py-2.5">
                    {ok ? <CheckCircle2 className="size-5 shrink-0 text-good" /> : <Circle className="size-5 shrink-0 text-line" />}
                    <div className="min-w-0 flex-1">
                      <div className={cx("text-sm font-medium", ok && "text-ink-3 line-through")}>{s.title}</div>
                      <div className="text-xs text-ink-3">{s.body}</div>
                    </div>
                    {!ok && <ArrowRight className="size-4 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-accent" />}
                  </Link>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div id="alerts">
          <Card icon={<Bell />} title="Alerts" subtitle="Raised from what endpoints last reported" padded={false}
            actions={<Tabs value={sev} onChange={setSev} tabs={[
              { id: "all", label: `All ${alertsTotal}` }, { id: "critical", label: `Critical ${h.alert_counts.critical}` },
              { id: "warning", label: `Warning ${h.alert_counts.warning}` }, { id: "info", label: `Info ${h.alert_counts.info}` },
            ]} />}>
            {alerts.length === 0 ? (
              <div className="flex items-center gap-2 p-5 text-sm text-ink-3"><CheckCircle2 className="size-4 text-good" />No {sev === "all" ? "" : `${sev} `}alerts. Everything looks healthy.</div>
            ) : (
              <ul className="max-h-[380px] divide-y divide-line overflow-auto">
                {alerts.map((a, i) => {
                  const row = (
                    <>
                      <SevIcon s={a.severity} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm"><span className="font-medium">{a.title}</span>{a.hostname && <span className="text-ink-3"> · {a.hostname}</span>}</div>
                        {a.detail && <div className="truncate text-xs text-ink-3">{a.detail}</div>}
                      </div>
                      <Badge>{a.category}</Badge>
                    </>
                  );
                  return (
                    <li key={i}>
                      {a.endpoint_id ? <Link to={`/endpoints/${a.endpoint_id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-panel-2">{row}</Link>
                        : <div className="flex items-center gap-3 px-4 py-2.5">{row}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <Card icon={<Monitor />} title="Endpoint status" actions={<Link to="/endpoints" className="text-xs font-medium text-accent hover:underline">All endpoints</Link>}>
          <Donut segments={[
            { label: "Online", value: h.availability.online, cls: "text-good" },
            { label: "Offline", value: h.availability.offline, cls: "text-warn" },
            { label: "Stale (14+ days)", value: h.availability.stale, cls: "text-ink-3" },
          ]} center={c.endpoints ? pct(h.availability.online_pct) : "—"} centerLabel="online" />
          <div className="mt-4 border-t border-line pt-3">
            <div className="mb-2 text-[13px] font-medium text-ink-2">By operating system</div>
            <FleetBars byOs={data.endpoints_by_os} total={c.endpoints} />
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card icon={<Download />} title="Patch status" actions={<Link to="/patches" className="text-xs font-medium text-accent hover:underline">Patch Management</Link>}>
          <Stacked total={c.endpoints} segments={[
            { label: "Up to date", value: h.patching.up_to_date, cls: "bg-good" },
            { label: "Security updates missing", value: h.patching.security, cls: "bg-bad" },
            { label: "Other updates pending", value: h.patching.pending - h.patching.security, cls: "bg-warn" },
            { label: "Scan failed", value: h.patching.scan_failed, cls: "bg-ink-3" },
            { label: "Not scanned", value: h.patching.unscanned, cls: "bg-line" },
          ]} />
          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
            <Stat label="Pending updates" value={h.patching.pending_updates} />
            <Stat label="Security" value={h.patching.security_updates} tone={h.patching.security_updates ? "bad" : undefined} />
            <Stat label="Restart pending" value={h.patching.reboot_required} tone={h.patching.reboot_required ? "warn" : undefined} />
          </dl>
        </Card>

        <Card icon={<Clock />} title="Uptime" subtitle={h.availability.online ? `Average ${uptime(h.uptime.average_secs)} across online endpoints` : "No endpoints online"}>
          <div className="space-y-2">
            {h.uptime.buckets.map((b) => (
              <div key={b.label} className="flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0 text-ink-2">{b.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-2"><div className={cx("h-full rounded-full", b.label.startsWith("Over") ? "bg-warn" : "bg-accent")} style={{ width: `${h.availability.online ? (b.count / h.availability.online) * 100 : 0}%` }} /></div>
                <span className="w-6 text-right font-medium tabular-nums">{b.count}</span>
              </div>
            ))}
          </div>
          {h.uptime.longest.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-1.5 text-[13px] font-medium text-ink-2">Longest running</div>
              <ul className="space-y-1">
                {h.uptime.longest.map((u) => (
                  <li key={u.endpoint_id}><Link to={`/endpoints/${u.endpoint_id}`} className="flex items-center gap-2 text-sm hover:text-accent">
                    <OsIcon os={u.os} /><span className="flex-1 truncate">{u.hostname}</span><span className={cx("tabular-nums text-ink-3", u.uptime_secs > 30 * 86400 && "text-warn")}>{uptime(u.uptime_secs)}</span>
                  </Link></li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card icon={<ShieldCheck />} title="Security posture">
          <div className="space-y-3.5">
            <Meter label="Disk encryption" good={h.security.encrypted} bad={h.security.unencrypted} unknown={h.security.encryption_unknown} />
            <Meter label="Host firewall" good={h.security.firewall_on} bad={h.security.firewall_off} unknown={h.security.firewall_unknown} />
            <Meter label="GPO compliance" good={h.security.compliant} bad={h.security.noncompliant} unknown={0} />
            <Meter label="Agent up to date" good={h.agents.current} bad={h.agents.outdated} unknown={0} hint={`Server ${h.agents.server_version}`} />
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card icon={<HardDrive />} title="Low disk space" subtitle="Volumes under 15% free" padded={false}>
          {h.low_disk.length === 0 ? <div className="flex items-center gap-2 p-4 text-sm text-ink-3"><HardDrive className="size-4 text-good" />Every volume has room to spare.</div> : (
            <ul className="divide-y divide-line">
              {h.low_disk.map((d) => (
                <li key={`${d.endpoint_id}${d.mount}`}><Link to={`/endpoints/${d.endpoint_id}`} className="block px-4 py-2.5 hover:bg-panel-2">
                  <div className="flex items-center gap-2 text-sm"><OsIcon os={d.os} /><span className="flex-1 truncate font-medium">{d.hostname} <span className="font-normal text-ink-3">{d.mount}</span></span>
                    <span className={cx("tabular-nums", d.free_pct < 10 ? "text-bad" : "text-warn")}>{Math.round(d.free_pct)}% free</span></div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel-2"><div className={cx("h-full rounded-full", d.free_pct < 10 ? "bg-bad" : "bg-warn")} style={{ width: `${100 - d.free_pct}%` }} /></div>
                  <div className="mt-1 text-[11px] text-ink-3">{bytes(d.free_bytes)} free of {bytes(d.total_bytes)}</div>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          <Card icon={<Terminal />} title="Jobs, last 24 hours" actions={<Link to="/scripts?tab=history" className="text-xs font-medium text-accent hover:underline">Run history</Link>}>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Succeeded" value={h.jobs_24h.succeeded} tone="good" />
              <Stat label="Failed" value={h.jobs_24h.failed} tone={h.jobs_24h.failed ? "bad" : undefined} />
              <Stat label="Queued or running" value={h.jobs_24h.queued + h.jobs_24h.running} />
            </dl>
          </Card>
          {helpdesk && <Card icon={<LifeBuoy />} title="Help desk" actions={<Link to="/helpdesk" className="text-xs font-medium text-accent hover:underline">Tickets</Link>}>
            <dl className="grid grid-cols-4 gap-2 text-center">
              <Stat label="New" value={h.helpdesk.new} tone={h.helpdesk.new ? "accent" : undefined} />
              <Stat label="Open" value={h.helpdesk.open} tone={h.helpdesk.open ? "warn" : undefined} />
              <Stat label="Pending" value={h.helpdesk.pending} />
              <Stat label="Resolved (24h)" value={h.helpdesk.resolved_24h} tone="good" />
            </dl>
          </Card>}
        </div>

        <Card icon={<Users />} title="Identity" actions={<Link to="/users" className="text-xs font-medium text-accent hover:underline">Users</Link>}>
          <ul className="-my-1 divide-y divide-line text-sm">
            <IdRow icon={<KeyRound className="size-4" />} label="Failed sign-ins (24h)" value={h.identity.failed_sign_ins_24h} warn={h.identity.failed_sign_ins_24h >= 5} to="/audit" />
            <IdRow icon={<ShieldAlert className="size-4" />} label="Domain Admins without MFA" value={h.identity.admins_without_mfa} warn={h.identity.admins_without_mfa > 0} to="/users" />
            <IdRow icon={<UserX className="size-4" />} label="Disabled accounts" value={h.identity.disabled} to="/users" />
            <IdRow icon={<Clock className="size-4" />} label="Inactive 90+ days" value={h.identity.inactive_90d} warn={h.identity.inactive_90d > 0} to="/users" />
            <IdRow icon={<Users className="size-4" />} label="Never signed in" value={h.identity.never_signed_in} to="/users" />
            <IdRow icon={<KeyRound className="size-4" />} label="Must change password" value={h.identity.must_change_password} to="/users" />
          </ul>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <Mini icon={<UsersRound className="size-4" />} label="Security groups" value={c.groups} to="/groups" />
          <Mini icon={<FolderTree className="size-4" />} label="Organizational units" value={c.ous} to="/ous" />
          <Mini icon={<ShieldCheck className="size-4" />} label="Group Policy Objects" value={c.policies} to="/gpos" />
          <Mini icon={<Terminal className="size-4" />} label="Scripts queued or running" value={c.jobs_running} to="/scripts" />
          <Mini icon={<Monitor className="size-4" />} label="Stale endpoints (14+ days)" value={c.endpoints_stale} to="/endpoints" />
        </div>
        <Card icon={<ScrollText />} title="Recent activity" actions={<Link to="/audit" className="text-xs font-medium text-accent hover:underline">Audit log</Link>} padded={false}>
          {data.recent_activity.length === 0 ? <p className="p-4 text-sm text-ink-3">Nothing yet.</p> : (
            <ul className="divide-y divide-line">
              {data.recent_activity.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-4 py-2.5">
                  <span className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", a.action === "auth.failed" ? "bg-bad" : "bg-accent")} />
                  <div className="min-w-0 flex-1 text-sm">
                    <span className="font-medium">{a.actor}</span> <span className="text-ink-2">{describe(a.action)}</span> <span className="font-medium">{a.target}</span>
                    {a.details && <div className="truncate text-xs text-ink-3">{a.details}</div>}
                  </div>
                  <span className="shrink-0 text-xs text-ink-3">{ago(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

const SEV_ICON: Record<AlertSeverity, ReactNode> = {
  critical: <OctagonAlert className="size-4 shrink-0 text-bad" />,
  warning: <TriangleAlert className="size-4 shrink-0 text-warn" />,
  info: <Info className="size-4 shrink-0 text-accent" />,
};
function SevIcon({ s }: { s: AlertSeverity }) { return <span title={s}>{SEV_ICON[s]}</span>; }

const TONE_TEXT = { good: "text-good", warn: "text-warn", bad: "text-bad", accent: "text-accent" } as const;
function Stat({ label, value, tone }: { label: string; value: number; tone?: keyof typeof TONE_TEXT }) {
  return <div><dd className={cx("text-xl font-semibold tabular-nums", tone && TONE_TEXT[tone])}>{value}</dd><dt className="text-[11px] text-ink-3">{label}</dt></div>;
}

function IdRow({ icon, label, value, warn, to }: { icon: ReactNode; label: string; value: number; warn?: boolean; to: string }) {
  return (
    <li><Link to={to} className="flex items-center gap-3 py-2 hover:text-accent">
      <span className="text-ink-3">{icon}</span><span className="flex-1 text-ink-2">{label}</span>
      <span className={cx("font-semibold tabular-nums", warn && "text-warn")}>{value}</span>
    </Link></li>
  );
}

function Meter({ label, good, bad, unknown, hint }: { label: string; good: number; bad: number; unknown: number; hint?: string }) {
  const total = good + bad + unknown;
  const p = good + bad ? Math.round((good / (good + bad)) * 100) : null;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="text-ink-2">{label}{hint && <span className="ml-1.5 text-[11px] text-ink-3">{hint}</span>}</span>
        <span className="font-medium tabular-nums">{p == null ? "—" : `${p}%`}</span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-panel-2">
        {total > 0 && <><div className="bg-good" style={{ width: `${(good / total) * 100}%` }} /><div className="bg-bad" style={{ width: `${(bad / total) * 100}%` }} /></>}
      </div>
      <div className="mt-1 text-[11px] text-ink-3">{good} on · {bad} off{unknown ? ` · ${unknown} not reported` : ""}</div>
    </div>
  );
}

function Stacked({ segments, total }: { segments: { label: string; value: number; cls: string }[]; total: number }) {
  if (!total) return <p className="text-sm text-ink-3">No endpoints enrolled yet.</p>;
  return (
    <>
      <div className="flex h-3 overflow-hidden rounded-full bg-panel-2">
        {segments.filter((s) => s.value > 0).map((s) => <div key={s.label} className={s.cls} title={`${s.label}: ${s.value}`} style={{ width: `${(s.value / total) * 100}%` }} />)}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2"><span className={cx("size-2.5 rounded-sm", s.cls)} /><span className="flex-1 text-ink-2">{s.label}</span><span className="font-medium tabular-nums">{s.value}</span></li>
        ))}
      </ul>
    </>
  );
}

function Donut({ segments, center, centerLabel }: { segments: { label: string; value: number; cls: string }[]; center: string; centerLabel: string }) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  const r = 42, circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 100 100" className="size-32 shrink-0 -rotate-90" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join(", ")}>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-panel-2" />
        {total > 0 && segments.filter((s) => s.value > 0).map((s) => {
          const len = (s.value / total) * circ;
          const el = <circle key={s.label} cx="50" cy="50" r={r} fill="none" strokeWidth="10" stroke="currentColor" className={s.cls} strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-offset} />;
          offset += len;
          return el;
        })}
        <text x="50" y="50" className="rotate-90 fill-ink text-[17px] font-semibold" style={{ transformOrigin: "50px 50px" }} textAnchor="middle" dominantBaseline="central">{center}</text>
      </svg>
      <ul className="flex-1 space-y-2 text-sm">
        <li className="text-[11px] text-ink-3">{centerLabel === "online" ? `${total} endpoints` : centerLabel}</li>
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2"><span className={cx("size-2.5 rounded-full bg-current", s.cls)} /><span className="flex-1 text-ink-2">{s.label}</span><span className="font-medium tabular-nums">{s.value}</span></li>
        ))}
      </ul>
    </div>
  );
}

function Kpi({ icon, label, value, sub, to, tone }: { icon: ReactNode; label: string; value: number | string; sub: ReactNode; to: string; tone?: "good" | "warn" | "bad" }) {
  const inner = (
    <>
      <div className="flex items-center justify-between text-ink-3">
        <span className="text-[13px] font-medium">{label}</span>
        <span className={cx("grid size-7 place-items-center rounded-lg", tone === "bad" ? "bg-bad-soft text-bad" : tone === "warn" ? "bg-warn-soft text-warn" : tone === "good" ? "bg-good-soft text-good" : "bg-accent-soft text-accent")}>{icon}</span>
      </div>
      <div className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{value}</div>
      <div className="mt-2 truncate text-xs text-ink-3">{sub}</div>
    </>
  );
  const cls = "group block rounded-xl border border-line bg-panel p-4 shadow-[0_1px_2px_rgba(16,24,40,.04)] transition hover:border-accent/50 hover:shadow-md";
  return to.startsWith("#") ? <a href={to} onClick={(e) => { e.preventDefault(); document.getElementById(to.slice(1))?.scrollIntoView({ behavior: "smooth" }); }} className={cls}>{inner}</a> : <Link to={to} className={cls}>{inner}</Link>;
}

function Mini({ icon, label, value, to }: { icon: ReactNode; label: string; value: number; to: string }) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 hover:border-accent/50">
      <span className="text-ink-3">{icon}</span><span className="flex-1 text-sm text-ink-2">{label}</span><span className="text-lg font-semibold">{value}</span>
    </Link>
  );
}

function Progress({ value }: { value: number }) {
  return <div className="h-1.5 w-28 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${value * 100}%` }} /></div>;
}

function FleetBars({ byOs, total }: { byOs: Record<string, number>; total: number }) {
  const rows: { os: "windows" | "macos" | "linux" | "android"; label: string }[] = [{ os: "windows", label: "Windows" }, { os: "macos", label: "macOS" }, { os: "linux", label: "Linux" }, { os: "android", label: "Android" }];
  if (!total) return <p className="text-sm text-ink-3">No endpoints enrolled yet. <Link to="/enroll" className="text-accent hover:underline">Enroll one</Link>.</p>;
  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const n = byOs[r.label] ?? 0;
        return (
          <div key={r.os} className="flex items-center gap-3 text-sm">
            <OsIcon os={r.os} /><span className="w-20 text-ink-2">{r.label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-2"><div className="h-full rounded-full bg-accent" style={{ width: `${(n / total) * 100}%` }} /></div>
            <span className="w-8 text-right font-medium tabular-nums">{n}</span>
          </div>
        );
      })}
    </div>
  );
}

export function describe(action: string): string {
  const map: Record<string, string> = {
    "domain.setup": "created the domain", "auth.login": "signed in", "auth.failed": "failed to sign in",
    "user.create": "created user", "user.update": "updated user", "user.delete": "deleted user", "user.password_reset": "reset the password of", "user.groups": "changed groups of",
    "group.create": "created group", "group.update": "updated group", "group.delete": "deleted group", "group.members": "changed members of",
    "ou.create": "created OU", "ou.update": "updated OU", "ou.delete": "deleted OU",
    "endpoint.enroll": "enrolled", "endpoint.update": "updated endpoint", "endpoint.retire": "retired endpoint",
    "job.create": "ran a script on", "job.cancel": "cancelled job",
    "vulnerability.scan": "started a vulnerability scan on", "vulnerability.fix": "started fixing vulnerabilities on", "vulnerability.settings": "changed", "vulnerability.auto_fix": "changed automatic fixing on",
    "policy.create": "created GPO", "policy.update": "updated GPO", "policy.delete": "deleted GPO",
    "enrollment_token.create": "created enrollment token", "enrollment_token.revoke": "revoked enrollment token",
    "helpdesk.message": "opened a help desk chat on", "helpdesk.reply": "replied to a help desk ticket on", "helpdesk.resolve": "resolved a help desk ticket on",
    "helpdesk.status": "changed a help desk ticket on", "helpdesk.settings": "changed settings of", "features.update": "changed", "remote.settings": "changed",
  };
  return map[action] ?? action;
}
