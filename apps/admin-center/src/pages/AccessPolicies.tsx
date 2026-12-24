// Identity and access management: JSON access policies (Effect, Action,
// Resource, Condition) attached to users, groups and roles, like AWS IAM.
// Explicit deny wins; everything else is denied by default.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Braces, CheckCircle2, Copy, FlaskConical, Info, Link2, Pencil, Plus, Radar, ShieldCheck, Tag, Trash2, UserRoundCog, X, XCircle, Users } from "lucide-react";
import { useQuery } from "../lib/hooks";
import { del, post, put } from "../lib/api";
import type { Endpoint, Group, OrgUnit, User } from "../lib/types";
import { ago } from "../lib/format";
import { useLink } from "../lib/directory";
import { Badge, Button, Callout, Card, Confirm, Dialog, Drawer, EmptyState, ErrorNote, Field, Input, Loading, PageHeader, Row, Select, Switch, Table, Tabs, Td, Textarea, cx, useToast } from "../components/ui";
import { ListToolbar, NoMatches, useListView } from "../components/DataView";
import { ouPath } from "./Users";

// ------------------------------------------------------------------ types

type Effect = "Allow" | "Deny";
type Conditions = Record<string, Record<string, string | string[] | boolean | number>>;
export interface Statement {
  Sid?: string; Effect: Effect;
  Action?: string[]; NotAction?: string[]; Resource?: string[]; NotResource?: string[];
  Condition?: Conditions;
}
export interface PolicyDocument { Version: string; Statement: Statement[] }
type PrincipalKind = "user" | "group" | "role";
interface Attachment { id: string; policy_id: string; principal_kind: PrincipalKind; principal_id: string; scope: string[]; created_by: string; created_at: string }
interface Policy {
  id: string; name: string; description: string; managed: boolean; document: PolicyDocument;
  delegation?: { trustee_kind: "user" | "group"; trustee_id: string } | null;
  created_by: string; created_at: string; updated_at: string; attachments: Attachment[];
}
interface IamRole { id: string; name: string; description: string; trusted: { kind: PrincipalKind; id: string }[]; max_session_minutes: number; require_mfa: boolean; created_by: string; created_at: string }
interface ActionInfo { action: string; label: string; description: string; resource_type: "endpoint" | "user"; group: string }
interface Catalog { version: string; actions: ActionInfo[]; condition_keys: { key: string; kind: string; description: string }[]; operators: string[] }
interface Finding { severity: "error" | "warning" | "suggestion"; statement?: number; message: string }
type TagStore = Record<string, Record<string, string>>;

const VERSION = "2026-11-28";
const arr = (v: string[] | undefined) => v ?? [];

// ------------------------------------------------------------------ directory data

interface Dir {
  users: User[]; groups: Group[]; ous: OrgUnit[]; eps: Endpoint[]; roles: IamRole[]; catalog: Catalog | null;
  reloadRoles: () => void;
}

function useDir(): Dir {
  const users = useQuery<User[]>("/users");
  const groups = useQuery<Group[]>("/groups");
  const ous = useQuery<OrgUnit[]>("/ous");
  const eps = useQuery<Endpoint[]>("/endpoints");
  const roles = useQuery<IamRole[]>("/iam/roles");
  const catalog = useQuery<Catalog>("/iam/catalog");
  return {
    users: users.data ?? [], groups: groups.data ?? [], ous: ous.data ?? [], eps: eps.data ?? [], roles: roles.data ?? [],
    catalog: catalog.data, reloadRoles: () => void roles.reload(),
  };
}

/** A friendly name for an ODRN. */
export function odrnLabel(d: Pick<Dir, "users" | "groups" | "ous" | "eps">, r: string): string {
  if (r === "*" || r === "odrn:*") return "All resources";
  const m = /^odrn:(endpoint|user|ou|group|tag)\/(.+)$/.exec(r);
  if (!m) return r;
  const [, kind, rest] = m;
  if (kind === "tag") return `Tag ${rest}`;
  const sub = kind === "ou" && rest.endsWith("/*");
  const id = sub ? rest.slice(0, -2) : rest;
  if (id.includes("*")) return `Any ${kind === "ou" ? "OU" : kind}`;
  switch (kind) {
    case "endpoint": return `Endpoint ${d.eps.find((e) => e.id === id)?.hostname ?? "(deleted)"}`;
    case "user": return `User ${d.users.find((u) => u.id === id)?.username ?? "(deleted)"}`;
    case "group": return `Group ${d.groups.find((g) => g.id === id)?.name ?? "(deleted)"}`;
    default: return `OU ${d.ous.some((o) => o.id === id) ? ouPath(d.ous, id) : "(deleted)"}${sub ? " and child OUs" : " (this OU only)"}`;
  }
}

function principalLabel(d: Dir, kind: PrincipalKind, id: string): string {
  if (kind === "user") return d.users.find((u) => u.id === id)?.username ?? "deleted user";
  if (kind === "group") return d.groups.find((g) => g.id === id)?.name ?? "deleted group";
  return d.roles.find((r) => r.id === id)?.name ?? "deleted role";
}

function AdBadge({ id }: { id: string }) {
  const l = useLink(id);
  return l ? <Badge className="py-0">{l.source_name || "AD"}</Badge> : null;
}

// ------------------------------------------------------------------ page

type TabId = "policies" | "roles" | "simulator" | "analyzer" | "tags";

export default function AccessPolicies() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as TabId) || "policies";
  const dir = useDir();
  return (
    <div className="space-y-5">
      <PageHeader title="Access Policies" guide="02-directory#access-policies-who-can-do-what"
        subtitle="Identity and access management. Policies are JSON documents that allow or deny actions on resources. An explicit deny always wins, and anything not allowed is denied." />
      <Tabs<TabId> value={tab} onChange={(t) => setParams({ tab: t })} tabs={[
        { id: "policies", label: "Policies" }, { id: "roles", label: "Roles" }, { id: "simulator", label: "Policy Simulator" },
        { id: "analyzer", label: "Access Analyzer" }, { id: "tags", label: "Resource Tags" },
      ]} />
      {tab === "policies" && <PoliciesTab dir={dir} />}
      {tab === "roles" && <RolesTab dir={dir} />}
      {tab === "simulator" && <SimulatorTab dir={dir} />}
      {tab === "analyzer" && <AnalyzerTab dir={dir} />}
      {tab === "tags" && <TagsTab dir={dir} />}
    </div>
  );
}

// ------------------------------------------------------------------ policies

function kindOf(p: Policy) { return p.managed ? "managed" : p.delegation ? "delegation" : "customer"; }
const KIND_LABEL: Record<string, string> = { managed: "OpenDirectory managed", customer: "Customer managed", delegation: "Delegation of Control" };

