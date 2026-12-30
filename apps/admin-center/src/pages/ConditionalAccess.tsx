// Conditional Access: how much accounts can do from each endpoint, server and
// replica, so one compromised machine can't reach everything.
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowUpFromLine, Ban, Check, Eye, Fingerprint, Globe, History, LifeBuoy, Minus, MonitorCheck, ShieldCheck, ShieldOff, Timer, X } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { post, put } from "../lib/api";
import { useSession } from "../lib/session";
import { ago, dateTime } from "../lib/format";
import { LEVELS, levelInfo, rank, type AccessDecision, type AccessSignIn, type ConditionalAccess as Page, type Level, type MachineRow, type Risk } from "../lib/access";
import { Button, Callout, Card, Dialog, EmptyState, ErrorNote, Field, Loading, PageHeader, Row, Select, Table, Tabs, Td, cx, useToast } from "../components/ui";
import { DecisionParts, LevelMeter, LevelSelect, RiskBadge } from "../components/Access";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";
import { useShowMore } from "../components/Vulnerabilities";

type Tab = "machines" | "signins" | "rules";
type Save = (run: () => Promise<Page>, done?: string) => Promise<boolean>;

const MODES = {
  off: { icon: <ShieldOff />, title: "Conditional Access is off", body: "Accounts have the same access from every machine." },
  report: { icon: <Eye />, title: "Report only", body: "Nothing is limited yet. Sign-ins shows what would have been." },
  on: { icon: <ShieldCheck />, title: "Conditional Access is on", body: "Limits apply to every sign-in and every request." },
};

export default function ConditionalAccess() {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab");
  const tab: Tab = wanted === "signins" || wanted === "rules" ? wanted : "machines";
  const q = useQuery<Page>("/conditional-access", { poll: 30000 });
  const { refreshMe } = useSession();
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const save: Save = async (run, done) => {
    setBusy(true);
    try { q.setData(await run()); if (done) toast("good", done); void refreshMe(); return true; }
    catch (e) { toast("bad", (e as Error).message); return false; }
    finally { setBusy(false); }
  };
  const mode = (m: Page["mode"]) => save(() => put<Page>("/conditional-access/mode", { mode: m }));
  const off = () => save(() => post<Page>("/conditional-access/off"));
  const header = <PageHeader title="Conditional Access" guide="10-web-console-and-delegation#conditional-access" subtitle="Decide how much each account can do from each endpoint, server and replica, so one compromised machine can't reach everything." />;
  const p = q.data;
  if (!p) return <>{header}{q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : <Loading />}</>;
  const m = MODES[p.mode];
  return (
    <>
      {header}
      {p.confirm_by && <KeepBanner by={p.confirm_by} busy={busy} onKeep={() => void save(() => post<Page>("/conditional-access/confirm"), "Limits stay on")} onOff={() => void off()} onExpired={() => void q.reload()} />}
      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className={cx("shrink-0 [&_svg]:size-6", p.mode === "on" ? "text-good" : "text-ink-3")}>{m.icon}</span>
          <div className="min-w-0 flex-1 basis-56 text-sm"><b className="font-semibold">{m.title}</b><div className="text-ink-3">{m.body}</div></div>
          <div className="flex flex-wrap gap-2">
            {p.mode === "off" && <Button variant="primary" needs="full" disabled={busy} onClick={() => void mode("report")}>Start with report only</Button>}
            {p.mode === "report" && <><Button needs="full" disabled={busy} onClick={() => void off()}>Turn off</Button><Button variant="primary" needs="full" disabled={busy} onClick={() => setAsk(true)}>Turn on…</Button></>}
            {p.mode === "on" && <><Button needs="full" disabled={busy} onClick={() => void mode("report")}>Report only</Button><Button disabled={busy} onClick={() => void off()}>Turn off</Button></>}
          </div>
        </div>
      </Card>
      <Tabs value={tab} onChange={(t) => setParams(t === "machines" ? {} : { tab: t }, { replace: true })} tabs={[{ id: "machines", label: "Machines" }, { id: "signins", label: "Sign-ins" }, { id: "rules", label: "Risk and rules" }]} />
      {tab === "machines" && <Machines page={p} save={save} busy={busy} />}
      {tab === "signins" && <SignIns on={p.mode === "on"} off={p.mode === "off"} />}
      {tab === "rules" && <Rules page={p} save={save} busy={busy} />}
      {ask && <TurnOn page={p} busy={busy} onClose={() => setAsk(false)} onConfirm={async () => { if (await mode("on")) setAsk(false); }} />}
    </>
  );
}

