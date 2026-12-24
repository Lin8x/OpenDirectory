// Settings › Endpoint notifications: the title, message and delivery of each
// notification the Endpoint Agent shows the people using a device.
import { useRef, useState, type ReactElement } from "react";
import { Bell, Lock } from "lucide-react";
import { put } from "../lib/api";
import { useQuery } from "../lib/hooks";
import { Button, Callout, Card, Field, Input, Tabs, Textarea, useToast } from "./ui";
import { SETTING_COLOR } from "../lib/sections";

type Delivery = "native" | "in_app" | "both" | "prompt";
type Var = { name: string; sample: string };
type NType = {
  kind: string; name: string; description: string;
  default: { title: string; body: string; delivery: Delivery };
  title: string; body: string; delivery: Delivery; delivery_fixed: boolean; variables: Var[];
};
type Settings = { types: NType[]; common_variables: Var[]; max_title: number; max_body: number };
type Edit = { title: string; body: string; delivery: Delivery };

const DELIVERY: [Exclude<Delivery, "prompt">, string, string][] = [
  ["native", "Native notification", "Windows toast, macOS Notification Center, Linux desktop notification, Android notification."],
  ["in_app", "In the agent", "Kept in the Endpoint Agent's notification list. Nothing pops up."],
  ["both", "Both", "Pops up as a native notification and stays in the agent's list."],
];
const SHORT: Record<Delivery, string> = { native: "Native", in_app: "Agent", both: "Both", prompt: "Prompt" };
const LOCKED = ["IT is connected bar", "Camera and mic indicator", "Blackout screen message"];
const OSES = [["windows", "Windows"], ["macos", "macOS"], ["linux", "Linux"], ["android", "Android"]] as const;
const NATIVE_NAME = { windows: "Windows notification (toast)", macos: "Notification Center banner", linux: "Desktop notification (libnotify)", android: "Android notification" };

function fill(s: string, vars: Var[]) {
  return s.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (m, n) => vars.find((v) => v.name === n)?.sample ?? m);
}