function PoliciesTab({ dir }: { dir: Dir }) {
  const list = useQuery<Policy[]>("/iam/policies");
  const [edit, setEdit] = useState<Policy | "new" | { copyOf: Policy } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const view = useListView(list.data, {
    id: "iam-policies",
    search: (p) => [p.name, p.description, KIND_LABEL[kindOf(p)]],
    filters: [{ kind: "enum", key: "type", label: "Type", get: (p) => kindOf(p), options: Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })) },
      { kind: "enum", key: "attached", label: "Attached", get: (p) => (p.attachments.length ? "yes" : "no"), options: [{ value: "yes", label: "Attached" }, { value: "no", label: "Not attached" }] }],
    sorts: { name: { label: "Name", get: (p) => p.name }, type: { label: "Type", get: (p) => kindOf(p) }, used: { label: "Attached to", get: (p) => p.attachments.length }, updated: { label: "Updated", get: (p) => p.updated_at, type: "date" } },
    defaultSort: { key: "name", dir: "asc" },
  });
  const current = list.data?.find((p) => p.id === open) ?? null;
  return (
    <>
      <Card padded={false}>
        <ListToolbar view={view} placeholder="Search policies" noun={["policy", "policies"]}
          extra={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit("new")}>Create policy</Button>} />
        {list.loading && !list.data ? <Loading /> : list.error ? <div className="p-4"><ErrorNote message={list.error} onRetry={list.reload} /></div> : (
          <Table view={view} head={[{ label: "Policy name", sort: "name" }, { label: "Type", sort: "type" }, { label: "Attached to", sort: "used" }, { label: "Updated", sort: "updated" }]}
            empty={view.rows.length === 0 && (view.activeCount ? <NoMatches view={view} /> : <EmptyState icon={<ShieldCheck className="size-5" />} title="No policies" body="Create one to get started." />)}>
            {view.rows.map((p) => (
              <Row key={p.id} onClick={() => setOpen(p.id)} selected={open === p.id}>
                <Td><div className="font-medium">{p.name}</div>{p.description && <div className="max-w-[520px] truncate text-xs text-ink-3">{p.description}</div>}</Td>
                <Td><Badge tone={p.managed ? "accent" : "neutral"}>{KIND_LABEL[kindOf(p)]}</Badge>{p.document.Statement.some((s) => s.Effect === "Deny") && <Badge tone="warn" className="ml-1">Deny</Badge>}</Td>
                <Td className="text-ink-2">{p.attachments.length === 0 ? <span className="text-ink-3">Not attached</span> : p.attachments.slice(0, 3).map((a) => principalLabel(dir, a.principal_kind, a.principal_id)).join(", ") + (p.attachments.length > 3 ? ` +${p.attachments.length - 3}` : "")}</Td>
                <Td className="whitespace-nowrap text-ink-3">{p.managed ? "Built in" : ago(p.updated_at)}</Td>
              </Row>
            ))}
          </Table>
        )}
      </Card>
      {current && <PolicyDrawer policy={current} dir={dir} onClose={() => setOpen(null)} onChanged={list.reload}
        onEdit={() => setEdit(current)} onCopy={() => setEdit({ copyOf: current })} />}
      {edit && <PolicyEditor dir={dir} initial={edit === "new" ? null : "copyOf" in edit ? null : edit}
        copyOf={edit !== "new" && "copyOf" in edit ? edit.copyOf : undefined}
        onClose={() => setEdit(null)} onSaved={(id) => { setEdit(null); list.reload(); setOpen(id); }} />}
    </>
  );
}

