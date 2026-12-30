// Backup repositories: the storage that backups go to, shared by endpoint
// backup jobs and Management Server backup jobs.
import { useState } from "react";
import { Boxes, Cloud, FolderSync, Globe, HardDrive, HardDriveUpload, Pencil, Plus, Terminal, Trash2, Upload, Usb } from "lucide-react";
import { del, post, put } from "../../lib/api";
import { useQuery } from "../../lib/hooks";
import type { Disk } from "../../lib/types";
import { driveOf, isNetwork, isSystemDrive, plural, type Repository, type Storage, type StorageType } from "../../lib/backups";
import { bytes } from "../../lib/format";
import { Badge, Button, Callout, Card, Confirm, Dialog, EmptyState, ErrorNote, Field, Input, Loading, Switch, Textarea, cx, useToast } from "../ui";

// Field definitions per type: [key, label, kind, placeholder, hint]
type F = [string, string, "text" | "secret" | "number" | "bool" | "textarea", string?, string?];
interface Def { label: string; about: string; icon: React.ReactNode; fields: F[]; defaults: Record<string, string | number | boolean>; help?: string; note?: string }
export const STORAGE: Record<StorageType, Def> = {
  local: { label: "Folder, disk or network share", about: "On this Management Server, or a share it can reach", icon: <HardDrive />, fields: [["path", "Folder on that drive", "text", "/mnt/backup/opendirectory", "The full path. It's created if it doesn't exist."]], defaults: { path: "" },
    note: "A second disk, a USB disk or an SMB or NFS share is listed once it's mounted on the Management Server. On Windows, you can also enter a network path (\\\\nas-01\\backups)." },
  pbs: { label: "Proxmox Backup Server", about: "A datastore, with an API token", icon: <Boxes />, fields: [["server", "Server", "text", "pbs-01.example.com:8007"], ["datastore", "Datastore", "text", "main"], ["namespace", "Namespace (optional)", "text", "opendirectory", "It must exist already."], ["token_id", "API token ID", "text", "od@pbs!backup"], ["token_secret", "Token secret", "secret"], ["fingerprint", "Certificate fingerprint", "text", "Learned on first connect", "Compare it with the one on the Proxmox dashboard."]], defaults: { server: "", datastore: "", namespace: "", token_id: "", token_secret: "", fingerprint: "" },
    help: "In Proxmox Backup Server, open Configuration > Access Control. Add a user such as od@pbs, then an API token for it, and copy the secret: it's shown once. On the Permissions tab, give both the user and the token the DatastorePowerUser role on /datastore/ and the datastore's name.",
    note: "Backups arrive already encrypted, so Proxmox can store, verify and sync them, but restore them here. Retention is set in the backup job. If a prune job on the Proxmox side covers this datastore, let it keep at least the last snapshot." },
  s3: { label: "S3-compatible storage", about: "AWS, Backblaze B2, R2, Wasabi, MinIO", icon: <Cloud />, fields: [["endpoint", "Endpoint", "text", "https://s3.us-east-1.amazonaws.com"], ["region", "Region", "text", "us-east-1"], ["bucket", "Bucket", "text"], ["prefix", "Folder prefix", "text", "opendirectory"], ["access_key", "Access key ID", "text"], ["secret_key", "Secret access key", "secret"], ["path_style", "Path-style URLs (MinIO, most self-hosted)", "bool"]], defaults: { endpoint: "", region: "us-east-1", bucket: "", prefix: "opendirectory", access_key: "", secret_key: "", path_style: false } },
  sftp: { label: "SFTP", about: "Any SSH server", icon: <Terminal />, fields: [["host", "Host", "text", "backup.example.com"], ["port", "Port", "number"], ["username", "User name", "text"], ["password", "Password", "secret", "Or use a private key"], ["private_key", "Private key (OpenSSH)", "textarea", "-----BEGIN OPENSSH PRIVATE KEY-----"], ["path", "Folder", "text", "backups/opendirectory"], ["host_key", "Pinned host key", "text", "Learned on first connect"]], defaults: { host: "", port: 22, username: "", password: "", private_key: "", path: "", host_key: "" } },
  webdav: { label: "WebDAV", about: "Nextcloud, ownCloud, Synology and others", icon: <FolderSync />, fields: [["url", "Folder URL", "text", "https://cloud.example.com/remote.php/dav/files/me/Backups"], ["username", "User name", "text"], ["password", "Password or app password", "secret"]], defaults: { url: "", username: "", password: "" } },
  ftp: { label: "FTP or FTPS", about: "Older file servers", icon: <Upload />, fields: [["host", "Host", "text"], ["port", "Port", "number"], ["username", "User name", "text"], ["password", "Password", "secret"], ["path", "Folder", "text"], ["tls", "Use TLS (FTPS)", "bool"]], defaults: { host: "", port: 21, username: "", password: "", path: "", tls: true }, note: "Without TLS, FTP sends the user name and password unencrypted." },
  google_drive: { label: "Google Drive", about: "With an OAuth client from your Google Cloud project", icon: <Cloud />, fields: [["client_id", "OAuth client ID", "text"], ["client_secret", "Client secret", "secret"], ["refresh_token", "Refresh token", "secret"], ["folder_id", "Folder ID", "text", "From the folder's URL"]], defaults: { client_id: "", client_secret: "", refresh_token: "", folder_id: "" }, help: "Create an OAuth client (Desktop app) in Google Cloud Console with the Drive API enabled, then get a refresh token with the drive.file scope, for example with Google's OAuth Playground." },
  onedrive: { label: "OneDrive", about: "With a Microsoft Entra app registration", icon: <Cloud />, fields: [["client_id", "Application (client) ID", "text"], ["client_secret", "Client secret (optional)", "secret"], ["refresh_token", "Refresh token", "secret"], ["folder", "Folder", "text"]], defaults: { client_id: "", client_secret: "", refresh_token: "", folder: "OpenDirectory Backups" }, help: "Register an app in Microsoft Entra with the Files.ReadWrite and offline_access delegated permissions, sign in once to get a refresh token, and paste it here." },
  dropbox: { label: "Dropbox", about: "With a Dropbox app", icon: <Cloud />, fields: [["app_key", "App key", "text"], ["app_secret", "App secret", "secret"], ["refresh_token", "Refresh token", "secret"], ["folder", "Folder", "text"]], defaults: { app_key: "", app_secret: "", refresh_token: "", folder: "/OpenDirectory Backups" }, help: "Create a Dropbox app (App folder access) at dropbox.com/developers, then generate a refresh token with token_access_type=offline." },
  http: { label: "HTTPS endpoint", about: "Any server that accepts uploads", icon: <Globe />, fields: [["url", "Base URL", "text", "https://backup.example.com:9443/upload"], ["auth_header", "Auth header name", "text", "Authorization"], ["auth_value", "Auth header value", "secret", "Bearer …"]], defaults: { url: "", auth_header: "", auth_value: "" }, note: "Endpoint backups also read and delete files here, so the server must answer GET and DELETE as well as PUT." },
};
const TYPES = Object.keys(STORAGE) as StorageType[];

