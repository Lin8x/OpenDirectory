// Endpoint backup mockup: Endpoints > Backups page with Endpoints, Backup jobs and
// Backup repositories, the existing server backup under Replication & Failover, the job editor, a device's backups, and restore.
// Plain JS, made-up data, nothing connects anywhere.
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<i data-lucide="${n}"></i>`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const list = (a) => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`;

  /* ---------- sample data ---------- */
  const DEVICES = [
    { id: "fs", name: "FS-01", os: "windows", ver: "Windows Server 2025", icon: "server", ou: "Servers", last: "Today, 01:14", hist: "ooooooo", size: "412 GB" },
    { id: "web", name: "web-01", os: "linux", ver: "Ubuntu 24.04 LTS", icon: "terminal", ou: "Servers", last: "Today, 01:06", hist: "ooooooo", size: "38 GB" },
    { id: "pve", name: "pve-01", os: "pve", ver: "Proxmox VE 9.3", icon: "boxes", ou: "Servers", last: "Today, 02:41", hist: "oooofoo", size: "1.1 TB" },
    { id: "avery", name: "LT-AVERY-01", os: "windows", ver: "Windows 11 Pro", icon: "app-window", ou: "Sales", last: "Yesterday, 12:33", hist: "oooooof", size: "64 GB", queued: "Internet connection lost at 12:31 today" },
    { id: "riley", name: "MB-RILEY", os: "macos", ver: "macOS 27.2", icon: "laptop", ou: "Design", last: "Today, 12:38", hist: "ooonooo", size: "118 GB" },
    { id: "jordan", name: "PIXEL-JORDAN", os: "android", ver: "Android 16", icon: "smartphone", ou: "Sales", last: "Today, 03:20", hist: "ooooooo", size: "9.2 GB" },
    { id: "kiosk", name: "KIOSK-LOBBY", os: "linux", ver: "Ubuntu 24.04 LTS", icon: "terminal", ou: "Front desk", last: "", hist: "nnnnnnn", size: "" },
  ];
  const OS = { windows: "Windows", macos: "macOS", linux: "Linux", pve: "Proxmox VE", android: "Android" };
  const GUESTS = [
    { id: 100, n: "dc01", t: "VM", s: "64 GB" }, { id: 101, n: "erp-prod", t: "VM", s: "320 GB" }, { id: 105, n: "nextcloud", t: "Container", s: "210 GB" }, { id: 110, n: "test-win11", t: "VM", s: "80 GB" },
  ];
  /* What can be backed up, and on which devices. `off` says why not elsewhere. */
  const CONTENT = {
    user: { t: "User profiles", s: "Each person's account, whole home folder and app settings, and a list of the apps installed", os: ["windows", "macos", "linux"] },
    files: { t: "Files and folders", s: "Any paths you list, on local or attached disks", os: ["windows", "macos", "linux", "pve"] },
    system: { t: "Entire computer", s: "Windows: an image of every built-in disk, for bare-metal recovery. Linux: every local file system. macOS: everything except the sealed system volume, which macOS reinstalls", os: ["windows", "macos", "linux"] },
    db: { t: "Databases", s: "PostgreSQL, MySQL, MariaDB and SQL Server, dumped consistently while they run", os: ["windows", "linux", "macos"] },
    docker: { t: "Docker containers", s: "Volumes, bind mounts and the settings to recreate each container", os: ["linux", "windows", "macos"] },
    guests: { t: "Virtual machines and containers", s: "Every guest on a Proxmox host, or the ones you pick", os: ["pve"] },
    host: { t: "Proxmox VE host configuration", s: "Cluster, storage, network and guest settings, to rebuild the host", os: ["pve"] },
    phone: { t: "Shared storage", s: "Photos, videos, downloads and folders shared with the agent", os: ["android"] },
    contacts: { t: "Contacts and call log", s: "Saved as standard files. The phone asks its user to allow it", os: ["android"] },
    cmd: { t: "Custom command", s: "Anything else: the output of a command is saved as the backup", os: ["windows", "macos", "linux", "pve"] },
  };
  /* One click picks what to back up. A job keeps its preset, so each device
     gets the parts that fit it, including devices added later. */
  const PRESETS = {
    all: { t: "Everything", s: "All that each device allows", icon: "layers", what: ["system", "db", "docker", "guests", "host", "phone", "contacts"] },
    people: { t: "User data", s: "User profiles, shared storage and contacts", icon: "users", what: ["user", "phone", "contacts"] },
    apps: { t: "Applications and databases", s: "Databases and Docker containers", icon: "database", what: ["db", "docker"] },
    vms: { t: "Virtual machines", s: "Every Proxmox VE guest and the host configuration", icon: "boxes", what: ["guests", "host"] },
    recover: { t: "Disaster recovery", s: "Entire computers and Proxmox VE hosts, for bare-metal recovery", icon: "life-buoy", what: ["system", "guests", "host"] },
  };
  const DEST = {
    pbs: { t: "Proxmox Backup Server", icon: "boxes", s: "Datastore and namespace, with deduplication" },
    local: { t: "This Management Server", icon: "server", s: "A folder or disk on it" },
    smb: { t: "SMB or NFS share", icon: "hard-drive", s: "A NAS or file server" },
    s3: { t: "S3-compatible storage", icon: "cloud", s: "AWS, Backblaze B2, R2, Wasabi, MinIO" },
    sftp: { t: "SFTP", icon: "terminal", s: "Any SSH server" },
    ftp: { t: "FTP or FTPS", icon: "upload", s: "Older file servers" },
    webdav: { t: "WebDAV", icon: "folder-sync", s: "Nextcloud and others" },
    gdrive: { t: "Google Drive", icon: "cloud", s: "Sign in once" },
    onedrive: { t: "OneDrive", icon: "cloud", s: "Sign in once" },
    dropbox: { t: "Dropbox", icon: "cloud", s: "Sign in once" },
    http: { t: "HTTPS endpoint", icon: "globe", s: "Any server that accepts uploads" },
    usb: { t: "Disk on the device", icon: "usb", s: "A second or USB drive" },
  };
  const FIELDS = {
    pbs: [["Server", "pbs-01.corp.harborline.example:8007"], ["Datastore", "main"], ["Namespace (optional)", "opendirectory"], ["API token ID", "od@pbs!backup"], ["Token secret", "", 1], ["Certificate fingerprint", "Filled in when you test"]],
    local: [["Folder on this server", "/srv/backups"]], smb: [["Share", "\\\\nas-01\\backups or nas-01:/backups"], ["User name", "svc-backup"], ["Password", "", 1]],
    s3: [["Endpoint", "https://s3.us-west-004.backblazeb2.com"], ["Bucket", "harborline-backups"], ["Region", "us-west-004"], ["Access key", ""], ["Secret key", "", 1]],
    sftp: [["Server", "backup.example.net"], ["User name", "od"], ["Password or private key", "", 1], ["Folder", "/backups"]], ftp: [["Server", "ftp.example.net"], ["User name", "od"], ["Password", "", 1], ["Folder", "/backups"]],
    webdav: [["Folder URL", "https://cloud.example.com/remote.php/dav/files/od/Backups"], ["User name", "od"], ["App password", "", 1]], http: [["URL", "https://backup.example.com/upload"], ["Authorization header (optional)", "", 1]], usb: [["Folder on each device", "E:\\Backups or /mnt/backup"]],
  };
  const JOBS = [
    { id: "j1", name: "Servers nightly", on: true, scope: "pick", ous: [], devs: ["fs", "web"], what: { system: 1, db: 1, docker: 1, guests: 1, host: 1, phone: 1, contacts: 1 }, preset: "all", excl: "", dest: ["pbs"], freq: "daily", time: "01:00", keep: { last: 3, hourly: 0, daily: 13, weekly: 8, monthly: 11, yearly: 9 } },
    { id: "j2", name: "Proxmox guests", on: true, scope: "pick", ous: [], devs: ["pve"], what: { guests: 1, host: 1 }, preset: "vms", dest: ["pbs"], freq: "daily", time: "02:00", keep: { last: 3, hourly: 0, daily: 7, weekly: 4, monthly: 6, yearly: 0 } },
    { id: "j3", name: "Office computers", on: true, scope: "ou", ous: ["Sales", "Design"], devs: [], what: { user: 1 }, dest: ["nas", "b2"], freq: "daily", time: "12:30", keep: { last: 2, hourly: 0, daily: 7, weekly: 4, monthly: 3, yearly: 0 } },
    { id: "j4", name: "Phones", on: true, scope: "pick", ous: [], devs: ["jordan"], what: { phone: 1, contacts: 1 }, dest: ["nas"], freq: "weekly", time: "03:00", day: "Sunday", keep: { last: 4, hourly: 0, daily: 0, weekly: 0, monthly: 3, yearly: 0 } },
  ];
  const DESTS = [
    { id: "pbs", type: "pbs", name: "pbs-01", at: "main / opendirectory", used: "2.4 TB of 8 TB" },
    { id: "nas", type: "smb", name: "Office NAS", at: "\\\\nas-01\\backups", used: "610 GB of 4 TB" },
    { id: "b2", type: "s3", name: "Backblaze B2", at: "harborline-backups", used: "540 GB" },
  ];
  const DEFAULTS = { mode: "snapshot", missed: true, enc: true, queue: 20, bw: 0, metered: false, preset: "", verify: "weekly", retry: 3, stale: 3, notify: "all", paths: "C:\\Data\n/srv", excl: "*.tmp\nnode_modules\n~/Downloads", cmd: "pg_dumpall", guests: "all", gsel: [], unit: "hours", every: 4, cron: "0 2 * * 1-5", day: "Sunday", dom: 1 };
  const full = (j) => ({ ...DEFAULTS, ...j, what: { ...j.what }, dest: [...j.dest], devs: [...j.devs], ous: [...j.ous], keep: { ...j.keep }, gsel: [...(j.gsel || [])] });
  const fresh = () => ({ route: "home", tab: "devices", stab: "backup", plans: [{ id: "p1", name: "Nightly backup", dest: "Office NAS", freq: "Daily", time: "02:00", keep: 14, last: "last succeeded today, 02:00" }], sjob: "p1", hf: "all", hn: 10, dev: "pve", state: "normal", q: "", jobs: JOBS.map(full), dests: DESTS.map((d) => ({ ...d })), presets: {}, prot: { "pve-3": 1 } });
  const KEY = "od-backup-mockup-5";
  let S = fresh(), draft = null, isNew = false, restore = null, nd = null, ap = null;
  try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v?.jobs) S = { ...fresh(), ...v, route: "home" }; } catch { /* storage is optional */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage is optional */ } };

  /* ---------- helpers ---------- */
  const note = (kind, icon, html) => `<div class="note ${kind}">${ic(icon)}<div>${html}</div></div>`;
  const card = (icon, title, sub, body, act = "", flush = false) => `<section class="card"><header><div><h3 class="row">${icon ? ic(icon) : ""}${title}</h3>${sub ? `<p>${sub}</p>` : ""}</div>${act}</header>${flush ? body : `<div class="bd">${body}</div>`}</section>`;
  const seg = (act, on, opts) => `<div class="tabs" role="group">${opts.map(([v, l]) => `<button class="${on === v ? "on" : ""}" aria-pressed="${on === v}" data-act="${act}" data-v="${v}">${l}</button>`).join("")}</div>`;
  const head = (t, p, a = "") => `<div class="ph"><div><h1>${t}</h1><p>${p}</p></div>${a}</div>`;
  const toast = (m) => { const e = document.createElement("div"); e.className = "toast"; e.textContent = m; $("#toasts").append(e); setTimeout(() => e.remove(), 3600); };
  const icons = () => window.lucide?.createIcons({ attrs: { class: "i", "aria-hidden": "true" } });
  const close = () => { $("#layer").innerHTML = ""; restore = nd = ap = null; };
  const sheet = (t, b, f) => { const was = $(".sheet"); $("#layer").innerHTML = `<div class="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(t)}"><header><h2>${esc(t)}</h2></header><div class="b">${b}</div><footer>${f}</footer></div></div>`; icons(); if (!was) $(".sheet input, .sheet button")?.focus(); };
  const empty = (icon, h, p, b) => `<div class="empty">${ic(icon)}<h3>${h}</h3><p>${p}</p>${b}</div>`;
  const sw = (k, on, label, small = "") => `<button class="sw" role="switch" aria-checked="${!!on}" data-act="flip" data-v="${k}"><i></i><span>${label}${small ? `<br><span class="muted small">${small}</span>` : ""}</span></button>`;
  const sel = (id, v, opts) => `<select class="in" id="${id}" data-f="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const dev = (id) => DEVICES.find((d) => d.id === id), dst = (id) => S.dests.find((d) => d.id === id);
  const members = (j) => DEVICES.filter((d) => j.scope === "all" || (j.scope === "ou" ? j.ous.includes(d.ou) : j.devs.includes(d.id)));
  const jobsOf = (d) => S.jobs.filter((j) => members(j).includes(d) && Object.keys(j.what).some((k) => CONTENT[k].os.includes(d.os)));
  const when = (j) => ({ manual: "Manual only", hourly: "Every hour", daily: `Daily at ${j.time}`, weekly: `${j.day}s at ${j.time}`, monthly: `Monthly on day ${j.dom} at ${j.time}`, every: `Every ${j.every} ${j.unit}`, cron: `Cron: ${j.cron}` })[j.freq];
  const KEEPS = [["last", "Last"], ["hourly", "Hourly"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]];
  const keepText = (k) => { const a = KEEPS.filter(([x]) => k[x] > 0).map(([x, l]) => `${k[x]} ${l.toLowerCase()}`); return a.length ? `Keep ${list(a)}` : "Keep all restore points"; };
  const down = () => S.state === "down", usesPbs = (d) => jobsOf(d).some((j) => j.dest.includes("pbs"));
  const status = (d) => {
    if (!jobsOf(d).length) return ["none", "Not configured", "w"];
    if (down() && usesPbs(d)) return ["queued", "Queued", "w"];
    if (d.queued) return ["queued", "Queued", "w"];
    return d.last ? ["ok", "Success", ""] : ["wait", "Pending", "g"];
  };
  const why = (d) => down() && usesPbs(d) ? "pbs-01 stopped answering at 00:58 today" : d.queued;
  const last = (d) => down() && usesPbs(d) ? d.last.replace("Today", "Yesterday") : d.last;
  /* A job is named after its devices until someone types a name. Clearing the
     name goes back to this. Long lists end in "and N others". */
  function autoName(j) {
    const a = j.scope === "all" ? ["All endpoints"] : j.scope === "ou" ? j.ous : members(j).map((d) => d.name);
    let n = a.length; while (n > 1 && (n > 3 || a.slice(0, n).join(", ").length > 40)) n--;
    const rest = a.length - n, base = rest ? `${a.slice(0, n).join(", ")} and ${plural(rest, "other")}` : list(a);
    let name = base, i = 2; while (base && S.jobs.some((x) => x.id !== j.id && x.name === name)) name = `${base} (${i++})`;
    return name;
  }
  const presets = () => ({ ...PRESETS, ...S.presets });
  const whatText = (j) => presets()[j.preset]?.t || Object.keys(j.what).map((k) => CONTENT[k].t).join(", ");
  const none = () => S.state === "none";

  /* Which backups survive, using the same rules as Proxmox: each option in turn
     keeps the newest backup of each period that isn't already covered. */
  function prune(j) {
    const H = 36e5, step = { hourly: H, daily: 24 * H, weekly: 168 * H, monthly: 730 * H, manual: 168 * H, cron: 24 * H, every: Math.max(1, j.every) * ({ minutes: H / 60, hours: H, days: 24 * H, weeks: 168 * H, months: 730 * H })[j.unit] }[j.freq];
    const now = Date.UTC(2026, 11, 29, 12), all = Array.from({ length: Math.min(20000, Math.ceil(12 * 8766 * H / step)) }, (_, i) => now - i * step), kept = new Set();
    const id = { last: (t) => t, hourly: (t) => Math.floor(t / H), daily: (t) => Math.floor(t / 864e5), weekly: (t) => Math.floor((t / 864e5 + 3) / 7), monthly: (t) => new Date(t).toISOString().slice(0, 7), yearly: (t) => new Date(t).getUTCFullYear() };
    if (!KEEPS.some(([k]) => j.keep[k] > 0)) return null;
    for (const [k] of KEEPS) {
      const n = j.keep[k]; if (!n) continue;
      const had = new Set([...kept].map(id[k])), got = new Set();
      for (const t of all) { if (kept.has(t)) continue; const p = id[k](t); if (had.has(p) || got.has(p)) continue; if (got.size >= n) break; got.add(p); kept.add(t); }
    }
    return [...kept].sort((a, b) => b - a).map((t) => (now - t) / 864e5);
  }
  const age = (d) => d < 1 ? "less than a day" : d < 14 ? plural(Math.round(d), "day") : d < 60 ? plural(Math.round(d / 7), "week") : d < 700 ? plural(Math.round(d / 30.4), "month") : plural(Math.round(d / 365), "year");
  function preview(j) {
    const k = prune(j); if (!k) return `<p class="muted" style="margin-top:12px">Nothing is removed. Storage use keeps growing until the destination is full.</p>`;
    const max = k.at(-1) || 1;
    return `<div class="line" aria-hidden="true">${k.map((d) => `<i style="left:${100 - 99 * Math.sqrt(d / max)}%"></i>`).join("")}</div><div class="ends"><span>${age(max)} ago</span><span>Now</span></div><p style="margin-top:8px"><b>${plural(k.length, "backup")} per device once full</b>, going back ${age(max)}. When a new backup finishes, the ones no rule keeps are removed. Protected backups always stay and don't count.</p>`;
  }

  /* ---------- Backup & Restore ---------- */
  const TABS = [["devices", "Endpoints"], ["jobs", "Backup jobs"], ["dests", "Backup repositories"]];
  function home() {
    const b = { devices: devicesTab, jobs: jobsTab, dests: destsTab }[S.tab]();
    return head("Backups", "Back up any endpoint or virtual machine, on any schedule, to any repository.", `<div class="row">${none() ? "" : `<button class="btn" data-act="apply">${ic("monitor-down")}Restore to another endpoint</button>`}<button class="btn pri" data-act="newjob">${ic("plus")}New backup job</button></div>`) + seg("tab", S.tab, TABS) + b;
  }
  const hist = (d) => `<div class="strip7" role="img" aria-label="Last 7 scheduled backups">${[...d.hist].map((c, i) => `<i class="${i === 6 && why(d) ? "q" : { o: "", f: "x", n: "n" }[c]}"></i>`).join("")}</div>`;
  function devicesTab() {
    if (none()) return `<section class="card">${empty("database-backup", "No backup jobs yet", "A backup job sets the endpoints, backup scope, repositories, schedule and retention policy.", `<button class="btn pri" data-act="newjob">Create a backup job</button>`)}</section>`;
    const st = DEVICES.map((d) => status(d)[0]), n = (k) => st.filter((x) => x === k).length, l = DEVICES.filter((d) => (d.name + d.ver + d.ou).toLowerCase().includes(S.q.toLowerCase()));
    return `${down() ? note("b", "triangle-alert", `<b>pbs-01 can't be reached.</b> ${n("queued")} endpoints keep their backups in the local backup cache and upload them when it answers. An alert went to Slack and Teams at 01:10. <button class="btn ghost" data-act="tab" data-v="dests">Open Repositories</button>`) : ""}
    <section class="card sum4"><div><b class="good">${n("ok")}</b>Success</div><div><b class="${n("queued") ? "warn" : ""}">${n("queued")}</b>Queued</div><div><b class="${n("none") ? "warn" : ""}">${n("none")}</b>Not configured</div><div><b>3.5 TB</b>Repository usage</div></section>
    <section class="card"><div class="tools"><label class="search">${ic("search")}<input id="q" value="${esc(S.q)}" placeholder="Search endpoints" aria-label="Search endpoints"></label></div>${l.length ? `<table><thead><tr><th>Endpoint</th><th>Status</th><th>Last backup</th><th>Jobs</th><th class="act"></th></tr></thead><tbody>${l.map((d) => { const s = status(d); return `<tr class="click" data-act="open" data-v="${d.id}"><td class="main"><b>${d.name}</b><div class="muted small">${d.ver} · ${d.ou}</div></td><td><span class="tag ${s[2]}">${s[1]}</span>${why(d) && s[0] === "queued" ? `<div class="muted small">${why(d)}</div>` : ""}</td><td>${d.last && s[0] !== "none" ? last(d) : `<span class="muted">Never</span>`}${s[0] !== "none" ? hist(d) : ""}</td><td class="hide">${jobsOf(d).map((j) => esc(j.name)).join("<br>") || `<span class="muted">None</span>`}</td><td class="act">${s[0] === "none" ? `<button class="btn" data-act="newfor" data-v="${d.id}">Create backup job</button>` : `<button class="btn" data-act="run" data-v="${d.id}">Back up now</button>`}</td></tr>`; }).join("")}</tbody></table>` : `<div class="empty"><h3>No match</h3><p>No endpoint matches that search.</p></div>`}</section>`;
  }
  function jobsTab() {
    if (none() || !S.jobs.length) return `<section class="card">${empty("calendar-clock", "No backup jobs yet", "One job can cover a single endpoint, an organizational unit or all endpoints.", `<button class="btn pri" data-act="newjob">Create a backup job</button>`)}</section>`;
    return `<section class="card"><table><thead><tr><th>Job</th><th>Endpoints</th><th>Repository</th><th>Schedule and retention</th><th class="act"></th></tr></thead><tbody>${S.jobs.map((j) => `<tr class="click" data-act="edit" data-v="${j.id}"><td class="main"><b>${esc(j.name)}</b> ${j.on ? "" : `<span class="tag g">Disabled</span>`}<div class="muted small">${esc(whatText(j))}</div></td><td class="hide">${j.scope === "all" ? "All endpoints" : j.scope === "ou" ? j.ous.join(", ") : members(j).map((d) => d.name).join(", ")}</td><td>${j.dest.map((x) => esc(dst(x)?.name || "Removed")).join(", ")}</td><td>${when(j)}<div class="muted small">${keepText(j.keep)}</div></td><td class="act"><button class="btn" data-act="runjob" data-v="${j.id}">Run now</button></td></tr>`).join("")}</tbody></table></section>`;
  }
  function destsTab() {
    const add = `<button class="btn pri" data-act="adddest">${ic("plus")}Add repository</button>`;
    if (none() || !S.dests.length) return `<section class="card">${empty("hard-drive-upload", "No backup repositories yet", "Add the storage that backups go to. A job can use several.", add)}</section>`;
    return card("hard-drive-upload", "Backup repositories", "Shared by every job. Passwords and keys are stored encrypted and never shown again.", S.dests.map((d) => { const bad = down() && d.type === "pbs"; return `<div class="row" style="padding:10px 16px;border-bottom:1px solid var(--line)">${ic(DEST[d.type].icon)}<div style="flex:1 1 200px"><b>${esc(d.name)}</b><div class="muted small">${DEST[d.type].t} · ${esc(d.at)}</div>${bad ? `<div class="bad small">Connection timed out on TCP 8007 since 00:58. Check that the server is on and that port 8007 is allowed.</div>` : ""}</div><span class="muted small">${d.used || ""}</span><span class="tag ${bad ? "b" : ""}">${bad ? "Unreachable" : "Connected"}</span><button class="btn" data-act="testdest" data-v="${d.id}">Test connection</button></div>`; }).join(""), add, true);
  }
  /* Every run of a Management Server backup job, newest first. Made up, but the same each time. */
  const DAY = 864e5, NOW = new Date(2026, 11, 29, 14, 20), pad = (n) => String(n).padStart(2, "0");
  const stamp = (d) => { const n = Math.floor((new Date(NOW).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / DAY), t = `${pad(d.getHours())}:${pad(d.getMinutes())}`; return n === 0 ? `Today, ${t}` : n === 1 ? `Yesterday, ${t}` : `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${t}`; };
  const sruns = (p) => {
    if (p.id !== "p1") return [];
    const out = [];
    for (let i = 0; i < 30; i++) {
      const at = (h, m, s = 0) => new Date(2026, 11, 29 - i, h, m, s), mb = (48.6 - i * 0.11 + (i % 3) * 0.04), id = `b${i}`;
      const file = `opendirectory-${at(2, 0).getFullYear()}-${pad(at(2, 0).getMonth() + 1)}-${pad(at(2, 0).getDate())}-0200.odbackup`;
      const good = { kind: "Backup", ok: true, mb, file, sec: 7 + (i % 4), counts: [214 - Math.floor(i / 6), 31, 86 - Math.floor(i / 9), 24], kept: i < p.keep, by: "Schedule", pruned: i < 16 ? 1 : 0 };
      if (i === 2) out.push({ id: "c1", kind: "Restore check", ok: true, at: at(9, 41), sec: 4, mb, file, by: "riley.admin", counts: good.counts });
      if (i === 5) { out.push({ ...good, id, at: at(2, 6), by: "Automatic retry 1 of 3" }); out.push({ id: "f1", kind: "Backup", ok: false, at: at(2, 0), sec: 30, by: "Schedule", err: "Office NAS didn't answer: connection timed out after 30 seconds (\\\\nas-01\\backups).", fix: "The retry 5 minutes later worked, so nothing is missing. If this keeps happening at the same time, check whether the NAS restarts or sleeps at 02:00." }); }
      else out.push({ ...good, id, at: at(2, 0) });
      if (i === 8) out.push({ ...good, id: "m1", at: at(16, 12), by: "riley.admin (Back up now)", kept: true, pruned: 0, file: file.replace("0200", "1612") });
    }
    return out.sort((x, y) => y.at - x.at);
  };
  const dur = (n) => n < 60 ? `${n} seconds` : `${Math.floor(n / 60)} min ${n % 60} s`, size = (n) => `${n.toFixed(1)} MB`;
  const nextRun = (p) => p.freq === "Every hour" ? "Today, 15:00" : p.freq === "Daily" ? `Tomorrow, ${p.time}` : p.freq === "Weekly" ? `Mon 4 Jan, ${p.time}` : `Fri 1 Jan, ${p.time}`;
  const pstrip = (rs) => { const b = rs.filter((x) => x.kind === "Backup" && x.by !== "riley.admin (Back up now)"); const days = [...Array(14)].map((_, i) => { const d = new Date(2026, 11, 16 + i).toDateString(); const l = b.filter((x) => x.at.toDateString() === d); return !l.length ? "n" : l.every((x) => x.ok) ? "" : l.some((x) => x.ok) ? "q" : "x"; }); return `<div class="strip7" role="img" aria-label="Last 14 days">${days.map((c) => `<i class="${c}"></i>`).join("")}</div>`; };
  const psum = (p) => { const rs = sruns(p), b = rs.filter((x) => x.kind === "Backup"), good = b.find((x) => x.ok), kept = b.filter((x) => x.ok && x.kept); return { rs, b, good, kept, bad: b.filter((x) => !x.ok).length, mb: kept.reduce((n, x) => n + x.mb, 0) }; };
  function serverJobs() {
    if (!S.plans.length) return `<section class="card">${empty("archive-restore", "No server backup yet", "Without one, losing this server means setting up the directory again.", `<button class="btn pri" data-act="plan" data-v="">Create a backup job</button>`)}</section>`;
    return card("archive-restore", "Management Server backup", "The directory, Group Policy, scripts, keys and certificate in one encrypted file. Open a job for its full history.", `<table><thead><tr><th>Job</th><th>Status</th><th>Last backup</th><th>Next backup</th><th>Restore points</th><th class="act"></th></tr></thead><tbody>${S.plans.map((p) => { const x = psum(p); return `<tr class="click" data-act="sjob" data-v="${p.id}"><td class="main"><b>${esc(p.name)}</b><div class="muted small">${p.freq}${p.freq === "Every hour" ? "" : ` at ${p.time}`} to ${esc(p.dest)}</div></td><td><span class="tag ${x.good ? "" : "w"}">${x.good ? "Success" : "Pending"}</span></td><td>${x.good ? `${stamp(x.good.at)}${pstrip(x.rs)}` : `<span class="muted">Never</span>`}</td><td><span class="ml">Next: </span>${nextRun(p)}</td><td><span class="ml">Restore points: </span>${x.kept.length}<div class="muted small">${x.kept.length ? size(x.mb) : ""}</div></td><td class="act"><button class="btn" data-act="runplan">Back up now</button></td></tr>`; }).join("")}</tbody></table>`, "", true);
  }
  function serverjob() {
    const p = S.plans.find((x) => x.id === S.sjob) || S.plans[0], x = psum(p), list = x.rs.filter((y) => S.hf === "all" || (S.hf === "bad" ? !y.ok : y.kind !== "Backup")), max = Math.max(1, ...x.b.map((y) => y.mb || 0));
    const top = `<div class="crumb"><button class="btn ghost" data-act="server">Server Backup</button>${ic("chevron-right")}<span>${esc(p.name)}</span></div>` + head(esc(p.name), `Management Server backup job. ${p.freq}${p.freq === "Every hour" ? "" : ` at ${p.time}`} to ${esc(p.dest)}.`, `<div class="row"><button class="btn" data-act="plan" data-v="${p.id}">Edit</button><button class="btn pri" data-act="runplan">Back up now</button></div>`);
    const conf = card("settings-2", "Configuration", "", `<dl class="kv">${[["Backup repository", esc(p.dest)], ["Schedule", `${p.freq}${p.freq === "Every hour" ? "" : ` at ${p.time}`}`], ["Next backup", nextRun(p)], ["Retention policy", `Keep the last ${p.keep}`], ["Encryption", "On, with a passphrase"], ["If it fails", "Retries after 5 and 15 minutes and an hour, then alerts Slack and Teams"], ["Created", x.b.length ? "3 Oct 2026 by riley.admin" : "Just now by riley.admin"]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`);
    if (!x.b.length) return top + `<div class="cols"><div><section class="card">${empty("clock", "No backups yet", `The first one runs ${nextRun(p).toLowerCase()}. Its result and details appear here.`, `<button class="btn" data-act="runplan">Back up now</button>`)}</section></div><div>${conf}</div></div>`;
    return top + `<section class="card sum4"><div><b class="good">${stamp(x.good.at)}</b>Last successful backup</div><div><b>${nextRun(p)}</b>Next backup</div><div><b>${x.b.length - x.bad} of ${x.b.length}</b>Succeeded in the last 30 days</div><div><b>${size(x.mb)}</b>${x.kept.length} restore points stored</div></section>
    <div class="cols"><div>${card("history", "History", "Every backup, retry, restore and check", `<div class="tools">${seg("hf", S.hf, [["all", "All"], ["bad", `Failed (${x.bad})`], ["other", "Restores and checks"]])}</div><table><thead><tr><th>Started</th><th>Result</th><th>Duration and size</th><th>Started by</th><th class="act"></th></tr></thead><tbody>${list.slice(0, S.hn).map((y) => `<tr class="click" data-act="srun" data-v="${y.id}"><td class="main"><b>${stamp(y.at)}</b><div class="muted small">${y.kind}</div></td><td><span class="tag ${y.ok ? "" : "b"}">${y.ok ? "Success" : "Failed"}</span>${y.ok ? "" : `<div class="muted small">Office NAS didn't answer</div>`}</td><td>${dur(y.sec)}<div class="muted small">${y.mb ? size(y.mb) : "Nothing stored"}</div></td><td>${esc(y.by)}</td><td class="act"><button class="btn" data-act="srun" data-v="${y.id}">Details</button></td></tr>`).join("")}</tbody></table>${list.length > S.hn ? `<div style="padding:10px 16px"><button class="btn" data-act="hmore">Show ${Math.min(20, list.length - S.hn)} more</button></div>` : ""}`, "", true)}</div>
    <div>${card("bar-chart-3", "Backup size", "Last 30 days", `<div class="bars" role="img" aria-label="Backup size grew from ${size(x.b.filter((y) => y.ok).at(-1).mb)} to ${size(x.good.mb)} in 30 days">${x.b.filter((y) => y.ok && y.id !== "m1").reverse().map((y) => `<i style="height:${Math.round(y.mb / max * 100)}%" title="${stamp(y.at)}: ${size(y.mb)}"></i>`).join("")}</div><div class="row muted small" style="justify-content:space-between"><span>30 Nov: ${size(x.b.filter((y) => y.ok).at(-1).mb)}</span><span>Today: ${size(x.good.mb)}</span></div>`)}${conf}</div></div>`;
  }
  function srunSheet(id) {
    const p = S.plans.find((x) => x.id === S.sjob), y = sruns(p).find((x) => x.id === id), end = new Date(+y.at + y.sec * 1000), hms = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, at = (n) => hms(new Date(+y.at + n * 1000));
    const rows = [["Started", `${stamp(y.at)}`], ["Finished", hms(end)], ["Duration", dur(y.sec)], ["Started by", esc(y.by)], ["Backup repository", esc(p.dest)], ...(y.ok ? [["File", `<span class="mono">${y.file}</span>`], ["Size", size(y.mb)], ["Contents", `${y.counts[0]} users, ${y.counts[1]} groups, ${y.counts[2]} endpoints, ${y.counts[3]} GPOs`], ["Encrypted", "Yes"], ["Server version", "0.26.0"]] : [])];
    if (y.ok && y.kind === "Backup") rows.push(["Restore point", y.kept ? "Available" : "Removed by the retention policy"]);
    const log = y.kind !== "Backup" ? [[0, "Downloaded the file from " + p.dest], [3, "Decrypted, every table read"], [y.sec, "The backup is intact. Nothing was restored"]] : y.ok ? [[0, "Backup started"], [2, "Directory, Group Policy, scripts, keys and certificate copied"], [3, "Compressed and encrypted"], [y.sec - 2, `Uploaded to ${p.dest}`], [y.sec - 1, "Read back and compared: identical"], [y.sec, y.pruned ? "Retention policy applied: 1 old backup removed" : "Retention policy applied: nothing to remove"]] : [[0, "Backup started"], [3, "Compressed and encrypted"], [y.sec, "Failed: connection timed out"], [y.sec, "Next try in 5 minutes"]];
    sheet(`${y.kind}: ${stamp(y.at)}`, (y.ok ? "" : note("b", "triangle-alert", `<b>${esc(y.err)}</b><br>${esc(y.fix)}`)) + `<dl class="kv">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl><h3 style="font-size:13px;margin:14px 0 6px">Log</h3><pre class="log">${log.map(([n, t]) => `${at(n)}  ${esc(t)}`).join("\n")}</pre>`, `<button class="btn" data-act="close">Close</button>${y.ok && y.kind === "Backup" && y.kept ? `<button class="btn" data-act="scheck" data-v="${y.id}">Check backup</button><button class="btn pri" data-act="srestore" data-v="${y.id}">Restore</button>` : ""}`);
  }
  function srestoreSheet(id) {
    const y = sruns(S.plans.find((x) => x.id === S.sjob)).find((x) => x.id === id);
    sheet("Restore the Management Server?", note("w", "triangle-alert", `Everything changed since <b>${stamp(y.at)}</b> is replaced when the server restarts. The current data is kept in a pre-restore folder.`) + `<dl class="kv"><div><dt>Contents</dt><dd>${y.counts[0]} users, ${y.counts[1]} groups, ${y.counts[2]} endpoints, ${y.counts[3]} GPOs</dd></div><div><dt>File</dt><dd class="mono">${y.file}</dd></div></dl>`, `<button class="btn" data-act="srun" data-v="${id}">Back</button><button class="btn pri" data-act="sdorestore">Restore at next restart</button>`);
  }
  const server = () => head("Replication &amp; Failover", "Keep this Management Server running if it fails, and get it back if something goes wrong.", S.stab === "backup" ? `<button class="btn pri" data-act="plan" data-v="">${ic("plus")}New backup job</button>` : `<button class="btn pri" data-act="other">${ic("plus")}Add replica server</button>`) + seg("stab", S.stab, [["replicas", "Replicas"], ["backup", "Server Backup"]]) + (S.stab === "backup" ? serverJobs() + note("", "info", "A replica copies every change within seconds, mistakes included. A backup lets you go back to before one. Use both.") + `<p class="muted">Looking for endpoints? They're in <button class="btn ghost" data-act="tab" data-v="devices">Backups</button></p>` : card("copy-plus", "Replica servers (1)", "", `<div class="row"><div style="flex:1"><b>DC02</b><div class="muted small">https://192.168.1.21:8443</div></div><span class="muted">Copied 20 seconds ago</span></div>`));

  /* ---------- job editor ---------- */
  function editor() {
    if (draft.auto) draft.name = autoName(draft);
    const j = draft, m = members(j), fams = [...new Set(m.map((d) => d.os))], picked = Object.keys(j.what), can = (k, o) => CONTENT[k].os.includes(o);
    const ous = [...new Set(DEVICES.map((d) => d.ou))];
    const sub = (k) => ({
      files: `<label class="f"><span>Paths, one per line</span><textarea class="in" rows="2" data-f="paths" id="paths">${esc(j.paths)}</textarea><small class="muted">A path that doesn't exist on a device is skipped there.</small></label>`,
      cmd: `<label class="f"><span>Command</span><input class="in mono" id="cmd" data-f="cmd" value="${esc(j.cmd)}"><small class="muted">Runs with full rights on the device. If it exits with an error, the backup fails and alerts.</small></label>`,
      guests: `${seg("guests", j.guests, [["all", "All, including new ones"], ["pick", "Only these"], ["except", "All except"]])}${j.guests === "all" ? "" : `<div class="tree">${GUESTS.map((g) => `<label><input type="checkbox" data-act="guest" data-v="${g.id}" ${j.gsel.includes(g.id) ? "checked" : ""}><span>${g.id} ${g.n}</span><small class="muted">${g.t} · ${g.s}</small></label>`).join("")}</div>`}<label class="f"><span>Mode</span>${sel("mode", j.mode, [["snapshot", "Snapshot: keeps running"], ["suspend", "Suspend: brief pause"], ["stop", "Stop: shut down first, most consistent"]])}</label>`,
    })[k] || "";
    const items = Object.entries(CONTENT).map(([k, c]) => {
      const fits = m.filter((d) => can(k, d.os)), na = m.length && !fits.length, on = !!j.what[k];
      if (na && (!on || j.preset)) return "";
      if (j.preset === "all" && k === "user") return ""; // part of Entire computer
      const text = j.preset === "all" && k === "files" ? "Only for what Everything doesn't reach, such as network drives or a Proxmox host's own folders" : c.s;
      return `<div class="item ${on ? "on" : ""} ${na ? "na" : ""}"><label><input type="checkbox" data-act="what" data-v="${k}" ${on ? "checked" : ""}><span><b>${j.preset === "all" && k === "files" ? "Extra files and folders" : c.t}</b><small>${text}</small>${m.length > fits.length && fits.length ? `<small>Applies to ${list([...new Set(fits.map((d) => OS[d.os]))])}</small>` : na ? `<small class="warn">None of the chosen devices has this</small>` : ""}</span></label>${on && sub(k) ? `<div class="sub">${sub(k)}</div>` : ""}</div>`;
    }).join("");
    const P = presets(), fitsAny = (p) => !m.length || p.what.some((k) => fams.some((o) => can(k, o)));
    const quick = `<div class="presets" role="group" aria-label="Presets">${Object.entries(P).filter(([k, p]) => fitsAny(p) || j.preset === k).map(([k, p]) => `<button class="pick" aria-pressed="${j.preset === k}" data-act="preset" data-v="${k}">${ic(p.icon)}<span><b>${esc(p.t)}</b><small>${esc(p.s)}</small></span></button>`).join("")}</div><div class="row" style="margin:10px 0"><span class="muted small" style="flex:1">${j.preset === "all" ? "Devices added to this job later are backed up completely too." : j.preset ? "Change anything below to make it your own." : "Or choose the parts yourself."}</span>${!j.preset && picked.length ? `<button class="btn" data-act="savepreset">Save as preset</button>` : S.presets[j.preset] ? `<button class="btn" data-act="delpreset">Delete preset</button>` : ""}</div>`;
    const uncovered = m.filter((d) => !picked.some((k) => can(k, d.os)));
    const pbs = j.dest.some((x) => dst(x)?.type === "pbs"), relay = pbs && fams.some((o) => ["windows", "macos", "android"].includes(o));
    const limits = [];
    if (fams.includes("android")) limits.push("<b>Android</b> lets the agent copy shared files and, with permission, contacts and call history. It can't copy other apps' data, messages in them, or the whole phone. Fully managed phones follow the same limits.");
    if (picked.includes("system") && fams.includes("macos")) limits.push("<b>macOS</b> needs Full Disk Access for the agent. To recover a Mac, reinstall macOS and then restore.");
    if (picked.includes("guests") && j.mode === "snapshot") limits.push("<b>Proxmox</b> containers need storage that supports snapshots for this mode. Bind mounts are never included.");
    if (relay) limits.push("<b>Proxmox Backup Server</b> only has a Linux client. Windows, macOS and Android devices send through this Management Server, which passes the backup on.");
    const ok = j.name.trim() && m.length && picked.length && j.dest.length && !(picked.includes("guests") && j.guests === "pick" && !j.gsel.length);
    return `<div class="crumb"><button class="btn ghost" data-act="tab" data-v="jobs">Backup jobs</button>${ic("chevron-right")}<span>${isNew ? "New job" : esc(j.name)}</span></div>` + head(isNew ? "New backup job" : esc(j.name), when(j) + ". " + keepText(j.keep) + ".", `<div class="row">${isNew ? "" : `<button class="btn" data-act="pause">${j.on ? "Disable" : "Enable"}</button><button class="btn" data-act="deljob">Delete</button>`}<button class="btn" data-act="tab" data-v="jobs">Cancel</button><button class="btn pri" id="savejob" data-act="savejob" ${ok ? "" : "disabled"}>${isNew ? "Create job" : "Save"}</button></div>`) + `<div class="cols"><div>
    ${card("monitor", "Endpoints", "", `<label class="f" style="margin-top:0"><span>Job name</span><input class="in" id="name" data-f="name" value="${esc(j.name)}" placeholder="Named after the endpoints you choose"></label>${seg("scope", j.scope, [["pick", "Select endpoints"], ["ou", "By organizational unit"], ["all", "All endpoints"]])}${j.scope === "all" ? `<p class="muted">Endpoints enrolled later are included automatically.</p>` : j.scope === "ou" ? `<div class="tree">${ous.map((o) => `<label><input type="checkbox" data-act="ou" data-v="${o}" ${j.ous.includes(o) ? "checked" : ""}>${ic("folder")}<span>${o}</span><small class="muted">${plural(DEVICES.filter((d) => d.ou === o).length, "device")}</small></label>`).join("")}</div><p class="muted" style="margin-top:8px">Endpoints that join these units later are included automatically.</p>` : `<div class="tree">${DEVICES.map((d) => `<label><input type="checkbox" data-act="dev" data-v="${d.id}" ${j.devs.includes(d.id) ? "checked" : ""}>${ic(d.icon)}<span>${d.name}</span><small class="muted">${d.ver}</small></label>`).join("")}</div>`}`)}
    ${card("files", "Backup scope", m.length ? `Choices that fit ${list(fams.map((o) => OS[o]))}` : "Select endpoints to narrow this down", quick + items + (uncovered.length && picked.length ? note("w", "triangle-alert", `Nothing chosen here applies to ${list(uncovered.map((d) => d.name))}, so ${uncovered.length > 1 ? "they stay" : "it stays"} without a backup.`) : "") + (picked.some((k) => ["user", "files", "system", "phone"].includes(k)) ? `<label class="f"><span>Exclusions, one pattern per line</span><textarea class="in" rows="3" id="excl" data-f="excl">${esc(j.excl)}</textarea>${j.preset === "all" ? `<small class="muted">Empty means nothing is excluded.</small>` : ""}</label>` : ""))}
    ${card("hard-drive-upload", "Backup repositories", "Select more than one for an off-site copy (3-2-1 rule)", `<div class="tree">${S.dests.map((d) => `<label><input type="checkbox" data-act="dest" data-v="${d.id}" ${j.dest.includes(d.id) ? "checked" : ""}>${ic(DEST[d.type].icon)}<span>${esc(d.name)}</span><small class="muted">${DEST[d.type].t}</small></label>`).join("")}</div>`, `<button class="btn" data-act="adddest">${ic("plus")}Add repository</button>`)}
    ${card("calendar-clock", "Schedule", "", `<div class="grid2"><label class="f" style="margin-top:0"><span>Frequency</span>${sel("freq", j.freq, [["hourly", "Every hour"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["every", "Custom interval"], ["cron", "Cron expression"], ["manual", "Manual only"]])}</label>${j.freq === "weekly" ? `<label class="f" style="margin-top:0"><span>Day</span>${sel("day", j.day, ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((x) => [x, x]))}</label>` : ""}${j.freq === "monthly" ? `<label class="f" style="margin-top:0"><span>Day of the month (31 is the last day)</span><input class="in" type="number" min="1" max="31" id="dom" data-f="dom" value="${j.dom}"></label>` : ""}${["daily", "weekly", "monthly"].includes(j.freq) ? `<label class="f" style="margin-top:0"><span>Start time (endpoint's local time)</span><input class="in" type="time" id="time" data-f="time" value="${j.time}"></label>` : ""}${j.freq === "every" ? `<label class="f" style="margin-top:0"><span>Every</span><span class="row" style="flex-wrap:nowrap"><input class="in" type="number" min="1" id="every" data-f="every" value="${j.every}">${sel("unit", j.unit, ["minutes", "hours", "days", "weeks", "months"].map((x) => [x, x]))}</span></label>` : ""}${j.freq === "cron" ? `<label class="f" style="margin-top:0"><span>Minute, hour, day, month, weekday</span><input class="in mono" id="cron" data-f="cron" value="${esc(j.cron)}"></label>` : ""}</div>${sw("missed", j.missed, "Run a missed backup when the endpoint is back online")}`)}
    ${card("archive", "Retention policy", "Older restore points are pruned with the same rules as Proxmox VE", `<div class="keep">${KEEPS.map(([k, l]) => `<label><span>${l}</span><input class="in" type="number" min="0" max="999" id="k-${k}" data-k="${k}" value="${j.keep[k]}"></label>`).join("")}</div><div id="prev">${preview(j)}</div>`)}
    </div><div>
    ${card("list-checks", "Summary", "", m.length ? `<ul class="plain">${m.map((d) => { const c = picked.filter((k) => can(k, d.os)); return `<li><b>${d.name}</b>: ${c.length ? c.map((k) => CONTENT[k].t).join(", ") : `<span class="warn">nothing selected</span>`}</li>`; }).join("")}</ul>` : `<p class="muted">No endpoints selected yet.</p>`)}
    ${limits.length ? card("info", "Limitations", "", `<ul class="plain">${limits.map((x) => `<li>${x}</li>`).join("")}</ul>`) : ""}
    ${card("wifi-off", "Backup cache", "", `<p>While a repository is unreachable, the endpoint keeps the finished backup, encrypted, and uploads it when the repository answers. An interrupted upload continues where it stopped.</p><label class="f"><span>Maximum cache size on the endpoint</span>${sel("queue", j.queue, [[5, "Up to 5 GB"], [20, "Up to 20 GB"], [100, "Up to 100 GB"], [0, "Off, retry later"]])}<small class="muted">A backup that doesn't fit runs again once the repository answers.</small></label>${sw("metered", j.metered, "Allow metered connections")}`)}
    ${card("bell", "Notifications", "", `<label class="f" style="margin-top:0"><span>Notify on failure</span>${sel("retry", j.retry, [[1, "On the first failure"], [3, "After 3 retries"], [5, "After 5 retries"]])}</label><label class="f"><span>Notify when there is no new restore point for</span>${sel("stale", j.stale, [[1, "1 day"], [3, "3 days"], [7, "7 days"], [30, "30 days"], [0, "Never"]])}</label><label class="f"><span>Channels</span>${sel("notify", j.notify, [["all", "Admin Center, Slack and Teams"], ["ticket", "The same, and open a Help Desk ticket"], ["app", "Admin Center only"]])}</label>`)}
    ${card("shield-check", "Encryption and verification", "", `${sw("enc", j.enc, "Client-side encryption", "Encrypted on the endpoint. The repository can't read it. This server keeps the key and includes it in its own backup.")}<label class="f"><span>Backup verification</span>${sel("verify", j.verify, [["test", "Weekly, with a test restore"], ["after", "After every backup"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["never", "Never"]])}</label><label class="f"><span>Bandwidth limit</span>${sel("bw", j.bw, [[0, "No limit"], [5, "5 MB/s"], [25, "25 MB/s"], [100, "100 MB/s"]])}</label>`)}
    </div></div>`;
  }

  /* ---------- one device ---------- */
  const DATES = ["Today, 02:41", "Yesterday, 02:39", "Sun 27 Dec, 02:44", "Sat 26 Dec, 02:40", "Sun 20 Dec, 02:42", "Mon 30 Nov, 02:38"];
  const snaps = (d) => { const js = jobsOf(d); return !d.last || !js.length ? [] : DATES.map((t, i) => ({ id: `${d.id}-${i}`, t: i ? t : last(d), j: js[0], ok: i !== 1 })).filter((x, i) => i !== 1 || last(d) === d.last && !d.last.startsWith("Yesterday")); };
  function device() {
    const d = dev(S.dev), s = status(d), js = jobsOf(d), sn = snaps(d), q = s[0] === "queued";
    return `<div class="crumb"><button class="btn ghost" data-act="tab" data-v="devices">Backups</button>${ic("chevron-right")}<span>${d.name}</span></div><div class="eph"><div class="ico">${ic(d.icon)}</div><div style="flex:1"><h1 style="font-size:22px">${d.name}</h1><span class="muted">${d.ver} · ${d.ou}</span></div>${js.length ? `<div class="row">${sn.length && d.os !== "pve" ? `<button class="btn" data-act="apply" data-v="${d.id}">${ic("monitor-down")}Restore to another endpoint</button>` : ""}<button class="btn pri" data-act="run" data-v="${d.id}">Back up now</button></div>` : ""}</div>
    ${seg("other", "Backups", [["Overview", "Overview"], ["Policy", "Policy &amp; compliance"], ["Backups", "Backups"], ["Manage", "Manage"]])}
    ${!js.length ? `<section class="card">${empty("database-backup", `${d.name} has no backup job`, "Add it to an existing backup job, or create one for it.", `<div class="row" style="justify-content:center"><button class="btn pri" data-act="newfor" data-v="${d.id}">Create backup job</button><button class="btn" data-act="addto" data-v="${d.id}">Add to existing job</button></div>`)}</section>` : `
    ${q ? card("clock", "Pending upload", "", `<div class="row"><div style="flex:1 1 220px"><b>${esc(js[0].name)}</b><div class="muted small">${why(d)}. ${down() ? "Trying again every 15 minutes." : "It sends when the device is online again."} Backup cache: 3.1 GB of 20 GB.</div></div><button class="btn" data-act="trynow">Retry now</button></div>`) : ""}
    <div class="cols"><div>${card("archive", "Restore points", d.os === "pve" ? "Each entry holds every guest, and guests restore one at a time" : "", sn.length ? `<table><thead><tr><th>Created</th><th>Contents</th><th>Repository</th><th class="act"></th></tr></thead><tbody>${sn.map((x) => `<tr class="plain"><td class="main"><b>${x.t}</b>${S.prot[x.id] ? `<div><span class="tag i">Protected</span></div>` : ""}</td><td>${Object.keys(x.j.what).filter((k) => CONTENT[k].os.includes(d.os)).map((k) => CONTENT[k].t).join(", ")}<div class="muted small">${d.size} · ${x.ok ? "Verified" : "Not verified"}</div></td><td>${x.j.dest.map((y) => esc(dst(y)?.name || "Removed")).join(", ")}</td><td class="act"><button class="btn" data-act="protect" data-v="${x.id}">${S.prot[x.id] ? "Unprotect" : "Protect"}</button> <button class="btn" data-act="restore" data-v="${x.id}">Restore</button></td></tr>`).join("")}</tbody></table>` : `<div class="empty"><h3>No restore points yet</h3><p>The first one runs at the next scheduled time.</p></div>`, "", true)}</div>
    <div>${card("calendar-clock", "Backup jobs", "", js.map((j) => `<button class="pick" data-act="edit" data-v="${j.id}">${ic("database-backup")}<span><b>${esc(j.name)}</b><small>${when(j)}<br>${keepText(j.keep)}</small></span>${ic("chevron-right")}</button>`).join(""))}${card("triangle-alert", "Recent failures", "", d.hist.includes("f") ? `<p><b>${d.os === "pve" ? "Fri 25 Dec, 02:12" : "Today, 12:31"}</b><br>${d.os === "pve" ? "Guest 105 nextcloud: the storage was full, so no snapshot could be made. The next run succeeded." : "The connection dropped during the upload. The backup is queued."}</p>` : `<p class="muted">None in the last 30 days.</p>`)}</div></div>`}`;
  }

  /* ---------- sheets ---------- */
  const TREE = { windows: [["folder", "Users\\avery\\Documents", "14 GB"], ["folder", "Users\\avery\\Desktop", "2.1 GB"], ["file", "Users\\avery\\Documents\\Q4 forecast.xlsx", "88 KB"]], macos: [["folder", "Users/riley/Documents", "31 GB"], ["folder", "Users/riley/Pictures", "70 GB"], ["file", "Users/riley/Documents/Brand guide.key", "240 MB"]], linux: [["folder", "etc", "11 MB"], ["folder", "srv/www", "6.2 GB"], ["database", "PostgreSQL: storefront", "3.8 GB"], ["container", "Container: redis", "120 MB"]], android: [["folder", "DCIM/Camera", "7.9 GB"], ["folder", "Download", "1.1 GB"], ["contact", "Contacts", "412 entries"]] };
  function restoreSheet() {
    const { d, x, done } = restore, pve = d.os === "pve", g = GUESTS.find((y) => y.id === restore.g);
    if (done) return sheet("Restore started", note("", "circle-check", `<b>${done}</b><br>Progress shows on ${d.name}. You get an alert when it finishes or fails.`), `<button class="btn pri" data-act="close">Close</button>`);
    if (pve) return sheet(`Restore from ${x.t}`, `<fieldset><legend>Guest</legend>${GUESTS.map((y) => `<label class="opt"><input type="radio" name="g" data-act="rg" data-v="${y.id}" ${y.id === restore.g ? "checked" : ""}><span>${y.id} ${y.n}<small>${y.t} · ${y.s}</small></span></label>`).join("")}</fieldset><fieldset><legend>Restore as</legend>${[["new", "New VM or container", "Gets the next free ID, 111. The current one isn't touched"], ["over", `Overwrite ${g.id} ${g.n}`, "Everything on it since this backup is lost"], ["test", "Test restore", "Starts it with no network so you can check it works, and removes it after an hour"], ["files", "File-level restore", "Browse the backup and download or copy files out"]].map(([k, t, s]) => `<label class="opt"><input type="radio" name="to" data-act="rto" data-v="${k}" ${restore.to === k ? "checked" : ""}><span>${t}<small>${s}</small></span></label>`).join("")}</fieldset>${restore.to === "files" ? "" : `<label class="f"><span>Storage</span>${sel("rst", "", [["", "Same as in the backup"], ["zfs", "local-zfs"], ["lvm", "local-lvm"]])}</label>`}`, `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="dorestore">${restore.to === "over" ? `Overwrite ${g.n}` : restore.to === "files" ? "Browse files" : restore.to === "test" ? "Start test restore" : "Restore"}</button>`);
    sheet(`Restore from ${x.t}`, `<fieldset><legend>Items to restore</legend><div class="tree">${TREE[d.os].map(([i, n, s], k) => `<label><input type="checkbox" data-act="rf" data-v="${k}" ${restore.f.includes(k) ? "checked" : ""}>${ic(i)}<span class="mono">${esc(n)}</span><small class="muted">${s}</small></label>`).join("")}</div></fieldset><fieldset><legend>Restore destination</legend>${[["folder", "Alternate location", "A new folder on this endpoint. Nothing is overwritten"], ["orig", "Original location", "Overwrites files that changed since this backup"], ["dl", "Download", "Saves a .zip on this computer"]].map(([k, t, s]) => `<label class="opt"><input type="radio" name="to" data-act="rto" data-v="${k}" ${restore.to === k ? "checked" : ""}><span>${t}<small>${s}</small></span></label>`).join("")}</fieldset><p class="muted small" style="margin-bottom:12px">To set up another computer or phone from this backup, use <button class="btn ghost" data-act="apply" data-v="${d.id}">Restore to another endpoint</button></p>${d.os !== "android" && jobsOf(d)[0]?.what.system ? note("", "life-buoy", d.os === "windows" ? "To recover the entire computer, start it from Windows installation media and choose System Image Recovery. The steps are in the guide." : "To recover the entire computer, install the system, enroll it, then restore everything to the original location.") : ""}`, `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="dorestore" ${restore.f.length ? "" : "disabled"}>Restore</button>`);
  }
  /* Put one device's backup onto another endpoint: choose, test, apply. */
  const PEOPLE = { avery: "Avery Chen", riley: "Riley Novak", jordan: "Jordan Patel", fs: "Administrator", web: "deploy", kiosk: "kiosk" };
  const NEWPC = { id: "new", name: "LT-NEW-04", os: "windows", ver: "Windows 11 Pro, enrolled today" };
  const sources = () => DEVICES.filter((d) => d.os !== "pve" && snaps(d).length);
  const targets = () => [NEWPC, ...DEVICES.filter((d) => d.os !== "pve" && d.id !== ap.src)];
  const same = () => dev(ap.src).os === targets().find((t) => t.id === ap.to).os;
  function applySheet() {
    const d = dev(ap.src), T = targets(); if (!T.some((t) => t.id === ap.to)) ap.to = T[0].id;
    const t = T.find((x) => x.id === ap.to), who = PEOPLE[d.id], phone = d.os === "android", ok = same(), as = ap.as || who;
    const pick = (k, v, opts) => `<select class="in" data-ap="${k}" id="ap-${k}">${opts.map(([a, l]) => `<option value="${a}" ${a === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    if (ap.step === "done") return sheet(`Restoring to ${t.name}`, note("", "circle-check", `<b>Started.</b> ${esc(as)} can use the device while it runs. Progress shows on ${t.name}, and you get an alert when it finishes or fails.`) + "<p>Files it replaces are kept for 7 days. Until then, <b>Undo</b> on the device's Backups tab puts them back.</p>", `<button class="btn pri" data-act="close">Close</button>`);
    if (ap.step === "test") {
      const rows = [["ok", "The backup opens and every file is intact", `${d.size}, taken ${snaps(d)[ap.snap].t}`], ["ok", `${t.name} has enough space`, `Needs ${d.size}, has 402 GB free`], ap.users && !phone ? ["ok", `${as} can sign in`, "Their account comes from the directory, so their usual password works"] : null, ap.apps && ok && !phone ? ["warn", "14 of 16 apps install by themselves", "AcmeCAD 9 and Label Printer Tool need their own installer"] : null, ok ? null : ["warn", `${OS[t.os]} isn't ${OS[d.os]}`, "Files are copied. App settings and apps are left out"]].filter(Boolean);
      const like = [ap.users && !phone && `The Desktop, Documents, Pictures and other folders are where ${esc(as)} left them.`, ap.users && ok && !phone && "App settings, wallpaper and browser bookmarks come back.", ap.apps && ok && !phone && "Apps install in the background, in their current versions.", !phone && "Saved browser passwords, Windows Hello, keychains and app licenses are tied to the old device, so those need signing in again.", phone && "Photos, downloads and contacts come back. Other apps start empty."].filter(Boolean);
      return sheet(`Test restore: ${d.name} to ${t.name}`, `<p class="muted">Nothing on ${t.name} was changed.</p><ul class="chk">${rows.map(([k, a, b]) => `<li class="${k === "ok" ? "ok" : ""}"><span class="st">${k === "ok" ? "✓" : "!"}</span><span class="t">${esc(a)}<small>${esc(b)}</small></span></li>`).join("")}</ul><h3 style="font-size:13px;margin:14px 0 6px">Expected result</h3><ul class="plain">${like.map((x) => `<li>${x}</li>`).join("")}</ul>`, `<button class="btn" data-act="close">Cancel</button><button class="btn" data-act="apstep" data-v="">Back</button><button class="btn pri" data-act="apstep" data-v="done">Restore to ${t.name}</button>`);
    }
    const box = (k, l, sm, off) => `<label class="opt"><input type="checkbox" data-act="apflip" data-v="${k}" ${ap[k] && !off ? "checked" : ""} ${off ? "disabled" : ""}><span>${l}<small>${off || sm}</small></span></label>`;
    sheet("Restore to another endpoint", `<div class="grid2"><label class="f" style="margin-top:0"><span>Source endpoint</span>${pick("src", d.id, sources().map((x) => [x.id, x.name]))}</label><label class="f" style="margin-top:0"><span>Restore point</span>${pick("snap", String(ap.snap), snaps(d).map((x, i) => [String(i), x.t]))}</label></div><label class="f"><span>Target endpoint</span>${pick("to", t.id, T.map((x) => [x.id, `${x.name} · ${x.ver}`]))}</label><fieldset><legend>Items to restore</legend>${box("users", phone ? "Shared storage and contacts" : "User profiles", phone ? "Photos, downloads and contacts" : "Accounts, home folders and app settings")}${phone ? "" : box("apps", "Applications", "Reinstalls the same applications, as far as the package manager has them", ok ? "" : `Not available between ${OS[d.os]} and ${OS[t.os]}`)}</fieldset>${ap.users && !phone ? `<label class="f"><span>${esc(who)}'s profile is restored to</span>${pick("as", as, [...new Set([who, "Avery Chen", "Riley Novak", "Jordan Patel"])].map((x) => [x, x === who ? `${x} (same person)` : x]))}<small class="muted">People in the directory keep their password. An account that existed only on the old device is created again, and you set a new password for it.</small></label>` : ""}<label class="f"><span>If a file already exists</span>${pick("clash", ap.clash, [["both", "Keep both"], ["replace", "Overwrite"], ["skip", "Skip"]])}</label>${note("", "info", "For an exact copy of an entire computer, including Windows itself, start the new one from recovery media and restore the disk image instead.")}`, `<button class="btn" data-act="close">Cancel</button><button class="btn" data-act="apstep" data-v="done" ${ap.users || ap.apps ? "" : "disabled"}>Restore without testing</button><button class="btn pri" data-act="apstep" data-v="test" ${ap.users || ap.apps ? "" : "disabled"}>Run test restore</button>`);
  }
  /* This Management Server's own backup job. */
  let sp = null;
  const opt = (id, v, l) => `<select class="in" id="${id}">${l.map((x) => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  function planSheet() {
    const n = !S.plans.some((x) => x.id === sp.id);
    sheet(n ? "New Management Server backup job" : `Edit ${sp.name}`, `<p class="muted" style="margin-bottom:12px">Backs up the directory, Group Policy, scripts, keys and certificate. Everything needed to rebuild this server.</p><label class="f" style="margin-top:0"><span>Job name</span><input class="in" id="pl-name" value="${esc(sp.name)}"></label><label class="f"><span>Backup repository</span>${opt("pl-dest", sp.dest, S.dests.filter((d) => d.type !== "pbs").map((d) => d.name))}<small class="muted">Pick storage that isn't on this server, so it survives if the server is lost.</small></label><div class="grid2"><label class="f"><span>Frequency</span>${opt("pl-freq", sp.freq, ["Every hour", "Daily", "Weekly", "Monthly"])}</label><label class="f"><span>Start time (server's local time)</span><input class="in" type="time" id="pl-time" value="${sp.time}"></label></div><label class="f"><span>Retention policy: restore points to keep</span><input class="in" type="number" min="1" max="999" id="pl-keep" value="${sp.keep}"></label><label class="f"><span>Encryption passphrase</span><input class="in" type="password" autocomplete="off" placeholder="Don't enter a real one in this mockup"><small class="muted">Always encrypted. Keep the passphrase somewhere else: without it, the backup can't be restored.</small></label>`, `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="saveplan">${n ? "Create job" : "Save"}</button>`);
  }
  function destSheet() {
    const F = FIELDS[nd.type];
    sheet(nd.type ? `Add ${DEST[nd.type].t}` : "Add repository", !nd.type ? Object.entries(DEST).map(([k, x]) => `<button class="pick" data-act="dtype" data-v="${k}">${ic(x.icon)}<span><b>${x.t}</b><small>${x.s}</small></span>${ic("chevron-right")}</button>`).join("") : `<label class="f" style="margin-top:0"><span>Name</span><input class="in" id="dname" value="${esc(nd.name || DEST[nd.type].t)}"></label>${F ? F.map(([l, p, secret]) => `<label class="f"><span>${l}</span><input class="in" ${secret ? `type="password" autocomplete="off" placeholder="Don't enter a real one in this mockup"` : `placeholder="${esc(p)}"`}></label>`).join("") : `<p>You sign in on ${DEST[nd.type].t}'s own page. OpenDirectory can only reach the folder it creates.</p>`}${nd.type === "pbs" ? note("", "info", "In Proxmox Backup Server, create an API token and give it the DatastoreBackup role on this datastore. That role can add and read its own backups but can't remove anyone else's.") : ""}${nd.ok ? note("", "circle-check", "<b>Connected.</b> A test file was written, read back and removed.") : ""}`, `${nd.type ? `<button class="btn" data-act="dtype" data-v="">Back</button>` : ""}<button class="btn" data-act="close">Cancel</button>${nd.type ? `<button class="btn" data-act="dtest">Test connection</button><button class="btn pri" data-act="dsave">Add</button>` : ""}`);
  }

  /* ---------- shell ---------- */
  const NAV = [["", [["layout-dashboard", "Overview"]]], ["Directory", [["users", "Users"], ["users-round", "Security Groups"], ["folder-tree", "Organizational Units"]]], ["Endpoints", [["monitor", "Endpoints"], ["smartphone", "Mobile Devices"], ["circle-plus", "Enrollment"], ["terminal", "Script Library"], ["download", "Patch Management"], ["shield-alert", "Vulnerabilities"], ["database-backup", "Backups", "devices"], ["life-buoy", "Help Desk"]]], ["Policy", [["shield-check", "Group Policy"]]], ["Monitoring", [["scroll-text", "Audit Log"], ["copy-plus", "Replication & Failover", "server"]]], ["Administration", [["settings", "Settings"]]]];
  const PAGES = { home, server, serverjob, editor, device };
  function render(keep) {
    const m = $("#main"), top = m.scrollTop, f = document.activeElement?.id, trees = $$(".tree", m).map((x) => x.scrollTop);
    m.innerHTML = `<div class="page">${PAGES[S.route]()}</div>`;
    if (keep) { $$(".tree", m).forEach((x, i) => { x.scrollTop = trees[i] || 0; }); m.scrollTop = top; const e = f && f !== "main" && document.getElementById(f); if (e) { e.focus(); if (f === "q") e.setSelectionRange(e.value.length, e.value.length); } } else m.scrollTop = 0;
    $("#side").innerHTML = `<div class="brand"><div class="logo">${ic("folder-tree")}</div><div><b>OpenDirectory</b><span>corp.harborline.example</span></div></div>` + NAV.map(([h, l]) => `${h ? `<h6>${h}</h6>` : ""}${l.map(([i, t, r]) => `<a href="#" title="${t}" data-act="${r === "server" ? "server" : r ? "tab" : "other"}" data-v="devices" class="${!r ? "dim" : (r === "server") === S.route.startsWith("server") ? "on" : ""}">${ic(i)}<span>${t}</span></a>`).join("")}`).join("");
    $("#bnav").innerHTML = [["devices", "monitor", "Endpoints"], ["jobs", "calendar-clock", "Jobs"], ["dests", "hard-drive-upload", "Repositories"]].map(([k, i, l]) => `<a href="#" class="${S.route === "home" && S.tab === k ? "on" : ""}" data-act="tab" data-v="${k}">${ic(i)}${l}</a>`).join("");
    icons(); save();
  }
  const go = (r) => { close(); S.route = r; render(); };
  const edit = (j, n) => { draft = full(j); isNew = n; go("editor"); };
  const blank = (devs = []) => ({ id: "j" + Date.now(), name: "", auto: true, on: true, scope: "pick", ous: [], devs, what: {}, dest: S.dests[0] ? [S.dests[0].id] : [], freq: "daily", time: "02:00", keep: { last: 3, hourly: 0, daily: 7, weekly: 4, monthly: 6, yearly: 0 } });
  const toggle = (a, v) => a.includes(v) ? a.splice(a.indexOf(v), 1) : a.push(v);
  const ACT = {
    close, other: () => toast("This page isn't part of the mockup."),
    plan: (v) => { sp = { ...(S.plans.find((x) => x.id === v) || { id: "p" + Date.now(), name: "Management Server backup", dest: "", freq: "Daily", time: "02:00", keep: 14, last: "first run pending" }) }; planSheet(); },
    saveplan: () => { const g = (k) => $("#pl-" + k).value; Object.assign(sp, { name: g("name").trim() || "Management Server backup", dest: g("dest"), freq: g("freq"), time: g("time") || "02:00", keep: Math.max(1, +g("keep") || 1) }); const i = S.plans.findIndex((x) => x.id === sp.id); if (i < 0) S.plans.push(sp); else S.plans[i] = sp; close(); render(true); toast("Backup job saved"); },
    sjob: (v) => { S.sjob = v; S.hf = "all"; S.hn = 10; go("serverjob"); }, hf: (v) => { S.hf = v; S.hn = 10; render(true); }, hmore: () => { S.hn += 20; render(true); },
    srun: (v) => srunSheet(v), scheck: () => { close(); toast("Check started. The result appears in History"); }, srestore: (v) => srestoreSheet(v), sdorestore: () => { close(); toast("Restore is ready. It runs when the server restarts"); },
    runplan: () => toast("Management Server backup started"), server: () => go("server"), stab: (v) => { S.stab = v; render(); }, tab: (v) => { S.tab = v; go("home"); }, open: (v) => { S.dev = v; go("device"); },
    newjob: () => edit(blank(), true), newfor: (v) => { const j = blank([v]); j.preset = "all"; j.excl = ""; j.what = Object.fromEntries(PRESETS.all.what.map((k) => [k, 1])); edit(j, true); }, edit: (v) => edit(S.jobs.find((j) => j.id === v), false),
    addto: (v) => sheet(`Add ${dev(v).name} to a backup job`, S.jobs.map((j) => `<button class="pick" data-act="joinjob" data-v="${j.id}">${ic("database-backup")}<span><b>${esc(j.name)}</b><small>${when(j)}</small></span></button>`).join(""), `<button class="btn" data-act="close">Cancel</button>`),
    joinjob: (v) => { const j = full(S.jobs.find((x) => x.id === v)); if (j.scope === "ou") toggle(j.ous, dev(S.dev).ou); else if (!j.devs.includes(S.dev)) j.devs.push(S.dev); edit(j, false); },
    run: (v) => { const d = dev(v); toast(down() && usesPbs(d) ? `${d.name}: backup started. It stays queued until pbs-01 answers` : d.queued ? `${d.name} is offline. The backup starts when it's back` : `${d.name}: backup started`); },
    runjob: (v) => { const j = S.jobs.find((x) => x.id === v); toast(`${j.name}: started on ${plural(members(j).length, "device")}`); },
    trynow: () => toast(down() ? "pbs-01 still doesn't answer. Next try in 15 minutes" : "The device is still offline"),
    protect: (v) => { if (S.prot[v]) delete S.prot[v]; else S.prot[v] = 1; toast(S.prot[v] ? "Protected. It stays until you unprotect it" : "No longer protected"); render(true); },
    restore: (v) => { const d = dev(S.dev), x = snaps(d).find((y) => y.id === v); restore = { d, x, g: 101, to: d.os === "pve" ? "new" : "folder", f: [] }; restoreSheet(); },
    apply: (v) => { const src = v || sources()[0]?.id; if (!src) return toast("There are no restore points yet"); close(); ap = { src: sources().some((d) => d.id === "avery") && !v ? "avery" : src, snap: 0, to: "new", users: true, apps: true, as: "", clash: "both", step: "" }; applySheet(); },
    apflip: (v) => { ap[v] = !ap[v]; applySheet(); }, apstep: (v) => { ap.step = v; applySheet(); },
    rg: (v) => { restore.g = +v; restoreSheet(); }, rto: (v) => { restore.to = v; restoreSheet(); }, rf: (v) => { toggle(restore.f, +v); restoreSheet(); },
    dorestore: () => { const g = GUESTS.find((y) => y.id === restore.g); restore.done = restore.d.os !== "pve" ? `Restoring ${plural(restore.f.length, "item")}` : restore.to === "files" ? `Opening the files in ${g.n}` : restore.to === "test" ? `Starting a test restore of ${g.n} with no network` : restore.to === "over" ? `Overwriting ${g.id} ${g.n}` : `Restoring ${g.n} as guest 111`; restoreSheet(); },
    scope: (v) => { draft.scope = v; render(true); }, dev: (v) => { toggle(draft.devs, v); render(true); }, ou: (v) => { toggle(draft.ous, v); render(true); }, dest: (v) => { toggle(draft.dest, v); render(true); },
    preset: (v) => {
      const p = presets()[v]; if (draft.preset === "all" && v !== "all" && !draft.excl) draft.excl = DEFAULTS.excl;
      draft.preset = v; draft.what = Object.fromEntries(p.what.map((k) => [k, 1])); if (v === "all") { draft.excl = ""; draft.guests = "all"; } render(true);
    },
    savepreset: () => { const w = Object.keys(draft.what); sheet("Save as preset", `<label class="f" style="margin-top:0"><span>Name</span><input class="in" id="pname" placeholder="Accounting computers"></label><p class="muted">Saves this choice for other jobs: ${w.map((k) => CONTENT[k].t).join(", ")}.</p>`, `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="dopreset">Save preset</button>`); },
    dopreset: () => { const t = $("#pname").value.trim(); if (!t) return $("#pname").focus(); const k = "p" + Date.now(), w = Object.keys(draft.what); S.presets[k] = { t, s: w.map((x) => CONTENT[x].t).join(", "), icon: "bookmark", what: w }; draft.preset = k; close(); render(true); toast("Preset saved"); },
    delpreset: () => { delete S.presets[draft.preset]; S.jobs.forEach((j) => { if (j.preset === draft.preset) j.preset = ""; }); draft.preset = ""; render(true); toast("Preset deleted. Jobs keep what they back up"); },
    what: (v) => { if (draft.preset && !(draft.preset === "all" && ["files", "cmd"].includes(v))) { const o = members(draft).map((d) => d.os); Object.keys(draft.what).forEach((k) => { if (o.length && !CONTENT[k].os.some((x) => o.includes(x))) delete draft.what[k]; }); draft.preset = ""; } if (draft.what[v]) delete draft.what[v]; else draft.what[v] = 1; render(true); }, guests: (v) => { draft.guests = v; render(true); }, guest: (v) => { toggle(draft.gsel, +v); render(true); },
    flip: (v) => { draft[v] = !draft[v]; render(true); }, pause: () => { draft.on = !draft.on; render(true); toast(draft.on ? "Enabled when you save" : "Disabled when you save"); },
    savejob: () => { const i = S.jobs.findIndex((x) => x.id === draft.id); if (i < 0) S.jobs.push(draft); else S.jobs[i] = draft; if (none()) setState("normal"); toast(isNew ? "Backup job created" : "Backup job saved"); S.tab = "jobs"; go("home"); },
    deljob: () => sheet(`Delete ${draft.name}?`, "<p>Scheduled backups stop. Existing restore points stay in their repositories and can still be restored.</p>", `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="reallydel">Delete job</button>`),
    reallydel: () => { S.jobs = S.jobs.filter((x) => x.id !== draft.id); toast("Backup job deleted"); S.tab = "jobs"; go("home"); },
    adddest: () => { nd = { type: "" }; destSheet(); }, dtype: (v) => { nd = { type: v }; destSheet(); }, dtest: () => { nd.name = $("#dname").value; nd.ok = true; destSheet(); },
    dsave: () => { const id = "d" + Date.now(); S.dests.push({ id, type: nd.type, name: $("#dname").value.trim() || DEST[nd.type].t, at: "Added just now", used: "" }); if (S.route === "editor") draft.dest.push(id); if (none()) setState("normal"); close(); toast("Backup repository added"); render(true); },
    testdest: (v) => { const d = dst(v); toast(down() && d.type === "pbs" ? `${d.name} doesn't answer on TCP 8007` : `${d.name} works: wrote, read and removed a test file`); },
  };
  const setState = (v) => { S.state = v; $("#state").value = v; };
  document.addEventListener("click", (e) => {
    if (e.target.classList.contains("scrim")) return close();
    const el = e.target.closest("[data-act]"); if (!el) return;
    if (el.tagName === "A") e.preventDefault();
    ACT[el.dataset.act]?.(el.dataset.v);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "q") { S.q = t.value; return render(true); }
    if (!draft || S.route !== "editor") return;
    if (t.dataset.k) { draft.keep[t.dataset.k] = Math.max(0, Math.min(999, Math.floor(+t.value || 0))); $("#prev").innerHTML = preview(draft); return; }
    if (t.dataset.f && t.closest("main")) { if (t.id === "name") draft.auto = !t.value.trim(); draft[t.dataset.f] = t.type === "number" ? Math.max(1, +t.value || 1) : t.value; if (t.id === "every" || t.id === "freq" || t.id === "unit") $("#prev").innerHTML = preview(draft); }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.ap && ap) { ap[t.dataset.ap] = t.dataset.ap === "snap" ? +t.value : t.value; if (t.dataset.ap === "src") { ap.snap = 0; ap.as = ""; } applySheet(); }
    else if (t.id === "state") { S.state = t.value; S.route === "editor" ? render(true) : go(S.route); }
    else if (t.id === "themes") document.documentElement.classList.toggle("dark", t.value === "dark" || (!t.value && matchMedia("(prefers-color-scheme: dark)").matches));
    else if (S.route === "editor" && t.closest("main") && (t.dataset.f || t.dataset.k)) render(true);
  });
  $("#reset").addEventListener("click", () => { S = fresh(); draft = null; setState("normal"); go("home"); });
  $("#state").value = S.state;
  document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
  render();
}
