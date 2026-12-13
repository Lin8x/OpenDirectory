// Help for the forms that connect to Active Directory or to an OpenDirectory
// primary: find a domain controller from the domain name, and explain where
// every value comes from.
import { useState } from "react";
import { ChevronDown, ChevronRight, HelpCircle, Search } from "lucide-react";
import { post } from "../lib/api";
import { Button, Callout, CodeBlock, Input } from "./ui";

/** The server's plain-language reading of a failed connection test. */
export interface Diagnosis { code: string; title: string; summary: string; steps: string[] }

/** Text with `backticks` shown as inline code. */
function Ticks({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/).map((p, i) => p.startsWith("`") && p.endsWith("`") && p.length > 1
    ? <code key={i} className="selectable rounded bg-panel-2 px-1 py-px font-mono text-[12px] text-ink">{p.slice(1, -1)}</code>
    : <span key={i}>{p}</span>)}</>;
}

/** Result of Test connection: success, or what went wrong and what to do, with the raw error behind a toggle. */
export function ConnectionResult({ ok, message, diagnosis }: { ok: boolean; message: string; diagnosis?: Diagnosis | null }) {
  const [raw, setRaw] = useState(false);
  if (ok) return <Callout tone="good">{message}</Callout>;
  if (!diagnosis) return <Callout tone="warn" title="Test connection failed"><span className="selectable break-words">{message}</span></Callout>;
  return (
    <Callout tone="warn" title={diagnosis.title}>
      <p className="mt-0.5"><Ticks text={diagnosis.summary} /></p>
      {diagnosis.steps.length > 0 && (
        <>
          <div className="mt-2 font-medium text-ink">What to do</div>
          <ol className="mt-1 list-decimal space-y-1 pl-5">{diagnosis.steps.map((s, i) => <li key={i}><Ticks text={s} /></li>)}</ol>
        </>
      )}
      <button type="button" aria-expanded={raw} onClick={() => setRaw(!raw)} className="mt-2 flex items-center gap-1 text-xs font-medium text-accent hover:underline">
        {raw ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}Details
      </button>
      {raw && <pre className="selectable mt-1 whitespace-pre-wrap break-all rounded-md bg-panel-2 px-2 py-1.5 font-mono text-[11px] text-ink-2">{message}</pre>}
    </Callout>
  );
}

export interface Discovered { ok: boolean; message: string; url: string; starttls: boolean; base_dn: string; dc_host: string }

/** Type the domain name; fills in a domain controller and the base DN. */
export function FindDomainController({ path, onFound, primary }: { path: string; onFound: (d: Discovered) => void; primary?: boolean }) {
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Discovered | null>(null);
  const find = async () => {
    setBusy(true);
    try {
      const d = await post<Discovered>(path, { domain });
      setRes(d);
      if (d.ok) onFound(d);
    } catch (e) { setRes({ ok: false, message: (e as Error).message, url: "", starttls: false, base_dn: "", dc_host: "" }); }
    finally { setBusy(false); }
  };
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="text-[13px] font-medium">{primary ? "Find the primary server" : "Find a domain controller"}</div>
      <p className="mt-0.5 text-xs text-ink-3">{primary
        ? "Type the primary's name or IP address, with :port if its LDAP server doesn't use 636 or 389. The address and base DN are filled in for you."
        : "Type your domain name, or a domain controller's name or IP address. OpenDirectory finds it and fills in the address and base DN."}</p>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void find(); }}>
        <Input value={domain} onChange={(e) => setDomain(e.target.value.trim())} placeholder={primary ? "od01.corp.contoso.com or 192.168.1.10:1636" : "corp.contoso.com or 192.168.1.10"} />
        <Button type="submit" icon={<Search className="size-3.5" />} loading={busy} disabled={!domain}>Find</Button>
      </form>
      {res && <div className="mt-2"><Callout tone={res.ok ? "good" : "warn"}>{res.message}</Callout></div>}
    </div>
  );
}

/** "Where do I find this?": field-by-field, with PowerShell for Active Directory. */
export function WhereToFind({ kind }: { kind: "ad" | "od" }) {
  return (
    <details className="group rounded-xl border border-line px-3 py-2 text-[13px]">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-accent"><HelpCircle className="size-3.5" />Where do I find this?</summary>
      {kind === "ad" ? (
        <div className="mt-2 space-y-3 text-ink-2">
          <p>Run these in PowerShell on a domain controller, or on any domain-joined PC with RSAT installed.</p>
          <div>
            <b className="text-ink">Domain controller.</b> The name of any of your DCs, as <code>ldaps://name</code>. Check that LDAPS (port 636) is open; if it isn't, the DC has no certificate, so use <code>ldap://name</code> with StartTLS.
            <CodeBlock label="PowerShell" code={"(Get-ADDomainController -Discover).HostName\nTest-NetConnection dc01.corp.contoso.com -Port 636"} />
          </div>
          <div>
            <b className="text-ink">Base DN.</b> Leave it empty to detect it, or copy it from:
            <CodeBlock label="PowerShell" code={"(Get-ADDomain).DistinguishedName"} />
          </div>
          <div>
            <b className="text-ink">Service account.</b> A normal domain user used only by OpenDirectory. It doesn't need admin rights. Create one in Active Directory Users and Computers (Users, New, User), or with the command below, then enter it as <code>svc-opendirectory@</code> followed by <code>(Get-ADDomain).DNSRoot</code>.
            <CodeBlock label="PowerShell" code={"New-ADUser svc-opendirectory -AccountPassword (Read-Host -AsSecureString) -Enabled $true -PasswordNeverExpires $true"} />
          </div>
          <div><b className="text-ink">Password.</b> The one you gave that account.</div>
          <div><b className="text-ink">Domain Admins group.</b> Keep the default. Members of this AD group become Domain Admins in OpenDirectory.</div>
          <div><b className="text-ink">Self-signed certificate.</b> Turn it on only if Test connection reports a certificate error, which usually means the DC's certificate comes from your own internal CA.</div>
        </div>
      ) : (
        <div className="mt-2 space-y-2 text-ink-2">
          <p>All of these come from the primary OpenDirectory server:</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>On the primary, open <b className="text-ink">Network Services, LDAP</b> and turn on the LDAP server. Its address is <code>ldaps://</code> followed by the primary's name, port 636.</li>
            <li>On the primary, create a user under <b className="text-ink">Users</b> for this connection, such as svc-branch. Enter it here as <code>svc-branch@</code> followed by the primary's domain name.</li>
            <li>Turn on <b className="text-ink">Accept the server's self-signed certificate</b>, unless you gave the primary a trusted certificate.</li>
            <li>Leave the base DN empty; it's detected.</li>
          </ol>
        </div>
      )}
    </details>
  );
}