/** Where in the storage, without secrets: a path, a bucket, a host. */
export function storagePlace(d: Storage): string {
  const v = (k: string) => String(d[k] ?? "");
  switch (d.type) {
    case "local": return v("path");
    case "s3": return [v("bucket"), v("prefix")].filter(Boolean).join("/");
    case "sftp": case "ftp": return `${v("host")}${v("path") ? `:${v("path")}` : ""}`;
    case "pbs": return `${v("server")}: ${[v("datastore"), v("namespace")].filter(Boolean).join("/")}`;
    case "webdav": case "http": return v("url");
    default: return v("folder") || v("folder_id");
  }
}

const space = (d: Disk) => (d.total_bytes ? `${bytes(d.free_bytes)} free of ${bytes(d.total_bytes)}` : "");

/** What a repository is and where: its drive and free space for a folder. */
export function RepositoryPlace({ repository: r, drives }: { repository: Repository; drives: Disk[] }) {
  const drive = r.destination.type === "local" ? driveOf(String(r.destination.path ?? ""), drives) : undefined;
  return (
    <span className="selectable block break-all text-xs text-ink-3">
      {STORAGE[r.destination.type]?.label ?? r.kind} · {storagePlace(r.destination)}
      {drive && <span className="mt-0.5 block">Drive <span className="font-mono">{drive.mount}</span>{space(drive) && ` · ${space(drive)}`}</span>}
    </span>
  );
}