function KeepBanner({ by, busy, onKeep, onOff, onExpired }: { by: string; busy: boolean; onKeep: () => void; onOff: () => void; onExpired: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.ceil((Date.parse(by) - now) / 1000));
  useEffect(() => { if (!left) onExpired(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [!left]);
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] bg-warn-soft px-4 py-2.5 text-[13px]">
      <Timer className="size-4 shrink-0 text-warn" />
      <span className="min-w-0 flex-1 basis-56"><b className="font-semibold">Keep these limits?</b> They go back to report only in <span className="tabular-nums">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span> unless you confirm that you still have access.</span>
      <div className="flex gap-2"><Button size="sm" variant="primary" disabled={busy} onClick={onKeep}>Keep</Button><Button size="sm" disabled={busy} onClick={onOff}>Turn off</Button></div>
    </div>
  );
}

function TurnOn({ page: p, busy, onClose, onConfirm }: { page: Page; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const { me } = useSession();
  const c = p.current;
  const name = me?.user.display_name || me?.user.username;
  const Item = ({ ok, warn, children }: { ok: boolean; warn?: boolean; children: ReactNode }) => (
    <li className="flex gap-2.5">{ok ? <Check className="mt-0.5 size-4 shrink-0 text-good" /> : warn ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" /> : <X className="mt-0.5 size-4 shrink-0 text-bad" />}<span>{children}</span></li>
  );
  return (
    <Dialog open onClose={onClose} title="Turn on Conditional Access?"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!c.keeps_full} onClick={onConfirm}>Turn on</Button></>}>
      <p className="text-[13px] text-ink-2">Limits then apply to people who are signed in now, too.</p>
      <ul className="space-y-2 text-[13px]">
        <Item ok={c.keeps_full}>{c.keeps_full
          ? <>{name} keeps full access on {c.name}, which you&apos;re using now.</>
          : c.key === "unidentified"
            ? <>You&apos;re using a browser or a computer without the Endpoint Agent, which would be limited to {levelInfo(c.decision.level).label.toLowerCase()}. Give a computer full access under Machines, then turn this on in the Admin Center app on it.</>
            : <>{name} would only have {levelInfo(c.decision.level).label.toLowerCase()} on {c.name}. Give it full access under Machines first.</>}</Item>
        <Item ok={c.mfa} warn>{c.mfa ? "You signed in with a two-factor code." : "You signed in without a two-factor code. Set up two-factor sign-in, so a stolen password isn't enough."}</Item>
        <Item ok>The primary server&apos;s own console can turn this off if something goes wrong.</Item>
      </ul>
      <Callout>You then have 10 minutes to confirm that everything works. Without that, it goes back to report only.</Callout>
    </Dialog>
  );
}

const CAPS: [string, Level][] = [
  ["View endpoints, users and reports", "view"], ["Help Desk chat", "help_desk"], ["Remote help, with the user's consent", "help_desk"],
  ["Updates, services and restarts", "endpoint_admin"], ["Run a script on one endpoint", "endpoint_admin"], ["Reset a standard user's password", "endpoint_admin"],
  ["Run scripts on many endpoints", "full"], ["Read LAPS passwords", "full"], ["Accounts, groups and access policies", "full"], ["Group Policy", "full"], ["Server settings, backups and replicas", "full"],
];
const isServer = (m: MachineRow) => m.kind === "server" || m.kind === "replica";

