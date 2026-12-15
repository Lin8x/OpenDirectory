// Tamper and removal protection (approved mockup: admin-center, Settings ›
// Endpoint protection and the endpoint's Protection card). Server side:
// crates/od-server/src/api/protection.rs.
import { useEffect, useState } from "react";
import { BellRing, KeyRound, ShieldCheck } from "lucide-react";
import { post, put } from "../lib/api";
import { useQuery } from "../lib/hooks";
import { ago } from "../lib/format";
import type { Endpoint } from "../lib/types";
import { Button, Callout, Card, CodeBlock, Dialog, Field, Input, Switch, useToast } from "./ui";

export interface ProtectionSettings {
  alerts_enabled: boolean;
  offline_hours_desktop: number;
  offline_hours_mobile: number;
  stale_days: number;
  require_unenroll_code: boolean;
}

export function useProtectionSettings() {
  return useQuery<ProtectionSettings>("/settings/endpoint-protection");
}

/** Settings › Endpoint protection. */
export function EndpointProtectionCard() {
  const toast = useToast();
  const q = useProtectionSettings();
  const [form, setForm] = useState<ProtectionSettings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) setForm(q.data); }, [q.data]);
  if (!form) return null;
  const dirty = JSON.stringify(form) !== JSON.stringify(q.data);
  const set = <K extends keyof ProtectionSettings>(k: K, v: ProtectionSettings[K]) => setForm({ ...form, [k]: v });
  const num = (k: "offline_hours_desktop" | "offline_hours_mobile" | "stale_days", max: number) => (
    <Input type="number" min={1} max={max} value={form[k]} disabled={!form.alerts_enabled} className="w-24"
      onChange={(e) => set(k, Math.max(0, Math.round(Number(e.target.value) || 0)))} />
  );
  const save = async () => {
    setBusy(true);
    try {
      const saved = await put<ProtectionSettings>("/settings/endpoint-protection", form);
      q.setData(saved); setForm(saved);
      toast("good", "Endpoint protection saved.");
    } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div id="endpoint-protection" className="lg:col-span-2">
      <Card title={<span className="flex items-center gap-2"><ShieldCheck className="size-4" />Endpoint protection</span>}
        subtitle="Alerts when endpoints stop checking in, and what it takes to remove an agent. Alerts and tamper events go to the Audit Log and to every webhook, Slack and Teams connection in Integrations.">
        <div className="space-y-5">
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <BellRing className="mt-0.5 size-4 text-ink-3" />
              <div className="flex-1">
                <Switch checked={form.alerts_enabled} onChange={(v) => set("alerts_enabled", v)} label={<span className="font-medium">Alert when endpoints stop checking in</span>} />
                <p className="mt-1 text-xs text-ink-3">Raises endpoint.offline, endpoint.stale and endpoint.online once per change, not on every check. A device that's wiped, unplugged or stripped of its agent always stops checking in.</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Computers offline after" hint="Windows, macOS and Linux. Laptops sleep, so keep this longer.">
                <span className="flex items-center gap-2">{num("offline_hours_desktop", 720)}<span className="text-sm text-ink-3">hours</span></span>
              </Field>
              <Field label="Phones and tablets offline after" hint="The Android agent checks in about every 15 minutes.">
                <span className="flex items-center gap-2">{num("offline_hours_mobile", 720)}<span className="text-sm text-ink-3">hours</span></span>
              </Field>
              <Field label="Stale after" hint="Any endpoint. Stale endpoints are candidates to retire.">
                <span className="flex items-center gap-2">{num("stale_days", 365)}<span className="text-sm text-ink-3">days</span></span>
              </Field>
            </div>
          </div>
          <div className="space-y-3 border-t border-line pt-4">
            <div className="flex items-start gap-3">
              <KeyRound className="mt-0.5 size-4 text-ink-3" />
              <div className="flex-1">
                <Switch checked={form.require_unenroll_code} onChange={(v) => set("require_unenroll_code", v)} label={<span className="font-medium">Require an unenroll code to remove the agent</span>} />
                <p className="mt-1 text-xs text-ink-3">Leave management on phones, and <span className="font-mono">opendirectory-agent unenroll</span> or <span className="font-mono">uninstall</span> on computers, need a one-time code you generate on the endpoint's page (Generate unenroll code). Attempts without one are refused and logged as tamper events.</p>
              </div>
            </div>
            {form.require_unenroll_code
              ? <Callout tone="warn" title="People can't remove the agent on their own any more">Removing the Linux package or uninstalling the Windows .msi without a code leaves the agent running. When a device is returned or reassigned, generate a code for whoever removes it.</Callout>
              : <p className="text-xs text-ink-3">Off: anyone can leave management, but it's reported first (endpoint.unenroll) and the endpoint shows Left management.</p>}
            <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-ink-3">Computers</dt><dd>Always protected: the agent service restarts on its own, puts back a deleted or edited service definition, turns a disabled service back on and reports each as a tamper event.</dd>
              <dt className="text-ink-3">Android</dt><dd>Uninstall protection when the person turns it on in the agent (Device Admin), or always on company phones set up as Device Owner, which also blocks factory reset.</dd>
            </dl>
          </div>
          <div className="flex items-center justify-end gap-3">
            <span className="text-xs text-ink-3">{dirty ? "Unsaved changes" : "Saved"}</span>
            <Button variant="primary" disabled={!dirty || busy} onClick={() => void save()}>Save</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

const MODE: Record<string, string> = {
  device_owner: "Company phone (Device Owner): can't be uninstalled, factory reset blocked",
  device_admin: "On (Device Admin): can't be uninstalled until it's turned off",
  service: "Agent service: restarts on its own",
  none: "None",
};

/** True when the agent reported a tamper event in the last 7 days. */
export function recentTamper(e: Endpoint) {
  return !!e.last_tamper_at && Date.now() - new Date(e.last_tamper_at).getTime() < 7 * 86400_000;
}

/** The endpoint's Protection card. */
export function ProtectionCard({ e, admin, onCode }: { e: Endpoint; admin: boolean; onCode: () => void }) {
  const s = useProtectionSettings();
  const mobile = e.os === "android";
  const mode = e.protection?.mode;
  return (
    <Card title={<span className="flex items-center gap-2"><ShieldCheck className="size-4" />Protection</span>}>
      <dl className="space-y-2.5 text-sm">
        <div><dt className="text-xs text-ink-3">Uninstall protection</dt>
          <dd>{mode ? MODE[mode] ?? mode : "Not reported yet (agent older than 0.20)"}</dd></div>
        <div><dt className="text-xs text-ink-3">Removing the agent</dt>
          <dd>{e.unenrolled_at ? "Already left management" : s.data?.require_unenroll_code ? "Needs an unenroll code from IT" : "Allowed, reported first"}
            {admin && !e.unenrolled_at && <> · <button className="text-accent hover:underline" onClick={onCode}>Generate code</button></>}</dd></div>
        <div><dt className="text-xs text-ink-3">Last tamper event</dt>
          <dd>{e.last_tamper_at
            ? <><span className={recentTamper(e) ? "text-warn" : ""}>{ago(e.last_tamper_at)}</span> · <a className="text-accent hover:underline" href="#/audit">Audit Log</a></>
            : "None reported"}</dd></div>
        {s.data && <div><dt className="text-xs text-ink-3">Offline alert</dt>
          <dd>{s.data.alerts_enabled ? `After ${mobile ? s.data.offline_hours_mobile : s.data.offline_hours_desktop} hours without a check-in (${mobile ? "phone" : "computer"} threshold)` : "Off (Settings › Endpoint protection)"}</dd></div>}
      </dl>
    </Card>
  );
}

/** Generate a one-time unenroll code. Shown once. */
export function UnenrollCodeDialog({ e, open, onClose }: { e: Endpoint; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [res, setRes] = useState<{ code: string; expires_at: string; required: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) setRes(null); }, [open]);
  const make = async () => {
    setBusy(true);
    try { setRes(await post(`/endpoints/${e.id}/unenroll-code`, {})); }
    catch (err) { toast("bad", (err as Error).message); } finally { setBusy(false); }
  };
  const cmd = e.os === "windows" ? `opendirectory-agent unenroll --code ${res?.code}` : `sudo opendirectory-agent unenroll --code ${res?.code}`;
  return (
    <Dialog open={open} onClose={onClose} title={`Unenroll code for ${e.hostname}`}
      footer={res ? <Button variant="primary" onClick={onClose}>Done</Button> : <><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => void make()}>Generate</Button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-ink-2">Give it to the person removing the agent. It works once, only on {e.hostname}, for 72 hours. It's shown only once; generating another one replaces it. Generating it is recorded in the Audit Log.</p>
        {res && <>
          <CodeBlock label="Unenroll code" code={res.code} />
          {!res.required && <Callout tone="warn" title="Codes aren't required right now">Turn on Require an unenroll code in Settings › Endpoint protection for this to matter.</Callout>}
          {e.os === "android"
            ? <p className="text-xs text-ink-3">On the phone: OpenDirectory Agent › Leave management, then type the code.</p>
            : <CodeBlock label={`On ${e.hostname}`} code={cmd} />}
        </>}
      </div>
    </Dialog>
  );
}