/** The Management Server's drives. Picking one puts a folder on it. */
function DrivePicker({ path, onChange }: { path: string; onChange: (p: string) => void }) {
  const { data, error } = useQuery<Disk[]>("/device-backups/drives");
  if (error) return <p className="text-xs text-ink-3">The drives couldn't be listed. Enter the folder below.</p>;
  if (!data?.length) return null;
  const on = path ? driveOf(path, data) : undefined;
  const pick = (m: string) => { const sep = m.includes("\\") ? "\\" : "/"; onChange((m.endsWith(sep) ? m : m + sep) + "opendirectory-backups"); };
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">Drive or share on the Management Server</legend>
      <div className="max-h-64 space-y-1.5 overflow-y-auto">
        {data.map((d) => {
          const net = isNetwork(d), Icon = net ? FolderSync : d.removable ? Usb : HardDrive;
          return (
            <label key={d.mount} className={cx("flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2", on === d ? "border-accent/60 bg-accent/5" : "border-line hover:border-accent/60")}>
              <input type="radio" name="drive" className="mt-0.5 size-4 accent-accent" checked={on === d} onChange={() => pick(d.mount)} />
              <span className="min-w-0"><span className="flex items-center gap-1.5"><Icon className="size-3.5 shrink-0 text-ink-3" /><span className="break-all font-mono text-xs">{d.mount}</span></span>
                <span className="block text-xs text-ink-3">{[space(d), d.file_system, net ? "Network share" : isSystemDrive(d.mount) ? "System drive" : d.removable ? "Removable" : ""].filter(Boolean).join(" · ")}</span></span>
            </label>
          );
        })}
      </div>
      {on && isSystemDrive(on.mount) && <p className="mt-1.5 text-xs text-warn">This is the Management Server's own system drive. If it fails, these backups are lost with it.</p>}
    </fieldset>
  );
}

export function StorageFields({ value, onChange }: { value: Storage; onChange: (d: Storage) => void }) {
  const def = STORAGE[value.type];
  const set = (k: string, v: string | number | boolean) => onChange({ ...value, [k]: v });
  return (
    <>
      {def.help && <Callout title="Before you start">{def.help}</Callout>}
      {value.type === "local" && <DrivePicker path={String(value.path ?? "")} onChange={(p) => set("path", p)} />}
      <div className="grid gap-3 sm:grid-cols-2 narrow:grid-cols-1">
        {def.fields.map(([k, label, kind, ph, hint]) => {
          const v = value[k] ?? "";
          if (kind === "bool") return <div key={k} className="col-span-full"><Switch checked={!!v} onChange={(x) => set(k, x)} label={label} /></div>;
          if (kind === "textarea") return <div key={k} className="col-span-full"><Field label={label}><Textarea rows={3} className="font-mono !text-xs" placeholder={ph} value={String(v)} onChange={(e) => set(k, e.target.value)} /></Field></div>;
          return <div key={k} className={cx(def.fields.length === 1 && "col-span-full")}><Field label={label} hint={hint}><Input type={kind === "secret" ? "password" : kind === "number" ? "number" : "text"} autoComplete="off" placeholder={ph} value={String(v)} onChange={(e) => set(k, kind === "number" ? Number(e.target.value) : e.target.value)} /></Field></div>;
        })}
      </div>
      {def.note && <p className="text-xs leading-relaxed text-ink-3">{def.note}</p>}
    </>
  );
}