function CheckAccess({ page: p }: { page: Page }) {
  const { me } = useSession();
  const [user, setUser] = useState(() => p.accounts.find((a) => a.id === me?.user.id)?.id ?? p.accounts[0]?.id ?? "");
  const [from, setFrom] = useState(p.current.key);
  const [through, setThrough] = useState("primary");
  const known = p.machines.some((m) => m.key === from) ? from : "unidentified";
  const q = useQuery<AccessDecision>(user ? `/conditional-access/check?user=${user}&from=${encodeURIComponent(known)}&through=${encodeURIComponent(through)}` : null);
  const { reload } = q;
  // Limits changed on this page.
  useEffect(() => { void reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p]);
  const d = q.data;
  return (
    <Card title="Check access" subtitle="See what an account could do before you change anything" className="mb-5">
      <div className="grid grid-cols-3 gap-3 narrow:grid-cols-1">
        <Field label="Account"><Select value={user} onChange={(e) => setUser(e.target.value)}>{p.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.domain_admin ? "Domain Admin" : "Delegated operator"})</option>)}</Select></Field>
        <Field label="Signed in from"><Select value={known} onChange={(e) => setFrom(e.target.value)}>{p.machines.filter((m) => m.kind !== "replica").map((m) => <option key={m.key} value={m.key}>{m.name}{m.kind === "server" ? " (its own console)" : ""}</option>)}</Select></Field>
        <Field label="Through server"><Select value={through} onChange={(e) => setThrough(e.target.value)}>{p.machines.filter(isServer).map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}</Select></Field>
      </div>
      {q.error && <div className="mt-4"><ErrorNote message={q.error} onRetry={q.reload} /></div>}
      {d && (
        <div className="mt-4 grid grid-cols-[5fr_7fr] gap-6 border-t border-line/70 pt-4 medium:grid-cols-1 narrow:grid-cols-1">
          <div>
            <h4 className={cx("text-[22px] font-semibold leading-tight tracking-tight", d.level === "blocked" && "text-bad")}>{levelInfo(d.level).label}</h4>
            <p className="mb-2.5 mt-1 text-[13px] text-ink-3">{levelInfo(d.level).body} The lowest limit wins.</p>
            <DecisionParts decision={d} />
          </div>
          <ul className="grid grid-cols-2 content-start gap-x-5 gap-y-2 text-[13px] narrow:grid-cols-1">
            {CAPS.map(([t, l]) => {
              const ok = rank(l) <= rank(d.level);
              return <li key={t} className={cx("flex gap-2", !ok && "text-ink-3")}>{ok ? <Check aria-label="Allowed" className="mt-0.5 size-4 shrink-0 text-good" /> : <Minus aria-label="Not allowed" className="mt-0.5 size-4 shrink-0" />}{t}</li>;
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Machines({ page: p, save, busy }: { page: Page; save: Save; busy: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const names = Object.fromEntries(p.accounts.map((a) => [a.id, a.name]));
  const view = useListView(p.machines, {
    id: "conditional-access",
    search: (m) => [m.name, m.detail, ...Object.keys(m.accounts).map((id) => names[id])],
    filters: [
      { kind: "enum", key: "type", label: "Type", get: (m) => (isServer(m) ? "server" : "endpoint"), options: [{ value: "endpoint", label: "Endpoints and devices" }, { value: "server", label: "Servers and replicas" }] },
      { kind: "enum", key: "risk", label: "Risk", get: (m) => m.risk, options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
      { kind: "enum", key: "level", label: "Access level", get: (m) => m.effective, options: LEVELS.map((l) => ({ value: l.id, label: l.label })) },
    ],
    sorts: {
      name: { label: "Machine", get: (m) => m.name },
      risk: { label: "Risk", get: (m) => (m.risk ? ["low", "medium", "high"].indexOf(m.risk) : -1), type: "number" },
      level: { label: "Access level", get: (m) => rank(m.effective), type: "number" },
      last: { label: "Last admin sign-in", get: (m) => (m.last_sign_in ? Date.parse(m.last_sign_in.at) : 0), type: "number" },
    },
  });
  const { shown, more } = useShowMore(view.rows);
  const machine = p.machines.find((m) => m.key === open);
  return (
    <>
      <CheckAccess page={p} />
      <Card padded={false} title="Machines" subtitle="The most accounts can do from each one, unless an account has its own limit">
        <ListToolbar view={view} placeholder="Search machines" noun={["machine", "machines"]} />
        {!view.rows.length ? <NoMatches view={view} /> : (
          <Table view={view} head={[{ label: "Machine", sort: "name" }, { label: "Risk", sort: "risk" }, { label: "Access level", sort: "level" }, "Account limits", { label: "Last admin sign-in", sort: "last" }]}>
            {shown.map((m) => {
              const own = Object.entries(m.accounts);
              return (
                <Row key={m.key} onClick={() => setOpen(m.key)}>
                  <Td><button className="text-left font-medium hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(m.key); }}>{m.name}</button><div className="text-xs text-ink-3">{m.detail}</div></Td>
                  <Td><RiskBadge risk={m.risk} /></Td>
                  <Td><LevelMeter level={m.effective} />
                    {m.effective !== m.level ? <div className="text-xs text-warn">Lowered from {levelInfo(m.level).label} by its risk</div>
                      : m.kind === "endpoint" && !m.chosen && <div className="text-xs text-ink-3">Default</div>}</Td>
                  <Td className="text-[13px]">{own.length ? own.map(([id, l]) => <div key={id} className="whitespace-nowrap">{names[id] ?? "Deleted account"}: {levelInfo(l).label}</div>) : <span className="text-ink-3">None</span>}</Td>
                  <Td className="whitespace-nowrap text-ink-3">{m.last_sign_in ? `${m.last_sign_in.username}, ${ago(m.last_sign_in.at).toLowerCase()}` : "None"}</Td>
                </Row>
              );
            })}
          </Table>
        )}
        {more}
        <p className="border-t border-line/70 px-4 py-3 text-xs text-ink-3">New endpoints start at the level of Unidentified devices until you choose one.</p>
      </Card>
      {machine && <MachineDialog key={machine.key} page={p} machine={machine} busy={busy} onClose={() => setOpen(null)}
        onSave={async (rule) => { if (await save(() => put<Page>(`/conditional-access/machines/${encodeURIComponent(machine.key)}`, rule), `Saved the limits for ${machine.name}`)) setOpen(null); }} />}
    </>
  );
}

function MachineDialog({ page: p, machine: m, busy, onClose, onSave }: { page: Page; machine: MachineRow; busy: boolean; onClose: () => void; onSave: (r: { level: Level | null; accounts: Record<string, Level>; risk: Risk | null }) => void }) {
  const [level, setLevel] = useState<Level | null>(m.chosen);
  const [accounts, setAccounts] = useState(m.accounts);
  const [risk, setRisk] = useState<Risk | null>(m.risk_by_hand ? m.risk : null);
  const base = p.machines.find((x) => x.kind === "unidentified")?.level ?? "view";
  const fallback: Level = m.chosen === null ? m.level : m.kind === "endpoint" ? base : m.kind === "replica" ? "view" : m.kind === "server" ? "full" : "view";
  const now = level ?? fallback;
  const left = p.accounts.filter((a) => !(a.id in accounts));
  const H = ({ children }: { children: ReactNode }) => <h3 className="text-[13px] font-semibold">{children}</h3>;
  return (
    <Dialog open onClose={onClose} title={m.name}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" needs="full" loading={busy} onClick={() => onSave({ level, accounts, risk })}>Save</Button></>}>
      <p className="!mt-0 text-[13px] text-ink-3">{m.detail}</p>
      <div className="space-y-2">
        <H>{isServer(m) ? "The most accounts can do through this server" : "The most accounts can do from here"}</H>
        <div role="radiogroup" className="space-y-1">
          {[...LEVELS].reverse().map((l) => {
            const no = rank(l.id) > rank(m.max);
            return (
              <label key={l.id} className={cx("flex gap-2.5 rounded-lg px-2 py-1.5 text-[13px]", no ? "opacity-50" : "hover:bg-fill/60")}>
                <input type="radio" name="level" className="mt-0.5" checked={now === l.id} disabled={no} onChange={() => setLevel(l.id)} />
                <span>{l.label}<small className="block text-xs text-ink-3">{l.body}</small></span>
              </label>
            );
          })}
        </div>
        {m.kind === "endpoint" && (level
          ? <button className="text-xs text-accent hover:underline" onClick={() => setLevel(null)}>Follow Unidentified devices instead ({levelInfo(base).label})</button>
          : <p className="text-xs text-ink-3">Follows Unidentified devices until you choose a level.</p>)}
      </div>
      {m.kind === "replica" && <Callout>A replica is read-only, so View only is the most it offers. To promote it when the primary is gone, sign in on the replica itself.</Callout>}
      <div className="space-y-2">
        <H>Limits for single accounts</H>
        <p className="text-xs text-ink-3">Used instead of the level above</p>
        {Object.entries(accounts).map(([id, l]) => {
          const a = p.accounts.find((x) => x.id === id);
          return (
            <div key={id} className="flex items-center gap-2 text-[13px]">
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{a?.name ?? "Deleted account"}</div><div className="truncate text-xs text-ink-3">{a ? (a.domain_admin ? "Domain Admin" : "Delegated operator") : ""}</div></div>
              <div className="w-40"><LevelSelect value={l} max={m.max} label={`Level for ${a?.name ?? "this account"}`} onChange={(v) => setAccounts({ ...accounts, [id]: v })} /></div>
              <Button variant="ghost" size="sm" aria-label={`Remove the limit for ${a?.name ?? "this account"}`} icon={<X className="size-4" />} onClick={() => setAccounts(Object.fromEntries(Object.entries(accounts).filter(([x]) => x !== id)))} />
            </div>
          );
        })}
        {left.length > 0 && <Select value="" aria-label="Add an account" onChange={(e) => { if (e.target.value) setAccounts({ ...accounts, [e.target.value]: LEVELS[Math.max(0, rank(now) - 1)]!.id }); }}><option value="">Add an account…</option>{left.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}
      </div>
      {m.kind !== "unidentified" && (
        <div className="space-y-2">
          <H>Risk</H>
          <Select value={risk ?? ""} aria-label="Risk" onChange={(e) => setRisk((e.target.value || null) as Risk | null)}>
            <option value="">{m.kind === "endpoint" ? "Automatic, from what the agent reports" : "Automatic"}</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </Select>
          {risk === (m.risk_by_hand ? m.risk : null) && <div className="flex flex-wrap items-center gap-2 text-[13px]"><RiskBadge risk={m.risk} /><span className="text-ink-2">{m.why.join(". ") || "No problems found"}</span></div>}
        </div>
      )}
    </Dialog>
  );
}

function SignIns({ on, off }: { on: boolean; off: boolean }) {
  const q = useQuery<AccessSignIn[]>("/conditional-access/sign-ins", { poll: 30000 });
  const view = useListView(q.data, {
    id: "conditional-access-sign-ins",
    search: (s) => [s.username, s.machine_name, s.through, s.blocked],
    filters: [
      { kind: "enum", key: "level", label: "Access level", get: (s) => s.level, options: LEVELS.map((l) => ({ value: l.id, label: l.label })) },
      { kind: "toggle", key: "blocked", label: on ? "Something was blocked" : "Would have been blocked", test: (s) => !!s.blocked },
    ],
    sorts: { at: { label: "When", get: (s) => Date.parse(s.at), type: "number" }, user: { label: "Account", get: (s) => s.username }, from: { label: "From", get: (s) => s.machine_name }, level: { label: "Access level", get: (s) => rank(s.level), type: "number" } },
    defaultSort: { key: "at", dir: "desc" },
  });
  const { shown, more } = useShowMore(view.rows);
  if (!q.data) return q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : <Loading />;
  return (
    <Card padded={false} title="Sign-ins in the last 7 days" subtitle={on ? "What each sign-in was limited to" : "What each sign-in would have been limited to"}>
      {view.total > 0 && <ListToolbar view={view} placeholder="Search sign-ins" noun={["sign-in", "sign-ins"]} />}
      {!view.total ? <EmptyState icon={<History />} title="No sign-ins yet" body={off ? "Start with report only to see which limits would apply." : "Sign-ins to the Admin Center and the od CLI show up here."} /> : !view.rows.length ? <NoMatches view={view} /> : (
        <Table view={view} head={[{ label: "When", sort: "at" }, { label: "Account", sort: "user" }, { label: "From", sort: "from" }, { label: "Access level", sort: "level" }, on ? "Was blocked" : "Would have been blocked"]}>
          {shown.map((s, i) => (
            <Row key={`${s.at}${i}`}>
              <Td className="whitespace-nowrap text-ink-3">{dateTime(s.at)}</Td>
              <Td className="font-medium">{s.username}</Td>
              <Td>{s.machine_name}<div className="text-xs text-ink-3">Through {s.through}</div></Td>
              <Td><LevelMeter level={s.level} /></Td>
              <Td>{s.blocked ? <span className="text-warn">{s.blocked}</span> : <span className="text-ink-3">Nothing</span>}</Td>
            </Row>
          ))}
        </Table>
      )}
      {more}
    </Card>
  );
}

const ENFORCED: [ReactNode, string, ReactNode][] = [
  [<Fingerprint key="i" />, "Machines prove who they are.", "The Endpoint Agent vouches for the Admin Center app and the od CLI with its device key. A machine can't pass for another, and a copied session doesn't work elsewhere."],
  [<Globe key="i" />, "Browsers and phones can't prove it.", "They count as an unidentified device, so use the Admin Center app for more access."],
  [<ArrowUpFromLine key="i" />, "No climbing.", "A session can't open, script or change a machine that allows more than the session itself does."],
  [<Ban key="i" />, "Limits only take away.", "No machine gives an account more than it already has."],
  [<MonitorCheck key="i" />, "Help desk needs the user's consent.", "At that level, remote help only opens on endpoints whose Group Policy asks the user first and doesn't allow unattended access."],
  [<LifeBuoy key="i" />, "You can't be locked out for good.", <>An administrator on the primary server itself can always turn this off with <code className="selectable font-mono text-xs">opendirectory-server conditional-access off</code>.</>],
];

function Rules({ page: p, save, busy }: { page: Page; save: Save; busy: boolean }) {
  const set = (high: Level, medium: Level) => void save(() => put<Page>("/conditional-access/risk", { high_risk: high, medium_risk: medium }), "Risk limits saved");
  return (
    <div className="space-y-5">
      <Card title="When a machine is at risk" subtitle="Risk comes from encryption, updates, vulnerabilities, compliance and agent tampering. You can also set it by hand.">
        <div className="grid grid-cols-2 gap-4 narrow:grid-cols-1">
          <Field label="High risk allows at most"><LevelSelect value={p.high_risk} max={p.medium_risk} disabled={busy} onChange={(l) => set(l, p.medium_risk)} /></Field>
          <Field label="Medium risk allows at most"><LevelSelect value={p.medium_risk} disabled={busy} onChange={(l) => set(rank(l) < rank(p.high_risk) ? l : p.high_risk, l)} /></Field>
        </div>
        <p className="mt-3 text-xs text-ink-3">Access returns by itself once the problem is fixed.</p>
      </Card>
      <Card title="How this is enforced">
        <ul className="space-y-3 text-[13px]">
          {ENFORCED.map(([icon, t, body]) => <li key={t} className="flex gap-2.5 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-3">{icon}<span><b className="font-semibold">{t}</b> {body}</span></li>)}
        </ul>
        <div className="mt-4"><Callout tone="warn" title="A replica holds a full copy of the directory and its keys.">A limit stops people working through it, but doesn&apos;t protect that copy if someone takes over the replica. Only put replicas where you&apos;d put the primary.</Callout></div>
      </Card>
    </div>
  );
}