function PolicyDrawer({ policy, dir, onClose, onChanged, onEdit, onCopy }: { policy: Policy; dir: Dir; onClose: () => void; onChanged: () => void; onEdit: () => void; onCopy: () => void }) {
  const toast = useToast();
  const [attach, setAttach] = useState(false);
  const [remove, setRemove] = useState(false);
  const [json, setJson] = useState(false);
  return (
    <Drawer open onClose={onClose} title={policy.name} subtitle={KIND_LABEL[kindOf(policy)]}
      actions={<div className="flex gap-1.5">
        {!policy.managed && <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={onEdit}>Edit</Button>}
        <Button size="sm" icon={<Copy className="size-3.5" />} onClick={onCopy}>Duplicate</Button>
        {!policy.managed && <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setRemove(true)} />}
      </div>}>
      <div className="space-y-5">
        {policy.description && <p className="text-sm text-ink-2">{policy.description}</p>}
        {policy.delegation && <Callout>Made with the Delegation of Control wizard, which can still edit it. Editing the document here turns it into a regular customer-managed policy.</Callout>}
        <div>
          <div className="mb-2 flex items-center justify-between"><div className="text-sm font-semibold">Permissions</div>
            <Tabs value={json ? "json" : "summary"} onChange={(t) => setJson(t === "json")} tabs={[{ id: "summary", label: "Summary" }, { id: "json", label: "JSON" }]} /></div>
          {json ? <pre className="max-h-[420px] overflow-auto rounded-lg bg-fill p-3 font-mono text-xs">{JSON.stringify(policy.document, null, 2)}</pre>
            : <PolicySummary doc={policy.document} dir={dir} />}
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><div className="text-sm font-semibold">Attached to</div>
            <Button size="sm" icon={<Link2 className="size-3.5" />} onClick={() => setAttach(true)}>Attach</Button></div>
          {policy.attachments.length === 0 ? <p className="text-sm text-ink-3">Not attached to anyone, so it has no effect yet.</p> : (
            <div className="divide-y divide-[var(--hairline)] rounded-lg border border-[var(--hairline)]">
              {policy.attachments.map((a) => (
                <div key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><Badge className="py-0">{a.principal_kind}</Badge><b>{principalLabel(dir, a.principal_kind, a.principal_id)}</b><AdBadge id={a.principal_id} /></div>
                    <div className="text-xs text-ink-3">{a.scope.length ? `Limited to ${a.scope.map((s) => odrnLabel(dir, s)).join(", ")}` : "The policy's own resources"} · by {a.created_by} {ago(a.created_at)}</div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    try { await del(`/iam/attachments/${a.id}`); toast("good", "Detached"); onChanged(); } catch (e) { toast("bad", (e as Error).message); }
                  }}>Detach</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {attach && <AttachDialog dir={dir} policyId={policy.id} onClose={() => setAttach(false)} onDone={() => { setAttach(false); onChanged(); }} />}
      <Confirm open={remove} onClose={() => setRemove(false)} danger title={`Delete ${policy.name}?`} confirmLabel="Delete"
        body={`It's detached from ${policy.attachments.length} principal(s) first. Access it granted ends on their next request.`}
        onConfirm={async () => { await del(`/iam/policies/${policy.id}`); toast("good", "Policy deleted"); onClose(); onChanged(); }} />
    </Drawer>
  );
}

function PolicySummary({ doc, dir }: { doc: PolicyDocument; dir: Dir }) {
  const labels = new Map((dir.catalog?.actions ?? []).map((a) => [a.action, a.label]));
  return (
    <div className="space-y-2">
      {doc.Statement.map((s, i) => (
        <div key={i} className="rounded-lg border border-[var(--hairline)] p-3 text-sm">
          <div className="mb-1.5 flex items-center gap-2">
            <Badge tone={s.Effect === "Allow" ? "good" : "bad"}>{s.Effect}</Badge>
            {s.Sid && <span className="font-mono text-xs text-ink-3">{s.Sid}</span>}
          </div>
          <div className="flex flex-wrap gap-1">
            {s.NotAction && <span className="text-xs text-ink-3">Every action except</span>}
            {arr(s.Action ?? s.NotAction).map((a) => <Badge key={a} tone="accent">{a === "*" ? "All actions" : labels.get(a) ?? a}</Badge>)}
          </div>
          <div className="mt-1.5 text-ink-2">{s.NotResource ? "Everything except " : "On "}{arr(s.Resource ?? s.NotResource).map((r) => odrnLabel(dir, r)).join(", ")}</div>
          {s.Condition && Object.keys(s.Condition).length > 0 && <div className="mt-1 text-xs text-ink-3">When {condRows(s.Condition).map((r) => `${r.key} ${r.op} ${r.values}`).join(" and ")}</div>}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ editor

interface CondRow { op: string; key: string; values: string }
function condRows(c: Conditions | undefined): CondRow[] {
  const out: CondRow[] = [];
  for (const [op, keys] of Object.entries(c ?? {})) for (const [key, v] of Object.entries(keys)) out.push({ op, key, values: (Array.isArray(v) ? v : [v]).map(String).join(", ") });
  return out;
}
function rowsToCond(rows: CondRow[]): Conditions | undefined {
  const c: Conditions = {};
  for (const r of rows) {
    if (!r.op || !r.key) continue;
    const vals = r.values.split(",").map((x) => x.trim()).filter(Boolean);
    (c[r.op] ??= {})[r.key] = vals.length === 1 ? vals[0] : vals;
  }
  return Object.keys(c).length ? c : undefined;
}

const PRESETS: { label: string; row: CondRow }[] = [
  { label: "Require two-factor sign-in", row: { op: "Bool", key: "od:MultiFactorAuthPresent", values: "true" } },
  { label: "Only from these networks", row: { op: "IpAddress", key: "od:SourceIp", values: "192.168.0.0/16" } },
  { label: "Access ends at", row: { op: "DateLessThan", key: "od:CurrentTime", values: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 19) + "Z" } },
  { label: "Access starts at", row: { op: "DateGreaterThan", key: "od:CurrentTime", values: new Date().toISOString().slice(0, 19) + "Z" } },
  { label: "Endpoint OS is", row: { op: "StringEquals", key: "od:ResourceOs", values: "windows" } },
  { label: "Resource tag matches", row: { op: "StringEquals", key: "od:ResourceTag/env", values: "prod" } },
  { label: "Tag matches the user's tag (ABAC)", row: { op: "StringEquals", key: "od:ResourceTag/department", values: "${od:PrincipalTag/department}" } },
  { label: "Endpoint is online", row: { op: "Bool", key: "od:ResourceOnline", values: "true" } },
  { label: "Custom condition", row: { op: "StringEquals", key: "", values: "" } },
];

function blankStatement(): Statement { return { Effect: "Allow", Action: ["endpoint:View"], Resource: [] }; }

function PolicyEditor({ dir, initial, copyOf, onClose, onSaved }: { dir: Dir; initial: Policy | null; copyOf?: Policy; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const base = initial ?? copyOf;
  const [name, setName] = useState(initial?.name ?? (copyOf ? `${copyOf.name}Copy` : ""));
  const [description, setDescription] = useState(base?.description ?? "");
  const [doc, setDoc] = useState<PolicyDocument>(base ? structuredClone(base.document) : { Version: VERSION, Statement: [blankStatement()] });
  const [mode, setMode] = useState<"visual" | "json">("visual");
  const [text, setText] = useState("");
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const switchMode = (m: "visual" | "json") => {
    if (m === "json") { setText(JSON.stringify(doc, null, 2)); setParseErr(null); setMode(m); return; }
    try { setDoc(JSON.parse(text)); setParseErr(null); setMode(m); } catch (e) { setParseErr(`Fix the JSON first: ${(e as Error).message}`); }
  };
  const current = (): unknown => mode === "json" ? JSON.parse(text) : doc;
  // Validate as you type (like IAM Access Analyzer policy checks).
  useEffect(() => {
    const t = window.setTimeout(async () => {
      let d: unknown;
      try { d = mode === "json" ? JSON.parse(text || "{}") : doc; setParseErr(null); } catch (e) { setParseErr((e as Error).message); return; }
      try { const r = await post<{ findings: Finding[] }>("/iam/policies/validate", { document: d }); setFindings(r.findings); } catch { /* offline */ }
    }, 400);
    return () => window.clearTimeout(t);
  }, [doc, text, mode]);
  const errors = findings.filter((f) => f.severity === "error");
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const body = { name, description, document: current() };
      const p = initial ? await put<Policy>(`/iam/policies/${initial.id}`, body) : await post<Policy>("/iam/policies", body);
      toast("good", initial ? "Policy saved" : "Policy created");
      onSaved(p.id);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const setSt = (i: number, s: Statement) => setDoc((d) => ({ ...d, Statement: d.Statement.map((x, j) => (j === i ? s : x)) }));
  return (
    <Dialog open onClose={onClose} wide title={initial ? `Edit ${initial.name}` : "Create policy"}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name.trim() || !!parseErr || errors.length > 0} onClick={save}>{initial ? "Save changes" : "Create policy"}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Policy name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. BranchHelpdesk" autoFocus /></Field>
          <Field label="Description (optional)"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
        {initial?.delegation && <Callout>This policy came from the Delegation of Control wizard. If you change the document, it becomes a regular policy and leaves the wizard.</Callout>}
        <div className="flex items-center justify-between">
          <Tabs value={mode} onChange={switchMode} tabs={[{ id: "visual", label: "Visual editor" }, { id: "json", label: <><Braces className="size-3.5" />JSON</> }]} />
          {mode === "visual" && <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setDoc((d) => ({ ...d, Statement: [...d.Statement, blankStatement()] }))}>Add statement</Button>}
        </div>
        {mode === "visual" ? (
          <div className="space-y-3">
            {doc.Statement.map((s, i) => (
              <StatementEditor key={i} index={i} st={s} dir={dir} onChange={(n) => setSt(i, n)}
                onRemove={doc.Statement.length > 1 ? () => setDoc((d) => ({ ...d, Statement: d.Statement.filter((_, j) => j !== i) })) : undefined} />
            ))}
          </div>
        ) : (
          <Textarea rows={18} spellCheck={false} className="font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
        )}
        {parseErr && <Callout tone="warn">{parseErr}</Callout>}
        <Findings findings={findings} />
        {err && <Callout tone="warn">{err}</Callout>}
        <TryIt dir={dir} doc={() => { try { return current(); } catch { return null; } }} replaceId={initial?.id} />
      </div>
    </Dialog>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  if (!findings.length) return <div className="flex items-center gap-1.5 text-xs text-good"><CheckCircle2 className="size-3.5" />No issues found</div>;
  return (
    <div className="space-y-1 rounded-lg border border-[var(--hairline)] p-2.5">
      {findings.map((f, i) => (
        <div key={i} className="flex items-start gap-2 text-xs">
          {f.severity === "error" ? <XCircle className="mt-px size-3.5 shrink-0 text-bad" /> : f.severity === "warning" ? <AlertTriangle className="mt-px size-3.5 shrink-0 text-warn" /> : <Info className="mt-px size-3.5 shrink-0 text-accent" />}
          <span>{f.statement !== undefined && <b>Statement {f.statement + 1}: </b>}{f.message}</span>
        </div>
      ))}
    </div>
  );
}

function StatementEditor({ index, st, dir, onChange, onRemove }: { index: number; st: Statement; dir: Dir; onChange: (s: Statement) => void; onRemove?: () => void }) {
  const actions = dir.catalog?.actions ?? [];
  const groups = [...new Set(actions.map((a) => a.group))];
  const all = arr(st.Action).includes("*");
  const exact = new Set(actions.map((a) => a.action));
  const extra = arr(st.Action).filter((a) => a !== "*" && !exact.has(a));
  const rows = condRows(st.Condition);
  const toggle = (a: string) => {
    const cur = arr(st.Action);
    onChange({ ...st, Action: cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a] });
  };
  const setRows = (r: CondRow[]) => onChange({ ...st, Condition: rowsToCond(r) });
  return (
    <div className={cx("rounded-xl border p-3.5", st.Effect === "Deny" ? "border-bad/40" : "border-[var(--hairline)]")}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Statement {index + 1}</span>
        <div className="[&>div]:mb-0"><Tabs<Effect> value={st.Effect} onChange={(e) => onChange({ ...st, Effect: e })} tabs={[{ id: "Allow", label: "Allow" }, { id: "Deny", label: "Deny" }]} /></div>
        <Input className="!w-44" placeholder="Sid (optional)" value={st.Sid ?? ""} onChange={(e) => onChange({ ...st, Sid: e.target.value.replace(/[^A-Za-z0-9]/g, "") || undefined })} />
        <div className="flex-1" />
        {onRemove && <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={onRemove} />}
      </div>

      <div className="mb-1 text-xs font-medium text-ink-2">Actions</div>
      {st.NotAction ? <p className="text-xs text-ink-3">This statement uses NotAction ({st.NotAction.join(", ")}). Edit it in JSON.</p> : (
        <>
          <Switch checked={all} onChange={(v) => onChange({ ...st, Action: v ? ["*"] : [] })} label="All actions (*)" />
          {!all && (
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {groups.map((g) => (
                <div key={g} className="rounded-lg bg-fill/60 p-2.5">
                  <div className="mb-1 text-xs text-ink-3">{g}</div>
                  {actions.filter((a) => a.group === g).map((a) => (
                    <label key={a.action} title={`${a.action}: ${a.description}`} className="flex items-center gap-2 py-0.5 text-[13px]"><input type="checkbox" checked={arr(st.Action).includes(a.action)} onChange={() => toggle(a.action)} />{a.label}</label>
                  ))}
                </div>
              ))}
            </div>
          )}
          {extra.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{extra.map((a) => <Chip key={a} onRemove={() => onChange({ ...st, Action: arr(st.Action).filter((x) => x !== a) })}><span className="font-mono">{a}</span></Chip>)}</div>}
        </>
      )}

      <div className="mb-1 mt-4 text-xs font-medium text-ink-2">Resources</div>
      {st.NotResource ? <p className="text-xs text-ink-3">This statement uses NotResource. Edit it in JSON.</p> : (
        <ResourceList dir={dir} value={arr(st.Resource)} onChange={(r) => onChange({ ...st, Resource: r })} allowAll />
      )}

      <div className="mb-1 mt-4 text-xs font-medium text-ink-2">Conditions <span className="font-normal text-ink-3">(all must match)</span></div>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            <Select className="!w-52" value={r.op} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, op: e.target.value } : x)))}>
              {[...new Set([r.op, ...(dir.catalog?.operators ?? []), ...(dir.catalog?.operators ?? []).filter((o) => !o.includes(":")).map((o) => `${o}IfExists`)])].map((o) => <option key={o}>{o}</option>)}
            </Select>
            <Input className="!w-56 font-mono text-xs" list="od-cond-keys" placeholder="od:SourceIp" value={r.key} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
            <Input className="!w-64 font-mono text-xs" placeholder="value, value" value={r.values} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)))} />
            <button className="rounded p-1 text-ink-3 hover:bg-fill" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X className="size-3.5" /></button>
          </div>
        ))}
        <datalist id="od-cond-keys">{(dir.catalog?.condition_keys ?? []).map((k) => <option key={k.key} value={k.key.replace("<key>", "")}>{k.description}</option>)}</datalist>
        <Select className="!w-64" value="" onChange={(e) => { const p = PRESETS[Number(e.target.value)]; if (p) setRows([...rows, { ...p.row }]); }}>
          <option value="">Add condition…</option>
          {PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
        </Select>
      </div>
    </div>
  );
}