export function EndpointNotificationsCard() {
  const toast = useToast();
  const q = useQuery<Settings>("/settings/endpoint-notifications");
  const [sel, setSel] = useState("it_message");
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [os, setOs] = useState<(typeof OSES)[number][0]>("windows");
  const [busy, setBusy] = useState(false);
  const field = useRef<"title" | "body">("body");
  const sel0 = useRef<[number, number] | null>(null);
  const track = (f: "title" | "body") => (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => { field.current = f; sel0.current = [e.currentTarget.selectionStart ?? 0, e.currentTarget.selectionEnd ?? 0]; };
  if (!q.data) return null;
  const d = q.data;
  const cur = (t: NType): Edit => edits[t.kind] ?? { title: t.title, body: t.body, delivery: t.delivery };
  const t = d.types.find((x) => x.kind === sel) ?? d.types[0];
  const c = cur(t);
  const vars = [...t.variables, ...d.common_variables];
  const isDefault = (x: NType) => { const e = cur(x); return e.title === x.default.title && e.body === x.default.body && e.delivery === x.default.delivery; };
  const dirty = (x: NType) => { const e = cur(x); return e.title !== x.title || e.body !== x.body || e.delivery !== x.delivery; };
  const set = (p: Partial<Edit>) => setEdits({ ...edits, [t.kind]: { ...c, ...p } });

  const insert = (name: string) => {
    const f = field.current, ins = `{{${name}}}`, v = c[f];
    const el = document.getElementById(`en-${f}`) as HTMLInputElement | null;
    const [s, e] = sel0.current ?? [v.length, v.length];
    sel0.current = [s + ins.length, s + ins.length];
    set({ [f]: v.slice(0, s) + ins + v.slice(e) });
    setTimeout(() => { el?.focus(); el?.setSelectionRange(s + ins.length, s + ins.length); }, 0);
  };
  const save = async (list: Edit & { kind: string } | null) => {
    setBusy(true);
    try {
      const templates = d.types.map((x) => {
        const e = list && x.kind === list.kind ? list : { title: x.title, body: x.body, delivery: x.delivery };
        return { kind: x.kind, title: e.title, body: e.body, ...(x.delivery_fixed ? {} : { delivery: e.delivery }) };
      });
      const r = await put<Settings>("/settings/endpoint-notifications", { templates });
      q.setData(r);
      const { [t.kind]: _, ...rest } = edits;
      setEdits(rest);
      toast("good", `${t.name} saved. Endpoints pick it up at their next check-in.`);
    } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };

  const title = fill(c.title, vars).trim() || t.name, body = fill(c.body, vars);
  const native = (
    <div className={`max-w-sm border border-line bg-panel p-3 text-[12.5px] shadow-sm ${os === "macos" ? "rounded-2xl" : os === "android" ? "rounded-3xl" : os === "linux" ? "rounded-xl" : "rounded-lg"}`}>
      <div className="mb-1 flex items-center gap-1.5 text-[11px] text-ink-3"><Bell className="size-3" />OpenDirectory<span className="ml-auto">now</span></div>
      <b className="block text-[13px]">{title}</b><div className="whitespace-pre-wrap">{body}</div>
      {c.delivery === "prompt" && <div className="mt-2 flex gap-1.5"><Button size="sm" variant="primary" tabIndex={-1}>Allow</Button><Button size="sm" tabIndex={-1}>Deny</Button></div>}
    </div>
  );
  const inApp = (
    <div className="max-w-sm rounded-lg border border-line bg-panel p-3 text-[12.5px] shadow-sm">
      <div className="mb-1 text-[11px] text-ink-3">Endpoint Agent › Notifications</div>
      <div className="flex gap-2"><span className="mt-1.5 size-[7px] flex-none rounded-full bg-accent" /><div><b className="block text-[13px]">{title}</b><div className="whitespace-pre-wrap">{body}</div></div></div>
    </div>
  );
  const previews: [string, ReactElement][] = c.delivery === "prompt" ? [["Prompt (stays until answered)", native]]
    : c.delivery === "native" ? [[NATIVE_NAME[os], native]]
    : c.delivery === "in_app" ? [[os === "android" ? "Android has no agent window, so: " + NATIVE_NAME.android : "Agent window", os === "android" ? native : inApp]]
    : [[NATIVE_NAME[os], native], ...(os === "android" ? [] : [["Also kept in the agent window", inApp] as [string, ReactElement]])];

  return (
    <Card className="lg:col-span-2" icon={<Bell />} color={SETTING_COLOR.notifications} title={<span id="endpoint-notifications">Endpoint notifications</span>}
      subtitle="What the Endpoint Agent shows the people using a device, and where it shows. Changes reach endpoints at their next check-in and are recorded in the Audit Log.">
      <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-0.5">
          {d.types.map((x) => (
            <button key={x.kind} onClick={() => setSel(x.kind)}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] ${x.kind === t.kind ? "bg-accent-soft font-medium text-accent" : "hover:bg-fill"}`}>
              <span>{x.name}</span>
              <span className="text-[11px] font-normal text-ink-3">{dirty(x) ? "Unsaved · " : !isDefault(x) ? "Edited · " : ""}{SHORT[cur(x).delivery]}</span>
            </button>
          ))}
          <div className="px-2.5 pb-1 pt-3 text-[11px] font-semibold text-ink-3">Always shown</div>
          {LOCKED.map((l) => <div key={l} className="flex items-center justify-between px-2.5 py-1.5 text-[13px] text-ink-3">{l}<Lock className="size-3.5" /></div>)}
        </div>
        <div className="space-y-4">
          <p className="text-xs text-ink-3">{t.description}</p>
          <Field label="Title">
            <Input id="en-title" value={c.title} maxLength={d.max_title} onSelect={track("title")} onFocus={track("title")} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Message" hint={`${c.body.length} / ${d.max_body} characters. Windows and Android cut long text, so put the key part first.`}>
            <Textarea id="en-body" rows={3} value={c.body} maxLength={d.max_body} onSelect={track("body")} onFocus={track("body")} onChange={(e) => set({ body: e.target.value })} />
          </Field>
          <div>
            <div className="mb-1.5 text-[13px] font-medium">Variables</div>
            <div className="flex flex-wrap gap-1">
              {vars.map((v) => <button key={v.name} type="button" title={`Insert at the cursor (e.g. ${v.sample})`} onClick={() => insert(v.name)}
                className="rounded-full bg-fill px-2 py-0.5 font-mono text-[11px] text-ink-2 hover:bg-accent-soft hover:text-accent">{`{{${v.name}}}`}</button>)}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-medium">Delivery</div>
            {t.delivery_fixed
              ? <Callout title="Always a prompt">The user has to answer this one, so it shows as a dialog on top of other windows on every OS. You can change the text.</Callout>
              : <>
                <div className="grid gap-2 sm:grid-cols-3">
                  {DELIVERY.map(([k, l, h]) => (
                    <button key={k} type="button" onClick={() => set({ delivery: k })} aria-pressed={c.delivery === k}
                      className={`rounded-lg border p-2.5 text-left ${c.delivery === k ? "border-accent bg-accent-soft" : "border-line hover:bg-fill"}`}>
                      <b className="block text-[13px]">{l}</b><span className="text-[11.5px] text-ink-3">{h}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-3">The agent's list is in its Contact IT window. Where that isn't available (Help desk off, or Android), In the agent is sent as a native notification, so nothing is lost.</p>
              </>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isDefault(t) ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => set({ ...t.default })}>Reset to default</Button> : <span />}
            <Button size="sm" variant="primary" loading={busy} disabled={!dirty(t)} onClick={() => void save({ kind: t.kind, ...c })}>Save</Button>
          </div>
          <div className="border-t border-line/70 pt-4">
            <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[13px] font-medium">Preview</span>
              <div className="[&_[role=tablist]]:mb-0"><Tabs tabs={OSES.map(([id, label]) => ({ id, label }))} value={os} onChange={setOs} /></div></div>
            <div className="space-y-3">{previews.map(([l, el]) => <div key={l}><div className="mb-1.5 text-[11px] text-ink-3">{l}</div>{el}</div>)}</div>
            <p className="mt-3 text-xs text-ink-3">With sample values. The IT is connected bar, the camera and mic indicator and blackout messages always show and can't be changed.</p>
          </div>
        </div>
      </div>
    </Card>
  );
}
