// Restore the Management Server from a backup, or download one right away.
import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { useQuery } from "../../lib/hooks";
import { post, saveBinary } from "../../lib/api";
import { ago, dateTime } from "../../lib/format";
import { Button, Callout, Confirm, Dialog, Field, Input, Loading, Switch, cx, useToast } from "../ui";
import type { Plan, RemoteFile, Verified } from "./serverTypes";

export function RestoreDialog({ plan, file, onClose }: { plan: Plan | null; file?: string; onClose: () => void }) {
  const toast = useToast();
  const files = useQuery<RemoteFile[]>(plan ? `/backups/plans/${plan.id}/files` : null);
  const [pick, setPick] = useState(file ?? "");
  const [fileB64, setFileB64] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [pass, setPass] = useState("");
  const [verified, setVerified] = useState<Verified | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setVerified(null); }, [pick, fileB64, pass]);
  const body = (verify_only: boolean) => plan ? { name: pick, passphrase: pass || null, verify_only } : { file: fileB64, passphrase: pass || null, verify_only };
  const path = plan ? `/backups/plans/${plan.id}/restore` : "/backups/restore";
  const ready = plan ? !!pick : !!fileB64;
  const check = async () => {
    setBusy(true);
    try { const r = await post<{ verified: Verified }>(path, body(true)); setVerified(r.verified); } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} wide title={plan ? "Restore the Management Server?" : "Restore from a file"}
      footer={done ? <Button variant="primary" onClick={onClose}>Close</Button> : <><Button onClick={onClose}>Cancel</Button>
        {verified ? <Button variant="danger" onClick={() => setConfirm(true)}>Restore this backup…</Button> : <Button variant="primary" loading={busy} disabled={!ready} onClick={check}>Check backup</Button>}</>}>
      {done ? <Callout tone="good" title="Restore staged">{done}</Callout> : (
        <div className="space-y-4">
          {plan ? (files.loading ? <Loading /> : files.error ? <Callout tone="warn">{files.error}</Callout> : (files.data ?? []).length === 0 ? <p className="text-sm text-ink-3">No backups in this repository yet.</p> : (
            <div className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {files.data!.map((f) => (
                <label key={f.name} className={cx("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", pick === f.name && "bg-accent-soft/50")}>
                  <input type="radio" checked={pick === f.name} onChange={() => setPick(f.name)} />
                  <span className="flex-1 truncate font-mono text-xs">{f.name}</span>
                  <span className="text-xs text-ink-3">{f.size ? `${(f.size / 1048576).toFixed(1)} MB` : ""} {f.modified ? ago(f.modified) : ""}</span>
                </label>
              ))}
            </div>
          )) : (
            <div>
              <input ref={input} type="file" accept=".odbackup" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0]; if (!f) return;
                const buf = new Uint8Array(await f.arrayBuffer());
                let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
                setFileB64(btoa(s)); setFileName(f.name);
              }} />
              <Button icon={<Upload className="size-4" />} onClick={() => input.current?.click()}>{fileName || "Choose a .odbackup file"}</Button>
            </div>
          )}
          <Field label="Passphrase" hint={plan?.has_passphrase ? "Leave blank to use the job's passphrase." : "Only needed for encrypted backups."}><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
          {verified && (
            <Callout tone="good" title="This backup is intact">
              {verified.header.organization} ({verified.header.domain}), made {dateTime(verified.header.created_at)} by version {verified.header.server_version}: {verified.users} users, {verified.groups} groups, {verified.endpoints} endpoints, {verified.policies} GPOs.
            </Callout>
          )}
        </div>
      )}
      <Confirm open={confirm} onClose={() => setConfirm(false)} danger title="Replace the current directory?" confirmLabel="Stage restore"
        body="Everything changed since this backup was made is replaced when the Management Server restarts. The current data is kept in a pre-restore folder in the data directory."
        onConfirm={async () => {
          try { const r = await post<{ message: string }>(path, body(false)); setDone(`${r.message} In the desktop app: Settings → Disconnect, then host the directory again. For a standalone server, restart its service.`); }
          catch (e) { toast("bad", (e as Error).message); }
        }} />
    </Dialog>
  );
}

export function DownloadDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [encrypt, setEncrypt] = useState(true);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = !encrypt || (pass.length >= 12 && pass === pass2);
  return (
    <Dialog open onClose={onClose} title="Download a backup now"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!ok} icon={<Download className="size-4" />} onClick={async () => {
        setBusy(true);
        try {
          const r = await post<{ file_name: string; data: string }>("/backups/download", { passphrase: encrypt ? pass : null });
          const where = await saveBinary(r.file_name, r.data);
          toast("good", where ? `Saved to ${where}` : `Downloaded ${r.file_name}`); onClose();
        } catch (e) { toast("bad", (e as Error).message); } finally { setBusy(false); }
      }}>Download</Button></>}>
      <div className="space-y-3">
        <Switch checked={encrypt} onChange={setEncrypt} label={<span><b>Encrypt</b> (recommended)</span>} />
        {encrypt ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Passphrase" hint="At least 12 characters"><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
            <Field label="Confirm" hint={pass2 && pass !== pass2 ? "Doesn't match" : undefined}><Input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>
          </div>
        ) : <p className="text-xs text-warn">The file will contain the key that decrypts every user's password.</p>}
      </div>
    </Dialog>
  );
}