function Chip({ children, onRemove }: { children: ReactNode; onRemove?: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-fill px-2.5 py-0.5 text-xs">
      {children}{onRemove && <button onClick={onRemove}><X className="size-3" /></button>}
    </span>
  );
}

type PickKind = "all" | "endpoint" | "ou_tree" | "ou" | "group" | "user" | "tag";

/** Chips of ODRNs, with a picker that names objects instead of ids. */
function ResourceList({ dir, value, onChange, allowAll }: { dir: Dir; value: string[]; onChange: (v: string[]) => void; allowAll?: boolean }) {
  const [kind, setKind] = useState<PickKind>("ou_tree");
  const [tk, setTk] = useState("");
  const [tv, setTv] = useState("");
  const add = (r: string) => { if (r === "*") onChange(["*"]); else if (!value.includes(r)) onChange([...value.filter((x) => x !== "*"), r]); };
  const options = kind === "endpoint" ? dir.eps.map((e) => ({ id: e.id, label: e.hostname }))
    : kind === "ou" || kind === "ou_tree" ? dir.ous.map((o) => ({ id: o.id, label: ouPath(dir.ous, o.id) })).sort((a, b) => a.label.localeCompare(b.label))
    : kind === "group" ? dir.groups.filter((g) => g.name !== "Domain Admins").map((g) => ({ id: g.id, label: g.name }))
    : kind === "user" ? dir.users.filter((u) => u.role !== "admin").map((u) => ({ id: u.id, label: u.username })) : [];
  const odrn = (id: string) => kind === "ou_tree" ? `odrn:ou/${id}/*` : kind === "ou" ? `odrn:ou/${id}` : `odrn:${kind}/${id}`;
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {value.map((r) => <Chip key={r} onRemove={() => onChange(value.filter((x) => x !== r))}><span title={r}>{odrnLabel(dir, r)}</span></Chip>)}
        {!value.length && <span className="text-xs text-ink-3">{allowAll ? "Nothing yet. Add a resource, or All resources." : "None: the policy's own resources apply."}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Select className="!w-48" value={kind} onChange={(e) => setKind(e.target.value as PickKind)}>
          {allowAll && <option value="all">All resources (*)</option>}
          <option value="ou_tree">OU and child OUs</option><option value="ou">OU only</option><option value="group">Security group</option>
          <option value="endpoint">Endpoint</option><option value="user">User</option><option value="tag">Tag</option>
        </Select>
        {kind === "all" ? <Button size="sm" onClick={() => add("*")}>Add</Button>
          : kind === "tag" ? <>
            <Input className="!w-32" placeholder="key" value={tk} onChange={(e) => setTk(e.target.value)} />
            <Input className="!w-32" placeholder="value" value={tv} onChange={(e) => setTv(e.target.value)} />
            <Button size="sm" disabled={!tk.trim()} onClick={() => { add(`odrn:tag/${tk.trim()}=${tv.trim() || "*"}`); setTk(""); setTv(""); }}>Add</Button>
          </> : (
            <Select className="!w-72" value="" onChange={(e) => e.target.value && add(odrn(e.target.value))}>
              <option value="">Add…</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </Select>
          )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ attach

function PrincipalPicker({ dir, kind, id, onKind, onId, roles = true }: { dir: Dir; kind: PrincipalKind; id: string; onKind: (k: PrincipalKind) => void; onId: (id: string) => void; roles?: boolean }) {
  const opts = kind === "user" ? dir.users.filter((u) => u.role !== "admin").map((u) => ({ id: u.id, label: `${u.username}${u.display_name ? ` (${u.display_name})` : ""}` }))
    : kind === "group" ? dir.groups.filter((g) => g.name !== "Domain Admins").map((g) => ({ id: g.id, label: g.name }))
    : dir.roles.map((r) => ({ id: r.id, label: r.name }));
  return (
    <div className="flex gap-2">
      <Select className="!w-28" value={kind} onChange={(e) => { onKind(e.target.value as PrincipalKind); onId(""); }}>
        <option value="user">User</option><option value="group">Group</option>{roles && <option value="role">Role</option>}
      </Select>
      <Select value={id} onChange={(e) => onId(e.target.value)}>
        <option value="">Choose…</option>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </Select>
    </div>
  );
}

function AttachDialog({ dir, policyId, principal, onClose, onDone }: { dir: Dir; policyId?: string; principal?: { kind: PrincipalKind; id: string }; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const policies = useQuery<Policy[]>(policyId ? null : "/iam/policies");
  const [pid, setPid] = useState(policyId ?? "");
  const [kind, setKind] = useState<PrincipalKind>(principal?.kind ?? "group");
  const [id, setId] = useState(principal?.id ?? "");
  const [scope, setScope] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open onClose={onClose} title="Attach policy"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!pid || !id} onClick={async () => {
        setBusy(true); setErr(null);
        try { await post("/iam/attachments", { policy_id: pid, principal_kind: kind, principal_id: id, scope }); toast("good", "Policy attached"); onDone(); }
        catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Attach</Button></>}>
      <div className="space-y-4">
        {!policyId && <Field label="Policy"><Select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose…</option>{(policies.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.managed ? " (managed)" : ""}</option>)}</Select></Field>}
        {!principal && <Field label="Attach to" hint="Users and groups synced from Active Directory work like local ones. Nothing is written back to AD."><PrincipalPicker dir={dir} kind={kind} id={id} onKind={setKind} onId={setId} /></Field>}
        <div>
          <div className="mb-1 text-sm font-medium">Limit to (optional)</div>
          <p className="mb-2 text-xs text-ink-3">Like a role assignment scope: the policy only applies inside these OUs, groups, endpoints or tags. Leave empty to use the policy's own resources.</p>
          <ResourceList dir={dir} value={scope} onChange={setScope} />
        </div>
        {err && <Callout tone="warn">{err}</Callout>}
      </div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ roles

function RolesTab({ dir }: { dir: Dir }) {
  const pols = useQuery<Policy[]>("/iam/policies");
  const toast = useToast();
  const [edit, setEdit] = useState<IamRole | "new" | null>(null);
  const [attach, setAttach] = useState<IamRole | null>(null);
  const [remove, setRemove] = useState<IamRole | null>(null);
  const attached = (r: IamRole) => (pols.data ?? []).flatMap((p) => p.attachments.filter((a) => a.principal_kind === "role" && a.principal_id === r.id).map((a) => ({ p, a })));
  return (
    <div className="space-y-4">
      <Callout>A role is a set of permissions that trusted users or groups switch to for a limited time, like AWS IAM roles or just-in-time admin. While someone is in a role, only the role's policies apply. Switching in and out is audit-logged.</Callout>
      <div><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit("new")}>Create role</Button></div>
      {dir.roles.length === 0 ? <EmptyState icon={<UserRoundCog className="size-6" />} title="No roles yet" body="For example, a Tier2 role that help desk staff switch to for an hour to manage servers." /> : (
        <div className="grid gap-3">
          {dir.roles.map((r) => (
            <Card key={r.id} icon={<UserRoundCog />} title={<span className="flex items-center gap-2">{r.name}{r.require_mfa && <Badge tone="accent">Requires 2FA</Badge>}</span>}
              subtitle={`Sessions up to ${r.max_session_minutes >= 60 ? `${r.max_session_minutes / 60} h` : `${r.max_session_minutes} min`}`}
              actions={<div className="flex gap-1"><Button size="sm" icon={<Link2 className="size-3.5" />} onClick={() => setAttach(r)}>Attach policy</Button><Button size="sm" onClick={() => setEdit(r)}>Edit</Button><Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setRemove(r)} /></div>}>
              <div className="space-y-2 text-sm">
                {r.description && <div className="text-ink-2">{r.description}</div>}
                <div><span className="text-ink-3">Who can switch to it: </span>{r.trusted.length ? r.trusted.map((t) => `${t.kind} ${principalLabel(dir, t.kind, t.id)}`).join(", ") : <span className="text-ink-3">nobody yet</span>}</div>
                <div className="flex flex-wrap items-center gap-1.5"><span className="text-ink-3">Policies:</span>
                  {attached(r).length === 0 ? <span className="text-ink-3">none</span> : attached(r).map(({ p, a }) => (
                    <Chip key={a.id} onRemove={async () => { await del(`/iam/attachments/${a.id}`); toast("good", "Detached"); pols.reload(); }}>{p.name}{a.scope.length > 0 && ` · ${a.scope.map((s) => odrnLabel(dir, s)).join(", ")}`}</Chip>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {edit && <RoleEditor dir={dir} initial={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); dir.reloadRoles(); }} />}
      {attach && <AttachDialog dir={dir} principal={{ kind: "role", id: attach.id }} onClose={() => setAttach(null)} onDone={() => { setAttach(null); pols.reload(); }} />}
      <Confirm open={!!remove} onClose={() => setRemove(null)} danger title={`Delete role ${remove?.name}?`} confirmLabel="Delete" body="Anyone using it now drops back to their own permissions on their next request."
        onConfirm={async () => { await del(`/iam/roles/${remove!.id}`); toast("good", "Role deleted"); dir.reloadRoles(); pols.reload(); }} />
    </div>
  );
}

function RoleEditor({ dir, initial, onClose, onSaved }: { dir: Dir; initial: IamRole | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [trusted, setTrusted] = useState(initial?.trusted ?? []);
  const [mins, setMins] = useState(initial?.max_session_minutes ?? 60);
  const [mfa, setMfa] = useState(initial?.require_mfa ?? true);
  const [kind, setKind] = useState<PrincipalKind>("group");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open onClose={onClose} title={initial ? `Edit ${initial.name}` : "Create role"}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name.trim()} onClick={async () => {
        setBusy(true); setErr(null);
        const body = { name, description, trusted, max_session_minutes: mins, require_mfa: mfa };
        try { if (initial) await put(`/iam/roles/${initial.id}`, body); else await post("/iam/roles", body); toast("good", "Role saved"); onSaved(); }
        catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>{initial ? "Save" : "Create role"}</Button></>}>
      <div className="space-y-4">
        <Field label="Role name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tier2ServerAdmin" autoFocus /></Field>
        <Field label="Description (optional)"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Who can switch to this role (trust policy)">
          <div className="mb-2 flex flex-wrap gap-1.5">{trusted.map((t) => <Chip key={t.kind + t.id} onRemove={() => setTrusted(trusted.filter((x) => x !== t))}>{t.kind} {principalLabel(dir, t.kind, t.id)}</Chip>)}</div>
          <PrincipalPicker dir={dir} kind={kind} id="" roles={false} onKind={setKind} onId={(id) => id && !trusted.some((t) => t.id === id) && setTrusted([...trusted, { kind, id }])} />
        </Field>
        <Field label="Maximum session length">
          <Select value={mins} onChange={(e) => setMins(Number(e.target.value))}>{[15, 30, 60, 120, 240, 480, 720].map((m) => <option key={m} value={m}>{m >= 60 ? `${m / 60} hour${m > 60 ? "s" : ""}` : `${m} minutes`}</option>)}</Select>
        </Field>
        <Switch checked={mfa} onChange={setMfa} label="Require two-factor sign-in to switch to this role" />
        {err && <Callout tone="warn">{err}</Callout>}
      </div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ simulator

interface SimResult { action: string; resource_kind: string; resource_id: string; resource_name: string; resource_odrn: string; decision: "allowed" | "explicit_deny" | "implicit_deny"; reason: string; matched: { policy_name: string; sid: string | null; effect: Effect; via: string; statement_index: number }[] }
interface SimResponse { principal: string; domain_admin: boolean; policies: { policy_name: string; via: string; scope: string[] }[]; results: SimResult[] }

const DECISION: Record<SimResult["decision"], { label: string; tone: "good" | "bad" | "neutral" }> = {
  allowed: { label: "Allowed", tone: "good" }, explicit_deny: { label: "Explicit deny", tone: "bad" }, implicit_deny: { label: "Implicit deny", tone: "neutral" },
};

function Targets({ dir, value, onChange }: { dir: Dir; value: { kind: string; id: string }[]; onChange: (v: { kind: string; id: string }[]) => void }) {
  const [kind, setKind] = useState("endpoint");
  const name = (t: { kind: string; id: string }) => t.kind === "endpoint" ? dir.eps.find((e) => e.id === t.id)?.hostname : dir.users.find((u) => u.id === t.id)?.username;
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1.5">{value.map((t) => <Chip key={t.id} onRemove={() => onChange(value.filter((x) => x !== t))}>{t.kind} {name(t) ?? "?"}</Chip>)}</div>
      <div className="flex gap-2">
        <Select className="!w-36" value={kind} onChange={(e) => setKind(e.target.value)}><option value="endpoint">Endpoint</option><option value="user">User</option></Select>
        <Select value="" onChange={(e) => e.target.value && !value.some((v) => v.id === e.target.value) && onChange([...value, { kind, id: e.target.value }])}>
          <option value="">Add…</option>
          {(kind === "endpoint" ? dir.eps.map((x) => ({ id: x.id, label: x.hostname })) : dir.users.map((x) => ({ id: x.id, label: x.username }))).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select>
        {kind === "endpoint" && dir.eps.length > 0 && <Button size="sm" onClick={() => onChange([...value.filter((v) => v.kind !== "endpoint"), ...dir.eps.slice(0, 50).map((e) => ({ kind: "endpoint", id: e.id }))])}>All endpoints</Button>}
      </div>
    </div>
  );
}

function Results({ r }: { r: SimResponse }) {
  return (
    <div className="space-y-3">
      <div className="text-sm text-ink-2">{r.domain_admin ? "This account is a Domain Admin, so policies don't apply." : r.policies.length ? <>Evaluated {r.policies.length} attached polic{r.policies.length === 1 ? "y" : "ies"}: {r.policies.map((p) => `${p.policy_name} (via ${p.via}${p.scope.length ? ", scoped" : ""})`).join(", ")}</> : "No policies are attached, so everything is denied by default."}</div>
      <Table head={["Action", "Resource", "Decision", "Why"]}>
        {r.results.map((x, i) => (
          <Row key={i}>
            <Td className="whitespace-nowrap font-mono text-xs">{x.action}</Td>
            <Td>{x.resource_name}</Td>
            <Td><Badge tone={DECISION[x.decision].tone}>{DECISION[x.decision].label}</Badge></Td>
            <Td className="text-xs text-ink-2">{x.reason}{x.matched.length > 0 && <div className="text-ink-3">{x.matched.map((m) => `${m.effect} in ${m.policy_name}${m.sid ? `/${m.sid}` : ` #${m.statement_index + 1}`}, via ${m.via}`).join("; ")}</div>}</Td>
          </Row>
        ))}
      </Table>
    </div>
  );
}

function SimulatorTab({ dir }: { dir: Dir }) {
  const [kind, setKind] = useState<PrincipalKind>("user");
  const [id, setId] = useState("");
  const [targets, setTargets] = useState<{ kind: string; id: string }[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [ip, setIp] = useState("");
  const [mfa, setMfa] = useState("");
  const [time, setTime] = useState("");
  const [res, setRes] = useState<SimResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const userOpts = useMemo(() => dir.users, [dir.users]);
  const run = async () => {
    setBusy(true); setErr(null);
    try {
      setRes(await post<SimResponse>("/iam/simulate", {
        principal_kind: kind, principal_id: id, actions, resources: targets,
        context: { source_ip: ip || null, mfa: mfa === "" ? null : mfa === "yes", current_time: time ? new Date(time).toISOString() : null },
      }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Callout>Test what a user, group or role can do before you change anything. The simulator evaluates every attached policy the way the server does and shows the statement that decided each result.</Callout>
      <Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Principal">
            <div className="flex gap-2">
              <Select className="!w-28" value={kind} onChange={(e) => { setKind(e.target.value as PrincipalKind); setId(""); }}><option value="user">User</option><option value="group">Group</option><option value="role">Role</option></Select>
              <Select value={id} onChange={(e) => setId(e.target.value)}>
                <option value="">Choose…</option>
                {(kind === "user" ? userOpts.map((u) => ({ id: u.id, label: u.username + (u.role === "admin" ? " (Domain Admin)" : "") })) : kind === "group" ? dir.groups.map((g) => ({ id: g.id, label: g.name })) : dir.roles.map((r) => ({ id: r.id, label: r.name }))).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select>
            </div>
          </Field>
          <Field label="Actions" hint="Leave empty to test every action.">
            <div className="flex flex-wrap gap-1.5">
              {actions.map((a) => <Chip key={a} onRemove={() => setActions(actions.filter((x) => x !== a))}><span className="font-mono">{a}</span></Chip>)}
              <Select className="!w-72" value="" onChange={(e) => e.target.value && !actions.includes(e.target.value) && setActions([...actions, e.target.value])}>
                <option value="">Add action…</option>
                {(dir.catalog?.actions ?? []).map((a) => <option key={a.action} value={a.action}>{a.label} ({a.action})</option>)}
              </Select>
            </div>
          </Field>
          <Field label="Resources"><Targets dir={dir} value={targets} onChange={setTargets} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Source IP"><Input placeholder="e.g. 10.0.0.5" value={ip} onChange={(e) => setIp(e.target.value)} /></Field>
            <Field label="Two-factor"><Select value={mfa} onChange={(e) => setMfa(e.target.value)}><option value="">As configured</option><option value="yes">Signed in with 2FA</option><option value="no">Without 2FA</option></Select></Field>
            <Field label="Time"><Input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          </div>
        </div>
        <div className="mt-4"><Button variant="primary" icon={<FlaskConical className="size-4" />} loading={busy} disabled={!id || !targets.length} onClick={run}>Run simulation</Button></div>
      </Card>
      {err && <Callout tone="warn">{err}</Callout>}
      {res && <Card icon={<FlaskConical />} title={`Results for ${res.principal}`} padded><Results r={res} /></Card>}
    </div>
  );
}

/** A compact simulator inside the policy editor, for the draft document. */
function TryIt({ dir, doc, replaceId }: { dir: Dir; doc: () => unknown; replaceId?: string }) {
  const [openSim, setOpenSim] = useState(false);
  const [kind, setKind] = useState<PrincipalKind>("user");
  const [id, setId] = useState("");
  const [targets, setTargets] = useState<{ kind: string; id: string }[]>([]);
  const [res, setRes] = useState<SimResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!openSim) return <Button size="sm" icon={<FlaskConical className="size-3.5" />} onClick={() => setOpenSim(true)}>Test this policy</Button>;
  return (
    <div className="space-y-3 rounded-xl border border-[var(--hairline)] p-3.5">
      <div className="text-sm font-semibold">Test this policy</div>
      <p className="text-xs text-ink-3">Evaluates the draft as if attached to the principal, together with what they already have.</p>
      <PrincipalPicker dir={dir} kind={kind} id={id} onKind={setKind} onId={setId} />
      <Targets dir={dir} value={targets} onChange={setTargets} />
      <Button size="sm" variant="primary" disabled={!id || !targets.length} onClick={async () => {
        setErr(null);
        const d = doc();
        if (!d) { setErr("Fix the JSON first"); return; }
        try { setRes(await post<SimResponse>("/iam/simulate", { principal_kind: kind, principal_id: id, resources: targets, policy: d, replace_policy_id: replaceId })); }
        catch (e) { setErr((e as Error).message); }
      }}>Run</Button>
      {err && <Callout tone="warn">{err}</Callout>}
      {res && <Results r={res} />}
    </div>
  );
}

// ------------------------------------------------------------------ analyzer

interface AnalyzerFinding { severity: Finding["severity"]; category: string; policy_id?: string; policy_name?: string; message: string }
interface WhoResp { resource: string; protected: boolean; principals: { principal: string; actions: { action: string; label: string; via: string[] }[] }[] }

function AnalyzerTab({ dir }: { dir: Dir }) {
  const a = useQuery<{ findings: AnalyzerFinding[]; analyzed_at: string; policies: number; attachments: number; roles: number }>("/iam/analyzer");
  const [target, setTarget] = useState<{ kind: string; id: string } | null>(null);
  const who = useQuery<WhoResp>(target ? `/iam/who-has-access?kind=${target.kind}&id=${target.id}` : null);
  const icon = (s: Finding["severity"]) => s === "error" ? <XCircle className="size-4 text-bad" /> : s === "warning" ? <AlertTriangle className="size-4 text-warn" /> : <Info className="size-4 text-accent" />;
  return (
    <div className="space-y-4">
      <Card icon={<Radar />} title="Findings" subtitle={a.data ? `${a.data.policies} policies, ${a.data.attachments} attachments and ${a.data.roles} roles checked ${ago(a.data.analyzed_at)}` : undefined}
        actions={<Button size="sm" icon={<Radar className="size-3.5" />} onClick={a.reload}>Analyze again</Button>}>
        {a.loading && !a.data ? <Loading /> : a.error ? <ErrorNote message={a.error} onRetry={a.reload} /> : a.data!.findings.length === 0 ? (
          <div className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-good" />No findings. Every policy is valid, attached and scoped.</div>
        ) : (
          <div className="space-y-2">
            {a.data!.findings.map((f, i) => (
              <div key={i} className="flex items-start gap-2.5 text-sm">
                <span className="mt-0.5">{icon(f.severity)}</span>
                <div>{f.policy_name && <b>{f.policy_name}: </b>}{f.message}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card icon={<Users />} title="Who has access" subtitle="Pick an endpoint or user to see every account and role that can act on it, and through which policy.">
        <div className="flex gap-2">
          <Select className="!w-36" value={target?.kind ?? "endpoint"} onChange={(e) => setTarget({ kind: e.target.value, id: "" })}><option value="endpoint">Endpoint</option><option value="user">User</option></Select>
          <Select className="!w-80" value={target?.id ?? ""} onChange={(e) => setTarget({ kind: target?.kind ?? "endpoint", id: e.target.value })}>
            <option value="">Choose…</option>
            {((target?.kind ?? "endpoint") === "endpoint" ? dir.eps.map((x) => ({ id: x.id, label: x.hostname })) : dir.users.map((x) => ({ id: x.id, label: x.username }))).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
        </div>
        {target?.id && (who.loading && !who.data ? <Loading /> : who.data && (
          <div className="mt-4 space-y-2">
            {who.data.protected && <Callout>This is a Domain Admin account. It's protected and never in a delegated scope.</Callout>}
            <p className="text-xs text-ink-3">Domain Admins always have full control and aren't listed.</p>
            {who.data.principals.length === 0 ? <p className="text-sm text-ink-3">Nobody else has access.</p> : who.data.principals.map((p) => (
              <div key={p.principal} className="rounded-lg border border-[var(--hairline)] p-3 text-sm">
                <div className="mb-1.5 font-medium">{p.principal}</div>
                <div className="flex flex-wrap gap-1">{p.actions.map((x) => <span key={x.action} title={x.via.join("\n")}><Badge tone="accent">{x.label}</Badge></span>)}</div>
              </div>
            ))}
          </div>
        ))}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ tags

function TagsTab({ dir }: { dir: Dir }) {
  const tags = useQuery<TagStore>("/iam/tags");
  const [edit, setEdit] = useState<{ kind: string; id: string } | null>(null);
  const name = (key: string) => {
    const [kind, id] = key.split("/");
    return kind === "endpoint" ? `Endpoint ${dir.eps.find((e) => e.id === id)?.hostname ?? "?"}` : kind === "user" ? `User ${dir.users.find((u) => u.id === id)?.username ?? "?"}`
      : kind === "group" ? `Group ${dir.groups.find((g) => g.id === id)?.name ?? "?"}` : `OU ${ouPath(dir.ous, id)}`;
  };
  const [kind, setKind] = useState("endpoint");
  const opts = kind === "endpoint" ? dir.eps.map((x) => ({ id: x.id, label: x.hostname })) : kind === "user" ? dir.users.map((x) => ({ id: x.id, label: x.username }))
    : kind === "group" ? dir.groups.map((x) => ({ id: x.id, label: x.name })) : dir.ous.map((o) => ({ id: o.id, label: ouPath(dir.ous, o.id) }));
  const entries = Object.entries(tags.data ?? {});
  return (
    <div className="space-y-4">
      <Callout>Tags are key=value labels on endpoints, users, OUs and groups. Use them as resources (<code>odrn:tag/env=prod</code>) or in conditions (<code>od:ResourceTag/env</code>, <code>od:PrincipalTag/department</code>) for attribute-based access control. Tags live on this server only.</Callout>
      <div className="flex gap-2">
        <Select className="!w-36" value={kind} onChange={(e) => setKind(e.target.value)}><option value="endpoint">Endpoint</option><option value="user">User</option><option value="group">Group</option><option value="ou">OU</option></Select>
        <Select className="!w-80" value="" onChange={(e) => e.target.value && setEdit({ kind, id: e.target.value })}><option value="">Tag an object…</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Select>
      </div>
      {tags.loading && !tags.data ? <Loading /> : entries.length === 0 ? <EmptyState icon={<Tag className="size-6" />} title="No tags yet" body="Tag production servers env=prod, then deny remote shells to them, for example." /> : (
        <Card padded={false}>
          <Table head={["Object", "Tags", ""]}>
            {entries.map(([key, t]) => (
              <Row key={key}>
                <Td className="font-medium">{name(key)}</Td>
                <Td><div className="flex flex-wrap gap-1">{Object.entries(t).map(([k, v]) => <Badge key={k}>{k}={v}</Badge>)}</div></Td>
                <Td className="text-right"><Button size="sm" onClick={() => { const [k, id] = key.split("/"); setEdit({ kind: k, id }); }}>Edit</Button></Td>
              </Row>
            ))}
          </Table>
        </Card>
      )}
      {edit && <TagEditor target={edit} label={name(`${edit.kind}/${edit.id}`)} initial={tags.data?.[`${edit.kind}/${edit.id}`] ?? {}} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); tags.reload(); }} />}
    </div>
  );
}

function TagEditor({ target, label, initial, onClose, onSaved }: { target: { kind: string; id: string }; label: string; initial: Record<string, string>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<[string, string][]>(Object.entries(initial).length ? Object.entries(initial) : [["", ""]]);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open onClose={onClose} title={`Tags on ${label}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={async () => {
        try { await put(`/iam/tags/${target.kind}/${target.id}`, Object.fromEntries(rows.filter(([k]) => k.trim()))); toast("good", "Tags saved"); onSaved(); }
        catch (e) { setErr((e as Error).message); }
      }}>Save</Button></>}>
      <div className="space-y-2">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex gap-2">
            <Input placeholder="Key, e.g. env" value={k} onChange={(e) => setRows(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} />
            <Input placeholder="Value, e.g. prod" value={v} onChange={(e) => setRows(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
            <button className="rounded p-1 text-ink-3 hover:bg-fill" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X className="size-4" /></button>
          </div>
        ))}
        <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setRows([...rows, ["", ""]])}>Add tag</Button>
        {err && <Callout tone="warn">{err}</Callout>}
      </div>
    </Dialog>
  );
}
