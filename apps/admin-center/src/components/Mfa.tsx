// Two-factor sign-in (TOTP): enroll an authenticator app, turn it off, and
// the domain-wide requirement. Works with Microsoft Authenticator, Google
// Authenticator, 1Password, Bitwarden, Aegis and other TOTP apps.
import { useEffect, useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { ShieldCheck, Smartphone } from "lucide-react";
import { get, post, put } from "../lib/api";
import { useSession } from "../lib/session";
import { Badge, Button, Callout, Card, CopyButton, Dialog, Field, Input, Select, Switch, useToast } from "./ui";
import { SETTING_COLOR } from "../lib/sections";

function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [text]);
  // The QR code is generated locally from our own data, never from user HTML.
  return <div className="mx-auto size-48 rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Scan, confirm a code, done. */
export function MfaEnroll({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { post<{ secret: string; otpauth_uri: string }>("/auth/mfa/setup").then(setSetup).catch((e) => setErr((e as Error).message)); }, []);
  const grouped = setup?.secret.replace(/(.{4})/g, "$1 ").trim();
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr(null);
      try { await post("/auth/mfa/enable", { code }); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
    }}>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-2">
        <li>Open your authenticator app (Microsoft Authenticator, Google Authenticator, 1Password, Bitwarden…) and add an account.</li>
        <li>Scan this code, or type the setup key.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {setup ? <Qr text={setup.otpauth_uri} /> : !err && <div className="mx-auto size-48 animate-pulse rounded-lg bg-panel-2" />}
      {grouped && <div className="flex items-center justify-center gap-2"><code className="selectable rounded bg-panel-2 px-2 py-1 font-mono text-xs">{grouped}</code><CopyButton text={setup!.secret} /></div>}
      <Field label="Code from the app">
        <Input value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" autoFocus />
      </Field>
      {err && <Callout tone="warn">{err}</Callout>}
      <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={code.length !== 6 || !setup}>Turn on two-factor sign-in</Button>
    </form>
  );
}

/** Shown after sign-in when the domain requires MFA and this account has none. */
export function MfaRequired() {
  const { refresh, signOut, me } = useSession();
  return (
    <div className="rounded-2xl border border-line bg-panel p-7 shadow-xl">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><ShieldCheck className="size-5 text-accent" />Set up two-factor sign-in</h1>
      <p className="mt-1 mb-4 text-sm text-ink-2">Your organization requires a second step when {me?.user.display_name || "you"} sign{me ? "s" : ""} in. It takes a minute.</p>
      <MfaEnroll onDone={() => void refresh()} />
      <p className="mt-4 text-center text-xs"><button type="button" className="text-accent hover:underline" onClick={() => void signOut()}>Sign out</button></p>
    </div>
  );
}

interface MfaPolicy {
  require: "optional" | "delegated" | "all";
  after_sso: boolean;
  setup_days: number;
  /** Accounts with Admin Center access, and those among them without MFA. */
  accounts: number;
  without: { name: string; domain_admin: boolean }[];
}
const WHO: { id: MfaPolicy["require"]; label: string; body: string }[] = [
  { id: "all", label: "Every account", body: "Domain Admins included. Recommended." },
  { id: "delegated", label: "Delegated operators", body: "Domain Admins choose for themselves." },
  { id: "optional", label: "Nobody", body: "Optional for everyone. A stolen password is then enough to sign in." },
];
const names = (l: { name: string }[]) => (l.length > 4 ? `${l.slice(0, 4).map((x) => x.name).join(", ")} and ${l.length - 4} more` : l.map((x) => x.name).join(", "));