export function RepositoryDialog({ repository, onClose, onSaved }: { repository: Repository | null; onClose: () => void; onSaved: (r: Repository) => void }) {
  const toast = useToast();
  const [name, setName] = useState(repository?.name ?? "");
  const [d, setD] = useState<Storage | null>(repository?.destination ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true); setError("");
    const body = { name: name.trim() || STORAGE[d!.type].label, destination: d };
    try {
      const r = repository ? await put<Repository>(`/device-backups/destinations/${repository.id}`, body) : await post<Repository>("/device-backups/destinations", body);
      toast("good", repository ? "Backup repository saved" : `${r.name} added. A test file was written, read back and removed.`);
      onSaved(r);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={repository ? `Edit ${repository.name}` : d ? `Add ${STORAGE[d.type].label}` : "Add repository"}
      footer={<>{d && !repository && <Button className="mr-auto" onClick={() => { setD(null); setError(""); }}>Back</Button>}<Button onClick={onClose}>Cancel</Button>
        {d && <Button variant="primary" loading={busy} onClick={save}>{repository ? "Test and save" : "Test and add"}</Button>}</>}>
      {!d ? (
        <div className="grid gap-1.5 sm:grid-cols-2 narrow:grid-cols-1">
          {TYPES.map((t) => (
            <button key={t} onClick={() => setD({ type: t, ...STORAGE[t].defaults })} className="flex items-start gap-2.5 rounded-lg border border-line px-3 py-2.5 text-left hover:border-accent/60 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-3">
              {STORAGE[t].icon}<span><span className="block text-[13px] font-medium">{STORAGE[t].label}</span><span className="block text-xs text-ink-3">{STORAGE[t].about}</span></span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <Field label="Name"><Input value={name} placeholder={STORAGE[d.type].label} onChange={(e) => setName(e.target.value)} /></Field>
          <StorageFields value={d} onChange={(v) => { setD(v); setError(""); }} />
          {repository && repository.devices > 0 && storagePlace(d) !== storagePlace(repository.destination) && <Callout tone="warn" title="Backups already stored aren't moved">{bytes(repository.stored_bytes)} from {plural(repository.devices, "endpoint")} stays in {storagePlace(repository.destination)}. Copy it to the new place before you save, or those backups can't be restored and new ones fail. To start fresh instead, add another repository.</Callout>}
          {error && <Callout tone="warn" title="It doesn't work yet">{error}</Callout>}
          <p className="text-xs text-ink-3">Passwords and keys are stored encrypted on the server and never shown again.</p>
        </>
      )}
    </Dialog>
  );
}

export function RepositoriesTab({ query }: { query: { data: Repository[] | null; error: string | null; reload: () => void } }) {
  const toast = useToast();
  const [edit, setEdit] = useState<Repository | "new" | null>(null);
  const [remove, setRemove] = useState<Repository | null>(null);
  const drives = useQuery<Disk[]>("/device-backups/drives").data ?? [];
  const [tested, setTested] = useState<Record<string, { ok: boolean; message: string } | "busy">>({});
  const test = async (r: Repository) => {
    setTested((t) => ({ ...t, [r.id]: "busy" }));
    let res: { ok: boolean; message: string };
    try { res = await post(`/device-backups/destinations/${r.id}/test`); } catch (e) { res = { ok: false, message: (e as Error).message }; }
    setTested((t) => ({ ...t, [r.id]: res }));
  };
  const add = <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit("new")}>Add repository</Button>;
  if (query.error && !query.data) return <ErrorNote message={`Couldn't load backup repositories: ${query.error}`} onRetry={query.reload} />;
  if (!query.data) return <Loading />;
  return (
    <>
      {query.data.length === 0 ? (
        <Card><EmptyState icon={<HardDriveUpload className="size-5" />} title="No backup repositories yet" body="Add the storage that backups go to. A job can use several, for example a NAS and cloud storage." action={add} /></Card>
      ) : (
        <Card icon={<HardDriveUpload />} title="Backup repositories" subtitle="Shared by every backup job" padded={false} actions={add}>
          <div className="divide-y divide-line/70">
            {query.data.map((r) => {
              const t = tested[r.id], def = STORAGE[r.destination.type];
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                  <span className="text-ink-3 [&_svg]:size-4">{def?.icon}</span>
                  <div className="min-w-[200px] flex-1">
                    <div className="font-medium">{r.name}</div>
                    <RepositoryPlace repository={r} drives={drives} />
                    {r.warnings.map((w) => <div key={w} className="mt-0.5 text-xs text-warn">{w}</div>)}
                    {t && t !== "busy" && <div className={cx("mt-0.5 text-xs", t.ok ? "text-good" : "text-bad")}>{t.message}</div>}
                  </div>
                  <span className="text-xs text-ink-3">{r.devices ? `${bytes(r.stored_bytes)} from ${plural(r.devices, "endpoint")}` : "No endpoint backups yet"}</span>
                  {t && t !== "busy" && <Badge tone={t.ok ? "good" : "bad"}>{t.ok ? "Connected" : "Unreachable"}</Badge>}
                  <div className="flex gap-1">
                    <Button size="sm" loading={t === "busy"} onClick={() => void test(r)}>Test connection</Button>
                    <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEdit(r)}>Edit</Button>
                    <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} aria-label={`Remove ${r.name}`} onClick={() => setRemove(r)} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {edit && <RepositoryDialog repository={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); query.reload(); }} />}
      <Confirm open={!!remove} onClose={() => setRemove(null)} danger title={`Remove ${remove?.name ?? ""}?`} confirmLabel="Remove repository"
        body="OpenDirectory stops using this storage and forgets how to sign in to it. A repository that a job uses, or that still holds restore points of an endpoint, can't be removed."
        onConfirm={async () => { try { await del(`/device-backups/destinations/${remove!.id}`); toast("good", "Backup repository removed"); query.reload(); } catch (e) { toast("bad", (e as Error).message); } }} />
    </>
  );
}