/** Who must use MFA in this domain, for Domain Admins. */
function MfaRules({ policy: p, onChange }: { policy: MfaPolicy; onChange: (p: MfaPolicy) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { refreshMe } = useSession();
  const save = async (n: Partial<MfaPolicy>) => {
    const { require, after_sso, setup_days } = { ...p, ...n };
    setBusy(true);
    try { onChange(await put<MfaPolicy>("/mfa-policy", { require, after_sso, setup_days })); toast("good", "Sign-in rules saved"); void refreshMe(); }
    catch (e) { toast("bad", (e as Error).message); }
    finally { setBusy(false); }
  };
  const todo = p.require === "delegated" ? p.without.filter((x) => !x.domain_admin) : p.without;
  const n = todo.length;
  return (
    <div className="space-y-4 border-t border-line/70 pt-4">
      <fieldset disabled={busy} className="space-y-1">
        <legend className="mb-1 text-[13px] font-semibold">Who must use it</legend>
        {WHO.map((w) => (
          <label key={w.id} className="flex gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-fill/60">
            <input type="radio" name="mfa-require" className="mt-0.5" checked={p.require === w.id} onChange={() => void save({ require: w.id, ...(p.require === "optional" && !p.setup_days ? { setup_days: 7 } : {}) })} />
            <span>{w.label}<small className="block text-xs text-ink-3">{w.body}</small></span>
          </label>
        ))}
      </fieldset>
      {p.require === "optional" ? (
        n > 0 && <Callout tone="warn">{n} of {p.accounts} accounts {n === 1 ? "doesn't" : "don't"} use it: {names(todo)}.</Callout>
      ) : (
        <>
          <Switch checked={p.after_sso} disabled={busy} onChange={(v) => void save({ after_sso: v })} label={<span className="text-left text-[13px]">Also ask after single sign-on<small className="block text-xs text-ink-3">Off trusts your identity provider to have asked already.</small></span>} />
          <Field label="Time to set it up">
            <Select value={p.setup_days} disabled={busy} className="max-w-64" onChange={(e) => void save({ setup_days: Number(e.target.value) })}>
              <option value={0}>At the next sign-in</option><option value={7}>7 days</option><option value={14}>14 days</option>
              {![0, 7, 14].includes(p.setup_days) && <option value={p.setup_days}>{p.setup_days} days</option>}
            </Select>
          </Field>
          {n > 0 ? <Callout>{n} account{n === 1 ? " still has" : "s still have"} to set it up: {names(todo)}. {p.setup_days ? `They see a reminder for ${p.setup_days} days, then can't continue without it.` : "They're asked right away and can't continue without it."}</Callout>
            : <p className="text-[13px] text-good">Every account that must use it has set it up.</p>}
        </>
      )}
      <p className="text-xs text-ink-3">Lost phone? Use Reset two-factor on the user&apos;s page.</p>
    </div>
  );
}

/** Settings card: your own two-factor sign-in, and the domain policy for Domain Admins. */
export function MfaCard() {
  const { me, refresh } = useSession();
  const toast = useToast();
  const [enroll, setEnroll] = useState(false);
  const [off, setOff] = useState(false);
  const [pw, setPw] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [policy, setPolicy] = useState<MfaPolicy | null>(null);
  useEffect(() => { if (me?.domain_admin) get<MfaPolicy>("/mfa-policy").then(setPolicy).catch(() => {}); }, [me?.domain_admin, me?.mfa_enabled]);
  if (!me) return null;
  return (
    <Card icon={<Smartphone />} color={SETTING_COLOR.security} title="Two-factor sign-in"
      subtitle="A code from an authenticator app, in addition to your password"
      actions={me.mfa_enabled ? <Badge tone="good">On</Badge> : <Badge>Off</Badge>}>
      <div className="space-y-4">
        {me.mfa_enabled
          ? <Button onClick={() => setOff(true)}>Turn off</Button>
          : <Button variant="primary" onClick={() => setEnroll(true)}>Set up an authenticator app</Button>}
        {me.domain_admin && policy && <MfaRules policy={policy} onChange={setPolicy} />}
      </div>
      <Dialog open={enroll} onClose={() => setEnroll(false)} title="Set up two-factor sign-in">
        {enroll && <MfaEnroll onDone={() => { setEnroll(false); toast("good", "Two-factor sign-in is on"); void refresh(); }} />}
      </Dialog>
      <Dialog open={off} onClose={() => setOff(false)} title="Turn off two-factor sign-in"
        footer={<><Button onClick={() => setOff(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!pw || code.length !== 6} onClick={async () => {
          setBusy(true);
          try { await post("/auth/mfa/disable", { password: pw, code }); setOff(false); setPw(""); setCode(""); toast("good", "Two-factor sign-in is off"); void refresh(); }
          catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
        }}>Turn off</Button></>}>
        <div className="space-y-3">
          <Field label="Password"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="Code from your app"><Input value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" /></Field>
        </div>
      </Dialog>
    </Card>
  );
}
