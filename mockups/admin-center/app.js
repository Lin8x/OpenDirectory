// OpenDirectory Admin Center mockup. Plain JS, made-up data, nothing connects anywhere.
{
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n, extra = "") => `<i data-lucide="${n}" ${extra}></i>`;
const icons = () => { try { window.lucide && lucide.createIcons({ attrs: { class: "i" } }); } catch (e) { /* icons are optional */ } };

const SCREENS = [
  ["sign-in", "Sign-in page"], ["overview", "Overview"], ["endpoint", "Manage an endpoint"], ["tickets", "Tickets"], ["calendar", "Calendar"], ["user", "User details"], ["reports", "Reports"], ["notif", "Notifications"], ["billing", "Billing"], ["docs", "Documentation"], ["passwords", "Passwords"], ["orgs", "Organizations"], ["company", "Company page"], ["remote-rules", "Remote Access Rules"], ["learn", "Learn"], ["profile", "My profile"], ["endpoints", "Endpoints"], ["users", "Users"], ["helpdesk", "Help Desk chat"], ["audit", "Audit Log"], ["gpos", "Group Policy"], ["groups", "Security Groups"], ["ous", "OUs"], ["delegation", "Delegation"], ["scripts", "Script Library"], ["patches", "Patches"], ["enroll", "Enrollment"], ["mobile", "Mobile Devices"], ["recycle", "Recycle Bin"], ["password-policies", "Password Policies"], ["security", "Sign-in & security"], ["linked-devices", "Linked devices"],
  ["updates", "About and updates"], ["appearance", "Appearance"], ["app-icon", "App icon concepts"], ["backups", "Backup & Restore"], ["mobile-app", "Mobile app"], ["netsvc", "Network Services"], ["replication", "Replication & Failover"], ["replicas", "All replica servers"], ["domains", "Domains & naming"], ["iam", "Access Policies"], ["gpo", "Edit a GPO"], ["remote-access", "Remote access settings"], ["endpoint-notif", "Endpoint notifications"], ["endpoint-protection", "Endpoint protection"], ["features", "Features & server mode"],
];
const S = {
  route: "sign-in", state: "normal", theme: "light", role: "admin", etab: "overview", req: true, laps: false, agentVis: "visible", avisOverride: false, agentNotif: "all", notifOverride: false, blk: null, nstab: "dns", pcaps: null, pcapId: 3, pcapDef: 5, pcapMax: 60, sessMax: 120, rq: "", rf: "all", odvis: "hidden", odShow: false, rd: null, access: [],
  signin: { step: "password", tries: 0, wait: 0, keep: true, remember: true, setup: false, local: false },
  mfa: true, codesLeft: 8, codesShown: false,
  sessions: [
    { id: 1, what: "Firefox on Kubuntu", where: "192.168.1.42 · this browser", seen: "Now", remembered: true, current: true },
    { id: 2, what: "Safari on iPhone", where: "100.101.5.30 (Tailscale)", seen: "2 hours ago", remembered: true },
    { id: 3, what: "Edge on Windows 11", where: "192.168.1.77", seen: "Yesterday at 16:05", remembered: false },
  ],
  discovery: true,
  devices: [
    { id: 1, name: "Jordan's Pixel 9", type: "Android app", icon: "smartphone", conn: "LAN", seen: "Just now", status: "online" },
    { id: 2, name: "Jordan's iPad Air", type: "iPadOS app", icon: "tablet", conn: "VPN (Tailscale)", seen: "12 minutes ago", status: "online" },
    { id: 3, name: "HELPDESK-02", type: "Admin Center (Windows)", icon: "monitor", conn: "LAN", seen: "Yesterday at 17:40", status: "offline" },
    { id: 4, name: "ops-laptop", type: "od CLI (Linux)", icon: "terminal", conn: "Internet (od.contoso.example)", seen: "3 days ago", status: "offline" },,
    { id: 5, name: "Riley's iPhone 16", type: "iOS app", icon: "smartphone", conn: "LAN", seen: "3 minutes ago", status: "online" },
    { id: 6, name: "SERVICEDESK-01", type: "Admin Center (Windows)", icon: "monitor", conn: "LAN", seen: "Just now", status: "online" },
    { id: 7, name: "Jordan's MacBook Pro", type: "Admin Center (macOS)", icon: "laptop", conn: "VPN (Tailscale)", seen: "1 hour ago", status: "online" },
    { id: 8, name: "noc-wallboard", type: "Admin Center (Linux, kiosk)", icon: "monitor", conn: "LAN", seen: "Just now", status: "online" },
    { id: 9, name: "backup-runner", type: "od CLI (Linux)", icon: "terminal", conn: "LAN", seen: "Today 02:00", status: "offline" },
    { id: 10, name: "Casey's Galaxy S24", type: "Android app", icon: "smartphone", conn: "Internet (od.contoso.example)", seen: "Yesterday", status: "offline" },
    { id: 11, name: "Fabrikam IT laptop", type: "Admin Center (Windows)", icon: "monitor", conn: "VPN (WireGuard)", seen: "2 days ago", status: "offline" },
    { id: 12, name: "ci-pipeline", type: "od CLI (Linux)", icon: "terminal", conn: "Internet (od.contoso.example)", seen: "12 minutes ago", status: "online" },
    { id: 13, name: "Jordan's Galaxy Tab", type: "Android app", icon: "tablet", conn: "LAN", seen: "Last week", status: "offline" },
    { id: 14, name: "LAB-ADMIN", type: "Admin Center (Linux)", icon: "monitor", conn: "LAN", seen: "4 days ago", status: "offline" },
  ],
  upd: { status: "available", progress: 0, step: -1, fail: false, auto: true, interval: "daily", mode: "notify", channel: "stable" },
  plans: [
    { id: 1, name: "Nightly to the NAS", dest: "SMB share", host: "\\\\nas01.corp.contoso.example\\backups\\od", icon: "hard-drive", sched: "Every day at 02:00", keep: "7 daily, 4 weekly, 6 monthly", last: "Today at 02:00", lastOk: true, next: "Tonight at 02:00", size: "48.2 MB" },
    { id: 2, name: "Offsite to Backblaze B2", dest: "S3-compatible (Backblaze B2)", host: "s3.us-west-004.backblazeb2.com / contoso-od", icon: "cloud", sched: "Every 6 hours", keep: "Last 28", last: "Today at 06:00", lastOk: false, retry: "Retrying in 4 min (attempt 2 of 5)", next: "Today at 12:00", size: "48.1 MB" },
    { id: 3, name: "Weekly to Nextcloud", dest: "WebDAV (Nextcloud)", host: "https://cloud.contoso.example/remote.php/dav/files/od", icon: "folder", sched: "Sundays at 03:30", keep: "Last 12", last: "Sunday at 03:30", lastOk: true, next: "Sunday at 03:30", size: "47.9 MB" },
  ],
  history: [
    ["Today 06:00", "Offsite to Backblaze B2", "bad", "Failed: connection timed out after 30 s", "", ""],
    ["Today 02:00", "Nightly to the NAS", "good", "Succeeded", "48.2 MB", "11 s"],
    ["Today 00:00", "Offsite to Backblaze B2", "good", "Succeeded", "48.1 MB", "19 s"],
    ["Yesterday 18:00", "Offsite to Backblaze B2", "muted", "Skipped: nothing changed", "", ""],
    ["Yesterday 02:00", "Nightly to the NAS", "good", "Succeeded", "48.0 MB", "10 s"],
    ["Sunday 03:30", "Weekly to Nextcloud", "good", "Succeeded", "47.9 MB", "24 s"],
  ],
  phone: { screen: "lock", entry: "", mode: "pin", tries: 0, wait: 0, linkTab: "nearby", found: false },
};
S.theme = "system"; S.preset = "default"; S.round = "default"; S.density = "compact"; S.textSize = "default"; S.solid = false;
S.custom = { light: { accent: "#0e7c86", bg: "#eef6f7", panel: "#ffffff", sidebar: "#d6ebee", ink: "#0f2a2e", wall: "radial-gradient(900px 500px at 85% -10%, #9ee6e0, transparent 60%)" }, dark: { accent: "#3dd6c6", bg: "#0a1a1d", panel: "#11272b", sidebar: "#0d2124", ink: "#e3f4f3", wall: "radial-gradient(900px 500px at 85% -10%, #0f4f52, transparent 60%)" } };
S.saved = [];
// Every theme has a light and a dark palette; System, Light or Dark picks which one shows.
const PRESETS = [
  { id: "default", name: "Default", note: "macOS system colors" },
  { id: "aurora", name: "Aurora",
    light: { accent: "#6d4aff", bg: "#f4f2ff", panel: "#ffffff", sidebar: "#e6e0ff", ink: "#1b1438", wall: "radial-gradient(1000px 520px at 90% -10%, #b9f3e4, transparent 60%), radial-gradient(900px 600px at 10% 110%, #d9ccff, transparent 60%)" },
    dark: { accent: "#9d8bff", bg: "#0c0a1f", panel: "#16132e", sidebar: "#100d26", ink: "#ece9ff", wall: "radial-gradient(1000px 520px at 90% -10%, #0e5a52, transparent 60%), radial-gradient(900px 600px at 10% 110%, #3a1f8a, transparent 60%)" } },
  { id: "sunset", name: "Sunset",
    light: { accent: "#e5484d", bg: "#fff6f0", panel: "#ffffff", sidebar: "#ffe3d4", ink: "#2d1410", wall: "linear-gradient(160deg, #ffe0c2 0%, transparent 40%), radial-gradient(800px 500px at 100% 100%, #ffc9d6, transparent 60%)" },
    dark: { accent: "#ff7a59", bg: "#1a0d10", panel: "#26141a", sidebar: "#1f1014", ink: "#ffece6", wall: "linear-gradient(160deg, #5a2010 0%, transparent 45%), radial-gradient(800px 500px at 100% 100%, #5a1030, transparent 60%)" } },
  { id: "ocean", name: "Ocean",
    light: { accent: "#0a72d8", bg: "#eef5fc", panel: "#ffffff", sidebar: "#d8e8f8", ink: "#0b2137", wall: "radial-gradient(1100px 500px at 50% -20%, #bfe3ff, transparent 65%)" },
    dark: { accent: "#4ab3ff", bg: "#06121f", panel: "#0d1f33", sidebar: "#0a1828", ink: "#e2f0ff", wall: "radial-gradient(1100px 500px at 50% -20%, #0c3d6b, transparent 65%)" } },
  { id: "forest", name: "Forest",
    light: { accent: "#2f8a4f", bg: "#f1f6ef", panel: "#ffffff", sidebar: "#dcebd6", ink: "#13261a", wall: "radial-gradient(900px 500px at 0% 0%, #cfeac2, transparent 60%), radial-gradient(800px 400px at 100% 100%, #e8f3c9, transparent 60%)" },
    dark: { accent: "#5fd38a", bg: "#08140d", panel: "#102217", sidebar: "#0b1a11", ink: "#e1f5e7", wall: "radial-gradient(900px 500px at 0% 0%, #1b4a2a, transparent 60%), radial-gradient(800px 400px at 100% 100%, #2d3f12, transparent 60%)" } },
  { id: "rose", name: "Rose",
    light: { accent: "#d6336c", bg: "#fff3f7", panel: "#ffffff", sidebar: "#ffdbe7", ink: "#2e0f1c", wall: "radial-gradient(1000px 500px at 80% -10%, #ffd0e0, transparent 60%)" },
    dark: { accent: "#ff6b9d", bg: "#1a0a12", panel: "#28111d", sidebar: "#200d17", ink: "#ffe6ef", wall: "radial-gradient(1000px 500px at 80% -10%, #5c1636, transparent 60%)" } },
  { id: "citrus", name: "Citrus",
    light: { accent: "#c96a00", bg: "#fffbea", panel: "#ffffff", sidebar: "#fff0b8", ink: "#2b2105", wall: "radial-gradient(900px 500px at 100% 0%, #fff08a, transparent 60%), radial-gradient(700px 400px at 0% 100%, #d7f59a, transparent 60%)" },
    dark: { accent: "#ffc53d", bg: "#151204", panel: "#211c09", sidebar: "#1a1606", ink: "#fff6d6", wall: "radial-gradient(900px 500px at 100% 0%, #5a4a00, transparent 60%), radial-gradient(700px 400px at 0% 100%, #2f4a0a, transparent 60%)" } },
  { id: "graphite", name: "Graphite",
    light: { accent: "#3a3a40", bg: "#f2f2f3", panel: "#ffffff", sidebar: "#e4e4e7", ink: "#141416", wall: "" },
    dark: { accent: "#d4d4d8", bg: "#0e0e10", panel: "#18181b", sidebar: "#121214", ink: "#f4f4f5", wall: "" } },
  { id: "neon", name: "Neon",
    light: { accent: "#00a37a", bg: "#f3fbf8", panel: "#ffffff", sidebar: "#e2f6ef", ink: "#06231b", wall: "repeating-linear-gradient(135deg, rgb(0 163 122 / .05) 0 2px, transparent 2px 14px)" },
    dark: { accent: "#39ffb6", bg: "#030806", panel: "#0b1510", sidebar: "#06100b", ink: "#d8ffef", wall: "radial-gradient(900px 500px at 50% -10%, #063d2a, transparent 60%), repeating-linear-gradient(135deg, rgb(57 255 182 / .05) 0 1px, transparent 1px 14px)" } },
  { id: "contrast", name: "High contrast", contrast: true,
    light: { accent: "#0040dd", bg: "#ffffff", panel: "#ffffff", sidebar: "#ffffff", ink: "#000000", wall: "" },
    dark: { accent: "#7fb2ff", bg: "#000000", panel: "#000000", sidebar: "#000000", ink: "#ffffff", wall: "" } },
];
try { const t = JSON.parse(localStorage.getItem("od-mock-appearance") || "null"); if (t) { Object.assign(S, t); if (S.custom && S.custom.accent) S.custom = { light: { ...S.custom, wall: "" }, dark: { accent: S.custom.accent, bg: "#121214", panel: "#1c1c1f", sidebar: "#161618", ink: "#f4f4f5", wall: "" } }; S.saved = (S.saved || []).filter((x) => x.light); if (!PRESETS.some((x) => x.id === S.preset) && S.preset !== "custom" && !S.saved.some((x) => x.id === S.preset)) S.preset = "default"; } } catch (e) { /* no storage */ }
const saveLook = () => { try { localStorage.setItem("od-mock-appearance", JSON.stringify({ theme: S.theme, preset: S.preset, custom: S.custom, saved: S.saved, round: S.round, density: S.density, textSize: S.textSize, solid: S.solid })); } catch (e) { /* ignore */ } };
const viewerDark = () => document.documentElement.getAttribute("data-theme") === "dark" || (!document.documentElement.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
function lum(hex) { const c = hex.replace("#", "").match(/../g).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const isDark = () => S.theme === "dark" || (S.theme === "system" && viewerDark());
function activeLook() {
  if (S.preset === "custom") return { id: "custom", name: "Custom", ...S.custom };
  const sv = S.saved.find((x) => x.id === S.preset); if (sv) return sv;
  return PRESETS.find((x) => x.id === S.preset) || PRESETS[0];
}
const VARS = ["--accent", "--bg", "--panel", "--sidebar", "--ink", "--panel-2", "--line", "--ink-2", "--ink-3", "--accent-soft", "--fill", "--material", "--hairline", "--accent-ink", "--wall", "--card-bg"];
function applyLook() {
  const root = document.documentElement, L = activeLook(), dark = isDark();
  root.classList.toggle("dark", dark);
  VARS.forEach((v) => root.style.removeProperty(v));
  root.dataset.expressive = "";
  if (L.id !== "default") {
    const P = dark ? L.dark : L.light;
    const mix = (a, b, p) => `color-mix(in srgb, ${a} ${p}%, ${b})`;
    const set = (k, v) => root.style.setProperty(k, v);
    set("--accent", P.accent); set("--bg", P.bg); set("--panel", P.panel); set("--sidebar", mix(P.sidebar, "transparent", 88)); set("--ink", P.ink);
    set("--panel-2", mix(P.panel, P.ink, 94)); set("--line", L.contrast ? P.ink : mix(P.panel, P.ink, 86));
    set("--ink-2", mix(P.ink, P.panel, L.contrast ? 100 : 78)); set("--ink-3", mix(P.ink, P.panel, L.contrast ? 85 : 55));
    set("--accent-soft", mix(P.accent, P.panel, dark ? 22 : 13)); set("--fill", mix(P.ink, P.panel, dark ? 14 : 8));
    set("--material", mix(P.panel, "transparent", 92)); set("--hairline", L.contrast ? P.ink : mix(P.ink, "transparent", 12));
    set("--accent-ink", contrast(P.accent, "#ffffff") >= 3 ? "#ffffff" : "#000000");
    if (P.wall) { set("--wall", P.wall); set("--card-bg", mix(P.panel, "transparent", dark ? 86 : 90)); root.dataset.expressive = "1"; }
  }
  root.dataset.round = S.round; root.dataset.density = S.density; root.dataset.text = S.textSize; root.dataset.solid = S.solid ? "1" : "";
}
try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => S.theme === "system" && render()); } catch (e) { /* old browser */ }

/* ---------- helpers ---------- */
function qr(seed = 7, n = 29, px = 5) {
  let x = seed * 9301 + 49297, cells = "";
  const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
  const finder = (r, c) => [[0, 0], [0, n - 7], [n - 7, 0]].some(([a, b]) => r >= a && r < a + 7 && c >= b && c < b + 7);
  const fill = (r, c) => { for (const [a, b] of [[0, 0], [0, n - 7], [n - 7, 0]]) { if (r >= a && r < a + 7 && c >= b && c < b + 7) { const i = r - a, j = c - b; return i === 0 || i === 6 || j === 0 || j === 6 || (i > 1 && i < 5 && j > 1 && j < 5); } } return false; };
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const on = finder(r, c) ? fill(r, c) : (r === 6 || c === 6) ? (r + c) % 2 === 0 : rnd() > .52;
    if (on) cells += `M${c * px} ${r * px}h${px}v${px}h-${px}z`;
  }
  return `<span class="qr"><svg width="${n * px}" height="${n * px}" viewBox="0 0 ${n * px} ${n * px}" role="img" aria-label="QR code"><path d="${cells}" fill="#111"/></svg></span>`;
}
const sw = (id, on, label) => `<label class="sw ${on ? "on" : ""}" data-sw="${id}" tabindex="0" role="switch" aria-checked="${on}"><i></i><span>${label}</span></label>`;
const code = (label, v) => `${label ? `<p class="codelbl">${label}</p>` : ""}<div class="code"><span class="mono">${esc(v)}</span><button class="btn sm" data-copy="${esc(v)}">${ic("copy")}Copy</button></div>`;
const callout = (tone, title, body, icon) => `<div class="callout ${tone}">${ic(icon || { good: "circle-check", warn: "triangle-alert", bad: "octagon-alert", info: "info" }[tone])}<div>${title ? `<b>${title}</b>` : ""}${body}</div></div>`;
const card = (title, body, opts = {}) => `<section class="card"><header><div><h3>${title}</h3>${opts.sub ? `<p>${opts.sub}</p>` : ""}</div>${opts.act || ""}</header><div class="bd ${opts.flush ? "flush" : ""}">${body}</div></section>`;
function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.innerHTML = `${ic("circle-check")}<span>${esc(msg)}</span>`;
  ($("#frame") || document.body).appendChild(t); icons(); setTimeout(() => t.remove(), 3200);
}
// Redraws replace whole blocks of HTML. Without this, every click while a menu,
// sheet or side panel is open would replay its entrance animation and flicker.
// Anything that was already on screen before the redraw stays still.
const ANIM = ".scrim, .sheet, .sp-scrim, .spanel, .ntm, .menu2, .stabmenu, .sess";
function redraw(el, html) {
  const before = new Set([...el.querySelectorAll(ANIM)].map((x) => x.className.split(" ")[0]));
  el.innerHTML = html;
  if (before.size) el.querySelectorAll(ANIM).forEach((x) => { if (before.has(x.className.split(" ")[0])) x.style.animation = "none"; });
}
function sheet(html, wide) {
  redraw($("#layer"), `<div class="scrim" data-close><div class="sheet ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div></div>`);
  icons(); const f = $("#layer input, #layer button.pri"); f && f.focus();
}
const closeSheet = () => { $("#layer").innerHTML = ""; clearInterval(S._timer); };
const loading = () => `<div class="grid2">${[1, 2, 3, 4].map(() => card(`<span class="skel" style="width:140px;margin:0"></span>`, `<div class="skel" style="width:80%"></div><div class="skel" style="width:60%"></div><div class="skel" style="width:70%"></div>`)).join("")}</div>`;
const errorBox = (what) => card(`${ic("wifi-off")}Can't reach the Management Server`, `${callout("bad", "Couldn't load " + what, "The Management Server at 192.168.1.20:8443 didn't answer within 10 seconds. It reconnects on its own; nothing you change here is lost.")}<div class="row" style="margin-top:12px"><button class="btn" data-act="retry">${ic("refresh-cw")}Try again</button><button class="btn ghost" data-act="diag">Copy diagnostics</button></div>`);

/* ---------- shell ---------- */
const NAV = [
  ["", [["layout-dashboard", "My work", "overview"], ["building-2", "Organizations", "orgs"]]],
  ["Directory", [["users", "Users", "users"], ["users-round", "Security Groups", "groups"], ["folder-tree", "Organizational Units", "ous"], ["shield-half", "Delegation of Control", "delegation"], ["file-lock-2", "Access Policies", "iam"], ["at-sign", "Domains & naming", "domains"], ["key-round", "Password Policies", "password-policies"], ["trash-2", "Recycle Bin", "recycle"]]],
  ["Endpoints", [["monitor", "Endpoints", "endpoints"], ["smartphone", "Mobile Devices", "mobile"], ["circle-plus", "Enrollment", "enroll"], ["terminal", "Script Library", "scripts"], ["download", "Patch Management", "patches"]]],
  ["Service Desk", [["ticket", "Tickets", "tickets", true], ["calendar", "Calendar", "calendar"], ["life-buoy", "Help Desk chat", "helpdesk"], ["file-text", "Documentation", "docs", true], ["lock-keyhole", "Passwords", "passwords", true], ["chart-column", "Reports", "reports"], ["receipt", "Billing", "billing"]]],
  ["Policy", [["shield-check", "Group Policy", "gpos"], ["shield-half", "Remote Access Rules", "remote-rules", true]]],
  ["Monitoring", [["network", "Topology Map"], ["scroll-text", "Audit Log", "audit"], ["copy-plus", "Replication & Failover", "replication"]]],
  ["Administration", [["globe", "Network Services", "netsvc"], ["database-backup", "Backup & Restore", "backups"], ["link", "Linked Devices", "linked-devices", true], ["settings", "Settings", "updates"]]],
];
// One color per section, used for the icon tiles in the sidebar and in card headers.
const SEC_COLOR = { "": "#0a84ff", Directory: "#2f7bf6", Endpoints: "#5e5ce6", "Service Desk": "#f08a1d", Policy: "#24a148", Monitoring: "#a550dc", Administration: "#76767e" };
const SET_COLOR = { security: "#24a148", "linked-devices": "#2f7bf6", "remote-access": "#5e5ce6", "endpoint-notif": "#e5484d", "endpoint-protection": "#0f9f94", features: "#a550dc", appearance: "#e0439b", updates: "#76767e" };
function secColor(r) { const at = { endpoint: "endpoints", user: "users", company: "orgs", replicas: "replication", gpo: "gpos", kb: "docs" }[r] || r; const sec = NAV.find(([, items]) => items.some((x) => x[2] === at)); return SET_COLOR[r] || (sec ? SEC_COLOR[sec[0]] : SEC_COLOR[""]); }
function settingsTabs() {
  const t = [["server", "Server & connection"], ["security", "Sign-in & security"], ["linked-devices", "Linked devices"], ["remote-access", "Remote access"], ["endpoint-notif", "Endpoint notifications"], ["endpoint-protection", "Endpoint protection"], ["features", "Features"], ["appearance", "Appearance"], ["updates", "About and updates"]];
  return `<div class="ph"><div><h1>Settings</h1><p>How this Management Server is reached, who can sign in, which devices are linked, and how OpenDirectory stays up to date.</p></div></div>
  <div class="tabs" role="tablist">${t.map(([k, l]) => `<button role="tab" class="${S.route === k ? "on" : ""}" ${k === "server" ? `data-act="other"` : `data-go="${k}"`}>${l}</button>`).join("")}</div>`;
}

/* ---------- sign-in page ---------- */
function signinPage() {
  const s = S.signin;
  const brand = `<div style="display:flex;justify-content:center">${myIcon(64)}</div>`;
  let body;
  if (S.state === "loading") body = `<h1>Contoso IT</h1><p class="sub">Connecting to the Management Server…</p><div class="skel"></div><div class="skel"></div><div class="skel" style="width:60%"></div>`;
  else if (S.state === "error") body = `<h1>Contoso IT</h1><p class="sub">OpenDirectory Admin Center</p>${callout("bad", "Too many sign-in attempts from this address", "Sign-in is paused for this address for <b>4:12</b>. Endpoints and linked devices aren't affected. If this wasn't you, check the Audit Log after signing in.")}`;
  else if (S.state === "empty" || s.setup) body = setupStep();
  else if (s.local) body = `<h1>Welcome back, Jordan</h1><p class="sub">You opened the Admin Center on the server itself</p>${callout("good", "No password needed here", "This window runs on the Management Server host (local socket), so it opens without signing in. Other computers and phones still need a password and two-step code.", "shield-check")}<div style="margin-top:14px"><button class="btn pri" data-act="enter">Open the Admin Center</button></div>`;
  else if (s.step === "password") body = `<h1>Contoso IT</h1><p class="sub">Sign in to OpenDirectory Admin Center</p>
    <form data-form="pw"><label class="f"><span>User name</span><input class="in" value="jsmith" autocomplete="username"></label>
    <label class="f"><span>Password</span><input class="in" type="password" id="pw" autocomplete="current-password" placeholder="Any password works; try “wrong” to see errors"></label>
    ${s.wait ? callout("warn", "Wait " + s.wait + " seconds", "5 wrong passwords in a row. The wait doubles after each further miss, up to 15 minutes.") : s.tries ? callout("warn", "That password isn't right", `${5 - s.tries} ${5 - s.tries === 1 ? "try" : "tries"} left before a 30-second wait.`) : ""}
    ${sw("keep", s.keep, "Keep me signed in for 30 days")}
    <button class="btn pri" ${s.wait ? "disabled" : ""}>Sign in</button></form>
    <div class="row" style="justify-content:center;margin-top:12px"><button class="link" data-act="sso">Sign in with Microsoft Entra ID</button></div>`;
  else if (s.step === "totp") body = `<h1>Two-step sign-in</h1><p class="sub">Enter the 6-digit code from your authenticator app</p>
    <form data-form="totp"><div class="otp">${[0, 1, 2, 3, 4, 5].map((i) => `<input inputmode="numeric" maxlength="1" aria-label="Digit ${i + 1}" data-otp="${i}">`).join("")}</div>
    ${s.bad ? callout("warn", "That code didn't work", "Codes change every 30 seconds and each one works once. Check your phone's clock if this keeps happening.") : ""}
    ${sw("remember", s.remember, "Remember this browser for 30 days")}
    <button class="btn pri">Verify</button></form>
    <div class="row" style="justify-content:space-between;margin-top:12px"><button class="link" data-act="back">Back</button><button class="link" data-act="use-recovery">Use a recovery code instead</button></div>
    <p class="fine">Try 123456. Any other code shows the error.</p>`;
  else body = `<h1>Use a recovery code</h1><p class="sub">One of the 10 codes you saved when you turned on two-step sign-in</p>
    <form data-form="rec"><label class="f"><span>Recovery code</span><input class="in mono" placeholder="xxxx-xxxx-xx" autocomplete="one-time-code"></label>
    <p class="muted" style="font-size:12px">Each code works once. After signing in you can make a new set in Settings → Sign-in &amp; security.</p>
    <button class="btn pri">Sign in</button></form>
    <div class="row" style="margin-top:12px"><button class="link" data-act="back-totp">Use my authenticator app</button></div>`;
  return `<div class="signin" style="flex:1"><div class="box"><div class="card">${brand}${body}</div>
    <p class="fine">Need help? it-help@contoso.example · ext. 4100</p>
    <div class="row" style="justify-content:center;margin-top:8px">${sw("local", s.local, "<span class='muted' style='font-size:11px'>Mockup: opened on the server host</span>")}</div></div></div>`;
}
function setupStep() {
  return `<h1>Set up OpenDirectory</h1><p class="sub">First sign-in on this Management Server</p>
  <form data-form="setup"><label class="f"><span>One-time setup code</span><input class="in mono" placeholder="7HQK-2M9P" value="7HQK-2M9P"><small>Shown once in the server's log and on its console. Run <span class="mono">sudo opendirectory-server setup-code</span> on the host to see it again. It works once and expires in 24 hours.</small></label>
  <label class="f"><span>Your user name</span><input class="in" value="jsmith"></label>
  ${pwFields("setup")}
  <button class="btn pri">Create admin account</button></form>`;
}
function pwFields(k) {
  return `<label class="f"><span>Password</span><input class="in" type="password" data-pw="${k}" autocomplete="new-password"><small id="pwc-${k}">0 / 64 characters · 12 more needed</small></label>
  <div class="meter" style="margin-top:6px"><i id="pwm-${k}" style="width:0"></i></div>
  <label class="f"><span>Type it again</span><input class="in" type="password" data-pw2="${k}" autocomplete="new-password"><small id="pwx-${k}"></small></label>`;
}

/* ---------- security ---------- */
function securityPage() {
  if (S.state === "loading") return settingsTabs() + loading();
  if (S.state === "error") return settingsTabs() + errorBox("sign-in settings");
  const mfa = S.state === "empty" ? false : S.mfa;
  const sess = S.sessions.map((x) => `<tr><td><div style="font-weight:500">${esc(x.what)} ${x.current ? `<span class="pill acc">This browser</span>` : ""}</div><div class="muted" style="font-size:12px">${esc(x.where)} · ${x.seen}</div><div style="margin-top:3px">${x.remembered ? `<span class="pill">Remembered for 30 days</span>` : `<span class="muted" style="font-size:12px">Ends after 12 hours idle</span>`}</div></td><td class="num">${x.current ? "" : `<button class="btn sm" data-signout="${x.id}">Sign out</button>`}</td></tr>`).join("");
  return settingsTabs() + `<div class="grid2">
    <div class="stack">
    ${card(`${ic("key-round")}Your password`, `<dl class="rows"><dt>Last changed</dt><dd>14 October 2026</dd><dt>Rules</dt><dd>12 to 64 characters, not on the common-password list</dd></dl>
      <div class="row" style="margin-top:14px"><button class="btn" data-act="chpw">Change password</button></div>
      <p class="muted" style="font-size:12px;margin:10px 0 0">Changing it signs out every other browser and the od CLI. Linked devices keep working: they use their own device keys.</p>`)}
    ${card(`${ic("smartphone")}Two-step sign-in`, mfa ? `
      <div class="spread"><span class="pill good">${ic("shield-check")}On · authenticator app</span><span class="muted">Set up 2 September 2026</span></div>
      <dl class="rows" style="margin-top:14px"><dt>Recovery codes</dt><dd><b>${S.codesLeft} of 10</b> left ${S.codesLeft < 4 ? `<span class="warn">· make a new set soon</span>` : ""}</dd><dt>Remembered browsers</dt><dd>${S.sessions.filter((x) => x.remembered).length}</dd></dl>
      <div class="row" style="margin-top:14px"><button class="btn" data-act="codes">Show new recovery codes</button><button class="btn" data-act="forget">Forget remembered browsers</button><button class="btn dng" data-act="mfa-off">Turn off</button></div>`
      : `${callout("warn", "Two-step sign-in is off", "Anyone who learns your password can sign in from another computer. It takes a minute to set up with any authenticator app (Aegis, 2FAS, Google Authenticator, 1Password, Bitwarden).")}<div class="row" style="margin-top:12px"><button class="btn pri" data-act="mfa-on">Set up two-step sign-in</button></div>`,
      { sub: "A 6-digit code from an authenticator app, in addition to your password" })}
    ${card(`${ic("shield-check")}Sign-in policy`, `<label class="f"><span>Require two-step sign-in for</span><select class="in"><option>Domain Admins</option><option>Every admin role</option><option>Nobody (not recommended)</option></select><small>Admins without it are asked to set it up at their next sign-in.</small></label>
      <div style="margin-top:12px">${sw("slow", true, "Pause sign-in briefly for everyone during a broad password-spraying attack")}</div>
      <p class="muted" style="font-size:12px;margin:10px 0 0">Wrong passwords are limited per address (5, then a 30 s wait that doubles up to 15 minutes). Wrong device tokens have their own limit, so an attack can't lock out linked devices or endpoints.</p>`)}
    </div><div class="stack">
    ${card(`${ic("monitor")}Signed-in browsers`, `<table class="t"><thead><tr><th>Browser</th><th></th></tr></thead><tbody>${sess}</tbody></table>`,
      { flush: true, act: `<button class="btn sm" data-act="signout-all">Sign out other browsers</button>` })}
    ${card(`${ic("life-buoy")}Locked out?`, `<p class="ink2" style="margin:0 0 10px">On the Management Server host, an administrator can reset two-step sign-in for an account. The command is logged in the Audit Log.</p>${code("Linux or macOS host", "sudo opendirectory-server reset-2fa --user jsmith")}<div style="height:8px"></div>${code("Docker", "docker exec -it opendirectory opendirectory-server reset-2fa --user jsmith")}<p class="muted" style="font-size:12px;margin:10px 0 0">Steps for every platform are in docs/self-hosting.md.</p>`)}
    </div></div>`;
}
function mfaSetupSheet(step = 1) {
  if (step === 1) return sheet(`<header><h2>Set up two-step sign-in</h2><p>Step 1 of 3 · Scan this with your authenticator app</p></header>
    <div class="bd"><div class="row" style="gap:20px;align-items:flex-start;flex-wrap:wrap">${qr(11, 29, 5)}
    <div style="flex:1;min-width:200px"><p class="ink2" style="margin-top:0">Can't scan it? Type this key into the app instead:</p>${code("", "JBSW Y3DP EHPK 3PXP 4KQR 7ZTA")}
    <p class="muted" style="font-size:12px">Account: jsmith@corp.contoso.example<br>Type: time-based (TOTP), 6 digits, every 30 seconds</p></div></div></div>
    <footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="mfa-2">Next</button></footer>`);
  if (step === 2) return sheet(`<header><h2>Set up two-step sign-in</h2><p>Step 2 of 3 · Enter the code your app shows now</p></header>
    <div class="bd"><div class="otp">${[0, 1, 2, 3, 4, 5].map((i) => `<input inputmode="numeric" maxlength="1" aria-label="Digit ${i + 1}" data-otp="${i}">`).join("")}</div><p class="cap" style="margin-top:10px">Any 6 digits work in the mockup.</p></div>
    <footer><button class="btn" data-act="mfa-on">Back</button><button class="btn pri" data-act="mfa-3">Verify</button></footer>`);
  return codesSheet(true);
}
function codesSheet(fresh) {
  const codes = ["k7dq-29fm-xa", "p3vn-84re-2c", "w9tj-17hs-mb", "c2lx-63ug-9e", "r8bz-40kd-yq", "f5ns-92wa-3p", "h1ym-58ct-vk", "t6ge-31pz-8n", "q4ad-75jw-xr", "m0us-26fh-4d"];
  return sheet(`<header><h2>${fresh ? "Save your recovery codes" : "New recovery codes"}</h2><p>${fresh ? "Step 3 of 3 · " : ""}If you lose your phone, each code signs you in once. Keep them somewhere safe, like a password manager.</p></header>
  <div class="bd"><div class="codes">${codes.map((c) => `<span>${c}</span>`).join("")}</div>
  ${fresh ? "" : callout("warn", "Your old codes stopped working", "Only the 10 codes above work now.")}
  <div class="row" style="margin-top:12px"><button class="btn" data-copy="${codes.join("\n")}">${ic("copy")}Copy all</button></div></div>
  <footer><button class="btn pri" data-act="codes-done">I saved them</button></footer>`);
}

/* ---------- linked devices ---------- */
function devicesPage() {
  if (S.state === "loading") return settingsTabs() + loading();
  if (S.state === "error") return settingsTabs() + errorBox("linked devices");
  const list = S.state === "empty" ? [] : S.devices;
  const rows = list.map((d) => `<tr><td><div class="row" style="flex-wrap:nowrap">${ic(d.icon)}<div><div style="font-weight:500">${esc(d.name)}</div><div class="muted" style="font-size:12px">${esc(d.type)}</div></div></div></td>
    <td>${esc(d.conn)}</td><td class="num muted">${d.seen}</td><td>${d.status === "online" ? `<span class="pill good">Online</span>` : `<span class="pill">Offline</span>`}</td>
    <td class="num"><div class="row end" style="flex-wrap:nowrap"><button class="btn sm" data-test="${d.id}">Test connection</button><button class="btn sm" data-rename="${d.id}" aria-label="Rename">${ic("pencil")}</button><button class="btn sm dng" data-revoke="${d.id}">Revoke</button></div></td></tr>`).join("");
  return settingsTabs() + `<div class="stack">
  ${card(`${ic("link")}Linked devices`, list.length ? `<div class="mbar">${sbox("Search linked devices")}</div><table class="t"><thead><tr><th>Device</th><th>Connection</th><th class="num">Last seen</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
    : `<div class="empty"><div class="ei">${ic("smartphone")}</div><h4>No linked devices yet</h4><p>Link the OpenDirectory app on your phone or tablet, another Admin Center, or the od CLI.<br>Each device gets its own key, so you can revoke one without touching the others.</p><button class="btn pri" data-act="link">${ic("plus")}Link a device</button></div>`,
    { flush: true, sub: "Phones, tablets, other Admin Centers and od CLI installs that talk to this Management Server with their own device key", act: `<div class="row">${list.length ? `<button class="btn sm dng" data-act="revoke-all">Revoke all</button>` : ""}<button class="btn sm pri" data-act="link">${ic("plus")}Link a device</button></div>` })}
  <div class="grid2">
  ${card(`${ic("radar")}Find nearby`, `${sw("disc", S.discovery, "Announce this server on the local network so the app can find it")}
    <p class="muted" style="font-size:12px;margin:10px 0 0">Uses mDNS/DNS-SD (Bonjour) as <span class="mono">_opendirectory._tcp.local</span>. The announcement carries the version, friendly name, private addresses and certificate fingerprint, never a secret. Firewall: allow UDP 5353 and TCP 8443 on the LAN.</p>`)}
  ${card(`${ic("list-checks")}How to link`, `<ol class="ink2" style="margin:0;padding-left:18px;line-height:1.8"><li>Open the OpenDirectory app → Settings → Link a server</li><li>Choose Find nearby, Scan QR code or Type it in</li><li>Check the 6-digit match code is the same on both screens</li><li>Tap Test connection, and you're done</li></ol>`)}
  </div></div>`;
}
function linkSheet(tab = "qr") {
  S._linkTab = tab;
  const tabs = [["qr", "Scan QR code", "qr-code"], ["nearby", "Find nearby", "radar"], ["type", "Type it in", "keyboard"]];
  let b = "";
  if (tab === "qr") b = S._noAddr ? callout("warn", "Can't show a QR code", "No secure address is reachable: this server only listens on 127.0.0.1. Turn on LAN access in Server &amp; connection, or set up a domain with a reverse proxy.") + `<div class="row" style="margin-top:10px"><button class="btn sm" data-act="addr-fix">Mockup: fix it</button></div>`
    : `<div class="row" style="gap:22px;align-items:flex-start">${qr(23, 33, 5)}<div style="flex:1;min-width:200px">
      <p class="ink2" style="margin-top:0">In the OpenDirectory app, tap <b>Link a server → Scan QR code</b>.</p>
      <dl class="rows" style="font-size:12px"><dt>Pairing code</dt><dd>Works once · expires in <b id="cd">9:42</b></dd><dt>Addresses</dt><dd>192.168.1.20:8443 (LAN)<br>100.101.5.12:8443 (Tailscale)<br>od.contoso.example (domain)</dd><dt>Certificate</dt><dd class="mono" style="font-size:11px">SHA-256 4F:9A:…:C1:07</dd></dl>
      <button class="btn sm" data-act="addr-err" style="margin-top:8px">Mockup: no secure address</button></div></div>`;
  if (tab === "nearby") b = S._req ? `<p class="ink2" style="margin-top:0"><b>Avery's Pixel 9</b> (Android app, 192.168.1.58) wants to link to this server.</p>
      <p class="muted" style="font-size:12px">Check that the phone shows the same match code. A different code means something is in the middle: choose Not this one.</p>
      <div class="match">482 913</div><p class="cap">Request expires in 4:51</p>`
    : `<div class="empty" style="padding:22px 10px"><div class="ei"><span class="spin"></span></div><h4>Waiting for a device…</h4><p>On the phone, tap <b>Link a server → Find nearby</b> and pick <b>DC01 · corp.contoso.example</b>.</p><button class="btn sm" data-act="req">Mockup: a phone asks to link</button></div>`;
  if (tab === "type") b = `<p class="ink2" style="margin-top:0">In the app, tap <b>Link a server → Type it in</b> and enter these. Spaces and colons in the fingerprint are optional.</p>
      ${code("Address (any host and port)", "https://192.168.1.20:8443")}<div style="height:8px"></div>${code("Pairing code (works once, 10 minutes)", "QX7-4MD-92K")}<div style="height:8px"></div>${code("Certificate fingerprint (optional)", "4F9A 61D2 0B7E 33C8 A51F 9E04 77B2 D6C1 0E58 2A93 F1C4 8B60 5D17 E2A9 3C6F C107")}`;
  sheet(`<header><h2>Link a device</h2><p>Every way ends in the same pinned, encrypted connection (TLS 1.3, X25519MLKEM768).</p></header>
  <div class="bd"><div class="tabs">${tabs.map(([k, l, i]) => `<button class="${tab === k ? "on" : ""}" data-ltab="${k}">${l}</button>`).join("")}</div>${b}</div>
  <footer>${tab === "nearby" && S._req ? `<button class="btn" data-act="req-no">Not this one</button><button class="btn pri" data-act="req-yes">Connect</button>` : `<button class="btn" data-close>Done</button>`}</footer>`, true);
  if (tab === "qr" && !S._noAddr) { let s = 582; clearInterval(S._timer); S._timer = setInterval(() => { s--; const e = $("#cd"); if (!e) return clearInterval(S._timer); e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 1000); }
}
function testSheet(d) {
  const steps = [["Address answers", `${d.conn === "LAN" ? "192.168.1.58" : "100.101.5.30"} reachable in 4 ms`], ["TLS 1.3 handshake", "X25519MLKEM768 hybrid key exchange"], ["Certificate matches the pinned fingerprint", "SHA-256 4F:9A:…:C1:07"], ["Device key accepted", "Key #" + (1040 + d.id) + ", linked 2 September 2026"], ["Round trip", "18 ms · push channel open"]];
  const fail = d.status === "offline";
  sheet(`<header><h2>Test connection: ${esc(d.name)}</h2><p>Checks each step from this server to the device.</p></header><div class="bd"><ul class="steps" id="tsteps">${steps.map(([a]) => `<li><span class="ic"></span><div><div>${a}</div><div class="muted" style="font-size:12px"></div></div></li>`).join("")}</ul><div id="tres"></div></div><footer><button class="btn" data-close>Close</button></footer>`);
  let i = 0; clearInterval(S._timer);
  const lis = [...document.querySelectorAll("#tsteps li")];
  const tick = () => {
    if (i > 0) { const li = lis[i - 1]; const bad = fail && i === 1; li.className = bad ? "fail" : "ok"; li.querySelector(".ic").innerHTML = bad ? "✕" : "✓"; li.querySelector(".muted").textContent = bad ? "No answer from the device's last address after 10 s" : steps[i - 1][1];
      if (bad) { clearInterval(S._timer); $("#tres").innerHTML = callout("warn", "The device isn't reachable right now", "It was last seen " + d.seen.toLowerCase() + ". It's probably off or away from the network. It reconnects by itself, and anything queued is sent then."); icons(); return; } }
    if (i < lis.length) { lis[i].className = "run"; lis[i].querySelector(".ic").innerHTML = `<span class="spin"></span>`; i++; }
    else { clearInterval(S._timer); $("#tres").innerHTML = callout("good", "Everything works", ""); icons(); }
  };
  tick(); S._timer = setInterval(tick, 550);
}

/* ---------- about and updates ---------- */
function updatesPage() {
  if (S.state === "loading") return settingsTabs() + loading();
  if (S.state === "error") return settingsTabs() + card(`${ic("refresh-cw")}About and updates`, `${callout("warn", "Couldn't check for updates", "GitHub didn't answer (connection timed out). OpenDirectory tries again in about an hour. Your version keeps working.")}<div class="row" style="margin-top:12px"><button class="btn" data-act="retry">Check again</button></div>`);
  const u = S.upd, avail = S.state !== "empty" && u.status === "available";
  const steps = ["Downloading 0.18.0 (31.4 MB)", "Checking the signature against the official key", "Backing up the directory", "Installing", "Restarting the Admin Center"];
  const prog = u.step >= 0 ? `<ul class="steps">${steps.map((s, i) => { const st = u.fail && i === 1 ? "fail" : i < u.step ? "ok" : i === u.step ? "run" : ""; return `<li class="${st}"><span class="ic">${st === "ok" ? "✓" : st === "fail" ? "✕" : st === "run" ? `<span class="spin"></span>` : ""}</span><div>${s}${i === 0 && u.step === 0 ? `<div class="meter" style="width:220px;margin-top:5px"><i style="width:${u.progress}%"></i></div>` : ""}</div></li>`; }).join("")}</ul>
    ${u.fail ? callout("bad", "The update wasn't installed", "The download's signature didn't match the official OpenDirectory key, so it was deleted. Nothing changed. This can mean a damaged download or a tampered file; try again later, or download it yourself and check it with docs/verify.md.") + `<div class="row" style="margin-top:10px"><button class="btn" data-act="upd-reset">OK</button></div>` : ""}` : "";
  return settingsTabs() + `<div class="grid2"><div class="stack">
  ${card(`${ic("info")}OpenDirectory Admin Center`, `<dl class="rows"><dt>Version</dt><dd>0.17.0 (a0d8448) · stable</dd><dt>Installed with</dt><dd>.deb package from the OpenDirectory APT repository</dd><dt>Status</dt><dd>${avail ? `<span class="acc">Update available: 0.18.0</span>` : `<span class="good">Up to date</span>`}</dd><dt>Last checked</dt><dd>Today at 09:14 · next check tomorrow around 09:30</dd></dl>
    <div class="row" style="margin-top:14px">${avail && u.step < 0 ? `<button class="btn pri" data-act="upd-now">${ic("download")}Update now to 0.18.0</button><button class="btn" data-act="upd-fail">Mockup: bad signature</button>` : u.step < 0 ? `<button class="btn" data-act="check">${ic("refresh-cw")}Check for updates</button>` : ""}<button class="btn ghost" data-act="diag">Copy diagnostics</button></div>
    ${prog ? `<div style="margin-top:14px">${prog}</div>` : ""}
    <p class="muted" style="font-size:12px;margin:12px 0 0">The update goes through APT, so your system asks for your password (PolicyKit). A backup is taken first, and a failed install rolls back.</p>`)}
  ${avail ? card(`${ic("file-text")}What's new in 0.18.0`, `<div class="notes"><h5>New</h5><ul><li>Link phones and other Admin Centers by QR code, Find nearby or typed address</li><li>Recovery codes for two-step sign-in</li><li>Backup history with dry-run restores</li></ul><h5>Fixed</h5><ul><li>LDAP servers can be found by name, IP or host:port</li><li>Android launcher icon shows the real logo</li></ul></div><p class="muted" style="font-size:12px;margin:8px 0 0">Released 5 December 2026 · <a class="acc" href="https://github.com/Lin8x/OpenDirectory/releases">Full release notes on GitHub</a></p>`) : ""}
  ${card(`${ic("calendar-clock")}Automatic updates`, `${sw("auto", u.auto, "Check for updates automatically")}
    <div class="grid3" style="margin-top:14px;grid-template-columns:repeat(3,minmax(0,1fr))"><label class="f"><span>How often</span><select class="in" ${u.auto ? "" : "disabled"}><option>Every day</option><option>Every week</option><option>Only when I click Check</option></select></label>
    <label class="f"><span>When one is found</span><select class="in"><option>Tell me</option><option>Download it, then ask before installing</option></select></label>
    <label class="f"><span>Channel</span><select class="in"><option>Stable</option><option>Beta (pre-releases)</option></select></label></div>
    <p class="muted" style="font-size:12px;margin:10px 0 0">Checks happen once a day at a random minute, and when the app opens if the last check was over a day ago.</p>`)}
  </div><div class="stack">
  ${card(`${ic("badge-check")}Verification`, `${callout("good", "Matches the official OpenDirectory key", "This copy's package signature and the update channel both check out.", "shield-check")}
    <dl class="rows" style="margin-top:14px;font-size:12px"><dt>Release key</dt><dd>OpenDirectory Releases (Ed25519)</dd><dt>Fingerprint</dt><dd class="mono sel" style="font-size:11px">7C2E 91A4 D03F 5B88 E6C1<br>4A70 B92D 1F35 C8E0 6A4B</dd><dt>Update key</dt><dd class="mono" style="font-size:11px">minisign RWS3…kQ9 (Tauri updater)</dd><dt>Last verified</dt><dd>Today at 09:14 (SHA256SUMS.asc)</dd><dt>OS signing</dt><dd><span class="warn">Not code-signed by Apple or Microsoft yet</span></dd></dl>
    <p class="muted" style="font-size:12px;margin:10px 0 0">Check a download yourself: <span class="mono">gpg --verify SHA256SUMS.asc &amp;&amp; sha256sum -c SHA256SUMS</span>. Steps for every platform are in docs/verify.md.</p>`)}
  ${card(`${ic("server")}Management Server`, `<dl class="rows"><dt>Version</dt><dd>0.17.0</dd><dt>Runs as</dt><dd>Docker container (ghcr.io/lin8x/opendirectory)</dd><dt>Status</dt><dd><span class="acc">0.18.0 available</span></dd></dl><div class="row" style="margin-top:12px"><button class="btn" data-act="srv-upd">Update the server</button></div><p class="muted" style="font-size:12px;margin:10px 0 0">Pulls the signed image (cosign), backs up the data volume, restarts, and rolls back if the health check fails.</p>`)}
  ${card(`${ic("monitor")}Endpoint Agent updates`, `<dl class="rows"><dt>Rollout ring</dt><dd>Pilot OUs first (IT, Lab), then all endpoints after 3 days</dd><dt>On 0.17.0</dt><dd>212 of 214 endpoints</dd></dl>`)}
  </div></div>`;
}

/* ---------- app icon ----------
   The drawings come from design/icons/concepts (icons.js is built from them by
   scripts/icons.sh). The App icon concepts page only exists in this mockup, for
   picking one; Settings > Appearance > App icon is the real setting. */
const OD_IC = window.OD_ICONS || { shape: "", icons: [] };
S.icon = { sel: 1, pick: 1, liked: [], variant: "default", os: "windows" };
try { const t = JSON.parse(localStorage.getItem("od-mock-icons-2") || "null"); if (t) Object.assign(S.icon, t); if (!ICON_VARIANTS.some(([k]) => k === S.icon.variant)) S.icon.variant = "default"; } catch (e) { /* no storage */ }
const saveIcon = () => { try { localStorage.setItem("od-mock-icons-2", JSON.stringify(S.icon)); } catch (e) { /* ignore */ } };
const iconNo = (n) => OD_IC.icons.find((x) => x.n === n) || OD_IC.icons[0];
const curIcon = () => iconNo(S.icon.pick || 1);
const ICON_VARIANTS = OD_IC.variants || [];
// Draws one icon as an <img>, with the same code that exports the real ones. At 32 px and below it uses the simpler small layer.
// full: square to the edges, for platforms that cut the shape themselves. mono: one color, no background.
const iconCache = {};
function iconSrc(I, { v = "default", small = false, full = false, mono = "" } = {}) {
  const key = [I.id, v, small, full, mono].join();
  return (iconCache[key] ||= "data:image/svg+xml," + encodeURIComponent(OD_IC.compose(I, OD_IC.shape, ICON_VARIANTS, { v, small, full, mono })));
}
const appIcon = (I, px, o = {}) => `<img class="appicon ${o.mono || o.full ? "flat" : ""}" src="${iconSrc(I, { ...o, small: o.small ?? px <= 32 })}" width="${px}" height="${px}" alt="${o.alt || ""}" draggable="false">`;
const myIcon = (px) => (OD_IC.icons.length ? appIcon(curIcon(), px, { v: S.icon.variant }) : "");

function iconConceptsPage() {
  if (S.state === "loading") return loading();
  if (S.state === "error" || !OD_IC.icons.length) return errorBox("icons");
  const X = S.icon, I = iconNo(X.sel), liked = X.liked.includes(I.n);
  const tiles = OD_IC.icons.map((c) => `<button class="icpt ${c.n === I.n ? "on" : ""}" data-ic="sel" data-n="${c.n}" aria-pressed="${c.n === I.n}">${appIcon(c, 104)}<span class="tn">${c.n}. ${c.name}</span><span class="muted">${X.pick === c.n ? "Your pick" : X.liked.includes(c.n) ? "Liked" : "&nbsp;"}</span></button>`).join("");
  const sizes = [["Light", "#f5f5f7", "#1d1d1f"], ["Dark", "#1c1c1f", "#f5f5f7"], ["Color", "linear-gradient(120deg,#3f7bd9,#a64fc4 60%,#f0885a)", "#fff"]].map(([n, bg, ink]) => `<div class="icrow" style="background:${bg};color:${ink}"><span class="lbl2">${n}</span>${[16, 24, 32, 48, 64, 128].map((p) => `<span class="icsz">${appIcon(I, p)}<small>${p}</small></span>`).join("")}</div>`).join("");
  const wall = "linear-gradient(135deg,#8fb7e8,#c3a6e0)";
  const spot = (label, body, bg = wall) => `<figure class="icspot"><div style="background:${bg}">${body}</div><figcaption>${label}</figcaption></figure>`;
  const crop = (o, r, px = 64) => `<span class="iccrop" style="border-radius:${r};width:${px}px;height:${px}px">${appIcon(I, px, { full: true, ...o })}</span>`;
  const spots = [
    spot("macOS Dock", `<span class="icdock">${appIcon(I, 60)}</span>`),
    spot("Windows and Linux taskbar", `<span class="icbar">${appIcon(I, 24)}${appIcon(I, 32)}</span>`),
    spot("iPhone: light, dark", crop({}, "23%", 58) + crop({ v: "dark" }, "23%", 58)),
    spot("iPhone: tinted", `<span class="iccrop" style="border-radius:23%;width:58px;height:58px;background:linear-gradient(#3a3d46,#15161a)">${appIcon(I, 58, { mono: "#8fc4ff" })}</span>`),
    spot("Android: round", crop({}, "50%")),
    spot("Android: themed", `<span class="iccrop" style="border-radius:50%;width:64px;height:64px;background:#d6e3ff">${appIcon(I, 64, { mono: "#1b3f7a" })}</span>`),
    spot("Browser tab", `<span class="ictab">${appIcon(I, 16)}<span>Contoso IT</span></span>`, "#dfe1e6"),
    spot("One color, for trays", appIcon(I, 32, { mono: "#1d1d1f", small: false }) + appIcon(I, 18, { mono: "#1d1d1f", small: false }), "#f5f5f7"),
  ].join("");
  return `<div class="ph"><div><h1>App icon concepts</h1><p>${OD_IC.icons.length} original ideas to choose from. Dan picked 1, Directory tree, on 23 December 2026, and the real apps now use it. This page is only in the mockup.</p></div></div>
  <div class="stack">
  <div class="icgrid">${tiles}</div>
  <section class="card" id="icdetail"><div class="bd"><div class="ichero">${appIcon(I, 176)}<div><h2>${I.n}. ${I.name}</h2><p>${I.idea}</p>
    <div class="row"><button class="btn pri" data-ic="pick">${X.pick === I.n ? ic("check") + "This is your pick" : "Pick this one"}</button><button class="btn" data-ic="like" aria-pressed="${liked}">${ic("heart")}${liked ? "Liked" : "Like it"}</button><button class="btn" data-ic="copy">${ic("copy")}Copy my choices</button></div>
    <p class="muted" style="font-size:12px">The mockup uses your pick on its sign-in page, phone lock screen and <button class="link" data-go="appearance">Appearance settings</button>. To tell Claude, reply in the thread with the number, such as "4, but in blue".</p></div></div></div></section>
  ${card("At real sizes", `<div class="icrows">${sizes}</div>`, { sub: "At 32 px and below, a simpler drawing replaces the detailed one." })}
  ${card("On each platform", `<div class="icspots">${spots}</div>`)}
  ${card("The other versions people could choose", `<div class="icvars">${ICON_VARIANTS.map(([k, l]) => `<span>${appIcon(I, 72, { v: k })}<small>${l}</small></span>`).join("")}</div>`, { sub: "Made from the same drawing, for Settings › Appearance › App icon." })}
  </div>`;
}
const ICON_OS = [
  ["windows", "Windows", "Changes the window and taskbar icon while OpenDirectory is open.", "Windows can't switch the Start menu tile or a pinned shortcut, so those keep the default icon."],
  ["macos", "macOS", "Changes the Dock icon while OpenDirectory is open.", "Finder and the closed app in the Dock keep the default icon."],
  ["linux", "Linux", "Changes the window and taskbar icon on X11.", "On Wayland the desktop always shows the installed icon, so it can't be switched there."],
  ["ios", "iPhone and iPad", "Changes the Home Screen icon. iOS shows a short message to confirm it.", ""],
  ["android", "Android", "Changes the icon on the home screen and in the app list. Android may close the app while it switches.", "Some launchers remove the home screen shortcut when the icon changes. Add it again from the app list."],
  ["web", "Browser", "Changes the browser tab icon.", "A web app you installed keeps the icon it was installed with."],
];
function appIconCard() {
  if (!OD_IC.icons.length) return "";
  const X = S.icon, I = curIcon(), os = ICON_OS.find(([k]) => k === X.os) || ICON_OS[0];
  return card(`${ic("app-window")}App icon`, `<div class="icvars pick" role="group" aria-label="App icon">${ICON_VARIANTS.map(([k, l]) => `<button class="${X.variant === k ? "on" : ""}" data-ic="var" data-v="${k}" aria-pressed="${X.variant === k}">${appIcon(I, 64, { v: k })}<small>${l}</small></button>`).join("")}</div>
    <div class="tabs" style="margin:16px 0 8px">${ICON_OS.map(([k, l]) => `<button class="${os[0] === k ? "on" : ""}" data-ic="os" data-v="${k}">${l}</button>`).join("")}</div>
    <p style="margin:0">${os[2]}</p>${os[3] ? `<p class="muted" style="margin:4px 0 0">${os[3]}</p>` : ""}`,
    { sub: "Only changes the icon on this device. The app shows the note for the system it runs on.", act: `<button class="btn sm" data-go="app-icon" title="Only in this mockup">Icon concepts</button>` });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ic]"); if (!b) return;
  e.stopPropagation();
  const X = S.icon, k = b.dataset.ic;
  if (k === "sel") X.sel = +b.dataset.n;
  else if (k === "pick") X.pick = X.pick === X.sel ? null : X.sel;
  else if (k === "like") X.liked = X.liked.includes(X.sel) ? X.liked.filter((n) => n !== X.sel) : [...X.liked, X.sel].sort((a, c) => a - c);
  else if (k === "var") X.variant = b.dataset.v;
  else if (k === "os") X.os = b.dataset.v;
  else if (k === "copy") {
    const nm = (n) => `${n} (${iconNo(n).name})`;
    const text = [X.pick ? `App icon pick: ${nm(X.pick)}.` : "", X.liked.length ? `Also like: ${X.liked.map(nm).join(", ")}.` : ""].filter(Boolean).join(" ");
    if (!text) { toast("Pick or like an icon first."); return; }
    try { navigator.clipboard.writeText(text).then(() => toast("Copied. Paste it in the thread."), () => toast(text)); } catch (err) { toast(text); }
    return;
  }
  saveIcon(); render();
  if (k === "sel") { const d = $("#icdetail"), m = $("#main"); if (d && m && d.getBoundingClientRect().top > m.getBoundingClientRect().bottom - 160) d.scrollIntoView({ block: "center" }); }
}, true);

/* ---------- appearance ---------- */
function miniUI(P) {
  return `<span style="display:grid;grid-template-columns:28% 1fr;height:100%;background:${P.bg};${P.wall ? `background-image:${P.wall};` : ""}"><span style="background:${P.sidebar}"></span><span style="padding:7px"><span style="display:block;height:20px;border-radius:5px;background:${P.panel};box-shadow:0 0 0 .5px rgb(0 0 0 / .14)"></span><span style="display:block;width:46%;height:7px;border-radius:4px;background:${P.accent};margin-top:6px"></span><span style="display:block;width:70%;height:4px;border-radius:3px;background:${P.ink};opacity:.55;margin-top:5px"></span></span></span>`;
}
function swatch(L) {
  const lp = L.id === "default" ? { bg: "#f5f5f7", panel: "#ffffff", sidebar: "#ececf0", accent: "#007aff", ink: "#1d1d1f" } : L.light;
  const dp = L.id === "default" ? { bg: "#161618", panel: "#1f1f22", sidebar: "#28282c", accent: "#0a84ff", ink: "#f5f5f7" } : L.dark;
  return `<span class="halves"><span>${miniUI(lp)}</span><span>${miniUI(dp)}</span></span>`;
}
function appearancePage() {
  if (S.state === "loading") return settingsTabs() + loading();
  if (S.state === "error") return settingsTabs() + errorBox("appearance");
  const all = [...PRESETS, ...(S.state === "empty" ? [] : S.saved)];
  const dark = isDark(), mode = dark ? "dark" : "light";
  const tiles = all.map((L) => `<button class="theme-tile ${S.preset === L.id ? "on" : ""}" data-preset="${L.id}" aria-pressed="${S.preset === L.id}"><span class="sw-prev">${swatch(L)}</span><span class="tn">${esc(L.name)}</span><span class="muted" style="font-size:11px">${L.id === "default" ? L.note : L.contrast ? "WCAG AAA text" : L.saved ? "Your theme" : "Light and dark"}</span></button>`).join("")
    + `<button class="theme-tile ${S.preset === "custom" ? "on" : ""}" data-preset="custom"><span class="sw-prev">${swatch({ id: "c", ...S.custom })}</span><span class="tn">Custom</span><span class="muted" style="font-size:11px">Edit below</span></button>`;
  const cm = S.cmode || mode, c = S.custom[cm];
  const field = (k, l) => `<label class="f"><span>${l}</span><span class="row" style="flex-wrap:nowrap"><input type="color" value="${c[k]}" data-cc="${k}" aria-label="${l}" style="width:40px;height:30px;border:1px solid var(--line);border-radius:7px;background:none;padding:2px;cursor:pointer"><input class="in mono" value="${c[k]}" data-ch="${k}" maxlength="7" aria-label="${l} hex"></span></label>`;
  const ratio = contrast(c.ink, c.bg), aratio = contrast(c.accent, c.panel);
  const seg = (key, opts) => `<div class="tabs" style="margin:0">${opts.map(([v, l]) => `<button class="${String(S[key]) === v ? "on" : ""}" data-look="${key}" data-val="${v}">${l}</button>`).join("")}</div>`;
  const WALLS = [["", "None"], ["glow", "Soft glow"], ["two", "Two-tone"], ["stripes", "Fine stripes"]];
  return settingsTabs() + `<div class="stack">
  ${card(`${ic("palette")}Theme`, `<div class="row" style="margin-bottom:14px"><span class="muted">Appearance</span>${seg("theme", [["system", "System"], ["light", "Light"], ["dark", "Dark"]])}<span class="muted" style="font-size:12px">Every theme has a light and a dark version. You're seeing ${mode}.</span></div>
    <div class="themes">${tiles}</div>`,
    { sub: "Only changes how the Admin Center looks for you. Your organization's logo and accent from Branding stay the default for everyone else." })}
  ${appIconCard()}
  ${card(`${ic("pipette")}Custom theme`, `<div class="row" style="margin-bottom:12px"><span class="muted">Editing the</span><div class="tabs" style="margin:0">${["light", "dark"].map((m) => `<button class="${cm === m ? "on" : ""}" data-cmode="${m}">${m === "light" ? "Light" : "Dark"} version</button>`).join("")}</div></div>
    <div class="grid3" style="grid-template-columns:repeat(5,minmax(0,1fr));gap:12px">${field("accent", "Accent")}${field("bg", "Background")}${field("panel", "Cards and panels")}${field("sidebar", "Sidebar")}${field("ink", "Text")}</div>
    <label class="f" style="margin-top:12px"><span>Backdrop</span><div class="tabs" style="margin:0">${WALLS.map(([k, l]) => `<button class="${(c.wallKind || (c.wall ? "glow" : "")) === k ? "on" : ""}" data-wall="${k}">${l}</button>`).join("")}</div><small>Drawn behind the cards using your accent; cards get a light frosted look.</small></label>
    <div style="margin-top:12px">${ratio < 4.5 ? callout("warn", `Text contrast is ${ratio.toFixed(1)}:1`, "Below the 4.5:1 that WCAG AA asks for, so text may be hard to read. Adjust the text or background.") : callout("good", `Text contrast ${ratio.toFixed(1)}:1 · accent ${aratio.toFixed(1)}:1`, ratio >= 7 ? "Passes WCAG AAA." : "Passes WCAG AA.")}</div>
    <div class="row" style="margin-top:12px"><button class="btn" data-act="from-current">Start from the current theme</button><button class="btn" data-act="save-theme">${ic("save")}Save as a theme</button><button class="btn" data-act="export-theme">${ic("copy")}Copy as JSON</button><button class="btn" data-act="import-theme">${ic("upload")}Import</button></div>`,
    { sub: "Pick colors for the light and the dark version. Lines, muted text and tints are worked out from these." })}
  ${card(`${ic("sliders-horizontal")}Layout and text`, `<div class="grid2" style="gap:14px">
    <label class="f"><span>Corners</span>${seg("round", [["square", "Square"], ["default", "Rounded"], ["round", "Extra round"]])}</label>
    <label class="f"><span>Density</span>${seg("density", [["compact", "Compact"], ["comfortable", "Comfortable"]])}<small>Compact fits more rows in tables and lists.</small></label>
    <label class="f"><span>Text size</span>${seg("textSize", [["small", "Small"], ["default", "Default"], ["large", "Large"]])}</label>
    <div>${sw("solid", S.solid, "Reduce transparency (solid sidebar, cards and menus)")}<p class="muted" style="font-size:12px;margin:6px 0 0">Also follows the OS setting when that's on.</p></div></div>
    <div class="row" style="margin-top:14px"><button class="btn dng" data-act="reset-look">Reset appearance</button></div>`)}
  </div>`;
}
function wallFor(kind, P, dark) {
  const a = P.accent;
  if (kind === "glow") return `radial-gradient(1000px 520px at 85% -10%, color-mix(in srgb, ${a} ${dark ? 40 : 28}%, transparent), transparent 60%)`;
  if (kind === "two") return `radial-gradient(900px 500px at 0% 0%, color-mix(in srgb, ${a} ${dark ? 35 : 22}%, transparent), transparent 60%), radial-gradient(900px 500px at 100% 100%, color-mix(in srgb, ${a} ${dark ? 25 : 14}%, transparent), transparent 60%)`;
  if (kind === "stripes") return `repeating-linear-gradient(135deg, color-mix(in srgb, ${a} 7%, transparent) 0 2px, transparent 2px 14px)`;
  return "";
}

/* ---------- endpoint management ---------- */
/* Who the mockup is signed in as: a Domain Admin, a Help Desk tech, or someone with a custom role
   that only gives remote access to endpoints. Everyone but a Domain Admin is limited. */
function setRole(v) { const role = v === "server" ? "admin" : v; if (v === "server") FEATURES.forEach(([k]) => { S.feat[k] = false; }); else if (v === "admin" && serverMode()) FEATURES.forEach(([k]) => { S.feat[k] = true; }); S.role = role; S.rd = null; if (routeOff(S.route)) { go("endpoint"); return; } if (S.role === "remote" && !REMOTE_ROUTES.includes(S.route)) { go("endpoints"); return; } if (S.route === "sign-in" || (limited() && ["security", "linked-devices", "updates", "backups"].includes(S.route))) go("endpoint"); else render(); return; }
function limited() { return S.role !== "admin"; }
const REMOTE_ONLY = ["view_endpoints", "remote_desktop"];
const REMOTE_ROUTES = ["endpoints", "endpoint", "profile", "appearance", "app-icon"];
const PERMS = [
  ["view_endpoints", "See endpoints, inventory and compliance", true], ["remote_desktop", "Remote desktop (with the user's OK)", true], ["help_desk", "Chat with users (Help Desk)", true],
  ["endpoint_actions", "Refresh, restart the agent, install updates, message the user", true], ["manage_software", "Install, update and remove apps", true],
  ["view_users", "See user accounts", true], ["reset_passwords", "Reset passwords (never admins)", true], ["approve_apps", "Approve apps from the software catalog for users", true],
  ["background_session", "Background (hidden) sessions", false], ["camera_mic", "Camera and microphone (always shows a live indicator)", false], ["remote_shell", "Remote shell", false], ["run_scripts", "Run scripts", false], ["read_laps", "See the local admin password (LAPS)", false], ["packet_capture", "Packet capture", false],
  ["manage_services", "Manage services and processes", false], ["grant_admin", "Give users admin rights on the whole computer", false], ["edit_policy", "Edit GPOs and settings", false],
];
const can = (k) => S.role === "admin" || (S.role === "remote" ? REMOTE_ONLY.includes(k) : (PERMS.find((x) => x[0] === k) || [])[2]) || S.access.includes(k);
const permName = (k) => (PERMS.find((x) => x[0] === k) || [k, k])[1];
const lockBtn = (k, label, icon) => `<button class="btn" data-locked="${k}" title="Needs: ${esc(permName(k))}">${ic("lock")}${label}</button>`;
function locked(k, what) {
  return card(`${ic("lock")}${what}`, `<div class="empty" style="padding:22px 10px"><div class="ei">${ic("lock")}</div><h4>Not included in your role</h4><p>Help Desk Tier 1 can't ${esc(permName(k).toLowerCase())} on endpoints. A Domain Admin can do it, or give you temporary access.</p>
    <div class="row" style="justify-content:center"><button class="btn pri" data-locked="${k}">Request temporary access</button><button class="btn" data-act="escalate">Hand it to an admin</button></div></div>`);
}
function deniedPage() {
  return card(`${ic("lock")}${S.role === "remote" ? "No access" : "Settings"}`, `<div class="empty"><div class="ei">${ic("lock")}</div>${S.role === "remote" ? `<h4>Your role doesn't include this page</h4><p>You're signed in as Riley Park with the role Remote access only: you can see endpoints and connect to them with remote desktop. Ask a Domain Admin if you need more; they can give it for a while under Delegation of Control.</p>` : `<h4>Only Domain Admins can open this</h4><p>You're signed in as Riley Park (Help Desk Tier 1). Server settings, backups and linked devices are managed by Domain Admins.</p>`}</div>`);
}
function requestCard() {
  const tech = limited();
  return card(`${ic("key-round")}Admin request from Avery Chen`, `<dl class="rows"><dt>Wants</dt><dd>Run one app as administrator</dd><dt>App</dt><dd>Fluke Label Printer Setup.exe · Fluke Corporation (signed) · SHA-256 9c1e…a07b<br><span class="good">In the approved software catalog</span></dd><dt>Reason</dt><dd>“Need the label printer for shipping”</dd><dt>Sent</dt><dd>2 minutes ago · ticket #1042</dd></dl>
    <label class="f" style="margin-top:12px"><span>Note to Avery (optional)</span><input class="in" id="reqnote" placeholder="Approved for the label printer only"></label>
    <div class="row" style="margin-top:12px">${sw("always", false, "Always allow this app on Staff computers")}<span style="flex:1"></span><button class="btn" data-act="req-deny">Deny</button><button class="btn pri" data-act="req-approve">Approve</button></div>
    ${tech ? `<p class="muted" style="font-size:12px;margin:10px 0 0">You can approve apps from the software catalog. Requests for admin rights on the whole computer go to Domain Admins.</p>` : ""}`, { sub: "Waiting for IT · Avery sees your answer as a notification" });
}
/* ---------- seeded data for long lists ---------- */
const rng = (() => { let x = 42; return () => (x = (x * 9301 + 49297) % 233280) / 233280; })();
const pick = (a) => a[Math.floor(rng() * a.length)];
const APPS = (() => {
  const base = [["Google Chrome", "Google LLC", "131.0.6778.86", "winget"], ["Microsoft 365 Apps", "Microsoft Corporation", "16.0.18227.20162", "Click-to-Run"], ["Microsoft Teams", "Microsoft Corporation", "24295.606.3238", "MSIX"], ["Zoom Workplace", "Zoom Video Communications", "6.2.11", "winget"], ["Adobe Acrobat Reader", "Adobe Inc.", "24.004.20220", "MSI"], ["7-Zip", "Igor Pavlov", "24.08", "winget"], ["Mozilla Firefox", "Mozilla", "133.0", "winget"], ["Slack", "Slack Technologies", "4.41.105", "MSIX"], ["Visual Studio Code", "Microsoft Corporation", "1.95.3", "winget"], ["Notepad++", "Notepad++ Team", "8.7.1", "winget"], ["VLC media player", "VideoLAN", "3.0.21", "winget"], ["Dell Command | Update", "Dell Inc.", "5.4.0", "MSI"], ["Intel Graphics Driver", "Intel Corporation", "32.0.101.6078", "Driver"], ["Realtek Audio Driver", "Realtek", "6.0.9549.1", "Driver"], ["OpenDirectory Agent", "OpenDirectory", "0.17.0", "MSI"], ["Microsoft Edge", "Microsoft Corporation", "131.0.2903.70", "System"], ["Microsoft OneDrive", "Microsoft Corporation", "24.226.1110", "System"], ["Python 3.12", "Python Software Foundation", "3.12.7", "winget"], ["Git", "The Git Development Community", "2.47.1", "winget"], ["PowerToys", "Microsoft Corporation", "0.86.0", "winget"], ["Greenshot", "Greenshot", "1.2.10", "winget"], ["KeePassXC", "KeePassXC Team", "2.7.9", "winget"], ["WinSCP", "Martin Prikryl", "6.3.5", "winget"], ["PuTTY", "Simon Tatham", "0.82", "MSI"], ["Wireshark", "Wireshark Foundation", "4.4.2", "winget"], ["Spotify", "Spotify AB", "1.2.50", "Store"], ["Paint.NET", "dotPDN LLC", "5.1.1", "winget"], ["Grammarly", "Grammarly Inc.", "1.2.109", "MSI"], ["Cisco Secure Client", "Cisco Systems", "5.1.6.103", "MSI"], ["Microsoft Visual C++ 2015-2022 (x64)", "Microsoft Corporation", "14.42.34433", "System"], ["Microsoft Visual C++ 2015-2022 (x86)", "Microsoft Corporation", "14.42.34433", "System"], [".NET Desktop Runtime 8", "Microsoft Corporation", "8.0.11", "System"], ["Windows App SDK 1.6", "Microsoft Corporation", "1.6.3", "System"], ["Fluke Label Printer", "Fluke Corporation", "—", "Requested"]];
  return base.map(([n, p, v, src], i) => ({ id: i, name: n, pub: p, ver: v, src, size: src === "Requested" ? "—" : (rng() * 900 + 8).toFixed(0) + " MB", date: src === "Requested" ? "—" : pick(["12 Nov 2026", "3 Oct 2026", "28 Nov 2026", "19 Aug 2026", "2 Dec 2026", "14 Sep 2026"]), upd: ["Microsoft 365 Apps", "Zoom Workplace", "Notepad++", "Python 3.12", "Wireshark"].includes(n) }));
})();
const PROCS = (() => {
  const sys = ["System", "Registry", "smss.exe", "csrss.exe", "wininit.exe", "services.exe", "lsass.exe", "svchost.exe", "fontdrvhost.exe", "dwm.exe", "winlogon.exe", "spoolsv.exe", "MsMpEng.exe", "SearchIndexer.exe", "WmiPrvSE.exe", "od-agent.exe", "audiodg.exe", "dllhost.exe", "RuntimeBroker.exe", "SecurityHealthService.exe"];
  const usr = ["explorer.exe", "chrome.exe", "msedge.exe", "Teams.exe", "OUTLOOK.EXE", "WINWORD.EXE", "EXCEL.EXE", "Zoom.exe", "slack.exe", "OneDrive.exe", "Code.exe", "ShellExperienceHost.exe", "StartMenuExperienceHost.exe", "SearchHost.exe", "TextInputHost.exe", "ctfmon.exe", "sihost.exe", "taskhostw.exe", "PowerToys.exe", "KeePassXC.exe"];
  const out = []; let pid = 4;
  for (let i = 0; i < 142; i++) {
    const isSys = i < 70; const name = isSys ? (i < sys.length ? sys[i] : pick(["svchost.exe", "svchost.exe", "svchost.exe", "dllhost.exe", "conhost.exe", "WmiPrvSE.exe"])) : (i - 70 < usr.length ? usr[i - 70] : pick(["chrome.exe", "chrome.exe", "msedge.exe", "Teams.exe", "conhost.exe", "RuntimeBroker.exe"]));
    pid += Math.floor(rng() * 400) + 4;
    out.push({ id: i, name, pid, user: isSys ? (name === "svchost.exe" ? pick(["SYSTEM", "LOCAL SERVICE", "NETWORK SERVICE"]) : "SYSTEM") : "achen", cpu: rng() < .8 ? rng() * .6 : rng() * 9, mem: Math.round(rng() < .8 ? rng() * 90 + 2 : rng() * 900 + 100) });
  }
  return out;
})();
const SVCS = (() => {
  const named = [["Spooler", "Print Spooler"], ["wuauserv", "Windows Update"], ["WinDefend", "Microsoft Defender Antivirus Service"], ["BITS", "Background Intelligent Transfer Service"], ["Dhcp", "DHCP Client"], ["Dnscache", "DNS Client"], ["EventLog", "Windows Event Log"], ["mpssvc", "Windows Defender Firewall"], ["W32Time", "Windows Time"], ["WinRM", "Windows Remote Management (WS-Management)"], ["TermService", "Remote Desktop Services"], ["BDESVC", "BitLocker Drive Encryption Service"], ["od-agent", "OpenDirectory Agent"], ["LanmanWorkstation", "Workstation"], ["LanmanServer", "Server"], ["Schedule", "Task Scheduler"], ["Themes", "Themes"], ["AudioSrv", "Windows Audio"], ["WSearch", "Windows Search"], ["bthserv", "Bluetooth Support Service"], ["CryptSvc", "Cryptographic Services"], ["DiagTrack", "Connected User Experiences and Telemetry"], ["Fax", "Fax"], ["XblGameSave", "Xbox Live Game Save"], ["RemoteRegistry", "Remote Registry"], ["SSDPSRV", "SSDP Discovery"], ["WlanSvc", "WLAN AutoConfig"], ["sshd", "OpenSSH SSH Server"], ["DellClientManagementService", "Dell Client Management Service"], ["IntelAudioService", "Intel Audio Service"]];
  const out = named.map(([n, d], i) => ({ id: i, name: n, disp: d, status: ["Fax", "XblGameSave", "RemoteRegistry", "sshd", "SSDPSRV"].includes(n) ? "Stopped" : "Running", start: ["Fax", "XblGameSave", "RemoteRegistry"].includes(n) ? "Disabled" : ["sshd", "SSDPSRV", "bthserv"].includes(n) ? "Manual" : "Automatic" }));
  for (let i = out.length; i < 231; i++) out.push({ id: i, name: "svc" + i.toString(16), disp: pick(["Windows", "Microsoft", "Device", "Network", "Storage", "Diagnostic", "User"]) + " " + pick(["Policy", "Setup", "Broker", "Host", "Manager", "Service", "Helper", "Monitor"]) + " " + pick(["Service", "Agent", "Provider", ""]), status: rng() < .45 ? "Running" : "Stopped", start: pick(["Automatic", "Manual", "Manual", "Automatic (delayed)", "Disabled"]) });
  return out;
})();
const STARTUP = [["OneDrive", "achen", "High", "Enabled"], ["Microsoft Teams", "achen", "High", "Enabled"], ["Zoom", "achen", "Medium", "Enabled"], ["Slack", "achen", "Medium", "Disabled"], ["PowerToys", "achen", "Low", "Enabled"], ["Realtek HD Audio", "All users", "Low", "Enabled"], ["Intel Graphics Command Center", "All users", "Low", "Enabled"], ["Dell Command | Update", "All users", "Low", "Enabled"], ["Greenshot", "achen", "Low", "Enabled"], ["KeePassXC", "achen", "Low", "Disabled"], ["Cisco Secure Client", "All users", "Medium", "Enabled"], ["OpenDirectory Agent (service)", "System", "Not measured", "Enabled · managed"]].map(([n, u, i, s], k) => ({ id: k, name: n, user: u, impact: i, status: s }));
S.perf = { cpu: [], ram: [], gpu: [], disk: [], net: [] };
for (let i = 0; i < 40; i++) { S.perf.cpu.push(18 + rng() * 14); S.perf.ram.push(34 + rng() * 3); S.perf.gpu.push(4 + rng() * 6); S.perf.disk.push(rng() * 8); S.perf.net.push(rng() * 4); }
Object.assign(S, { mtab: "apps", q: "", sortK: "name", sortD: 1, mfilter: "all", msel: [], sess: null, menu2: null, eos: "windows" });
// Sessions open as tabs next to the Admin Center: S.sessions holds every open one, S.view is the tab in front (null = Admin Center).
// S.sess stays the "session in front" so the rest of the code doesn't change; setting it starts a new tab, setting null ends the one in front.
S.sessions = []; S.view = null; let sessSeq = 0;
delete S.sess;
Object.defineProperty(S, "sess", { get() { return S.view == null ? null : S.sessions[S.view] || null; }, set(v) { if (v && S.sessions.length >= SESS_LIMIT) { setTimeout(() => toast(`You have ${SESS_LIMIT} sessions open, the most allowed. End one first (More › End).`), 0); return; } if (v) { v.id = ++sessSeq; v.t0 = Date.now(); v.host = S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"; S.sessions.push(v); S.view = S.sessions.length - 1; } else if (S.view != null) { S.sessions.splice(S.view, 1); S.view = null; } } });
const SYS_ACCT = () => S.eos === "windows" ? "SYSTEM" : "root";
const userSel = (s) => `<select class="in" style="width:auto;height:26px" data-suser aria-label="User session">${s.kind === "bg" ? `<option value="system" ${(s.user || "system") === "system" ? "selected" : ""}>${SYS_ACCT()} (no user)</option>` : ""}${DEV_USERS.filter((x) => s.kind !== "obs" || x[3] !== "off").map(([u, n, st, on]) => `<option value="${u}" ${(s.user || (s.kind === "bg" ? "system" : "achen")) === u ? "selected" : ""}>${on === "off" ? "Sign in as " : ""}${esc(n)}${on === "on" ? " · signed in" : on === "disc" ? " · disconnected" : ""}</option>`).join("")}</select>`;
function sessMeta(s) {
  if (s.kind === "pcap") { const c = pcaps().find((x) => x.id === s.pcapId) || {}; return { icon: "activity", label: c.name || "Packet capture", dot: "", tip: c.st === "Running" ? "Packet capture · capturing" : "Packet capture · finished", rec: c.st === "Running" }; }
  if (s.kind === "shell") return { icon: "terminal", label: `${s.shell.replace("Windows PowerShell 5.1", "PowerShell 5.1")}`, dot: "", tip: "Remote shell" };
  if (s.kind === "cap") return { icon: s.cap === "mic" ? "mic" : "video", label: capLabel(s.cap), dot: "bad", tip: "Avery sees the camera/mic indicator" };
  if (s.kind === "obs") return { icon: "eye", label: "Observe", dot: "", tip: "View only" };
  if (s.kind === "live") return { icon: "monitor-play", label: "Live session", dot: "bad", tip: "Avery sees “IT is connected”" };
  return { icon: "eye-off", label: "Background", dot: "", tip: "Hidden from Avery" };
}
const sessEnds = (x) => { if (!S.sessMax) return ""; const end = (x.t0 || Date.now()) + S.sessMax * 60000, left = Math.ceil((end - Date.now()) / 60000); return `<span class="muted" style="font-size:12px;white-space:nowrap" title="Remote sessions end automatically at the time limit (Settings › Remote access). Reconnect to start a new one.">${ic("timer")}${left <= 5 ? `<b style="color:#ffcc66">Ends in ${left} min</b>` : `Ends in ${fmtMin(left)}`}</span>`; };
const SESS_LIMIT = 10, TAB_MAX = () => Math.max(2, Math.min(6, Math.floor((innerWidth - 380) / 175))); // per-technician limit (Settings › Remote access) and how many tabs show before "More"
/** The "+" quick-tab menu: start something in a new tab on the endpoint you're on. */
function plusMenu() {
  const host = S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01";
  const item = (act, icon, t, sub, extra = "") => `<button class="mi2" data-act="${act}" ${extra} role="menuitem">${ic(icon)}<span><b>${t}</b><small>${sub}</small></span></button>`;
  return `<div class="stabmenu plusmenu" role="menu"><div class="mh">New tab on ${host}</div>
    ${can("remote_shell") ? item("plus-shell", "terminal", "Remote shell", `${SHELLS[S.eos][0]} as ${ADMIN_NAME()}`) : ""}
    ${item("rd-pick", "monitor-play", "Live session", "Pick the user, then connect", `data-k="live"`)}
    ${can("background_session") ? item("rd-pick", "eye-off", "Background session", "A separate, hidden desktop", `data-k="bg"`) : ""}
    ${can("packet_capture") ? item("pcap-new", "activity", "Packet capture", `Stops on its own after ${fmtMin(S.pcapDef)}`, `data-where="ep"`) : ""}
    <div class="stabmenu-f"><span class="muted">For another computer, open it from Endpoints first. ${S.sessions.length} of ${SESS_LIMIT} tabs open.</span></div></div>`;
}
function sessTabs() {
  // The bar is always there once signed in, so opening the first tab doesn't shift the page.
  // Show the tab in front plus the most recent ones; the rest go under "More".
  // How many session tabs fit is measured by fitTabs(); Admin Center, More and + always show.
  const n = S._tabN ?? TAB_MAX();
  const order = S.sessions.map((x, i) => i), shown = new Set(n > 0 ? order.slice(-n) : []); if (S.view != null && n > 0) { if (!shown.has(S.view)) { shown.delete([...shown][0]); shown.add(S.view); } }
  const hidden = order.filter((i) => !shown.has(i)), redHidden = hidden.some((i) => userSees(S.sessions[i].kind));
  const moreBtn = hidden.length ? `<span class="split" style="align-self:center"><button class="stab more ${S.stabMore || hidden.includes(S.view) ? "on" : ""}" data-act="stab-more" aria-haspopup="menu">${ic("layers")}<span>${hidden.length} more</span>${redHidden ? `<i class="sdot"></i>` : ""}${ic("chevron-down")}</button></span>` : "";
  const menu = S.stabMore ? `<div class="stabmenu" role="menu"><div class="mh">All open sessions · ${S.sessions.length} of ${SESS_LIMIT}</div>${S.sessions.map((x, i) => { const m = sessMeta(x); return `<button class="mi2 ${S.view === i ? "on" : ""}" data-stab="${i}">${ic(m.icon)}<span><b>${esc(m.label)} · ${x.host}</b><small>${m.tip}${S.view === i ? " · in front" : ""}</small></span>${m.dot ? `<i class="sdot"></i>` : ""}<span class="stx" data-stabx="${i}" title="End session">${ic("x")}</span></button>`; }).join("")}
    <div class="stabmenu-f"><button class="btn sm" data-act="stab-endothers">End all except the one in front</button><span class="muted">Sessions end after ${S.sessMax ? fmtMin(S.sessMax) : "no time limit"}, or 30 min idle. Limit ${SESS_LIMIT} per technician. <a class="acc" href="#remote-access">Settings › Remote access</a></span></div></div>` : "";
  return `<div class="stabs" role="tablist" aria-label="Open sessions">
    <button role="tab" class="stab home ${S.view == null ? "on" : ""}" data-stab="home">${ic("layout-dashboard")}<span>Admin Center</span></button>
    ${S.sessions.map((x, i) => { if (!shown.has(i)) return ""; const m = sessMeta(x); return `<button role="tab" class="stab ${S.view === i ? "on" : ""}" data-stab="${i}" title="${m.tip}">${ic(m.icon)}${m.rec ? `<i class="sdot rec" aria-label="Capturing"></i>` : ""}<span>${esc(m.label)} · ${x.host}${x.user && x.user !== "achen" ? " · " + x.user : ""}</span>${m.dot ? `<i class="sdot ${m.dot}" aria-label="${m.tip}"></i>` : ""}${x.phase === "waiting" ? `<small>waiting</small>` : ""}<span class="stx" data-stabx="${i}" aria-label="End this session" title="End session">${ic("x")}</span></button>`; }).join("")}
    ${moreBtn}${menu}
    <span class="split" style="align-self:center"><button class="stab plus ${S.plusMenu ? "on" : ""}" data-act="stab-plus" aria-haspopup="menu" aria-label="New tab" title="New tab">${ic("plus")}</button>${S.plusMenu ? plusMenu() : ""}</span>
    <span class="stabs-hint">${S.sessions.length >= 8 ? `<span style="color:#ffcc66">${S.sessions.length} of ${SESS_LIMIT} open</span> · ` : ""}<span class="hint-t">Ctrl+\` switches · </span><button class="link" data-act="stab-demo" style="color:#8ab4ff">Mockup: open more sessions</button></span>
  </div>`;
}

/* ---------- endpoint page ---------- */
const SHELLS = { windows: ["PowerShell 7", "Windows PowerShell 5.1", "Command Prompt"], macos: ["zsh", "bash"], linux: ["bash", "sh", "zsh"] };
/* Agent visibility per endpoint (overrides the Group Policy default) and the users on the device. */
const AVIS_ROWS = [["Tray / menu bar icon", "Yes, with a status dot", "No"], ["Agent window", "Status, Activity, Privacy, About", "No"], ["Tickets", "Create, follow and reply from the tray", "Replies by email only"], ["Contact IT", "Tray menu and shortcut", "Shortcut only (policy can remove it)"], ["Managed-device notice", "Shown in both if the policy is set", "="], ["Live session", "Consent policy + red “IT is connected” bar", "Consent policy + red bar"], ["Observe screen and screenshots", "Follows the consent policy; screenshots are silent", "="], ["Background session and shell", "Nothing on screen; listed in Activity", "Nothing at all"], ["Camera & mic", "Live indicator the user can't turn off, in both", "="], ["Compliance problems", "Agent fixes them; a notice when the user must act", "Agent fixes them; only IT sees status"], ["Temporary admin", "User requests it from the tray", "IT grants it here; user is notified"], ["Restart prompts", "Shown in both (or restart outside work hours)", "="]];
const DEV_USERS = [["achen", "Avery Chen", "Signed in at the computer · active since 08:12", "on"], ["mruiz", "Marco Ruiz", "Disconnected (switch user) · idle 2 h", "disc"], ["kiosk", "Shipping kiosk", "Not signed in · local account", "off"], ["odadmin", "odadmin (LAPS)", "Not signed in · managed admin", "off"]];
const devUser = (u) => DEV_USERS.find((x) => x[0] === u) || DEV_USERS[0];
function avisSheet() {
  const v = S.agentVis;
  sheet(`<header><h2>Visible vs hidden agent</h2><p>What Avery sees on LT-AVERY-01 either way. This endpoint is <b>${v === "visible" ? "Visible" : "Hidden"}</b>${S.avisOverride ? " (set here, overrides Group Policy)" : " (from Group Policy › Staff Defaults)"}.</p></header>
    <div class="bd"><table class="t compare2"><thead><tr><th></th><th class="${v === "visible" ? "cur" : ""}">Visible</th><th class="${v === "hidden" ? "cur" : ""}">Hidden</th></tr></thead><tbody>${AVIS_ROWS.map(([a, b, c]) => c === "=" ? `<tr><td>${a}</td><td colspan="2" class="muted">${b}</td></tr>` : `<tr><td>${a}</td><td class="${v === "visible" ? "cur" : ""}">${b}</td><td class="${v === "hidden" ? "cur" : ""}">${c}</td></tr>`).join("")}</tbody></table>
    <p class="muted" style="font-size:12px;margin:10px 0 0">Switching takes effect at the next check-in (about a minute) without a restart. Open tickets carry on: by email when hidden, in the tray when visible.</p></div>
    <footer>${S.avisOverride ? `<button class="btn ghost" data-act="avis-reset">Use Group Policy (Visible)</button>` : ""}<span style="flex:1"></span><button class="btn" data-close>Close</button><button class="btn pri" data-avis="${v === "visible" ? "hidden" : "visible"}">Make it ${v === "visible" ? "hidden" : "visible"}</button></footer>`, true);
}
/* Managed admin account (odadmin) on the sign-in screen: hidden by default. S.odvis is the org-wide default, S.odShow the per-endpoint override. */
const OD_VIS = [["hidden", "Hidden (recommended)", "Hidden from the sign-in screen on every computer. A technician can show it on a single endpoint when needed."], ["new", "Visible on newly enrolled computers", "Computers enrolled from now on show it. Existing computers keep their current setting, and each endpoint can still be switched."], ["always", "Always visible", "Shown on every computer's sign-in screen. The per-endpoint switch is turned off."]];
const odHowHidden = () => S.eos === "windows" ? "Not shown on the Windows sign-in screen or in Settings › Accounts. To use it, choose Other user and type .\\odadmin." : S.eos === "macos" ? "Not shown in the macOS login window or Users & Groups. To use it, choose Other… and type odadmin." : "Not listed by the sign-in greeter (GDM, SDDM). To use it, choose Not listed? and type odadmin.";
function odVisRow() {
  const always = S.odvis === "always", shown = always || S.odShow;
  return `<dt>Sign-in screen</dt><dd><label class="sw2 ${always ? "dis" : ""}" title="${always ? "Turned off because the default is Always visible" : ""}"><input type="checkbox" data-odshow ${shown ? "checked" : ""} ${always ? "disabled" : ""}><span>${shown ? "Visible on this computer" : "Hidden"}</span></label>
    <div class="muted" style="font-size:11.5px;margin-top:3px">${shown ? (always ? "Can't be hidden on one computer while the default is Always visible." : "Shown on this computer only (override). Turn off to hide it again.") : odHowHidden()} <button class="link" data-act="odvis-open">Default: ${OD_VIS.find((x) => x[0] === S.odvis)[1].replace(" (recommended)", "")}</button></div></dd>`;
}
function odVisSheet() {
  sheet(`<header><h2>odadmin on the sign-in screen</h2><p>The managed local admin account (LAPS). It always exists and IT can always use it; this only decides whether people see it on the sign-in screen.</p></header>
    <div class="bd" style="display:grid;gap:8px">${OD_VIS.map(([k, l, d]) => `<button class="opt2 ${S.odvis === k ? "on" : ""}" data-odvis="${k}"><b>${l}</b><span class="muted">${d}</span></button>`).join("")}
    <p class="muted" style="font-size:12px;margin:6px 0 0">It's still listed in local user management (lusrmgr, dscl, /etc/passwd), as any managed admin account is. Changes apply at the next check-in and are recorded in the Audit Log. Can be set per organization.</p></div>
    <footer><button class="btn pri" data-close>Done</button></footer>`);
}
const ADMIN_NAME = () => S.eos === "windows" ? "Administrator (SYSTEM)" : "Administrator (root)";
function endpointPage() {
  const tech = limited();
  if (S.state === "loading") return loading();
  if (S.state === "error") return errorBox("LT-AVERY-01");
  if (S.state === "empty") return endpointsPage();
  const tabs = [["overview", "Overview"], ["manage", "Apps and processes"], ["policy", "Policy"], ["scripts", "Scripts"], ...(S.role === "remote" ? [] : [["helpdesk", "Help Desk"]]), ["captures", "Captures"], ["activity", "Activity"]];
  const osName = { windows: "Windows 11 Pro 24H2 · Dell Latitude 7450", macos: "macOS 15.2 Sequoia · MacBook Pro 14-inch (M3)", linux: "Ubuntu 24.04 LTS · Lenovo ThinkPad T14" }[S.eos];
  const host = S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01";
  const rdMenu = S.menu2 === "rd" ? `<div class="menu2" role="menu">
      <button class="mi2" data-act="rd-pick" data-k="live" role="menuitem">${ic("monitor-play")}<span><b>Live session</b><small>${consentFor().action === "connect" ? `Connects without asking (rule “${consentFor().rule}”).` : "Avery is asked first."} Avery sees a red “IT is connected” bar the whole time.</small></span></button>
      ${can("background_session") ? `<button class="mi2" data-act="rd-pick" data-k="obs" role="menuitem">${ic("eye")}<span><b>Observe screen (view only)</b><small>Watch Avery's real screen to see the problem without interrupting. No control — clicks and keystrokes aren't sent. Follows the Remote session consent policy; with No prompt (or a Remote Access Rule) on a hidden endpoint, nothing shows on Avery's screen. Always in the Audit Log.</small></span></button>`
        : `<button class="mi2" data-locked="background_session" role="menuitem">${ic("lock")}<span><b>Observe screen (view only)</b><small>Not included in your role.</small></span></button>`}
      ${can("background_session") ? `<button class="mi2" data-act="rd-pick" data-k="bg" role="menuitem">${ic("eye-off")}<span><b>Background session</b><small>A separate, hidden desktop as ${S.eos === "windows" ? "SYSTEM" : "root"}. Avery keeps working and sees nothing. For maintenance while someone's using the computer.</small></span></button>`
        : `<button class="mi2" data-locked="background_session" role="menuitem">${ic("lock")}<span><b>Background session</b><small>Not included in your role.</small></span></button>`}
    </div>` : "";
  const shMenu = S.menu2 === "sh" ? `<div class="menu2" role="menu" style="width:330px">
      <div class="mh">Shell</div>${SHELLS[S.eos].map((x, i) => `<label class="mi2 radio"><input type="radio" name="shk" value="${x}" ${i === 0 ? "checked" : ""}><span><b>${x}</b></span></label>`).join("")}
      <div class="mh">Run as</div>
      ${DEV_USERS.map(([u, n, st]) => `<label class="mi2 radio"><input type="radio" name="sha" value="${u}"><span><b>${esc(n)} (${u})</b><small>${st}. That user's own rights, profile and mapped drives.</small></span></label>`).join("")}
      <label class="mi2 radio"><input type="radio" name="sha" value="admin" checked><span><b>${ADMIN_NAME()}</b><small>Full control of the computer. Every command goes into the Audit Log.</small></span></label>
      <div style="padding:8px 10px 4px;display:flex;justify-content:flex-end"><button class="btn pri sm" data-act="sh-open">Open shell</button></div>
    </div>` : "";
  const camMenu = S.menu2 === "cam" ? `<div class="menu2" role="menu" style="width:360px">
      <div class="mh">Capture</div>
      <label class="mi2 radio"><input type="radio" name="capk" value="cam" checked><span><b>Camera</b><small>The endpoint's webcam.</small></span></label>
      <label class="mi2 radio"><input type="radio" name="capk" value="mic"><span><b>Microphone</b><small>The endpoint's microphone.</small></span></label>
      <label class="mi2 radio"><input type="radio" name="capk" value="cammic"><span><b>Camera and microphone</b></span></label>
      <div class="mh">How it starts (view only — no control)</div>
      <label class="mi2 radio"><input type="radio" name="capc" value="ask" checked><span><b>Ask Avery first</b><small>Avery sees Allow or Decline. Nothing starts without an answer.</small></span></label>
      <label class="mi2 radio"><input type="radio" name="capc" value="start"><span><b>Observe without asking</b><small>Starts right away, no Allow or Decline — for company endpoints where the organization has set consent. The live indicator still shows.</small></span></label>
      <div class="mi2" style="cursor:default;align-items:flex-start;gap:8px;border-top:1px solid var(--line);margin-top:4px">${ic("video")}<span><b style="color:rgb(215 0 21)">A camera/mic indicator always shows on the endpoint</b><small>Unlike Observe screen, camera and mic can't run silently: while they're live, Avery always sees a glowing indicator that can't be turned off — even on a hidden endpoint, and even when you start without asking. There is no silent camera or microphone mode, because they capture the person and anyone nearby.</small></span></div>
      <div style="padding:8px 10px 4px;display:flex;justify-content:flex-end"><button class="btn pri sm" data-act="cammic-open">Start</button></div>
    </div>` : "";
  const head = `<div class="muted" style="font-size:12px;margin-bottom:6px"><a class="acc" href="#endpoints">Endpoints</a> › Staff › Laptops</div>
  <div class="ph"><div><h1 style="display:flex;align-items:center;gap:10px">${host} <span class="pill good">● Online</span> <span class="pill warn" title="Agent service stopped 2 h ago; the agent was back 5 s later">Tamper · 2 h ago</span></h1>
    <div class="phsub">${osName} · ${DEV_USERS.filter((x) => x[3] !== "off").length} users signed in (Avery Chen, Marco Ruiz) · Staff/Laptops · Endpoint Agent 0.17.0 · <span class="split" style="display:inline-block"><button class="avbtn" data-act="avis-menu">Agent ${S.agentVis === "visible" ? "visible" : "hidden"} ${ic("chevron-down")}</button>${S.menu2 === "avis" ? `<div class="menu2" style="width:330px">
      ${[["visible", "Visible", "Tray icon and window; tickets from the tray."], ["hidden", "Hidden", "No icon or window; replies by email. Today's headless behavior."]].map(([k, l, d]) => `<button class="mi2 ${S.agentVis === k ? "on" : ""}" data-avis="${k}">${ic(S.agentVis === k ? "circle-check" : "circle")}<span><b>${l}</b><small>${d}</small></span></button>`).join("")}
      <button class="mi2" data-act="avis-compare">${ic("columns-2")}<span><b>Compare visible and hidden</b></span></button>
      <div class="muted" style="font-size:11.5px;padding:6px 10px">${S.avisOverride ? "Set on this endpoint; overrides Group Policy (Staff Defaults: Visible)." : "From Group Policy › Staff Defaults. Choosing here overrides it for this endpoint only."}</div></div>` : ""}</span></div></div>
    <div class="row"><span class="muted" style="font-size:11px">Mockup OS</span><div class="tabs" style="margin:0">${[["windows", "Windows"], ["macos", "macOS"], ["linux", "Linux"]].map(([k, l]) => `<button class="${S.eos === k ? "on" : ""}" data-eos="${k}">${l}</button>`).join("")}</div></div></div>
  <div class="row" style="margin:-6px 0 16px;position:relative">
    <span class="split"><button class="btn pri" data-act="rd-menu" aria-haspopup="menu">${ic("monitor-play")}Remote desktop ${ic("chevron-down")}</button>${rdMenu}</span>
    <span class="split">${can("remote_shell") ? `<button class="btn" data-act="sh-menu" aria-haspopup="menu">${ic("terminal")}Remote shell ${ic("chevron-down")}</button>` : lockBtn("remote_shell", "Remote shell")}${shMenu}</span>
    <span class="split">${can("camera_mic") ? `<button class="btn" data-act="cam-menu" aria-haspopup="menu">${ic("video")}Camera &amp; mic ${ic("chevron-down")}</button>` : lockBtn("camera_mic", "Camera & mic")}${camMenu}</span>
    ${can("background_session") ? `<button class="btn" data-act="shot-take" title="Captures Avery's screen right now, silently. Nothing shows on Avery's screen. Always in the Audit Log.">${ic("camera")}Take screenshot</button>` : lockBtn("background_session", "Take screenshot")}
    ${S.role === "remote" ? `<button class="btn" data-locked="endpoint_actions">${ic("lock")}Message user</button>` : `<button class="btn" data-act="msg-user">${ic("message-square")}Message user</button>`}
    <span class="split"><button class="btn" data-act="ep-more" aria-haspopup="menu" aria-label="More actions">${ic("ellipsis")}</button>${S.menu2 === "epmore" ? `<div class="menu2" role="menu" style="width:290px;left:auto;right:0">
      <button class="mi2" data-act="blk-open">${ic("square")}<span><b>${S.blk ? "Screen blacked out · change" : "Black out screen"}</b><small>Hide the screen while you work, blank or with a message.</small></span></button>
      ${can("packet_capture") ? `<button class="mi2" data-act="pcap-new" data-where="ep">${ic("activity")}<span><b>Packet capture</b><small>Capture this endpoint's network traffic to a .pcapng file.</small></span></button>` : `<button class="mi2" data-locked="packet_capture">${ic("lock")}<span><b>Packet capture</b><small>Not included in your role.</small></span></button>`}
      <div class="mh">Power</div>
      <button class="mi2" data-act="pwr" data-p="restart">${ic("rotate-ccw")}<span><b>Restart</b></span></button>
      <button class="mi2" data-act="pwr" data-p="shutdown">${ic("power")}<span><b>Shut down</b></span></button>
      <button class="mi2" data-act="pwr" data-p="sleep">${ic("moon")}<span><b>Sleep</b></span></button>
      <div class="mh">Agent</div>
      <button class="mi2" data-act="toast-refresh">${ic("refresh-cw")}<span><b>Refresh inventory</b></span></button>
      <button class="mi2" data-act="toast-agent">${ic("rotate-cw")}<span><b>Restart agent</b></span></button>
      ${tech ? "" : `<button class="mi2" data-act="unenroll-code">${ic("key-round")}<span><b>Generate unenroll code…</b><small>A one-time code someone needs to remove the agent.</small></span></button>`}
      ${tech ? "" : `<button class="mi2" data-act="other" style="color:var(--bad)">${ic("trash-2")}<span><b>Retire</b></span></button>`}
    </div>` : ""}</span>
  </div>
  ${epBanner(host)}
  ${S.blk ? `<div class="presbar" style="margin-bottom:14px">${ic("square")}<span style="flex:1;min-width:0"><b>${host}'s screen is blacked out</b> · ${S.blk.mode === "msg" ? "with your message" : "plain black"}${S.blk.input ? " · keyboard and mouse blocked" : ""} · since ${S.blk.since}</span><button class="btn sm" data-act="blk-open">Change</button><button class="btn sm" data-act="blk-off">Turn off</button></div>` : ""}
  ${S.req && S.role !== "remote" ? requestCard() + `<div style="height:16px"></div>` : ""}
  <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="${S.etab === k ? "on" : ""}" data-etab="${k}">${k === "scripts" && !can("run_scripts") ? "🔒 " : ""}${l}</button>`).join("")}</div>`;
  let body = "";
  const t = S.etab;
  if (t === "overview") body = `${perfCard()}<div style="height:18px"></div><div class="grid2"><div class="stack">
    ${card("Hardware", `<dl class="rows"><dt>Model</dt><dd>${S.eos === "macos" ? "MacBook Pro 14-inch (M3, 2023)" : S.eos === "linux" ? "Lenovo ThinkPad T14 Gen 4" : "Dell Latitude 7450"}</dd><dt>Serial number</dt><dd class="mono sel">7HQX2M3</dd><dt>Processor</dt><dd>${S.eos === "macos" ? "Apple M3 (8 cores)" : "Intel Core Ultra 7 165U (14 threads)"}</dd><dt>Graphics</dt><dd>${S.eos === "macos" ? "Apple M3 (10-core GPU)" : "Intel Arc Graphics"}</dd><dt>Memory</dt><dd>32 GB</dd><dt>Storage</dt><dd>512 GB NVMe</dd><dt>Uptime</dt><dd>2 h 39 min (since 08:09)</dd></dl>`)}
    ${powerCard()}
    ${card(`${ic("network")}Network`, `<dl class="rows"><dt>IP address</dt><dd class="mono">192.168.1.58</dd><dt>Connection</dt><dd>Wi-Fi “Contoso-Staff” · LAN</dd><dt>MAC</dt><dd class="mono">3C:22:FB:9A:41:0E</dd><dt>Last check-in</dt><dd>1 minute ago</dd></dl>`)}
    ${card(`${ic("users")}Users on this device`, `<table class="t"><tbody>${DEV_USERS.map(([u, n, st, on]) => `<tr><td style="width:10px"><span style="color:${on === "on" ? "var(--good)" : on === "disc" ? "var(--warn)" : "var(--ink-3)"}">●</span></td><td><b style="font-weight:500">${esc(n)}</b> <span class="muted mono" style="font-size:11.5px">${u}</span><div class="muted" style="font-size:11.5px">${st}</div></td><td class="num" style="white-space:nowrap">${on !== "off" ? `<button class="btn sm" data-uconn="${u}|live">Connect</button>` : `<button class="btn sm" data-uconn="${u}|bg" title="Signs in on a hidden desktop">Sign in as</button>`} <button class="btn sm ghost" data-uconn="${u}|shell" title="Remote shell as this user">${ic("terminal")}</button></td></tr>`).join("")}</tbody></table>
      <p class="muted" style="font-size:11.5px;margin:8px 0 0">Connect joins that user's own session (they see the red bar). Sign in as starts a hidden desktop as that user; local accounts use the password IT keeps for them, odadmin uses LAPS. All in the Audit Log.</p>`, { flush: false })}
  </div><div class="stack">
    ${card(`${ic("shield-check")}Security and compliance`, `<dl class="rows"><dt>Compliance</dt><dd><span class="good">Compliant</span> · 14 of 14 settings</dd><dt>Disk encryption</dt><dd class="good">${S.eos === "macos" ? "FileVault" : S.eos === "linux" ? "LUKS" : "BitLocker"} on (recovery key escrowed)</dd><dt>Firewall</dt><dd class="good">On</dd><dt>Updates</dt><dd>Up to date · last installed yesterday</dd><dt>Local admins</dt><dd>odadmin (LAPS)</dd></dl>`)}
    ${card(`${ic("shield-check")}Protection`, `<dl class="rows"><dt>Agent service</dt><dd class="good">Running · restarts on its own</dd><dt>Removing the agent</dt><dd>${S.prot.code ? "Needs an unenroll code from IT" : "Allowed, reported first"}${limited() ? "" : ` · <button class="link" data-act="unenroll-code">Generate code</button>`}</dd><dt>Last tamper event</dt><dd><span class="warn">Agent service stopped</span> · 2 h ago, by ${S.eos === "windows" ? "an administrator in Services" : "root (systemctl stop)"} · the agent was back 5 s later · <a class="acc" href="#audit">Audit Log</a></dd><dt>Offline alert</dt><dd>After ${S.prot.desk} hours without a check-in (computer threshold)</dd></dl>`)}
    ${card(`${ic("key-round")}Local admin password (LAPS)`, can("read_laps") ? (S.laps ? `<div class="code"><span class="mono">k7Q#vD2m!xR9pT4w</span><button class="btn sm" data-copy="k7Q#vD2m!xR9pT4w">${ic("copy")}Copy</button></div><p class="muted" style="font-size:12px;margin:8px 0 0">Account odadmin · viewed by you just now (logged). It rotates 8 hours after it's viewed.</p>` : `<dl class="rows"><dt>Account</dt><dd>odadmin</dd><dt>Rotated</dt><dd>12 days ago · next in 18 days</dd>${odVisRow()}</dl><div class="row" style="margin-top:12px"><button class="btn" data-act="laps-show">${ic("eye")}Show password</button><button class="btn ghost" data-act="laps-rotate">Rotate now</button></div>`)
      : `<dl class="rows"><dt>Account</dt><dd>odadmin</dd><dt>Rotated</dt><dd>12 days ago</dd><dt>Sign-in screen</dt><dd>${S.odvis === "always" || S.odShow ? "Visible" : "Hidden"}</dd></dl><div class="row" style="margin-top:12px">${lockBtn("read_laps", "Show password")}</div>`)}
    ${card(`${ic("user-check")}End-user experience`, `<dl class="rows"><dt>Signed in</dt><dd>Avery Chen (achen) since 08:12</dd><dt>Agent</dt><dd>${S.agentVis === "visible" ? "Visible (tray icon)" : "Hidden (no icon or window)"}${S.avisOverride ? " · set on this endpoint" : " · from Group Policy"} · <button class="link" data-act="avis-compare">Compare</button> · <button class="link" data-avis="${S.agentVis === "visible" ? "hidden" : "visible"}">Make ${S.agentVis === "visible" ? "hidden" : "visible"}</button></dd><dt>Live sessions</dt><dd>${ACTION[consentFor().action][0]} · <a class="acc" href="#remote-rules">${consentFor().rule}</a></dd><dt>Temporary admin</dt><dd>IT approves</dd><dt>Notifications</dt><dd>${NOTIF_LV.find((x) => x[0] === S.agentNotif)[1]}${S.notifOverride ? " · set on this endpoint" : " · from Group Policy"} · <button class="link" data-act="notif-open">Change</button></dd><dt>Camera &amp; mic</dt><dd>Always shows a live indicator (can't be turned off)</dd><dt>Notice</dt><dd>Acknowledged by achen on 2 Dec</dd></dl>`)}
  </div></div>`;
  if (t === "manage") body = manageView();
  if (t === "captures") body = pcapTab();
  if (t === "policy") body = card("Resultant Set of Policy", `<div class="mbar">${sbox("Search settings or GPOs")}</div><table class="t"><thead><tr><th>Setting</th><th>From GPO</th><th>Status</th></tr></thead><tbody>${[["Screen lock after 10 minutes", "Baseline Security"], ["Disk encryption required (maintenance window)", "Laptop Encryption"], ["Endpoint Agent visibility: Visible", "Staff Defaults"], ["Remote session consent: Ask", "Staff Defaults"], ["Temporary admin: IT approves", "Staff Defaults"], ["Local admin password rotation (30 days)", "Baseline Security"], ["Wi-Fi “Contoso-Staff” (WPA3-Enterprise)", "Office Network"]].map(([a, b]) => `<tr><td>${a}</td><td class="muted">${b}</td><td><span class="pill good">Applied</span></td></tr>`).join("")}</tbody></table>`,
    { flush: true, sub: tech ? "Read-only for your role. Domain Admins edit GPOs in Group Policy." : "Every setting that applies here, the GPO it comes from, and what the agent last reported" });
  if (t === "scripts") body = can("run_scripts") ? card(`${ic("terminal")}Run a script`, `<p class="muted" style="margin-top:0">Runs as ${S.eos === "windows" ? "SYSTEM" : "root"} on ${host}.</p><label class="f"><span>From the Script Library</span><select class="in"><option>Clear print queue</option><option>Disk usage</option><option>Reset Windows Update</option></select></label><div class="row" style="margin-top:12px"><button class="btn pri" data-act="toast-script">${ic("play")}Run</button></div>`) : locked("run_scripts", "Scripts");
  if (t === "helpdesk") body = card(`${ic("life-buoy")}Help Desk · Avery Chen`, `<div class="stack" style="font-size:13px">
    <div class="spread"><span class="muted">Ticket #1042 · opened 09:58</span><span class="pill acc">Assigned to ${tech ? "you" : "Riley Park"}</span></div>
    <div style="background:var(--panel-2);border-radius:12px;padding:8px 12px;max-width:75%">The printer on floor 2 says offline again.<div class="muted" style="font-size:11px">Avery · 09:58</div></div>
    <div style="background:var(--accent);color:var(--accent-ink);border-radius:12px;padding:8px 12px;max-width:75%;margin-left:auto">Thanks Avery, looking at it now.<div style="font-size:11px;opacity:.75">${tech ? "You" : "Riley Park"} · 10:01</div></div>
    <div class="row" style="flex-wrap:nowrap"><input class="in" placeholder="Reply to Avery…"><button class="btn pri" data-act="toast-reply">Send</button></div></div>`);
  if (t === "activity") body = card("Activity on this endpoint", `<div class="mbar">${sbox("Search activity")}</div><table class="t"><tbody>${[["10:43", "Avery Chen", "Asked to run Fluke Label Printer Setup as administrator"], ["10:36", "Jordan Smith", "Took a screenshot (silent) · attached to ticket #1042"], ["10:32", "Jordan Smith", "Camera and microphone, 3 minutes (Avery allowed; indicator shown)"], ["10:28", "Jordan Smith", "Observed the screen (view only), 4 minutes"], ["10:20", "Jordan Smith", "Background session, 6 minutes"], ["10:01", "Riley Park", "Replied in Help Desk ticket #1042"], ["08:31", "System", "Applied 7 policy settings"], ["Yesterday 22:05", "System", "Installed 2 updates"], ["2 Dec", "Avery Chen", "Acknowledged the managed-device notice"]].map(([a, b, c]) => `<tr><td class="muted" style="white-space:nowrap">${a}</td><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody></table>`, { flush: true });
  return head + body;
}
function spark(arr, max, color) {
  const w = 120, h = 30, n = arr.length;
  const pts = arr.map((v, i) => `${(i / (n - 1) * w).toFixed(1)},${(h - Math.min(v, max) / max * h).toFixed(1)}`).join(" ");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="0,${h} ${pts} ${w},${h}" fill="${color}" fill-opacity=".14" stroke="none"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5"/></svg>`;
}
function perfRows() {
  const P = S.perf, last = (a) => a[a.length - 1];
  const rows = [
    ["cpu", "CPU", `${last(P.cpu).toFixed(0)}%`, last(P.cpu), S.eos === "macos" ? "Apple M3 · 8 cores" : "14 threads · 2.4 GHz", 100, "var(--accent)"],
    ["ram", "Memory", `${(last(P.ram) / 100 * 32).toFixed(1)} of 32 GB`, last(P.ram), "Chrome 3.1 GB · Teams 1.2 GB", 100, "#af52de"],
    ["gpu", "GPU", `${last(P.gpu).toFixed(0)}%`, last(P.gpu), S.eos === "macos" ? "Apple M3 10-core GPU" : "Intel Arc Graphics · 1.1 of 16 GB shared", 100, "#34c759"],
    ["disk", "Disk", "61% used · " + last(P.disk).toFixed(0) + "% active", 61, "512 GB NVMe · 199 GB free", 100, "#ff9f0a"],
    ["net", "Network", `↓ ${last(P.net).toFixed(1)} Mb/s · ↑ ${(last(P.net) / 4).toFixed(1)} Mb/s`, last(P.net) * 10, "Wi-Fi 6E · 866 Mb/s link", 100, "#5ac8fa"],
  ];
  return rows.map(([k, l, v, pct, sub, max, col]) => `<div class="perf"><div class="pl"><b>${l}</b><span class="muted">${sub}</span></div>
    <div class="pb"><div class="meter" style="height:8px"><i style="width:${Math.min(100, pct).toFixed(0)}%;background:${col}"></i></div><div class="pv">${v}</div></div>
    <div class="ps">${spark(P[k === "disk" ? "disk" : k], k === "net" ? 10 : k === "disk" ? 20 : 100, col)}</div></div>`).join("");
}
function perfCard() {
  const top = [...PROCS].sort((a, b) => b.cpu - a.cpu).slice(0, 4);
  return card(`${ic("activity")}Performance`, `<div class="grid2" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:24px"><div id="perf">${perfRows()}</div>
    <div><div class="muted" style="font-size:12px;margin-bottom:6px">Top processes by CPU</div><table class="t" style="font-size:12px"><tbody id="topp">${top.map((p) => `<tr><td style="padding:6px 0">${p.name}</td><td class="num" style="padding:6px 0">${p.cpu.toFixed(1)}%</td><td class="num muted" style="padding:6px 0">${p.mem} MB</td></tr>`).join("")}</tbody></table>
    <div class="row" style="margin-top:10px"><button class="btn sm" data-act="all-procs">All processes</button><span class="muted" style="font-size:11px">${ic("battery-charging", 'style="width:13px;height:13px;vertical-align:-2px"')} 78% charging · CPU 54 °C</span></div></div></div>`,
    { sub: "Live, every 2 seconds while this page is open", act: `<span class="pill good">● Live</span>` });
}
setInterval(() => {
  const P = S.perf, j = (v, lo, hi, d) => Math.max(lo, Math.min(hi, v + (Math.random() - .5) * d));
  P.cpu.push(j(P.cpu.at(-1), 4, 96, 14)); P.ram.push(j(P.ram.at(-1), 30, 60, 1.2)); P.gpu.push(j(P.gpu.at(-1), 1, 60, 6)); P.disk.push(j(P.disk.at(-1), 0, 20, 6)); P.net.push(j(P.net.at(-1), 0, 9, 2.5));
  Object.values(P).forEach((a) => a.length > 40 && a.shift());
  PROCS.forEach((p) => { p.cpu = Math.max(0, p.cpu + (Math.random() - .5) * (p.cpu > 2 ? 3 : .3)); });
  if (S.route === "endpoint" && S.etab === "overview" && $("#perf")) { $("#perf").innerHTML = perfRows(); }
  if (S.route === "endpoint" && S.etab === "manage" && S.mtab === "processes" && S.live !== false && $("#mbody")) { $("#mbody").innerHTML = manageRows(); icons(); if (!S.q) collapseLists($("#mbody").closest("section")); }
  if (S.sess && S.sess.kind !== "shell" && $("#sesslat")) $("#sesslat").textContent = (14 + Math.round(Math.random() * 9)) + " ms";
}, 2000);

/* ---------- apps, processes, services, startup ---------- */
const MCOLS = {
  apps: [["name", "Name"], ["pub", "Publisher"], ["ver", "Version"], ["src", "Source"], ["size", "Size", 1], ["date", "Installed", 1]],
  processes: [["name", "Name"], ["pid", "PID", 1], ["user", "User"], ["cpu", "CPU", 1], ["mem", "Memory", 1]],
  services: [["disp", "Display name"], ["name", "Name"], ["status", "Status"], ["start", "Startup type"]],
  startup: [["name", "Name"], ["user", "For"], ["impact", "Startup impact"], ["status", "Status"]],
};
const MFILT = {
  apps: [["all", "All apps"], ["upd", "Updates available"], ["req", "Requested by the user"], ["sys", "Hide system components"]],
  processes: [["all", "All processes"], ["user", "Avery's processes"], ["sys", "System processes"], ["hot", "Using over 2% CPU"]],
  services: [["all", "All services"], ["Running", "Running"], ["Stopped", "Stopped"], ["Automatic", "Start automatically"], ["Disabled", "Disabled"]],
  startup: [["all", "All startup items"], ["Enabled", "Enabled"], ["Disabled", "Disabled"]],
};
function mData() {
  const src = { apps: APPS, processes: PROCS, services: SVCS, startup: STARTUP }[S.mtab];
  const q = S.q.trim().toLowerCase(), f = S.mfilter;
  let rows = src.filter((r) => !q || Object.values(r).some((v) => String(v).toLowerCase().includes(q)));
  if (S.mtab === "apps") rows = rows.filter((r) => f === "all" || (f === "upd" && r.upd) || (f === "req" && r.src === "Requested") || (f === "sys" && r.src !== "System"));
  if (S.mtab === "processes") rows = rows.filter((r) => f === "all" || (f === "user" && r.user === "achen") || (f === "sys" && r.user !== "achen") || (f === "hot" && r.cpu > 2));
  if (S.mtab === "services") rows = rows.filter((r) => f === "all" || r.status === f || r.start.startsWith(f));
  if (S.mtab === "startup") rows = rows.filter((r) => f === "all" || r.status.startsWith(f));
  const k = S.sortK, dsc = S.sortD;
  rows.sort((a, b) => { const x = a[k], y = b[k]; const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return c * dsc; });
  return { rows, total: src.length };
}
function manageRows() {
  const { rows } = mData();
  const canDo = { apps: can("manage_software"), processes: can("manage_services"), services: can("manage_services"), startup: can("manage_services") }[S.mtab];
  if (!rows.length) return `<tr><td colspan="9"><div class="empty" style="padding:30px"><h4>Nothing matches “${esc(S.q)}”</h4><p>Try another search, or clear the filter.</p><button class="btn sm" data-act="mclear">Clear search and filter</button></div></td></tr>`;
  return rows.map((r) => {
    const sel = `<td style="width:28px;padding-right:0"><input type="checkbox" data-msel="${r.id}" ${S.msel.includes(r.id) ? "checked" : ""} ${canDo ? "" : "disabled"} aria-label="Select ${esc(r.name)}"></td>`;
    if (S.mtab === "apps") return `<tr>${sel}<td><b style="font-weight:500">${esc(r.name)}</b>${r.upd ? ` <span class="pill acc">Update</span>` : ""}${r.src === "Requested" ? ` <span class="pill warn">Requested</span>` : ""}</td><td class="muted">${esc(r.pub)}</td><td class="mono">${r.ver}</td><td class="muted">${r.src}</td><td class="num">${r.size}</td><td class="num muted">${r.date}</td>
      <td class="num">${canDo ? (r.src === "Requested" ? `<button class="btn sm pri" data-act="toast-install">Install</button>` : r.upd ? `<button class="btn sm" data-act="toast-upd">Update</button>` : "") + (r.src === "System" ? "" : ` <button class="btn sm ghost" data-act="toast-un">Uninstall</button>`) : ""}</td></tr>`;
    if (S.mtab === "processes") return `<tr>${sel}<td>${esc(r.name)}</td><td class="num mono">${r.pid}</td><td class="muted">${r.user}</td><td class="num">${r.cpu.toFixed(1)}%</td><td class="num">${r.mem >= 1000 ? (r.mem / 1024).toFixed(1) + " GB" : r.mem + " MB"}</td><td class="num">${canDo ? `<button class="btn sm ghost" data-act="toast-kill">End task</button>` : ""}</td></tr>`;
    if (S.mtab === "services") return `<tr>${sel}<td>${esc(r.disp)}</td><td class="mono muted">${r.name}</td><td class="${r.status === "Running" ? "good" : "muted"}">${r.status}</td><td>${r.start}</td><td class="num">${canDo ? `<button class="btn sm" data-act="toast-svc">${r.status === "Running" ? "Restart" : "Start"}</button> ${r.status === "Running" ? `<button class="btn sm ghost" data-act="toast-svc">Stop</button>` : ""}` : ""}</td></tr>`;
    return `<tr>${sel}<td>${esc(r.name)}</td><td class="muted">${r.user}</td><td>${r.impact}</td><td>${r.status}</td><td class="num">${canDo && !r.status.includes("managed") ? `<button class="btn sm ghost" data-act="toast-svc">${r.status === "Enabled" ? "Disable" : "Enable"}</button>` : ""}</td></tr>`;
  }).join("");
}
function manageView() {
  const counts = { apps: APPS.length, processes: PROCS.length, services: SVCS.length, startup: STARTUP.length };
  const { rows, total } = mData();
  const canDo = { apps: can("manage_software"), processes: can("manage_services"), services: can("manage_services"), startup: can("manage_services") }[S.mtab];
  const cols = MCOLS[S.mtab];
  return `<section class="card">
    <header style="flex-wrap:wrap"><div class="tabs" style="margin:0">${[["apps", "Apps"], ["processes", "Processes"], ["services", "Services"], ["startup", "Startup"]].map(([k, l]) => `<button class="${S.mtab === k ? "on" : ""}" data-mtab="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join("")}</div>
      <div class="row">${S.mtab === "apps" && canDo ? `<button class="btn sm" data-act="toast-install">${ic("plus")}Install an app</button>` : ""}${S.mtab === "processes" ? sw("live", S.live !== false, "Live") : ""}</div></header>
    <div class="mbar"><div class="search2">${ic("search")}<input id="mq" value="${esc(S.q)}" placeholder="Search ${S.mtab}: name, publisher, PID, user…" aria-label="Search"></div>
      <select class="in" id="mf" style="width:auto">${MFILT[S.mtab].map(([k, l]) => `<option value="${k}" ${S.mfilter === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <span class="muted" id="mcount" style="font-size:12px;white-space:nowrap">${rows.length === total ? `${total} ${S.mtab}` : `${rows.length} of ${total}`}</span>
      ${S.msel.length ? `<span class="row" style="margin-left:auto"><b style="font-size:12px">${S.msel.length} selected</b>${S.mtab === "apps" ? `<button class="btn sm" data-act="toast-upd">Update</button><button class="btn sm dng" data-act="toast-un">Uninstall</button>` : S.mtab === "processes" ? `<button class="btn sm dng" data-act="toast-kill">End tasks</button>` : `<button class="btn sm" data-act="toast-svc">Restart</button>`}<button class="btn sm ghost" data-act="msel-clear">Clear</button></span>` : ""}</div>
    ${canDo ? "" : `<div style="padding:0 18px 10px">${callout("info", "", `You can see ${S.mtab} but not change them. <button class="link" data-locked="manage_services">Request temporary access</button>`)}</div>`}
    <div class="mscroll"><table class="t sticky"><thead><tr><th></th>${cols.map(([k, l, num]) => `<th class="${num ? "num" : ""}"><button class="sortbtn" data-sort="${k}">${l}${S.sortK === k ? (S.sortD > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}<th></th></tr></thead><tbody id="mbody">${manageRows()}</tbody></table></div>
  </section>`;
}

/* ---------- session viewer (full screen) ---------- */
function sessionView() {
  const s = S.sess; if (!s) return "";
  if (s.kind === "pcap") {
    pcapTick();
    const c = pcaps().find((x) => x.id === s.pcapId) || pcaps()[0];
    return `<div class="sess"><div class="sbar"><b>${ic("activity")}${esc(c.name)} · ${esc(c.where)}</b><span class="mono muted" style="font-size:12px">${esc(c.filter || "all traffic")}</span><span style="flex:1"></span>
      <button class="btn sm" data-act="pcap-dl">${ic("download")}Download .pcapng</button><button class="btn sm dngf" data-act="sess-end">Close tab</button></div>
      <div class="pcapwin"><div class="pcapcard">${pcapDetail(c, true)}</div></div></div>`;
  }
  const host = S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01";
  if (s.kind === "shell") {
    const admin = s.as === "admin";
    return `<div class="sess"><div class="sbar"><b>${ic("terminal")}${esc(s.shell)} · ${host}</b><span class="pill ${admin ? "warn" : ""}">${admin ? ADMIN_NAME() : `${devUser(s.as === "user" ? "achen" : s.as)[1]} (${s.as === "user" ? "achen" : s.as}) · ${s.as === "odadmin" ? "local admin" : "standard user"}`}</span><span class="muted" style="font-size:12px">Every command is in the Audit Log</span>${sessEnds(s)}<span style="flex:1"></span>
      <button class="btn sm" data-act="sh-clear">Clear</button><button class="btn sm" data-act="drawer-files">${ic("folder-sync")}Files</button><button class="btn sm dngf" data-act="sess-end">End session</button></div>
      <div style="flex:1;display:flex;min-height:0"><div class="term" id="term">${s.lines.map((l) => `<div>${esc(l)}</div>`).join("")}<div class="tline"><span>${esc(prompt())}</span><input id="tin" autocomplete="off" spellcheck="false" aria-label="Command"></div></div>${drawer()}</div></div>`;
  }
  if (s.kind === "cap") {
    const camOn = s.cap !== "mic", micOn = s.cap !== "cam", title = capLabel(s.cap);
    const seesTxt = s.cap === "mic" ? "microphone is live" : s.cap === "cam" ? "camera is live" : "camera & mic are live";
    if (s.phase === "waiting") return `<div class="sess"><div class="sbar"><b>${ic("video")}${title} · ${host}</b><span style="flex:1"></span><button class="btn sm" data-act="sess-end">Cancel</button></div>
      <div class="sbody"><div class="card" style="padding:24px;text-align:center;max-width:420px"><div class="ei" style="margin:0 auto 10px;width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)"><span class="spin"></span></div><h3 style="margin:0 0 6px">Waiting for Avery to allow it</h3><p class="muted">Avery sees “${limited() ? "Riley Park" : "Jordan Smith"} from IT wants to turn on your ${s.cap === "cam" ? "camera" : s.cap === "mic" ? "microphone" : "camera and microphone"}” with Allow and Decline. Whatever they choose, the camera/mic indicator shows the whole time it's live — it can't be turned off.</p><button class="btn sm" data-act="cap-allowed">Mockup: Avery allows</button> <button class="btn sm" data-act="cap-declined">Mockup: Avery declines</button></div></div></div>`;
    const feed = camOn
      ? `<div style="position:relative;width:100%;aspect-ratio:16/10;border-radius:12px;background:radial-gradient(120% 120% at 50% 32%,#2b3550,#10141d);display:grid;place-items:center;overflow:hidden">${ic("user-round", 'style="width:110px;height:110px;color:rgb(255 255 255 / .22)"')}<div style="position:absolute;top:10px;left:12px;display:flex;align-items:center;gap:6px;background:rgb(215 0 21 / .92);color:#fff;font-size:11px;font-weight:600;padding:3px 10px;border-radius:10px"><span style="width:7px;height:7px;border-radius:50%;background:#fff"></span>LIVE · camera</div>${micOn ? `<div style="position:absolute;bottom:12px;left:12px;right:12px;display:flex;align-items:flex-end;gap:2px;height:20px">${Array.from({ length: 52 }).map((_, i) => `<span style="flex:1;background:rgb(255 255 255 / .5);height:${20 + Math.round(Math.abs(Math.sin(i * 0.7)) * 60)}%"></span>`).join("")}</div>` : ""}<div style="position:absolute;bottom:12px;right:12px;color:rgb(255 255 255 / .6);font-size:12px">Avery Chen · front camera · 720p</div></div>`
      : `<div style="width:100%;border-radius:12px;background:#1b1b1f;border:1px solid #333;padding:30px;display:grid;place-items:center;gap:16px">${ic("mic", 'style="width:56px;height:56px;color:var(--accent)"')}<div style="display:flex;align-items:flex-end;gap:3px;height:38px;width:100%;max-width:340px">${Array.from({ length: 60 }).map((_, i) => `<span style="flex:1;background:var(--accent);opacity:.65;height:${15 + Math.round(Math.abs(Math.sin(i * 0.6)) * 70)}%"></span>`).join("")}</div><div style="color:rgb(255 255 255 / .6);font-size:12px">Microphone live · Avery Chen</div></div>`;
    const aiPanel = s.ai ? `<div class="card" style="padding:0"><div style="padding:10px 14px;border-bottom:1px solid var(--line);font-weight:600;font-size:13px;display:flex;align-items:center;gap:6px">${ic("sparkles")}AI analysis (beta)</div><div style="padding:12px 14px;display:grid;gap:8px;font-size:12px">${camOn ? `<div><span class="pill acc">Scene</span> One person at a desk, facing the camera.</div>` : ""}${micOn ? `<div><span class="pill acc">Live transcript</span> “…the printer driver is the problem, let me show you.”</div>` : ""}<p class="muted" style="margin:0">Runs on the live feed while it's on. Avery's indicator still shows the whole time.</p></div></div>` : "";
    return `<div class="sess"><div class="sbar"><b>${ic("video")}${title} · ${host}</b><span class="pill bad">Avery sees: ${seesTxt}</span><span class="muted" style="font-size:12px">00:14 · ${camOn ? "720p · H.264" : "48 kHz"}</span><span style="flex:1"></span><button class="btn sm ${s.ai ? "on" : ""}" data-act="cap-ai">${ic("sparkles")}AI analysis</button>${camOn ? `<button class="btn sm" data-act="toast-shot">${ic("camera")}</button>` : ""}<button class="btn sm dngf" data-act="sess-end">End session</button></div>
      <div style="flex:1;overflow:auto;padding:16px"><div style="display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:16px;max-width:960px;margin:0 auto;align-items:start">
        <div style="display:grid;gap:10px">${feed}<div style="color:rgb(255 255 255 / .55);font-size:12px">Opening this was recorded in the Audit Log: who, this endpoint, the account, and start/end time.</div></div>
        <div style="display:grid;gap:12px"><div class="card" style="padding:0"><div style="padding:10px 14px;border-bottom:1px solid var(--line);font-weight:600;font-size:13px">What Avery sees right now</div><div style="padding:14px;display:grid;gap:12px;font-size:12px"><div style="display:flex;align-items:center;gap:8px"><span style="width:10px;height:10px;border-radius:50%;background:rgb(215 0 21);box-shadow:0 0 0 4px rgb(215 0 21 / .18);flex:none"></span><span><b>Tray glyph glowing</b> — hover shows “Camera &amp; microphone in use by Contoso IT”.</span></div><div style="display:flex;align-items:center;gap:8px;background:rgb(215 0 21 / .1);border:1px solid rgb(215 0 21 / .4);color:rgb(215 0 21);padding:7px 10px;border-radius:8px">${ic("video")}<b>Camera &amp; microphone are live</b></div><p class="muted" style="margin:0">This indicator can't be dismissed or turned off, and it shows even if the agent is hidden. There is no silent camera or microphone mode.</p></div></div>${aiPanel}</div>
      </div></div></div>`;
  }
  if (s.kind === "obs") {
    return `<div class="sess"><div class="sbar ${S.sbarMore ? "more" : ""}"><b>${ic("eye")}Observe screen · ${host}</b>
      <span class="pill acc">View only · Avery isn't interrupted</span>
      ${userSel(s)}<span class="muted" style="font-size:12px"><span id="sesslat">18 ms</span> · 1920×1200 · H.264</span><span style="flex:1"></span>
      <select class="in" style="width:auto;height:26px" aria-label="Display"><option>Display 1</option><option>Display 2</option><option>Both</option></select>
      <button class="btn sm" data-act="toast-shot">${ic("camera")}</button>
      ${zoomCtl(s)}<button class="btn sm dngf" data-act="sess-end">End</button></div>
      <div style="flex:1;display:flex;min-height:0;position:relative"><div class="sbody zoomable">${zoomHint(true)}<div class="rzoom" style="--z:${s.z || 1}"><div class="rscreen">
        <div class="rwin" style="left:14%;top:12%;width:44%;height:56%"><div class="rt">Printers &amp; scanners</div><div style="padding:10px;font-size:12px;color:#222;display:grid;gap:6px"><div style="padding:8px;border:1px solid #ddd;border-radius:6px">Floor 2 - Ricoh IM C3000 · <span style="color:#248a3d">Ready</span></div><div style="padding:8px;border:1px solid #ddd;border-radius:6px">Fluke Label Printer · <span style="color:#c25e00">Driver unavailable</span></div><div style="padding:8px;border:1px solid #ddd;border-radius:6px">Microsoft Print to PDF</div></div></div>
        <div class="rwin" style="left:52%;top:30%;width:34%;height:40%"><div class="rt">Outlook · Inbox</div><div style="padding:10px;font-size:11px;color:#555">You're watching Avery's real screen. No clicks or keystrokes are sent to the computer.</div></div>
        <div style="position:absolute;top:6px;left:50%;transform:translateX(-50%);background:rgb(0 0 0 / .6);color:#fff;font-size:11px;padding:3px 12px;border-radius:10px;display:flex;align-items:center;gap:6px">${ic("eye")}View only — Avery isn't notified (consent policy: No prompt)</div>
        <div class="rtask"></div></div></div></div></div></div>`;
  }
  const live = s.kind === "live";
  if (live && s.phase === "waiting") return `<div class="sess"><div class="sbar"><b>${ic("monitor-play")}Live session · ${host}</b><span style="flex:1"></span><button class="btn sm" data-act="sess-end">Cancel</button></div>
    <div class="sbody" style="display:grid;place-items:center"><div class="card" style="padding:24px;text-align:center;max-width:380px"><div class="ei" style="margin:0 auto 10px;width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)"><span class="spin"></span></div><h3 style="margin:0 0 6px">Waiting for Avery to allow it</h3><p class="muted">Avery sees “${limited() ? "Riley Park" : "Jordan Smith"} from IT wants to see your screen” with Allow and Decline. The request expires in <b>52 s</b>.</p><button class="btn sm" data-act="live-allowed">Mockup: Avery allows</button> <button class="btn sm" data-act="live-declined">Mockup: Avery declines</button></div></div></div>`;
  return `<div class="sess"><div class="sbar ${S.sbarMore ? "more" : ""}"><b>${ic(live ? "monitor-play" : "eye-off")}${live ? "Live session" : "Background session"} · ${host}</b>${sessEnds(s)}
    <span class="pill ${live ? "bad" : "acc"}">${live ? `${s.user && s.user !== "achen" ? esc(devUser(s.user)[1]) : "Avery"} sees: IT is connected` : "Hidden from Avery · as " + (s.user && s.user !== "system" ? esc(devUser(s.user)[1]) : SYS_ACCT())}</span>${blkBtn(s)}
    ${userSel(s)}<span class="muted" style="font-size:12px"><span id="sesslat">18 ms</span> · 1920×1200 · H.264</span><span style="flex:1"></span>
    <select class="in" style="width:auto;height:26px" aria-label="Quality"><option>Auto quality</option><option>Best quality</option><option>Low bandwidth</option></select>
    ${live ? `<select class="in" style="width:auto;height:26px" aria-label="Display"><option>Display 1</option><option>Display 2</option><option>Both</option></select>` : ""}
    <button class="btn sm" data-act="toast-cad">Ctrl+Alt+Del</button><button class="btn sm ${S.sess && S.sess.drawer === "clip" ? "on" : ""}" data-act="drawer-clip">${ic("clipboard")}Clipboard</button><button class="btn sm" data-act="drawer-files">${ic("folder-sync")}Files</button>${live ? `<button class="btn sm" data-act="toast-reply">${ic("message-square")}Chat</button>` : ""}<button class="btn sm" data-act="toast-shot">${ic("camera")}</button>
    ${zoomCtl(s)}<button class="btn sm dngf" data-act="sess-end">End session</button></div>
    <div style="flex:1;display:flex;min-height:0;position:relative"><div class="sbody zoomable">${zoomHint(false)}<div class="rzoom" style="--z:${s.z || 1}"><div class="rscreen ${live ? "" : "bg"}">
      ${live ? `<div class="rwin" style="left:14%;top:12%;width:44%;height:56%"><div class="rt">Printers &amp; scanners</div><div style="padding:10px;font-size:12px;color:#222;display:grid;gap:6px"><div style="padding:8px;border:1px solid #ddd;border-radius:6px">Floor 2 - Ricoh IM C3000 · <span style="color:#248a3d">Ready</span></div><div style="padding:8px;border:1px solid #ddd;border-radius:6px">Fluke Label Printer · <span style="color:#c25e00">Driver unavailable</span></div><div style="padding:8px;border:1px solid #ddd;border-radius:6px">Microsoft Print to PDF</div></div></div>
        <div class="rwin" style="left:52%;top:30%;width:34%;height:40%"><div class="rt">Outlook · Inbox</div><div style="padding:10px;font-size:11px;color:#555">Avery's own windows are visible to you during a live session.</div></div>
        <div style="position:absolute;top:6px;left:50%;transform:translateX(-50%);background:rgb(215 0 21 / .9);color:#fff;font-size:11px;padding:3px 12px;border-radius:10px">IT is connected · End session</div>
        <div class="cursor" style="left:34%;top:44%"></div>`
      : `<div class="rwin" style="left:10%;top:10%;width:52%;height:60%"><div class="rt">Task Manager</div><div style="padding:10px;font-size:11px;color:#333;font-family:var(--mono)">Processes 142 · CPU 23% · Memory 35%<br><br>spoolsv.exe ··· 0.3%<br>MsMpEng.exe ··· 1.1%<br>od-agent.exe ··· 0.2%</div></div>
        <div class="rwin" style="left:46%;top:38%;width:40%;height:42%"><div class="rt">Administrator: PowerShell</div><div style="padding:10px;font-size:11px;background:#012456;color:#eee;height:calc(100% - 22px);font-family:var(--mono)">PS C:\\&gt; Restart-Service Spooler<br>PS C:\\&gt; ▌</div></div>
        <div style="position:absolute;right:12px;bottom:34px;color:rgb(255 255 255 / .55);font-size:12px">Background session · ${S.blk ? "Avery's monitor is blacked out" : "Avery's screen is untouched"}</div>`}
      ${blkPreview()}<div class="rtask"></div></div></div></div>${drawer()}</div></div>`;
}
/* Zoom and move around the remote screen (any device): −/+/Fit/1:1, Ctrl+wheel or pinch to zoom, drag to move around. */
const zoomCtl = (s) => { const z = s.z || 1; return `<span class="zgrp" role="group" aria-label="Zoom"><button class="btn sm" data-act="z-out" aria-label="Zoom out" title="Zoom out (Ctrl+wheel or pinch)" ${z <= 1 ? "disabled" : ""}>${ic("zoom-out")}</button><button class="btn sm zpct" data-act="z-fit" title="${z > 1 ? "Fit to the window" : "Fitted to the window"}">${z > 1 ? Math.round(z * 100) + "%" : "Fit"}</button><button class="btn sm" data-act="z-in" aria-label="Zoom in" title="Zoom in (Ctrl+wheel or pinch)" ${z >= 6 ? "disabled" : ""}>${ic("zoom-in")}</button><button class="btn sm z11" data-act="z-1" title="Actual size: one remote pixel per screen pixel">1:1</button></span><button class="btn sm smore ${S.sbarMore ? "on" : ""}" data-act="sbar-more" aria-label="More controls">${ic("ellipsis")}</button>`; };
const zoomHint = (viewOnly) => `<div class="zhint">Pinch to zoom · drag to move around${viewOnly ? "" : " · tap to click · hold to right-click"}</div>`;
const Z_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6];
function setZoom(z, at) {
  const s = S.sess; if (!s) return;
  const el = $("#session .sbody.zoomable"), old = s.z || 1; z = Math.min(6, Math.max(1, z));
  const p = at || (el ? { x: el.clientWidth / 2, y: el.clientHeight / 2 } : { x: 0, y: 0 });
  const fx = el ? (el.scrollLeft + p.x) / el.scrollWidth : .5, fy = el ? (el.scrollTop + p.y) / el.scrollHeight : .5;
  s.z = z; renderSession();
  const n = $("#session .sbody.zoomable"); if (n && old !== z) { n.scrollLeft = fx * n.scrollWidth - p.x; n.scrollTop = fy * n.scrollHeight - p.y; }
}
// Ctrl+wheel zooms; drag moves around when zoomed; two fingers pinch.
(() => {
  const pts = new Map(); let pan = null, pinch = null;
  addEventListener("wheel", (e) => { const el = e.target.closest && e.target.closest(".sbody.zoomable"); if (!el || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); const r = el.getBoundingClientRect(); setZoom((S.sess.z || 1) * Math.exp(-e.deltaY * .0025), { x: e.clientX - r.left, y: e.clientY - r.top }); }, { passive: false });
  addEventListener("pointerdown", (e) => { const el = e.target.closest && e.target.closest(".sbody.zoomable"); if (!el) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.sess.z || 1 }; pan = null; }
    else if ((S.sess.z || 1) > 1) { pan = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop }; el.classList.add("panning"); } });
  addEventListener("pointermove", (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const el = $("#session .sbody.zoomable"); if (!el) return;
    if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()], r = el.getBoundingClientRect(); setZoom(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d), { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }); }
    else if (pan) { el.scrollLeft = pan.sl - (e.clientX - pan.x); el.scrollTop = pan.st - (e.clientY - pan.y); } });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { pan = null; const el = $("#session .sbody.zoomable"); el && el.classList.remove("panning"); } };
  addEventListener("pointerup", up); addEventListener("pointercancel", up);
})();
function prompt() {
  const s = S.sess, admin = s.as === "admin", un = s.as === "user" ? "achen" : s.as;
  if (S.eos === "windows") return s.shell === "Command Prompt" ? (admin ? "C:\\Windows\\system32>" : `C:\\Users\\${un}>`) : (admin ? "PS C:\\Windows\\system32> " : `PS C:\\Users\\${un}> `);
  const host = S.eos === "macos" ? "AVERY-MBP" : "lt-avery-01";
  return admin ? `root@${host}:~# ` : `${s.as === "user" ? "achen" : s.as}@${host}:~$ `;
}
function runCmd(cmd) {
  const s = S.sess, c = cmd.trim(), lc = c.toLowerCase(), admin = s.as === "admin";
  s.lines.push(prompt() + c);
  const out = (t) => t.split("\n").forEach((l) => s.lines.push(l));
  if (!c) return;
  if (lc === "clear" || lc === "cls") s.lines = [];
  else if (lc === "exit") { S.sess = null; renderSession(); toast("Shell closed"); return; }
  else if (lc === "whoami") out(S.eos === "windows" ? (admin ? "nt authority\\system" : "contoso\\achen") : admin ? "root" : "achen");
  else if (lc === "hostname") out(S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01");
  else if (/^(get-process|ps|tasklist)/.test(lc)) out(PROCS.slice(70, 78).map((p) => `${String(p.pid).padStart(6)}  ${p.name.padEnd(28)} ${p.cpu.toFixed(1).padStart(5)}%  ${String(p.mem).padStart(5)} MB`).join("\n"));
  else if (/^(dir|ls|get-childitem)/.test(lc)) out(admin ? "Program Files\nProgram Files (x86)\nUsers\nWindows" : "Desktop\nDocuments\nDownloads\nOneDrive - Contoso\nPictures");
  else if (/restart-service|net stop|systemctl restart/.test(lc)) out(admin ? "" : "Access is denied. Open the shell as Administrator to change services.");
  else if (lc === "help") out("Mockup commands: whoami, hostname, dir / ls, Get-Process / ps, Restart-Service Spooler, cls / clear, exit");
  else out(S.eos === "windows" && s.shell !== "Command Prompt" ? `${c.split(" ")[0]} : The term '${c.split(" ")[0]}' is not recognized in this mockup. Try help.` : `${c.split(" ")[0]}: command not found (mockup). Try help.`);
}
// Show as many session tabs as fit the window. Admin Center, More and + always
// stay; the oldest tabs move under More first.
function fitTabs() {
  let bar = $("#session .stabs"); if (!bar) return;
  const put = (n) => { S._tabN = n; const t = document.createElement("div"); t.innerHTML = sessTabs(); const nb = t.firstElementChild; bar.replaceWith(nb); bar = nb; return nb; };
  let n = S.sessions.length, b = put(n);
  while (n > 0 && b.scrollWidth > b.clientWidth + 1) b = put(--n);
  icons();
}
function renderSession() {
  let el = $("#session"); if (!el) { el = document.createElement("div"); el.id = "session"; ($("#frame") || document.body).appendChild(el); }
  document.body.classList.toggle("stabs-on", !!S._in);
  // A session fades in only when it comes to the front, not on every redraw.
  const vk = S.sess ? S.sess.id : null, same = vk === S._vk; S._vk = vk;
  if (same) redraw(el, S._in ? sessTabs() + sessionView() : ""); else el.innerHTML = S._in ? sessTabs() + sessionView() : ""; fitTabs(); icons();
  if (S.view == null && $("#app") && $("#app").innerHTML) render();
  const ti = $("#tin"); if (ti && !(S.sess && S.sess.drawer)) { ti.focus(); const t = $("#term"); t.scrollTop = t.scrollHeight; }
}

/* ---------- other pages ---------- */
const ENDPOINTS_BASE = (() => {
  const names = ["LT-AVERY-01", "LT-BLAKE-02", "LT-CASEY-01", "DT-FRONTDESK", "LT-DANA-03", "MB-ELI", "DT-LAB-04", "LT-FINN-01", "MB-GRACE", "LT-HUGO-02", "DT-SHIP-01", "SRV-FILE01", "SRV-DB01", "LT-IVY-01", "MB-JUNO", "LT-KAI-02", "DT-LAB-07", "LT-LENA-01", "SRV-WEB01", "LT-MILO-03"];
  return names.map((n, i) => ({ n, os: n.startsWith("MB") ? "macOS 15.2" : n.startsWith("SRV") ? (i % 2 ? "Ubuntu 24.04" : "Windows Server 2025") : n === "DT-LAB-04" ? "Ubuntu 24.04" : "Windows 11 Pro", ou: n.startsWith("SRV") ? "Servers" : n.startsWith("DT-LAB") ? "Lab" : "Staff/Laptops", user: n.startsWith("SRV") ? "—" : ["Avery Chen", "Blake Diaz", "Casey Okafor", "Front desk", "Dana Weiss", "Eli Novak", "—", "Finn Lund", "Grace Ito", "Hugo Brandt"][i % 10], online: rng() > .2, ok: n !== "LT-DANA-03" && n !== "DT-LAB-07", seen: pick(["Just now", "2 min ago", "14 min ago", "1 h ago", "Yesterday"]) }));
})();
const ENDPOINTS = [{ n: "LT-NOAH-05", os: "Windows 11 Pro", ou: "Staff/Laptops", user: "Noah Berg", online: false, ok: true, seen: "3 days ago", org: "contoso", left: true }, { n: "PX-RILEY", os: "Android 15", ou: "Staff/Phones", user: "Riley Park", online: true, ok: true, seen: "Just now", org: "contoso" }, { n: "GX-FLOOR2", os: "Android 14", ou: "Staff/Phones", user: "Shared (floor 2)", online: false, ok: true, seen: "5 h ago", org: "contoso" }, ...ENDPOINTS_BASE.map((e) => ({ ...e, org: "contoso", tamper: e.n === "LT-AVERY-01" ? "Agent service stopped 2 h ago (restarted 5 s later)" : e.n === "DT-LAB-07" ? "Service definition edited yesterday (restored)" : "" })),  ...[["FB-LT-014", "fabrikam", "Windows 11 Pro", "Pia Holm", true, false], ["FB-SRV-01", "fabrikam", "Windows Server 2025", "—", true, false], ["FB-LT-002", "fabrikam", "macOS 15.2", "Leo Brandt", true, true], ["NW-DT-01", "northwind", "Windows 11 Pro", "Omar Haddad", true, true], ["NW-LT-07", "northwind", "Windows 11 Pro", "Ines Moreau", false, true], ["TT-POS-02", "tailspin", "Windows 11 IoT", "Store 1", false, false], ["TT-OFFICE", "tailspin", "Windows 11 Pro", "Sam Ortiz", true, true], ["WD-XRAY-PC", "woodgrove", "Windows 11 Pro", "Imaging room", true, false], ["WD-FRONT-01", "woodgrove", "Windows 11 Pro", "Reception", true, true]].map(([n, org, os, user, online, ok]) => ({ n, org, os, user, online, ok, ou: "Computers", seen: "2 h ago" }))];
const USERS = [["Avery Chen", "achen", "Shipping", "Staff", "Active", "Today 08:12"], ["Blake Diaz", "bdiaz", "Sales", "Staff", "Active", "Today 09:02"], ["Casey Okafor", "cokafor", "Finance", "Staff", "Locked out", "Today 10:31"], ["Dana Weiss", "dweiss", "Marketing", "Staff", "Active", "Today 08:47"], ["Eli Novak", "enovak", "Engineering", "Staff", "Password expired", "Yesterday"], ["Finn Lund", "flund", "Engineering", "Staff", "Active", "Today 07:58"], ["Grace Ito", "gito", "Design", "Staff", "Disabled", "3 weeks ago"], ["Jordan Smith", "jsmith", "IT", "IT", "Active", "Now"], ["Riley Park", "rpark", "IT", "IT", "Active", "Now"]];
function usersPage() {
  const tech = limited();
  const list = USERS.filter((u) => !tech || u[3] === "Staff");
  return `<div class="ph"><div><h1>Users</h1><p>${tech ? "Accounts in your scope (Staff OU). You can reset passwords and unlock accounts; Domain Admins manage the rest." : "Everyone with a directory account."}</p></div>${tech ? "" : `<button class="btn pri" data-act="other">${ic("plus")}New user</button>`}</div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search by name, user name or department")}<select class="in" style="width:auto"><option>Any status</option><option>Locked out</option><option>Password expired</option><option>Disabled</option></select><span class="muted" style="font-size:12px"><span data-tcount>${list.length}</span> users</span></div>
  <table class="t"><thead><tr><th>Name</th><th>Department</th><th>Status</th><th class="num">Last sign-in</th><th></th></tr></thead><tbody>${list.map((u) => `<tr class="click" data-user="${u[0]}"><td><b style="font-weight:500">${u[0]}</b><div class="muted mono" style="font-size:11px">${u[1]}@corp.contoso.example</div></td><td class="muted">${u[2]}</td><td>${u[4] === "Active" ? `<span class="pill good">Active</span>` : u[4] === "Disabled" ? `<span class="pill">Disabled</span>` : `<span class="pill warn">${u[4]}</span>`}</td><td class="num muted">${u[5]}</td>
    <td class="num">${u[4] === "Locked out" ? `<button class="btn sm" data-act="toast-unlock">Unlock</button> ` : ""}${u[3] === "IT" && tech ? `<span class="muted" style="font-size:12px">${ic("lock", 'style="width:12px;height:12px"')} Admin account</span>` : `<button class="btn sm" data-act="reset-pw" data-u="${u[0]}">Reset password</button>`}${tech ? "" : ` <button class="btn sm ghost" data-act="other">More</button>`}</td></tr>`).join("")}</tbody></table></section>`;
}
function helpdeskPage() {
  const chats = [["Avery Chen", "LT-AVERY-01", "The printer on floor 2 says offline again.", "Riley Park", "10:01"], ["Dana Weiss", "LT-DANA-03", "My second monitor stopped working after the update.", "", "10:42"], ["Front desk", "DT-FRONTDESK", "Can't sign in to the scanner.", "", "10:38"], ["Blake Diaz", "LT-BLAKE-02", "Thanks, that fixed it!", "Jordan Smith", "Yesterday"], ["Hugo Brandt", "LT-HUGO-02", "Can I get Visio installed?", "Riley Park", "Yesterday"]];
  const sel = S.hdSel || 1;
  const c = chats[sel];
  return `<div class="ph"><div><h1>Help Desk</h1><p>Chats from the Contact IT window on endpoints. Users see the name and contact details of whoever picks up.</p></div><div class="tabs" style="margin:0"><button class="on">All open 5</button><button>Unassigned 2</button><button>Mine ${limited() ? 2 : 0}</button></div></div>
  <div class="grid2" style="grid-template-columns:minmax(0,1fr) minmax(0,1.6fr)">
    <section class="card" style="overflow:hidden"><div class="mbar">${sbox("Search chats")}</div>${chats.map((x, i) => `<div class="hdrow ${i === sel ? "on" : ""}" data-hd="${i}"><div class="spread"><b style="font-weight:500">${x[0]}</b><span class="muted" style="font-size:11px">${x[4]}</span></div><div class="muted" style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${x[2]}</div><div style="margin-top:3px">${x[3] ? `<span class="muted" style="font-size:11px">${x[3]}</span>` : `<span class="pill warn">Unassigned</span>`}</div></div>`).join("")}</section>
    ${card(`${c[0]} · ${c[1]}`, `<div class="stack" style="font-size:13px"><div style="background:var(--panel-2);border-radius:12px;padding:8px 12px;max-width:75%">${c[2]}<div class="muted" style="font-size:11px">${c[0]} · ${c[4]}</div></div>
      ${c[3] ? "" : callout("info", "Nobody has picked this up yet", "When you reply or assign it to yourself, the user sees your name, title, email, extension and hours at the top of their chat.")}
      <div class="row" style="flex-wrap:nowrap"><input class="in" placeholder="Reply to ${c[0]}…"><button class="btn pri" data-act="toast-reply">Send</button></div></div>`,
      { act: `<div class="row">${c[3] ? "" : `<button class="btn sm pri" data-act="toast-assign">Assign to me</button>`}<a class="btn sm" href="#endpoint">Open endpoint</a><button class="btn sm ghost" data-act="toast-close">Close chat</button></div>` })}
  </div>`;
}
/* Audit Log: every sign-in, change and remote action. [when, who, from, action, target, details, result, category] */
const AUDIT_CATS = [["signin", "Sign-in", "log-in"], ["remote", "Remote access", "monitor-play"], ["camera", "Camera & mic", "video"], ["config", "Settings changes", "settings-2"], ["directory", "Directory", "users"], ["privileged", "Privileged access", "key-round"], ["endpoint", "Endpoint events", "monitor"], ["helpdesk", "Help Desk", "ticket"], ["data", "Data and exports", "database"], ["system", "System and agents", "server"]];
const AUDIT = () => { const me = ME(), o = OTHER(); return [
  ["10:48:02", me, "10.0.4.21 · Chrome on Windows", "Signed in", "Admin Center", "Password + authenticator app (TOTP)", "Success", "signin"],
  ["10:47:31", o, "10.0.4.33 · Edge on Windows", "Started a live session", "DT-FRONTDESK", "Consent: Ask first · Kim Lee allowed · red bar shown · still open", "Success", "remote"],
  ["10:43:12", "Avery Chen", "LT-AVERY-01 · Endpoint Agent", "Requested to run an app as administrator", "Fluke Label Printer Setup.exe", "Reason: “Need the label printer for shipping” · ticket #1042", "Pending", "privileged"],
  ["10:41:09", "Sam Ito", "10.0.4.40 · Firefox on Linux", "Opened a remote shell", "LT-AVERY-01", "PowerShell 7 as SYSTEM · still open · 3 commands so far", "Success", "remote"],
  ["10:40:55", "Sam Ito", "10.0.4.40 · Firefox on Linux", "Ran a shell command", "LT-AVERY-01", "Get-PrinterDriver | Where Name -like '*Fluke*'", "Success", "remote"],
  ["10:38:30", me, "10.0.4.21 · Chrome on Windows", "Changed a setting", "Group Policy › Staff Defaults", "Endpoint Agent › Visibility: Hidden → Visible", "Success", "config"],
  ["10:36:40", me, "10.0.4.21 · Chrome on Windows", "Took a screenshot", "LT-AVERY-01", "Silent, not shown to the user · attached to ticket #1042 as an internal note", "Success", "remote"],
  ["10:35:52", me, "10.0.4.21 · Chrome on Windows", "Ended camera and microphone", "LT-AVERY-01", "Duration 3 min 02 s · no recording kept", "Success", "camera"],
  ["10:32:50", me, "10.0.4.21 · Chrome on Windows", "Opened camera and microphone", "LT-AVERY-01", "Consent: Ask first · Avery allowed · live indicator shown · AI analysis off", "Success", "camera"],
  ["10:31:10", me, "10.0.4.21 · Chrome on Windows", "Camera request declined", "LT-DANA-03", "Dana Weiss declined · nothing was captured", "Denied", "camera"],
  ["10:28:11", me, "10.0.4.21 · Chrome on Windows", "Observed the screen (view only)", "LT-AVERY-01", "4 min · consent policy: No prompt · nothing shown to the user", "Success", "remote"],
  ["10:24:40", me, "10.0.4.21 · Chrome on Windows", "Copied a file to the endpoint", "LT-AVERY-01", "fluke-driver-2.4.1.msi (18.2 MB) → C:\\Windows\\Temp · SHA-256 4be1…9c0a", "Success", "remote"],
  ["10:20:03", me, "10.0.4.21 · Chrome on Windows", "Ended a background session", "LT-AVERY-01", "Duration 6 min · as SYSTEM", "Success", "remote"],
  ["10:14:03", me, "10.0.4.21 · Chrome on Windows", "Started a background session", "LT-AVERY-01", "Hidden desktop as SYSTEM", "Success", "remote"],
  ["10:12:47", me, "10.0.4.21 · Chrome on Windows", "Ran a shell command", "LT-AVERY-01", "Restart-Service Spooler (as SYSTEM)", "Success", "remote"],
  ["10:05:18", "Avery Chen", "LT-AVERY-01 · Endpoint Agent", "Reopened a ticket", "#1031 VPN won't connect from home", "Closed → Reopened · reason given", "Success", "helpdesk"],
  ["10:01:30", "Riley Park", "10.0.4.33 · Edge on Windows", "Replied in a ticket", "#1042 Floor 2 printer offline again", "Sent by agent and email", "Success", "helpdesk"],
  ["09:58:44", "unknown", "203.0.113.77 · curl", "Sign-in failed", "admin@contoso.example", "Wrong password · 5th attempt · address blocked for 15 min", "Failed", "signin"],
  ["09:58:40", "System", "Management Server", "Blocked an address", "203.0.113.77", "Too many failed sign-ins (5 in 2 min)", "Success", "signin"],
  ["09:44:02", "Riley Park", "10.0.4.33 · Edge on Windows", "Unlocked an account", "Casey Okafor (cokafor)", "Locked after 5 bad passwords at 09:31", "Success", "directory"],
  ["09:40:19", "Riley Park", "10.0.4.33 · Edge on Windows", "Reset a password", "Eli Novak (enovak)", "Must change at next sign-in", "Success", "directory"],
  ["09:30:00", o, "10.0.4.33 · Edge on Windows", "Changed group membership", "Finance Share Users", "Added Casey Okafor", "Success", "directory"],
  ["09:22:05", me, "10.0.4.21 · Chrome on Windows", "Changed a setting", "LT-BLAKE-02 › Endpoint Agent visibility", "Visible → Hidden (overrides Group Policy)", "Success", "config"],
  ["09:21:30", o, "10.0.4.33 · Edge on Windows", "Switched user in a session", "LT-AVERY-01", "Background session: Avery Chen → Marco Ruiz (disconnected session)", "Success", "remote"],
  ["09:20:41", me, "10.0.4.21 · Chrome on Windows", "Changed a setting", "LT-DANA-03 › odadmin on sign-in screen", "Hidden → Visible on this computer", "Success", "config"],
  ["09:12:26", o, "10.0.4.33 · Edge on Windows", "Changed a setting", "Settings › Sign-in & security", "Session timeout: 8 h → 4 h", "Success", "config"],
  ["09:05:00", o, "10.0.4.33 · Edge on Windows", "Changed a Remote Access Rule", "Shipping and warehouse", "Consent: Ask first → No prompt (business hours)", "Success", "config"],
  ["08:31:00", "System", "Management Server", "Applied a policy", "128 endpoints", "Staff Defaults · 126 succeeded, 2 pending restart", "Success", "system"],
  ["08:15:12", me, "10.0.4.21 · Chrome on Windows", "Signed in from a new device", "Admin Center", "New browser on 10.0.4.21 · you were emailed", "Success", "signin"],
  ["08:02:47", "System", "LT-HUGO-02", "Endpoint Agent updated", "LT-HUGO-02", "0.16.2 → 0.17.0", "Success", "system"],
  ["Yesterday 17:31", me, "10.0.4.21 · Chrome on Windows", "Signed out", "Admin Center", "Signed out manually", "Success", "signin"],
  ["Yesterday 17:02", "Riley Park", "10.0.4.33 · Edge on Windows", "Session timed out", "Admin Center", "Idle for 30 min · signed out automatically", "Success", "signin"],
  ["Yesterday 16:20", me, "10.0.4.21 · Chrome on Windows", "Viewed the LAPS password", "SRV-FILE01", "odadmin · shown for 30 s · rotates after use", "Success", "privileged"],
  ["Yesterday 15:48", "Riley Park", "10.0.4.33 · Edge on Windows", "Tried to open a page without permission", "Settings › Backup & Restore", "Role Help Desk Tier 1 doesn't include Backups", "Denied", "privileged"],
  ["Yesterday 14:10", me, "10.0.4.21 · Chrome on Windows", "Exported data", "Endpoints (all, 231 rows)", "CSV download", "Success", "data"],
  ["Yesterday 09:05", me, "10.0.4.21 · Chrome on Windows", "Granted temporary permission", "Riley Park", "Remote shell until 17:00", "Success", "privileged"],
  ["Yesterday 02:00", "System", "Management Server", "Backup finished", "Offsite to Backblaze B2", "4.2 GB · encrypted · verified", "Success", "data"],
  ["10:52:10", me, "10.0.4.21 · Chrome on Windows", "Blacked out the screen", "LT-AVERY-01", "With message “Contoso IT is working on your computer…” · keyboard and mouse blocked · during a background session", "Success", "remote"],
  ["10:50:30", me, "10.0.4.21 · Chrome on Windows", "Started a packet capture", "LT-AVERY-01 · Wi-Fi", "Filter host 192.168.1.30 and port 9100 · headers only · stops after 5 min", "Success", "remote"],
  ["10:44:10", "Monitoring", "Management Server", "Endpoint offline (endpoint.offline)", "GX-FLOOR2", "No check-in for over 4 h (phone threshold); last check-in 5 h ago", "Warning", "endpoint"],
  ["08:40:03", "Endpoint Agent", "LT-AVERY-01 · Windows", "Tamper event (endpoint.tamper)", "LT-AVERY-01", "Agent service stopped: the OpenDirectory Endpoint Agent service was stopped (service_stopped) · restarted 5 s later", "Warning", "endpoint"],
  ["Yesterday 16:12", "Endpoint Agent", "DT-LAB-07 · Ubuntu", "Tamper event (endpoint.tamper)", "DT-LAB-07", "Service definition changed: /etc/systemd/system/opendirectory-agent.service was edited; the agent restored it", "Warning", "endpoint"],
  ["Yesterday 09:30", "Endpoint Agent", "LT-NOAH-05 · Windows", "Left management (endpoint.unenroll)", "LT-NOAH-05", "opendirectory-agent unenroll, by nberg (command line), with a valid unenroll code · credential revoked", "Success", "endpoint"],
  ["Yesterday 09:21", "Jordan Smith", "10.0.4.21 · Chrome on Windows", "Generated an unenroll code (endpoint.unenroll_code)", "LT-NOAH-05", "Valid for 72 hours", "Success", "endpoint"],
  ["Yesterday 09:05", "Endpoint Agent", "LT-NOAH-05 · Windows", "Tamper event (endpoint.tamper)", "LT-NOAH-05", "Unenroll without a valid code blocked: opendirectory-agent uninstall --purge, by nberg (command line)", "Denied", "endpoint"],
  ["10:46:55", "Avery Chen", "LT-AVERY-01 · Windows", "Unlocked the computer", "LT-AVERY-01", "Windows Hello PIN · session 1", "Success", "endpoint"],
  ["10:30:02", "Avery Chen", "LT-AVERY-01 · Windows", "Locked the computer", "LT-AVERY-01", "Win+L", "Success", "endpoint"],
  ["09:47:20", "Marco Ruiz", "LT-AVERY-01 · Windows", "Disconnected (switched user)", "LT-AVERY-01", "Session 2 stays signed in · apps keep running", "Success", "endpoint"],
  ["08:44:13", "Marco Ruiz", "LT-AVERY-01 · Windows", "Signed in at the computer", "LT-AVERY-01", "Password · session 2", "Success", "endpoint"],
  ["08:12:04", "Avery Chen", "LT-AVERY-01 · Windows", "Signed in at the computer", "LT-AVERY-01", "Windows Hello face · session 1", "Success", "endpoint"],
  ["08:09:40", "System", "LT-AVERY-01 · Endpoint Agent", "Agent started", "LT-AVERY-01", "0.17.0 · checked in 6 s after boot", "Success", "endpoint"],
  ["08:09:31", "System", "LT-AVERY-01 · Windows", "Started up", "LT-AVERY-01", "Cold boot · Fast Startup off · boot took 22 s", "Success", "endpoint"],
  ["08:07:55", "System", "LT-DANA-03 · Windows", "Woke from sleep", "LT-DANA-03", "Lid opened · slept 14 h 40 min", "Success", "endpoint"],
  ["07:58:12", "System", "TT-POS-02 · Windows", "Shut down unexpectedly", "TT-POS-02", "Power was lost (Kernel-Power 41) · not shut down cleanly", "Failed", "endpoint"],
  ["Yesterday 18:02", "Avery Chen", "LT-AVERY-01 · Windows", "Shut down", "LT-AVERY-01", "From the Start menu · clean shutdown", "Success", "endpoint"],
  ["Yesterday 18:01", "Avery Chen", "LT-AVERY-01 · Windows", "Signed out", "LT-AVERY-01", "Session 1", "Success", "endpoint"],
  ["Yesterday 17:25", "System", "LT-DANA-03 · Windows", "Went to sleep", "LT-DANA-03", "Lid closed · on battery 64%", "Success", "endpoint"],
  ["Yesterday 13:40", "System", "LT-AVERY-01 · Windows", "Woke from sleep", "LT-AVERY-01", "Power button · slept 38 min", "Success", "endpoint"],
  ["Yesterday 13:02", "System", "LT-AVERY-01 · Windows", "Went to sleep", "LT-AVERY-01", "Idle 15 min (power plan)", "Success", "endpoint"],
  ["Yesterday 03:12", "System", "SRV-FILE01 · Windows Server", "Restarted", "SRV-FILE01", "Windows Update KB5048667 · in the maintenance window", "Success", "endpoint"],
].sort((a, b) => audKey(b[0]) - audKey(a[0])); };
const audKey = (w) => { const y = w.startsWith("Yesterday"); const [h, m, sec] = w.replace("Yesterday ", "").split(":").map(Number); return (y ? 0 : 1e6) + h * 3600 + m * 60 + (sec || 0); };
function auditPage() {
  const F = S.audF || (S.audF = { cat: "", res: "" }), all = AUDIT(), catOf = (k) => AUDIT_CATS.find((c) => c[0] === k);
  const rows = all.filter((r) => (!F.cat || r[7] === F.cat) && (!F.res || r[6] === F.res || (F.res === "FD" && (r[6] === "Failed" || r[6] === "Denied"))));
  const cnt = (f) => all.filter(f).length;
  const kpi = (n, l, sub, tone, cat, res) => `<button class="kpi ${tone || ""}" data-audf="${cat || ""}|${res || ""}"><span class="kv">${n}</span><span class="kl">${l}</span><span class="ks">${sub}</span></button>`;
  const resPill = (r) => `<span class="pill ${r === "Success" ? "" : r === "Failed" || r === "Denied" ? "bad" : "warn"}">${r}</span>`;
  const open = S.audRow != null ? all[S.audRow] : null;
  return `<div class="ph"><div><h1>Audit Log</h1><p>Every sign-in, setting change and remote action by admins, technicians, users and the system. ${limited() ? "You see entries for your scope and your own actions." : "Entries can't be edited or deleted; each one is hash-chained to the one before it."}</p></div><div class="row"><button class="btn" data-act="toast-export">${ic("download")}Export CSV or JSON</button>${limited() ? "" : `<button class="btn" data-act="toast-mock">${ic("send")}Stream to SIEM (syslog)</button>`}</div></div>
  <div class="kpis">${kpi(cnt((r) => r[7] === "signin" && r[6] === "Success"), "Sign-ins and sign-outs", "Today and yesterday", "", "signin")}${kpi(cnt((r) => r[6] === "Failed" || r[6] === "Denied"), "Failed or denied", "Sign-ins, permissions, consent", cnt((r) => r[6] === "Failed") ? "bad" : "", "", "FD")}${kpi(cnt((r) => r[7] === "remote"), "Remote actions", "Sessions, shells, screenshots, files", "", "remote")}${kpi(cnt((r) => r[7] === "camera"), "Camera & mic", "Opened, ended, declined", "", "camera")}${kpi(cnt((r) => r[7] === "config"), "Settings changes", "With the old and new value", "", "config")}</div>
  <section class="card"><div class="mbar" style="padding-top:14px;flex-wrap:wrap">${sbox("Search by person, address, endpoint or action")}
    <div class="seg2"><button class="${!F.cat ? "on" : ""}" data-audf="|${F.res}">All</button>${AUDIT_CATS.map(([k, l]) => `<button class="${F.cat === k ? "on" : ""}" data-audf="${k}|${F.res}">${l} <span>${cnt((r) => r[7] === k)}</span></button>`).join("")}</div>
    <select class="in" style="width:auto" data-audres><option value="">Any result</option>${["Success", "Failed", "Denied", "Pending"].map((x) => `<option ${F.res === x ? "selected" : ""}>${x}</option>`).join("")}</select>
    <select class="in" style="width:auto"><option>Anyone</option><option>${ME()}</option><option>${OTHER()}</option><option>Sam Ito</option><option>Users</option><option>System</option></select>
    <select class="in" style="width:auto"><option>Last 24 hours</option><option>Last 7 days</option><option>Last 30 days</option><option>Last 365 days</option><option>Custom range…</option></select>
    <span class="muted" style="font-size:12px"><span data-tcount>${rows.length}</span> entries</span></div>
  <table class="t sticky"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th><th>Result</th></tr></thead><tbody>${rows.map((r) => { const i = all.indexOf(r), c = catOf(r[7]); return `<tr class="click" data-audrow="${i}"><td class="muted mono" style="white-space:nowrap;font-size:12px">${r[0]}</td><td style="white-space:nowrap">${r[1] === "System" || r[1] === "unknown" ? `<span class="muted">${r[1] === "System" ? "System" : "Unknown"}</span>` : esc(r[1])}<div class="muted" style="font-size:11px">${esc(r[2])}</div></td><td><span class="aud-c" title="${c[1]}">${ic(c[2])}</span>${esc(r[3])}</td><td>${esc(r[4])}</td><td class="muted" style="font-size:12px">${esc(r[5]).replace(" → ", " <b>→</b> ")}</td><td>${resPill(r[6])}</td></tr>`; }).join("") || `<tr><td colspan="6"><div class="empty" style="padding:20px"><p>No entries match.</p></div></td></tr>`}</tbody></table></section>
  <p class="muted" style="font-size:11.5px;margin-top:8px">Recorded: sign-ins, sign-outs, failed sign-ins, timeouts and new devices; every setting, policy, rule and role change with the old and new value; every remote session, observe, shell command, file transfer, screenshot and camera or microphone use with start, end and consent; password, LAPS and vault views; exports, backups and restores; agent installs and updates. Kept for 1 year by default (Settings › Audit Log).</p>
  ${open ? `<div class="sp-scrim" data-act="aud-close"></div><aside class="spanel" role="dialog" aria-label="Audit entry"><header style="padding:16px 18px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px"><span class="aud-c">${ic(catOf(open[7])[2])}</span><b>${esc(open[3])}</b><span style="flex:1"></span>${resPill(open[6])}<button class="btn sm ghost iconb" data-act="aud-close" aria-label="Close">${ic("x")}</button></header>
    <div style="padding:16px 18px;overflow:auto;display:grid;gap:10px;font-size:13px">${[["When", `Today ${open[0]}`.replace("Today Yesterday", "Yesterday")], ["Who", open[1]], ["From", open[2]], ["Target", open[4]], ["Details", open[5]], ["Category", catOf(open[7])[1]], ["Result", open[6]], ["Event ID", `evt_${(7340 + S.audRow * 37).toString(16)}a9c${S.audRow}`], ["Session", open[7] === "remote" || open[7] === "camera" ? `sess_${(5120 + S.audRow).toString(16)} · start and end are linked` : "—"], ["Integrity", "Hash-chained · verified"]].map(([k, v]) => `<div class="prow"><span class="pl">${k}</span><span>${esc(v)}</span></div>`).join("")}
    <div class="row" style="margin-top:6px"><button class="btn sm" data-act="toast-mock">${ic("filter")}More from ${esc(open[1] === "unknown" ? "this address" : open[1])}</button><button class="btn sm" data-act="toast-mock">${ic("copy")}Copy as JSON</button></div></div></aside>` : ""}`;
}
function profilePage() {
  const tech = limited();
  const me = tech ? { n: "Riley Park", t: "Help Desk Technician", e: "riley.park@contoso.example", x: "4105", i: "RP" } : { n: "Jordan Smith", t: "IT Support Technician", e: "jordan.smith@contoso.example", x: "4102", i: "JS" };
  const ev = [["Admin requests from users", 1, 1, 1], ["New Help Desk chats", 1, 0, 1], ["Replies in my chats", 1, 0, 1], ["Endpoints out of compliance", 1, 1, 0], ["Failed backups", tech ? 0 : 1, tech ? 0 : 1, 0], ["Sign-in to my account from a new device", 1, 1, 1]];
  return `<div class="ph"><div><h1>My profile</h1><p>How you appear to users in Contact IT and to other admins, and how OpenDirectory reaches you.</p></div></div>
  <div class="grid2"><div class="stack">
    ${card(`${ic("user")}Profile`, `<div class="row" style="gap:14px;margin-bottom:14px"><div class="av" style="width:56px;height:56px;font-size:18px;${tech ? "background:linear-gradient(160deg,#ffb35c,#e8590c)" : ""}">${me.i}</div><div><button class="btn sm" data-act="toast-photo">Change photo</button> <button class="btn sm ghost">Remove</button></div></div>
      <div class="grid2" style="gap:12px"><label class="f"><span>Display name</span><input class="in" value="${me.n}"></label><label class="f"><span>Job title</span><input class="in" value="${me.t}"></label>
      <label class="f"><span>Email</span><input class="in" value="${me.e}"></label><label class="f"><span>Phone or extension</span><input class="in" value="ext. ${me.x}"></label>
      <label class="f"><span>Working hours</span><input class="in" value="Mon–Fri 8:00–17:00"></label><label class="f"><span>Location</span><input class="in" value="HQ, floor 3"></label></div>
      <div class="row end" style="margin-top:12px"><button class="btn pri" data-act="toast-saved">Save</button></div>`)}
    ${card(`${ic("life-buoy")}Help Desk`, `<label class="f"><span>Status</span><div class="tabs" style="margin:0">${["Available", "Busy", "Away"].map((x, i) => `<button class="${i === 0 ? "on" : ""}">${x}</button>`).join("")}</div></label>
      <div class="grid2" style="gap:12px;margin-top:12px"><label class="f"><span>Go away automatically after</span><select class="in"><option>15 minutes idle</option><option>30 minutes idle</option><option>Never</option></select></label><label class="f"><span>Chats at once</span><select class="in"><option>3</option><option>5</option><option>No limit</option></select></label></div>
      <p class="muted" style="font-size:12px;margin:10px 0 0">Users see this in Contact IT:</p>
      <div style="display:flex;gap:10px;align-items:center;padding:10px;border-radius:10px;background:var(--panel-2);margin-top:6px"><div class="av" style="width:36px;height:36px;${tech ? "background:linear-gradient(160deg,#ffb35c,#e8590c)" : ""}">${me.i}</div><div style="font-size:12px"><b>${me.n}</b> is helping you <span class="good">● Online</span><div class="muted">${me.t} · Contoso IT</div><div>${me.e} · ext. ${me.x}</div><div class="muted">Mon–Fri 8:00–17:00 · usually replies within 15 min</div></div></div>`)}
  </div><div class="stack">
    ${card(`${ic("bell")}Notifications`, `<table class="t"><thead><tr><th>Tell me about</th><th class="num">In the app</th><th class="num">Email</th><th class="num">Phone app</th></tr></thead><tbody>${ev.map(([l, a, b, c]) => `<tr><td>${l}</td>${[a, b, c].map((v) => `<td class="num"><input type="checkbox" ${v ? "checked" : ""} aria-label="${l}"></td>`).join("")}</tr>`).join("")}</tbody></table>
      <div style="padding:12px 18px">${sw("quiet", true, "Quiet hours 19:00–07:00 (only security alerts come through)")}</div>`, { flush: true })}
    ${card(`${ic("globe")}Language and region`, `<div class="grid2" style="gap:12px"><label class="f"><span>Language</span><select class="in"><option>English</option></select><small>More languages are coming.</small></label><label class="f"><span>Time zone</span><select class="in"><option>America/New_York (EST)</option><option>Europe/London (GMT)</option></select></label><label class="f"><span>Date format</span><select class="in"><option>8 Dec 2026</option><option>12/08/2026</option><option>2026-12-08</option></select></label><label class="f"><span>Time format</span><select class="in"><option>24-hour</option><option>12-hour</option></select></label></div>`)}
    ${card(`${ic("shield-check")}Account`, `<dl class="rows"><dt>Role</dt><dd>${tech ? "Help Desk Tier 1 · Staff OU" : "Domain Admin"}</dd><dt>Two-step sign-in</dt><dd class="good">On</dd><dt>Password</dt><dd>Changed 14 October 2026</dd></dl><div class="row" style="margin-top:12px">${tech ? "" : `<a class="btn" href="#security">Sign-in &amp; security</a>`}<a class="btn" href="#appearance">Appearance</a><button class="btn dng" data-act="toast-signout">Sign out</button></div>`)}
  </div></div>`;
}

/* ---------- generic list search ---------- */
const sbox = (ph) => `<div class="search2">${ic("search")}<input data-tsearch placeholder="${ph}" aria-label="${ph}"></div>`;
function tfilter(input) {
  const scope = input.closest("section, .card, .sheet") || document;
  const q = input.value.trim().toLowerCase();
  let shown = 0, total = 0;
  scope.querySelectorAll("tbody tr, .hdrow, .srow").forEach((r) => { if (r.dataset.nomatch) return; total++; const ok = !q || r.textContent.toLowerCase().includes(q); r.style.display = ok ? "" : "none"; if (ok) shown++; });
  let nm = scope.querySelector(".nomatch");
  if (!shown && total) { if (!nm) { nm = document.createElement("div"); nm.className = "nomatch empty"; nm.style.padding = "20px"; (scope.querySelector("table") || scope).after(nm); } nm.textContent = `Nothing matches “${input.value}”.`; } else if (nm) nm.remove();
  const cnt = scope.querySelector("[data-tcount]"); if (cnt) cnt.textContent = q ? `${shown} of ${total}` : `${total}`;
  scope.querySelectorAll(".morebar").forEach((b) => { b.style.display = q ? "none" : ""; });
  if (!q) collapseLists(scope);
}

/* ---------- long lists start short ---------- */
const LIMIT = 8;
S.exp = {};
function collapseLists(root) {
  const groups = new Set();
  (root || $("#app")).querySelectorAll("tbody").forEach((tb) => groups.add(tb));
  (root || $("#app")).querySelectorAll(".hdrow, .srow").forEach((r) => r.parentElement && groups.add(r.parentElement));
  let i = 0;
  groups.forEach((g) => {
    const key = S.route + ":" + (S.tk || "") + ":" + S.etab + ":" + S.mtab + ":" + (i++);
    const items = [...g.children].filter((r) => r.matches("tr, .hdrow, .srow") && !r.dataset.nomatch);
    const scope = g.closest("section, .card, .sheet, .drawer");
    const searching = scope && [...scope.querySelectorAll("[data-tsearch]")].some((x) => x.value.trim());
    const next = g.closest("table") ? g.closest("table").nextElementSibling : g.nextElementSibling;
    if (next && next.classList.contains("morebar")) next.remove();
    const lim = +(g.dataset.limit || LIMIT);
    if (items.length <= lim || searching) { if (!searching) items.forEach((r) => { r.style.display = ""; }); return; }
    const open = !!S.exp[key];
    items.forEach((r, n) => { r.style.display = open || n < lim ? "" : "none"; });
    const bar = document.createElement("div"); bar.className = "morebar";
    bar.innerHTML = `<button class="btn sm ghost" data-more="${key}">${open ? "Show fewer" : `Show all ${items.length}`}</button><span class="muted" style="font-size:11.5px">${open ? "" : `Showing ${lim} of ${items.length}`}</span>`;
    (g.closest("table") || g).after(bar);
  });
}

/* ---------- remote access rules ---------- */
S.rules = [
  { id: 1, on: true, name: "Servers and kiosks", cond: [["Computer type", "is", "Server, Kiosk"]], action: "connect", who: "Anyone in IT" },
  { id: 2, on: true, name: "Shipping and warehouse", cond: [["Department", "is", "Shipping, Warehouse"], ["Computer type", "is", "Laptop, Desktop"]], action: "connect", who: "Anyone in IT" },
  { id: 3, on: true, name: "Executives and HR", cond: [["Security group", "is", "Executives, HR"]], action: "ask", who: "Domain Admins only" },
  { id: 4, on: true, name: "Fabrikam (managed customer)", cond: [["Company", "is", "Fabrikam Inc."]], action: "notify", who: "Anyone in IT" },
  { id: 5, on: true, name: "Interns' computers", cond: [["Job title", "contains", "Intern"]], action: "connect", who: "Anyone in IT" },
];
const ACTION = { connect: ["Connect without asking", "The user sees “IT is connected” the whole time"], notify: ["Connect and notify", "A notification when IT connects, plus the bar"], ask: ["Ask the user first", "Allow or Decline; nothing starts without an answer"] };
function consentFor() { const r = S.rules.find((x) => x.on && x.id === 2); return r ? { rule: r.name, action: r.action } : { rule: "Default for everyone else", action: "ask" }; }
function capLabel(cap) { return cap === "cam" ? "Camera" : cap === "mic" ? "Microphone" : "Camera and microphone"; }
function rulesPage() {
  const rows = S.rules.map((r, i) => `<tr><td class="muted" style="width:30px">${i + 1}</td><td><b style="font-weight:500">${esc(r.name)}</b><div style="margin-top:4px">${r.cond.map(([f, o, v]) => `<span class="pill" style="margin:0 4px 3px 0">${f} ${o} ${esc(v)}</span>`).join("")}</div></td>
    <td><b style="font-weight:500">${ACTION[r.action][0]}</b><div class="muted" style="font-size:12px">${ACTION[r.action][1]}</div></td><td class="muted">${r.who}</td><td>${sw("rule-" + r.id, r.on, "")}</td><td class="num"><button class="btn sm" data-act="rule-edit" data-id="${r.id}">Edit</button></td></tr>`).join("");
  const c = consentFor();
  return `<div class="ph"><div><h1>Remote Access Rules</h1><p>Decide when IT can connect to a live session without asking. Every connection still shows the user a red “IT is connected” bar, and is recorded in the Audit Log. The first matching rule wins.</p></div><button class="btn pri" data-act="rule-new">${ic("plus")}New rule</button></div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search rules")}<span class="muted" style="font-size:12px"><span data-tcount>${S.rules.length + 1}</span> rules</span></div>
  <table class="t"><thead><tr><th></th><th>Rule and conditions</th><th>Live sessions</th><th>Who can connect</th><th>On</th><th></th></tr></thead><tbody>${rows}
  <tr><td class="muted">${S.rules.length + 1}</td><td><b style="font-weight:500">Default for everyone else</b></td><td><b style="font-weight:500">Ask the user first</b></td><td class="muted">Anyone in IT</td><td></td><td class="num"><button class="btn sm" data-act="rule-edit" data-id="0">Edit</button></td></tr></tbody></table></section>
  <div style="height:18px"></div>
  ${card(`${ic("flask-conical")}Test the rules`, `<div class="grid3" style="gap:12px"><label class="f"><span>User</span><select class="in"><option>Avery Chen · Shipping Coordinator · Shipping</option><option>Dana Weiss · Marketing Manager</option><option>Grace Ito · Design Intern</option></select></label><label class="f"><span>Computer</span><select class="in"><option>LT-AVERY-01 · Laptop</option><option>DT-FRONTDESK · Kiosk</option></select></label><label class="f"><span>Connecting as</span><select class="in"><option>Riley Park (Help Desk Tier 1)</option><option>Jordan Smith (Domain Admin)</option></select></label></div>
    <div style="margin-top:12px">${callout(c.action === "ask" ? "info" : "good", `${ACTION[c.action][0]} · rule “${c.rule}”`, ACTION[c.action][1] + ".")}</div>`)}
  <div style="height:18px"></div>
  ${card("Background sessions and shells", `<p class="ink2" style="margin:0">Rules cover live sessions, where the user can see the screen. Background sessions and remote shells never ask the user, because nothing appears on their screen. They need the Background session or Remote shell permission in Delegation of Control, and they're always in the Audit Log. Camera and microphone are different: they always show the user a live indicator that can't be turned off, even on a hidden endpoint — there is no silent camera or microphone mode.</p>`)}`;
}
function ruleSheet(r) {
  const fields = ["User", "Job title", "Department", "Security group", "Organizational unit", "Computer type", "Company", "Time of day"];
  const cond = r ? r.cond : [["Job title", "contains", ""]];
  sheet(`<header><h2>${r ? "Edit rule" : "New rule"}</h2><p>When every condition matches, this rule decides how live sessions start.</p></header><div class="bd">
    <label class="f"><span>Name</span><input class="in" value="${r ? esc(r.name) : "New rule"}"></label>
    <p class="codelbl" style="margin-top:14px">Conditions (all must match)</p>
    ${cond.map(([f, o, v]) => `<div class="row" style="flex-wrap:nowrap;margin-bottom:6px"><select class="in" style="flex:1">${fields.map((x) => `<option ${x === f ? "selected" : ""}>${x}</option>`).join("")}</select><select class="in" style="width:120px"><option ${o === "is" ? "selected" : ""}>is</option><option ${o === "contains" ? "selected" : ""}>contains</option><option>is not</option></select><input class="in" style="flex:1.4" value="${esc(v)}" placeholder="Value"><button class="btn sm ghost" aria-label="Remove">${ic("x")}</button></div>`).join("")}
    <button class="btn sm" style="margin-top:2px">${ic("plus")}Add condition</button>
    <div class="grid2" style="gap:12px;margin-top:14px"><label class="f"><span>Live sessions</span><select class="in">${Object.entries(ACTION).map(([k, [l]]) => `<option ${r && r.action === k ? "selected" : ""}>${l}</option>`).join("")}</select><small>The “IT is connected” bar always shows.</small></label><label class="f"><span>Who can connect</span><select class="in"><option>Anyone in IT</option><option ${r && r.who.startsWith("Domain") ? "selected" : ""}>Domain Admins only</option></select></label></div>
  </div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="rule-save">Save rule</button></footer>`, true);
}

/* ---------- session drawers ---------- */
const REMOTE_FILES = [["Desktop", "folder", "", ""], ["Documents", "folder", "", ""], ["Downloads", "folder", "", ""], ["shipping-labels-dec.xlsx", "file-spreadsheet", "84 KB", "Today 10:12"], ["FlukeLabelPrinter_Setup.exe", "file", "42.1 MB", "Today 10:40"], ["printer-error.png", "image", "312 KB", "Today 10:41"], ["dxdiag.txt", "file-text", "96 KB", "Yesterday"]];
function drawer() {
  const d = S.sess && S.sess.drawer; if (!d) return "";
  if (d === "clip") return `<aside class="drawer"><div class="spread"><b>${ic("clipboard")} Clipboard</b><button class="btn sm" data-act="drawer-close" aria-label="Close">${ic("x")}</button></div>
    <div style="margin:12px 0">${sw("clipsync", S.clipSync !== false, "Sync automatically both ways")}</div>
    <p class="codelbl">Paste on ${S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"}</p><textarea class="in" id="clipout" rows="3" placeholder="Paste or type text from your computer">\\\\fs01\\drivers\\fluke</textarea>
    <div class="row" style="margin:8px 0 16px"><button class="btn sm pri" data-act="clip-send">${ic("arrow-right")}Send to Avery's PC</button></div>
    <p class="codelbl">Copied on Avery's PC</p><div class="code"><span class="mono">Tracking 1Z999AA10123456784</span><button class="btn sm" data-copy="Tracking 1Z999AA10123456784">${ic("copy")}Copy here</button></div>
    <p class="codelbl" style="margin-top:14px">Recent</p><div class="srow muted" style="font-size:12px">→ sent “\\\\fs01\\drivers” 10:44</div><div class="srow muted" style="font-size:12px">← got “Error 0x0000011b” 10:41</div>
    <p class="muted" style="font-size:11px;margin-top:12px">Ctrl+C and Ctrl+V also work inside the session while sync is on.</p></aside>`;
  const tr = S.xfers || [];
  return `<aside class="drawer" style="width:380px"><div class="spread"><b>${ic("folder-sync")} Files</b><button class="btn sm" data-act="drawer-close" aria-label="Close">${ic("x")}</button></div>
    <p class="muted" style="font-size:11.5px;margin:6px 0 12px">Avery isn't notified. Every transfer is in the Audit Log.</p>
    <p class="codelbl">Send to ${S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"}</p>
    <label class="drop"><input type="file" id="fup" multiple hidden>${ic("upload")}<span>Drop files here or <u>choose files</u></span></label>
    <div class="row" style="margin:6px 0 16px;flex-wrap:nowrap"><span class="muted" style="font-size:12px;white-space:nowrap">Save to</span><input class="in mono" value="${S.eos === "windows" ? "C:\\Users\\achen\\Desktop" : "/Users/achen/Desktop"}" style="height:26px;font-size:11.5px"></div>
    <p class="codelbl">Get from ${S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"}</p>
    <div class="row" style="flex-wrap:nowrap;margin-bottom:6px"><input class="in mono" value="${S.eos === "windows" ? "C:\\Users\\achen\\Downloads" : "~/Downloads"}" style="height:26px;font-size:11.5px"><button class="btn sm" aria-label="Up">${ic("arrow-up")}</button></div>
    <div class="flist">${REMOTE_FILES.map(([n, i, sz, dt]) => `<div class="srow frow">${ic(i)}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${n}</span><span class="muted" style="font-size:11px">${sz}</span>${sz ? `<button class="btn sm" data-act="file-get" data-n="${n}" aria-label="Download ${n}">${ic("download")}</button>` : ""}</div>`).join("")}</div>
    ${tr.length ? `<p class="codelbl" style="margin-top:14px">Transfers</p>${tr.map((t) => `<div class="srow" style="display:block;font-size:12px"><div class="spread"><span>${t.dir === "up" ? "↑" : "↓"} ${esc(t.n)}</span><span class="muted">${t.p >= 100 ? "Done" : t.p + "%"}</span></div><div class="meter" style="margin-top:4px"><i style="width:${t.p}%"></i></div></div>`).join("")}` : ""}
  </aside>`;
}
function startXfer(n, dir) {
  S.xfers = S.xfers || []; const t = { n, dir, p: 0 }; S.xfers.unshift(t);
  const iv = setInterval(() => { t.p = Math.min(100, t.p + 20 + Math.round(Math.random() * 20)); renderSession(); if (t.p >= 100) { clearInterval(iv); toast(dir === "up" ? `${n} saved on Avery's PC` : `${n} saved to your Downloads`); } }, 350);
  renderSession();
}

/* ---------- learn (only what your role can do) ---------- */
const LEARN = [
  ["Remote desktop: live and background sessions", "monitor-play", "remote_desktop"], ["Copying text and files during a session", "folder-sync", "remote_desktop"], ["Working tickets: replies, notes and time", "ticket", "help_desk"], ["Chatting with users in Help Desk", "life-buoy", "help_desk"],
  ["Resetting passwords and unlocking accounts", "key-round", "reset_passwords"], ["Installing and updating apps", "package", "manage_software"], ["Approving app requests from users", "badge-check", "approve_apps"],
  ["Background sessions", "eye-off", "background_session"], ["Camera and microphone (always with a live indicator)", "video", "camera_mic"], ["Remote shell as user or administrator", "terminal", "remote_shell"], ["Running scripts from the Script Library", "scroll-text", "run_scripts"], ["Local admin passwords (LAPS)", "key", "read_laps"],
  ["Group Policy and GPO links", "shield-check", "edit_policy"], ["Remote Access Rules", "shield-half", "edit_policy"], ["Delegation of Control and temporary access", "shield-half", "edit_policy"], ["Backups and restores", "database-backup", "edit_policy"],
];
function learnPage() {
  const mine = LEARN.filter(([, , k]) => can(k));
  return `<div class="ph"><div><h1>Learn</h1><p>Short guides for what you can do in OpenDirectory${limited() ? " with your role" : ""}. ${mine.length} guides.</p></div></div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search guides")}</div><div class="learn">${mine.map(([t, i]) => `<div class="srow lcard">${ic(i)}<div><b style="font-weight:500">${t}</b><div class="muted" style="font-size:12px">4 min read · with a short video</div></div></div>`).join("")}</div></section>`;
}

/* ---------- tickets ---------- */
/* ---------- organizations (MSP) ---------- */
const MSP = "Northpoint IT Services";
const ORGS = [
  { id: "contoso", name: "Contoso Ltd", domain: "corp.contoso.example", eps: 214, users: 214, plan: "Managed Plus", hours: "12.5 of 40 h left", sla: "Business (1 h / 8 h)", techs: 4, health: "good" },
  { id: "fabrikam", name: "Fabrikam Inc.", domain: "ad.fabrikam.example", eps: 48, users: 52, plan: "Managed", hours: "3 of 10 h left", sla: "Standard (4 h / 2 d)", techs: 2, health: "warn" },
  { id: "northwind", name: "Northwind Traders", domain: "northwind.example", eps: 31, users: 29, plan: "Pay as you go", hours: "Billed hourly", sla: "Standard (4 h / 2 d)", techs: 2, health: "good" },
  { id: "tailspin", name: "Tailspin Toys", domain: "tailspin.example", eps: 12, users: 11, plan: "Managed", hours: "8 of 10 h left", sla: "Standard (4 h / 2 d)", techs: 1, health: "bad" },
  { id: "woodgrove", name: "Woodgrove Dental", domain: "woodgrove-dental.example", eps: 9, users: 14, plan: "Managed Plus", hours: "20 of 20 h left", sla: "Priority (30 min / 4 h)", techs: 2, health: "good" },
];
S.org = "contoso";
const orgOf = (id) => ORGS.find((o) => o.id === id) || { name: "All organizations", domain: "" };
const allOrgs = () => S.org === "all";
const inOrg = (x) => allOrgs() || x.org === S.org;

/* ---------- shell: sidebar + top bar ---------- */
function shell(content) {
  const settingsRoutes = ["security", "linked-devices", "updates", "appearance", "app-icon", "remote-access", "endpoint-notif", "endpoint-protection", "features"];
  const tech = limited();
  const TECH_OK = ["Overview", "Users", "Security Groups", "Endpoints", "Mobile Devices", "Tickets", "Calendar", "Help Desk chat", "Documentation", "Passwords", "My work", "Reports", "Script Library", "Audit Log"];
  // Hidden tools drop out of the sidebar. If only Reports is left of the
  // service desk, it moves under Monitoring.
  let navSecs = NAV.map(([sec, items]) => [sec, items.filter(([, l, r]) => !(r && routeOff(r))).map((x) => x[2] === "overview" && !featOn("tickets") ? ["layout-dashboard", "Overview", "overview"] : x)]);
  const sd = navSecs.find(([sec]) => sec === "Service Desk");
  if (sd && sd[1].length === 1) { navSecs = navSecs.map(([sec, items]) => sec === "Service Desk" ? [sec, []] : sec === "Monitoring" ? [sec, [...items, ...sd[1]]] : [sec, items]); }
  const nav = navSecs.map(([sec, items]) => [sec, S.role === "remote" ? items.filter(([, l]) => l === "Endpoints") : tech ? items.filter(([, l]) => TECH_OK.includes(l)) : items]).filter(([, items]) => items.length).map(([sec, items]) => `${sec ? `<h6>${sec}</h6>` : ""}${items.map(([i, l, r, isNew]) => {
    const on = r && (r === S.route || (r === "endpoints" && S.route === "endpoint") || (l === "Settings" && settingsRoutes.includes(S.route) && S.route !== "linked-devices"));
    const badge = l === "Tickets" ? `<span class="cnt2">${S.tickets.filter((t) => inOrg(t) && OPEN.includes(t.status)).length}</span>` : isNew ? `<span class="new">New</span>` : "";
    return `<a ${r ? `href="#${r}"` : `data-act="other"`} class="${on ? "on" : ""}" style="--sec:${SEC_COLOR[sec] || SEC_COLOR[""]}" tabindex="0" title="${l}">${ic(i)}${l}${badge}</a>`;
  }).join("")}`).join("");
  const o = orgOf(S.org);
  const orgMenu = S.menu2 === "org" ? orgSwitcher() : "";
  const timer = !featOn("tickets") ? "" : S.tk && S.tt.running ? `<button class="tpill" data-tk="${S.tk}" title="Time on #${S.tk}">● #${S.tk} <span id="ttop">${fmtT(S.tt.secs)}</span></button>` : S.tt.secs && S.tkLast ? `<button class="tpill off" data-tk="${S.tkLast}">${ic("timer", 'style="width:13px;height:13px"')} #${S.tkLast} paused</button>` : "";
  const newMenu = S.menu2 === "new" ? `<div class="menu2" style="right:0;left:auto;width:220px" role="menu">${[...(featOn("tickets") ? [["ticket", "Ticket", "nt-open"]] : []), ["user-plus", "User", "toast-mock"], ["key", "Enrollment token", "toast-mock"], ["terminal", "Script", "toast-mock"], ...(tech ? [] : [["building-2", "Organization", "org-new"]])].map(([i, l, a]) => `<button class="mi2" data-act="${a}">${ic(i)}<span><b>${l}</b></span></button>`).join("")}</div>` : "";
  const bell = S.menu2 === "bell" ? `<div class="menu2" style="right:0;left:auto;width:340px" role="menu"><div class="mh">Notifications</div>${[["key-round", "Avery Chen asks to run an installer as admin", "Contoso · 2 min ago", "endpoint"], ["alarm-clock", "#1031 resolution SLA breached", "Contoso · 25 min ago", "tickets"], ["ticket", "New ticket #2207 from Fabrikam", "Fabrikam · 31 min ago", "tickets"], ["shield-alert", "TT-POS-02 offline for 2 hours", "Tailspin · 1 h ago", "endpoints"]].filter(([i]) => featOn("tickets") || !["alarm-clock", "ticket"].includes(i)).map(([i, a, b, r]) => `<a class="mi2" href="#${r}">${ic(i)}<span><b style="font-weight:500">${a}</b><small>${b}</small></span></a>`).join("")}</div>` : "";
  const q = S.gq || "";
  const hits = q.length > 1 ? [...S.tickets.filter(() => featOn("tickets")).filter((t) => (`#${t.id} ${t.subj} ${t.contact}`).toLowerCase().includes(q.toLowerCase())).slice(0, 4).map((t) => [`#${t.id} ${t.subj}`, `Ticket · ${orgOf(t.org).name} · ${t.contact}`, `tk:${t.id}`]), ...ENDPOINTS.filter((e) => e.n.toLowerCase().includes(q.toLowerCase())).slice(0, 3).map((e) => [e.n, `Endpoint · ${orgOf(e.org).name}`, "endpoint"]), ...USERS.filter((u) => u[0].toLowerCase().includes(q.toLowerCase())).slice(0, 3).map((u) => [u[0], `User · ${u[2]}`, "users"])] : [];
  return `<aside class="side"><button class="orgbtn" data-act="org-menu" aria-haspopup="menu"><div class="logo">${allOrgs() ? ic("layers") : `<b style="font-size:12px">${o.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</b>`}</div><div style="flex:1;min-width:0;text-align:left"><div class="n">${o.name}</div><div class="d">${allOrgs() ? MSP : o.domain}</div></div>${ic("chevrons-up-down")}</button>${orgMenu}
    <button class="railmore" data-more-nav aria-label="All pages">${ic("menu")}More</button>
    <nav class="nav">${nav}</nav>
    <div class="foot"><a href="#learn" class="${S.route === "learn" ? "on" : ""}">${ic("book-open")}Learn</a>
      <div class="ver" data-go="updates">${S.upd.status === "available" ? `<span class="dot"></span>Update available: 0.18.0` : `${ic("circle-check")}Version 0.17.0 · up to date`}</div></div></aside>
    <div class="col"><header class="topbar">
      <div class="gsearch">${ic("search")}<input id="gq" value="${esc(q)}" placeholder="Search ${featOn("tickets") ? "tickets, " : ""}endpoints, users, ${allOrgs() ? "all organizations" : o.name}…" aria-label="Search everything"><kbd>Ctrl K</kbd>
        ${hits.length ? `<div class="menu2" style="top:34px;left:0;width:100%">${hits.map(([a, b, r]) => `<button class="mi2" data-hit="${r}"><span><b style="font-weight:500">${esc(a)}</b><small>${esc(b)}</small></span></button>`).join("")}</div>` : ""}</div>
      <span style="flex:1"></span>${timer}
      ${S.role === "remote" ? "" : `<span class="split"><button class="btn sm pri" data-act="new-menu">${ic("plus")}New</button>${newMenu}</span>`}
      <span class="split"><button class="btn sm ghost iconb" data-act="bell" aria-label="Notifications">${ic("bell")}<span class="bdot">${featOn("tickets") ? 4 : 2}</span></button>${bell}</span>
      <button class="me2" data-go="profile" title="My profile">${tech ? `<span class="av" style="width:26px;height:26px;background:linear-gradient(160deg,#ffb35c,#e8590c)">RP</span>` : `<span class="av" style="width:26px;height:26px">JS</span>`}<span class="muted" style="font-size:12px">${tech ? "Riley Park" : "Jordan Smith"}</span></button>
    </header>
    <main id="main"><div class="page" style="--sec:${secColor(S.route)}">${content}</div></main>
    <nav class="bnav" aria-label="Navigation">${[["layout-dashboard", "Overview", "overview", "Overview"], ["ticket", "Tickets", "tickets", "Tickets"], ["users", "Users", "users", "Users"], ["monitor", "Endpoints", "endpoints", "Endpoints"], ["shield-check", "Policy", "gpos", "Group Policy"], ["life-buoy", "Chat", "helpdesk", "Help Desk chat"]].filter(([, , r, nl]) => !routeOff(r) && (S.role === "remote" ? r === "endpoints" : tech ? TECH_OK.includes(nl) : true)).slice(0, 4).map(([i, l, r]) => `<a href="#${r}" class="${S.route === r || (r === "endpoints" && S.route === "endpoint") ? "on" : ""}">${ic(i)}${l}</a>`).join("")}<button data-more-nav>${ic("menu")}More</button></nav></div>
    <div class="side-scrim" data-more-nav></div>`;
}

/* ---------- Overview: my work ---------- */
function activeNow() {
  const eps = [...new Set([...S.sessions.map((x) => x.host), ...Object.keys(EP_OTHERS())])].flatMap((h) => epActive(h).map((x) => ({ ...x, h })));
  const tks = Object.entries(TK_PRES()).flatMap(([id, l]) => l.map(([who, what]) => ({ id: +id, who, what }))).filter((x) => S.tickets.some((t) => t.id === x.id && inOrg(t)));
  return `<section class="card actnow"><header><h3>${ic("radio")}Active now</h3><span class="muted" style="font-size:12px">${eps.length} sessions · ${tks.length + (S.tt.running ? 1 : 0)} tickets being worked on</span></header><table class="t"><tbody>
    ${eps.map((x) => `<tr class="click" ${x.mine ? `data-stab="${x.i}"` : `data-go="endpoint"`}><td>${x.mine ? `<span class="me-dot">You</span>` : avatar(x.who, 20)}</td><td><b style="font-weight:500">${x.h}</b> · ${SESS_LABEL[x.kind]}<div class="muted" style="font-size:11.5px">${x.mine ? "You · open in a tab" : esc(x.who) + (x.since ? ` · since ${x.since}` : "")}${userSees(x.kind) ? ` · <span class="bad">user sees it</span>` : ""}</div></td><td class="num">${x.mine ? `<span class="pill acc">Switch</span>` : ""}</td></tr>`).join("")}
    ${S.tt.running && S.tk ? `<tr class="click" data-tk="${S.tk}"><td><span class="me-dot">You</span></td><td><b style="font-weight:500">#${S.tk}</b> · timer running</td><td></td></tr>` : ""}
    ${tks.map((x) => `<tr class="click" data-tk="${x.id}"><td>${avatar(x.who, 20)}</td><td><b style="font-weight:500">#${x.id}</b> ${esc(S.tickets.find((t) => t.id === x.id).subj)}<div class="muted" style="font-size:11.5px">${esc(x.who)} · ${esc(x.what)}</div></td><td></td></tr>`).join("")}
  </tbody></table></section>`;
}
function overviewPage() {
  const tech = limited(), me = tech ? "Riley Park" : "Jordan Smith";
  const mine = S.tickets.filter((t) => inOrg(t) && t.who === me && OPEN.includes(t.status));
  const breached = S.tickets.filter((t) => inOrg(t) && t.slaT === "bad" && OPEN.includes(t.status));
  const unassigned = S.tickets.filter((t) => inOrg(t) && !t.who && OPEN.includes(t.status));
  const kpi = (n, l, sub, view, tone) => `<button class="kpi ${tone || ""}" data-kpi="${view}"><span class="kv">${n}</span><span class="kl">${l}</span><span class="ks">${sub}</span></button>`;
  const org = allOrgs();
  return `<div class="ph"><div><h1>My work</h1><p>${org ? `All ${ORGS.length} organizations` : orgOf(S.org).name} · ${tech ? "Help Desk Tier 1" : "Domain Admin"}</p></div><div class="row"><a class="btn sm" href="#tickets">Open the queue</a></div></div>
  <div class="kpis">${kpi(mine.length, "My open tickets", `${mine.filter((t) => t.slaT === "warn").length} due soon`, "mine")}${kpi(breached.length, "SLA breached", "Needs action now", "risk", breached.length ? "bad" : "")}${kpi(unassigned.length, "Unassigned", "In my teams", "unassigned", unassigned.length ? "warn" : "")}${kpi(2, "Approvals", "Admin rights requests", "approvals")}${kpi(org ? 6 : 3, "Alerts", "Endpoints and backups", "alerts")}</div>
  ${activeNow()}<div style="height:16px"></div>
  <div class="grid2" style="grid-template-columns:minmax(0,1.7fr) minmax(0,1fr)"><div class="stack">
    <section class="card"><header><h3>${ic("ticket")}My tickets</h3><div class="row">${sbox("Search my tickets")}</div></header>
      <table class="t"><thead><tr><th>Ticket</th><th>Contact</th>${org ? "<th>Company</th>" : ""}<th>Status</th><th>SLA</th></tr></thead><tbody>${mine.map((t) => `<tr class="click" data-tk="${t.id}"><td><span class="muted mono">#${t.id}</span> ${esc(t.subj)}</td><td>${t.contact}</td>${org ? `<td class="muted">${orgOf(t.org).name}</td>` : ""}<td>${statPill(t.status)}</td><td class="${t.slaT}" style="font-size:12px">${t.sla}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nothing assigned to you.</td></tr>`}</tbody></table></section>
    <section class="card"><header><h3>${ic("inbox")}Unassigned in my teams</h3><button class="btn sm" data-act="take-next">Take the next one</button></header>
      <table class="t"><tbody>${unassigned.map((t) => `<tr class="click" data-tk="${t.id}"><td><span class="muted mono">#${t.id}</span> ${esc(t.subj)}<div class="muted" style="font-size:11.5px">${t.contact} · ${orgOf(t.org).name} · ${t.upd}</div></td><td>${priPill(t.pri)}</td><td class="${t.slaT}" style="font-size:12px">${t.sla}</td></tr>`).join("")}</tbody></table></section>
  </div><div class="stack">
    <section class="card"><header><h3>${ic("badge-check")}Approvals</h3></header><table class="t"><tbody>
      <tr class="click" data-go="endpoint"><td><b style="font-weight:500">Avery Chen</b> · run Fluke Label Printer Setup as admin<div class="muted" style="font-size:11.5px">LT-AVERY-01 · Contoso · 2 min ago</div></td><td class="num"><button class="btn sm pri" data-act="toast-approved">Approve</button></td></tr>
      <tr><td><b style="font-weight:500">Pia Holm</b> · admin rights for 1 hour<div class="muted" style="font-size:11.5px">FB-LT-014 · Fabrikam · 9 min ago</div></td><td class="num"><button class="btn sm" data-act="toast-mock">Review</button></td></tr></tbody></table></section>
    <section class="card"><header><h3>${ic("shield-alert")}Alerts</h3></header><table class="t"><tbody>${[["LT-NOAH-05", "Left management yesterday (with an unenroll code) · retire it if expected", "warn", "contoso"], ["LT-AVERY-01", "Tamper event: agent service stopped 2 h ago", "warn", "contoso"], ["GX-FLOOR2", "Phone offline for 5 hours", "warn", "contoso"], ["LT-DANA-03", "Disk encryption off · scheduled tonight", "warn", "contoso"], ["DT-LAB-07", "3 security updates missing", "warn", "contoso"], ["Offsite to Backblaze B2", "Backup failed at 06:00, retrying", "bad", "contoso"], ["TT-POS-02", "Offline for 2 hours", "bad", "tailspin"], ["FB-SRV-01", "Disk 92% full", "warn", "fabrikam"], ["WD-XRAY-PC", "Antivirus definitions 4 days old", "warn", "woodgrove"]].filter((a) => org || a[3] === S.org).map(([a, b, tone, o2]) => `<tr><td><span class="${tone}">●</span> <b style="font-weight:500">${a}</b><div class="muted" style="font-size:11.5px">${b}${org ? " · " + orgOf(o2).name : ""}</div></td><td class="num"><button class="btn sm ghost" data-act="toast-ticketed">Create ticket</button></td></tr>`).join("")}</tbody></table></section>
  </div></div>`;
}

/* ---------- endpoints list (org aware) ---------- */
function endpointsPage() {
  const tech = limited();
  const list = (S.state === "empty" ? [] : ENDPOINTS).filter((e) => inOrg(e) && (!tech || e.ou.startsWith("Staff") || e.org !== "contoso"));
  const head = `<div class="ph"><div><h1>Endpoints</h1><p>${allOrgs() ? "Every endpoint across all organizations." : `${orgOf(S.org).name}${tech ? " · your scope" : ""}`}</p></div>${tech ? "" : `<button class="btn pri" data-act="other">${ic("plus")}Enroll an endpoint</button>`}</div>`;
  if (S.state === "loading") return head + loading();
  if (S.state === "error") return head + errorBox("endpoints");
  if (!list.length) return head + card(`${ic("monitor")}Endpoints`, `<div class="empty"><div class="ei">${ic("monitor")}</div><h4>No endpoints yet</h4><p>Install the Endpoint Agent with an enrollment token to add one.</p></div>`);
  return head + `<section class="card"><div class="mbar" style="padding-top:12px">${sbox("Search by name, user, OS or OU")}<select class="in" style="width:auto"><option>All operating systems</option><option>Windows</option><option>macOS</option><option>Linux</option></select><select class="in" style="width:auto"><option>Any status</option><option>Online</option><option>Offline</option><option>Left management</option><option>Tamper event (7 days)</option><option>Needs attention</option></select><span class="muted" style="font-size:12px"><span data-tcount>${list.length}</span> endpoints</span></div>
    <table class="t sticky"><thead><tr><th><input type="checkbox" aria-label="Select all"></th><th>Name</th>${allOrgs() ? "<th>Company</th>" : ""}<th>OS</th><th>OU</th><th>User</th><th>Compliance</th><th class="num">Last seen</th></tr></thead><tbody>${list.map((e) => `<tr class="click" data-go="endpoint"><td style="width:28px"><input type="checkbox" aria-label="Select ${e.n}" onclick="event.stopPropagation()"></td><td><span style="color:${e.online ? "var(--good)" : "var(--ink-3)"}">●</span> <b style="font-weight:500">${e.n}</b>${e.tamper ? ` <span class="pill warn" title="${e.tamper}">Tamper</span>` : ""} ${epActive(e.n).map(sessChip).join("")}</td>${allOrgs() ? `<td class="muted">${orgOf(e.org).name}</td>` : ""}<td class="muted">${e.os}</td><td class="muted">${e.ou}</td><td>${e.user}</td><td>${e.ok ? `<span class="pill good">Compliant</span>` : `<span class="pill warn">1 issue</span>`}</td><td class="num muted">${e.left ? `<span class="pill bad">Left management</span>` : e.online ? "Online" : e.seen}</td></tr>`).join("")}</tbody></table></section>`;
}

/* ---------- organizations page ---------- */
/* ---------- tickets ---------- */
const STATUSES = ["New", "Reopened", "Open", "In progress", "Waiting on contact", "Waiting on vendor", "Scheduled", "On hold", "Closed", "Closed (silent)"];
const OPEN = STATUSES.slice(0, 7);
const TYPES = ["Incident", "Service request", "Problem", "Change", "Question"];
S.tickets = [
  { id: 1042, subj: "Floor 2 printer offline again", contact: "Avery Chen", org: "contoso", status: "In progress", pri: "Normal", impact: "Low", urgency: "High", type: "Incident", team: "Service Desk", who: "Riley Park", cat: "Printing", sub: "Label printer", src: "Agent", sla: "Resolve in 5 h 12 m", slaT: "ok", due: "Today 17:00", upd: "2 min ago", ext: "ServiceNow INC0012345", dev: "LT-AVERY-01", cc: ["Shipping lead (Marco Ruiz)"], tags: ["printing", "driver", "floor-2"], contract: "Managed Plus" },
  { id: 1043, subj: "Second monitor stopped working after the update", contact: "Dana Weiss", org: "contoso", status: "New", pri: "High", impact: "Low", urgency: "High", type: "Incident", team: "Service Desk", who: "", cat: "Hardware", sub: "Display", src: "Agent", sla: "Respond in 18 m", slaT: "warn", due: "Today 12:00", upd: "8 min ago", dev: "LT-DANA-03", cc: [], tags: [] },
  { id: 1044, subj: "Can't sign in to the scanner", contact: "Front desk (Kim Lee)", org: "contoso", status: "New", pri: "Normal", impact: "Medium", urgency: "Medium", type: "Incident", team: "Service Desk", who: "", cat: "Accounts", sub: "Sign-in", src: "Chat", sla: "Respond in 41 m", slaT: "ok", due: "Today 13:00", upd: "12 min ago", dev: "DT-FRONTDESK", cc: [], tags: [] },
  { id: 1039, subj: "VPN drops every 10 minutes from home", contact: "Blake Diaz", org: "contoso", status: "Waiting on contact", pri: "Normal", impact: "Low", urgency: "Medium", type: "Incident", team: "Service Desk", who: "Riley Park", cat: "Network", sub: "VPN", src: "Email", sla: "Paused (waiting on contact)", slaT: "muted", due: "Fri", upd: "1 h ago", dev: "LT-BLAKE-02", cc: [], tags: ["vpn"] },
  { id: 1036, subj: "Install Visio", contact: "Hugo Brandt", org: "contoso", status: "Scheduled", pri: "Low", impact: "Low", urgency: "Low", type: "Service request", team: "Service Desk", who: "Riley Park", cat: "Software", sub: "Install", src: "Agent", sla: "Scheduled Thu 10:00", slaT: "ok", due: "Thu 10:00", upd: "3 h ago", dev: "LT-HUGO-02", cc: [], tags: ["license"] },
  { id: 1031, subj: "File server SRV-FILE01 slow for everyone", contact: "Casey Okafor", org: "contoso", status: "Waiting on vendor", pri: "Urgent", impact: "High", urgency: "High", type: "Problem", team: "Infrastructure", who: "Jordan Smith", cat: "Servers", sub: "Performance", src: "Jira", sla: "Resolution overdue by 25 m", slaT: "bad", due: "Today 10:30", upd: "5 min ago", ext: "Jira OPS-781", dev: "SRV-FILE01", cc: ["Finance team"], tags: ["storage", "vendor-dell"] },
  { id: 1028, subj: "New starter: laptop for Lena on Monday", contact: "Maya Ross (HR)", org: "contoso", status: "On hold", pri: "Normal", impact: "Low", urgency: "Medium", type: "Service request", team: "Service Desk", who: "Jordan Smith", cat: "Onboarding", sub: "New starter", src: "ServiceNow", sla: "Due Monday 09:00", slaT: "ok", due: "Mon 09:00", upd: "Yesterday", ext: "ServiceNow RITM0004410", cc: [], tags: ["onboarding"] },
  { id: 2207, subj: "Outlook can't connect after password change", contact: "Pia Holm", org: "fabrikam", status: "New", pri: "High", impact: "Medium", urgency: "High", type: "Incident", team: "Service Desk", who: "", cat: "Email", sub: "Outlook", src: "Email", sla: "Respond in 9 m", slaT: "warn", due: "Today 11:00", upd: "31 min ago", dev: "FB-LT-014", cc: [], tags: [] },
  { id: 2201, subj: "FB-SRV-01 disk almost full", contact: "Alert (OpenDirectory)", org: "fabrikam", status: "Open", pri: "High", impact: "High", urgency: "Medium", type: "Incident", team: "Infrastructure", who: "Jordan Smith", cat: "Servers", sub: "Storage", src: "Alert", sla: "Resolve in 3 h", slaT: "ok", due: "Today 14:00", upd: "1 h ago", dev: "FB-SRV-01", cc: [], tags: ["auto"] },
  { id: 3115, subj: "POS terminal 2 offline", contact: "Sam Ortiz", org: "tailspin", status: "Reopened", pri: "Urgent", impact: "High", urgency: "High", type: "Incident", team: "Service Desk", who: "Riley Park", cat: "Hardware", sub: "POS", src: "Phone", sla: "Resolution overdue by 40 m", slaT: "bad", due: "Today 10:15", upd: "15 min ago", dev: "TT-POS-02", cc: [], tags: ["store-1"] },
  { id: 4010, subj: "Add new hygienist to the scheduling app", contact: "Dr. Nina Patel", org: "woodgrove", status: "Open", pri: "Normal", impact: "Low", urgency: "Medium", type: "Service request", team: "Service Desk", who: "Riley Park", cat: "Access", sub: "New user", src: "Email", sla: "Resolve in 1 d", slaT: "ok", due: "Tomorrow", upd: "2 h ago", cc: [], tags: [] },
  { id: 5003, subj: "Quote for 3 new laptops", contact: "Omar Haddad", org: "northwind", status: "Waiting on contact", pri: "Low", impact: "Low", urgency: "Low", type: "Question", team: "Service Desk", who: "Jordan Smith", cat: "Purchasing", sub: "Quote", src: "Email", sla: "Paused (waiting on contact)", slaT: "muted", due: "—", upd: "Yesterday", cc: [], tags: ["sales"] },
  { id: 1022, subj: "Outlook keeps asking for password", contact: "Finn Lund", org: "contoso", status: "Closed", pri: "Normal", impact: "Low", urgency: "Medium", type: "Incident", team: "Service Desk", who: "Riley Park", cat: "Email", sub: "Outlook", src: "Agent", sla: "Met", slaT: "good", due: "—", upd: "Yesterday", cc: [], tags: [], csat: "😀 Great" },
  { id: 1020, subj: "Spam: “Your invoice is ready”", contact: "Unknown sender", org: "contoso", status: "Closed (silent)", pri: "Low", impact: "Low", urgency: "Low", type: "Question", team: "Service Desk", who: "Riley Park", cat: "Other", sub: "Spam", src: "Email", sla: "—", slaT: "muted", due: "—", upd: "Yesterday", cc: [], tags: ["spam"] },
];
const THREAD = [
  { k: "pub", who: "Avery Chen", role: "Contact", t: "09:58", body: "The printer on floor 2 says offline again. I need to print shipping labels before the 11:00 pickup.", att: "printer-error.png" },
  { k: "sys", t: "09:58", body: "Created from the OpenDirectory Agent on LT-AVERY-01 · screenshot and device details attached · synced to ServiceNow INC0012345" },
  { k: "pub", who: "Riley Park", role: "IT", t: "10:01", body: "Thanks Avery, looking at it now. I can see the label printer driver is missing on your laptop." },
  { k: "sys", t: "10:01", body: "Riley Park changed status New → In progress, assigned to Riley Park" },
  { k: "note", who: "Riley Park", role: "Internal note", t: "10:03", body: "Driver 0x0000011b error, same as #998. Needs the signed Fluke driver from \\\\fs01\\drivers\\fluke. Avery has asked for admin rights; approving the app only." },
  { k: "sys", t: "10:20", body: "Jordan Smith ran a background session on LT-AVERY-01 (6 min) · 6 min logged to this ticket" },
  { k: "pub", who: "Avery Chen", role: "Contact", t: "10:43", body: "I tried installing the driver but it asks for an admin password." },
];
const TASKS = [["Confirm driver version on LT-AVERY-01", true, "Riley Park"], ["Approve Fluke installer for Avery", false, "Riley Park"], ["Test print a label", false, "Avery Chen"], ["Add the driver to the software catalog", false, "Jordan Smith"]];
const TIME = [["Riley Park", "Today", "0:12", "Remote support", true, "Diagnosed driver error"], ["Jordan Smith", "Today", "0:06", "Remote support", true, "Background session: checked spooler"], ["Riley Park", "Today", "0:03", "Admin", false, "Ticket triage"]];
Object.assign(S, { tk: null, tkView: "queue", tkTab: "open", tt: { secs: 763, running: false, why: "" }, tkMode: "pub", tkThread: THREAD.slice(), tkSub: "conv", tkEdit: {}, tkSel: [], tkCols: ["contact", "company", "status", "pri", "type", "who", "sla", "upd"], tkF: { status: "", pri: "", who: "", type: "", contact: "", org: "" }, tasks: TASKS.map((x) => x.slice()) });
function priPill(p) { return `<span class="pill ${p === "Urgent" ? "bad" : p === "High" ? "warn" : p === "Low" ? "" : "acc"}">${p}</span>`; }
function statPill(s) { return `<span class="pill ${s === "New" || s === "Reopened" ? "acc" : s.startsWith("Closed") ? "good" : s.startsWith("Waiting") || s === "On hold" || s === "Scheduled" ? "warn" : ""}">${s}</span>`; }
const TKCOL = { contact: ["Contact", (t) => esc(t.contact)], company: ["Company", (t) => `<span class="muted">${orgOf(t.org).name}</span>`], status: ["Status", (t) => statPill(t.status)], pri: ["Priority", (t) => priPill(t.pri)], type: ["Type", (t) => `<span class="muted">${t.type}</span>`], who: ["Assignee", (t) => t.who || `<span class="muted">Unassigned</span>`], team: ["Team", (t) => t.team], sla: ["SLA", (t) => `<span class="${t.slaT}" style="font-size:12px">${t.sla}</span>`], due: ["Due", (t) => t.due], upd: ["Updated", (t) => `<span class="muted">${t.upd}</span>`], cat: ["Category", (t) => `${t.cat} › ${t.sub}`], src: ["Source", (t) => t.src] };
function calSheet(day, start, dur, type, title) {
  sheet(`<header><h2>${S.calEdit != null ? "Edit time" : "Add time"}</h2><p>Goes on your calendar and timesheet. Ticket time is also added to the ticket.</p></header><div class="bd"><div class="grid2" style="gap:12px">
    <label class="f"><span>What</span><select class="in" id="cty">${Object.entries(EVT).map(([k, [, l]]) => `<option value="${k}" ${k === type ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="f"><span>Title or ticket</span><input class="in" id="ctt" value="${esc(title)}" placeholder="#1042 or a short description" list="tklist"><datalist id="tklist">${S.tickets.slice(0, 8).map((x) => `<option>#${x.id} ${esc(x.subj)}</option>`).join("")}</datalist></label>
    <label class="f"><span>Day</span><select class="in" id="cday">${["Mon 7", "Tue 8", "Wed 9", "Thu 10", "Fri 11"].map((x, i) => `<option value="${i}" ${i === day ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <div class="row" style="flex-wrap:nowrap;align-items:flex-end"><label class="f" style="flex:1"><span>Start</span><input class="in" id="cst" type="number" step="0.25" value="${start}"></label><label class="f" style="flex:1"><span>Hours</span><input class="in" id="cdu" type="number" step="0.25" value="${dur}"></label></div></div>
    <div style="margin-top:12px">${sw("cbill", type !== "lunch" && type !== "internal" && type !== "meeting", "Billable")}</div></div>
    <footer>${S.calEdit != null ? `<button class="btn dng" data-act="cal-del">Delete</button><span style="flex:1"></span>` : ""}<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="cal-save">Save</button></footer>`);
}
function openTicket(id) { S.editAct = null; S.pop = null; S.panel = null; S.afilter = "all"; S.tt.secs = S.tkLast === id ? S.tt.secs : 0; if (S.route !== "tickets") { S.route = "tickets"; history.replaceState(null, "", "#tickets"); } S.tk = id; S.tkLast = id; S.tkView = "queue"; S.tkEdit = {}; S.tkSub = "conv"; S.tt.running = true; S.tt.auto = false; S.tt.why = ""; S.menu2 = null; render(); const m = $("#main"); if (m) m.scrollTop = 0; }
function fmtT(s) { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return `${h ? h + ":" : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(x).padStart(2, "0")}`; }
/* ---------- subcategories ---------- */
const SUBCATS = {
  Printing: ["Label printer", "Office printer", "Scanner", "Print queue", "Drivers"], Hardware: ["Display", "Laptop", "Desktop", "Docking station", "Peripherals", "POS"], Software: ["Install", "Update", "License", "Crash or error", "Uninstall"],
  Accounts: ["Sign-in", "Password reset", "Locked out", "MFA", "New account"], Email: ["Outlook", "Mailbox access", "Shared mailbox", "Spam or phishing", "Distribution list"], Network: ["VPN", "Wi-Fi", "Internet", "Firewall", "DNS"],
  Servers: ["Performance", "Storage", "Backup", "Outage", "Patching"], Access: ["New user", "Share or folder", "App access", "Remove access"], Onboarding: ["New starter", "Leaver", "Role change"], Purchasing: ["Quote", "Order", "Warranty"], Other: ["General question"],
};
const subOpts = (cat) => [...(SUBCATS[cat] || []), "Other…"];

/* ---------- people (directory users and contacts) ---------- */
const PEOPLE = {
  "Avery Chen": { first: "Avery", last: "Chen", user: "achen", upn: "achen@corp.contoso.example", title: "Shipping Coordinator", dept: "Shipping", company: "Contoso Ltd", org: "contoso", manager: "Marco Ruiz", reports: [], office: "HQ · Warehouse, desk W-14", phone: "+1 555 0142", ext: "4320", mobile: "+1 555 0199", ipphone: "4320", fax: "", pager: "", home: "", email: "avery.chen@contoso.example", web: "", street: "100 Harbor Way", city: "Seattle", state: "WA", zip: "98101", country: "United States", employeeId: "E-10422", type: "Employee", hired: "3 Mar 2023", ou: "Staff/Shipping", groups: ["Staff", "Shipping", "VPN Users", "Printers - Floor 2"], status: "Active", lastSignin: "Today 08:12 from LT-AVERY-01", pwdSet: "14 Nov 2026", pwdExpires: "Never (NIST policy)", mfa: "Authenticator app", vip: true, devices: ["LT-AVERY-01 (Windows laptop)", "Avery's iPhone (iOS)"], logonHours: "Any time", expires: "Never", homeFolder: "\\\\fs01\\home\\achen (H:)", script: "—", lang: "English", tz: "Pacific Time" },
};
function person(name) {
  if (PEOPLE[name]) return PEOPLE[name];
  const u = USERS.find((x) => x[0] === name);
  const [first, ...rest] = name.split(" ");
  const login = (first[0] + (rest.join("") || "user")).toLowerCase().replace(/[^a-z]/g, "");
  return { first, last: rest.join(" "), user: login, upn: login + "@corp.contoso.example", title: u ? u[2] + " team" : "Contact", dept: u ? u[2] : "—", company: "Contoso Ltd", org: "contoso", manager: "—", reports: [], office: "HQ", phone: "+1 555 01" + (10 + name.length), ext: "43" + (10 + name.length), mobile: "", ipphone: "", fax: "", pager: "", home: "", email: login + "@contoso.example", web: "", street: "100 Harbor Way", city: "Seattle", state: "WA", zip: "98101", country: "United States", employeeId: "E-1" + (1000 + name.length * 7), type: "Employee", hired: "2024", ou: "Staff", groups: ["Staff"], status: u ? u[4] : "Active", lastSignin: u ? u[5] : "—", pwdSet: "—", pwdExpires: "Never", mfa: "Authenticator app", vip: false, devices: [], logonHours: "Any time", expires: "Never", homeFolder: "—", script: "—", lang: "English", tz: "Pacific Time" };
}
function userPage() {
  const name = S.uname || "Avery Chen", p = person(name), tech = limited(), edit = !tech;
  const tabs = [["general", "General"], ["contact", "Phones and address"], ["org", "Organization"], ["account", "Account"], ["groups", `Member of ${p.groups.length}`], ["devices", `Devices ${p.devices.length}`], ["tickets", `Tickets ${S.tickets.filter((t) => t.contact === name).length}`], ["signins", "Sign-ins"]];
  const f = (l, v, k) => `<label class="pf" style="padding:4px 0"><span>${l}</span>${edit && k !== "ro" ? `<input class="in" value="${esc(v || "")}" placeholder="—">` : `<span style="font-size:13px">${esc(v || "—")}</span>`}</label>`;
  const T = S.utab || "general";
  let body = "";
  if (T === "general") body = `<div class="grid3" style="gap:4px 16px">${f("First name", p.first)}${f("Last name", p.last)}${f("Display name", name)}${f("Description", p.type)}${f("Office", p.office)}${f("Email", p.email)}${f("Web page", p.web)}${f("Employee ID", p.employeeId)}${f("Preferred language", p.lang)}${f("Time zone", p.tz)}</div>`;
  if (T === "contact") body = `<div class="grid3" style="gap:4px 16px">${f("Office phone", p.phone)}${f("Extension", p.ext)}${f("Mobile", p.mobile)}${f("IP phone", p.ipphone)}${f("Home phone", p.home)}${f("Fax", p.fax)}${f("Pager", p.pager)}</div><h4 class="codelbl" style="margin-top:14px">Address</h4><div class="grid3" style="gap:4px 16px">${f("Street", p.street)}${f("City", p.city)}${f("State or province", p.state)}${f("ZIP or postal code", p.zip)}${f("Country or region", p.country)}</div>`;
  if (T === "org") body = `<div class="grid3" style="gap:4px 16px">${f("Job title", p.title)}${f("Department", p.dept)}${f("Company", p.company)}${f("Manager", p.manager)}${f("Employee type", p.type)}${f("Start date", p.hired)}</div><h4 class="codelbl" style="margin-top:14px">Direct reports</h4><p class="muted">${p.reports.length ? p.reports.join(", ") : "None"}</p>`;
  if (T === "account") body = `<div class="grid3" style="gap:4px 16px">${f("User logon name (UPN)", p.upn, "ro")}${f("Pre-Windows 2000 name", "CONTOSO\\" + p.user, "ro")}${f("Organizational unit", p.ou, "ro")}${f("Account status", p.status, "ro")}${f("Password last set", p.pwdSet, "ro")}${f("Password expires", p.pwdExpires, "ro")}${f("Two-step sign-in", p.mfa, "ro")}${f("Logon hours", p.logonHours)}${f("Account expires", p.expires)}${f("Home folder", p.homeFolder)}${f("Logon script", p.script)}</div>
    <div class="row" style="margin-top:12px"><button class="btn" data-act="reset-pw" data-u="${esc(name)}">Reset password</button><button class="btn" data-act="toast-unlock">Unlock</button>${tech ? "" : `<button class="btn" data-act="toast-mock">Reset two-step sign-in</button><button class="btn dng" data-act="toast-mock">Disable account</button>`}</div>`;
  if (T === "groups") body = `<table class="t">${p.groups.map((g) => `<tr><td>${ic("users-round")} ${g}</td><td class="muted">Security group</td><td class="num">${tech ? "" : `<button class="btn sm ghost" data-act="toast-mock">Remove</button>`}</td></tr>`).join("")}</table>${tech ? "" : `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="toast-mock">${ic("plus")}Add to group</button></div>`}`;
  if (T === "devices") body = `<table class="t">${p.devices.map((d) => `<tr class="click" data-go="endpoint"><td>${ic("monitor")} ${d}</td><td class="num"><span class="pill good">Online</span></td></tr>`).join("") || `<tr><td class="muted">No devices.</td></tr>`}</table>`;
  if (T === "tickets") body = miniTickets((t) => t.contact === name, 50);
  if (T === "signins") body = `<table class="t dense"><tbody>${[["Today 08:12", "LT-AVERY-01", "Windows sign-in", "Success"], ["Today 08:13", "Web console", "Password + authenticator", "Success"], ["Yesterday 17:58", "Avery's iPhone", "Outlook", "Success"], ["Yesterday 09:01", "Unknown (203.0.113.7)", "Web console", "Failed: wrong password"]].map(([a, b, c, d]) => `<tr><td class="muted">${a}</td><td>${b}</td><td>${c}</td><td class="${d.startsWith("F") ? "bad" : "good"}">${d}</td></tr>`).join("")}</tbody></table>`;
  return `<div class="muted" style="font-size:12px;margin-bottom:6px"><a class="acc" href="#users">Users</a> › ${p.ou}</div>
  <div class="ph"><div style="display:flex;gap:14px;align-items:center"><div class="av" style="width:52px;height:52px;font-size:18px">${p.first[0]}${(p.last || " ")[0]}</div><div><h1>${esc(name)} ${p.vip ? `<span class="pill acc">VIP</span>` : ""} <span class="pill ${p.status === "Active" ? "good" : "warn"}">${p.status}</span></h1><p>${p.title} · ${p.dept} · ${p.company}</p></div></div>
    <div class="row"><a class="btn sm" href="mailto:${p.email}">${ic("mail")}Email</a><button class="btn sm" data-copy="${p.phone}">${ic("phone")}${p.phone}${p.ext ? " ext. " + p.ext : ""}</button><button class="btn sm pri" data-act="nt-open">${ic("plus")}New ticket for ${p.first}</button></div></div>
  <div class="grid2" style="grid-template-columns:minmax(0,1fr) 280px;align-items:start">
    <section class="card"><div class="tabs" style="margin:12px 14px 0;display:flex;flex-wrap:wrap">${tabs.map(([k, l]) => `<button class="${T === k ? "on" : ""}" data-utab="${k}">${l}</button>`).join("")}</div><div style="padding:12px 16px 16px">${body}</div>
      ${edit && ["general", "contact", "org", "account"].includes(T) ? `<div class="propfoot"><span class="muted" style="font-size:11.5px;margin-right:auto">Same fields as Active Directory Users and Computers. Synced to Entra ID and Google if connected.</span><button class="btn sm" data-act="toast-mock">Discard</button><button class="btn sm pri" data-act="toast-saved">Save</button></div>` : tech ? `<div class="propfoot"><span class="muted" style="font-size:11.5px">Read only for your role. You can reset passwords and unlock.</span></div>` : ""}</section>
    <div class="stack"><section class="card"><div class="ph3">At a glance</div><div style="padding:0 14px 12px;font-size:12.5px;line-height:1.7"><div>${ic("phone", 'style="width:13px;height:13px"')} ${p.phone} · ext. ${p.ext}</div>${p.mobile ? `<div>${ic("smartphone", 'style="width:13px;height:13px"')} ${p.mobile}</div>` : ""}<div>${ic("mail", 'style="width:13px;height:13px"')} ${p.email}</div><div>${ic("map-pin", 'style="width:13px;height:13px"')} ${p.office}</div><div>${ic("user", 'style="width:13px;height:13px"')} Manager: ${p.manager}</div><div class="muted">Last sign-in: ${p.lastSignin}</div></div></section>
      <section class="card"><div class="ph3">Open tickets</div><div style="padding:0 6px 8px">${miniTickets((t) => t.contact === name && OPEN.includes(t.status), 4, true)}</div></section></div></div>`;
}
function miniTickets(fn, n, compact) {
  const l = S.tickets.filter(fn);
  if (!l.length) return `<p class="muted" style="padding:4px 8px;margin:0;font-size:12.5px">None.</p>`;
  return `<table class="t dense">${l.slice(0, n).map((t) => `<tr class="click" data-tk="${t.id}"><td class="mono muted" style="width:44px">${t.id}</td><td>${esc(t.subj)}${compact ? "" : `<div class="muted" style="font-size:11.5px">${t.contact} · ${t.upd}</div>`}</td><td>${statPill(t.status)}</td></tr>`).join("")}</table>`;
}
/* ---------- time entries you can edit ---------- */
const fmtM = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
/* ---------- notifications: how replies are sent ---------- */
S.chan = { email: true, sms: false, agent: true, teams: false };
function notifPage() {
  const T = S.ntab || "channels", org = allOrgs() ? "All organizations (defaults)" : orgOf(S.org).name;
  const tabs = [["channels", "Channels"], ["rules", "Who gets notified"], ["templates", "Templates"], ["closing", "Closing and reopening"], ["feedback", "Feedback survey"], ["inbound", "Incoming email and SMS"]];
  let b = "";
  if (T === "channels") b = `<div class="conns" style="padding:0">${[["mail", "Email", "Sends from it-help@contoso.example through Microsoft 365 (OAuth). Replies thread back into the ticket.", true, "Microsoft 365 · Google Workspace · SMTP"], ["message-square-text", "SMS", "Texts through Twilio from +1 555 0100. Contacts reply by text; replies land in the ticket.", false, "Twilio · Vonage · Amazon SNS · Telnyx"], ["network", "OpenDirectory Agent", "A notification on the contact's computer, and the reply in My tickets.", true, "Visible agents only"], ["smartphone", "Mobile app push", "Technicians get pushes in the OpenDirectory app.", true, "APNs · FCM · UnifiedPush"], ["message-circle", "Microsoft Teams", "Posts to #it-desk and DMs the assignee.", true, "Incoming webhook or bot"], ["hash", "Slack", "Posts to a channel and DMs the assignee.", false, "Slack app"], ["phone", "Voice", "Click to call and log calls on tickets.", false, "Twilio · 3CX · RingCentral"]].map(([i, n, d, on, prov]) => `<div class="srow conn" style="align-items:flex-start"><div class="clogo">${ic(i)}</div><div style="flex:1"><b style="font-weight:500">${n}</b><div class="muted" style="font-size:12px">${d}</div><div class="muted" style="font-size:11px;margin-top:3px">${prov}</div></div>${sw("ch-" + n, on, "")}</div>`).join("")}</div>
    <div class="grid2" style="gap:12px;margin-top:14px"><label class="f"><span>From name</span><input class="in" value="${allOrgs() ? "{{organization}} IT Support" : orgOf(S.org).name + " IT Support"}"></label><label class="f"><span>Reply-to address</span><input class="in mono" value="it-help@${allOrgs() ? "{{domain}}" : (orgOf(S.org).domain || "").replace(/^corp\.|^ad\./, "")}"></label></div>
    <p class="muted" style="font-size:12px">MSPs: each organization can send from its own address and number, or use yours. Set it here with the organization switcher.</p>`;
  if (T === "rules") b = `<table class="t"><thead><tr><th>When</th><th>Contact</th><th>Cc</th><th>Assignee</th><th>Team</th><th>Channels</th></tr></thead><tbody>${[["Ticket created", 1, 0, 1, 1, "Email · Agent · Teams"], ["Public reply from IT", 1, 1, 0, 0, "Email · Agent · SMS if urgent"], ["Contact replies", 0, 0, 1, 0, "Push · Teams"], ["Status changed", 1, 0, 0, 0, "Email"], ["Assigned to someone", 0, 0, 1, 0, "Push · Teams"], ["SLA about to breach", 0, 0, 1, 1, "Push · Teams · SMS"], ["Closed", 1, 1, 0, 0, "Email (with survey)"], ["Closed (silent)", 0, 0, 0, 0, "Nothing"]].map(([w, a, c, d, e, ch]) => `<tr><td>${w}</td>${[a, c, d, e].map((v) => `<td><input type="checkbox" ${v ? "checked" : ""}></td>`).join("")}<td class="muted">${ch}</td></tr>`).join("")}</tbody></table>
    <p class="muted" style="font-size:12px;margin-top:10px">Quiet hours, VIP overrides and “don't email me” per contact are respected. Every message sent is listed in the ticket's History.</p>`;
  if (T === "templates") b = `<div class="grid2" style="grid-template-columns:220px minmax(0,1fr);gap:14px"><div class="tkviews">${["Ticket received", "Reply from IT", "Status: waiting on you", "Closed", "Feedback request", "SLA warning (internal)", "SMS: reply", "SMS: closed"].map((x, i) => `<button class="vbtn ${i === 1 ? "on" : ""}">${x}</button>`).join("")}</div>
    <div><label class="f"><span>Subject</span><input class="in" value="[#{{ticket.id}}] {{ticket.subject}}"></label><label class="f" style="margin-top:10px"><span>Body</span><textarea class="in" rows="8">Hi {{contact.first_name}},

{{reply.body}}

{{assignee.name}}, {{organization}} IT Support
{{assignee.phone}} · {{assignee.email}}

Reply to this email or open My tickets on your computer.</textarea></label>
    <p class="muted" style="font-size:12px">Variables: {{ticket.*}}, {{contact.*}}, {{assignee.*}}, {{organization}}, {{survey.link}}. Each organization can override any template.</p><div class="row"><button class="btn sm" data-act="toast-mock">Send a test to me</button><button class="btn sm pri" data-act="toast-saved">Save</button></div></div></div>`;
  if (T === "closing") b = `<div class="grid2" style="gap:18px"><div>
    <p class="codelbl">Reopening</p>${sw("ro-allow", true, "Let contacts reopen their own closed tickets (agent, email or portal)")}
    <label class="f" style="margin-top:10px"><span>Reopen window after closing</span><select class="in"><option>3 days</option><option>7 days</option><option selected>14 days</option><option>30 days</option><option>90 days</option><option>No limit</option></select></label>
    <div style="height:10px"></div>${sw("ro-silent", false, "Closed (silent) tickets can be reopened too")}
    <div style="height:8px"></div>${sw("ro-why", true, "Require a reason (“What's still wrong?”) and show a warning first")}
    <label class="f" style="margin-top:10px"><span>When a ticket is reopened</span><select class="in"><option>Status Reopened · back to the last technician</option><option>Status Reopened · back to the team queue</option></select></label><p class="muted" style="font-size:12px;margin-top:6px">A ticket also becomes Reopened when the contact answers "No, still a problem" while it's Waiting on contact, so everyone can see the fix didn't work.</p>
    <label class="f" style="margin-top:10px"><span>After the window closes</span><select class="in"><option>Replies start a new ticket linked to the old one</option><option>Replies are rejected with a “start a new ticket” message</option></select></label>
    <p class="muted" style="font-size:12px">Technicians can always reopen any ticket from the Admin Center. Reopening is shown in the ticket's History and counts in the reopen rate on Reports.</p></div>
    <div><p class="codelbl">Closing</p>${sw("cl-auto", true, "Close tickets automatically when they've been Waiting on contact")}
    <label class="f" style="margin-top:10px"><span>Close after</span><select class="in"><option>3 business days</option><option selected>5 business days</option><option>10 business days</option></select></label>
    <div style="height:10px"></div>${sw("cl-remind", true, "Send one reminder the day before closing")}
    <p class="codelbl" style="margin-top:14px">What the contact sees</p><div class="card" style="padding:12px;font-size:12.5px"><b>#1031 is closed</b><div class="muted" style="margin:4px 0 8px">You can reopen it until 17 Dec. Something new? Start a new ticket.</div><div class="row"><button class="btn sm">Reopen ticket</button><button class="btn sm pri">New ticket</button></div></div>
    <p class="muted" style="font-size:12px">Editing <b>${org}</b>. Each organization can override these settings.</p></div></div>`;
  if (T === "feedback") b = `<div class="grid2" style="gap:14px"><div>${sw("fb-close", true, "Send the survey when a ticket is closed (not when closed silently)")}<div style="height:8px"></div>${sw("fb-once", true, "At most one survey per contact every 7 days")}<div style="height:8px"></div>${sw("fb-low", true, "Reopen a follow-up ticket for the team lead when the rating is 1 or 2")}
    <label class="f" style="margin-top:12px"><span>Rating style</span><select class="in"><option>5 faces (😞 to 😀)</option><option>1 to 5 stars</option><option>Thumbs up or down</option><option>0 to 10 (NPS)</option></select></label>
    <label class="f" style="margin-top:10px"><span>Extra questions</span><textarea class="in" rows="3">Was it fixed the first time? (Yes/No)
Anything we could do better? (text)</textarea></label></div>
    <div><p class="codelbl">Preview</p><div class="card" style="padding:16px;text-align:center"><b>How did Riley do with “Floor 2 printer offline again”?</b><div style="font-size:28px;margin:10px 0;letter-spacing:6px">😞 🙁 😐 🙂 😀</div><input class="in" placeholder="Anything to add? (optional)"><p class="muted" style="font-size:11.5px;margin-bottom:0">One click; no sign-in needed.</p></div></div></div>`;
  if (T === "inbound") b = `<table class="t"><thead><tr><th>Address or number</th><th>Organization</th><th>Creates tickets as</th><th>Status</th></tr></thead><tbody>${[["it-help@contoso.example", "Contoso Ltd", "Incident · Service Desk", "Connected"], ["support@fabrikam.example", "Fabrikam Inc.", "Incident · Service Desk", "Connected"], ["help@northpoint-it.example", "Matched by sender's domain", "Incident · Service Desk", "Connected"], ["+1 555 0100 (SMS)", "Matched by contact's mobile", "Incident · Service Desk", "Off"]].map((r) => `<tr>${r.map((x, i) => `<td>${i === 3 ? `<span class="pill ${x === "Connected" ? "good" : ""}">${x}</span>` : x}</td>`).join("")}</tr>`).join("")}</tbody></table><p class="muted" style="font-size:12px;margin-top:10px">Unknown senders go to an Unmatched queue. Replies are matched by [#number] in the subject or by the message thread.</p>`;
  return `<div class="muted" style="font-size:12px;margin-bottom:6px"><a class="acc" href="#tickets">Tickets</a> › Notifications and feedback</div>
  <div class="ph"><div><h1>Notifications and feedback</h1><p>How replies and updates reach contacts and technicians. Editing: <b>${org}</b>.</p></div></div>
  <section class="card"><div class="tabs" style="margin:12px 14px 0;display:flex;flex-wrap:wrap">${tabs.map(([k, l]) => `<button class="${T === k ? "on" : ""}" data-ntab="${k}">${l}</button>`).join("")}</div><div style="padding:14px 16px 16px">${b}</div></section>`;
}

/* ---------- reports and feedback scores ---------- */
const TECHS = [["Riley Park", 4.8, 96, 52, 18, "+0.2", 74], ["Jordan Smith", 4.6, 92, 37, 31, "+0.1", 68], ["Sam Ito", 4.4, 88, 41, 22, "−0.1", 81], ["Lena Ortiz", 4.1, 81, 29, 40, "−0.3", 59]];
function reportsPage() {
  const T = S.rtab || "feedback";
  const tabs = [["feedback", "Feedback and scores"], ["sla", "SLA"], ["time", "Time and utilization"], ["volume", "Ticket volume"]];
  let b = "";
  if (T === "feedback") b = `<div class="kpis" style="grid-template-columns:repeat(4,1fr)">${[["4.6 / 5", "Average rating", "Last 30 days"], ["91%", "CSAT (4 or 5)", "+3 pts vs last month"], ["38%", "Response rate", "159 of 418 surveys"], ["2", "Low ratings to review", "Follow-ups opened"]].map(([v, l, s2]) => `<div class="kpi"><span class="kv">${v}</span><span class="kl">${l}</span><span class="ks">${s2}</span></div>`).join("")}</div>
    <h4 class="codelbl">Technician ranking</h4><table class="t"><thead><tr><th>#</th><th>Technician</th><th class="num">Avg rating</th><th class="num">CSAT</th><th class="num">Responses</th><th class="num">Avg resolve (h)</th><th class="num">Utilization</th><th class="num">Trend</th><th class="num">Score</th></tr></thead><tbody>${TECHS.map(([n, r, c, resp, res, tr, ut], i) => `<tr><td>${["🥇", "🥈", "🥉", "4"][i]}</td><td><b style="font-weight:500">${n}</b></td><td class="num">${r.toFixed(1)}</td><td class="num">${c}%</td><td class="num">${resp}</td><td class="num">${res}</td><td class="num">${ut}%</td><td class="num ${tr.startsWith("+") ? "good" : "bad"}">${tr}</td><td class="num"><b>${Math.round(r * 12 + c * 0.3 + ut * 0.1 - res * 0.2)}</b></td></tr>`).join("")}</tbody></table>
    <p class="muted" style="font-size:11.5px">Score = rating, CSAT, utilization and speed, weighted. Weights are set by Domain Admins; technicians see their own row and rank.</p>
    <h4 class="codelbl" style="margin-top:14px">Recent comments</h4><table class="t">${[["😀", "Riley fixed it in minutes and explained what happened.", "Finn Lund · #1022 · Riley Park"], ["🙂", "Good, but took two tries.", "Pia Holm · #2188 · Jordan Smith"], ["🙁", "Waited a day for a reply.", "Omar Haddad · #4991 · Lena Ortiz · follow-up #5004"]].map(([e, c, w]) => `<tr><td style="font-size:20px;width:36px">${e}</td><td>${c}<div class="muted" style="font-size:11.5px">${w}</div></td></tr>`).join("")}</table>`;
  if (T === "sla") b = `<table class="t"><thead><tr><th>Organization</th><th class="num">First response met</th><th class="num">Resolution met</th><th class="num">Breached</th></tr></thead><tbody>${ORGS.map((o, i) => `<tr><td>${o.name}</td><td class="num">${[98, 95, 100, 89, 100][i]}%</td><td class="num">${[94, 90, 97, 82, 100][i]}%</td><td class="num">${[3, 2, 0, 4, 0][i]}</td></tr>`).join("")}</tbody></table>`;
  if (T === "time") b = `<table class="t"><thead><tr><th>Technician</th><th class="num">Logged</th><th class="num">Billable</th><th class="num">Non-billable</th><th class="num">Utilization</th><th>Timesheet</th></tr></thead><tbody>${TECHS.map(([n, , , , , , ut], i) => `<tr><td>${n}</td><td class="num">${[38.5, 36, 40, 31][i]} h</td><td class="num">${[28.5, 24.5, 32.5, 18.5][i]} h</td><td class="num">${[10, 11.5, 7.5, 12.5][i]} h</td><td class="num">${ut}%</td><td>${i === 3 ? `<span class="pill warn">Not submitted</span>` : `<span class="pill good">Approved</span>`}</td></tr>`).join("")}</tbody></table>`;
  if (T === "volume") b = `<div style="display:flex;gap:6px;align-items:flex-end;height:140px;padding:8px 0">${[22, 31, 27, 35, 41, 18, 9, 26, 33, 29, 38, 44, 16, 7].map((v, i) => `<div title="${v} tickets" style="flex:1;height:${v * 3}px;background:${i % 7 > 4 ? "var(--fill)" : "var(--accent)"};border-radius:4px 4px 0 0"></div>`).join("")}</div><p class="muted" style="font-size:12px">New tickets per day, last 14 days. Top categories: Printing 18%, Accounts 15%, Software 14%.</p>`;
  return `<div class="ph"><div><h1>Reports</h1><p>${allOrgs() ? "All organizations" : orgOf(S.org).name} · last 30 days</p></div><div class="row"><select class="in" style="width:auto"><option>Last 30 days</option><option>This quarter</option></select><button class="btn sm" data-act="toast-export">${ic("download")}Export</button><button class="btn sm" data-act="toast-mock">${ic("calendar-clock")}Schedule email</button></div></div>
  <section class="card"><div class="tabs" style="margin:12px 14px 0">${tabs.map(([k, l]) => `<button class="${T === k ? "on" : ""}" data-rtab="${k}">${l}</button>`).join("")}</div><div style="padding:14px 16px 16px">${b}</div></section>`;
}

/* ---------- calendar ---------- */
const EVT = { ticket: ["var(--accent)", "Ticket work"], meeting: ["#8e8e93", "Meeting (Outlook)"], lunch: ["#34c759", "Lunch or break"], internal: ["#af52de", "Internal work"], onsite: ["#ff9f0a", "On-site visit"], sched: ["#5ac8fa", "Scheduled ticket"] };
S.events = [
  [0, 8, 1, "internal", "Team stand-up and queue review"], [0, 9, 1.5, "ticket", "#1031 File server slow · Contoso"], [0, 12, 0.5, "lunch", "Lunch"], [0, 13, 2, "onsite", "Tailspin: POS terminal swap"], [0, 15.5, 1, "ticket", "#2201 FB-SRV-01 disk · Fabrikam"],
  [1, 8.5, 0.5, "ticket", "#1043 Second monitor · Contoso"], [1, 9, 1, "meeting", "Fabrikam monthly review"], [1, 10, 1.25, "ticket", "#1042 Floor 2 printer · Contoso"], [1, 12, 0.75, "lunch", "Lunch"], [1, 13, 1, "internal", "Training: Intune migration"], [1, 14.5, 2, "ticket", "#3115 POS offline · Tailspin"],
  [2, 8, 3, "onsite", "Woodgrove: new X-ray PC"], [2, 12, 0.5, "lunch", "Lunch"], [2, 13, 1, "sched", "#1036 Install Visio · Contoso"], [2, 14, 1.5, "ticket", "#4010 New hygienist · Woodgrove"],
  [3, 10, 1, "sched", "#1036 Visio (scheduled)"], [3, 9, 1, "meeting", "1:1 with Jordan"], [3, 12, 1, "lunch", "Lunch"], [4, 9, 2, "internal", "Patch Tuesday review"], [4, 12, 0.5, "lunch", "Lunch"],
];
function calendarPage() {
  const days = ["Mon 7", "Tue 8", "Wed 9", "Thu 10", "Fri 11"], H0 = 7, H1 = 18, ph = 34;
  const sum = (k) => S.events.filter((e) => k.includes(e[3])).reduce((a, e) => a + e[2], 0);
  const bill = sum(["ticket", "onsite", "sched"]), non = sum(["internal", "meeting"]), lunch = sum(["lunch"]);
  return `<div class="ph"><div><h1>Calendar</h1><p>Week of 7 December · your ticket time is filled in automatically; add lunch, meetings and other work so your timesheet is right.</p></div>
    <div class="row"><div class="tabs" style="margin:0"><button class="on">Me</button><button data-act="toast-mock">Team</button><button data-act="toast-mock">Dispatch</button></div><button class="btn sm" data-act="cal-sync">${ic("refresh-cw")}Calendar sync</button><button class="btn sm pri" data-act="cal-new">${ic("plus")}Add time</button></div></div>
  <div class="grid2" style="grid-template-columns:minmax(0,1fr) 230px;align-items:start">
    <section class="card cal"><div class="calhead"><span></span>${days.map((d, i) => `<span class="${i === 1 ? "today" : ""}">${d}</span>`).join("")}</div>
      <div class="calbody" style="height:${(H1 - H0) * ph}px"><div class="calhours">${Array.from({ length: H1 - H0 }, (_, i) => `<span style="top:${i * ph}px">${H0 + i}:00</span>`).join("")}</div>
      ${days.map((_, d) => `<div class="calday" data-calday="${d}" style="left:calc(50px + ${d} * (100% - 50px) / 5);width:calc((100% - 50px) / 5)">${Array.from({ length: H1 - H0 }, (_, i) => `<i style="top:${i * ph}px"></i>`).join("")}${S.events.filter((e) => e[0] === d).map((e) => `<button class="cev" style="top:${(e[1] - H0) * ph}px;height:${e[2] * ph - 3}px;--c:${EVT[e[3]][0]}" data-cev="${S.events.indexOf(e)}" title="${esc(e[4])}"><b>${esc(e[4])}</b><span>${fmtM(Math.round(e[1] * 60)).replace(/^(\d+):/, "$1:")}–${fmtM(Math.round((e[1] + e[2]) * 60))}</span></button>`).join("")}</div>`).join("")}
      ${`<div class="nowline" style="top:${(10.75 - H0) * ph}px;left:calc(50px + (100% - 50px) / 5);width:calc((100% - 50px) / 5)"></div>`}</div></section>
    <div class="stack"><section class="card"><div class="ph3">This week</div><div style="padding:0 14px 12px">${[["Billable", bill, "var(--accent)"], ["Non-billable", non, "#af52de"], ["Lunch and breaks", lunch, "#34c759"]].map(([l, h, c]) => `<div class="slarow" style="padding:4px 0"><span><i class="dotc" style="background:${c}"></i>${l}</span><b>${h.toFixed(2).replace(/\.?0+$/, "")} h</b></div>`).join("")}
        <div class="meter" style="margin:8px 0 4px;height:7px"><i style="width:${Math.round(bill / (bill + non) * 100)}%"></i></div><div class="muted" style="font-size:11.5px">Utilization ${Math.round(bill / (bill + non) * 100)}% · target 70%</div>
        <button class="btn sm pri" style="width:100%;justify-content:center;margin-top:10px" data-act="ts-submit">Submit timesheet</button></div></section>
      <section class="card"><div class="ph3">Calendars</div><div style="padding:0 14px 12px;display:grid;gap:6px">${Object.entries(EVT).map(([k, [c, l]]) => `<label class="row" style="flex-wrap:nowrap;font-size:12.5px"><input type="checkbox" checked><i class="dotc" style="background:${c}"></i>${l}</label>`).join("")}</div></section>
      <section class="card"><div class="ph3">Synced</div><div style="padding:0 14px 12px;font-size:12.5px;line-height:1.7"><div>${ic("circle-check", 'style="width:13px;height:13px;color:var(--good)"')} Outlook (Microsoft 365) · 2 min ago</div><div class="muted">Google Calendar · not connected</div><div class="muted">iCal feed for phones · on</div></div></section></div></div>`;
}

/* ---------- billing, knowledge base ---------- */
function billingPage() {
  return listPage("Billing", "Contracts, hours and time ready to invoice for each organization. Export to your accounting system.", ["Organization", "Contract", "Hours used this month", "Unbilled time", "Ready to invoice", "Last invoice"],
    ORGS.map((o, i) => [o.name, o.plan, ["27.5 of 40 h", "7 of 10 h", "—", "2 of 10 h", "0 of 20 h"][i], ["3.5 h", "4 h (over by 1 h)", "11.25 h", "0.75 h", "1.5 h"][i], ["$332.50", "$380.00", "$1,068.75", "$0.00", "$142.50"][i], ["1 Dec", "1 Dec", "1 Dec", "1 Dec", "1 Dec"][i]]),
    { act: `<div class="row"><button class="btn" data-act="toast-mock">${ic("file-text")}Contracts</button><button class="btn pri" data-act="toast-mock">${ic("download")}Export to QuickBooks or Xero</button></div>`, rowAct: `<button class="btn sm" data-act="toast-mock">Review</button>`, noun: "organizations", post: `<p class="muted" style="font-size:12px;margin-top:10px">Also exports CSV, and syncs with Stripe, QuickBooks Online, Xero and Sage. Time is approved on timesheets before it's billed.</p>` });
}
/* ================= service desk, Linear-style ================= */
const ME = () => (limited() ? "Riley Park" : "Jordan Smith");
/* ---------- live activity: who's working on what right now ----------
   Mockup data for other technicians; your own sessions come from the session tabs. The real product gets this from live presence on the Management Server. */
const OTHER = () => (ME() === "Riley Park" ? "Jordan Smith" : "Riley Park");
const TK_PRES = () => ({ 1042: [[OTHER(), "viewing"]], 1043: [[OTHER(), "typing a reply"]], 3115: [["Sam Ito", "working · timer 0:24"]] });
const EP_OTHERS = () => ({ "LT-AVERY-01": [["Sam Ito", "shell", "10:41"]], "DT-FRONTDESK": [[OTHER(), "live", "10:47"]], "SRV-FILE01": [["Sam Ito", "bg", "09:58"]], "TT-POS-02": [["Sam Ito", "obs", "10:30"]] });
const SESS_LABEL = { live: "Live session", obs: "Observing screen", bg: "Background session", shell: "Remote shell", cap: "Camera & mic" };
const userSees = (k) => k === "live" || k === "cap";
function epActive(name) {
  const mine = S.sessions.map((x, i) => ({ who: "You", kind: x.kind, mine: true, i, host: x.host })).filter((x) => x.host === name);
  return [...mine, ...(EP_OTHERS()[name] || []).map(([who, kind, since]) => ({ who, kind, since }))];
}
function tkActive(t) {
  const out = (TK_PRES()[t.id] || []).map(([who, what]) => ({ txt: `${who.split(" ")[0]} ${what}`, who }));
  if (S.tt.running && (S.tk === t.id || S.tkLast === t.id)) out.unshift({ txt: "Your timer is running", mine: true });
  epActive(t.dev).forEach((x) => out.push({ txt: `${x.mine ? "You" : x.who.split(" ")[0]} · ${{ live: "live session", obs: "observing", bg: "background", shell: "shell", cap: "camera/mic" }[x.kind]}`, red: userSees(x.kind), mine: x.mine }));
  return out;
}
const actChip = (a) => `<span class="actv ${a.red ? "red" : ""} ${a.mine ? "mine" : ""}" title="${esc(a.txt)} · happening now"><i class="pulse"></i>${esc(a.txt)}</span>`;
const sessChip = (x) => actChip({ txt: `${x.mine ? "You" : x.who.split(" ")[0]} · ${SESS_LABEL[x.kind]}`, red: userSees(x.kind), mine: x.mine });
function epBanner(host) {
  const a = epActive(host); if (!a.length) return "";
  return `<div class="presbar">${ic("radio")}<b>Open on ${host} right now</b>${a.map((x) => `<span class="presi">${x.mine ? `<span class="me-dot">You</span>` : avatar(x.who, 18)}<span>${x.mine ? "You" : esc(x.who)} · ${SESS_LABEL[x.kind]}${x.since ? ` since ${x.since}` : ""}${userSees(x.kind) ? ` · <span class="bad">Avery sees it</span>` : ""}</span>${x.mine ? `<button class="btn sm" data-stab="${x.i}">Switch to it</button>` : ""}</span>`).join("")}</div>`;
}
function tkBanner(t) {
  const p = TK_PRES()[t.id] || [], ss = epActive(t.dev);
  if (!p.length && !ss.length) return "";
  return `<div class="presbar">${ic("radio")}${p.map(([who, what]) => `<span class="presi">${avatar(who, 18)}<span><b>${esc(who)}</b> is ${what === "viewing" ? "also viewing this ticket" : what.startsWith("typing") ? "also here, typing a reply" : what}</span></span>`).join("")}${ss.map((x) => `<span class="presi">${ic(x.kind === "shell" ? "terminal" : x.kind === "cap" ? "video" : "monitor-play")}<span>${x.mine ? "You" : esc(x.who)} · ${SESS_LABEL[x.kind]} on ${t.dev}, open now</span>${x.mine ? `<button class="btn sm" data-stab="${x.i}">Switch to it</button>` : ""}</span>`).join("")}</div>`;
}
const initials = (n) => n.split(/[\s(]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const avatar = (n, sz = 20) => n ? `<span class="av2" style="width:${sz}px;height:${sz}px;font-size:${sz * 0.42}px;background-color:hsl(${[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 55% 48%)" title="${esc(n)}">${initials(n)}</span>` : `<span class="av2 empty" style="width:${sz}px;height:${sz}px" title="Unassigned"></span>`;
const PRI_ICON = { Urgent: `<span class="pico urg" title="Urgent">!</span>`, High: `<span class="pico" title="High"><i></i><i></i><i></i></span>`, Normal: `<span class="pico" title="Normal"><i></i><i></i><i class="off"></i></span>`, Low: `<span class="pico" title="Low"><i></i><i class="off"></i><i class="off"></i></span>` };
const ST_COLOR = { New: "#8e8e93", Open: "var(--accent)", "In progress": "#ff9f0a", "Waiting on contact": "#af52de", "Waiting on vendor": "#af52de", Scheduled: "#5ac8fa", "On hold": "#8e8e93", Closed: "var(--good)", "Closed (silent)": "var(--good)" };
const stIcon = (s) => `<span class="sico" style="--c:${ST_COLOR[s] || "#8e8e93"}" data-s="${s.startsWith("Closed") ? "done" : s === "In progress" ? "half" : s === "New" ? "empty" : "ring"}" title="${s}"></span>`;
const RATING = { 5: ["😀", "Great"], 4: ["🙂", "Good"], 3: ["😐", "Okay"], 2: ["🙁", "Poor"], 1: ["😞", "Bad"] };

/* activity per ticket */
S.act = {
  1042: [
    { k: "msg", who: "Avery Chen", role: "contact", via: ["Agent"], t: "09:58", body: "The printer on floor 2 says offline again. I need to print shipping labels before the 11:00 pickup.", att: "printer-error.png" },
    { k: "event", who: "System", t: "09:58", icon: "sparkles", text: "Created from the OpenDirectory Agent on LT-AVERY-01 with a screenshot and device details" },
    { k: "event", who: "System", t: "09:58", icon: "link", text: "Synced to ServiceNow as INC0012345 (two-way)" },
    { k: "change", who: "Riley Park", t: "10:01", field: "Status", from: "New", to: "In progress" },
    { k: "change", who: "Riley Park", t: "10:01", field: "Assignee", from: "Unassigned", to: "Riley Park" },
    { k: "msg", who: "Riley Park", role: "it", via: ["Email", "Agent"], to: "avery.chen@contoso.example · Cc Marco Ruiz", t: "10:01", body: "Thanks Avery, looking at it now. I can see the label printer driver is missing on your laptop." },
    { k: "time", who: "Riley Park", t: "10:13", from: "10:01", to: "10:13", min: 12, work: "Remote support", bill: true, note: "Diagnosed driver error" },
    { k: "note", who: "Riley Park", t: "10:03", body: "Driver 0x0000011b error, same as #998. Needs the signed Fluke driver from \\\\fs01\\drivers\\fluke. Avery has asked for admin rights; approving the app only." },
    { k: "time", who: "Jordan Smith", t: "10:26", from: "10:20", to: "10:26", min: 6, work: "Remote support", bill: true, note: "Background session: checked spooler" },
    { k: "msg", who: "Avery Chen", role: "contact", via: ["Email"], to: "it-help@contoso.example", t: "10:43", body: "I tried installing the driver but it asks for an admin password." },
  ],
  1022: [
    { k: "msg", who: "Finn Lund", role: "contact", via: ["Agent"], t: "Mon 14:02", body: "Outlook keeps asking for my password every few minutes." },
    { k: "msg", who: "Riley Park", role: "it", via: ["Email", "Agent"], to: "finn.lund@contoso.example", t: "Mon 14:40", body: "I've reset your Outlook profile. It should stop asking now." },
    { k: "time", who: "Riley Park", t: "Mon 14:40", from: "14:05", to: "14:40", min: 35, work: "Remote support", bill: true, note: "Rebuilt Outlook profile" },
    { k: "change", who: "Riley Park", t: "Mon 14:41", field: "Status", from: "In progress", to: "Closed" },
    { k: "event", who: "System", t: "Mon 14:41", icon: "mail", text: "Resolution and feedback survey emailed to Finn Lund" },
    { k: "feedback", who: "Finn Lund", t: "Mon 15:02", rating: 5, comment: "Riley fixed it in minutes and explained what happened.", answers: [["Was it fixed the first time?", "Yes"]] },
  ],
};
const actFor = (t) => S.act[t.id] || (S.act[t.id] = [{ k: "msg", who: t.contact, role: "contact", via: [t.src === "Agent" ? "Agent" : t.src === "Chat" ? "Chat" : t.src === "Phone" ? "Phone" : "Email"], t: t.upd, body: t.subj + ". Can someone take a look?" }]);
const timeOf = (t) => actFor(t).filter((a) => a.k === "time");
const fbOf = (t) => actFor(t).find((a) => a.k === "feedback");
S.links = { 1042: [["doc", "d1", "Floor 2 label printer (Fluke)"], ["pw", "p3", "Fluke LP-400 admin"], ["tk", 1031, "#1031 parent"]] };
Object.assign(S, { pop: null, panel: null, nt: null, afilter: "all", editAct: null, kf: 0, group: "status", tm: null });
S.tt.running = false;

/* ---------- ticket list ---------- */
function ticketsPage() {
  if (S.tkView === "connections") return connectionsPage();
  if (S.tk) return ticketPage(S.tickets.find((x) => x.id === S.tk));
  const me = ME(), tech = limited();
  const views = [["open", "Open", (t) => OPEN.includes(t.status)], ["mine", "Mine", (t) => t.who === me && OPEN.includes(t.status)], ["unassigned", "Unassigned", (t) => !t.who && OPEN.includes(t.status)], ["risk", "SLA at risk", (t) => ["warn", "bad"].includes(t.slaT) && OPEN.includes(t.status)], ["waiting", "Waiting", (t) => t.status.startsWith("Waiting")], ["closed", "Closed", (t) => t.status.startsWith("Closed")], ["all", "Everything", () => true]];
  const v = views.find((x) => x[0] === S.tkTab) || views[0], F = S.tkF;
  const scoped = S.tickets.filter(inOrg);
  const list = S.state === "empty" ? [] : scoped.filter(v[2]).filter((t) => (!F.status || t.status === F.status) && (!F.pri || t.pri === F.pri) && (!F.who || (F.who === "none" ? !t.who : t.who === F.who)) && (!F.type || t.type === F.type) && (!F.contact || t.contact === F.contact) && (!F.org || t.org === F.org));
  const gkey = { status: (t) => t.status, who: (t) => t.who || "Unassigned", org: (t) => orgOf(t.org).name, pri: (t) => t.pri, none: () => "All tickets" }[S.group];
  const order = S.group === "status" ? STATUSES : S.group === "pri" ? ["Urgent", "High", "Normal", "Low"] : null;
  const groups = {}; list.forEach((t) => { (groups[gkey(t)] = groups[gkey(t)] || []).push(t); });
  const gnames = Object.keys(groups).sort((a, b) => order ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b));
  S._flat = gnames.flatMap((g) => groups[g].map((t) => t.id));
  const fsel = (k, label, opts) => `<select class="in fchip ${F[k] ? "on" : ""}" data-tkf="${k}">${[["", label], ...opts.map((o) => Array.isArray(o) ? o : [o, o])].map(([val, l]) => `<option value="${val}" ${F[k] === val ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const bulk = S.tkSel.length ? `<div class="bulkbar"><b>${S.tkSel.length} selected</b><select class="in" data-bulk="who"><option value="">Assign…</option><option>Riley Park</option><option>Jordan Smith</option></select><select class="in" data-bulk="status"><option value="">Status…</option>${STATUSES.map((s) => `<option>${s}</option>`).join("")}</select><select class="in" data-bulk="pri"><option value="">Priority…</option><option>Urgent</option><option>High</option><option>Normal</option><option>Low</option></select><button class="btn sm" data-act="bulk-close">Close</button><button class="btn sm" data-act="bulk-silent">Close silently</button><button class="btn sm ghost" data-act="tksel-clear">Clear</button></div>` : "";
  return `<div class="lhead"><h1>Tickets</h1><span class="muted">${allOrgs() ? "All organizations" : orgOf(S.org).name}</span><span style="flex:1"></span>
      ${tech ? "" : `<a class="btn sm ghost" href="#notif">${ic("bell")}Notifications</a><button class="btn sm ghost" data-act="tk-conn">${ic("plug")}Connections</button>`}<button class="btn sm pri" data-act="nt-open">${ic("plus")}New ticket <kbd class="kb">C</kbd></button></div>
    <div class="lbar"><div class="seg2">${views.map(([k, l, f]) => `<button class="${S.tkTab === k ? "on" : ""}" data-tktab="${k}">${l} <span>${scoped.filter(f).length}</span></button>`).join("")}</div></div>
    <div class="lbar">${sbox("Search tickets  /")}${fsel("pri", "Priority", ["Urgent", "High", "Normal", "Low"])}${fsel("who", "Assignee", [["none", "Unassigned"], "Riley Park", "Jordan Smith"])}${fsel("type", "Type", TYPES)}${allOrgs() ? `<select class="in fchip ${F.org ? "on" : ""}" data-tkf="org"><option value="">Company</option>${ORGS.map((o) => `<option value="${o.id}" ${F.org === o.id ? "selected" : ""}>${o.name}</option>`).join("")}</select>` : ""}
      ${F.contact ? `<span class="pill acc">Contact: ${esc(F.contact)} <button class="link" data-act="tkf-contact-x">×</button></span>` : ""}${Object.values(F).some(Boolean) ? `<button class="btn sm ghost" data-act="tkf-clear">Clear</button>` : ""}
      <span style="flex:1"></span><label class="muted" style="font-size:12px">Group by <select class="in fchip" data-group>${[["status", "Status"], ["who", "Assignee"], ["org", "Company"], ["pri", "Priority"], ["none", "Nothing"]].map(([k, l]) => `<option value="${k}" ${S.group === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    ${bulk}
    <section class="card tlist">${list.length ? gnames.map((g) => `<div class="ghead">${S.group === "status" ? stIcon(g) : S.group === "who" ? avatar(g === "Unassigned" ? "" : g, 18) : S.group === "pri" ? PRI_ICON[g] : ""}<b>${esc(g)}</b><span class="muted">${groups[g].length}</span><span style="flex:1"></span><button class="btn sm ghost iconb" data-act="nt-open" aria-label="New ticket in ${esc(g)}">${ic("plus")}</button></div>
      ${groups[g].map((t) => { const i = S._flat.indexOf(t.id); return `<div class="trow ${S.kf === i ? "kf" : ""} ${S.tkSel.includes(t.id) ? "sel" : ""}" data-tk="${t.id}"><input type="checkbox" data-tksel="${t.id}" ${S.tkSel.includes(t.id) ? "checked" : ""} aria-label="Select #${t.id}">${PRI_ICON[t.pri]}<span class="mono muted tid">${t.id}</span>${stIcon(t.status)}<span class="ttl">${esc(t.subj)}</span>${t.tags.slice(0, 2).map((x) => `<span class="lbl">${x}</span>`).join("")}<span class="tmeta">${esc(t.contact)} · ${orgOf(t.org).name}</span><span class="sla ${t.slaT}">${t.slaT === "bad" ? "Overdue" : t.slaT === "warn" ? t.sla.replace("Respond in ", "") : t.status.startsWith("Closed") ? "" : t.due}</span>${tkActive(t).slice(0, 2).map(actChip).join("")}${avatar(t.who)}<span class="muted tupd">${t.upd}</span></div>`; }).join("")}`).join("")
      : `<div class="empty"><div class="ei">${ic("inbox")}</div><h4>No tickets here</h4><p>Change the view or clear the filters.</p><button class="btn sm pri" data-act="nt-open">New ticket</button></div>`}</section>
    <p class="muted" style="font-size:11.5px;margin-top:8px">Keys: <kbd class="kb">J</kbd>/<kbd class="kb">K</kbd> move · <kbd class="kb">Enter</kbd> open · <kbd class="kb">X</kbd> select · <kbd class="kb">C</kbd> new ticket · <kbd class="kb">/</kbd> search</p>`;
}

/* ---------- property popovers (ticket sidebar and new ticket) ---------- */
const PROPS = {
  status: ["Status", () => STATUSES], pri: ["Priority", () => ["Urgent", "High", "Normal", "Low"]], who: ["Assignee", () => ["", "Riley Park", "Jordan Smith", "Sam Ito", "Lena Ortiz"]], team: ["Team", () => ["Service Desk", "Infrastructure", "Field techs"]],
  org: ["Company", () => ORGS.map((o) => o.id)], contact: ["Contact", () => ["Avery Chen", "Marco Ruiz", "Dana Weiss", "Blake Diaz", "Casey Okafor", "Front desk (Kim Lee)", "Pia Holm", "Sam Ortiz", "Dr. Nina Patel", "Omar Haddad"]], type: ["Type", () => TYPES],
  cat: ["Category", () => Object.keys(SUBCATS)], sub: ["Subcategory", (t) => subOpts(t.cat)], due: ["Due", () => ["Today 17:00", "Tomorrow 12:00", "Fri 17:00", "Mon 09:00", "Pick a date…"]], dev: ["Asset", () => ["", "LT-AVERY-01", "LT-DANA-03", "DT-FRONTDESK", "SRV-FILE01", "FB-SRV-01", "TT-POS-02"]],
};
const propLabel = (k, v) => k === "org" ? orgOf(v).name : k === "who" ? (v || "Unassigned") : (v || "—");
const propView = (k, v) => k === "status" ? `${stIcon(v)} ${v}` : k === "pri" ? `${PRI_ICON[v]} ${v}` : k === "who" ? `${avatar(v, 18)} ${propLabel(k, v)}` : k === "org" ? `<span class="olog" style="width:18px;height:18px;font-size:9px">${initials(orgOf(v).name)}</span> ${propLabel(k, v)}` : k === "contact" ? `${avatar(v, 18)} ${esc(v)}` : esc(propLabel(k, v));
function popover(target, k, obj) {
  const [label, optsFn] = PROPS[k], q = (S.popq || "").toLowerCase();
  const opts = optsFn(obj).filter((o) => !q || propLabel(k, o).toLowerCase().includes(q));
  return `<div class="pop" role="listbox" aria-label="${label}"><input class="in" id="popq" placeholder="${label}…" value="${esc(S.popq || "")}" autocomplete="off">${opts.map((o) => `<button class="popi ${o === obj[k] ? "on" : ""}" data-pick="${target}|${k}|${esc(o)}">${propView(k, o)}${o === obj[k] ? `<span style="margin-left:auto">✓</span>` : ""}</button>`).join("")}${k === "sub" || k === "contact" || k === "due" ? `<div class="muted" style="font-size:11px;padding:6px 8px">Not listed? Type it and press Enter.</div>` : ""}</div>`;
}
function propRow(target, k, obj) {
  const open = S.pop === target + "|" + k;
  return `<div class="prow"><span class="pl">${PROPS[k][0]}</span><span class="pv-wrap"><button class="pv" data-popk="${target}|${k}">${propView(k, obj[k])}</button>${open ? popover(target, k, obj) : ""}</span></div>`;
}
function applyProp(target, k, v) {
  if (target === "nt") { S.nt[k] = v; if (k === "cat") S.nt.sub = subOpts(v)[0]; return; }
  const t = S.tickets.find((x) => x.id === S.tk), from = t[k];
  if (from === v) return;
  t[k] = v; if (k === "cat") t.sub = subOpts(v)[0];
  actFor(t).push({ k: "change", who: ME(), t: "now", field: PROPS[k][0], from: propLabel(k, from), to: propLabel(k, v) });
  t.upd = "Just now";
}

/* ---------- ticket view ---------- */
function actBox(a, i, t) {
  const editing = S.editAct === i;
  const menu = (a.k === "msg" || a.k === "note") && (a.role !== "contact") ? `<button class="btn sm ghost iconb amore" data-editact="${i}" aria-label="Edit">${ic("pencil")}</button>` : "";
  if (a.k === "msg" || a.k === "note") {
    const contact = a.role === "contact";
    return `<div class="abox ${a.k} ${contact ? "inb" : "outb"}"><div class="ahead">${avatar(a.who, 24)}<b>${esc(a.who)}</b><span class="muted">${a.k === "note" ? "🔒 internal note · only IT sees this" : contact ? "wrote" : "replied"}</span>
      ${a.k === "msg" ? `<span class="via">${contact ? "via " : "sent by "}${a.via.map((x) => `<span class="vchip">${ic({ Email: "mail", Agent: "monitor", SMS: "message-square-text", Teams: "message-circle", Chat: "message-circle", Phone: "phone" }[x] || "send", 'style="width:11px;height:11px"')}${x}</span>`).join("")}</span>` : ""}
      <span style="flex:1"></span>${a.edited ? `<span class="muted" title="Edited by ${esc(a.editedBy || a.who)}">edited</span>` : ""}<span class="muted">${a.t}</span>${menu}</div>
      ${a.to && !editing ? `<div class="muted ato">To: ${esc(a.to)}</div>` : ""}
      ${editing ? `<textarea class="in" id="editbody" rows="4">${esc(a.body)}</textarea><div class="row end" style="margin-top:6px">${a.k === "msg" ? `<span class="muted" style="font-size:11.5px;margin-right:auto">Already delivered by ${a.via.join(" and ")}. Saving updates it here and in My tickets; email can't be recalled.</span>` : ""}<button class="btn sm" data-act="edit-cancel">Cancel</button><button class="btn sm pri" data-act="edit-save">Save</button></div>`
        : `<div class="abody">${esc(a.body)}</div>${a.att ? `<div class="pill" style="margin-top:8px">${ic("paperclip")}${a.att}</div>` : ""}`}</div>`;
  }
  if (a.k === "change") return `<div class="abox ev">${ic(a.field === "Status" ? "circle-dot" : a.field === "Assignee" ? "user" : a.field === "Priority" ? "signal" : "pencil")}<span>${avatar(a.who, 16)} <b>${esc(a.who)}</b> changed ${a.field.toLowerCase()} from ${a.field === "Status" ? `${stIcon(a.from)} <b>${esc(a.from)}</b>` : `<b>${esc(a.from)}</b>`} to ${a.field === "Status" ? `${stIcon(a.to)} <b>${esc(a.to)}</b>` : `<b>${esc(a.to)}</b>`}</span><span class="muted">${a.t}</span></div>`;
  if (a.k === "event") return `<div class="abox ev">${ic(a.icon || "info")}<span>${esc(a.text)}</span><span class="muted">${a.t}</span></div>`;
  if (a.k === "time") return `<div class="abox ev time">${ic("timer")}<span>${avatar(a.who, 16)} <b>${esc(a.who)}</b> logged <b>${fmtM(a.min)}</b> · ${a.from}–${a.to} · ${a.work}${a.bill ? " · billable" : ""}${a.note ? ` · <span class="muted">${esc(a.note)}</span>` : ""}</span><button class="btn sm ghost" data-timeedit="${i}">Edit</button><span class="muted">${a.t}</span></div>`;
  if (a.k === "feedback") return `<div class="abox fb"><div class="ahead">${avatar(a.who, 24)}<b>${esc(a.who)}</b><span class="muted">rated this ticket</span><span style="flex:1"></span><span class="muted">${a.t}</span></div><div class="fbrate"><span class="fbface">${RATING[a.rating][0]}</span><b>${RATING[a.rating][1]}</b><span class="muted">${a.rating} of 5</span></div>${a.comment ? `<div class="abody">“${esc(a.comment)}”</div>` : `<div class="muted" style="font-size:12px">No comment left.</div>`}${(a.answers || []).map(([q2, ans]) => `<div class="muted" style="font-size:12px;margin-top:4px">${esc(q2)} <b style="color:var(--ink)">${esc(ans)}</b></div>`).join("")}</div>`;
  return "";
}
function ticketPage(t) {
  if (!t) return "";
  const lst = S.tickets.filter(inOrg), idx = lst.findIndex((x) => x.id === t.id);
  const acts = actFor(t), f = S.afilter;
  const shown = acts.map((a, i) => [a, i]).filter(([a]) => f === "all" || (f === "msg" && a.k === "msg") || (f === "note" && a.k === "note") || (f === "change" && (a.k === "change" || a.k === "event")) || (f === "time" && a.k === "time") || (f === "fb" && a.k === "feedback"));
  const tmin = timeOf(t).reduce((a, x) => a + x.min, 0) + Math.floor(S.tt.secs / 60), fb = fbOf(t);
  const contactAll = S.tickets.filter((x) => x.contact === t.contact).length, orgAll = S.tickets.filter((x) => x.org === t.org).length;
  return `<div class="tbar2"><button class="btn sm ghost" data-act="tk-back">${ic("arrow-left")}</button><a class="acc" data-act="tk-back" style="cursor:pointer">Tickets</a><span class="muted">›</span><span class="muted">${orgOf(t.org).name}</span><span class="muted">›</span><span class="mono">#${t.id}</span>${t.ext ? `<span class="lbl">${ic("link", 'style="width:11px;height:11px"')} ${t.ext}</span>` : ""}
      <span style="flex:1"></span><span class="muted" style="font-size:12px">${idx + 1} of ${lst.length}</span><button class="btn sm ghost iconb" data-tknav="${lst[idx - 1] ? lst[idx - 1].id : ""}" ${lst[idx - 1] ? "" : "disabled"} aria-label="Previous (K)">${ic("chevron-up")}</button><button class="btn sm ghost iconb" data-tknav="${lst[idx + 1] ? lst[idx + 1].id : ""}" ${lst[idx + 1] ? "" : "disabled"} aria-label="Next (J)">${ic("chevron-down")}</button>
      <span class="split"><button class="btn sm" data-act="close-menu">${ic("circle-check")}Close ${ic("chevron-down")}</button>${S.menu2 === "close" ? `<div class="menu2" style="right:0;left:auto;width:330px"><button class="mi2" data-act="tk-close">${ic("circle-check")}<span><b>Close</b><small>Emails ${esc(t.contact)} the resolution and the feedback survey.</small></span></button><button class="mi2" data-act="tk-close-silent">${ic("bell-off")}<span><b>Close silently</b><small>No email, notification or survey. For spam, duplicates and internal tickets.</small></span></button></div>` : ""}</span>
      <span class="split"><button class="btn sm ghost iconb" data-act="more-menu" aria-label="More">${ic("ellipsis")}</button>${S.menu2 === "more" ? `<div class="menu2" style="right:0;left:auto;width:220px">${[["git-merge", "Merge into…"], ["split", "Split"], ["calendar-plus", "Schedule"], ["git-branch", "Link to problem"], ["copy", "Copy link"], ["printer", "Print"]].map(([i2, l]) => `<button class="mi2" data-act="toast-mock">${ic(i2)}<span><b style="font-weight:500">${l}</b></span></button>`).join("")}</div>` : ""}</span></div>
  <div class="tview">
    <div class="tmain">
      ${tkBanner(t)}
      <textarea class="ttitle" data-tfield="subj" rows="1" aria-label="Title">${esc(t.subj)}</textarea>
      <div class="tdesc">${esc(acts[0] && acts[0].k === "msg" ? acts[0].body : "")}</div>
      <div class="tquick"><button class="btn sm" data-act="tk-take">${ic("user-check")}${t.who === ME() ? "Assigned to you" : "Assign to me"}</button><button class="btn sm" data-act="tm-new">${ic("timer")}Log time</button><button class="btn sm" data-act="tk-rd">${ic("monitor-play")}Connect to ${t.dev || "device"}</button><button class="btn sm" data-act="fb-send">${ic("smile")}Send feedback form</button></div>
      <div class="ahdr"><b>Activity</b><div class="seg2 small">${[["all", "All"], ["msg", "Messages"], ["note", "Notes"], ["change", "Changes"], ["time", "Time"], ["fb", "Feedback"]].map(([k, l]) => `<button class="${f === k ? "on" : ""}" data-afilter="${k}">${l}</button>`).join("")}</div></div>
      <div class="alist">${shown.map(([a, i]) => actBox(a, i, t)).join("")}</div>
      <div class="composer3 ${S.tkMode === "note" ? "note" : ""}">
        <div class="ctabs2"><button class="${S.tkMode === "pub" ? "on" : ""}" data-tkmode="pub">Reply</button><button class="${S.tkMode === "note" ? "on" : ""}" data-tkmode="note">🔒 Internal note</button></div>
        ${S.tkMode === "pub" ? `<div class="cto"><span class="muted">To</span> ${avatar(t.contact, 18)} ${esc(t.contact)}${t.cc.length ? ` <span class="muted">Cc</span> ${t.cc.map(esc).join(", ")}` : ""}<span style="flex:1"></span><span class="muted">Send by</span>${[["email", "Email"], ["agent", "Agent"], ["sms", "SMS"], ["teams", "Teams"]].map(([k, l]) => `<button class="vchip tog ${S.chan[k] ? "on" : ""}" data-chantog="${k}">${l}</button>`).join("")}<a class="muted" href="#notif" title="Notification settings">${ic("settings", 'style="width:13px;height:13px"')}</a></div>` : ""}
        <textarea id="tkbody" rows="4" placeholder="${S.tkMode === "note" ? "Only IT sees notes. Type @ to mention someone." : `Reply to ${esc(t.contact.split(" ")[0])}…`}"></textarea>
        <div class="row"><select class="in" style="width:auto" data-macro><option value="">Macro…</option><option>Driver installed, please try again</option><option>Need more information</option><option>Restart your computer</option><option>Closing: no reply in 3 days</option></select><button class="btn sm ghost" data-act="toast-mock">${ic("book-open")}Article</button><button class="btn sm ghost" aria-label="Attach">${ic("paperclip")}</button><span style="flex:1"></span><select class="in" style="width:auto" id="tkafter"><option value="">Keep status</option>${STATUSES.map((s) => `<option>${s}</option>`).join("")}</select><button class="btn sm pri" data-act="tk-send">${S.tkMode === "note" ? "Add note" : "Send"} <kbd class="kb">Ctrl ↵</kbd></button></div>
      </div>
    </div>
    <aside class="tsidebar">
      ${["status", "pri", "who", "team"].map((k) => propRow("tk", k, t)).join("")}
      <div class="psep"></div>
      ${["org", "contact", "type", "cat", "sub", "due", "dev"].map((k) => propRow("tk", k, t)).join("")}
      <div class="prow"><span class="pl">Cc</span><span class="chips">${t.cc.map((c) => `<span class="lbl">${esc(c)}</span>`).join("") || `<span class="muted">None</span>`}</span></div>
      <div class="prow" style="align-items:flex-start;padding-top:6px"><span class="pl">Linked</span><span class="chips">${(S.links[t.id] || []).map(([k, id, l]) => `<button class="lchip ${k === "pw" ? "pw" : ""}" ${k === "doc" ? `data-doc="${id}"` : k === "pw" ? `data-pw="${id}"` : k === "tk" ? `data-tk="${id}"` : `data-go="endpoint"`}>${ic(k === "doc" ? "file-text" : k === "pw" ? "key-round" : k === "tk" ? "ticket" : "monitor", 'style="width:11px;height:11px"')}${esc(l)}</button>`).join("")}<button class="btn sm ghost" data-act="link-pick">${ic("plus")}Link</button></span></div>
      <div class="prow"><span class="pl">Tags</span><span class="chips">${t.tags.map((c) => `<span class="lbl">${esc(c)}</span>`).join("") || `<span class="muted">None</span>`}</span></div>
      <div class="psep"></div>
      <div class="prow"><span class="pl">SLA</span><span class="${t.slaT}" style="font-size:12.5px">${t.sla}</span></div>
      <div class="prow"><span class="pl">Time</span><span><b>${fmtM(tmin)}</b> <span class="muted">total</span></span></div>
      <div class="timer2 ${S.tt.running ? "on" : ""}"><span class="tdot"></span><b id="ttime">${fmtT(S.tt.secs)}</b><span class="muted" id="tstate" style="font-size:11px">${S.tt.running ? "tracking" : "paused" + (S.tt.why ? ": " + S.tt.why : "")}</span><span style="flex:1"></span><button class="btn sm ghost" data-ttadj="-1" aria-label="Minus 1 minute">−1</button><button class="btn sm ghost" data-ttadj="1" aria-label="Plus 1 minute">+1</button><button class="btn sm ghost iconb" data-act="tt-toggle" aria-label="${S.tt.running ? "Pause" : "Start"}">${ic(S.tt.running ? "pause" : "play")}</button><button class="btn sm ghost" data-act="tt-commit" title="Save the timer as a time entry">Save</button></div>
      <div class="prow"><span class="pl">Feedback</span>${fb ? `<button class="pv" data-afilter="fb">${RATING[fb.rating][0]} ${RATING[fb.rating][1]}${fb.comment ? " · comment" : ""}</button>` : `<span class="muted" style="font-size:12.5px">${t.status.startsWith("Closed") ? "No response yet" : "Sent when closed"}</span>`}</div>
      <div class="psep"></div>
      <div class="ctxcard"><div class="spread">${avatar(t.contact, 28)}<div style="flex:1;min-width:0"><b>${esc(t.contact)}</b><div class="muted" style="font-size:11.5px">${person(t.contact).title}</div></div><button class="btn sm ghost" data-user="${esc(t.contact)}">Profile</button></div>
        <div class="muted" style="font-size:12px;margin-top:6px">${person(t.contact).email}<br>${person(t.contact).phone} · ext. ${person(t.contact).ext}</div>
        <button class="ctxbtn" data-panel="contact|${esc(t.contact)}">${ic("ticket")}<span>${esc(t.contact.split(" ")[0])}'s tickets</span><b>${contactAll + 3}</b>${ic("panel-right-open")}</button></div>
      <div class="ctxcard"><div class="spread"><span class="olog">${initials(orgOf(t.org).name)}</span><div style="flex:1;min-width:0"><b>${orgOf(t.org).name}</b><div class="muted" style="font-size:11.5px">${orgOf(t.org).plan} · ${orgOf(t.org).hours}</div></div></div>
        <div class="callout info" style="margin-top:8px;padding:6px 8px;font-size:11.5px">Shipping pickups at 11:00 and 16:00. Prioritize label printers.</div>
        <button class="ctxbtn" data-panel="company|${t.org}">${ic("building-2")}<span>Company tickets</span><b>${orgAll + 41}</b>${ic("panel-right-open")}</button></div>
    </aside>
  </div>`;
}

/* ---------- side window: all tickets for a contact or company ---------- */
const OLD = (who, org) => [[901, "Can't open shared calendar", "Closed"], [934, "Laptop fan is loud", "Closed"], [977, "Teams camera not working", "Closed (silent)"]].map(([id, subj, status], i) => ({ id, subj, status, pri: "Normal", who: "Riley Park", contact: who, org, upd: ["3 weeks ago", "2 months ago", "4 months ago"][i], tags: [], slaT: "good", sla: "Met", due: "—" }));
function sidePanel() {
  const p = S.panel; if (!p) return "";
  const isC = p.kind === "contact";
  let rows = isC ? [...S.tickets.filter((x) => x.contact === p.key), ...OLD(p.key, "contoso")] : [...S.tickets.filter((x) => x.org === p.key), ...Array.from({ length: 8 }, (_, i) => ({ id: 800 + i * 7, subj: ["Printer jam on floor 1", "New phone for reception", "Wi-Fi slow in meeting room", "Reset MFA for Ines", "Install Adobe Acrobat", "Shared drive full", "Email bounced from client", "Monitor flickering"][i], status: i % 3 ? "Closed" : "Closed (silent)", pri: "Normal", who: i % 2 ? "Riley Park" : "Jordan Smith", contact: ["Marco Ruiz", "Kim Lee", "Dana Weiss", "Ines Moreau", "Blake Diaz", "Casey Okafor", "Finn Lund", "Hugo Brandt"][i], org: p.key, upd: `${i + 1} weeks ago`, tags: [], slaT: "good", sla: "Met", due: "—" }))];
  const tab = p.tab || "open", q = (p.q || "").toLowerCase();
  const all = rows.length, open = rows.filter((r) => OPEN.includes(r.status)).length;
  rows = rows.filter((r) => (tab === "all" || (tab === "open" ? OPEN.includes(r.status) : r.status.startsWith("Closed"))) && (!q || (`#${r.id} ${r.subj} ${r.contact}`).toLowerCase().includes(q)));
  return `<div class="sp-scrim" data-act="panel-close"></div><aside class="spanel" role="dialog" aria-label="Tickets">
    <div class="sphead">${isC ? avatar(p.key, 36) : `<span class="olog" style="width:36px;height:36px">${initials(orgOf(p.key).name)}</span>`}<div style="flex:1"><h2>${isC ? esc(p.key) : orgOf(p.key).name}</h2><div class="muted" style="font-size:12px">${isC ? `${person(p.key).title} · ${person(p.key).company}` : `${orgOf(p.key).plan} · ${orgOf(p.key).sla}`}</div></div><button class="btn sm pri" data-act="nt-open">${ic("plus")}New ticket</button><button class="btn sm ghost iconb" data-act="panel-close" aria-label="Close">${ic("x")}</button></div>
    <div class="spstats">${[["Open", open], ["All time", all + (isC ? 0 : 33)], ["Avg rating", isC ? "😀 5.0" : "🙂 4.5"], ["Time this month", isC ? "0:53" : "27:30"]].map(([a, b]) => `<div><b>${b}</b><span>${a}</span></div>`).join("")}</div>
    <div class="lbar" style="padding:0 16px"><div class="seg2 small">${[["open", "Open"], ["closed", "Closed"], ["all", "All"]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-ptab="${k}">${l}</button>`).join("")}</div><div class="search2" style="flex:1">${ic("search")}<input id="pq" value="${esc(p.q || "")}" placeholder="Search these tickets"></div></div>
    <div class="spbody">${rows.map((t) => `<div class="trow" data-tk="${S.tickets.some((x) => x.id === t.id) ? t.id : ""}" ${S.tickets.some((x) => x.id === t.id) ? "" : `data-act="toast-mock"`}>${PRI_ICON[t.pri]}<span class="mono muted tid">${t.id}</span>${stIcon(t.status)}<span class="ttl">${esc(t.subj)}</span>${isC ? "" : `<span class="tmeta">${esc(t.contact)}</span>`}${avatar(t.who)}<span class="muted tupd">${t.upd}</span></div>`).join("") || `<div class="empty" style="padding:24px"><p>No tickets.</p></div>`}</div></aside>`;
}

/* ---------- new ticket (quick create) ---------- */
function newTicketModal() {
  const n = S.nt; if (!n) return "";
  return `<div class="scrim" data-act="nt-close"></div><div class="ntm" role="dialog" aria-label="New ticket">
    <div class="nthead"><span class="olog" style="width:20px;height:20px;font-size:9px">${initials(orgOf(n.org).name)}</span><span class="muted">${orgOf(n.org).name}</span><span class="muted">›</span><b>New ticket</b><span style="flex:1"></span><button class="btn sm ghost iconb" data-act="nt-close" aria-label="Close">${ic("x")}</button></div>
    <input class="ntitle" id="nttitle" placeholder="Ticket title" value="${esc(n.title)}" autocomplete="off">
    <textarea class="ndesc" id="ntdesc" rows="5" placeholder="Describe the problem or request… (this is the first message, sent to the contact)">${esc(n.desc)}</textarea>
    <div class="nchips">${["status", "pri", "who", "contact", "org", "type", "cat", "sub", "due", "dev"].map((k) => { const open = S.pop === "nt|" + k; return `<span class="pv-wrap"><button class="nchip ${k === "contact" && !n.contact ? "need" : ""}" data-popk="nt|${k}">${k === "contact" && !n.contact ? `${ic("user")} Contact` : propView(k, n[k])}</button>${open ? popover("nt", k, n) : ""}</span>`; }).join("")}</div>
    <div class="ntfoot"><span class="muted" style="font-size:12px">Tell ${n.contact ? esc(n.contact.split(" ")[0]) : "the contact"} by</span>${[["email", "Email"], ["agent", "Agent"], ["sms", "SMS"]].map(([k, l]) => `<button class="vchip tog ${S.chan[k] ? "on" : ""}" data-chantog="${k}">${l}</button>`).join("")}<button class="btn sm ghost" aria-label="Attach">${ic("paperclip")}</button><span style="flex:1"></span>${sw("ntmore", !!S.ntMore, "Create more")}<button class="btn sm pri" data-act="nt-create">Create ticket <kbd class="kb">Ctrl ↵</kbd></button></div></div>`;
}

/* ---------- time entry (from and to) ---------- */
function shotModal() {
  const m = S.shot; if (!m) return "";
  return `<div class="scrim" data-act="shot-close"></div><div class="ntm" style="width:min(640px,94vw)" role="dialog" aria-label="Screenshot">
    <div class="nthead"><b>Screenshot of LT-AVERY-01</b><span class="muted">Avery Chen · today ${m.at} · silent</span><span style="flex:1"></span><button class="btn sm ghost iconb" data-act="shot-close" aria-label="Close">${ic("x")}</button></div>
    <div style="padding:14px 18px;display:grid;gap:10px">
      <div style="border-radius:8px;overflow:hidden;border:1px solid var(--line);aspect-ratio:16/9;background:linear-gradient(180deg,#1f4e8c 0 6%,#eef2f8 6% 100%);position:relative">
        <div style="position:absolute;left:8%;top:16%;width:52%;height:60%;background:#fff;border-radius:6px;box-shadow:0 4px 16px rgb(0 0 0 / .2);padding:10px;font-size:11px;color:#222"><b>Printers &amp; scanners</b><div style="margin-top:8px;padding:6px;border:1px solid #ddd;border-radius:4px">Floor 2 Label Printer <span style="color:#c00">· Offline · driver missing</span></div><div style="margin-top:6px;padding:6px;border:1px solid #ddd;border-radius:4px">Microsoft Print to PDF</div></div>
        <div style="position:absolute;right:6%;top:24%;width:28%;height:40%;background:#fff;border-radius:6px;box-shadow:0 4px 16px rgb(0 0 0 / .2);padding:8px;font-size:10.5px;color:#222"><b>User Account Control</b><div style="margin-top:6px">Enter an administrator user name and password to continue.</div></div>
      </div>
      <p class="muted" style="font-size:12px;margin:0">Nothing showed on Avery's screen and Avery wasn't asked. Shows Avery's actual desktop as it was at ${m.at}. Recorded in the Audit Log; any screenshot that's kept is subject to retention (Settings › Backup &amp; Restore).</p></div>
    <div class="ntfoot"><button class="btn sm" data-act="shot-take">${ic("refresh-cw")} Take another</button><span style="flex:1"></span><button class="btn sm" data-act="toast-mock">${ic("download")} Download</button>${m.attached ? `<span class="pill good">Attached to #1042</span>` : `<button class="btn sm pri" data-act="shot-attach">${ic("paperclip")} Attach to ticket #1042 (internal note)</button>`}</div></div>`;
}
function timeModal() {
  const m = S.tm; if (!m) return "";
  const mins = (() => { const [a, b] = [m.from, m.to].map((x) => { const [h, mm] = x.split(":").map(Number); return h * 60 + mm; }); return Math.max(0, b - a); })();
  return `<div class="scrim" data-act="tm-close"></div><div class="ntm" style="width:min(520px,94vw)" role="dialog" aria-label="Time entry">
    <div class="nthead"><b>${m.i != null ? "Edit time" : "Log time"}</b><span class="muted">#${S.tk}</span><span style="flex:1"></span><button class="btn sm ghost iconb" data-act="tm-close" aria-label="Close">${ic("x")}</button></div>
    <div style="padding:14px 18px;display:grid;gap:12px">
      <div class="grid3" style="gap:10px;grid-template-columns:1.2fr 1fr 1fr"><label class="f"><span>Date</span><input class="in" type="date" value="2026-12-08"></label><label class="f"><span>From</span><input class="in" type="time" id="tmfrom" value="${m.from}"></label><label class="f"><span>To</span><input class="in" type="time" id="tmto" value="${m.to}"></label></div>
      <div class="row"><span class="muted">Duration</span><b id="tmdur" style="font-size:18px">${fmtM(mins)}</b><span class="muted" style="font-size:12px">${[[-15, "−15"], [-5, "−5"], [-1, "−1"], [1, "+1"], [5, "+5"], [15, "+15"]].map(([v, l]) => `<button class="btn sm ghost" data-tmadj="${v}">${l}</button>`).join("")}</span></div>
      <div class="grid2" style="gap:10px"><label class="f"><span>Work type</span><select class="in" id="tmwork">${["Remote support", "On-site", "Phone", "Admin", "Project", "Travel"].map((w) => `<option ${w === m.work ? "selected" : ""}>${w}</option>`).join("")}</select></label><label class="f"><span>Who</span><select class="in"><option>${m.who}</option><option>Riley Park</option><option>Jordan Smith</option></select></label></div>
      <label class="f"><span>Note</span><input class="in" id="tmnote" value="${esc(m.note)}" placeholder="What did you do?"></label>
      ${sw("tmbill", m.bill, "Billable · Remote support $95/h")}
      <p class="muted" style="font-size:11.5px;margin:0">Shows on your calendar and timesheet, and on ${orgOf((S.tickets.find((x) => x.id === S.tk) || {}).org).name}'s contract.</p></div>
    <div class="ntfoot">${m.i != null ? `<button class="btn sm dng" data-act="tm-del">Delete</button>` : ""}<span style="flex:1"></span><button class="btn sm" data-act="tm-close">Cancel</button><button class="btn sm pri" data-act="tm-save">Save</button></div></div>`;
}
function overlays() {
  let el = $("#overlays"); if (!el) { el = document.createElement("div"); el.id = "overlays"; ($("#frame") || document.body).appendChild(el); }
  redraw(el, sidePanel() + newTicketModal() + timeModal() + shotModal()); icons();
  const pq = $("#popq"); if (pq && S.pop && S.pop.startsWith("nt|")) { pq.focus(); pq.setSelectionRange(pq.value.length, pq.value.length); }
}

/* ================= MSP scale: many companies ================= */
const MORE_ORGS = (() => {
  const a = ["Blue Harbor", "Summit Ridge", "Cedar Point", "Ironwood", "Maple Leaf", "Silver Lake", "Redstone", "Oak Valley", "Northstar", "Brightwater", "Granite Peak", "Willow Creek", "Pinecrest", "Riverbend", "Lakeside", "Harborview", "Clearwater", "Stonebridge", "Fox Hollow", "Eastgate"];
  const b = ["Dental", "Law Group", "Accounting", "Veterinary Clinic", "Logistics", "Realty", "Pharmacy", "Architects", "Insurance", "Church", "Auto Repair", "Chiropractic", "Bakery", "Marketing", "Engineering", "School"];
  const out = []; let n = 0;
  for (let i = 0; i < a.length && out.length < 143; i++) for (let j = 0; j < b.length && out.length < 143; j++) { if ((i * 7 + j * 3) % 5 === 0) continue; n++; out.push({ id: "c" + n, name: `${a[i]} ${b[j]}`, domain: `${a[i].toLowerCase().replace(/ /g, "")}${b[j].split(" ")[0].toLowerCase()}.example`, eps: 4 + ((i * 13 + j * 7) % 60), users: 3 + ((i * 11 + j * 5) % 70), plan: ["Managed", "Managed Plus", "Pay as you go", "Break-fix"][(i + j) % 4], hours: "", sla: ["Standard (4 h / 2 d)", "Business (1 h / 8 h)"][(i + j) % 2], techs: 1 + (i + j) % 3, health: ["good", "good", "good", "warn", "bad"][(i * 3 + j) % 5] }); }
  return out;
})();
const ALL_ORGS = () => [...ORGS, ...MORE_ORGS];
const orgOf2 = (id) => ALL_ORGS().find((o) => o.id === id) || orgOf(id);
S.pinned = ["contoso", "fabrikam", "tailspin"]; S.recent = ["contoso", "woodgrove", "c12"];
function linkSheet() {
  const q = (S.lq || "").toLowerCase();
  const items = [...DOCS.map((d) => ["doc", d.id, d.title, `Document · ${d.org === "global" ? "Global" : orgOf2(d.org).name}`]), ...PW.map((p) => ["pw", p.id, p.name, `Password · ${orgOf2(p.org).name}`]), ...S.tickets.map((t) => ["tk", t.id, `#${t.id} ${t.subj}`, `Ticket · ${orgOf2(t.org).name}`]), ...ENDPOINTS.slice(0, 12).map((e) => ["asset", e.n, e.n, `Asset · ${orgOf2(e.org).name}`])].filter((x) => !q || (x[2] + " " + x[3]).toLowerCase().includes(q)).slice(0, 12);
  sheet(`<header><h2>Link something</h2><p>Links go both ways: the other item shows a link back here.</p></header><div class="bd"><div class="search2">${ic("search")}<input id="lq" value="${esc(S.lq || "")}" placeholder="Search documents, passwords, tickets, assets…" autocomplete="off"></div><div style="margin-top:8px;display:grid;gap:2px">${items.map(([k, id, l, sub]) => `<button class="popi" data-linkadd="${k}|${id}|${esc(l)}">${ic({ doc: "file-text", pw: "key-round", tk: "ticket", asset: "monitor" }[k])}<span style="flex:1;min-width:0"><b style="font-weight:500">${esc(l)}</b><div class="muted" style="font-size:11.5px">${sub}</div></span></button>`).join("")}</div></div><footer><button class="btn" data-close>Close</button></footer>`, true);
}
function orgSwitcher() {
  const q = (S.orgq || "").toLowerCase(), tech = limited();
  const all = ALL_ORGS(), match = q ? all.filter((o) => (o.name + " " + o.domain).toLowerCase().includes(q)).slice(0, 12) : [];
  const item = (x) => `<button class="mi2 ${S.org === x.id ? "sel" : ""}" data-org="${x.id}"><span class="olog">${initials(x.name)}</span><span style="flex:1;min-width:0"><b>${x.name}</b><small>${x.domain} · ${x.eps} endpoints</small></span>${x.health !== "good" ? `<span class="${x.health}">●</span>` : ""}</button>`;
  return `<div class="menu2 orgmenu" role="menu"><div class="search2" style="margin:4px 4px 6px">${ic("search")}<input id="orgq" value="${esc(S.orgq || "")}" placeholder="Find one of ${all.length} organizations…" autocomplete="off"></div>
    ${q ? (match.map(item).join("") || `<p class="muted" style="padding:8px">No match.</p>`) : `<button class="mi2 ${allOrgs() ? "sel" : ""}" data-org="all">${ic("layers")}<span><b>All organizations</b><small>${all.length} organizations · ${all.reduce((s2, x) => s2 + x.eps, 0).toLocaleString()} endpoints</small></span></button>
      <div class="mh">Pinned</div>${S.pinned.map((id) => item(orgOf2(id))).join("")}<div class="mh">Recent</div>${S.recent.map((id) => item(orgOf2(id))).join("")}`}
    ${tech ? "" : `<div style="border-top:1px solid var(--line);margin-top:4px;padding-top:4px"><a class="mi2" href="#orgs">${ic("building-2")}<span><b>All organizations list</b><small>Search, filter and open company pages</small></span></a></div>`}</div>`;
}
function orgsPage() {
  const all = ALL_ORGS(), f = S.orgf || "";
  const list = all.filter((o) => !f || (f === "attention" ? o.health !== "good" : o.plan === f));
  return `<div class="ph"><div><h1>Organizations</h1><p>${MSP} · ${all.length} organizations · ${all.reduce((s2, x) => s2 + x.eps, 0).toLocaleString()} endpoints · ${all.reduce((s2, x) => s2 + x.users, 0).toLocaleString()} users</p></div><div class="row"><button class="btn sm" data-act="toast-mock">${ic("upload")}Import from CSV or PSA</button><button class="btn sm pri" data-act="org-new">${ic("plus")}Add organization</button></div></div>
  <div class="kpis">${[["Need attention", all.filter((o) => o.health === "bad").length, "bad"], ["Warnings", all.filter((o) => o.health === "warn").length, "warn"], ["Open tickets", S.tickets.filter((t) => OPEN.includes(t.status)).length + 214, ""], ["SLA breached", 6, "bad"], ["Contracts renewing this month", 9, ""]].map(([l, v, tone]) => `<div class="kpi ${tone}"><span class="kv">${v}</span><span class="kl">${l}</span></div>`).join("")}</div>
  <section class="card"><div class="mbar" style="padding-top:12px">${sbox("Search organizations by name or domain")}<select class="in fchip" data-orgf>${[["", "All plans"], ["attention", "Needs attention"], ["Managed Plus", "Managed Plus"], ["Managed", "Managed"], ["Pay as you go", "Pay as you go"], ["Break-fix", "Break-fix"]].map(([k, l]) => `<option value="${k}" ${f === k ? "selected" : ""}>${l}</option>`).join("")}</select><span class="muted" style="font-size:12px"><span data-tcount>${list.length}</span> organizations</span></div>
  <table class="t dense sticky"><thead><tr><th>Organization</th><th class="num">Endpoints</th><th class="num">Users</th><th class="num">Open tickets</th><th>Plan</th><th>SLA</th><th>Health</th><th></th></tr></thead><tbody>${list.map((o) => `<tr class="click" data-company="${o.id}"><td><span class="olog" style="width:22px;height:22px;font-size:9px;display:inline-grid;vertical-align:middle;margin-right:6px">${initials(o.name)}</span><b style="font-weight:500">${o.name}</b> <span class="muted mono" style="font-size:11px">${o.domain}</span></td><td class="num">${o.eps}</td><td class="num">${o.users}</td><td class="num">${S.tickets.filter((t) => t.org === o.id && OPEN.includes(t.status)).length || (o.eps % 4)}</td><td>${o.plan}</td><td class="muted">${o.sla}</td><td><span class="${o.health}">●</span> ${o.health === "good" ? "Healthy" : o.health === "warn" ? "Warning" : "Needs attention"}</td><td class="num"><button class="btn sm ghost" data-pin="${o.id}" title="Pin">${S.pinned.includes(o.id) ? "★" : "☆"}</button></td></tr>`).join("")}</tbody></table></section>`;
}

/* ---------- company hub ---------- */
function companyPage() {
  const o = orgOf2(S.cid || "contoso"), T = S.ctab || "overview", tickets = S.tickets.filter((t) => t.org === o.id);
  const tabs = [["overview", "Overview"], ["contacts", "Contacts"], ["sites", "Sites"], ["assets", `Assets ${o.eps}`], ["tickets", `Tickets ${tickets.length}`], ["docs", `Documentation ${DOCS.filter((d) => d.org === o.id).length}`], ["passwords", `Passwords ${PW.filter((p) => p.org === o.id).length}`], ["contracts", "Contracts"]];
  let b = "";
  if (T === "overview") b = `<div class="grid2" style="gap:16px"><div class="stack">
    ${card("Key facts", `<dl class="rows"><dt>Primary contact</dt><dd><button class="link" data-user="Marco Ruiz">Marco Ruiz</button> · Operations Manager · +1 555 0101</dd><dt>Main office</dt><dd>100 Harbor Way, Seattle WA 98101</dd><dt>Hours</dt><dd>Mon–Fri 7:00–17:00 PT</dd><dt>Internet</dt><dd>Fiber 1 Gb (ISP account in Passwords)</dd><dt>Plan</dt><dd>${o.plan} · ${o.hours || "Billed hourly"} · SLA ${o.sla}</dd><dt>Account manager</dt><dd>Jordan Smith</dd></dl>`)}
    ${card(`${ic("pin")}Pinned documentation`, DOCS.filter((d) => d.org === o.id && d.pinned).map((d) => `<div class="srow" style="padding:6px 0"><button class="link" data-doc="${d.id}">${ic("file-text", 'style="width:13px;height:13px"')} ${esc(d.title)}</button> <span class="muted" style="font-size:11.5px">· ${d.cat}</span></div>`).join("") || `<p class="muted">Nothing pinned yet.</p>`)}</div>
    <div class="stack">${card(`${ic("triangle-alert")}Before you start`, `<div class="callout warn">${ic("triangle-alert")}<div>Shipping pickups at 11:00 and 16:00: prioritize label printers. Never restart SRV-FILE01 during business hours.</div></div>`)}
    ${card("Open tickets", miniTickets((t) => t.org === o.id && OPEN.includes(t.status), 6), { act: `<button class="btn sm" data-act="tk-filter-company" data-v="${o.id}">All tickets</button>` })}</div></div>`;
  if (T === "contacts") b = `<table class="t"><thead><tr><th>Name</th><th>Title</th><th>Phone</th><th>Email</th><th>Role</th></tr></thead><tbody>${[["Marco Ruiz", "Operations Manager", "Primary contact, approves purchases"], ["Avery Chen", "Shipping Coordinator", "VIP"], ["Maya Ross", "HR Manager", "Approves new starters and leavers"], ["Casey Okafor", "Finance Lead", "Billing contact"], ["Dana Weiss", "Marketing Manager", ""]].map(([n, ti, role]) => `<tr class="click" data-user="${n}"><td>${avatar(n, 20)} <b style="font-weight:500">${n}</b></td><td>${ti}</td><td class="mono">${person(n).phone}</td><td class="muted">${person(n).email}</td><td>${role ? `<span class="lbl">${role}</span>` : ""}</td></tr>`).join("")}</tbody></table>`;
  if (T === "sites") b = `<table class="t"><thead><tr><th>Site</th><th>Address</th><th>Network</th><th class="num">Endpoints</th></tr></thead><tbody><tr><td><b style="font-weight:500">HQ</b></td><td>100 Harbor Way, Seattle</td><td class="mono">192.168.1.0/24 · VLAN 10, 20</td><td class="num">168</td></tr><tr><td><b style="font-weight:500">Warehouse</b></td><td>12 Dock St, Tacoma</td><td class="mono">192.168.20.0/24 · site-to-site VPN</td><td class="num">46</td></tr></tbody></table>`;
  if (T === "assets") b = `<table class="t dense">${ENDPOINTS.filter((e) => e.org === o.id).slice(0, 12).map((e) => `<tr class="click" data-go="endpoint"><td><span style="color:${e.online ? "var(--good)" : "var(--ink-3)"}">●</span> ${e.n}</td><td class="muted">${e.os}</td><td>${e.user}</td></tr>`).join("") || `<tr><td class="muted">${o.eps} endpoints (sample data for the first five organizations only).</td></tr>`}</table>`;
  if (T === "tickets") b = miniTickets((t) => t.org === o.id, 20);
  if (T === "docs") b = `<table class="t">${DOCS.filter((d) => d.org === o.id).map((d) => `<tr class="click" data-doc="${d.id}"><td>${ic("file-text")} <b style="font-weight:500">${esc(d.title)}</b></td><td class="muted">${d.cat}</td><td class="muted">${d.upd}</td></tr>`).join("") || `<tr><td class="muted">No documentation yet.</td></tr>`}</table><div class="row" style="margin-top:8px"><button class="btn sm pri" data-act="doc-new">${ic("plus")}New document</button><button class="btn sm" data-act="toast-mock">Apply a template set</button></div>`;
  if (T === "passwords") b = pwTable(PW.filter((p) => p.org === o.id), false);
  if (T === "contracts") b = `<table class="t"><thead><tr><th>Contract</th><th>Term</th><th>Includes</th><th class="num">Used this month</th></tr></thead><tbody><tr><td><b style="font-weight:500">${o.plan}</b></td><td>1 Jan 2026 – 31 Dec 2026 · renews automatically</td><td>40 h remote, 4 h on-site, monitoring, patching, backups</td><td class="num">27.5 h</td></tr><tr><td>Microsoft 365 Business Premium × 52</td><td>Monthly</td><td>Licenses</td><td class="num">—</td></tr></tbody></table>`;
  return `<div class="muted" style="font-size:12px;margin-bottom:6px"><a class="acc" href="#orgs">Organizations</a> › ${o.name}</div>
  <div class="ph"><div style="display:flex;gap:14px;align-items:center"><span class="olog" style="width:48px;height:48px;font-size:16px">${initials(o.name)}</span><div><h1>${o.name} <span class="${o.health}" style="font-size:14px">●</span></h1><p>${o.domain} · ${o.eps} endpoints · ${o.users} users · ${o.plan}</p></div></div>
    <div class="row"><button class="btn sm" data-org="${o.id}">${ic("arrow-right-left")}Work in this organization</button><button class="btn sm ghost" data-pin="${o.id}">${S.pinned.includes(o.id) ? "★ Pinned" : "☆ Pin"}</button><button class="btn sm pri" data-act="nt-open">${ic("plus")}New ticket</button></div></div>
  <section class="card"><div class="tabs" style="margin:12px 14px 0;display:flex;flex-wrap:wrap">${tabs.map(([k, l]) => `<button class="${T === k ? "on" : ""}" data-ctab="${k}">${l}</button>`).join("")}</div><div style="padding:14px 16px 16px">${b}</div></section>`;
}

/* ================= documentation ================= */
const DOCS = [
  { id: "d1", org: "contoso", cat: "Printing", title: "Floor 2 label printer (Fluke)", pinned: true, upd: "Today by Riley Park", tags: ["printing", "shipping"], vis: "Internal", body: "# Floor 2 label printer (Fluke)\n\nUsed by Shipping for parcel labels. **Pickups at 11:00 and 16:00** – fix this first.\n\n## Details\n- Model: Fluke LP-400, IP `192.168.1.62`\n- Driver: signed package on `\\\\fs01\\drivers\\fluke` (v3.2.1)\n- Admin web page: {{password:Fluke LP-400 admin}}\n- Attached to [[asset:LT-AVERY-01]] and DT-SHIP-01\n\n## Fix: error 0x0000011b\n1. Approve **Fluke Label Printer Setup.exe** for the user (app only)\n2. Reinstall the driver from the share\n3. Print a test label\n\n- [x] Works on Windows 11 24H2\n- [ ] Add to the software catalog\n\nSeen in [[#1042]] and [[#998]]." },
  { id: "d2", org: "contoso", cat: "Network", title: "Network overview", pinned: true, rev: "overdue", upd: "2 Dec by Jordan Smith", tags: ["network"], vis: "Internal", body: "# Network overview\n\n| Site | Subnet | Gateway |\n|---|---|---|\n| HQ | 192.168.1.0/24 | 192.168.1.1 |\n| Warehouse | 192.168.20.0/24 | 192.168.20.1 |\n\nFirewall: {{password:HQ firewall admin}}. ISP: {{password:Fiber ISP portal}}.\n\nSee also [[doc:VPN for remote staff]]." },
  { id: "d3", org: "contoso", cat: "Onboarding", title: "New starter checklist (Contoso)", pinned: true, upd: "20 Nov by Jordan Smith", tags: ["onboarding"], vis: "Shared with Contoso", body: "# New starter checklist\n\n- [ ] Create the account in Staff OU (template user: _template.staff_)\n- [ ] Add to Staff, VPN Users and the department group\n- [ ] Order a Dell Latitude 7450 (see [[doc:Hardware standards]])\n- [ ] Enroll with token **Branch office laptops**\n- [ ] Send the welcome email from Macros" },
  { id: "d4", org: "contoso", cat: "Network", title: "VPN for remote staff", rev: "due", upd: "12 Nov by Riley Park", tags: ["vpn"], vis: "Shared with Contoso", body: "# VPN for remote staff\n\nWireGuard through the OpenDirectory gateway. Users install from the agent's Software page." },
  { id: "d5", org: "fabrikam", cat: "Servers", title: "FB-SRV-01 file server", pinned: true, upd: "Yesterday by Jordan Smith", tags: ["server"], vis: "Internal", body: "# FB-SRV-01\n\nWindows Server 2025, D: data volume 2 TB. Cleanup job runs Sundays 02:00.\n\nLocal admin: {{password:FB-SRV-01 local admin (LAPS)}}" },
  { id: "d6", org: "tailspin", cat: "Hardware", title: "POS terminal swap", pinned: true, upd: "5 Nov by Sam Ito", tags: ["pos"], vis: "Internal", body: "# POS terminal swap\n\n1. Spare terminals are in the back office cabinet\n2. Enroll with token **Tailspin POS**\n3. Sign in to the POS vendor portal: {{password:POS vendor portal}}" },
  { id: "g1", org: "global", cat: "Procedures", title: "Standard: handling a P1 outage", pinned: true, upd: "1 Dec by Jordan Smith", tags: ["sop"], vis: "Internal (all technicians)", body: "# Handling a P1 outage\n\n1. Set priority **Urgent** and type **Incident**\n2. Post in #it-desk and call the primary contact\n3. Update the ticket every 30 minutes\n4. After: write a problem record and link it" },
  { id: "g2", org: "global", cat: "Templates", title: "Template: Network overview", upd: "3 Oct", tags: ["template"], vis: "Template", body: "# Network overview\n\n| Site | Subnet | Gateway |\n|---|---|---|\n|  |  |  |" },
  { id: "g3", org: "global", cat: "Templates", title: "Template: New starter checklist", upd: "3 Oct", tags: ["template"], vis: "Template", body: "# New starter checklist\n\n- [ ] Account\n- [ ] Groups\n- [ ] Hardware" },
  { id: "g4", org: "global", cat: "Knowledge base", title: "Reset your password (for end users)", upd: "28 Nov", tags: ["kb", "accounts"], vis: "Public KB (all companies)", body: "# Reset your password\n\nOpen **My tickets** on your computer, or go to the sign-in page and choose **Forgot password**." },
];
function md(src, live) {
  let chk = 0;
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/_(.+?)_/g, "<i>$1</i>").replace(/`(.+?)`/g, "<code>$1</code>")
    .replace(/\{\{password:(.+?)\}\}/g, (m, n) => `<button class="lchip pw" data-pwname="${n}">${ic("key-round", 'style="width:11px;height:11px"')}${n}</button>`)
    .replace(/\[\[#(\d+)\]\]/g, (m, n) => `<button class="lchip" data-tk="${n}">${ic("ticket", 'style="width:11px;height:11px"')}#${n}</button>`)
    .replace(/\[\[asset:(.+?)\]\]/g, (m, n) => `<button class="lchip" data-go="endpoint">${ic("monitor", 'style="width:11px;height:11px"')}${n}</button>`)
    .replace(/\[\[doc:(.+?)\]\]/g, (m, n) => `<button class="lchip" data-docname="${n}">${ic("file-text", 'style="width:11px;height:11px"')}${n}</button>`);
  const lines = src.split("\n"); let out = "", list = null, table = [];
  const flushT = () => { if (table.length) { const rows = table.filter((r) => !/^\|\s*-/.test(r)).map((r) => r.split("|").slice(1, -1).map((c) => c.trim())); out += `<table class="t mdt"><thead><tr>${rows[0].map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`; table = []; } };
  const close = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const l of lines) {
    if (l.startsWith("|")) { close(); table.push(l); continue; } flushT();
    let m;
    if ((m = l.match(/^(#{1,3}) (.*)/))) { close(); if (live && m[1] === "#") continue; out += `<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`; }
    else if ((m = l.match(/^- \[( |x)\] (.*)/))) { if (list !== "ul") { close(); out += `<ul class="chk">`; list = "ul"; } out += `<li><input type="checkbox" ${m[1] === "x" ? "checked" : ""} ${live ? `data-dchk="${chk++}"` : "disabled"}> ${inline(m[2])}</li>`; }
    else if ((m = l.match(/^- (.*)/))) { if (list !== "ul") { close(); out += "<ul>"; list = "ul"; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^\d+\. (.*)/))) { if (list !== "ol") { close(); out += "<ol>"; list = "ol"; } out += `<li>${inline(m[1])}</li>`; }
    else if (!l.trim()) close();
    else { close(); out += `<p>${inline(l)}</p>`; }
  }
  close(); flushT(); return out;
}
function docsHome(inScope) {
  // Deliberately plain: two short lists, no icons or emoji.
  const ds = DOCS.filter(inScope).filter((d) => d.cat !== "Templates");
  const when = (d) => d.upd.startsWith("Today") || d.upd.startsWith("Just") ? 3 : d.upd.startsWith("Yesterday") ? 2 : 1;
  const row = (d) => `<button class="hrow" data-doc="${d.id}"><span>${esc(d.title)}</span><span class="muted">${d.org === "global" ? "Global" : orgOf2(d.org).name} · ${d.upd.replace(/ by .*/, "")}${d.rev ? ` · <span class="${d.rev === "overdue" ? "bad" : "warn"}">review ${d.rev}</span>` : ""}</span></button>`;
  const pinned = ds.filter((d) => d.pinned), recent = ds.filter((d) => !d.pinned).sort((x, y) => when(y) - when(x)).slice(0, 6);
  return `<section class="card dhome">
    <div class="hsec">Pinned</div>${pinned.map(row).join("")}
    <div class="hsec">Recently updated</div>${recent.map(row).join("") || `<p class="muted" style="margin:0;padding:8px 16px">Nothing yet.</p>`}
  </section>`;
}
function docsPage() {
  const q = (S.dq || "").toLowerCase();
  const scope = S.dscope || (allOrgs() ? "all" : S.org);
  const inScope = (d) => scope === "all" || d.org === scope || d.org === "global";
  const home = !S.doc || S.doc === "home";
  const doc = DOCS.find((d) => d.id === S.doc) || DOCS[0];
  const results = q ? DOCS.filter((d) => inScope(d) && (d.title + " " + d.body + " " + d.tags.join(" ")).toLowerCase().includes(q)) : null;
  const tree = [["global", "Global (all technicians)"], ...(scope === "all" ? ORGS.map((o) => [o.id, o.name]) : [[scope, orgOf2(scope).name]])];
  const mode = S.dmode || "view";
  const revChip = (d) => d.rev === "overdue" ? `<span class="pill bad">${ic("clock-alert", 'style="width:11px;height:11px"')}Review overdue</span>` : d.rev === "due" ? `<span class="pill warn">Review due this month</span>` : "";
  const heads = (doc.body.match(/^#{2,3} .*/gm) || []).map((h) => [h.startsWith("###") ? 2 : 1, h.replace(/^#+ /, "").replace(/[*_`]/g, "")]);
  const back = DOCS.filter((d) => d.body.includes(`[[doc:${doc.title}]]`));
  const tks = (doc.body.match(/\[\[#(\d+)\]\]/g) || []).map((x) => +x.slice(3, -2));
  const pws = (doc.body.match(/\{\{password:(.+?)\}\}/g) || []).map((x) => x.slice(11, -2));
  return `<div class="lhead ${home && !results ? "" : ""}"><h1>Documentation</h1><span style="flex:1"></span><button class="btn sm ghost" data-act="toast-mock" title="Markdown, IT Glue, Hudu or Confluence">Import</button><button class="btn sm pri" data-act="doc-new">${ic("plus")}New document</button></div>
  <div class="docs">
    <aside class="dtree card">
      <div class="search2" style="margin:10px">${ic("search")}<input id="dq" value="${esc(S.dq || "")}" placeholder="Search all docs…" autocomplete="off"></div>
      <button class="tdoc dhomeb ${home && !results ? "on" : ""}" data-doc="home">Home</button>
      <div style="padding:0 10px 8px"><select class="in fchip" data-dscope style="width:100%"><option value="all" ${scope === "all" ? "selected" : ""}>All organizations</option>${ORGS.map((o) => `<option value="${o.id}" ${scope === o.id ? "selected" : ""}>${o.name}</option>`).join("")}</select></div>
      ${tree.map(([oid, label]) => { const ds = DOCS.filter((d) => d.org === oid); const cats = [...new Set(ds.map((d) => d.cat))]; return `<div class="tgrp"><div class="tgh">${oid === "global" ? ic("globe") : `<span class="olog" style="width:16px;height:16px;font-size:8px">${initials(label)}</span>`}${esc(label)}<span class="muted">${ds.length}</span></div>${cats.map((c) => `<div class="tcat">${ic("folder", 'style="width:12px;height:12px"')}${c}</div>${ds.filter((d) => d.cat === c).map((d) => `<button class="tdoc ${!home && d.id === doc.id ? "on" : ""}" data-doc="${d.id}">${esc(d.title)}</button>`).join("")}`).join("")}</div>`; }).join("")}
    </aside>
    ${results ? `<section class="card dres"><div class="ph3">${results.length} results for “${esc(S.dq)}” ${scope === "all" ? "across all organizations" : "in " + orgOf2(scope).name}</div>${results.map((d) => { const i = (d.title + " " + d.body).toLowerCase().indexOf(q); const snip = (d.title + " — " + d.body.replace(/[#*`\[\]{}|]/g, "")).slice(Math.max(0, i - 40), i + 90); return `<button class="dhit" data-doc="${d.id}"><b>${esc(d.title)}</b><span class="muted" style="font-size:11.5px">${d.org === "global" ? "Global" : orgOf2(d.org).name} › ${d.cat} · ${d.vis}</span><span class="snip">…${esc(snip).replace(new RegExp(esc(S.dq).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), (m2) => `<mark>${m2}</mark>`)}…</span></button>`; }).join("") || `<p class="muted" style="padding:14px">Nothing found. Try fewer words.</p>`}</section>`
    : home ? docsHome(inScope) : `<section class="card dedit ${mode}">
      <div class="dhead">
        <div class="muted dcrumb">${doc.org === "global" ? "Global" : orgOf2(doc.org).name} › ${doc.cat}</div>
        <div class="spread" style="align-items:flex-start;gap:12px"><h2 class="dtitle">${esc(doc.title)}</h2>
          <div class="row" style="flex:none">${mode === "view" ? `<button class="btn sm pri" data-dmode="split">${ic("pencil")}Edit</button>` : `<div class="seg2 small">${[["edit", "Markdown"], ["split", "Side by side"]].map(([k, l]) => `<button class="${mode === k ? "on" : ""}" data-dmode="${k}">${l}</button>`).join("")}</div><button class="btn sm pri" data-dmode="view">${ic("check")}Done</button>`}
          <span class="split"><button class="btn sm ghost iconb" data-act="doc-more" aria-label="More">${ic("ellipsis")}</button>${S.menu2 === "docmore" ? `<div class="menu2" style="right:0;left:auto;width:200px">${["Copy link", "Export to PDF", "Pin", "Move…", "Delete"].map((x) => `<button class="mi2" data-act="toast-mock">${x}</button>`).join("")}</div>` : ""}</span></div></div>
        <div class="dsub">${avatar(doc.upd.split(" by ")[1] || "", 18)}<span class="muted">Updated ${doc.upd}</span>${revChip(doc)}<span class="lbl">${doc.vis}</span>${doc.tags.map((t2) => `<span class="lbl">#${t2}</span>`).join("")}</div>
        ${doc.rev === "overdue" && mode === "view" ? `<div class="callout warn" style="margin-top:10px;font-size:12.5px">This document hasn't been reviewed in over 6 months and may be out of date. <button class="link" data-act="doc-reviewed">Mark as reviewed</button></div>` : ""}
      </div>
      ${mode !== "view" ? `<div class="mdbar">${[["heading", "Heading", "## "], ["bold", "Bold", "**bold**"], ["italic", "Italic", "_italic_"], ["list", "List", "- "], ["list-checks", "Checklist", "- [ ] "], ["list-ordered", "Numbered", "1. "], ["code", "Code", "`code`"], ["table", "Table", "| A | B |\n|---|---|\n|  |  |"], ["link", "Link a doc, ticket or asset", "[[doc:]]"], ["key-round", "Insert a password reference", "{{password:}}"], ["image", "Image", "![]()"]].map(([i2, l, ins]) => `<button class="btn sm ghost iconb" data-mdins="${esc(ins)}" title="${l}">${ic(i2)}</button>`).join("")}<span style="flex:1"></span><span class="muted" style="font-size:11.5px">Markdown · autosaved · Riley Park sees that you're editing</span></div>` : ""}
      <div class="dpanes ${mode}">${mode !== "view" ? `<textarea id="dbody" class="mdsrc" spellcheck="true">${esc(doc.body)}</textarea>` : ""}${mode !== "edit" ? `<div class="mdview" id="dview">${md(doc.body, mode === "view")}</div>` : ""}</div>
      
    </section>`}
    ${home && !results ? "" : `<aside class="dside">
      ${heads.length && mode === "view" ? `<section class="card"><div class="ph3">On this page</div><div style="padding:0 8px 10px;display:grid">${heads.map(([lv, h], i) => `<button class="toc ${lv === 2 ? "sub" : ""}" data-dtoc="${i}">${esc(h)}</button>`).join("")}</div></section>` : ""}
      <section class="card"><div class="ph3">Linked to this document</div><div style="padding:0 12px 12px;display:grid;gap:6px">
        ${tks.map((n) => `<button class="lchip" data-tk="${n}">${ic("ticket", 'style="width:11px;height:11px"')}#${n} ${esc((S.tickets.find((x) => x.id === n) || { subj: "Closed ticket" }).subj)}</button>`).join("")}
        ${pws.map((n) => `<button class="lchip pw" data-pwname="${esc(n)}">${ic("key-round", 'style="width:11px;height:11px"')}${esc(n)}</button>`).join("")}
        ${back.map((d) => `<button class="lchip" data-doc="${d.id}">${ic("corner-down-left", 'style="width:11px;height:11px"')}Linked from: ${esc(d.title)}</button>`).join("")}
        ${!tks.length && !pws.length && !back.length ? `<p class="muted" style="margin:0;font-size:12px">Type [[ to link a ticket, document or asset, or {{password:…}} to reference a password.</p>` : ""}
        <button class="btn sm" data-act="link-pick">${ic("link")}Link something</button></div></section>
      <section class="card"><div class="ph3">Details</div><div style="padding:0 12px 12px;display:grid;gap:8px;font-size:12.5px">
        <label class="f"><span>Visibility</span><select class="in"><option ${doc.vis === "Internal" ? "selected" : ""}>Internal (technicians)</option><option ${doc.vis.startsWith("Shared") ? "selected" : ""}>Shared with the company's contacts</option><option ${doc.vis.startsWith("Public") ? "selected" : ""}>Public knowledge base</option></select></label>
        <label class="f"><span>Review every</span><select class="in"><option>6 months</option><option>Year</option><option>Never</option></select></label>
        <div class="muted">Viewed 41 times · used in 14 tickets</div></div></section>
      <section class="card"><div class="ph3">History</div><div style="padding:0 12px 12px;font-size:12px;display:grid;gap:5px">${[["Today 10:44", "Riley Park", "+3 lines"], ["2 Dec", "Jordan Smith", "Added fix steps"], ["12 Nov", "Jordan Smith", "Created from template"]].map(([a2, b2, c2]) => `<div class="spread"><span>${b2} · <span class="muted">${c2}</span></span><span class="muted">${a2}</span></div>`).join("")}<button class="btn sm ghost" data-act="toast-mock">Compare versions</button></div></section>
    </aside>`}
  </div>`;
}

/* ================= passwords ================= */
const PW = [
  { id: "p1", org: "contoso", folder: "Network", name: "HQ firewall admin", user: "admin", url: "https://192.168.1.1", rot: "3 months ago", strength: "Strong", asset: "FW-HQ", totp: true, tags: ["firewall"], access: "Infrastructure team" },
  { id: "p2", org: "contoso", folder: "Network", name: "Fiber ISP portal", user: "contoso-it", url: "https://portal.isp.example", rot: "1 year ago", strength: "Weak", asset: "", totp: false, tags: ["isp"], access: "All technicians", warn: "Rotate: over 1 year old" },
  { id: "p3", org: "contoso", folder: "Printers", name: "Fluke LP-400 admin", user: "admin", url: "http://192.168.1.62", rot: "6 months ago", strength: "Fair", asset: "PRN-FLUKE-2", totp: false, tags: ["printer"], access: "All technicians" },
  { id: "p4", org: "contoso", folder: "Servers", name: "SRV-FILE01 local admin (LAPS)", user: "odadmin", url: "", rot: "12 days ago (automatic)", strength: "Strong", asset: "SRV-FILE01", totp: false, tags: ["laps"], access: "Domain Admins", laps: true },
  { id: "p5", org: "contoso", folder: "Cloud", name: "Microsoft 365 global admin (break-glass)", user: "breakglass@contoso.onmicrosoft.com", url: "https://admin.microsoft.com", rot: "2 months ago", strength: "Strong", asset: "", totp: true, tags: ["m365"], access: "Domain Admins", warn: "Reveal needs a second approver" },
  { id: "p6", org: "fabrikam", folder: "Servers", name: "FB-SRV-01 local admin (LAPS)", user: "odadmin", url: "", rot: "3 days ago (automatic)", strength: "Strong", asset: "FB-SRV-01", totp: false, tags: ["laps"], access: "Fabrikam technicians", laps: true },
  { id: "p7", org: "tailspin", folder: "Vendors", name: "POS vendor portal", user: "tailspin-store1", url: "https://pos-vendor.example", rot: "8 months ago", strength: "Fair", asset: "TT-POS-02", totp: true, tags: ["pos"], access: "All technicians" },
  { id: "p8", org: "woodgrove", folder: "Apps", name: "Dental imaging server", user: "imgadmin", url: "https://imaging.local", rot: "1 month ago", strength: "Strong", asset: "WD-XRAY-PC", totp: false, tags: ["hipaa"], access: "Woodgrove technicians" },
];
function pwTable(list, showOrg) {
  return `<table class="t dense sticky"><thead><tr><th>Name</th>${showOrg ? "<th>Company</th>" : ""}<th>Username</th><th>URL</th><th>Linked asset</th><th>Rotated</th><th>Strength</th><th></th></tr></thead><tbody>${list.map((p) => `<tr class="click" data-pw="${p.id}"><td>${ic(p.laps ? "shield-check" : "key-round", 'style="width:13px;height:13px;color:var(--accent)"')} <b style="font-weight:500">${esc(p.name)}</b>${p.totp ? ` <span class="lbl">2FA code</span>` : ""}${p.warn ? `<div class="warn" style="font-size:11.5px">${p.warn}</div>` : ""}</td>${showOrg ? `<td class="muted">${orgOf2(p.org).name}</td>` : ""}<td class="mono" style="font-size:12px">${esc(p.user)}</td><td class="muted" style="font-size:12px">${esc(p.url || "—")}</td><td>${p.asset ? `<span class="lbl">${p.asset}</span>` : ""}</td><td class="muted">${p.rot}</td><td class="${p.strength === "Weak" ? "bad" : p.strength === "Fair" ? "warn" : "good"}">${p.strength}</td><td class="num"><button class="btn sm ghost" data-pwcopy="${p.id}" title="Copy password (logged)">${ic("copy")}</button></td></tr>`).join("")}</tbody></table>`;
}
function passwordsPage() {
  const scope = allOrgs() ? null : S.org, list = PW.filter((p) => !scope || p.org === scope);
  const folders = [...new Set(list.map((p) => p.folder))];
  const f = S.pwf || "";
  const shown = list.filter((p) => !f || p.folder === f);
  return `<div class="lhead"><h1>Passwords</h1><span class="muted">${scope ? orgOf2(scope).name : "All organizations"} · end-to-end encrypted vault</span><span style="flex:1"></span><button class="btn sm" data-act="toast-mock">${ic("upload")}Import (CSV, 1Password, Bitwarden, IT Glue, Hudu)</button><button class="btn sm pri" data-act="pw-new">${ic("plus")}New password</button></div>
  <div class="kpis" style="grid-template-columns:repeat(4,1fr)">${[["Weak or reused", list.filter((p) => p.strength === "Weak").length, "bad"], ["Not rotated in a year", 1, "warn"], ["Found in breaches", 0, ""], ["Revealed today", 7, ""]].map(([l, v, tone]) => `<div class="kpi ${tone}"><span class="kv">${v}</span><span class="kl">${l}</span></div>`).join("")}</div>
  <section class="card"><div class="mbar" style="padding-top:12px">${sbox("Search names, usernames, URLs, assets, tags")}<div class="seg2 small"><button class="${!f ? "on" : ""}" data-pwf="">All</button>${folders.map((x) => `<button class="${f === x ? "on" : ""}" data-pwf="${x}">${x}</button>`).join("")}</div><span class="muted" style="font-size:12px"><span data-tcount>${shown.length}</span> passwords</span></div>
  ${pwTable(shown, !scope)}</section>
  <p class="muted" style="font-size:11.5px;margin-top:10px">Each organization has its own vault key (XChaCha20-Poly1305, keys wrapped per technician). Every reveal, copy and share is in the Audit Log. Technicians only see folders their role allows.</p>`;
}
function pwSheet(p) {
  const shown = S.pwShown === p.id;
  sheet(`<header><h2>${ic("key-round")} ${esc(p.name)}</h2><p>${orgOf2(p.org).name} › ${p.folder} · access: ${p.access}</p></header><div class="bd">
    <dl class="rows"><dt>Username</dt><dd><span class="mono">${esc(p.user)}</span> <button class="btn sm ghost" data-copy="${esc(p.user)}">${ic("copy")}</button></dd>
    <dt>Password</dt><dd>${shown ? `<span class="mono">h7!Qe2#vRp9w-Lx4</span> <button class="btn sm ghost" data-copy="h7!Qe2#vRp9w-Lx4">${ic("copy")}</button>` : `<span class="mono">••••••••••••••••</span> <button class="btn sm" data-act="pw-reveal" data-id="${p.id}">${ic("eye")}Reveal</button>`}</dd>
    ${p.totp ? `<dt>2FA code</dt><dd><span class="mono" style="font-size:16px;letter-spacing:2px">482 913</span> <span class="muted">· 21 s</span></dd>` : ""}
    <dt>URL</dt><dd>${p.url ? `<span class="acc">${esc(p.url)}</span>` : "—"}</dd><dt>Linked asset</dt><dd>${p.asset ? `<span class="lbl">${p.asset}</span>` : "—"}</dd>
    <dt>Rotated</dt><dd>${p.rot}${p.laps ? " · managed by LAPS" : ""}</dd><dt>Used in</dt><dd><button class="lchip" data-doc="d1">${ic("file-text", 'style="width:11px;height:11px"')}Floor 2 label printer</button> <button class="lchip" data-tk="1042">#1042</button></dd></dl>
    ${!shown ? `<label class="f" style="margin-top:12px"><span>Reason for revealing (required, logged)</span><input class="in" id="pwreason" value="Ticket #1042" list="pwr"><datalist id="pwr"><option>Ticket #1042</option><option>Scheduled maintenance</option></datalist></label>` : ""}
    ${p.warn ? `<div style="margin-top:10px">${callout("warn", "", p.warn)}</div>` : ""}
  </div><footer><button class="btn" data-act="toast-mock">${ic("history")}History</button><button class="btn" data-act="pw-share">${ic("share-2")}Share once</button>${p.laps ? `<button class="btn" data-act="laps-rotate">Rotate now</button>` : `<button class="btn" data-act="pw-gen">${ic("refresh-cw")}Rotate</button>`}<span style="flex:1"></span><button class="btn pri" data-close>Done</button></footer>`, true);
}

const CONNECTORS = [["ServiceNow", "Connected", "Two-way · incidents and requests · last sync 1 min ago"], ["Jira Service Management", "Connected", "Two-way · OPS project · last sync 3 min ago"], ["Zendesk", "", ""], ["Freshservice", "", ""], ["Freshdesk", "", ""], ["HaloITSM / HaloPSA", "", ""], ["ConnectWise PSA", "", ""], ["Autotask PSA (Datto)", "", ""], ["ManageEngine ServiceDesk Plus", "", ""], ["SysAid", "", ""], ["TOPdesk", "", ""], ["Ivanti Neurons for ITSM", "", ""], ["BMC Helix ITSM", "", ""], ["Zammad", "", ""], ["osTicket", "", ""], ["GLPI", "", ""], ["Spiceworks Cloud Help Desk", "", ""], ["Microsoft Teams", "Connected", "Notifications to #it-desk"], ["Slack", "", ""], ["Email in and out", "Connected", "it-help@contoso.example → tickets"], ["Webhooks", "", ""], ["REST API and od CLI", "Connected", "2 API keys"]];
function connectionsPage() {
  return `<div class="muted" style="font-size:12px;margin-bottom:6px"><button class="link" data-act="tk-back">Tickets</button> › Connections</div>
  <div class="ph"><div><h1>Ticketing connections</h1><p>Sync tickets with the systems you already use: two-way, push only, or pull only. Comments, internal notes, status, priority, assignee, attachments and time entries can all sync.</p></div></div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search 22 connections")}</div>
  <div class="conns">${CONNECTORS.map(([n, st, d]) => `<div class="srow conn"><div class="clogo">${n.split(/[\s/]/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("")}</div><div style="flex:1;min-width:0"><b style="font-weight:500">${n}</b><div class="muted" style="font-size:11.5px">${d || "Not connected"}</div></div>${st ? `<button class="btn sm" data-act="conn-open" data-n="${n}">Manage</button>` : `<button class="btn sm pri" data-act="conn-open" data-n="${n}">Connect</button>`}</div>`).join("")}</div></section>`;
}
function connSheet(n) {
  const isSn = n === "ServiceNow";
  sheet(`<header><h2>${esc(n)}</h2><p>${isSn ? "Connected as svc-opendirectory · contoso.service-now.com" : "Connect with OAuth or an API key."}</p></header><div class="bd">
    <div class="grid2" style="gap:12px"><label class="f"><span>Instance URL</span><input class="in mono" value="${isSn ? "https://contoso.service-now.com" : ""}" placeholder="https://"></label><label class="f"><span>Sign-in</span><select class="in"><option>OAuth 2.0</option><option>API key or token</option><option>Basic (user and password)</option></select></label></div>
    <div class="grid2" style="gap:12px;margin-top:12px"><label class="f"><span>Direction</span><select class="in"><option>Two-way</option><option>Push from OpenDirectory only</option><option>Pull into OpenDirectory only</option></select></label><label class="f"><span>Which tickets</span><select class="in"><option>All tickets</option><option>Only Infrastructure group</option><option>Only tickets I link by hand</option></select></label></div>
    <p class="codelbl" style="margin-top:14px">Sync</p><div class="grid2" style="gap:6px 12px">${["Public replies", "Internal notes (as work notes)", "Status and priority", "Assignee and group", "Attachments", "Time entries", "Device details", "Close when solved here"].map((x, i) => `<label class="row" style="flex-wrap:nowrap;font-size:12.5px"><input type="checkbox" ${i < 6 ? "checked" : ""}>${x}</label>`).join("")}</div>
    <p class="codelbl" style="margin-top:14px">Status mapping</p><table class="t" style="font-size:12px"><thead><tr><th>OpenDirectory</th><th>${isSn ? "ServiceNow state" : n}</th></tr></thead><tbody>${[["New", "New"], ["Open", "In Progress"], ["Pending", "On Hold (Awaiting Caller)"], ["On hold", "On Hold"], ["Solved", "Resolved"], ["Closed", "Closed"]].map(([a, b]) => `<tr><td>${a}</td><td><select class="in" style="height:26px"><option>${b}</option></select></td></tr>`).join("")}</tbody></table>
    <div class="grid2" style="gap:12px;margin-top:12px"><label class="f"><span>If both sides change the same field</span><select class="in"><option>Newest change wins</option><option>${esc(n)} wins</option><option>OpenDirectory wins</option></select></label><label class="f"><span>Sync every</span><select class="in"><option>Instantly (webhooks)</option><option>5 minutes</option></select></label></div>
  </div><footer><button class="btn" data-act="conn-test">Test connection</button><span style="flex:1"></span><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="conn-save">${isSn ? "Save" : "Connect"}</button></footer>`, true);
}
setInterval(() => {
  const tt = S.tt; if (!(S.route === "tickets" && S.tk && S.tkView === "queue")) return;
  const idle = Date.now() - (S._lastInput || Date.now()) > 300000;
  if (document.hidden || idle) { if (tt.running) { tt.running = false; tt.auto = true; tt.why = document.hidden ? "you left this tab" : "idle for 5 minutes"; } }
  else if (tt.auto && !tt.running) { tt.running = true; tt.auto = false; tt.why = ""; }
  if (tt.running) tt.secs++;
  const tp = $("#ttop"), tr2 = $("#ttrow"); if (tp) tp.textContent = fmtT(tt.secs); if (tr2) tr2.textContent = fmtT(tt.secs);
  const a = $("#ttime"), b = $("#tstate"), c = $("#ttoday"); if (a) a.textContent = fmtT(tt.secs); if (c) c.textContent = fmtT(tt.secs); if (b) b.textContent = tt.running ? "● Tracking automatically" : "Paused" + (tt.why ? ": " + tt.why : "");
}, 1000);
["mousemove", "keydown", "scroll"].forEach((ev) => document.addEventListener(ev, () => { S._lastInput = Date.now(); }, { passive: true }));

/* ---------- more directory and endpoint pages ---------- */
function listPage(title, sub, cols, rows, opts = {}) {
  return `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div>${opts.act || ""}</div>${opts.pre || ""}
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search " + title.toLowerCase())}${opts.filters || ""}<span class="muted" style="font-size:12px"><span data-tcount>${rows.length}</span> ${opts.noun || "items"}</span></div>
  <div class="mscroll"><table class="t sticky"><thead><tr>${cols.map((c) => `<th class="${/^(Members|Size|Endpoints|Settings|Linked|Run|Count)/.test(c) ? "num" : ""}">${c}</th>`).join("")}<th></th></tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${i && typeof v === "number" ? "num" : ""}">${i === 0 ? `<b style="font-weight:500">${v}</b>` : v}</td>`).join("")}<td class="num">${opts.rowAct || ""}</td></tr>`).join("")}</tbody></table></div></section>${opts.post || ""}`;
}
const NEWBTN = (l) => limited() ? "" : `<button class="btn pri" data-act="toast-mock">${ic("plus")}${l}</button>`;
const ro = () => limited() ? `<span class="muted" style="font-size:12px">Read only</span>` : `<button class="btn sm" data-act="toast-mock">Edit</button>`;
const PAGES = {
  groups: () => listPage("Security Groups", "Groups decide who signs in where, which GPOs apply and who can use which shares.", ["Name", "Type", "Members", "Description"], [["Domain Admins", "Security", 2, "Full control of the directory"], ["Help Desk", "Security", 4, "Tier 1 technicians"], ["Staff", "Security", 128, "Everyone in Staff OU"], ["Shipping", "Security", 11, "Shipping and warehouse"], ["Executives", "Security", 6, "Leadership"], ["HR", "Security", 5, "People team"], ["Finance Share", "Security", 9, "Read and write to \\\\fs01\\finance"], ["VPN Users", "Security", 74, "Can connect to the VPN"], ["All Staff (mail)", "Distribution", 214, "all@contoso.example"]], { act: NEWBTN("New group"), rowAct: ro(), noun: "groups" }),
  ous: () => listPage("Organizational Units", "Where users and computers live. GPOs link to OUs, and delegations are scoped to them.", ["Path", "Users", "Endpoints", "Linked GPOs"], [["corp.contoso.example/Staff", "128", "128", "Staff Defaults, Baseline Security"], ["…/Staff/Laptops", "—", "96", "Laptop Encryption"], ["…/Staff/Desktops", "—", "32", "Office Network"], ["corp.contoso.example/IT", "4", "6", "Baseline Security"], ["corp.contoso.example/Servers", "—", "14", "Server Hardening"], ["corp.contoso.example/Lab", "—", "8", "—"], ["corp.contoso.example/Fabrikam", "22", "24", "Fabrikam Defaults"]], { act: NEWBTN("New OU"), rowAct: ro(), noun: "OUs" }),
  gpos: () => listPage("Group Policy", "GPOs set screen lock, encryption, Wi-Fi, software, agent behavior and more on every OS.", ["Name", "Linked to", "Settings", "Status", "Modified"], [["Baseline Security", "corp.contoso.example", 18, `<span class="pill good">Enabled</span>`, "2 Dec"], ["Staff Defaults", "Staff", 9, `<span class="pill good">Enabled</span>`, "Today"], ["Laptop Encryption", "Staff/Laptops", 3, `<span class="pill good">Enabled</span>`, "28 Nov"], ["Office Network", "Staff/Desktops", 4, `<span class="pill good">Enabled</span>`, "12 Nov"], ["Server Hardening", "Servers", 22, `<span class="pill good">Enabled</span>`, "3 Nov"], ["Fabrikam Defaults", "Fabrikam", 7, `<span class="pill good">Enabled</span>`, "20 Oct"], ["Kiosk Lockdown (draft)", "—", 11, `<span class="pill">Not linked</span>`, "Yesterday"]], { act: NEWBTN("New GPO"), rowAct: ro(), noun: "GPOs", pre: `<div style="margin-bottom:14px">${callout("info", "", `When IT can connect without asking is set in <a class="acc" href="#remote-rules">Remote Access Rules</a>.`)}</div>` }),
  delegation: () => listPage("Delegation of Control", "Give people or groups specific permissions on specific OUs, for good or for a while.", ["Role", "Given to", "Scope", "Permissions", "Expires"], [["Help Desk Tier 1", "Help Desk (group)", "Staff OU", "Remote desktop, Help Desk, tickets, apps, reset passwords, approve catalog apps", "Never"], ["Tier 2", "Jordan Smith", "Whole directory", "Everything except Domain Admin settings", "Never"], ["Temporary: Remote shell", "Riley Park", "LT-AVERY-01", "Remote shell", "Today 15:00"], ["Fabrikam support", "Fabrikam IT (group)", "Fabrikam OU", "Remote desktop, Help Desk, tickets", "31 Dec"]], { act: NEWBTN("New delegation"), rowAct: ro(), noun: "delegations" }),
  scripts: () => listPage("Script Library", "Reusable scripts for every platform. Technicians can see them; running needs the Run scripts permission.", ["Name", "Platforms", "Run as", "Last run", "Run count"], [["Clear print queue", "Windows", "SYSTEM", "Today 10:12", 38], ["Reset Windows Update", "Windows", "SYSTEM", "Yesterday", 12], ["Disk usage", "Windows, macOS, Linux", "Admin", "Yesterday", 61], ["Flush DNS", "Windows, macOS", "Admin", "3 Dec", 27], ["Collect logs for a ticket", "Windows, macOS, Linux", "Admin", "1 Dec", 9], ["Remove local admin rights", "Windows, macOS", "Admin", "28 Nov", 4]], { act: NEWBTN("New script"), rowAct: limited() ? `<span class="muted" style="font-size:12px">${ic("lock", 'style="width:12px;height:12px"')} Needs Run scripts</span>` : `<button class="btn sm" data-act="toast-mock">Run on…</button>`, noun: "scripts" }),
  patches: () => listPage("Patch Management", "OS and app updates across the fleet, with rings, maintenance windows and restart deadlines.", ["Update", "Severity", "Endpoints needing it", "Ring", "Deadline"], [["2026-12 Cumulative Update for Windows 11 24H2", `<span class="pill bad">Critical</span>`, "18", "Pilot → All after 3 days", "Fri 18:00"], ["Microsoft 365 Apps 16.0.18227", `<span class="pill warn">Important</span>`, "41", "All", "Next maintenance window"], ["macOS Sequoia 15.2", `<span class="pill warn">Important</span>`, "9", "Pilot", "Mon 18:00"], ["Ubuntu security updates (openssl, linux-image)", `<span class="pill bad">Critical</span>`, "6", "All", "Tonight"], ["Zoom Workplace 6.3.0", `<span class="pill">Optional</span>`, "88", "All", "—"]], { act: NEWBTN("Approve updates"), rowAct: limited() ? "" : `<button class="btn sm" data-act="toast-mock">Deploy</button>`, noun: "updates" }),
  enroll: () => listPage("Enrollment", "Enrollment tokens add computers to the directory with the Endpoint Agent.", ["Token", "Puts endpoints in", "Uses", "Expires"], [["Branch office laptops", "Staff/Laptops", "12 of 50", "31 Dec"], ["Lab machines", "Lab", "8 of ∞", "Never"], ["Fabrikam rollout", "Fabrikam", "24 of 30", "15 Jan"]], { act: NEWBTN("New token"), rowAct: ro(), noun: "tokens" }),
  mobile: () => listPage("Mobile Devices", "Phones and tablets: owner, serial, IMEI and status, plus Apple configuration profiles.", ["Name", "Platform", "Owner", "Ownership", "Status"], [["Avery's iPhone", "iOS 18.2", "Avery Chen", "Company", `<span class="pill good">Active</span>`], ["Jordan's Pixel 9", "Android 15", "Jordan Smith", "Company", `<span class="pill good">Active</span>`], ["Shipping scanner 3", "Android 13", "Shipping", "Company", `<span class="pill good">Active</span>`], ["Dana's iPad", "iPadOS 18.1", "Dana Weiss", "Personal (BYOD)", `<span class="pill good">Active</span>`], ["Old Galaxy S21", "Android 14", "—", "Company", `<span class="pill warn">Lost</span>`]], { act: NEWBTN("Add a device"), rowAct: ro(), noun: "devices" }),
  recycle: () => listPage("Recycle Bin", "Deleted users, groups, OUs and computers stay here for 180 days and can be restored with their memberships.", ["Name", "Type", "Deleted by", "Deleted", "Purges"], [["Mason Clark", "User", "Jordan Smith", "3 Dec", "1 Jun 2027"], ["Temp Contractors", "Security group", "Jordan Smith", "28 Nov", "27 May 2027"], ["LT-OLD-07", "Computer", "System (retired)", "20 Nov", "19 May 2027"]], { rowAct: limited() ? "" : `<button class="btn sm" data-act="toast-mock">Restore</button>`, noun: "items" }),
  "password-policies": () => listPage("Password Policies", "Length, complexity, history and lockout for directory accounts. Fine-grained policies apply to groups.", ["Policy", "Applies to", "Minimum length", "Lockout", "Max age"], [["Default domain policy", "Everyone", "12", "5 tries, 15 min", "Never (NIST)"], ["Admins", "Domain Admins, Help Desk", "16", "5 tries, 30 min", "Never"], ["Kiosk accounts", "Kiosks", "8", "10 tries, 5 min", "Never"]], { act: NEWBTN("New policy"), rowAct: ro(), noun: "policies" }),
};


/* ---------- blackout, power, notifications ---------- */
const BLK_MSG = "Contoso IT is working on your computer. Please wait and don't turn it off.";
const blkBtn = (s) => `<span class="split"><button class="btn sm ${S.blk ? "on" : ""}" data-act="blk-menu" title="Black out the user's physical screen">${ic("square")}${S.blk ? "Screen blacked out" : "Black out"}</button>${s.blkMenu ? `<div class="menu2" role="menu" style="width:330px;color:var(--ink)">
  <div class="mh">Black out ${s.kind === "live" ? "the user's" : "the physical"} screen</div>
  <button class="mi2 ${S.blk && S.blk.mode === "black" ? "on" : ""}" data-act="blk-set" data-m="black">${ic("square")}<span><b>Black screen</b><small>Nothing but black on the monitor.</small></span></button>
  <button class="mi2 ${S.blk && S.blk.mode === "msg" ? "on" : ""}" data-act="blk-set" data-m="msg">${ic("message-square-text")}<span><b>Black screen with a message</b><small>Tells whoever's at the computer to wait.</small></span></button>
  <div style="padding:4px 10px"><textarea class="in" id="blkmsg2" rows="2" style="height:auto;font-size:12px">${esc(S.blk ? S.blk.msg : BLK_MSG)}</textarea></div>
  <label class="mi2 radio"><input type="checkbox" id="blkin2" ${!S.blk || S.blk.input ? "checked" : ""}><span><b>Block keyboard and mouse</b><small>Ctrl+Alt+Del still works on Windows.</small></span></label>
  ${S.blk ? `<button class="mi2" data-act="blk-off">${ic("monitor")}<span><b>Turn off blackout</b></span></button>` : ""}
  <div class="muted" style="font-size:11.5px;padding:6px 10px">You still see the real screen. ${s.kind === "live" ? "The red “IT is connected” bar stays on top. " : ""}Turns off when the session ends. In the Audit Log.</div></div>` : ""}</span>`;
const blkPreview = () => S.blk ? `<div style="position:absolute;left:12px;bottom:34px;width:220px;border-radius:8px;overflow:hidden;box-shadow:0 4px 14px rgb(0 0 0 / .5);border:1px solid #444"><div style="font-size:10px;padding:3px 8px;background:#222;color:#bbb">What's on the monitor now</div><div style="aspect-ratio:16/10;background:#000;display:grid;place-items:center;position:relative;color:#ddd;font-size:10px;text-align:center;padding:10px">${S.sess && S.sess.kind === "live" ? `<div style="position:absolute;top:4px;left:50%;transform:translateX(-50%);background:rgb(215 0 21 / .9);color:#fff;font-size:8px;padding:1px 8px;border-radius:6px">IT is connected</div>` : ""}${S.blk.mode === "msg" ? `<div><b style="display:block;font-size:11px;margin-bottom:4px">Contoso IT</b>${esc(S.blk.msg)}</div>` : ""}</div></div>` : "";
function blkSheet() {
  const b = S.blk || { mode: "msg", msg: BLK_MSG, input: true };
  sheet(`<header><h2>Black out screen · LT-AVERY-01</h2><p>Hides what's on the physical monitor while you work, for example during a background session or a script. You still see the real screen in your session.</p></header><div class="bd">
    <label class="opt2 ${b.mode === "black" ? "on" : ""}"><input type="radio" name="blkm" value="black" ${b.mode === "black" ? "checked" : ""}><span><b>Black screen</b><small>Nothing but black on the monitor.</small></span></label>
    <label class="opt2 ${b.mode === "msg" ? "on" : ""}" style="margin-top:8px"><input type="radio" name="blkm" value="msg" ${b.mode === "msg" ? "checked" : ""}><span><b>Black screen with a message</b><small>Your organization's name and the message below, centered.</small></span></label>
    <label class="f" style="margin-top:12px"><span>Message</span><textarea class="in" id="blkmsg" rows="2" style="height:auto">${esc(b.msg)}</textarea></label>
    <div style="margin-top:10px"><label class="row" style="gap:8px;font-size:13px"><input type="checkbox" id="blkin" ${b.input ? "checked" : ""}> Block keyboard and mouse at the computer</label><p class="muted" style="font-size:12px;margin:4px 0 0 22px">Ctrl+Alt+Del can't be blocked on Windows, so the user can always reach the lock screen.</p></div>
    <div style="margin-top:12px">${callout("info", "", "The camera/mic live indicator and, during a live session, the red “IT is connected” bar always show on top of the blackout. It turns off when you end the session or turn it off here, and after 4 hours at most. Every start and stop is in the Audit Log.")}</div>
  </div><footer>${S.blk ? `<button class="btn ghost" data-act="blk-off" style="margin-right:auto">Turn off</button>` : ""}<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="blk-apply">${S.blk ? "Update" : "Black out"}</button></footer>`);
}
const powerCard = () => card(`${ic("power")}Power and sign-ins`, `<dl class="rows"><dt>Now</dt><dd><span class="good">On · awake</span> · plugged in</dd><dt>Started</dt><dd>Today 08:09 · cold boot in 22 s</dd><dt>Last shutdown</dt><dd>Yesterday 18:02 · clean, by Avery Chen</dd><dt>Last sleep</dt><dd>Yesterday 13:02 to 13:40 (38 min) · idle</dd><dt>Last restart</dt><dd>8 Dec 03:12 · Windows Update, in the maintenance window</dd><dt>Last unexpected shutdown</dt><dd class="warn">2 Dec 14:20 · power lost, not shut down cleanly</dd><dt>Last sign-in</dt><dd>Marco Ruiz today 08:44 · Avery Chen today 08:12</dd></dl><div class="row" style="margin-top:10px"><button class="link" data-act="aud-ep">Full history in the Audit Log</button></div>`);
const NOTIF_LV = [
  ["all", "All notifications", "Ticket replies, restart and update prompts, compliance fixes, tips and the managed-device notice."],
  ["essential", "Essential only", "Only what needs the user: restart deadlines, required changes, consent prompts. No ticket pings, tips or update toasts."],
  ["off", "Off (quiet)", "No notifications, prompts or tray balloons. The agent's user-interface process only starts when something below must show. Best for servers, kiosks and shared terminal servers: saves about 25 MB of memory per signed-in user."],
];
function notifSheet() {
  sheet(`<header><h2>Agent notifications · LT-AVERY-01</h2><p>How much the Endpoint Agent shows the people using this computer.</p></header><div class="bd">
    ${NOTIF_LV.map(([k, l, d]) => `<button class="opt2 optr ${S.agentNotif === k ? "on" : ""}" data-act="notif-set" data-n="${k}" style="width:100%;text-align:left;margin-bottom:8px">${ic(S.agentNotif === k ? "circle-check" : "circle")}<span><b>${l}</b><small>${d}</small></span></button>`).join("")}
    ${S.agentNotif === "off" ? callout("warn", "With notifications off", "Required restarts happen in the maintenance window without a warning, and live sessions set to Ask first can't ask, so they're declined. Use a Remote Access Rule for this computer if you need to connect.") : ""}
    <div style="margin-top:12px">${callout("info", "Always shown, whatever this is set to", "The red “IT is connected” bar during a live session, the camera/mic live indicator, and a blackout message you choose. These can't be turned off.")}</div>
    <p class="muted" style="font-size:12px;margin:12px 0 0">${S.notifOverride ? "Set on this endpoint; overrides Group Policy." : "From Group Policy › Staff Defaults › Endpoint Agent › Notifications."} Server Hardening sets Off for every server by default.${S.notifOverride ? ` <button class="link" data-act="notif-reset">Use Group Policy again</button>` : ""}</p>
  </div><footer><button class="btn pri" data-close>Done</button></footer>`);
}

/* ---------- remote session: pick the user ---------- */
function rdPickSheet() {
  const k = S.rdK, title = { live: "Live session", obs: "Observe screen (view only)", bg: "Background session" }[k];
  const users = DEV_USERS.filter((x) => k !== "obs" || x[3] !== "off");
  const opts = (k === "bg" ? [["system", `${SYS_ACCT()} (no user)`, "A hidden desktop with full control, not tied to anyone's profile.", "sys"]] : []).concat(users);
  const def = k === "bg" ? "system" : "achen";
  const sub = (u, st, on) => k === "live" ? (on === "off" ? "Signs in at the computer's screen, so whoever is there sees it." : on === "disc" ? "Connecting brings it back to the screen." : "Joins their session on the screen.") : k === "obs" ? (on === "disc" ? "You'll see their desktop as it was left." : "Watch their screen without control.") : on === "sys" ? st : "Signs in (or opens their session) on a hidden desktop. Nothing shows on screen.";
  sheet(`<header><h2>${title} · LT-AVERY-01</h2><p>Which user do you want to ${k === "obs" ? "observe" : "be signed in as"}?</p></header><div class="bd">
    ${opts.map(([u, n, st, on]) => `<label class="opt2" style="margin-bottom:6px"><input type="radio" name="rdu" value="${u}" ${u === def ? "checked" : ""}><span><b>${esc(n)}</b> <span class="muted mono" style="font-size:11.5px">${u === "system" ? "" : u}</span><small>${on === "sys" ? st : `${st}. ${sub(u, st, on)}`}</small></span></label>`).join("")}
    ${k === "live" ? `<div style="margin-top:12px">${callout("warn", "This will be visible to the user", "A live session happens on the computer's real screen. Whoever is at it sees everything you do, and the red “IT is connected” bar shows the whole time.")}</div>` : ""}
  </div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="rd-go">${k === "live" ? "Connect" : "Start"}</button></footer>`);
}

/* ---------- packet capture ---------- */
const PCAP0 = () => [
  { id: 3, name: "Label printer traffic", where: "LT-AVERY-01 · Wi-Fi", filter: "host 192.168.1.30 and port 9100", by: ME(), when: "Today 10:50", size: "1.2 MB · 3,904 packets", st: "Running", snap: "Headers only", t0: Date.now() - 3 * 60000 - 20000, mins: 5, ep: true },
  { id: 2, name: "DHCP on the Staff LAN", where: "Staff LAN 192.168.1.0/24 · via od-primary eth0", filter: "port 67 or port 68", by: "Riley Park", when: "Yesterday 15:12", size: "86 KB · 412 packets", st: "Finished", snap: "Full packets", why: "Stopped by Riley Park after 2 min" },
  { id: 1, name: "POS terminal can't reach payment gateway", where: "TT-POS-02 · Ethernet", filter: "host 198.51.100.20", by: "Sam Ito", when: "8 Dec 11:40", size: "4.8 MB · 9,120 packets", st: "Finished", snap: "Headers only", why: "Stopped automatically after 5 min" },
  { id: 0, name: "Slow file share", where: "LT-AVERY-01 · Wi-Fi", filter: "host 192.168.1.40 and port 445", by: "Riley Park", when: "4 Dec 09:02", size: "2.1 MB · 5,310 packets", st: "Finished", snap: "Headers only", why: "Stopped automatically after 5 min", ep: true },
];
const PKTS = [
  ["0.000000", "192.168.1.58", "192.168.1.30", "TCP", 66, "51544 → 9100 [SYN] Seq=0 Win=64240 MSS=1460"],
  ["0.001912", "192.168.1.30", "192.168.1.58", "TCP", 60, "9100 → 51544 [RST, ACK] Seq=1 Ack=1 Win=0"],
  ["0.503377", "192.168.1.58", "192.168.1.30", "TCP", 66, "[TCP Retransmission] 51544 → 9100 [SYN] Seq=0"],
  ["0.505021", "192.168.1.30", "192.168.1.58", "TCP", 60, "9100 → 51544 [RST, ACK] Seq=1 Ack=1 Win=0"],
  ["1.002118", "192.168.1.58", "192.168.1.30", "SNMP", 86, "get-request 1.3.6.1.2.1.25.3.5.1.1.1"],
  ["1.004660", "192.168.1.30", "192.168.1.58", "SNMP", 91, "get-response hrPrinterStatus = other(1)"],
  ["2.110340", "192.168.1.58", "192.168.1.30", "TCP", 66, "51545 → 515 [SYN] Seq=0 (LPD)"],
  ["2.112003", "192.168.1.30", "192.168.1.58", "TCP", 66, "515 → 51545 [SYN, ACK] Seq=0 Ack=1"],
  ["2.112250", "192.168.1.58", "192.168.1.30", "TCP", 54, "51545 → 515 [ACK] Seq=1 Ack=1"],
  ["3.400871", "192.168.1.58", "192.168.1.1", "DNS", 78, "Standard query A fluke-label.corp.contoso.example"],
  ["3.402115", "192.168.1.20", "192.168.1.58", "DNS", 94, "Standard query response A 192.168.1.30"],
  ["4.001992", "192.168.1.58", "192.168.1.30", "TCP", 66, "51546 → 9100 [SYN] Seq=0"],
  ["4.003800", "192.168.1.30", "192.168.1.58", "TCP", 60, "9100 → 51546 [RST, ACK] · port 9100 refused"],
];
const PCAP_LENGTHS = [1, 5, 15, 30, 60, 120, 240];
const fmtMin = (m) => m < 60 ? `${m} minute${m === 1 ? "" : "s"}` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} hour${m === 60 ? "" : "s"}`;
const pcaps = () => S.pcaps || (S.pcaps = PCAP0());
// A running capture stops on its own at its time limit (mockup: checked on every render).
function pcapTick() { pcaps().forEach((c) => { if (c.st === "Running" && c.t0 && Date.now() >= c.t0 + c.mins * 60000) { c.st = "Finished"; c.why = `Stopped automatically after ${fmtMin(c.mins)}`; c.size = c.size.startsWith("0 KB") ? "212 KB · 1,108 packets" : c.size; } }); }
const pcapLeft = (c) => Math.max(0, Math.ceil((c.t0 + c.mins * 60000 - Date.now()) / 60000));
const pcapStatus = (c) => c.st === "Running" ? `<span class="pill bad">● Capturing</span> <span class="muted" style="font-size:12px;white-space:nowrap">${ic("timer")}Stops on its own in ${fmtMin(pcapLeft(c))} · limit ${fmtMin(c.mins)}</span>` : `<span class="pill">Finished</span>${c.why ? ` <span class="muted" style="font-size:12px">${esc(c.why)}</span>` : ""}`;
const pcapTable = (list, inTab) => `<table class="t"><thead><tr><th>Name</th>${inTab ? "" : "<th>Captured on</th>"}<th>Filter</th><th>Started</th><th>Status</th><th>Size</th><th></th></tr></thead><tbody>${list.map((c) => `<tr class="${inTab && S.pcapId === c.id ? "sel" : ""}"><td><b style="font-weight:500">${esc(c.name)}</b></td>${inTab ? "" : `<td class="muted">${esc(c.where)}</td>`}<td class="mono muted" style="font-size:11.5px">${esc(c.filter || "all traffic")}</td><td class="muted">${c.when} · ${esc(c.by)}</td><td>${pcapStatus(c)}</td><td class="muted">${c.size}</td><td class="num" style="white-space:nowrap"><button class="btn sm" data-act="pcap-view" data-id="${c.id}">${ic("external-link")}Open in a tab</button> <button class="btn sm ghost" data-act="pcap-dl" aria-label="Download">${ic("download")}</button></td></tr>`).join("")}</tbody></table>`;
function pcapDetail(c, full) {
  const run = c.st === "Running";
  return `<div class="row" style="margin-bottom:10px">${pcapStatus(c)}<span class="muted" style="font-size:12px">${c.size} · started ${c.when} by ${esc(c.by)} · ${c.snap}</span><span style="flex:1"></span>
    ${run ? `${c.mins + 5 <= S.pcapMax ? `<button class="btn sm" data-act="pcap-ext" data-id="${c.id}">${ic("plus")}5 minutes</button>` : ""}<button class="btn sm dng" data-act="pcap-stop" data-id="${c.id}">${ic("square")}Stop now</button>` : ""}
    <button class="btn sm" data-act="toast-mock">Attach to a ticket</button><button class="btn sm" data-act="pcap-dl">${ic("download")}Download .pcapng</button></div>
    <div class="row" style="margin-bottom:8px"><div class="search2" style="min-width:240px;max-width:340px;height:28px">${ic("filter")}<input placeholder="Display filter, e.g. tcp.flags.reset==1"></div><span class="muted mono" style="font-size:11.5px">Capture filter: ${esc(c.filter || "all traffic")}</span></div>
    <div class="mscroll" style="max-height:${full ? "calc(100vh - 330px)" : "360px"}"><table class="t dense sticky mono" style="font-size:11.5px"><thead><tr><th class="num">No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Protocol</th><th class="num">Length</th><th>Info</th></tr></thead><tbody data-limit="1000">${PKTS.map((r, i) => `<tr class="${/RST/.test(r[5]) ? "bad" : ""}"><td class="num muted">${i + 1}</td><td class="muted">${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td class="num">${r[4]}</td><td style="white-space:nowrap">${r[5]}</td></tr>`).join("")}</tbody></table></div>
    <p class="muted" style="font-size:12px;margin:10px 0 0">${c.id === 3 ? "The printer refuses raw printing on port 9100 but answers LPD on 515: its RAW port is turned off. That matches ticket #1042." : "Showing the first packets. Download the file for the full capture."}</p>`;
}
/** The endpoint's own Captures tab. */
/** Open a capture in its own tab, or bring its tab to the front if it's already open. */
function openPcapTab(id) {
  const i = S.sessions.findIndex((x) => x.kind === "pcap" && x.pcapId === id);
  if (i >= 0) S.view = i;
  else { const c = pcaps().find((x) => x.id === id), n = S.sessions.length; S.sess = { kind: "pcap", pcapId: id }; if (S.sessions.length > n && c) S.sess.host = c.where.split(" · ")[0]; }
  S.plusMenu = false; S.stabMore = false; render(); renderSession();
}
function pcapTab() {
  pcapTick();
  if (!can("packet_capture")) return callout("info", "Packet capture isn't included in your role", `<button class="link" data-locked="packet_capture">Request temporary access</button>`);
  const mine = pcaps().filter((c) => c.ep);
  return card(`${ic("activity")}Packet captures on this endpoint`, pcapTable(mine, false), { flush: true, sub: `Each capture opens in its own tab, like a remote session. New captures stop on their own after ${fmtMin(S.pcapDef)} unless you pick another length.`, act: `<button class="btn sm pri" data-act="pcap-new" data-where="ep">${ic("plus")}New capture</button>` });
}
function pcapNewSheet(where) {
  const w = where || S.pcw || "ep";
  S.pcw = w;
  sheet(`<header><h2>New packet capture</h2><p>Records network traffic to a .pcapng file you can open in Wireshark or view here.</p></header><div class="bd">
    <div class="f"><span>Capture on</span><div class="seg2" style="margin-top:4px">${[["ep", "An endpoint"], ["net", "A network"], ["srv", "This Management Server"]].map(([k, l]) => `<button class="${w === k ? "on" : ""}" data-act="pcap-w" data-w="${k}">${l}</button>`).join("")}</div></div>
    <div class="grid2" style="gap:12px;margin-top:12px">
    ${w === "ep" ? `<label class="f"><span>Endpoint</span><select class="in"><option>LT-AVERY-01</option><option>LT-DANA-03</option><option>DT-FRONTDESK</option><option>SRV-FILE01</option><option>TT-POS-02</option></select></label><label class="f"><span>Interface</span><select class="in"><option>Wi-Fi (192.168.1.58)</option><option>Ethernet (not connected)</option><option>All interfaces</option></select></label>`
      : w === "net" ? `<label class="f"><span>Network</span><select class="in"><option>Staff LAN · 192.168.1.0/24</option><option>Guest Wi-Fi · 192.168.50.0/24</option><option>Branch office · 10.20.0.0/24</option></select></label><label class="f"><span>Capture from</span><select class="in"><option>od-primary eth0 (switch mirror port)</option><option>An endpoint on this network: SRV-FILE01</option></select><small>On a switched network a device only sees its own traffic. To see everything, mirror (SPAN) the switch to the capturing device.</small></label>`
      : `<label class="f"><span>Interface</span><select class="in"><option>eth0 · 192.168.1.20</option><option>tailscale0 · 100.64.0.1</option><option>any</option></select></label><div></div>`}
    </div>
    <label class="f" style="margin-top:12px"><span>Capture filter (BPF)</span><input class="in mono" id="pcf" value="${w === "net" ? "port 67 or port 68" : "host 192.168.1.30 and port 9100"}"><small>Quick: <button class="link" data-act="pcf" data-f="port 53">DNS</button> · <button class="link" data-act="pcf" data-f="port 67 or port 68">DHCP</button> · <button class="link" data-act="pcf" data-f="port 1812 or port 1813">RADIUS</button> · <button class="link" data-act="pcf" data-f="port 389 or port 636">LDAP</button> · <button class="link" data-act="pcf" data-f="port 9100 or port 515 or port 631">Printing</button> · <button class="link" data-act="pcf" data-f="">Everything</button></small></label>
    <div class="grid3" style="gap:12px;margin-top:12px">
      <label class="f"><span>Packet contents</span><select class="in"><option>Headers only (first 128 bytes)</option><option>Full packets</option></select></label>
      <label class="f"><span>Stop automatically after</span><select class="in" id="pcm">${PCAP_LENGTHS.filter((m) => m <= S.pcapMax).map((m) => `<option value="${m}" ${m === S.pcapDef ? "selected" : ""}>${fmtMin(m)}${m === S.pcapDef ? " (default)" : ""}</option>`).join("")}</select><small>Longest allowed: ${fmtMin(S.pcapMax)}. <a class="acc" href="#remote-access">Settings</a></small></label>
      <label class="f"><span>Size limit</span><select class="in"><option>100 MB</option><option>25 MB</option><option>500 MB</option></select></label>
    </div>
    <p class="muted" style="font-size:12px;margin:12px 0 0">Full packets can contain unencrypted content, such as old printer and SNMP traffic. Needs the Packet capture permission. Starting, stopping and downloading are in the Audit Log. Files are stored encrypted on the Management Server for 7 days.</p>
  </div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="pcap-start">${ic("play")}Start capture</button></footer>`, true);
}

/* ---------- network services ---------- */
function netsvcPage() {
  const T = S.nstab;
  const svc = [["dns", "globe", "DNS", "Running", "0.0.0.0:53 · 214 records"], ["dhcp", "network", "DHCP", "Running", "2 scopes · 143 leases"], ["radius", "wifi", "RADIUS", "Running", ":1812 · 3 clients"], ["ldap", "book-user", "LDAP", "Running", ":389 and LDAPS :636"]];
  const head = `<div class="ph"><div><h1>Network Services</h1><p>DNS, DHCP, RADIUS and LDAP, served by this Management Server, plus packet capture. Replica servers serve DNS, RADIUS and LDAP from their own copy.</p></div><div class="row">${can("packet_capture") ? `<button class="btn" data-act="pcap-new" data-where="srv">${ic("activity")}New packet capture</button>` : ""}</div></div>
  <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px">${svc.map(([k, i, l, st, d]) => `<button class="card stat" data-act="nstab" data-t="${k}" style="text-align:left;cursor:pointer;border:0;${T === k ? "box-shadow:0 0 0 2px var(--accent)" : ""}"><div class="k">${ic(i, 'style="width:14px;height:14px;vertical-align:-2px"')} ${l}</div><div class="v" style="font-size:15px"><span class="good">● ${st}</span></div><div class="s">${d}</div></button>`).join("")}</div>
  <div class="tabs" role="tablist">${[["dns", "DNS"], ["dhcp", "DHCP"], ["radius", "RADIUS"], ["ldap", "LDAP"], ["pcap", "Packet capture"]].map(([k, l]) => `<button role="tab" class="${T === k ? "on" : ""}" data-act="nstab" data-t="${k}">${l}</button>`).join("")}</div>`;
  const tbl = (cols, rows) => `<table class="t"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${i === 0 ? "" : "muted"}">${v}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  let body = "";
  if (T === "dns") body = `<div class="stack">
    ${card("Settings", `${sw("dnson", true, "<b>DNS server on</b>")}<dl class="rows" style="margin-top:10px"><dt>Listens on</dt><dd class="mono">0.0.0.0:53 (UDP and TCP)</dd><dt>Zone</dt><dd class="mono">corp.contoso.example</dd><dt>Forwarders</dt><dd class="mono">1.1.1.1, 9.9.9.9</dd><dt>Dynamic updates</dt><dd>On · endpoints register their own A records</dd><dt>Default TTL</dt><dd>3600 s</dd></dl><div class="row" style="margin-top:12px"><button class="btn sm" data-act="toast-mock">Edit</button><button class="btn sm ghost" data-act="toast-mock">Flush cache</button></div>`)}
    ${card(`Records <span class="muted" style="font-weight:400">214</span>`, tbl(["Name", "Type", "Value", "TTL"], [["@", "SOA", "od-primary.corp.contoso.example", "3600"], ["_ldap._tcp", "SRV", "0 100 389 od-primary", "600"], ["_kerberos._tcp", "SRV", "0 100 88 od-primary", "600"], ["od-primary", "A", "192.168.1.20", "3600"], ["od-replica-branch", "A", "10.20.0.5", "3600"], ["lt-avery-01", "A", "192.168.1.58 · dynamic", "1200"], ["fluke-label", "A", "192.168.1.30", "3600"], ["mail", "CNAME", "contoso-example.mail.protection.outlook.com", "3600"]]) + `<div style="padding:10px 18px"><button class="link" data-act="toast-mock">Show all 214</button></div>`, { flush: true, act: `<div class="row">${sbox("Search records")}<button class="btn sm" data-act="toast-mock">${ic("plus")}Add record</button></div>` })}</div>`;
  if (T === "dhcp") body = `<div class="stack">
    ${card("Scopes", tbl(["Name", "Network", "Range", "Gateway · DNS", "Lease", "In use"], [["Staff LAN", "192.168.1.0/24", "192.168.1.100 – 192.168.1.250", "192.168.1.1 · 192.168.1.20", "8 h", `<span class="warn">131 of 151 (87%)</span>`], ["Branch office", "10.20.0.0/24", "10.20.0.50 – 10.20.0.200", "10.20.0.1 · 10.20.0.5", "8 h", "12 of 151"]]), { flush: true, act: `<button class="btn sm" data-act="toast-mock">${ic("plus")}Add scope</button>` })}
    <div class="grid2" style="align-items:start">
    ${card("Leases", tbl(["IP", "Host", "MAC", "Expires"], [["192.168.1.58", "LT-AVERY-01", "3C:22:FB:9A:41:0E", "in 6 h"], ["192.168.1.61", "LT-DANA-03", "A4:83:E7:10:2C:55", "in 7 h"], ["192.168.1.112", "Avery's iPhone", "random (private)", "in 3 h"], ["192.168.1.140", "—", "F0:9F:C2:7A:00:13", "offered"]]) + `<div style="padding:10px 18px"><button class="link" data-act="toast-mock">Show all 143</button></div>`, { flush: true, act: sbox("Search leases") })}
    ${card("Reservations", tbl(["IP", "Name", "MAC"], [["192.168.1.30", "Fluke label printer", "00:1B:A9:4C:22:10"], ["192.168.1.31", "Floor 2 Ricoh", "00:26:73:5E:19:8A"], ["192.168.1.40", "Front door controller", "B8:27:EB:11:42:6C"]]), { flush: true, act: `<button class="btn sm" data-act="toast-mock">${ic("plus")}Add</button>` })}</div>
    ${callout("warn", "Staff LAN is 87% full", "131 of 151 addresses are leased. Widen the range or shorten the lease time before it runs out.")}</div>`;
  if (T === "radius") body = `<div class="grid2" style="align-items:start">
    ${card("Settings", `${sw("radon", true, "<b>RADIUS server on</b>")}<dl class="rows" style="margin-top:10px"><dt>Listens on</dt><dd class="mono">0.0.0.0:1812 (auth) · 1813 (accounting)</dd><dt>Used for</dt><dd>Wi-Fi 802.1X (WPA2/WPA3-Enterprise), VPN and switch sign-in with directory accounts</dd></dl>`)}
    ${card("Clients (access points, VPN, switches)", tbl(["Name", "Address", "Only members of"], [["Office Wi-Fi controller", "192.168.1.2", "Staff"], ["Branch firewall VPN", "10.20.0.1", "VPN Users"], ["Core switch", "192.168.1.3", "Domain Admins"]]), { flush: true, act: `<button class="btn sm" data-act="toast-mock">${ic("plus")}Add client</button>` })}
    ${card("Recent requests", tbl(["When", "User", "Client", "Result"], [["10:46", "achen", "Office Wi-Fi controller", `<span class="good">Accepted</span>`], ["10:31", "cokafor", "Branch firewall VPN", `<span class="bad">Rejected · not in VPN Users</span>`], ["10:02", "mruiz", "Office Wi-Fi controller", `<span class="good">Accepted</span>`]]), { flush: true })}</div>`;
  if (T === "ldap") body = `<div class="grid2" style="align-items:start">
    ${card("Settings", `${sw("ldapon", true, "<b>LDAP server on</b>")}<dl class="rows" style="margin-top:10px"><dt>LDAP</dt><dd class="mono">0.0.0.0:389 (StartTLS required)</dd><dt>LDAPS</dt><dd class="mono">0.0.0.0:636</dd><dt>Base DN</dt><dd class="mono">dc=corp,dc=contoso,dc=example</dd><dt>Anonymous bind</dt><dd>Off</dd></dl><p class="muted" style="font-size:12px;margin:10px 0 0">For apps and appliances that look up users over LDAP, like printers, NAS and Wi-Fi controllers.</p>`)}
    ${card("Recent binds", tbl(["When", "Bound as", "From", "Result"], [["10:44", "cn=svc-printer", "192.168.1.31", `<span class="good">Success</span>`], ["10:12", "cn=svc-nas", "192.168.1.15", `<span class="good">Success</span>`], ["09:58", "anonymous", "203.0.113.77", `<span class="bad">Refused</span>`]]), { flush: true })}</div>`;
  if (T === "pcap") {
    pcapTick();
    body = can("packet_capture") ? card(`${ic("activity")}Packet captures`, pcapTable(pcaps(), false), { flush: true, sub: `Captures stop on their own after ${fmtMin(S.pcapDef)} by default (longest ${fmtMin(S.pcapMax)}). <a class="acc" href="#remote-access">Change in Settings</a>`, act: `<button class="btn sm pri" data-act="pcap-new" data-where="ep">${ic("plus")}New capture</button>` })
      : callout("info", "Packet capture isn't included in your role", `<button class="link" data-locked="packet_capture">Request temporary access</button>`);
  }
  return head + body;
}

/* ---------- settings: remote access ---------- */
function remoteAccessPage() {
  const sel = (k, opts, cur) => `<select class="in" data-ra="${k}" style="max-width:240px">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  return settingsTabs() + `<div class="stack" style="max-width:820px">
  ${card(`${ic("monitor-play")}Remote sessions`, `<div class="grid2" style="gap:14px">
    <label class="f"><span>End sessions automatically after</span>${sel("sessMax", [[30, "30 minutes"], [60, "1 hour"], [120, "2 hours (default)"], [240, "4 hours"], [480, "8 hours"], [0, "No limit"]], S.sessMax)}<small>Covers live and background sessions, remote shells and port tunnels. The technician sees a warning 5 minutes before. Reconnecting starts a new session. Recorded in the Audit Log.</small></label>
    <label class="f"><span>End idle sessions after</span>${sel("idle", [[30, "30 minutes"], [15, "15 minutes"], [60, "1 hour"]], 30)}<small>No keyboard or mouse input from the technician.</small></label>
    <label class="f"><span>Sessions open at once, per technician</span>${sel("lim", [[10, "10"], [5, "5"], [20, "20"]], 10)}</label></div>`)}
  ${card(`${ic("activity")}Packet capture`, `<div class="grid2" style="gap:14px">
    <label class="f"><span>Stop captures automatically after</span>${sel("pcapDef", PCAP_LENGTHS.filter((m) => m <= S.pcapMax).map((m) => [m, fmtMin(m) + (m === 5 ? " (default)" : "")]), S.pcapDef)}<small>The length a new capture starts with. The technician can pick another length up to the longest allowed.</small></label>
    <label class="f"><span>Longest capture allowed</span>${sel("pcapMax", PCAP_LENGTHS.filter((m) => m >= 15).map((m) => [m, fmtMin(m)]), S.pcapMax)}<small>Nobody can start or extend a capture past this.</small></label></div>
    <p class="muted" style="font-size:12px;margin:12px 0 0">Captures also stop at their size limit. Files are kept encrypted on the Management Server for 7 days.</p>`)}
  </div>`;
}

/* ---------- features & server mode ---------- */
// Optional service desk tools. Server mode turns them all off so the Admin
// Center only shows the directory and the server roles. Off means hidden for
// everyone; the data stays on the server.
const FEATURES = [
  ["tickets", "Ticketing", "ticket", "Tickets, queues, SLA timers and time tracking.", ["tickets"]],
  ["calendar", "Calendar", "calendar", "Scheduled visits, maintenance windows and on-call.", ["calendar"]],
  ["chat", "Help Desk chat", "life-buoy", "The inbox for chats people start with Contact IT on their devices. Whether devices show Contact IT is still set by the Help desk chat GPO setting.", ["helpdesk"]],
  ["docs", "Documentation & password vault", "file-text", "Runbooks, knowledge base articles and shared IT passwords.", ["docs", "passwords"]],
  ["billing", "Billing", "receipt", "Contracts, prepaid hours and invoices for each organization.", ["billing"]],
];
S.feat = Object.fromEntries(FEATURES.map(([k]) => [k, true]));
const featOn = (k) => S.feat[k] !== false;
const routeOff = (r) => FEATURES.some(([k, , , , rs]) => rs.includes(r) && !featOn(k));
const serverMode = () => FEATURES.every(([k]) => !featOn(k));
const fullMode = () => FEATURES.every(([k]) => featOn(k));
function featuresPage() {
  const mode = serverMode() ? "server" : fullMode() ? "full" : "custom";
  const opt = (k, icon, title, body) => `<button class="modecard ${mode === k ? "on" : ""}" data-act="feat-mode" data-mode="${k}" aria-pressed="${mode === k}">${ic(icon)}<span><b>${title}</b><small>${body}</small></span>${mode === k ? `<span class="pill acc">Current</span>` : ""}</button>`;
  return settingsTabs() + `<div class="stack" style="max-width:820px">
  ${card(`${ic("server-cog")}How this Management Server is used`, `<div class="modecards">
    ${opt("full", "layout-dashboard", "Full IT management", "Directory, endpoints and server roles, plus the service desk: tickets, calendar, help desk chat, documentation and billing.")}
    ${opt("server", "server", "Server mode", "Only the directory and the services this server runs: identity, Group Policy, endpoints, DNS, DHCP, RADIUS, certificates, replication and backups. The service desk tools are hidden.")}
  </div>${mode === "custom" ? `<p class="muted" style="font-size:12px;margin:10px 0 0">Custom: some service desk tools are on and some are off.</p>` : ""}`)}
  ${card(`${ic("toggle-right")}Service desk tools`, `<div class="featrows">${FEATURES.map(([k, l, i, d]) => `<div class="featrow">${ic(i)}<div><b>${l}</b><small>${d}</small></div>${sw("feat:" + k, featOn(k), `<span class="sr">${l}</span>`)}</div>`).join("")}</div>`,
    { sub: "Turning a tool off hides it for every admin and technician. Nothing is deleted: its data stays on the server and comes back when you turn it on again." })}
  ${callout("info", "Always on", "Users, groups, OUs, Group Policy, Access Policies, Delegation of Control, endpoints, the Audit Log, Network Services, Replication &amp; Failover and Backup &amp; Restore can't be turned off. Each change here is recorded in the Audit Log.")}
  </div>`;
}
function featureOffPage(r) {
  const f = FEATURES.find(([, , , , rs]) => rs.includes(r));
  return card(`${ic(f[2])}${f[1]}`, `<div class="empty"><div class="ei">${ic("eye-off")}</div><h4>${f[1]} is turned off</h4><p>${serverMode() ? "This Management Server is in server mode, so the service desk tools are hidden." : "A Domain Admin turned it off in Settings → Features."} Its data is kept.</p>${limited() ? "" : `<div class="row" style="justify-content:center;margin-top:12px"><a class="btn" href="#features">Open Features</a></div>`}</div>`);
}
// Server mode's home page: the services this server runs, instead of a ticket queue.
function serverOverviewPage() {
  const bad = REPLS.filter((r) => r.st !== "ok");
  const svc = [
    ["shield-check", "Directory (LDAP and Kerberos)", "good", "Running · 1,284 sign-ins today", "users"],
    ["globe", "DNS", "good", "Running · 3 zones, 412 records", "netsvc"],
    ["network", "DHCP", "good", "Running · 2 scopes, 61% leased", "netsvc"],
    ["wifi", "RADIUS (Wi-Fi and VPN sign-in)", "good", "Running · 96 accepts in the last hour", "netsvc"],
    ["badge-check", "Certificate authority", "warn", "Server certificate expires in 21 days", "netsvc"],
    ["copy-plus", "Replication", bad.length ? "warn" : "good", `${REPLS.length - bad.length} of ${REPLS.length} replicas in sync`, "replication"],
    ["database-backup", "Backups", "bad", "Offsite to Backblaze B2 failed at 06:00", "backups"],
  ];
  const tone = { good: "In service", warn: "Needs attention", bad: "Failed" };
  const kpi = (n, l, sub, href, t) => `<a class="kpi ${t || ""}" href="#${href}"><span class="kv">${n}</span><span class="kl">${l}</span><span class="ks">${sub}</span></a>`;
  return `<div class="ph"><div><h1>Overview</h1><p>${allOrgs() ? `All ${ORGS.length} organizations` : orgOf(S.org).name} · Server mode</p></div><div class="row"><a class="btn sm" href="#features">Server mode settings</a></div></div>
  <div class="kpis k4">${kpi(`${svc.filter((x) => x[2] === "good").length}/${svc.length}`, "Services in service", `${svc.filter((x) => x[2] !== "good").length} need attention`, "netsvc", svc.some((x) => x[2] === "bad") ? "bad" : "")}${kpi(`${REPLS.length - bad.length}/${REPLS.length}`, "Replicas in sync", bad.length ? `${bad.length} behind or offline` : "All in sync", "replication", bad.length ? "warn" : "")}${kpi(ENDPOINTS.filter(inOrg).length, "Endpoints", "Managed by this server", "endpoints")}${kpi("06:00", "Last backup", "Failed · retrying", "backups", "bad")}</div>
  <div class="grid2" style="grid-template-columns:minmax(0,1.7fr) minmax(0,1fr)"><div class="stack">
    <section class="card"><header><h3>${ic("server")}Services on this server</h3></header><table class="t"><tbody>${svc.map(([i, l, t, d, r]) => `<tr class="click" data-go="${r}"><td style="width:28px">${ic(i)}</td><td><b style="font-weight:500">${l}</b><div class="muted" style="font-size:11.5px">${d}</div></td><td class="num"><span class="pill ${t}">${tone[t]}</span></td></tr>`).join("")}</tbody></table></section>
  </div><div class="stack">
    <section class="card"><header><h3>${ic("shield-alert")}Alerts</h3></header><table class="t"><tbody>${[["Offsite to Backblaze B2", "Backup failed at 06:00 · retrying", "bad", "backups"], ["Server certificate", "Expires 1 Jan · renew it in Network Services", "warn", "netsvc"], [bad[0] ? bad[0].n : "Replication", bad[0] ? `Last copy ${bad[0].last}` : "", "warn", "replicas"], ["DT-LAB-07", "3 security updates missing", "warn", "patches"]].map(([a, b, t, r]) => `<tr class="click" data-go="${r}"><td><span class="pill ${t}" style="margin-right:8px">${t === "bad" ? "Failed" : "Warning"}</span><b style="font-weight:500">${a}</b><div class="muted" style="font-size:11.5px">${b}</div></td></tr>`).join("")}</tbody></table></section>
  </div></div>`;
}
const FEAT_ACTS = {};
FEAT_ACTS["feat-mode"] = (d) => {
  if (d.mode === "custom") return;
  FEATURES.forEach(([k]) => { S.feat[k] = d.mode === "full"; });
  toast(d.mode === "server" ? "Server mode is on. The service desk tools are hidden; their data is kept." : "Full IT management is on. The service desk tools are back.");
  render();
};

/* ---------- settings: endpoint notifications ---------- */
// Every notification the Endpoint Agent shows the people using a device:
// the text (title and body templates with variables) and how it's delivered
// (a native OS notification, the agent's own notification list, or both).
// The "IT is connected" bar, the camera/mic indicator and blackout messages
// are never configurable here.
const EN_COMMON = [["user.name", "achen"], ["device.name", "LT-AVERY-01"], ["organization", "Contoso"], ["it.contact", "x4357 · it-help@contoso.example"]];
const EN_TYPES = [
  { k: "it_message", g: "Messages from IT", n: "Message from IT", d: "Sent with Send a message on an endpoint, or to a group or OU.", lv: "essential", title: "{{message.title}}", body: "{{message.body}}", vars: [["message.title", "Printer maintenance tonight"], ["message.body", "The 3rd floor printers are offline from 18:00 to 20:00."]], del: "native" },
  { k: "helpdesk_reply", g: "Messages from IT", n: "Help Desk chat reply", d: "When a technician answers a Contact IT chat.", lv: "all", title: "{{technician.name}} from IT{{more}}", body: "{{message.body}}", vars: [["technician.name", "Jordan Smith"], ["message.body", "Try signing out and back in, then open Outlook again."], ["more", " (+2 more)"]], del: "native" },
  { k: "ticket_update", g: "Messages from IT", n: "Ticket updated", d: "A public reply or a status change on one of the user's tickets.", lv: "all", title: "Ticket #{{ticket.id}}: {{ticket.status}}", body: "{{ticket.subject}}. {{reply.excerpt}}", vars: [["ticket.id", "1031"], ["ticket.status", "Waiting on you"], ["ticket.subject", "Outlook keeps asking for my password"], ["reply.excerpt", "Can you try the steps below and let us know?"]], del: "inapp" },
  { k: "session_started", g: "Remote access", n: "Remote session started", d: "Remote session consent set to Notify: tells the user a session started.", lv: "essential", title: "Remote session started", body: "{{technician.name}} from IT started a {{session.type}} session on this device.", vars: [["technician.name", "Jordan Smith"], ["session.type", "remote desktop"]], del: "native" },
  { k: "session_request", g: "Remote access", n: "Remote session request", d: "Remote session consent set to Ask: the user must allow it.", lv: "essential", title: "Allow remote session?", body: "{{technician.name}} from IT wants to start a {{session.type}} session on this device. Allow it?", vars: [["technician.name", "Jordan Smith"], ["session.type", "remote desktop"]], del: "prompt" },
  { k: "it_change", g: "Remote access", n: "Change made by IT", d: "When a technician stops a service, uninstalls an app or similar, and consent is Notify or Ask.", lv: "all", title: "Change made by IT", body: "{{technician.name}} from IT: {{change.summary}}", vars: [["technician.name", "Jordan Smith"], ["change.summary", "Restarted the Print Spooler service"]], del: "native" },
  { k: "restart_required", g: "Updates and restarts", n: "Restart required", d: "Updates were installed and need a restart before the deadline.", lv: "essential", title: "Restart by {{restart.deadline}}", body: "Updates are ready. Save your work and restart, or {{device.name}} restarts on its own at {{restart.deadline}}.", vars: [["restart.deadline", "Fri 18:00"], ["updates.count", "4"]], del: "prompt" },
  { k: "updates_installed", g: "Updates and restarts", n: "Updates installed", d: "Updates were installed and no restart is needed.", lv: "all", title: "Updates installed", body: "{{updates.count}} updates were installed on {{device.name}}.", vars: [["updates.count", "3"]], del: "inapp" },
  { k: "compliance", g: "Compliance and account", n: "Compliance problem", d: "Something the user has to fix, like turning BitLocker back on.", lv: "essential", title: "Action needed: {{issue.title}}", body: "{{issue.how_to_fix}} Questions? {{it.contact}}", vars: [["issue.title", "Disk encryption is off"], ["issue.how_to_fix", "Open Settings › Privacy & security › Device encryption and turn it on."]], del: "both" },
  { k: "password_expiry", g: "Compliance and account", n: "Password expires soon", d: "Days before the directory password expires (Password Policy).", lv: "essential", title: "Your password expires in {{password.days_left}} days", body: "Change it now with Ctrl+Alt+Del › Change a password.", vars: [["password.days_left", "5"], ["password.expires", "17 Dec"]], del: "native" },
  { k: "admin_request", g: "Compliance and account", n: "Admin rights request answered", d: "IT approved or declined a request for temporary admin rights.", lv: "essential", title: "Admin rights {{request.result}}", body: "{{request.detail}}", vars: [["request.result", "approved"], ["request.detail", "You're an administrator on this computer for 1 hour."]], del: "native" },
  { k: "managed_notice", g: "Compliance and account", n: "Managed device notice", d: "The managed-device notice at sign-in. Its text is set in Group Policy › Managed device notice.", lv: "essential", title: "This device is managed by {{organization}}", body: "IT can see device information and connect to help you. Questions? {{it.contact}}", vars: [], del: "prompt", gpo: true },
];
const EN_LOCKED = [["monitor-dot", "IT is connected bar", "Shows for the whole live session, on top of everything."], ["video", "Camera and mic indicator", "Red indicator and tray glyph while either is in use, even on hidden agents."], ["eye-off", "Blackout screen message", "Set by the technician each time they black out the screen."]];
const EN_DEL = { native: ["Native notification", "bell-ring"], inapp: ["In the agent", "app-window"], both: ["Both", "layers"], prompt: ["Prompt", "message-square-warning"] };
const EN_OS = [["windows", "Windows"], ["macos", "macOS"], ["linux", "Linux"], ["android", "Android"]];
S.en = { sel: new URLSearchParams(location.search).get("en") || "it_message", os: "windows", edits: {}, field: "body" };
const enT = (k) => EN_TYPES.find((x) => x.k === k);
const enCur = (t) => ({ title: t.title, body: t.body, del: t.del, ...(S.en.edits[t.k] || {}) });
const enEdited = (t) => { const c = enCur(t); return c.title !== t.title || c.body !== t.body || c.del !== t.del; };
const enFill = (s, t) => esc(s).replace(/\{\{([a-z_.]+)\}\}/g, (m, v) => { const hit = [...t.vars, ...EN_COMMON].find(([n]) => n === v); return hit ? esc(hit[1]) : `<span class="bad">${m}</span>`; });
function enPreview(t) {
  const c = enCur(t), os = S.en.os, ti = enFill(c.title, t), bo = enFill(c.body, t);
  const nativeName = { windows: "Windows notification (toast) · Action Center", macos: "Notification Center banner", linux: "Desktop notification (libnotify: KDE Plasma, GNOME and others)", android: "Android notification (OpenDirectory channel)" }[os];
  const native = `<div class="enp-native enp-${os}"><div class="enp-app">${ic("network")}<span>OpenDirectory</span><span class="muted" style="margin-left:auto">now</span></div><b>${ti}</b><div>${bo}</div>${c.del === "prompt" ? `<div class="row" style="margin-top:8px;gap:6px"><button class="btn sm pri" tabindex="-1">${t.k === "session_request" ? "Allow" : t.k === "restart_required" ? "Restart now" : "I understand"}</button><button class="btn sm" tabindex="-1">${t.k === "session_request" ? "Decline" : "Later"}</button></div>` : ""}</div>`;
  const inapp = `<div class="enp-inapp"><div class="enp-app">${ic("app-window")}<span>Endpoint Agent › Notifications</span><span class="pill acc" style="margin-left:auto">1 new</span></div><div class="enp-item"><i class="dot"></i><div><b>${ti}</b><div>${bo}</div><small class="muted">Just now</small></div></div></div>`;
  const show = c.del === "prompt" ? [["Prompt (stays until answered)", native]] : c.del === "native" ? [[nativeName, native]] : c.del === "inapp" ? [["Agent window, with a badge on the tray icon", inapp]] : [[nativeName, native], ["Also kept in the agent window", inapp]];
  return show.map(([l, h]) => `<p class="codelbl" style="margin:10px 0 6px">${l}</p>${h}`).join("");
}
/* ---------- Settings › Endpoint protection (tamper and removal protection) ---------- */
S.prot = { alerts: true, desk: 24, mob: 4, stale: 14, code: false };
function epProtPage() {
  const P = S.prot;
  const num = (k, max, unit, label, note) => `<label class="f"><span>${label}</span><div class="row" style="flex-wrap:nowrap;gap:6px"><input class="in" type="number" min="1" max="${max}" value="${P[k]}" style="width:90px" ${P.alerts ? "" : "disabled"} oninput="S.prot.${k}=+this.value"><span class="muted">${unit}</span></div><small>${note}</small></label>`;
  return settingsTabs() + `<div class="stack" style="max-width:820px">
  ${card(`${ic("bell-ring")}Offline alerts`, `<div class="featrows">
    <div class="featrow">${ic("wifi-off")}<div><b>Alert when endpoints stop checking in</b><small>Raises endpoint.offline, endpoint.stale and endpoint.online once per change, in the Audit Log and to every webhook, Slack and Teams connection in Integrations.</small></div>${sw("prot:alerts", P.alerts, `<span class="sr">Offline alerts</span>`)}</div></div>
    <div class="grid3" style="margin-top:12px">
      ${num("desk", 720, "hours", "Computers offline after", "Windows, macOS and Linux. Laptops sleep, so keep this longer.")}
      ${num("mob", 720, "hours", "Phones and tablets offline after", "The Android agent checks in about every 15 minutes.")}
      ${num("stale", 365, "days", "Stale after", "Any endpoint. Stale endpoints are candidates to retire.")}
    </div>`, { sub: "Silence is the one signal you always get: a device that's wiped, unplugged or stripped of its agent stops checking in." })}
  ${card(`${ic("shield-check")}Removing the agent`, `<div class="featrows">
    <div class="featrow">${ic("key-round")}<div><b>Require an unenroll code</b><small>Leave management on phones, and <span class="mono">opendirectory-agent unenroll</span> or <span class="mono">uninstall</span> on computers, need a one-time code you generate on the endpoint (⋯ › Generate unenroll code). Attempts without one are refused and logged as tamper events.</small></div>${sw("prot:code", P.code, `<span class="sr">Require an unenroll code</span>`)}</div></div>
    ${P.code ? callout("warn", "People can't remove the agent on their own any more", "Removing the Linux package or uninstalling the Windows .msi without a code leaves the agent running. When a device is returned or reassigned, generate a code for whoever removes it.") : `<p class="muted" style="font-size:12px;margin:10px 0 0">Off: anyone can leave management, but it's reported first (endpoint.unenroll) and the endpoint shows <b>Left management</b>.</p>`}
    <dl class="rows" style="margin-top:12px"><dt>Computers</dt><dd>Always protected: the agent service restarts on its own, puts back a deleted or edited service definition, turns a disabled service back on and reports each as a tamper event.</dd>
    <dt>Android</dt><dd>Uninstall protection when the person turns it on in the agent (Device Admin), or always on company phones set up as Device Owner, which also blocks factory reset.</dd></dl>`)}
  ${callout("info", "Where these show up", "Endpoints shows “Left management” and a Tamper chip. Each endpoint's Overview has a Protection card, the Overview lists them under Alerts, and all of it is in the Audit Log under Endpoint events.")}
  </div>`;
}
function unenrollCodeSheet(host) {
  sheet(`<header><h2>Unenroll code for ${host}</h2><p>Give it to the person removing the agent. It works once, only on ${host}, for 72 hours. It's shown only now; generating another one replaces it.</p></header>
  <div class="bd">${code("", "7KQM-2XPA-9DWE")}
  ${S.prot.code ? "" : callout("warn", "Codes aren't required right now", `Turn on <b>Require an unenroll code</b> in Settings › Endpoint protection for this to matter.`)}
  <p class="muted" style="font-size:12px;margin:10px 0 0">Recorded in the Audit Log. On ${host}: <span class="mono">${S.eos === "windows" ? "opendirectory-agent unenroll --code 7KQM-2XPA-9DWE" : "sudo opendirectory-agent unenroll --code 7KQM-2XPA-9DWE"}</span></p></div>
  <footer><button class="btn pri" data-close>Done</button></footer>`);
}

function endpointNotifPage() {
  const t = enT(S.en.sel), c = enCur(t), groups = [...new Set(EN_TYPES.map((x) => x.g))];
  const scope = allOrgs() ? "Defaults for every organization. Pick one in the organization switcher to override its text." : `Overrides for ${esc(orgOf(S.org).name)}. Anything not changed here uses the defaults.`;
  const list = groups.map((g) => `<div class="vh">${g}</div>${EN_TYPES.filter((x) => x.g === g).map((x) => `<button class="vbtn ${x.k === t.k ? "on" : ""}" data-act="en-pick" data-k="${x.k}"><span>${x.n}</span><span class="muted" style="font-size:11px;font-weight:400">${enEdited(x) ? `<b class="acc" title="Changed from the default">Edited</b> · ` : ""}${{ native: "Native", inapp: "Agent", both: "Both", prompt: "Prompt" }[enCur(x).del]}</span></button>`).join("")}`).join("")
    + `<div class="vh">Always shown</div>${EN_LOCKED.map(([, n]) => `<div class="vbtn" style="cursor:default;color:var(--ink-3)"><span>${n}</span>${ic("lock")}</div>`).join("")}`;
  const delOpts = t.del === "prompt"
    ? `<div class="callout info">${ic("info")}<div><b>Always a prompt</b>The user has to answer this one, so it shows as a dialog on top of other windows on every OS. You can change the text.</div></div>`
    : `<div class="endel">${["native", "inapp", "both"].map((v) => `<button class="opt2 optr ${c.del === v ? "on" : ""}" data-act="en-del" data-v="${v}">${ic(EN_DEL[v][1])}<span><b>${EN_DEL[v][0]}</b><small>${{ native: "Windows toast, macOS Notification Center, Linux desktop notification, Android notification.", inapp: "Listed in the Endpoint Agent's window with a badge on the tray icon. Nothing pops up.", both: "Pops up as a native notification and stays in the agent's list until read." }[v]}</small></span></button>`).join("")}</div>
      <p class="muted" style="font-size:12px;margin:8px 0 0">Hidden agents have no window, so In the agent is sent as a native notification there. Android has no agent window, so it always gets a native notification.</p>`;
  const vars = [...t.vars, ...EN_COMMON].map(([n]) => `<button class="pill" data-act="en-var" data-v="${n}" title="Insert at the cursor" style="border:0;cursor:pointer;font-family:var(--mono,monospace)">{{${n}}}</button>`).join(" ");
  const editor = t.gpo
    ? `${callout("info", "Set in Group Policy", "The managed-device notice is part of a GPO so each OU can have its own wording and acknowledgement rule.")}<div class="row" style="margin-top:12px"><a class="btn" href="#gpos">Open Group Policy</a></div><div style="margin-top:14px">${enPreview(t)}</div>`
    : `<label class="f"><span>Title</span><input class="in" data-en="title" value="${esc(c.title)}" maxlength="120"></label>
      <label class="f" style="margin-top:10px"><span>Message</span><textarea class="in" data-en="body" rows="4" maxlength="500">${esc(c.body)}</textarea><small><span id="en-count">${c.body.length}</span> / 500 characters. Native notifications on Windows and Android cut long text, so keep the key part first.</small></label>
      <p class="codelbl" style="margin:12px 0 6px">Variables</p><div class="chips">${vars}</div>
      <p class="codelbl" style="margin:16px 0 6px">Delivery</p>${delOpts}
      <div class="row" style="margin-top:14px;justify-content:space-between;flex-wrap:wrap;gap:8px"><div class="row" style="gap:6px"><button class="btn sm" data-act="en-test">${ic("send")}Send a test to an endpoint</button>${enEdited(t) ? `<button class="btn sm ghost" data-act="en-reset">Reset to default</button>` : ""}</div><button class="btn sm pri" data-act="en-save">Save</button></div>`;
  return settingsTabs() + `<div class="grid2" style="grid-template-columns:240px minmax(0,1fr);gap:16px;align-items:start">
  <section class="card"><div class="bd"><div class="tkviews">${list}</div></div></section>
  <div class="stack">
  ${card(`${ic("bell")}${t.n}`, editor, { sub: `${esc(t.d)} Shown when the endpoint's agent notifications are ${t.lv === "essential" ? "All or Essential only" : "All"}.` })}
  ${card(`${ic("eye")}Preview`, `<div class="tabs" style="margin:0 0 4px">${EN_OS.map(([v, l]) => `<button class="${S.en.os === v ? "on" : ""}" data-act="en-os" data-v="${v}">${l}</button>`).join("")}</div><div id="en-prev">${enPreview(t)}</div>`, { sub: "With sample values. A variable shown in red isn't known for this notification." })}
  <p class="muted" style="font-size:12px;margin:0">${scope} Changes reach endpoints at their next check-in and are recorded in the Audit Log. How many notifications each endpoint shows (All, Essential only, Off) is still set per endpoint or in Group Policy. The IT is connected bar, the camera and microphone indicator and blackout messages always show and can't be changed here.</p>
  </div></div>`;
}
const enSet = (k, v) => { const t = enT(S.en.sel); S.en.edits[t.k] = { ...(S.en.edits[t.k] || {}), [k]: v }; };
FEAT_ACTS["en-pick"] = (d) => { S.en.sel = d.k; render(); };
FEAT_ACTS["en-os"] = (d) => { S.en.os = d.v; render(); };
FEAT_ACTS["en-del"] = (d) => { enSet("del", d.v); render(); };
FEAT_ACTS["en-reset"] = () => { delete S.en.edits[S.en.sel]; render(); toast("Back to the default text and delivery"); };
FEAT_ACTS["en-save"] = () => { const t = enT(S.en.sel); toast(`${t.n} saved. Endpoints pick it up at their next check-in. Recorded in the Audit Log.`); };
FEAT_ACTS["en-test"] = () => { const t = enT(S.en.sel); sheet(`<header><h2>Send a test</h2><p>Shows “${esc(t.n)}” with sample values. It's marked as a test and isn't counted anywhere.</p></header><div class="bd"><label class="f"><span>Endpoint</span><select class="in"><option>LT-AVERY-01 (Windows 11 · Avery Chen signed in)</option><option>AVERY-MBP (macOS 15)</option><option>DEV-KUBUNTU-02 (Kubuntu 24.04)</option><option>Pixel 8 · Marco Ruiz (Android)</option></select></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="en-test-go">Send test</button></footer>`); };
FEAT_ACTS["en-test-go"] = () => { closeSheet(); toast("Test sent. It shows on LT-AVERY-01 within a few seconds."); };
FEAT_ACTS["en-var"] = (d) => {
  const f = $(`[data-en="${S.en.field}"]`); if (!f) return;
  const s = f.selectionStart ?? f.value.length, e2 = f.selectionEnd ?? s, ins = `{{${d.v}}}`;
  f.value = f.value.slice(0, s) + ins + f.value.slice(e2); enSet(S.en.field, f.value); f.focus(); f.setSelectionRange(s + ins.length, s + ins.length); enRefresh();
};
function enRefresh() { const p = $("#en-prev"), t = enT(S.en.sel); if (p) { p.innerHTML = enPreview(t); icons(); } const n = $("#en-count"); if (n) n.textContent = enCur(t).body.length; }

/* ---------- replication & failover ---------- */
// ~100 replicas so the lists show how the page scales. Problems sort first.
const SITES = ["Branch", "Store", "Warehouse", "Clinic", "Campus", "Cloud"];
const REPLS = (() => {
  const out = [];
  for (let n = 1; n <= 100; n++) {
    const site = SITES[n % SITES.length], nn = String(n).padStart(3, "0");
    const st = n === 17 ? "off" : n === 2 || n === 58 ? "behind" : "ok";
    out.push({ n: `od-replica-${site.toLowerCase()}-${nn}`, site, addr: site === "Cloud" ? `https://od${n}.contoso.example` : `https://10.${20 + (n % 60)}.${Math.floor(n / 60)}.5:8443`,
      last: st === "off" ? "3 h ago" : st === "behind" ? `${2 + (n % 5)} min ago` : `${5 + (n * 7) % 55} s ago`, ver: st === "behind" ? "0.16.2" : "0.17.0", st });
  }
  return out;
})();
const REPL_ORDER = { off: 0, behind: 1, ok: 2 };
const replSorted = () => [...REPLS].sort((a, b) => REPL_ORDER[a.st] - REPL_ORDER[b.st] || a.n.localeCompare(b.n));
const replPill = (st) => st === "ok" ? `<span class="pill good">Online</span>` : st === "behind" ? `<span class="pill warn">Behind</span>` : `<span class="pill bad">Offline</span>`;
const replRow = (r) => `<tr><td><b style="font-weight:500">${r.n}</b></td><td class="muted">${r.site}</td><td class="mono muted" style="font-size:12px">${r.addr}</td><td class="muted">${r.last}</td><td class="${r.ver !== "0.17.0" ? "warn" : "muted"}">${r.ver}</td><td>${replPill(r.st)}</td><td class="num" style="white-space:nowrap"><button class="btn sm" data-act="repl-promote" data-n="${r.n}" data-l="${r.last}">Promote</button> <button class="btn sm ghost" data-act="toast-mock">Remove</button></td></tr>`;
const REPL_HEAD = `<thead><tr><th>Name</th><th>Site</th><th>Address</th><th>Last sync</th><th>Version</th><th>Status</th><th></th></tr></thead>`;
function replPage() {
  const bad = REPLS.filter((r) => r.st !== "ok"), online = REPLS.filter((r) => r.st !== "off").length;
  return `<div class="ph"><div><h1>Replication &amp; Failover</h1><p>Replica servers copy the whole directory from the primary every 60 seconds and serve agents, sign-in, DNS, RADIUS and LDAP from that copy, read-only. If the primary is lost, promote a replica. Agents know every server and fail over on their own.</p></div><div class="row"><button class="btn" data-act="repl-sync">${ic("refresh-cw")}Sync now</button><button class="btn pri" data-act="repl-add">${ic("plus")}Add a replica</button></div></div>
  <div class="grid3" style="margin-bottom:18px">
    <div class="card stat"><div class="k">This server</div><div class="v">Primary</div><div class="s">od-primary · accepts changes · epoch 3</div></div>
    <div class="card stat"><div class="k">Replicas online</div><div class="v">${online} of ${REPLS.length}</div><div class="s">${bad.length} need attention</div></div>
    <div class="card stat"><div class="k">Agents that can fail over</div><div class="v">229 of 231</div><div class="s">2 haven't checked in since the last replica was added</div></div></div>
  <div class="stack">
  ${card(`Replica servers <span class="muted" style="font-weight:400" data-tcount>${REPLS.length}</span>`, `<table class="t">${REPL_HEAD}<tbody data-limit="5">${replSorted().map(replRow).join("")}</tbody></table>`, { flush: true, sub: "Servers that are offline or behind are listed first.", act: `<div class="row">${sbox("Search replicas")}<button class="btn sm" data-go="replicas">Full list</button></div>` })}
  ${callout("warn", `${bad.length} replicas need attention`, `od-replica-${REPLS[16].site.toLowerCase()}-017 hasn't synced for 3 hours, and 2 run 0.16.2 and are a few minutes behind. They keep serving their last copy. <button class="link" data-go="replicas">Open the full list</button>`)}
  <div class="grid2" style="align-items:start">
  ${card("How failover works", `<ol style="margin:0;padding-left:18px;display:grid;gap:8px;font-size:13px"><li>Every agent knows the address of every server. If the primary doesn't answer, it uses a replica within a minute, so policies, LAPS and remote access keep working.</li><li>Replicas are read-only. Sign-in, DNS, RADIUS and LDAP work as usual; changes in the Admin Center have to wait for the primary.</li><li>If the primary is gone for good, promote a replica. The epoch goes up, agents switch to the new primary, and if the old one comes back it sees it was replaced and stops accepting changes.</li></ol>`)}
  ${card("Recent replication events", `<table class="t dense"><tbody>${[["10:51", "od-replica-branch-006 copied the directory", "1.4 MB · 0.6 s"], ["10:47", "od-replica-store-002 missed 3 syncs", "connection timed out"], ["07:52", "od-replica-store-017 went offline", "no answer for 3 hours"], ["Yesterday 14:02", "od-replica-cloud-100 joined", "added by Jordan Smith"], ["4 Dec 09:10", "Epoch 2 → 3", "od-primary rebuilt after a disk failure; promoted from od-replica-branch-006's copy"]].map(([w, a, b]) => `<tr><td class="muted" style="white-space:nowrap">${w}</td><td>${a}<div class="muted" style="font-size:11.5px">${b}</div></td></tr>`).join("")}</tbody></table>`, { flush: true })}</div></div>`;
}
function replicasPage() {
  const f = S.rf, list = replSorted().filter((r) => f === "all" || (f === "attn" ? r.st !== "ok" : r.st === "ok"));
  const n = (k) => REPLS.filter((r) => k === "attn" ? r.st !== "ok" : r.st === "ok").length;
  return `<div style="margin-bottom:6px"><a class="acc" href="#replication" style="font-size:13px">‹ Replication &amp; Failover</a></div>
  <div class="ph"><div><h1>Replica servers</h1><p>${REPLS.length} replicas across ${SITES.length} kinds of site. Servers that are offline or behind are listed first.</p></div><div class="row"><button class="btn" data-act="toast-mock">${ic("download")}Export CSV</button><button class="btn pri" data-act="repl-add">${ic("plus")}Add a replica</button></div></div>
  <section class="card"><div class="mbar" style="padding-top:14px"><div class="seg2">${[["all", `All ${REPLS.length}`], ["attn", `Needs attention ${n("attn")}`], ["ok", `Online ${n("ok")}`]].map(([k, l]) => `<button class="${f === k ? "on" : ""}" data-act="rf" data-f="${k}">${l}</button>`).join("")}</div>${sbox("Search name, site, address or version")}<span class="muted" style="font-size:12px"><span data-tcount>${list.length}</span> shown</span></div>
  <table class="t sticky">${REPL_HEAD}<tbody data-limit="1000">${list.map(replRow).join("")}</tbody></table></section>`;
}

/* ---------- backups ---------- */
function backupsPage() {
  const head = `<div class="ph"><div><h1>Backup &amp; Restore</h1><p>The whole configuration (directory, GPOs, scripts, keys and certificate) in one compressed, encrypted file, on a schedule, to each destination you choose.</p></div><div class="row"><button class="btn" data-act="bk-now">${ic("download")}Back up now</button><button class="btn pri" data-act="plan">${ic("plus")}New backup plan</button></div></div>`;
  if (S.state === "loading") return head + loading();
  if (S.state === "error") return head + errorBox("backup plans");
  if (S.state === "empty") return head + card(`${ic("database-backup")}Backup plans`, `<div class="empty"><div class="ei">${ic("database-backup")}</div><h4>No backup plans yet</h4><p>A plan backs up on a schedule to a folder, another Management Server, S3 or S3-compatible storage, Google Drive, OneDrive, Dropbox, WebDAV, SFTP, FTPS, SMB, NFS or any HTTPS endpoint, and removes old backups for you.</p><button class="btn pri" data-act="plan">${ic("plus")}New backup plan</button></div>`);
  const plans = S.plans.map((p) => card(`${ic(p.icon)}${esc(p.name)}`, `<dl class="rows" style="font-size:12px"><dt>Destination</dt><dd>${esc(p.dest)}<div class="muted mono" style="font-size:11px;overflow-wrap:anywhere">${esc(p.host)}</div></dd><dt>Schedule</dt><dd>${p.sched} · skips if nothing changed</dd><dt>Keep</dt><dd>${p.keep}</dd>
    <dt>Last backup</dt><dd>${p.lastOk ? `<span class="good">✓ ${p.last}</span> · ${p.size}` : `<span class="bad">✕ ${p.last} failed</span><div class="warn">${p.retry}</div>`}</dd><dt>Next</dt><dd>${p.next}</dd></dl>
    <div class="row" style="margin-top:12px"><button class="btn sm" data-run="${p.id}">${ic("play")}Run now</button><button class="btn sm" data-ptest="${p.id}">Test connection</button><button class="btn sm" data-restore="${p.id}">${ic("rotate-ccw")}Restore</button></div>`,
    { act: `<button class="btn sm ghost" data-act="plan">Edit</button>` })).join("");
  const hist = S.history.map(([w, p, t, r, s, d]) => `<tr><td class="muted" style="white-space:nowrap">${w}</td><td>${p}</td><td class="${t}">${r}</td><td class="num">${s}</td><td class="num muted">${d}</td></tr>`).join("");
  return head + `<div class="grid3" style="margin-bottom:18px">
    <div class="card stat"><div class="k">Last successful backup</div><div class="v">3 h ago</div><div class="s">Nightly to the NAS · 48.2 MB</div></div>
    <div class="card stat"><div class="k">Next backup</div><div class="v">12:00</div><div class="s">Offsite to Backblaze B2</div></div>
    <div class="card stat"><div class="k">Needs attention</div><div class="v warn">1</div><div class="s">B2 failed at 06:00, retrying</div></div></div>
    <div class="grid3">${plans}</div>
    <div style="height:18px"></div>
    ${card(`${ic("history")}History`, `<table class="t"><thead><tr><th>When</th><th>Plan</th><th>Result</th><th class="num">Size</th><th class="num">Took</th></tr></thead><tbody>${hist}</tbody></table>`, { flush: true, act: `<div class="row">${sbox("Search history")}<button class="btn sm" data-restore="0">${ic("upload")}Restore from a file</button></div>` })}`;
}
function planSheet() {
  const P = [["folder", "Local folder"], ["server", "Another Management Server"], ["cloud", "Amazon S3"], ["cloud", "Backblaze B2"], ["cloud", "Cloudflare R2"], ["cloud", "MinIO"], ["cloud", "Wasabi"], ["hard-drive", "Google Drive"], ["hard-drive", "OneDrive"], ["hard-drive", "Dropbox"], ["globe", "WebDAV / Nextcloud"], ["terminal", "SFTP"], ["terminal", "FTPS"], ["network", "SMB share"], ["network", "NFS export"], ["send", "HTTPS PUT or POST"], ["plug", "Custom host and port"]];
  sheet(`<header><h2>New backup plan</h2><p>One schedule per destination. Pick a preset, then test it.</p></header><div class="bd">
  <div class="preset">${P.map(([i, l], k) => `<button class="${k === 3 ? "on" : ""}" data-preset>${ic(i)}${l}</button>`).join("")}</div>
  <div class="grid2" style="margin-top:16px;gap:12px">
    <label class="f"><span>Name</span><input class="in" value="Offsite to Backblaze B2"></label>
    <label class="f"><span>Endpoint</span><input class="in mono" value="https://s3.us-west-004.backblazeb2.com"></label>
    <label class="f"><span>Bucket and folder</span><input class="in mono" value="contoso-od/backups"></label>
    <label class="f"><span>Region</span><input class="in mono" value="us-west-004"></label>
    <label class="f"><span>Key ID</span><input class="in mono" value="004a1f…e2" ></label>
    <label class="f"><span>Application key</span><input class="in" type="password" value="xxxxxxxxxxxx"><small>Stored encrypted on the Management Server.</small></label>
  </div>
  <div class="row" style="margin-top:10px"><button class="btn sm" data-act="ptest">Test connection</button><span id="ptres" class="muted"></span></div>
  <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
  <div class="grid2" style="gap:12px">
    <label class="f"><span>Schedule</span><select class="in"><option>Every N minutes, hours or days</option><option>Every day at a time</option><option>Every week on a day</option><option>Every month on a day</option><option>Cron expression (advanced)</option><option>Whenever the directory changes</option></select></label>
    <div class="row" style="align-items:flex-end;flex-wrap:nowrap"><label class="f" style="flex:1"><span>Every</span><input class="in" type="number" value="6"></label><label class="f" style="flex:1"><span>Unit</span><select class="in"><option>Hours</option><option>Minutes</option><option>Days</option><option>Weeks</option><option>Months</option></select></label></div>
    <label class="f"><span>Keep</span><select class="in"><option>Daily, weekly and monthly copies</option><option>The newest N backups</option></select></label>
    <div class="row" style="flex-wrap:nowrap"><label class="f"><span>Daily</span><input class="in" type="number" value="7"></label><label class="f"><span>Weekly</span><input class="in" type="number" value="4"></label><label class="f"><span>Monthly</span><input class="in" type="number" value="6"></label></div>
  </div>
  <div style="margin-top:12px">${sw("skip", true, "Skip the backup if nothing changed since the last one")}</div>
  <div style="margin-top:8px">${sw("enc", true, "<b>Encrypt backups</b> (recommended) · XChaCha20-Poly1305, key from your passphrase with Argon2id")}</div>
  <div class="grid2" style="margin-top:12px;gap:12px">${pwFields("bk").replace("Password", "Passphrase")}</div>
  <p class="muted" style="font-size:12px">Compressed with zstd. Caches and anything the server can rebuild are left out. Failed runs retry with backoff, and you get an alert if one keeps failing.</p>
  </div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="plan-save">Save plan</button></footer>`, true);
}
function restoreSheet(step = 1) {
  if (step === 1) return sheet(`<header><h2>Restore</h2><p>Pick a backup. It's checked before anything changes.</p></header><div class="bd">
    <label class="f"><span>Backup</span><select class="in"><option>Nightly to the NAS · today 02:00 · 48.2 MB</option><option>Nightly to the NAS · yesterday 02:00 · 48.0 MB</option><option>Weekly to Nextcloud · Sunday 03:30 · 47.9 MB</option></select></label>
    <label class="f" style="margin-top:12px"><span>Passphrase</span><input class="in" type="password" placeholder="Leave blank to use the plan's passphrase"></label></div>
    <footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="rs-2">Check backup</button></footer>`, true);
  if (step === 2) return sheet(`<header><h2>Restore</h2><p>Nightly to the NAS · today 02:00</p></header><div class="bd">
    ${callout("good", "This backup is intact", "Checksum matches, and it decrypts with the passphrase.")}
    <dl class="rows" style="margin-top:12px;font-size:12px"><dt>Format</dt><dd>OpenDirectory backup v3 (reads v1 and v2 too)</dd><dt>Encryption</dt><dd>XChaCha20-Poly1305 · key ID 9f3c-21ab</dd><dt>Made by</dt><dd>Management Server 0.17.0 on DC01</dd><dt>Contents</dt><dd>214 users, 37 security groups, 12 OUs, 18 GPOs, 52 scripts, certificate and keys</dd></dl>
    <div class="row" style="margin-top:12px"><button class="btn" data-act="rs-3">${ic("flask-conical")}Dry run</button><span class="muted" style="font-size:12px">Shows what would change, and changes nothing.</span></div></div>
    <footer><button class="btn" data-close>Cancel</button><button class="btn dngf" data-act="rs-go">Restore…</button></footer>`, true);
  if (step === 3) return sheet(`<header><h2>Dry run result</h2><p>Nothing was changed. This is what restoring would do.</p></header><div class="bd">
    <table class="t"><tbody><tr><td>Users</td><td class="num">3 changed · 1 added back · 2 removed</td></tr><tr><td>Security groups</td><td class="num">1 membership change</td></tr><tr><td>GPOs</td><td class="num">“Screen lock 10 min” goes back to version 4</td></tr><tr><td>Scripts</td><td class="num">No change</td></tr><tr><td>Enrolled endpoints</td><td class="num">Kept; 2 enrolled since then must re-enroll</td></tr></tbody></table>
    ${callout("info", "", "A safety backup of the current state is taken first, so you can undo the restore.")}</div>
    <footer><button class="btn" data-close>Close</button><button class="btn dngf" data-act="rs-go">Restore…</button></footer>`, true);
  return sheet(`<header><h2>Replace the current directory?</h2><p>Everything changed since today at 02:00 is replaced by the backup. A safety backup is taken first.</p></header><div class="bd"><label class="f"><span>Type corp.contoso.example to confirm</span><input class="in" placeholder="corp.contoso.example"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn dngf" data-act="rs-done">Restore</button></footer>`);
}

/* ---------- mobile app ---------- */
function phoneLock() {
  const p = S.phone, max = p.mode === "pin" ? 12 : 64, n = p.entry.length;
  const status = p.wait ? `<p class="cap warn">5 wrong tries. Try again in ${p.wait} s</p>` : p.tries ? `<p class="cap warn">Wrong ${p.mode === "pin" ? "PIN" : "password"}. ${p.tries >= 7 ? `${10 - p.tries} tries before OpenDirectory erases its data on this phone` : `${5 - p.tries} tries left before a 30-second wait`}</p>` : `<p class="cap">${n} / ${max} ${p.mode === "pin" ? "digits" : "characters"}${n < (p.mode === "pin" ? 4 : 12) ? ` · ${(p.mode === "pin" ? 4 : 12) - n} more` : ""}</p>`;
  return `<div class="body" style="padding-top:30px;text-align:center">${myIcon(56)}
    <div style="font-size:17px;font-weight:600;margin-top:10px">Enter your ${p.mode === "pin" ? "PIN" : "password"}</div><div class="cap">OpenDirectory is locked</div>
    ${p.mode === "pin" ? `<div class="dots">${Array.from({ length: Math.max(6, n) }, (_, i) => `<i class="${i < n ? "f" : ""}"></i>`).join("")}</div>${status}
      <div class="pad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "bio", "0", "del"].map((k) => k === "bio" ? `<button class="blank" data-pk="bio" aria-label="Fingerprint">${ic("fingerprint", 'style="width:26px;height:26px"')}</button>` : k === "del" ? `<button class="blank" data-pk="del" aria-label="Delete">${ic("delete", 'style="width:24px;height:24px"')}</button>` : `<button data-pk="${k}" ${p.wait ? "disabled" : ""}>${k}</button>`).join("")}</div>`
      : `<div style="margin:18px 6px 6px"><input class="in" type="password" id="ppw" style="height:40px;font-size:16px" placeholder="Password"></div>${status}<button class="btn pri" style="width:90%;justify-content:center;height:36px;margin-top:8px" data-pk="ok">Unlock</button>`}
    <div style="margin-top:12px"><button class="link" data-pmode>${p.mode === "pin" ? "Unlock with password" : "Unlock with PIN"}</button></div>
    <p class="cap" style="margin-top:6px">Mockup: 2580 unlocks. Other PINs count as wrong.</p></div>`;
}
function phoneLink() {
  const p = S.phone, t = p.linkTab;
  let b = "";
  if (t === "nearby") b = p.found === "match" ? `<p style="font-size:13px">Linking to <b>DC01 · corp.contoso.example</b>. Make sure the Admin Center shows the same code:</p><div class="match" style="font-size:26px">482 913</div><p class="cap">Waiting for an admin to choose Connect…</p><button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-ph="linked">Mockup: admin approved</button>`
    : `<p class="cap" style="text-align:left">Servers on this network</p><div class="lst">${[["DC01 · corp.contoso.example", "192.168.1.20 · v0.17.0"], ["LAB-DC · lab.contoso.example", "192.168.1.31 · v0.16.0"]].map(([a, b2]) => `<div data-ph="match">${ic("server")}<div style="flex:1"><div style="font-weight:500">${a}</div><div class="cap" style="text-align:left">${b2}</div></div>${ic("chevron-right")}</div>`).join("")}</div><p class="cap" style="margin-top:10px">Only private-network addresses are listed.</p>`;
  if (t === "qr") b = `<div style="aspect-ratio:1;border-radius:14px;background:#000;display:grid;place-items:center;color:#fff;position:relative">${ic("scan-line", 'style="width:70px;height:70px;opacity:.6"')}<span style="position:absolute;bottom:10px;font-size:11px;opacity:.8">Point at the QR code in the Admin Center</span></div><p class="cap" style="margin-top:8px">Camera permission is asked only now.</p>`;
  if (t === "type") b = `<label class="f"><span>Address</span><input class="in" placeholder="https://192.168.1.20:8443" style="height:38px"></label><label class="f" style="margin-top:8px"><span>Pairing code</span><input class="in mono" placeholder="QX7-4MD-92K" style="height:38px"></label><label class="f" style="margin-top:8px"><span>Certificate fingerprint (optional)</span><input class="in mono" placeholder="4F9A 61D2 …" style="height:38px"></label><button class="btn pri" style="width:100%;justify-content:center;height:36px;margin-top:12px" data-ph="linked">Link</button>`;
  return `<div class="ttl">Link a server</div><div class="body"><div class="tabs" style="display:flex">${[["nearby", "Find nearby"], ["qr", "Scan QR"], ["type", "Type it in"]].map(([k, l]) => `<button style="flex:1" class="${t === k ? "on" : ""}" data-ptab="${k}">${l}</button>`).join("")}</div>${b}</div>`;
}
function phoneServers() {
  return `<div class="ttl">Servers</div><div class="body"><div class="lst">
    <div>${ic("server")}<div style="flex:1"><div style="font-weight:500">DC01 · corp.contoso.example</div><div class="cap" style="text-align:left">LAN · last synced just now</div></div><span class="pill good">Online</span></div>
    <div>${ic("server")}<div style="flex:1"><div style="font-weight:500">LAB-DC · lab.contoso.example</div><div class="cap" style="text-align:left">Tailscale · 2 queued changes</div></div><span class="pill warn">Queued</span></div></div>
    <p class="cap" style="text-align:left;margin:8px 4px">Queued · sends when you're back online</p>
    <div class="lst" style="margin-top:14px"><div data-ph="cert">${ic("triangle-alert")}<div style="flex:1">Mockup: certificate changed</div></div><div data-ph="link">${ic("plus")}<div style="flex:1" class="acc">Link a server</div></div></div>
    <p class="cap" style="text-align:left;margin:16px 4px 6px">App lock</p><div class="lst"><div>${ic("lock")}<div style="flex:1">Unlock with</div><span class="muted">PIN</span></div><div>${ic("fingerprint")}<div style="flex:1">Fingerprint unlock</div>${sw("x1", true, "")}</div><div>${ic("timer")}<div style="flex:1">Lock after</div><span class="muted">1 minute in background</span></div><div>${ic("trash-2")}<div style="flex:1">Erase app data after 10 wrong tries</div>${sw("x2", false, "")}</div></div></div>`;
}
function phoneCert() {
  return `<div class="ttl">Can't connect</div><div class="body">${callout("bad", "DC01's certificate changed", "The server now presents a different certificate than the one this phone linked with. This can happen after a reinstall, or it can mean someone is intercepting the connection. OpenDirectory stopped and sent nothing.")}
    <dl class="rows" style="font-size:11px;margin:12px 2px"><dt>Linked</dt><dd class="mono">4F:9A:…:C1:07</dd><dt>Now</dt><dd class="mono bad">B2:10:…:9E:44</dd></dl>
    <button class="btn pri" style="width:100%;justify-content:center;height:36px" data-ph="link">Re-link this server</button><button class="btn" style="width:100%;justify-content:center;height:36px;margin-top:8px" data-ph="servers">Not now</button></div>`;
}
function mobilePage() {
  const p = S.phone;
  const scr = p.screen === "lock" ? phoneLock() : p.screen === "link" ? phoneLink() : p.screen === "cert" ? phoneCert() : phoneServers();
  const nav = p.screen === "lock" ? "" : `<div style="display:flex;justify-content:space-around;padding:8px 0 14px;border-top:1px solid var(--line);background:var(--panel);font-size:10px" class="muted">${[["layout-dashboard", "Overview"], ["monitor", "Endpoints"], ["bell", "Alerts"], ["settings", "Settings", "servers"]].map(([i, l, r]) => `<span style="display:grid;justify-items:center;gap:2px;${r ? "color:var(--accent)" : ""}" ${r ? `data-ph="${r}"` : ""}>${ic(i)}${l}</span>`).join("")}</div>`;
  return `<div class="ph"><div><h1>Mobile app (Android and iOS)</h1><p>The OpenDirectory phone app: app lock with PIN or password, linking to a Management Server, and what happens when a server's certificate changes. Native Material 3 and SwiftUI in the real app; drawn generically here.</p></div></div>
  <div class="phones"><div><div class="phone"><div class="scr"><div class="bar"><span>9:41</span><span>${ic("wifi", 'style="width:13px;height:13px"')}</span></div>${scr}${nav}</div></div>
  <div class="phone-caption">${{ lock: "App lock", link: "Link a server", servers: "Settings → Servers", cert: "Certificate changed" }[p.screen]}</div></div>
  <div style="flex:1;min-width:260px;max-width:420px" class="stack">${card("Try these", `<ol class="ink2" style="margin:0;padding-left:18px;line-height:1.9"><li>Type a wrong PIN 5 times to see the countdown, then 2580</li><li>Switch to <b>Unlock with password</b> and watch the character counter</li><li>In Settings → Servers, tap <b>Link a server → Find nearby</b>, pick DC01 and compare the match code with <a class="acc" href="#linked-devices">Linked devices</a></li><li>Tap <b>Mockup: certificate changed</b> to see the pinned-certificate stop</li></ol>`)}
  ${card("Jump to", `<div class="row">${[["lock", "App lock"], ["servers", "Servers"], ["link", "Link a server"], ["cert", "Certificate changed"]].map(([k, l]) => `<button class="btn sm" data-ph="${k}">${l}</button>`).join("")}</div>`)}</div></div>`;
}

/* ================= Directory: users, security groups, OUs, recycle bin =================
 * A working directory you can change: create, edit, move, delete and restore.
 * Everything lives in S.dir for this browser tab and resets on reload.
 */
const DOMAIN = "corp.contoso.example";
let dirSeq = 100;
const did = (p) => p + ++dirSeq;
function dirInit() {
  if (S.dir) return S.dir;
  const ous = [
    { id: "root", name: DOMAIN, parent: null, desc: "The domain", prot: true, gpos: ["Baseline Security"], block: false },
    { id: "ou-staff", name: "Staff", parent: "root", desc: "Everyone who isn't IT", prot: true, gpos: ["Staff Defaults"], block: false },
    { id: "ou-ship", name: "Shipping", parent: "ou-staff", desc: "Shipping and warehouse", prot: false, gpos: [], block: false },
    { id: "ou-sales", name: "Sales", parent: "ou-staff", desc: "", prot: false, gpos: [], block: false },
    { id: "ou-eng", name: "Engineering", parent: "ou-staff", desc: "", prot: false, gpos: [], block: false },
    { id: "ou-office", name: "Office", parent: "ou-staff", desc: "Finance, marketing, design", prot: false, gpos: [], block: false },
    { id: "ou-lap", name: "Laptops", parent: "ou-staff", desc: "Company laptops", prot: false, gpos: ["Laptop Encryption"], block: false },
    { id: "ou-desk", name: "Desktops", parent: "ou-staff", desc: "", prot: false, gpos: ["Office Network"], block: false },
    { id: "ou-it", name: "IT", parent: "root", desc: "IT staff and their admin accounts", prot: true, gpos: [], block: false },
    { id: "ou-srv", name: "Servers", parent: "root", desc: "", prot: true, gpos: ["Server Hardening"], block: true },
    { id: "ou-kiosk", name: "Kiosks", parent: "root", desc: "Shared front-desk and shipping kiosks", prot: false, gpos: ["Kiosk Lockdown"], block: false },
    { id: "ou-grp", name: "Groups", parent: "root", desc: "Security and distribution groups", prot: false, gpos: [], block: false },
    { id: "ou-dis", name: "Disabled", parent: "root", desc: "Leavers, kept for 90 days", prot: false, gpos: [], block: false },
  ];
  const ouFor = { Shipping: "ou-ship", Sales: "ou-sales", Engineering: "ou-eng", IT: "ou-it" };
  const titles = { Shipping: "Shipping Coordinator", Sales: "Account Executive", Finance: "Accountant", Marketing: "Marketing Manager", Engineering: "Software Engineer", Design: "Design Intern", IT: "Systems Administrator" };
  const users = USERS.map((u, i) => { const [first, ...rest] = u[0].split(" "); return { id: "u" + i, first, last: rest.join(" "), name: u[0], sam: u[1], dept: u[2], title: titles[u[2]] || "", ou: u[4] === "Disabled" ? "ou-dis" : ouFor[u[2]] || "ou-office", status: u[4], seen: u[5], mustChange: u[4] === "Password expired" }; });
  const U = (sam) => ({ k: "u", id: users.find((x) => x.sam === sam).id });
  const groups = [
    { id: "g1", name: "Domain Admins", desc: "Full control of the directory", scope: "Global", type: "Security", ou: "ou-grp", prot: true, members: [U("jsmith")] },
    { id: "g2", name: "Help Desk", desc: "Tier 1 technicians", scope: "Global", type: "Security", ou: "ou-grp", members: [U("rpark")] },
    { id: "g3", name: "Staff", desc: "Everyone in the Staff OU", scope: "Global", type: "Security", ou: "ou-grp", members: users.filter((x) => x.ou !== "ou-it" && x.ou !== "ou-dis").map((x) => ({ k: "u", id: x.id })) },
    { id: "g4", name: "Shipping", desc: "Shipping and warehouse", scope: "Global", type: "Security", ou: "ou-grp", members: [U("achen")] },
    { id: "g5", name: "Engineering", desc: "", scope: "Global", type: "Security", ou: "ou-grp", members: [U("enovak"), U("flund")] },
    { id: "g6", name: "Finance Share", desc: "Read and write on \\\\SRV-FILE01\\Finance", scope: "Domain local", type: "Security", ou: "ou-grp", members: [U("cokafor"), { k: "g", id: "g7" }] },
    { id: "g7", name: "Executives", desc: "Leadership", scope: "Global", type: "Security", ou: "ou-grp", members: [U("dweiss")] },
    { id: "g8", name: "All staff (email)", desc: "Mailing list, not for permissions", scope: "Universal", type: "Distribution", ou: "ou-grp", members: [{ k: "g", id: "g3" }, { k: "g", id: "g2" }] },
  ];
  const comps = [["LT-AVERY-01", "ou-lap", "Windows 11"], ["LT-DANA-03", "ou-lap", "Windows 11"], ["AVERY-MBP", "ou-lap", "macOS 15"], ["DT-LAB-07", "ou-desk", "Windows 11"], ["SRV-FILE01", "ou-srv", "Windows Server 2025"], ["od-primary", "ou-srv", "Ubuntu 24.04"], ["DT-FRONTDESK", "ou-kiosk", "Windows 11"]].map(([name, ou, os], i) => ({ id: "c" + i, name, ou, os }));
  const recycle = [
    { kind: "user", obj: { id: "u-mc", first: "Mason", last: "Clark", name: "Mason Clark", sam: "mclark", dept: "Sales", title: "Account Executive", ou: "ou-sales", status: "Disabled", seen: "Nov", mustChange: false }, from: "ou-sales", by: "Jordan Smith", when: "3 Dec", groups: ["g3"] },
    { kind: "group", obj: { id: "g-tc", name: "Temp Contractors", desc: "Summer contractors", scope: "Global", type: "Security", ou: "ou-grp", members: [] }, from: "ou-grp", by: "Jordan Smith", when: "28 Nov" },
  ];
  S.dir = { ous, users, groups, comps, recycle, ouSel: "ou-staff", ufilt: "all", gTab: "members" };
  return S.dir;
}
const D = () => dirInit();
const ouById = (id) => D().ous.find((o) => o.id === id);
const ouPath = (id) => { const p = []; let o = ouById(id); while (o && o.parent) { p.unshift(o.name); o = ouById(o.parent); } return p.length ? p.join("/") : DOMAIN; };
const ouKids = (id) => D().ous.filter((o) => o.parent === id).sort((a, b) => a.name.localeCompare(b.name));
const ouDesc = (id) => { const out = []; ouKids(id).forEach((k) => out.push(k.id, ...ouDesc(k.id))); return out; };
const inOu = (id) => ({ users: D().users.filter((u) => u.ou === id), groups: D().groups.filter((g) => g.ou === id), comps: D().comps.filter((c) => c.ou === id), ous: ouKids(id) });
const ouCount = (id) => { const x = inOu(id); return x.users.length + x.groups.length + x.comps.length + x.ous.length; };
const memberName = (m) => m.k === "u" ? (D().users.find((u) => u.id === m.id) || {}).name : (D().groups.find((g) => g.id === m.id) || {}).name;
// Members whose object is in the Recycle Bin (inside a deleted OU) are hidden until it's restored.
const live = (g) => g.members.filter((m) => memberName(m));
const groupsOf = (k, id) => D().groups.filter((g) => g.members.some((m) => m.k === k && m.id === id));
const userPill = (s) => s === "Active" ? `<span class="pill good">Active</span>` : s === "Disabled" ? `<span class="pill">Disabled</span>` : `<span class="pill ${s === "Locked out" ? "bad" : "warn"}">${s}</span>`;
const ouOptions = (sel, skip = []) => D().ous.filter((o) => !skip.includes(o.id)).map((o) => [o.id, ouPath(o.id)]).sort((a, b) => a[1].localeCompare(b[1])).map(([id, p]) => `<option value="${id}" ${id === sel ? "selected" : ""}>${esc(p)}</option>`).join("");
const isTech = () => limited();
const dirMenu = (key, items) => `<span class="split"><button class="btn sm ghost iconb" data-act="d-menu" data-k="${key}" aria-label="More actions" aria-haspopup="menu">${ic("ellipsis")}</button>${S.menu2 === "d:" + key ? `<div class="menu2" role="menu" style="right:0;left:auto;width:220px">${items.filter(Boolean).map(([act, icon, label, extra = "", danger]) => `<button class="mi2" data-act="${act}" ${extra} role="menuitem" ${danger ? 'style="color:var(--bad)"' : ""}>${ic(icon)}<span><b style="font-weight:500">${label}</b></span></button>`).join("")}</div>` : ""}</span>`;
const fv = (id) => (($("#" + id) || {}).value || "").trim();
const fc = (id) => !!($("#" + id) || {}).checked;
const dToast = (msg) => toast(msg + " Recorded in the Audit Log.");

/* ---------- users ---------- */
function dirUsersPage() {
  const tech = isTech(), f = D().ufilt;
  const scope = D().users.filter((u) => !tech || ouPath(u.ou).startsWith("Staff"));
  dir2Init(); const list = scope.filter((u) => f === "all" || u.status === f);
  const n = (s) => scope.filter((u) => u.status === s).length;
  return `<div class="ph"><div><h1>Users</h1><p>${tech ? "Accounts in your scope (Staff OU). You can reset passwords and unlock accounts; Domain Admins manage the rest." : "Everyone with a directory account. Changes here apply at the next sign-in or check-in."}</p></div>${tech ? "" : `<button class="btn pri" data-act="d-unew">${ic("plus")}New user</button>`}</div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search by name, user name, department or OU")}<select class="in" style="width:auto" data-dfilt="ufilt">${[["all", "Any status"], ["Active", `Active ${n("Active")}`], ["Locked out", `Locked out ${n("Locked out")}`], ["Password expired", `Password expired ${n("Password expired")}`], ["Disabled", `Disabled ${n("Disabled")}`]].map(([v, l]) => `<option value="${v}" ${f === v ? "selected" : ""}>${l}</option>`).join("")}</select><span class="muted" style="font-size:12px"><span data-tcount>${list.length}</span> users</span></div>
  <table class="t"><thead><tr><th>Name</th><th>Department</th><th>Organizational unit</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>${list.map((u) => {
    const admin = u.ou === "ou-it" && tech;
    return `<tr><td><button class="link" data-act="d-uprops" data-id="${u.id}" style="font-weight:500;color:var(--ink)">${esc(u.name)}</button><div class="muted mono" style="font-size:11px">${esc(u.upnName || u.sam)}@${esc(u.upnDom || DOMAIN)}</div></td><td class="muted">${esc(u.dept || "—")}</td><td class="muted" style="font-size:12px">${esc(ouPath(u.ou))}</td><td>${userPill(u.status)}</td><td class="muted">${esc(u.seen || "Never")}</td>
    <td class="num" style="white-space:nowrap">${u.status === "Locked out" ? `<button class="btn sm" data-act="d-unlock" data-id="${u.id}">Unlock</button> ` : ""}${admin ? `<span class="muted" style="font-size:12px">Admin account</span>` : `<button class="btn sm" data-act="d-reset" data-id="${u.id}">Reset password</button> `}${tech ? "" : dirMenu("u" + u.id, [["d-uprops", "user-pen", "Properties", `data-id="${u.id}"`], ["d-uprops", "users-round", "Add to a group", `data-id="${u.id}" data-tab="groups"`], ["d-move", "folder-input", "Move to another OU", `data-id="${u.id}" data-kind="user"`], u.status === "Disabled" ? ["d-uenable", "user-check", "Enable account", `data-id="${u.id}"`] : ["d-udisable", "user-x", "Disable account", `data-id="${u.id}"`], ["d-delete", "trash-2", "Delete", `data-id="${u.id}" data-kind="user"`, true]])}</td></tr>`;
  }).join("")}</tbody></table>
  ${list.length ? "" : `<div class="empty" style="padding:24px">No users ${f === "all" ? "yet" : "with this status"}.</div>`}</section>`;
}

/* ---------- groups ---------- */
function dirGroupsPage() {
  const tech = isTech();
  return `<div class="ph"><div><h1>Security Groups</h1><p>Groups decide who signs in where, which GPOs apply and who can use which shares. Groups can contain users and other groups.</p></div>${tech ? "" : `<button class="btn pri" data-act="d-gnew">${ic("plus")}New group</button>`}</div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search groups")}<span class="muted" style="font-size:12px"><span data-tcount>${D().groups.length}</span> groups</span></div>
  <table class="t"><thead><tr><th>Name</th><th>Type</th><th>Scope</th><th class="num">Members</th><th>Description</th><th></th></tr></thead><tbody>${[...D().groups].sort((a, b) => a.name.localeCompare(b.name)).map((g) => `<tr><td><button class="link" data-act="d-gopen" data-id="${g.id}" style="font-weight:500;color:var(--ink)">${esc(g.name)}</button><div class="muted" style="font-size:11px">${esc(ouPath(g.ou))}</div></td><td class="muted">${g.type}</td><td class="muted">${g.scope}</td><td class="num">${live(g).length}</td><td class="muted">${esc(g.desc || "—")}</td>
    <td class="num" style="white-space:nowrap"><button class="btn sm" data-act="d-gopen" data-id="${g.id}">${tech ? "View" : "Members"}</button> ${tech ? "" : dirMenu("g" + g.id, [["d-gopen", "pencil", "Properties", `data-id="${g.id}" data-tab="props"`], ["d-move", "folder-input", "Move to another OU", `data-id="${g.id}" data-kind="group"`], ["d-delete", "trash-2", "Delete", `data-id="${g.id}" data-kind="group"`, true]])}</td></tr>`).join("")}</tbody></table></section>`;
}
function groupSheet(g, tab, draft) {
  const isNew = !g, x = Object.assign({}, g || { name: "", desc: "", scope: "Global", type: "Security", ou: D().newOu || "ou-grp", members: [] }, draft || {});
  const t = isNew ? "props" : tab || D().gTab || "members"; D().gTab = t; D().gId = g ? g.id : null;
  const ro = isTech();
  const props = `<div class="grid2" style="gap:12px"><label class="f"><span>Group name</span><input class="in" id="dgn" value="${esc(x.name)}" ${ro ? "readonly" : ""}></label><label class="f"><span>Organizational unit</span><select class="in" id="dgo" ${ro ? "disabled" : ""}>${ouOptions(x.ou)}</select></label>
    <label class="f" style="grid-column:1/-1"><span>Description</span><input class="in" id="dgd" value="${esc(x.desc)}" ${ro ? "readonly" : ""}></label>
    <div class="f"><span>Group type</span><div class="seg2" style="margin-top:4px">${["Security", "Distribution"].map((k) => `<button class="${x.type === k ? "on" : ""}" data-act="d-gset" data-f="type" data-v="${k}" ${ro ? "disabled" : ""}>${k}</button>`).join("")}</div><small>${x.type === "Security" ? "Can be given permissions and targeted by GPOs." : "Email only. Can't be given permissions."}</small></div>
    <div class="f"><span>Group scope</span><div class="seg2" style="margin-top:4px">${["Domain local", "Global", "Universal"].map((k) => `<button class="${x.scope === k ? "on" : ""}" data-act="d-gset" data-f="scope" data-v="${k}" ${ro ? "disabled" : ""}>${k}</button>`).join("")}</div><small>${{ "Domain local": "For permissions on resources in this domain.", Global: "For people with the same role. The usual choice.", Universal: "Across every domain in the forest." }[x.scope]}</small></div></div>`;
  const nonMembers = [...D().users.map((u) => ({ k: "u", id: u.id, name: u.name, sub: u.sam })), ...D().groups.filter((y) => y.id !== x.id).map((y) => ({ k: "g", id: y.id, name: y.name, sub: "group" }))].filter((c) => !x.members.some((m) => m.k === c.k && m.id === c.id));
  const members = `<table class="t dense"><tbody>${live(x).map((m) => `<tr><td>${ic(m.k === "u" ? "user" : "users-round", 'style="width:14px;height:14px;vertical-align:-2px;color:var(--ink-3)"')} <b style="font-weight:500">${esc(memberName(m) || "(deleted)")}</b> <span class="muted" style="font-size:11.5px">${m.k === "g" ? "group, its members count too" : esc((D().users.find((u) => u.id === m.id) || {}).sam || "")}</span></td><td class="num">${ro ? "" : `<button class="btn sm ghost" data-act="d-gmrem" data-g="${x.id}" data-k="${m.k}" data-id="${m.id}">Remove</button>`}</td></tr>`).join("") || `<tr><td class="muted">No members yet.</td></tr>`}</tbody></table>
    ${ro ? "" : `<div class="row" style="margin-top:10px;flex-wrap:nowrap"><select class="in" id="dgm">${nonMembers.map((c) => `<option value="${c.k}:${c.id}">${esc(c.name)} (${esc(c.sub)})</option>`).join("")}</select><button class="btn" data-act="d-gmadd" data-g="${x.id}">${ic("plus")}Add member</button></div>`}`;
  const memberOf = `<table class="t dense"><tbody>${groupsOf("g", x.id).map((p) => `<tr><td><b style="font-weight:500">${esc(p.name)}</b></td><td class="num">${ro ? "" : `<button class="btn sm ghost" data-act="d-gmrem" data-g="${p.id}" data-k="g" data-id="${x.id}">Remove</button>`}</td></tr>`).join("") || `<tr><td class="muted">This group isn't inside another group.</td></tr>`}</tbody></table>`;
  const tabs = isNew ? "" : `<div class="tabs" role="tablist" style="margin:0 0 12px">${[["members", `Members ${live(x).length}`], ["memberof", "Member of"], ["props", "Properties"]].map(([k, l]) => `<button role="tab" class="${t === k ? "on" : ""}" data-act="d-gtab" data-t="${k}">${l}</button>`).join("")}</div>`;
  D().gDraft = { type: x.type, scope: x.scope };
  sheet(`<header><h2>${isNew ? "New security group" : esc(x.name)}</h2><p>${isNew ? "Put people with the same job or access needs together, then use the group in GPOs, shares and delegations." : `${x.type} · ${x.scope} · ${esc(ouPath(x.ou))}`}</p></header><div class="bd">${tabs}${t === "members" ? members : t === "memberof" ? memberOf : props}</div>
  <footer>${isNew ? `<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-gcreate">Create group</button>` : t === "props" && !ro ? `<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-gsave" data-id="${x.id}">Save</button>` : `<button class="btn pri" data-close>Done</button>`}</footer>`, true);
}

/* ---------- organizational units ---------- */
function ouTree(id, depth) {
  const o = ouById(id), kids = ouKids(id), sel = D().ouSel === id;
  return `<button class="outree ${sel ? "on" : ""}" data-act="d-ousel" data-id="${id}" style="padding-left:${8 + depth * 16}px">${ic(id === "root" ? "globe" : kids.length ? "folder-open" : "folder")}<span>${esc(o.name)}</span>${o.block ? `<small title="Blocks inherited GPOs">blocks</small>` : ""}<em>${ouCount(id) || ""}</em></button>${kids.map((k) => ouTree(k.id, depth + 1)).join("")}`;
}
function dirOusPage() {
  const tech = isTech(), o = ouById(D().ouSel) || ouById("root"), x = inOu(o.id);
  const row = (icon, name, sub, act, extra) => `<tr><td>${ic(icon, 'style="width:14px;height:14px;vertical-align:-2px;color:var(--ink-3)"')} ${act ? `<button class="link" data-act="${act}" ${extra} style="font-weight:500;color:var(--ink)">${esc(name)}</button>` : `<b style="font-weight:500">${esc(name)}</b>`}</td><td class="muted" style="font-size:12px">${sub}</td></tr>`;
  const contents = [
    ...x.ous.map((k) => row("folder", k.name, `Organizational unit · ${ouCount(k.id)} items`, "d-ousel", `data-id="${k.id}"`)),
    ...x.users.map((u) => row("user", u.name, `User · ${u.status}`, "d-uprops", `data-id="${u.id}"`)),
    ...x.groups.map((g) => row("users-round", g.name, `${g.type} group · ${live(g).length} members`, "d-gopen", `data-id="${g.id}"`)),
    ...x.comps.map((c) => row("monitor", c.name, `Computer · ${c.os}`, "", "")),
  ].join("");
  const inherited = []; let p = ouById(o.parent); while (p && !o.block) { p.gpos.forEach((g) => inherited.push([g, p.name])); if (p.block) break; p = ouById(p.parent); }
  return `<div class="ph"><div><h1>Organizational Units</h1><p>Where users, groups and computers live. GPOs link to OUs and apply to everything inside; delegations are scoped to them.</p></div>${tech ? "" : `<div class="row"><button class="btn" data-act="d-gnew" data-ou="${o.id}">${ic("users-round")}New group here</button><button class="btn" data-act="d-unew" data-ou="${o.id}">${ic("user-plus")}New user here</button><button class="btn pri" data-act="d-ounew">${ic("folder-plus")}New OU</button></div>`}</div>
  <div class="grid2" style="grid-template-columns:minmax(220px,300px) minmax(0,1fr);align-items:start">
    <section class="card"><header><div><h3>${DOMAIN}</h3></div></header><div class="bd flush" style="padding:6px">${ouTree("root", 0)}</div></section>
    <div class="stack">
      ${card(`${ic(o.id === "root" ? "globe" : "folder-open")}${esc(o.id === "root" ? DOMAIN : o.name)}`, `<p class="muted" style="margin:0 0 6px;font-size:12.5px">${esc(ouPath(o.id))}${o.desc ? " · " + esc(o.desc) : ""}</p>
        <div class="row" style="gap:6px">${o.prot ? `<span class="pill">${ic("lock", 'style="width:11px;height:11px"')} Protected from deletion</span>` : ""}${o.block ? `<span class="pill warn">Blocks inherited GPOs</span>` : ""}</div>`,
        { act: tech || o.id === "root" ? "" : dirMenu("ou" + o.id, [["d-ounew", "folder-plus", "New OU inside"], ["d-ouren", "pencil", "Rename or describe", `data-id="${o.id}"`], ["d-move", "folder-input", "Move", `data-id="${o.id}" data-kind="ou"`], ["d-ouprot", o.prot ? "lock-open" : "lock", o.prot ? "Allow deletion" : "Protect from deletion", `data-id="${o.id}"`], ["d-oublock", "shield-off", o.block ? "Stop blocking inherited GPOs" : "Block inherited GPOs", `data-id="${o.id}"`], ["d-delete", "trash-2", "Delete", `data-id="${o.id}" data-kind="ou"`, true]]) })}
      ${card(`Contents <span class="muted" style="font-weight:400">${ouCount(o.id)}</span>`, contents ? `<table class="t dense"><tbody>${contents}</tbody></table>` : `<div class="empty" style="padding:20px">This OU is empty.${tech ? "" : ` <button class="link" data-act="d-unew" data-ou="${o.id}">Add a user</button> or <button class="link" data-act="d-ounew">an OU</button>.`}</div>`, { flush: true })}
      ${(() => { const anc = []; let p2 = o; while (p2) { anc.push(p2.id); p2 = ouById(p2.parent); } const here = D2().dels.filter((x) => x.ou === o.id || (x.sub && anc.includes(x.ou))); return card("Delegated control", here.length ? `<table class="t dense"><tbody>${here.map((x) => `<tr><td><b style="font-weight:500">${esc(whoName(x.who))}</b>: ${DEL_TPL[x.tpl][0]}${x.ou !== o.id ? ` <span class="muted" style="font-size:11.5px">from ${esc(ouLabel(x.ou, false))}</span>` : ""}</td><td class="muted" style="font-size:12px">${x.until ? esc(x.until) : ""}</td></tr>`).join("")}</tbody></table>` : `<p class="muted" style="margin:0;padding:12px 14px">Only Domain Admins can manage this OU.</p>`, { flush: true, act: tech ? "" : `<button class="btn sm" data-act="d-delnew">${ic("plus")}Delegate</button>` }); })()}
      ${card("Group Policy", `<table class="t dense"><tbody>${o.gpos.map((g, i) => `<tr><td><b style="font-weight:500">${esc(g)}</b> <span class="muted" style="font-size:11.5px">linked here · order ${i + 1}</span></td><td class="num">${tech ? "" : `<button class="btn sm ghost" data-act="d-gpounlink" data-g="${esc(g)}">Unlink</button>`}</td></tr>`).join("")}${inherited.map(([g, from]) => `<tr><td>${esc(g)} <span class="muted" style="font-size:11.5px">inherited from ${esc(from)}</span></td><td></td></tr>`).join("")}${!o.gpos.length && !inherited.length ? `<tr><td class="muted">No GPOs apply here.</td></tr>` : ""}</tbody></table>
        ${tech ? "" : `<div class="row" style="padding:10px 14px;flex-wrap:nowrap"><select class="in" id="dgpo">${D2().gpos.map((g) => g.name).filter((g) => !o.gpos.includes(g)).map((g) => `<option>${g}</option>`).join("")}</select><button class="btn" data-act="d-gpolink">${ic("link")}Link a GPO</button></div>`}`, { flush: true })}
    </div></div>`;
}

/* ---------- recycle bin ---------- */
function dirRecyclePage() {
  const R = D().recycle, tech = isTech();
  return `<div class="ph"><div><h1>Recycle Bin</h1><p>Deleted users, groups and OUs stay here for 180 days and can be restored with their group memberships and settings.</p></div></div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search the Recycle Bin")}<span class="muted" style="font-size:12px"><span data-tcount>${R.length}</span> items</span></div>
  <table class="t"><thead><tr><th>Name</th><th>Type</th><th>Was in</th><th>Deleted by</th><th>Deleted</th><th></th></tr></thead><tbody>${R.map((r, i) => `<tr><td><b style="font-weight:500">${esc(r.obj.name)}</b>${r.inside ? `<div class="muted" style="font-size:11.5px">with ${r.inside} items inside</div>` : ""}</td><td class="muted">${{ user: "User", group: "Security group", ou: "Organizational unit" }[r.kind]}</td><td class="muted" style="font-size:12px">${esc(r.path || ouPath(r.from))}</td><td class="muted">${esc(r.by)}</td><td class="muted">${esc(r.when)}</td>
    <td class="num" style="white-space:nowrap">${tech ? "" : `<button class="btn sm" data-act="d-restore" data-i="${i}">${ic("undo-2")}Restore</button> <button class="btn sm ghost" data-act="d-purge" data-i="${i}">Delete now</button>`}</td></tr>`).join("")}</tbody></table>
  ${R.length ? "" : `<div class="empty" style="padding:24px">The Recycle Bin is empty.</div>`}</section>`;
}

/* ---------- actions ---------- */
function dirDelete(kind, id) {
  const d = D(), when = "Just now", by = ME();
  if (kind === "user") { const u = d.users.find((x) => x.id === id); const gs = groupsOf("u", id).map((g) => g.id); d.groups.forEach((g) => { g.members = g.members.filter((m) => !(m.k === "u" && m.id === id)); }); d.users = d.users.filter((x) => x !== u); d.recycle.unshift({ kind, obj: u, from: u.ou, path: ouPath(u.ou), by, when, groups: gs }); return u.name; }
  if (kind === "group") { const g = d.groups.find((x) => x.id === id); d.groups.forEach((y) => { y.members = y.members.filter((m) => !(m.k === "g" && m.id === id)); }); d.groups = d.groups.filter((x) => x !== g); d.recycle.unshift({ kind, obj: g, from: g.ou, path: ouPath(g.ou), by, when }); return g.name; }
  const o = ouById(id), all = [id, ...ouDesc(id)], path = ouPath(id);
  const moved = { ous: d.ous.filter((x) => all.includes(x.id)), users: d.users.filter((u) => all.includes(u.ou)), groups: d.groups.filter((g) => all.includes(g.ou)), comps: d.comps.filter((c) => all.includes(c.ou)) };
  d.ous = d.ous.filter((x) => !all.includes(x.id)); d.users = d.users.filter((u) => !all.includes(u.ou)); d.groups = d.groups.filter((g) => !all.includes(g.ou)); d.comps = d.comps.filter((c) => !all.includes(c.ou));
  d.recycle.unshift({ kind, obj: o, from: o.parent, path, by, when, bundle: moved, inside: moved.ous.length - 1 + moved.users.length + moved.groups.length + moved.comps.length });
  if (all.includes(d.ouSel)) d.ouSel = o.parent;
  return o.name;
}
const DIR = {
  "d-menu": (x) => { S.menu2 = S.menu2 === "d:" + x.k ? null : "d:" + x.k; render(); },
  "d-unew": (x) => { S.menu2 = null; D().newOu = x.ou || (S.route === "ous" ? D().ouSel : null); userSheet(null); },
  "d-pwgen": () => { const w = ["Harbor", "Lantern", "Quiet", "Maple", "River", "Copper", "Meadow", "Falcon"]; const p = () => w[Math.floor(Math.random() * w.length)]; $("#dupw").value = `${p()}-${p()}-${10 + Math.floor(Math.random() * 89)}-${p()}`; },
  "d-ucreate": () => {
    const first = fv("duf"), last = fv("dul"), sam = fv("dus").toLowerCase();
    if (!first || !sam) return toast("Enter at least a first name and a user name.");
    if (D().users.some((u) => u.sam === sam)) return toast(`The user name ${sam} is taken. Pick another.`);
    if (fv("dupw").length < 12) return toast("The password needs at least 12 characters.");
    const u = { id: did("u"), first, last, name: `${first} ${last}`.trim(), sam, title: fv("dut"), dept: fv("dud"), ou: fv("duo"), status: fc("duen") ? "Active" : "Disabled", last: "Never", mustChange: fc("dumc") };
    D().users.push(u); [...($("#dung") || { selectedOptions: [] }).selectedOptions].forEach((o) => { const g = D().groups.find((y) => y.id === o.value); if (g) g.members.push({ k: "u", id: u.id }); });
    if (!USERS.some((r) => r[0] === u.name)) USERS.push([u.name, u.sam, u.dept || "—", ouPath(u.ou).split("/")[0], u.status, "Never"]);
    closeSheet(); render(); dToast(`Created ${u.name} (${u.sam}@${DOMAIN}).`);
  },
  "d-uprops": (x) => { S.menu2 = null; render(); const u = D().users.find((y) => y.id === x.id); if (u) userSheet(u, x.tab || "general"); },
  "d-utab": (x) => { const u = D().users.find((y) => y.id === D().uId); userSheet(u, x.t); },
  "d-usave": (x) => {
    const u = D().users.find((y) => y.id === x.id); if (!u) return;
    if (D().uTab === "general") { u.first = fv("duf"); u.last = fv("dul"); u.name = `${u.first} ${u.last}`.trim(); u.title = fv("dut"); u.dept = fv("dud"); }
    if (D().uTab === "account") { u.ou = fv("duo"); u.mustChange = fc("dumc"); u.status = fc("duen") ? (u.status === "Disabled" ? "Active" : u.status) : "Disabled"; }
    closeSheet(); render(); dToast(`Saved ${u.name}.`);
  },
  "d-uaddg": (x) => { const g = D().groups.find((y) => y.id === fv("dug")), u = D().users.find((y) => y.id === x.id); if (!g || !u) return; g.members.push({ k: "u", id: u.id }); userSheet(u, "groups"); render(); dToast(`Added ${u.name} to ${g.name}.`); },
  "d-unlock": (x) => { const u = D().users.find((y) => y.id === x.id); if (!u) return; u.status = "Active"; S.menu2 = null; render(); if ($(".sheet")) userSheet(u, D().uTab); dToast(`Unlocked ${u.name}.`); },
  "d-udisable": (x) => { const u = D().users.find((y) => y.id === x.id); u.status = "Disabled"; S.menu2 = null; render(); dToast(`Disabled ${u.name}. They can't sign in, and their sessions end at the next check-in.`); },
  "d-uenable": (x) => { const u = D().users.find((y) => y.id === x.id); u.status = "Active"; S.menu2 = null; render(); dToast(`Enabled ${u.name}.`); },
  "d-reset": (x) => { const u = D().users.find((y) => y.id === x.id); S.menu2 = null; sheet(`<header><h2>Reset ${esc(u.name)}'s password</h2><p>They'll choose a new one at their next sign-in.</p></header><div class="bd"><label class="f"><span>Temporary password</span><div class="code"><span class="mono">Maple-Harbor-42-Quiet</span><button class="btn sm" data-copy="Maple-Harbor-42-Quiet">${ic("copy")}Copy</button></div></label><label class="row" style="margin-top:12px"><input type="checkbox" checked id="drsu"> Also unlock the account</label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-resetgo" data-id="${u.id}">Reset password</button></footer>`); },
  "d-resetgo": (x) => { const u = D().users.find((y) => y.id === x.id); u.mustChange = true; if (fc("drsu") && u.status === "Locked out") u.status = "Active"; if (u.status === "Password expired") u.status = "Active"; closeSheet(); render(); dToast(`Reset ${u.name}'s password. They must change it at next sign-in.`); },
  "d-gnew": (x) => { S.menu2 = null; D().newOu = x.ou || null; D().gId = null; groupSheet(null); },
  "d-gset": (x) => { const draft = Object.assign({}, D().gDraft, { name: fv("dgn"), desc: fv("dgd"), ou: fv("dgo"), [x.f]: x.v }); groupSheet(D().gId ? D().groups.find((y) => y.id === D().gId) : null, "props", draft); },
  "d-gcreate": () => { const name = fv("dgn"); if (!name) return toast("Enter a group name."); if (D().groups.some((g) => g.name.toLowerCase() === name.toLowerCase())) return toast(`There's already a group called ${name}.`); const dr = D().gDraft || {}; const g = { id: did("g"), name, desc: fv("dgd"), ou: fv("dgo"), type: dr.type || "Security", scope: dr.scope || "Global", members: [] }; D().groups.push(g); render(); D().gTab = "members"; groupSheet(g, "members"); dToast(`Created ${g.name}. Add its members now.`); },
  "d-gopen": (x) => { S.menu2 = null; render(); const g = D().groups.find((y) => y.id === x.id); if (g) groupSheet(g, x.tab || "members"); },
  "d-gtab": (x) => groupSheet(D().groups.find((y) => y.id === D().gId), x.t),
  "d-gsave": (x) => { const g = D().groups.find((y) => y.id === x.id), dr = D().gDraft || {}; const name = fv("dgn"); if (!name) return toast("Enter a group name."); Object.assign(g, { name, desc: fv("dgd"), ou: fv("dgo"), type: dr.type || g.type, scope: dr.scope || g.scope }); closeSheet(); render(); dToast(`Saved ${g.name}.`); },
  "d-gmadd": (x) => { const g = D().groups.find((y) => y.id === x.g), [k, id] = fv("dgm").split(":"); if (!g || !id) return; if (k === "g" && (id === g.id || groupContains(id, g.id))) return toast("That would put the group inside itself. Pick another."); g.members.push({ k, id }); groupSheet(g, "members"); render(); dToast(`Added ${memberName({ k, id })} to ${g.name}.`); },
  "d-gmrem": (x) => { const g = D().groups.find((y) => y.id === x.g); if (!g) return; const n = memberName({ k: x.k, id: x.id }); g.members = g.members.filter((m) => !(m.k === x.k && m.id === x.id)); if (D().uId && x.k === "u" && $(".sheet") && D().uTab === "groups") userSheet(D().users.find((u) => u.id === D().uId), "groups"); else if ($(".sheet")) groupSheet(D().groups.find((y) => y.id === D().gId), D().gTab); render(); dToast(`Removed ${n} from ${g.name}.`); },
  "d-ousel": (x) => { D().ouSel = x.id; closeSheet(); if (S.route !== "ous") go("ous"); else render(); },
  "d-ounew": () => { S.menu2 = null; const parent = D().ouSel || "root"; sheet(`<header><h2>New organizational unit</h2><p>Inside ${esc(ouPath(parent))}.</p></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="don" placeholder="For example Marketing or Branch office"></label><label class="f" style="margin-top:12px"><span>Put it inside</span><select class="in" id="dop">${ouOptions(parent)}</select></label><label class="f" style="margin-top:12px"><span>Description (optional)</span><input class="in" id="dod"></label><label class="row" style="margin-top:12px"><input type="checkbox" id="doprot" checked> Protect from accidental deletion</label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-oucreate">Create OU</button></footer>`); },
  "d-oucreate": () => { const name = fv("don"), parent = fv("dop"); if (!name) return toast("Enter a name."); if (ouKids(parent).some((k) => k.name.toLowerCase() === name.toLowerCase())) return toast(`${ouPath(parent)} already has an OU called ${name}.`); const o = { id: did("ou"), name, parent, desc: fv("dod"), prot: fc("doprot"), gpos: [], block: false }; D().ous.push(o); D().ouSel = o.id; closeSheet(); if (S.route !== "ous") go("ous"); else render(); dToast(`Created ${ouPath(o.id)}.`); },
  "d-ouren": (x) => { S.menu2 = null; const o = ouById(x.id); sheet(`<header><h2>Rename ${esc(o.name)}</h2><p>GPO links, delegations and everything inside stay as they are.</p></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="don" value="${esc(o.name)}"></label><label class="f" style="margin-top:12px"><span>Description</span><input class="in" id="dod" value="${esc(o.desc)}"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-ourensave" data-id="${o.id}">Save</button></footer>`); },
  "d-ourensave": (x) => { const o = ouById(x.id), name = fv("don"); if (!name) return toast("Enter a name."); o.name = name; o.desc = fv("dod"); closeSheet(); render(); dToast(`Saved ${ouPath(o.id)}.`); },
  "d-ouprot": (x) => { const o = ouById(x.id); o.prot = !o.prot; S.menu2 = null; closeSheet(); render(); dToast(o.prot ? `${o.name} is protected from deletion.` : `${o.name} can now be deleted.`); },
  "d-oublock": (x) => { const o = ouById(x.id); o.block = !o.block; S.menu2 = null; render(); dToast(o.block ? `${o.name} now blocks GPOs from above. Only its own links apply.` : `${o.name} inherits GPOs from above again.`); },
  "d-gpolink": () => { const o = ouById(D().ouSel), g = fv("dgpo"); if (!g) return; o.gpos.push(g); render(); dToast(`Linked ${g} to ${o.id === "root" ? DOMAIN : o.name}. Applies at the next policy refresh.`); },
  "d-gpounlink": (x) => { const o = ouById(D().ouSel); o.gpos = o.gpos.filter((g) => g !== x.g); render(); dToast(`Unlinked ${x.g} from ${o.id === "root" ? DOMAIN : o.name}.`); },
  "d-move": (x) => {
    S.menu2 = null; render();
    const obj = x.kind === "user" ? D().users.find((y) => y.id === x.id) : x.kind === "group" ? D().groups.find((y) => y.id === x.id) : ouById(x.id);
    const cur = x.kind === "ou" ? obj.parent : obj.ou, skip = x.kind === "ou" ? [obj.id, ...ouDesc(obj.id)] : [];
    sheet(`<header><h2>Move ${esc(obj.name)}</h2><p>Now in ${esc(ouPath(cur))}. GPOs and delegations of the new OU apply after the move.</p></header><div class="bd"><label class="f"><span>Move to</span><select class="in" id="dmv">${ouOptions(cur, skip)}</select></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-movego" data-id="${x.id}" data-kind="${x.kind}">Move</button></footer>`);
  },
  "d-movego": (x) => { const to = fv("dmv"); const obj = x.kind === "user" ? D().users.find((y) => y.id === x.id) : x.kind === "group" ? D().groups.find((y) => y.id === x.id) : ouById(x.id); if (x.kind === "ou") obj.parent = to; else obj.ou = to; closeSheet(); render(); dToast(`Moved ${obj.name} to ${ouPath(to)}.`); },
  "d-delete": (x) => {
    S.menu2 = null; render();
    if (x.kind === "ou") {
      const o = ouById(x.id), n = ouCount(o.id) ? [o.id, ...ouDesc(o.id)].reduce((a, id) => a + inOu(id).users.length + inOu(id).groups.length + inOu(id).comps.length, 0) + ouDesc(o.id).length : 0;
      if (o.prot) return sheet(`<header><h2>${esc(o.name)} is protected</h2><p>Protected OUs can't be deleted, so a slip of the mouse can't remove a whole department.</p></header><div class="bd">${callout("info", "", "Choose Allow deletion from the ⋯ menu first, then delete it.")}</div><footer><button class="btn" data-close>Cancel</button><button class="btn" data-act="d-ouprot" data-id="${o.id}">Allow deletion</button></footer>`);
      return sheet(`<header><h2>Delete ${esc(o.name)}?</h2><p>${esc(ouPath(o.id))}</p></header><div class="bd">${n ? callout("warn", `${n} items inside go to the Recycle Bin too`, "Users inside can't sign in until they're restored. Restoring the OU brings everything back.") : `<p class="ink2" style="margin:0">It's empty. It goes to the Recycle Bin for 180 days.</p>`}</div><footer><button class="btn" data-close>Cancel</button><button class="btn dng" data-act="d-deletego" data-id="${o.id}" data-kind="ou">Delete</button></footer>`);
    }
    const obj = x.kind === "user" ? D().users.find((y) => y.id === x.id) : D().groups.find((y) => y.id === x.id);
    if (obj.prot) return toast(`${obj.name} is a built-in group and can't be deleted.`);
    sheet(`<header><h2>Delete ${esc(obj.name)}?</h2><p>${x.kind === "user" ? "They can't sign in any more, and their sessions end at the next check-in." : `Its ${live(obj).length} members lose whatever access this group gave them.`}</p></header><div class="bd"><p class="ink2" style="margin:0">It goes to the Recycle Bin for 180 days and can be restored with its ${x.kind === "user" ? "group memberships" : "members"}.</p></div><footer><button class="btn" data-close>Cancel</button><button class="btn dng" data-act="d-deletego" data-id="${x.id}" data-kind="${x.kind}">Delete</button></footer>`);
  },
  "d-deletego": (x) => { const name = dirDelete(x.kind, x.id); closeSheet(); render(); toastUndo(`Deleted ${name}. It's in the Recycle Bin.`); },
  "d-undo": () => { DIR["d-restore"]({ i: "0" }); },
  "d-restore": (x) => {
    const d = D(), r = d.recycle[+x.i]; if (!r) return;
    let note = "";
    if (r.kind === "ou") { const b = r.bundle; if (!ouById(r.obj.parent)) { r.obj.parent = "root"; note = " Its old parent OU is gone, so it's back at the top."; } d.ous.push(...b.ous); d.users.push(...b.users); d.groups.push(...b.groups); d.comps.push(...b.comps); }
    else { const home = ouById(r.from) ? r.from : "root"; if (home !== r.from) note = " Its OU is gone, so it's back at the top of the domain."; r.obj.ou = home; (r.kind === "user" ? d.users : d.groups).push(r.obj); (r.groups || []).forEach((gid) => { const g = d.groups.find((y) => y.id === gid); if (g && !g.members.some((m) => m.k === "u" && m.id === r.obj.id)) g.members.push({ k: "u", id: r.obj.id }); }); }
    d.recycle.splice(+x.i, 1); render(); dToast(`Restored ${r.obj.name}.${note}`);
  },
  "d-purge": (x) => { const r = D().recycle[+x.i]; sheet(`<header><h2>Delete ${esc(r.obj.name)} for good?</h2><p>This can't be undone. It can't be restored afterwards.</p></header><div class="bd">${callout("warn", "", "Only do this if it was created by mistake or must be removed now, for example for a data request.")}</div><footer><button class="btn" data-close>Cancel</button><button class="btn dng" data-act="d-purgego" data-i="${x.i}">Delete for good</button></footer>`); },
  "d-purgego": (x) => { const r = D().recycle.splice(+x.i, 1)[0]; closeSheet(); render(); dToast(`${r.obj.name} is deleted for good.`); },
};
function groupContains(outerId, innerId) { const g = D().groups.find((y) => y.id === outerId); return !!g && g.members.some((m) => m.k === "g" && (m.id === innerId || groupContains(m.id, innerId))); }
function toastUndo(msg) { toast(msg); const t = document.querySelector(".toast:last-of-type"); if (t) { const b = document.createElement("button"); b.className = "btn sm"; b.textContent = "Undo"; b.dataset.act = "d-undo"; b.style.marginLeft = "10px"; t.appendChild(b); } }

PAGES.groups = dirGroupsPage; PAGES.ous = dirOusPage; PAGES.recycle = dirRecyclePage;

/* ================= Directory, part 2: domains and naming, delegation, access policies, Group Policy ================= */
// Domains per company. Sign-in names (UPN) can use any verified domain of the user's company.
const AD_DOMAINS = { contoso: { dns: "corp.contoso.example", netbios: "CORP" }, fabrikam: { dns: "ad.fabrikam.example", netbios: "FABRIKAM" }, northwind: { dns: "northwind.example", netbios: "NORTHWIND" }, tailspin: { dns: "tailspin.example", netbios: "TAILSPIN" }, woodgrove: { dns: "woodgrove-dental.example", netbios: "WOODGROVE" } };
const NAME_FORMATS = [["first.last", "first.last", "avery.chen"], ["flast", "first initial + last", "achen"], ["firstl", "first + last initial", "averyc"], ["first", "first name", "avery"], ["lastf", "last + first initial", "chena"]];
function dir2Init() {
  const d = D(); if (d.domains) return d;
  d.domains = [
    { name: "corp.contoso.example", org: "contoso", kind: "ad", verified: true, upn: true, def: false },
    { name: "contoso.example", org: "contoso", kind: "upn", verified: true, upn: true, def: true, email: true },
    { name: "contoso-shipping.example", org: "contoso", kind: "upn", verified: true, upn: true, def: false, email: true },
    { name: "contoso.co.uk.example", org: "contoso", kind: "upn", verified: false, upn: true, def: false, txt: "od-verify=7Q2K-M4PX-91TD" },
    { name: "ad.fabrikam.example", org: "fabrikam", kind: "ad", verified: true, upn: true, def: false },
    { name: "fabrikam.example", org: "fabrikam", kind: "upn", verified: true, upn: true, def: true, email: true },
    { name: "northwind.example", org: "northwind", kind: "ad", verified: true, upn: true, def: true, email: true },
    { name: "tailspin.example", org: "tailspin", kind: "ad", verified: true, upn: true, def: true, email: true },
    { name: "woodgrove-dental.example", org: "woodgrove", kind: "ad", verified: true, upn: true, def: true, email: true },
  ];
  d.naming = { upn: "first.last", sam: "flast", display: "first last", conflict: "number" };
  d.depts = { contoso: ["Design", "Engineering", "Finance", "IT", "Marketing", "Sales", "Shipping"], fabrikam: ["Operations", "Sales", "IT"], northwind: ["Purchasing", "Warehouse"], tailspin: ["Retail", "Store support"], woodgrove: ["Front desk", "Clinical", "Billing"] };
  d.users.forEach((u) => { u.org = u.org || "contoso"; u.display = u.display || u.name; u.upnName = u.upnName || `${u.first}.${u.last}`.toLowerCase().replace(/[^a-z0-9.]/g, ""); u.upnDom = u.upnDom || "contoso.example"; });
  // Delegation of Control
  const uid = (sam) => (d.users.find((u) => u.sam === sam) || {}).id;
  d.dels = [
    { id: "dl1", who: { k: "g", id: "g2" }, ou: "ou-staff", sub: true, tpl: "helpdesk", perms: DEL_TPL.helpdesk[2], until: "", by: "Jordan Smith", when: "12 Oct", why: "Tier 1 covers Staff" },
    { id: "dl2", who: { k: "u", id: uid("jsmith") }, ou: "root", sub: true, tpl: "full", perms: DEL_TPL.full[2], until: "", by: "System", when: "Setup", why: "Domain Admin" },
    { id: "dl3", who: { k: "u", id: uid("rpark") }, ou: "ou-lap", sub: true, tpl: "custom", perms: ["view_endpoints", "remote_shell"], until: "In 3 hours", by: "Jordan Smith", when: "Today 09:40", why: "Ticket #1042, printer driver" },
    { id: "dl4", who: { k: "g", id: "g5" }, ou: "ou-eng", sub: false, tpl: "groups", perms: DEL_TPL.groups[2], until: "", by: "Jordan Smith", when: "2 Nov", why: "Team leads add new starters" },
  ];
  // Access Policies (IAM)
  d.iam = {
    tab: "policies",
    pols: [
      { id: "p1", name: "AdministratorAccess", desc: "Everything, everywhere.", managed: true, stmts: [{ eff: "Allow", acts: ["*"], res: "all", conds: [] }], att: [{ k: "g", id: "g1" }] },
      { id: "p2", name: "HelpDeskEndpointAccess", desc: "Tier 1 support on Staff endpoints, only with two-factor sign-in.", managed: false, stmts: [{ eff: "Allow", acts: ["endpoint:View", "endpoint:RemoteDesktop", "endpoint:HelpDeskChat", "endpoint:RunActions", "user:View", "user:ResetPassword"], res: "ou:ou-staff", conds: [["Require two-factor sign-in", "Bool", "od:MultiFactorAuthPresent", "true"]] }], att: [{ k: "g", id: "g2" }] },
      { id: "p3", name: "DenyLapsOffNetwork", desc: "Nobody reads local admin passwords from outside the office.", managed: false, stmts: [{ eff: "Deny", acts: ["endpoint:ReadLapsPassword"], res: "all", conds: [["Not from these networks", "NotIpAddress", "od:SourceIp", "192.168.0.0/16"]] }], att: [{ k: "g", id: "g2" }, { k: "g", id: "g1" }] },
      { id: "p4", name: "ReadOnlyAuditor", desc: "See endpoints and users. Change nothing.", managed: true, stmts: [{ eff: "Allow", acts: ["endpoint:View", "user:View"], res: "all", conds: [] }], att: [] },
    ],
    roles: [
      { id: "r1", name: "BreakGlassAdmin", desc: "Emergency full access, two-factor only, 1 hour at a time.", trusted: [{ k: "g", id: "g1" }], mfa: true, max: 60, pols: ["p1"] },
      { id: "r2", name: "ServerOperator", desc: "Run scripts and manage services on servers.", trusted: [{ k: "g", id: "g2" }], mfa: true, max: 240, pols: [] },
    ],
    sim: { who: uid("rpark"), act: "endpoint:RemoteDesktop", res: "LT-AVERY-01", mfa: true, ip: "192.168.1.40" },
  };
  // Group Policy objects. Links live on the OUs (ou.gpos holds GPO names).
  d.gpos = [
    { id: "gp1", name: "Baseline Security", desc: "Firewall, encryption and screen lock for everything", status: "Enabled", filter: [{ k: "auth" }], os: "all", enforced: ["root"], ver: 18, modified: "2 Dec", settings: { fw: true, enc: true, escrow: true, lock: 10, wake: true, banner: "" } },
    { id: "gp2", name: "Staff Defaults", desc: "Drive maps, printers and browser home page for Staff", status: "Enabled", filter: [{ k: "auth" }], os: "all", enforced: [], ver: 9, modified: "Today", settings: { drives: "S: \\\\SRV-FILE01\\Shared", printers: "\\\\SRV-PRINT01\\Floor2-Color", home: "https://intranet.contoso.example" } },
    { id: "gp3", name: "Laptop Encryption", desc: "Full-disk encryption with the key kept by OpenDirectory", status: "Enabled", filter: [{ k: "auth" }], os: "all", enforced: [], ver: 3, modified: "28 Nov", settings: { enc: true, escrow: true, cipher: "XTS-AES 256" } },
    { id: "gp4", name: "Office Network", desc: "Office Wi-Fi with certificates", status: "Enabled", filter: [{ k: "auth" }], os: "all", enforced: [], ver: 4, modified: "20 Nov", settings: { ssid: "Contoso-Staff", wsec: "WPA2-Enterprise (certificate)", wauto: true } },
    { id: "gp5", name: "Server Hardening", desc: "", status: "Computer settings only", filter: [{ k: "auth" }], os: "all", enforced: [], ver: 7, modified: "15 Nov", settings: { fw: true, rdp: "10.0.4.0/24", upd: "Download, install in the maintenance window", window: "Sun 02:00–05:00" } },
    { id: "gp6", name: "Kiosk Lockdown", desc: "Single app, no settings, auto sign-in", status: "Enabled", filter: [{ k: "g", id: "g3" }], os: "windows", enforced: [], ver: 5, modified: "1 Nov", settings: { lock: 0, block: "cmd.exe, powershell.exe, regedit.exe", showlast: false } },
    { id: "gp7", name: "Screen Lock 10 min", desc: "", status: "Off", filter: [{ k: "auth" }], os: "all", enforced: [], ver: 1, modified: "3 Oct", settings: { lock: 10 } },
  ];
  d.gpoSel = "gp1"; d.gpoTab = "scope"; d.gpoCat = "lock";
  return d;
}
const D2 = () => dir2Init();
const orgName = (id) => (ORGS.find((o) => o.id === id) || { name: id }).name;
const upnDomains = (org) => D2().domains.filter((x) => x.org === org && x.upn);
const defDomain = (org) => (upnDomains(org).find((x) => x.def && x.verified) || upnDomains(org).find((x) => x.verified) || {}).name || DOMAIN;
const clean = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
function nameBy(fmt, first, last) { const f = clean(first), l = clean(last); return ({ "first.last": l ? `${f}.${l}` : f, flast: (f[0] || "") + l, firstl: f + (l[0] || ""), first: f, lastf: l + (f[0] || "") })[fmt] || f; }
function uniqueSam(base, skipId) { let b = base.slice(0, 20) || "user", n = 1, s = b; while (D().users.some((u) => u.sam === s && u.id !== skipId)) { n++; s = b.slice(0, 20 - String(n).length) + n; } return s; }
const displayBy = (fmt, first, last) => fmt === "last, first" ? [last, first].filter(Boolean).join(", ") : [first, last].filter(Boolean).join(" ");
const dnOf = (cn, ou, org) => { const parts = ouPath(ou) === DOMAIN ? [] : ouPath(ou).split("/").reverse(); const ad = (AD_DOMAINS[org] || AD_DOMAINS.contoso).dns; return [`CN=${cn.replace(/,/g, "\\,")}`, ...(ou === "ou-it" || ou.startsWith("ou") ? parts.map((p) => `OU=${p}`) : []), ...ad.split(".").map((p) => `DC=${p}`)].join(","); };

/* ---------- Domains & naming page ---------- */
function domainsPage() {
  const d = D2(), tech = isTech(), N = d.naming;
  const byOrg = ORGS.map((o) => [o, d.domains.filter((x) => x.org === o.id)]).filter(([, l]) => l.length);
  const ex = { first: "Avery", last: "Chen" };
  return `<div class="ph"><div><h1>Domains &amp; naming</h1><p>The domains each company owns, which ones people can sign in with, and how new accounts are named here and in Active Directory.</p></div>${tech ? "" : `<button class="btn pri" data-act="d-domnew">${ic("plus")}Add a domain</button>`}</div>
  <div class="stack">
  ${card(`${ic("globe")}Domains`, `<table class="t"><thead><tr><th>Domain</th><th>Company</th><th>Used for</th><th>Status</th><th></th></tr></thead><tbody>${byOrg.map(([o, list]) => list.map((x) => `<tr><td><b style="font-weight:500" class="mono">${esc(x.name)}</b>${x.def ? ` <span class="pill acc">Default for sign-in</span>` : ""}</td><td class="muted">${esc(o.name)}</td><td class="muted" style="font-size:12px">${[x.kind === "ad" ? `Directory (NetBIOS ${AD_DOMAINS[x.org].netbios})` : "", x.upn ? "Sign-in names" : "", x.email ? "Email" : ""].filter(Boolean).join(" · ")}</td><td>${x.verified ? `<span class="pill good">Verified</span>` : `<span class="pill warn">Waiting for DNS record</span>`}</td>
    <td class="num" style="white-space:nowrap">${tech ? "" : `${x.verified ? "" : `<button class="btn sm" data-act="d-domverify" data-n="${esc(x.name)}">Check now</button> `}${dirMenu("dom" + x.name, [x.verified && !x.def && x.upn ? ["d-domdef", "star", "Make the default for sign-in", `data-n="${esc(x.name)}"`] : null, ["d-domtxt", "file-text", "Show the DNS record", `data-n="${esc(x.name)}"`], x.kind === "ad" ? null : ["d-domdel", "trash-2", "Remove", `data-n="${esc(x.name)}"`, true]])}`}</td></tr>`).join("")).join("")}</tbody></table>`, { flush: true, sub: "Add a domain, prove you own it with a DNS TXT record, then people in that company can sign in with it." })}
  <div class="grid2" style="align-items:start">
  ${card(`${ic("at-sign")}Naming rules for new users`, `<div class="stack" style="gap:12px">
    <label class="f"><span>Sign-in name (the part before @)</span><select class="in" data-dn="upn" ${tech ? "disabled" : ""}>${NAME_FORMATS.map(([k, l]) => `<option value="${k}" ${N.upn === k ? "selected" : ""}>${l} · ${nameBy(k, ex.first, ex.last)}@contoso.example</option>`).join("")}</select></label>
    <label class="f"><span>Logon name (pre-Windows 2000, sAMAccountName)</span><select class="in" data-dn="sam" ${tech ? "disabled" : ""}>${NAME_FORMATS.map(([k, l]) => `<option value="${k}" ${N.sam === k ? "selected" : ""}>${l} · CORP\\${nameBy(k, ex.first, ex.last).slice(0, 20)}</option>`).join("")}</select><small>Active Directory allows at most 20 characters. Longer names are cut short.</small></label>
    <label class="f"><span>Display name</span><select class="in" data-dn="display" ${tech ? "disabled" : ""}>${[["first last", "Avery Chen"], ["last, first", "Chen, Avery"]].map(([k, l]) => `<option value="${k}" ${N.display === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="f"><span>If the name is taken</span><select class="in" data-dn="conflict" ${tech ? "disabled" : ""}><option value="number" ${N.conflict === "number" ? "selected" : ""}>Add a number: achen2</option><option value="ask" ${N.conflict === "ask" ? "selected" : ""}>Ask me to pick another</option></select></label></div>`)}
  ${card(`${ic("refresh-cw")}How names map to Active Directory`, `<table class="t dense"><thead><tr><th>OpenDirectory</th><th>Active Directory attribute</th><th>Avery Chen</th></tr></thead><tbody>${[["Sign-in name", "userPrincipalName", "avery.chen@contoso.example"], ["Logon name", "sAMAccountName", "achen"], ["Display name", "displayName and cn", "Avery Chen"], ["First and last name", "givenName, sn", "Avery, Chen"], ["Organizational unit", "distinguishedName", "CN=Avery Chen,OU=Shipping,OU=Staff,DC=corp,DC=contoso,DC=example"], ["Department, job title", "department, title", "Shipping, Shipping Coordinator"], ["Company", "company", "Contoso Ltd"], ["Manager", "manager (their DN)", "CN=Marco Ruiz,OU=Shipping,…"], ["Email", "mail, proxyAddresses", "avery.chen@contoso.example"]].map(([a, b, c]) => `<tr><td>${a}</td><td class="mono" style="font-size:12px">${b}</td><td class="muted mono" style="font-size:11.5px;word-break:break-all">${c}</td></tr>`).join("")}</tbody></table>
    <p class="muted" style="font-size:12px;margin:10px 14px 12px">With Active Directory sync on, new users are created in AD with these values. In coexistence mode AD stays authoritative and changes flow back from AD. Each company syncs with its own AD domain.</p>`, { flush: true })}
  </div>
  ${card(`${ic("building-2")}Departments`, `<div class="grid2" style="gap:14px">${ORGS.map((o) => `<div><div style="font-weight:500;margin-bottom:6px">${esc(o.name)}</div><div class="row" style="gap:6px">${(d.depts[o.id] || []).map((x) => `<span class="pill">${esc(x)}${tech ? "" : ` <button class="link" data-act="d-deptdel" data-o="${o.id}" data-v="${esc(x)}" aria-label="Remove ${esc(x)}" style="margin-left:2px">×</button>`}</span>`).join("")}${tech ? "" : `<button class="btn sm ghost" data-act="d-deptadd" data-o="${o.id}">${ic("plus")}Add</button>`}</div></div>`).join("")}</div>`, { sub: "The Department list on users. Each company has its own." })}
  </div>`;
}

/* ---------- New user / user properties ---------- */
function userForm(x, isNew) {
  const d = D2(), org = x.org || (S.org && S.org !== "all" && ORGS.some((o) => o.id === S.org) ? S.org : "contoso");
  const doms = upnDomains(org), depts = d.depts[org] || [];
  const deptOpts = `<option value="">None</option>${[...new Set([...depts, ...(x.dept && !depts.includes(x.dept) ? [x.dept] : [])])].map((v) => `<option ${v === x.dept ? "selected" : ""}>${esc(v)}</option>`).join("")}<option value="__new">Add a department…</option>`;
  const people = D().users.filter((u) => u.id !== x.id && (u.org || "contoso") === org);
  return `<div class="grid2" style="gap:12px">
    <label class="f"><span>Company</span><select class="in" id="duco" data-du ${isNew ? "" : "disabled"}>${ORGS.map((o) => `<option value="${o.id}" ${o.id === org ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>${isNew ? "" : `<small>Moving a user to another company is done from Organizations.</small>`}</label>
    <label class="f"><span>Organizational unit</span><select class="in" id="duo" data-du>${ouOptions(x.ou)}</select></label>
    <label class="f"><span>First name</span><input class="in" id="duf" value="${esc(x.first)}" data-du data-auto></label><label class="f"><span>Last name</span><input class="in" id="dul" value="${esc(x.last)}" data-du data-auto></label>
    <label class="f"><span>Display name</span><input class="in" id="dudisp" value="${esc(x.display || "")}" data-du ${x.display && !isNew ? 'data-touched="1"' : ""}></label>
    <label class="f"><span>Manager</span><select class="in" id="dumgr"><option value="">None</option>${people.map((u) => `<option value="${u.id}" ${u.id === x.mgr ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
    <label class="f"><span>Department</span><select class="in" id="dud" data-du>${deptOpts}</select><input class="in" id="dudnew" placeholder="New department name" style="margin-top:6px;display:none"></label>
    <label class="f"><span>Job title</span><input class="in" id="dut" value="${esc(x.title || "")}" list="dutl"><datalist id="dutl">${[...new Set(D().users.map((u) => u.title).filter(Boolean))].map((t) => `<option value="${esc(t)}">`).join("")}</datalist></label>
    <div class="f" style="grid-column:1/-1"><span>Sign-in name</span><div class="row" style="flex-wrap:nowrap;gap:6px"><input class="in mono" id="dun" value="${esc(x.upnName || "")}" data-du ${!isNew ? 'data-touched="1"' : ""} style="flex:1"><span class="muted">@</span><select class="in mono" id="dudom" data-du style="flex:1">${doms.map((m) => `<option value="${m.name}" ${m.name === (x.upnDom || defDomain(org)) ? "selected" : ""} ${m.verified ? "" : "disabled"}>${m.name}${m.verified ? "" : " (waiting for DNS)"}</option>`).join("")}</select></div><small>Any verified domain of ${esc(orgName(org))}. <a class="acc" href="#domains">Domains &amp; naming</a></small></div>
    <div class="f" style="grid-column:1/-1"><span>Logon name (pre-Windows 2000)</span><div class="row" style="flex-wrap:nowrap;gap:6px"><span class="muted mono">${(AD_DOMAINS[org] || AD_DOMAINS.contoso).netbios}\\</span><input class="in mono" id="dus" value="${esc(x.sam || "")}" maxlength="20" data-du ${!isNew ? 'data-touched="1"' : ""} style="flex:1"></div><small id="dusm">Up to 20 characters. Used by older apps and file shares.</small></div>
  </div>
  <div class="adprev" id="duprev">${adPreview(x, org)}</div>`;
}
function adPreview(x, org) {
  const ad = AD_DOMAINS[org] || AD_DOMAINS.contoso, cn = x.display || "(display name)";
  const rows = [["distinguishedName", dnOf(cn, x.ou || "root", org)], ["userPrincipalName", `${x.upnName || "…"}@${x.upnDom || defDomain(org)}`], ["sAMAccountName", `${x.sam || "…"} (${ad.netbios}\\${x.sam || "…"})`], ["displayName", cn], ["department", x.dept || "(empty)"]];
  return `<div class="adprev-h">${ic("refresh-cw")}In Active Directory (${esc(ad.dns)})</div><dl>${rows.map(([k, v]) => `<dt class="mono">${k}</dt><dd class="mono">${esc(v)}</dd>`).join("")}</dl>`;
}
// Read the form, filling anything the person hasn't typed over from the naming rules.
function readUserForm(isNew, id) {
  const N = D2().naming, org = fv("duco") || "contoso", first = fv("duf"), last = fv("dul");
  const auto = (elId, val) => { const el = $("#" + elId); if (el && !el.dataset.touched) el.value = val; return el ? el.value.trim() : val; };
  const display = auto("dudisp", displayBy(N.display, first, last));
  const upnName = auto("dun", nameBy(N.upn, first, last));
  const samBase = nameBy(N.sam, first, last), sam = auto("dus", isNew ? uniqueSam(samBase, id) : samBase.slice(0, 20));
  const dept = fv("dud") === "__new" ? fv("dudnew") : fv("dud");
  const dnew = $("#dudnew"); if (dnew) dnew.style.display = fv("dud") === "__new" ? "" : "none";
  const m = $("#dusm"); if (m) { const taken = D().users.some((u) => u.sam === sam && u.id !== id); m.innerHTML = taken ? `<span class="bad">${esc(sam)} is taken.</span>` : sam.length >= 20 ? `<span class="warn">20 characters, the most AD allows.</span>` : "Up to 20 characters. Used by older apps and file shares."; }
  return { org, first, last, display, upnName, upnDom: fv("dudom") || defDomain(org), sam, dept, title: fv("dut"), ou: fv("duo"), mgr: fv("dumgr") };
}
function groupPicker(selected) {
  return `<div class="f"><span>Groups</span><div class="search2" style="margin:4px 0 6px">${ic("search")}<input id="dugq" placeholder="Filter groups" data-gq></div><div class="gpick">${D().groups.filter((g) => g.type === "Security" || g.type === "Distribution").sort((a, b) => a.name.localeCompare(b.name)).map((g) => `<label class="gpick-i" data-gname="${esc(g.name.toLowerCase())}"><input type="checkbox" value="${g.id}" ${selected.includes(g.id) ? "checked" : ""}> <span><b style="font-weight:500">${esc(g.name)}</b><small class="muted"> ${g.type === "Distribution" ? "email list" : esc(g.desc || "")}</small></span></label>`).join("")}</div></div>`;
}
function userSheet(u, tab) {
  dir2Init();
  const isNew = !u, x = u || { first: "", last: "", ou: D().newOu || "ou-staff", status: "Active", mustChange: true, org: S.org && ORGS.some((o) => o.id === S.org) ? S.org : "contoso" };
  const t = isNew ? "new" : tab === "account" ? "general" : tab || D().uTab || "general"; D().uTab = t; D().uId = u ? u.id : null;
  const tabs = isNew ? "" : `<div class="tabs" role="tablist" style="margin:0 0 12px">${[["general", "General"], ["groups", `Member of ${groupsOf("u", x.id).length}`], ["security", "Account"]].map(([k, l]) => `<button role="tab" class="${t === k ? "on" : ""}" data-act="d-utab" data-t="${k}">${l}</button>`).join("")}</div>`;
  const account = `<div class="stack" style="gap:8px;margin-top:12px">${isNew ? `<label class="f"><span>Password</span><div class="row" style="flex-wrap:nowrap"><input class="in mono" id="dupw" value="Harbor-Lantern-58-Mild"><button class="btn sm" data-act="d-pwgen">${ic("refresh-cw")}New</button></div><small>At least 12 characters (Default domain policy).</small></label>` : ""}<label class="row"><input type="checkbox" id="dumc" ${x.mustChange ? "checked" : ""}> Must change password at next sign-in</label><label class="row"><input type="checkbox" id="duen" ${x.status !== "Disabled" ? "checked" : ""}> Account enabled</label>${x.status === "Locked out" ? `<div class="row">${userPill(x.status)}<button class="btn sm" data-act="d-unlock" data-id="${x.id}">Unlock now</button></div>` : ""}</div>`;
  const mine = isNew ? ["g3"] : groupsOf("u", x.id).map((g) => g.id);
  const body = isNew ? userForm(x, true) + account + `<div style="height:12px"></div>` + groupPicker(mine)
    : t === "general" ? userForm(x, false) : t === "groups" ? groupPicker(mine) + `<p class="muted" style="font-size:12px;margin:8px 0 0">Membership through nested groups isn't shown here.</p>` : account;
  sheet(`<header><h2>${isNew ? "New user" : esc(x.name)}</h2><p>${isNew ? "Creates a directory account. They can sign in to computers and apps right away." : `${esc(x.upnName || x.sam)}@${esc(x.upnDom || DOMAIN)} · ${esc(ouPath(x.ou))}`}</p></header><div class="bd">${tabs}${body}</div>
  <footer>${isNew ? `<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-ucreate">Create user</button>` : `<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-usave" data-id="${x.id}">Save</button>`}</footer>`, true);
  if (isNew) readUserForm(true, null);
}
const pickedGroups = () => [...document.querySelectorAll(".gpick input:checked")].map((i) => i.value);

/* ---------- Delegation of Control ---------- */
const DEL_EXTRA = [["manage_users", "Create, edit, move and delete users"], ["manage_groups", "Change group membership"], ["join_computers", "Join and remove computers"], ["manage_ous", "Create and delete OUs inside"], ["link_gpos", "Link and unlink GPOs"]];
const permLabel = (k) => ((PERMS.find((p) => p[0] === k) || DEL_EXTRA.find((p) => p[0] === k)) || [k, k])[1];
const DEL_TPL = {
  reset: ["Reset passwords and unlock accounts", "For help desks. Never covers admin accounts.", ["view_users", "reset_passwords"]],
  users: ["Manage user accounts", "Create, edit, move and delete users in this OU.", ["view_users", "reset_passwords", "manage_users"]],
  groups: ["Manage group membership", "Add and remove members of groups in this OU.", ["view_users", "manage_groups"]],
  computers: ["Join and remove computers", "Enroll endpoints into this OU and retire them.", ["view_endpoints", "join_computers"]],
  helpdesk: ["Help Desk Tier 1", "Remote desktop with the user's OK, Help Desk chat, apps and password resets.", ["view_endpoints", "remote_desktop", "help_desk", "endpoint_actions", "manage_software", "view_users", "reset_passwords", "approve_apps"]],
  gpo: ["Link GPOs", "Link and unlink existing GPOs on this OU.", ["link_gpos"]],
  full: ["Full control of this OU", "Everything above, plus creating OUs inside. Sensitive permissions are only given one by one (Custom).", ["view_endpoints", "remote_desktop", "help_desk", "endpoint_actions", "manage_software", "view_users", "reset_passwords", "approve_apps", "manage_users", "manage_groups", "join_computers", "manage_ous", "link_gpos", "edit_policy"]],
  remote: ["Remote access only", "See endpoints and connect with remote desktop, with the user's OK. Nothing else.", ["view_endpoints", "remote_desktop"]],
  custom: ["Custom", "Pick the exact permissions.", []],
};
const whoName = (w) => w.k === "u" ? (D().users.find((u) => u.id === w.id) || {}).name || "(deleted user)" : `${(D().groups.find((g) => g.id === w.id) || {}).name || "(deleted group)"} (group)`;
const ouLabel = (id, sub) => `${id === "root" ? DOMAIN : ouPath(id)}${sub && ouKids(id).length ? " and everything inside" : ""}`;
function delegationPage() {
  const d = D2(), tech = isTech();
  const chk = d.chkUser || (d.users[0] || {}).id;
  const eff = chk ? effectiveDels(chk) : [];
  return `<div class="ph"><div><h1>Delegation of Control</h1><p>Give people or groups specific permissions on specific OUs, for good or for a while. Everything else stays with Domain Admins.</p></div>${tech ? "" : `<button class="btn pri" data-act="d-delnew">${ic("plus")}Delegate control</button>`}</div>
  <div class="stack">
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search delegations")}<span class="muted" style="font-size:12px"><span data-tcount>${d.dels.length}</span> delegations</span></div>
  <table class="t"><thead><tr><th>Given to</th><th>Where</th><th>What</th><th>Expires</th><th></th></tr></thead><tbody>${d.dels.map((x) => `<tr><td><b style="font-weight:500">${esc(whoName(x.who))}</b><div class="muted" style="font-size:11.5px">${esc(x.why || "")}</div></td><td class="muted" style="font-size:12.5px">${esc(ouLabel(x.ou, x.sub))}</td><td><b style="font-weight:500">${DEL_TPL[x.tpl][0]}</b><div class="muted" style="font-size:11.5px">${x.perms.length} permission${x.perms.length === 1 ? "" : "s"}</div></td><td>${x.until ? `<span class="pill warn">${esc(x.until)}</span>` : `<span class="muted">Never</span>`}</td>
    <td class="num" style="white-space:nowrap">${tech ? "" : `<button class="btn sm" data-act="d-deledit" data-id="${x.id}">Edit</button> ${dirMenu("del" + x.id, [["d-deledit", "pencil", "Edit", `data-id="${x.id}"`], ["d-delrm", "trash-2", "Remove", `data-id="${x.id}"`, true]])}`}</td></tr>`).join("")}</tbody></table></section>
  ${card(`${ic("user-search")}Check someone's delegated access`, `<div class="row" style="margin-bottom:10px"><select class="in" data-dfilt="chkUser" style="max-width:320px">${d.users.map((u) => `<option value="${u.id}" ${u.id === chk ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select><span class="muted" style="font-size:12px">Includes what they get through their groups.</span></div>
    ${eff.length ? `<table class="t dense"><tbody>${eff.map(([x, via]) => `<tr><td><b style="font-weight:500">${DEL_TPL[x.tpl][0]}</b> on ${esc(ouLabel(x.ou, x.sub))}<div class="muted" style="font-size:11.5px">${x.perms.map(permLabel).join(" · ")}</div></td><td class="muted" style="font-size:12px;white-space:nowrap">${via}</td></tr>`).join("")}</tbody></table>` : `<p class="muted" style="margin:0">No delegated permissions. They can only manage their own account.</p>`}`)}
  </div>`;
}
function effectiveDels(uid) {
  const mine = new Set(), walk = (k, id, via) => groupsOf(k, id).forEach((g) => { if (!mine.has(g.id)) { mine.add(g.id); vias[g.id] = via ? via : `through ${g.name}`; walk("g", g.id, vias[g.id]); } }), vias = {};
  walk("u", uid, "");
  return D2().dels.filter((x) => (x.who.k === "u" && x.who.id === uid) || (x.who.k === "g" && mine.has(x.who.id))).map((x) => [x, x.who.k === "u" ? "directly" : vias[x.who.id]]);
}
function delSheet(x) {
  const d = D2(), isNew = !x.id, tpl = x.tpl || "reset";
  const perms = tpl === "custom" ? x.perms : DEL_TPL[tpl][2];
  const step = (n, t, body) => `<div class="delstep"><div class="delstep-n">${n}</div><div style="flex:1;min-width:0"><div style="font-weight:600;margin-bottom:8px">${t}</div>${body}</div></div>`;
  sheet(`<header><h2>${isNew ? "Delegate control" : "Edit delegation"}</h2><p>Recorded in the Audit Log. The person gets the access at their next sign-in to the Admin Center.</p></header><div class="bd">
    ${step(1, "Who", `<select class="in" id="dlw">${d.groups.map((g) => `<option value="g:${g.id}" ${x.who && x.who.k === "g" && x.who.id === g.id ? "selected" : ""}>${esc(g.name)} (group)</option>`).join("")}${d.users.map((u) => `<option value="u:${u.id}" ${x.who && x.who.k === "u" && x.who.id === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select><small class="muted">Giving it to a group is easier to keep track of.</small>`)}
    ${step(2, "Where", `<select class="in" id="dlo">${ouOptions(x.ou || D().ouSel || "ou-staff")}</select><label class="row" style="margin-top:8px"><input type="checkbox" id="dls" ${x.sub !== false ? "checked" : ""}> This OU and every OU inside it</label>`)}
    ${step(3, "What they can do", `<div class="stack" style="gap:4px">${Object.entries(DEL_TPL).map(([k, [l, s]]) => `<label class="mi2 radio" style="border-radius:8px"><input type="radio" name="dlt" value="${k}" data-dlt ${k === tpl ? "checked" : ""}><span><b>${l}</b><small>${s}</small></span></label>`).join("")}</div>
      <div class="delperms ${tpl === "custom" ? "" : "ro"}">${[...PERMS.map((p) => [p[0], p[1]]), ...DEL_EXTRA].map(([k, l]) => `<label class="row" style="font-size:12.5px"><input type="checkbox" value="${k}" ${perms.includes(k) ? "checked" : ""} ${tpl === "custom" ? "" : "disabled"}> ${esc(l)}</label>`).join("")}</div>`)}
    ${step(4, "For how long", `<div class="seg2" id="dlu">${["Permanent", "1 hour", "8 hours", "1 day", "7 days"].map((v) => `<button class="${(x.untilPick || "Permanent") === v ? "on" : ""}" data-act="d-delu" data-v="${v}">${v}</button>`).join("")}</div><label class="f" style="margin-top:10px"><span>Reason (in the Audit Log)</span><input class="in" id="dlr" value="${esc(x.why || "")}" placeholder="For example: ticket #1042"></label>`)}
  </div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-delsave">${isNew ? "Delegate" : "Save"}</button></footer>`, true);
  d.delDraft = Object.assign({}, x, { tpl, perms: [...perms], untilPick: x.untilPick || "Permanent" });
}
function delDraftFromForm() { const dr = D2().delDraft, [k, id] = fv("dlw").split(":"); dr.who = { k, id }; dr.ou = fv("dlo"); dr.sub = fc("dls"); dr.why = fv("dlr"); if (dr.tpl === "custom") dr.perms = [...document.querySelectorAll(".delperms input:checked")].map((i) => i.value); return dr; }

/* ---------- Access Policies (IAM) ---------- */
const IAM_ACTIONS = [["Endpoints", [["endpoint:View", "See endpoints"], ["endpoint:RemoteDesktop", "Remote desktop"], ["endpoint:HelpDeskChat", "Help Desk chat"], ["endpoint:RunActions", "Run actions (restart, refresh, message)"], ["endpoint:ManageSoftware", "Install and remove apps"], ["endpoint:ManageProcesses", "Manage processes"], ["endpoint:ManageServices", "Manage services"], ["endpoint:RunScripts", "Run scripts"], ["endpoint:RemoteShell", "Remote shell"], ["endpoint:BackgroundSession", "Background session"], ["endpoint:ReadLapsPassword", "Read the LAPS password"]]], ["Users", [["user:View", "See users"], ["user:ResetPassword", "Reset passwords"]]]];
const IAM_CONDS = [["Require two-factor sign-in", "Bool", "od:MultiFactorAuthPresent", "true"], ["Only from these networks", "IpAddress", "od:SourceIp", "192.168.0.0/16"], ["Not from these networks", "NotIpAddress", "od:SourceIp", "192.168.0.0/16"], ["Access ends at", "DateLessThan", "od:CurrentTime", "2026-12-31T23:59:00Z"], ["Endpoint OS is", "StringEquals", "od:ResourceOs", "windows"], ["Endpoint is online", "Bool", "od:ResourceOnline", "true"]];
const resLabel = (r) => r === "all" ? "Everything" : r.startsWith("ou:") ? `Endpoints and users in ${ouPath(r.slice(3))}` : r.startsWith("tag:") ? `Endpoints tagged ${r.slice(4)}` : r;
function polJson(p) {
  return JSON.stringify({ Version: "2026-11-28", Statement: p.stmts.map((s, i) => Object.assign({ Sid: `Statement${i + 1}`, Effect: s.eff, Action: s.acts, Resource: [s.res === "all" ? "*" : s.res.startsWith("ou:") ? `odrn:ou/${ouPath(s.res.slice(3))}/*` : `odrn:endpoint/*?tag=${s.res.slice(4)}`] }, s.conds.length ? { Condition: s.conds.reduce((a, [, op, k, v]) => { (a[op] = a[op] || {})[k] = v === "true" ? true : v; return a; }, {}) } : {})) }, null, 2);
}
const princName = (a) => a.k === "u" ? (D().users.find((u) => u.id === a.id) || {}).name : a.k === "g" ? `${(D().groups.find((g) => g.id === a.id) || {}).name} (group)` : `${(D2().iam.roles.find((r) => r.id === a.id) || {}).name} (role)`;
function iamPage() {
  const I = D2().iam, tech = isTech(), T = I.tab;
  const tabs = `<div class="tabs" role="tablist">${[["policies", "Policies"], ["roles", "Roles"], ["sim", "Policy Simulator"]].map(([k, l]) => `<button role="tab" class="${T === k ? "on" : ""}" data-act="d-iamtab" data-t="${k}">${l}</button>`).join("")}</div>`;
  let body = "";
  if (T === "policies") body = `<section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search policies")}<span class="muted" style="font-size:12px"><span data-tcount>${I.pols.length}</span> policies</span></div>
    <table class="t"><thead><tr><th>Policy name</th><th>Type</th><th>Attached to</th><th>Statements</th><th></th></tr></thead><tbody>${I.pols.map((p) => `<tr><td><button class="link" data-act="d-poledit" data-id="${p.id}" style="font-weight:500;color:var(--ink)">${esc(p.name)}</button><div class="muted" style="font-size:11.5px">${esc(p.desc)}</div></td><td>${p.managed ? `<span class="pill">Managed by OpenDirectory</span>` : `<span class="pill acc">Yours</span>`}</td><td class="muted" style="font-size:12px">${p.att.map(princName).join(", ") || "Not attached"}</td><td class="muted" style="font-size:12px">${p.stmts.map((s) => `<span class="${s.eff === "Deny" ? "bad" : "good"}">${s.eff}</span> ${s.acts.includes("*") ? "all actions" : s.acts.length + " action" + (s.acts.length === 1 ? "" : "s")}`).join("<br>")}</td>
      <td class="num" style="white-space:nowrap">${tech ? "" : `<button class="btn sm" data-act="d-polatt" data-id="${p.id}">${ic("link")}Attach</button> ${dirMenu("pol" + p.id, [["d-poledit", "pencil", p.managed ? "View" : "Edit", `data-id="${p.id}"`], ["d-polcopy", "copy", "Make a copy", `data-id="${p.id}"`], p.managed ? null : ["d-poldel", "trash-2", "Delete", `data-id="${p.id}"`, true]])}`}</td></tr>`).join("")}</tbody></table></section>
    ${callout("info", "How policies combine", "Anything not allowed is denied. An explicit Deny in any attached policy always wins over an Allow. Policies attach to users, groups or roles, and to everyone in a group through nested groups.")}`;
  if (T === "roles") body = `<section class="card"><table class="t"><thead><tr><th>Role</th><th>Who can take it</th><th>Session</th><th>Policies</th><th></th></tr></thead><tbody>${I.roles.map((r) => `<tr><td><b style="font-weight:500">${esc(r.name)}</b><div class="muted" style="font-size:11.5px">${esc(r.desc)}</div></td><td class="muted" style="font-size:12px">${r.trusted.map(princName).join(", ")}</td><td class="muted" style="font-size:12px">${r.mfa ? "Two-factor required · " : ""}up to ${fmtMin(r.max)}</td><td class="muted" style="font-size:12px">${I.pols.filter((p) => p.att.some((a) => a.k === "r" && a.id === r.id)).map((p) => p.name).join(", ") || "None"}</td><td class="num">${tech ? "" : `<button class="btn sm ghost" data-act="d-roledel" data-id="${r.id}">Delete</button>`}</td></tr>`).join("")}</tbody></table></section>
    <p class="muted" style="font-size:12.5px">A role is access someone switches into for a while, for example break-glass admin. They pick it in the Admin Center, it lasts for the session limit, and it's in the Audit Log.</p>`;
  if (T === "sim") {
    const s = I.sim, r = simulate(s);
    body = `<div class="grid2" style="align-items:start">${card(`${ic("flask-conical")}Test a request`, `<div class="stack" style="gap:10px">
      <label class="f"><span>Who</span><select class="in" data-sim="who">${D().users.map((u) => `<option value="${u.id}" ${u.id === s.who ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
      <label class="f"><span>Action</span><select class="in" data-sim="act">${IAM_ACTIONS.flatMap(([, a]) => a).map(([k, l]) => `<option value="${k}" ${k === s.act ? "selected" : ""}>${l} · ${k}</option>`).join("")}</select></label>
      <label class="f"><span>On</span><select class="in" data-sim="res">${D().comps.map((c) => `<option ${c.name === s.res ? "selected" : ""}>${c.name}</option>`).join("")}</select></label>
      <label class="row"><input type="checkbox" data-sim="mfa" ${s.mfa ? "checked" : ""}> Signed in with two-factor</label>
      <label class="f"><span>From</span><select class="in" data-sim="ip">${[["192.168.1.40", "Office network · 192.168.1.40"], ["203.0.113.9", "Home or travel · 203.0.113.9"]].map(([v, l]) => `<option value="${v}" ${v === s.ip ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>`)}
      ${card("Result", `<div style="font-size:22px;font-weight:700;margin-bottom:6px" class="${r.ok ? "good" : "bad"}">${r.ok ? "Allowed" : "Denied"}</div><p class="ink2" style="margin:0 0 10px">${esc(r.why)}</p>${r.trail.length ? `<table class="t dense"><tbody>${r.trail.map(([p, i, eff, hit]) => `<tr><td>${esc(p)} · statement ${i + 1}</td><td class="${eff === "Deny" ? "bad" : "good"}">${eff}</td><td class="muted" style="font-size:12px">${hit}</td></tr>`).join("")}</tbody></table>` : ""}`)}</div>`;
  }
  return `<div class="ph"><div><h1>Access Policies</h1><p>Fine-grained access for the Admin Center: JSON policies that allow or deny actions on endpoints and users, attached to users, groups or roles. Delegation of Control covers the common cases; use these for the rest.</p></div>${tech || T === "sim" ? "" : T === "roles" ? `<button class="btn pri" data-act="d-rolenew">${ic("plus")}New role</button>` : `<button class="btn pri" data-act="d-polnew">${ic("plus")}Create policy</button>`}</div>${tabs}${body}`;
}
function simulate(s) {
  const d = D2(), comp = d.comps.find((c) => c.name === s.res) || {}, groups = new Set(), walk = (k, id) => groupsOf(k, id).forEach((g) => { if (!groups.has(g.id)) { groups.add(g.id); walk("g", g.id); } });
  walk("u", s.who);
  const pols = d.iam.pols.filter((p) => p.att.some((a) => (a.k === "u" && a.id === s.who) || (a.k === "g" && groups.has(a.id))));
  const trail = []; let allow = null, deny = null;
  const inOuTree = (ou, target) => { let o = ouById(target); while (o) { if (o.id === ou) return true; o = ouById(o.parent); } return false; };
  pols.forEach((p) => p.stmts.forEach((st, i) => {
    const actOk = st.acts.includes("*") || st.acts.includes(s.act);
    const resOk = st.res === "all" || (st.res.startsWith("ou:") && inOuTree(st.res.slice(3), comp.ou)) || (st.res.startsWith("tag:") && false);
    const failed = st.conds.filter(([, op, k, v]) => k === "od:MultiFactorAuthPresent" ? !s.mfa : k === "od:SourceIp" ? (op === "IpAddress" ? !s.ip.startsWith("192.168.") : s.ip.startsWith("192.168.")) : k === "od:ResourceOs" ? !(comp.os || "").toLowerCase().startsWith(v) : false);
    if (!actOk || !resOk) return;
    const hit = failed.length ? `skipped: ${failed.map((c) => c[0].toLowerCase()).join(", ")}` : "applies";
    trail.push([p.name, i, st.eff, hit]);
    if (!failed.length) { if (st.eff === "Deny") deny = deny || p.name; else allow = allow || p.name; }
  }));
  if (deny) return { ok: false, why: `Explicitly denied by ${deny}. A Deny always wins.`, trail };
  if (allow) return { ok: true, why: `Allowed by ${allow}.`, trail };
  return { ok: false, why: pols.length ? "No attached policy allows this, so it's denied by default." : "No policy is attached to them or their groups, so everything is denied by default.", trail };
}
function polSheet(p, view) {
  const I = D2().iam, ro = p.managed || isTech();
  I.draft = JSON.parse(JSON.stringify(p)); I.view = view || I.view || "visual";
  polSheetDraw(ro);
}
function polSheetDraw(ro) {
  const I = D2().iam, p = I.draft, v = I.view;
  const stmt = (s, i) => `<div class="stmt"><div class="row" style="margin-bottom:8px"><b>Statement ${i + 1}</b><div class="seg2">${["Allow", "Deny"].map((e) => `<button class="${s.eff === e ? "on" : ""}" data-act="d-poleff" data-i="${i}" data-v="${e}" ${ro ? "disabled" : ""}>${e}</button>`).join("")}</div><span style="flex:1"></span>${ro || p.stmts.length < 2 ? "" : `<button class="btn sm ghost" data-act="d-polrmst" data-i="${i}">Remove</button>`}</div>
    <div class="f"><span>Actions</span><label class="row" style="font-size:12.5px"><input type="checkbox" data-pa="${i}" value="*" ${s.acts.includes("*") ? "checked" : ""} ${ro ? "disabled" : ""}> All actions (*)</label>${s.acts.includes("*") ? "" : `<div class="grid2" style="gap:2px 14px;margin-top:4px">${IAM_ACTIONS.map(([grp, acts]) => `<div><div class="muted" style="font-size:11px;margin:4px 0">${grp}</div>${acts.map(([k, l]) => `<label class="row" style="font-size:12.5px" title="${k}"><input type="checkbox" data-pa="${i}" value="${k}" ${s.acts.includes(k) ? "checked" : ""} ${ro ? "disabled" : ""}> ${l}</label>`).join("")}</div>`).join("")}</div>`}</div>
    <label class="f" style="margin-top:8px"><span>On</span><select class="in" data-pr="${i}" ${ro ? "disabled" : ""}><option value="all" ${s.res === "all" ? "selected" : ""}>Everything</option>${D().ous.filter((o) => o.id !== "root").map((o) => `<option value="ou:${o.id}" ${s.res === "ou:" + o.id ? "selected" : ""}>Endpoints and users in ${esc(ouPath(o.id))}</option>`).join("")}<option value="tag:env=prod" ${s.res === "tag:env=prod" ? "selected" : ""}>Endpoints tagged env=prod</option></select></label>
    <div class="f" style="margin-top:8px"><span>Only when</span>${s.conds.map((c, j) => `<div class="row" style="font-size:12.5px"><span class="pill">${esc(c[0])}</span><span class="mono muted" style="font-size:11px">${c[1]} ${c[2]} = ${esc(c[3])}</span>${ro ? "" : `<button class="link" data-act="d-polrmc" data-i="${i}" data-j="${j}">Remove</button>`}</div>`).join("") || `<span class="muted" style="font-size:12px">Always</span>`}${ro ? "" : `<select class="in" data-pc="${i}" style="margin-top:6px"><option value="">Add a condition…</option>${IAM_CONDS.map((c, j) => `<option value="${j}">${c[0]}</option>`).join("")}</select>`}</div></div>`;
  sheet(`<header><h2>${p.id ? (ro ? esc(p.name) : `Edit ${esc(p.name)}`) : "Create policy"}</h2><p>${ro && p.managed ? "Managed by OpenDirectory, so it can't be edited. Make a copy to change it." : "Explicit Deny wins. Anything not allowed is denied."}</p></header><div class="bd">
    <div class="grid2" style="gap:12px;margin-bottom:12px"><label class="f"><span>Policy name</span><input class="in" id="dpn" value="${esc(p.name)}" placeholder="For example BranchHelpDesk" ${ro ? "readonly" : ""}></label><label class="f"><span>Description</span><input class="in" id="dpd" value="${esc(p.desc)}" ${ro ? "readonly" : ""}></label></div>
    <div class="tabs" role="tablist" style="margin:0 0 12px">${[["visual", "Visual editor"], ["json", "JSON"]].map(([k, l]) => `<button role="tab" class="${v === k ? "on" : ""}" data-act="d-polview" data-v="${k}">${l}</button>`).join("")}</div>
    ${v === "json" ? `<pre class="code mono" style="white-space:pre-wrap;font-size:11.5px;max-height:420px;overflow:auto">${esc(polJson(p))}</pre>` : p.stmts.map(stmt).join("") + (ro ? "" : `<button class="btn sm" data-act="d-poladdst">${ic("plus")}Add statement</button>`)}
  </div><footer>${ro ? `<button class="btn pri" data-close>Close</button>` : `<button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-polsave">${p.id ? "Save" : "Create policy"}</button>`}</footer>`, true);
}
function polKeep() { const p = D2().iam.draft; if ($("#dpn")) { p.name = fv("dpn"); p.desc = fv("dpd"); } }

/* ---------- Group Policy ---------- */
const GPO_SETTINGS = [
  ["signin", "Sign-in", "log-in", [["showlast", "Show the last signed-in user on the sign-in screen", "toggle"], ["banner", "Message shown before sign-in", "text", "For example: Authorized use only"], ["pin", "Allow sign-in with a PIN, face or fingerprint", "toggle"]]],
  ["lock", "Screen lock", "lock", [["lock", "Lock the screen after this many idle minutes (0 = never)", "number"], ["wake", "Ask for the password after sleep", "toggle"]]],
  ["enc", "Disk encryption", "hard-drive", [["enc", "Encrypt the system drive (BitLocker, FileVault, LUKS)", "toggle"], ["escrow", "Keep the recovery key in OpenDirectory", "toggle"], ["cipher", "Encryption method", "select", ["XTS-AES 128", "XTS-AES 256"]]]],
  ["upd", "Updates", "download", [["upd", "Install OS updates", "select", ["Automatically", "Download, install in the maintenance window", "Notify only"]], ["window", "Maintenance window", "select", ["Every day 02:00–05:00", "Sun 02:00–05:00", "Weekdays 19:00–22:00"]], ["deadline", "Restart deadline in days", "number"]]],
  ["fw", "Firewall", "shield", [["fw", "Turn on the firewall", "toggle"], ["rdp", "Allow inbound remote desktop from", "text", "For example 10.0.4.0/24"]]],
  ["apps", "Software", "package", [["install", "Install these apps", "text", "Comma separated, from the catalog"], ["block", "Block these programs", "text", "For example cmd.exe, regedit.exe"]]],
  ["wifi", "Wi-Fi", "wifi", [["ssid", "Network name (SSID)", "text"], ["wsec", "Security", "select", ["WPA2-Enterprise (certificate)", "WPA3-Personal", "WPA2-Personal"]], ["wauto", "Connect automatically", "toggle"]]],
  ["drives", "Drive mappings and printers", "hard-drive-download", [["drives", "Map network drives", "text", "S: \\\\SRV-FILE01\\Shared"], ["printers", "Add printers", "text", "\\\\SRV-PRINT01\\Floor2-Color"]]],
  ["browser", "Browser", "globe", [["home", "Home page", "text", "https://intranet.example"], ["ext", "Only allow approved extensions", "toggle"]]],
];
const gpoById = (id) => D2().gpos.find((g) => g.id === id);
const gpoLinks = (g) => D().ous.filter((o) => o.gpos.includes(g.name));
const gpoStatusPill = (s) => s === "Enabled" ? `<span class="pill good">Enabled</span>` : s === "Off" ? `<span class="pill">Off</span>` : `<span class="pill warn">${s}</span>`;
function gposPage() {
  const tech = isTech(), list = D2().gpos;
  return `<div class="ph"><div><h1>Group Policy</h1><p>GPOs set screen lock, encryption, Wi-Fi, software, updates and more on every OS. Link a GPO to an OU and it applies to the users and computers inside.</p></div>${tech ? "" : `<button class="btn pri" data-act="d-gponew">${ic("plus")}New GPO</button>`}</div>
  <section class="card"><div class="mbar" style="padding-top:14px">${sbox("Search GPOs")}<span class="muted" style="font-size:12px"><span data-tcount>${list.length}</span> GPOs</span></div>
  <table class="t"><thead><tr><th>Name</th><th>Linked to</th><th class="num">Settings</th><th>Status</th><th>Modified</th><th></th></tr></thead><tbody>${list.map((g) => { const l = gpoLinks(g); return `<tr><td><button class="link" data-act="d-gpoopen" data-id="${g.id}" style="font-weight:500;color:var(--ink)">${esc(g.name)}</button><div class="muted" style="font-size:11.5px">${esc(g.desc || "")}</div></td><td class="muted" style="font-size:12px">${l.map((o) => esc(o.id === "root" ? DOMAIN : o.name) + (g.enforced.includes(o.id) ? " (enforced)" : "")).join(", ") || `<span class="warn">Not linked</span>`}</td><td class="num">${Object.keys(g.settings).length}</td><td>${gpoStatusPill(g.status)}</td><td class="muted">${esc(g.modified)}</td>
    <td class="num" style="white-space:nowrap"><button class="btn sm" data-act="d-gpoopen" data-id="${g.id}">${tech ? "View" : "Edit"}</button> ${tech ? "" : dirMenu("gpo" + g.id, [["d-gporen", "pencil", "Rename", `data-id="${g.id}"`], ["d-gpocopy", "copy", "Copy", `data-id="${g.id}"`], ["d-gpobak", "archive", "Back up", `data-id="${g.id}"`], ["d-gpodel", "trash-2", "Delete", `data-id="${g.id}"`, true]])}</td></tr>`; }).join("")}</tbody></table></section>`;
}
function gpoPage() {
  const d = D2(), g = gpoById(d.gpoSel) || d.gpos[0], tech = isTech(), T = d.gpoTab;
  const tabs = `<div class="tabs" role="tablist">${[["scope", "Scope"], ["settings", "Settings"], ["details", "Details"]].map(([k, l]) => `<button role="tab" class="${T === k ? "on" : ""}" data-act="d-gpotab" data-t="${k}">${l}</button>`).join("")}</div>`;
  let body = "";
  if (T === "scope") {
    const links = gpoLinks(g);
    body = `<div class="stack">${card("Links", `<table class="t dense"><thead><tr><th>Linked to</th><th>Enforced</th><th></th></tr></thead><tbody>${links.map((o) => `<tr><td>${esc(o.id === "root" ? DOMAIN : ouPath(o.id))}${o.block ? ` <span class="pill warn" title="This OU blocks inherited GPOs">blocks inheritance</span>` : ""}</td><td>${tech ? (g.enforced.includes(o.id) ? "Yes" : "No") : `<label class="row"><input type="checkbox" data-gpoenf="${o.id}" ${g.enforced.includes(o.id) ? "checked" : ""}> ${g.enforced.includes(o.id) ? "Yes, even past blocked inheritance" : "No"}</label>`}</td><td class="num">${tech ? "" : `<button class="btn sm ghost" data-act="d-gpounl" data-ou="${o.id}">Unlink</button>`}</td></tr>`).join("") || `<tr><td class="muted" colspan="3">Not linked anywhere, so it doesn't apply to anything yet.</td></tr>`}</tbody></table>
      ${tech ? "" : `<div class="row" style="padding:10px 14px;flex-wrap:nowrap"><select class="in" id="dgpl">${D().ous.filter((o) => !o.gpos.includes(g.name)).map((o) => `<option value="${o.id}">${esc(o.id === "root" ? DOMAIN : ouPath(o.id))}</option>`).join("")}</select><button class="btn" data-act="d-gpolnk">${ic("link")}Link to this OU</button></div>`}`, { flush: true })}
      ${card("Security filtering", `<p class="muted" style="font-size:12.5px;margin:0 0 8px">The GPO applies only to these users, groups or computers inside the linked OUs.</p><table class="t dense"><tbody>${g.filter.map((f, i) => `<tr><td>${f.k === "auth" ? "Authenticated Users (everyone who signs in)" : esc(princName(f))}</td><td class="num">${tech || g.filter.length < 2 && f.k === "auth" ? "" : `<button class="btn sm ghost" data-act="d-gpofrm" data-i="${i}">Remove</button>`}</td></tr>`).join("")}</tbody></table>
        ${tech ? "" : `<div class="row" style="margin-top:8px;flex-wrap:nowrap"><select class="in" id="dgpf"><option value="auth">Authenticated Users</option>${D().groups.map((x) => `<option value="g:${x.id}">${esc(x.name)} (group)</option>`).join("")}${D().users.map((u) => `<option value="u:${u.id}">${esc(u.name)}</option>`).join("")}</select><button class="btn" data-act="d-gpofadd">${ic("plus")}Add</button></div>`}
        <label class="f" style="margin-top:12px"><span>Only on</span><select class="in" data-gpoos ${tech ? "disabled" : ""}>${[["all", "Every OS"], ["windows", "Windows only"], ["macos", "macOS only"], ["linux", "Linux only"]].map(([k, l]) => `<option value="${k}" ${g.os === k ? "selected" : ""}>${l}</option>`).join("")}</select><small>Like a WMI filter, without writing WMI.</small></label>`)}</div>`;
  }
  if (T === "settings") {
    const cat = GPO_SETTINGS.find((c) => c[0] === d.gpoCat) || GPO_SETTINGS[0];
    const field = ([k, l, type, opt]) => { const v = g.settings[k], set = v !== undefined; const ctl = type === "toggle" ? `<select class="in" data-gs="${k}" ${tech ? "disabled" : ""} style="max-width:200px"><option value="" ${!set ? "selected" : ""}>Not configured</option><option value="true" ${v === true ? "selected" : ""}>On</option><option value="false" ${v === false ? "selected" : ""}>Off</option></select>` : type === "select" ? `<select class="in" data-gs="${k}" ${tech ? "disabled" : ""}><option value="" ${!set ? "selected" : ""}>Not configured</option>${opt.map((o) => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>` : `<input class="in ${type === "number" ? "" : "mono"}" ${type === "number" ? 'type="number" min="0" style="max-width:120px"' : ""} data-gs="${k}" value="${set ? esc(String(v)) : ""}" placeholder="${set ? "" : esc(opt || "Not configured")}" ${tech ? "readonly" : ""}>`;
      return `<div class="gsrow"><div><div style="font-weight:500">${esc(l)}</div><div class="muted" style="font-size:11.5px">${set ? `<span class="good">Configured</span>${tech ? "" : ` · <button class="link" data-act="d-gsclr" data-k="${k}">Clear</button>`}` : "Not configured"}</div></div><div>${ctl}</div></div>`; };
    body = `<div class="grid2" style="grid-template-columns:minmax(180px,230px) minmax(0,1fr);align-items:start"><section class="card"><div class="bd flush" style="padding:6px">${GPO_SETTINGS.map(([k, l, i, f]) => { const n = f.filter((x) => g.settings[x[0]] !== undefined).length; return `<button class="outree ${d.gpoCat === k ? "on" : ""}" data-act="d-gpocat" data-k="${k}" style="padding-left:10px">${ic(i)}<span>${l}</span><em>${n || ""}</em></button>`; }).join("")}</div></section>
      ${card(`${ic(cat[2])}${cat[1]}`, cat[3].map(field).join(""), { sub: "Changes save as you make them and reach endpoints at their next policy refresh (within 15 minutes, or now with Refresh policy)." })}</div>`;
  }
  if (T === "details") body = `<div class="grid2" style="align-items:start">${card("Details", `<dl class="rows"><dt>Status</dt><dd>${tech ? gpoStatusPill(g.status) : `<select class="in" data-gpost style="max-width:260px">${["Enabled", "User settings only", "Computer settings only", "Off"].map((s) => `<option ${g.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>`}</dd><dt>Description</dt><dd>${tech ? esc(g.desc || "—") : `<input class="in" data-gpodesc value="${esc(g.desc || "")}">`}</dd><dt>Version</dt><dd>${g.ver}</dd><dt>Modified</dt><dd>${esc(g.modified)}</dd><dt>Unique ID</dt><dd class="mono" style="font-size:11.5px">{${(g.id + "5f2c-9b1e-4a7d-8e30-c1d2a4f6b7e9").slice(0, 36).toUpperCase()}}</dd></dl>`)}
    ${card("What it sets", Object.keys(g.settings).length ? `<table class="t dense"><tbody>${Object.entries(g.settings).map(([k, v]) => { const f = GPO_SETTINGS.flatMap((c) => c[3].map((x) => [c[1], ...x])).find((x) => x[1] === k) || ["", k, k]; return `<tr><td class="muted" style="font-size:12px">${esc(f[0])}</td><td>${esc(f[2])}</td><td><b style="font-weight:500">${v === true ? "On" : v === false ? "Off" : esc(String(v))}</b></td></tr>`; }).join("")}</tbody></table>` : `<p class="muted" style="margin:0">Nothing configured yet.</p>`, { flush: !!Object.keys(g.settings).length })}</div>`;
  return `<div style="margin-bottom:6px"><a class="acc" href="#gpos" style="font-size:13px">‹ Group Policy</a></div>
  <div class="ph"><div><h1>${esc(g.name)} ${gpoStatusPill(g.status)}</h1><p>${esc(g.desc || "No description")} · linked to ${gpoLinks(g).length} OU${gpoLinks(g).length === 1 ? "" : "s"} · ${Object.keys(g.settings).length} settings</p></div>${tech ? "" : `<div class="row"><button class="btn" data-act="d-gpobak" data-id="${g.id}">${ic("archive")}Back up</button>${dirMenu("gpoh" + g.id, [["d-gporen", "pencil", "Rename", `data-id="${g.id}"`], ["d-gpocopy", "copy", "Copy", `data-id="${g.id}"`], ["d-gpodel", "trash-2", "Delete", `data-id="${g.id}"`, true]])}</div>`}</div>${tabs}${body}`;
}
const gpoTouch = (g) => { g.ver++; g.modified = "Just now"; };

/* ---------- actions ---------- */
Object.assign(DIR, {
  "d-unew": (x) => { S.menu2 = null; D().newOu = x.ou || (S.route === "ous" ? D().ouSel : null); userSheet(null); },
  "d-ucreate": () => {
    const f = readUserForm(true, null);
    if (!f.first) return toast("Enter at least a first name.");
    if (!f.upnName) return toast("Enter a sign-in name.");
    if (D().users.some((u) => u.upnName === f.upnName && u.upnDom === f.upnDom)) return toast(`${f.upnName}@${f.upnDom} is taken. Pick another sign-in name.`);
    if (D().users.some((u) => u.sam === f.sam)) { if (D2().naming.conflict === "ask") return toast(`The logon name ${f.sam} is taken. Pick another.`); f.sam = uniqueSam(f.sam, null); }
    if (fv("dupw").length < 12) return toast("The password needs at least 12 characters.");
    if (f.dept && !(D2().depts[f.org] || []).includes(f.dept)) (D2().depts[f.org] = D2().depts[f.org] || []).push(f.dept);
    const gs = pickedGroups();
    const u = Object.assign({ id: did("u"), name: f.display || `${f.first} ${f.last}`.trim(), status: fc("duen") ? "Active" : "Disabled", seen: "Never", mustChange: fc("dumc") }, f);
    D().users.push(u); gs.forEach((gid) => { const g = D().groups.find((y) => y.id === gid); if (g) g.members.push({ k: "u", id: u.id }); });
    if (!USERS.some((r) => r[0] === u.name)) USERS.push([u.name, u.sam, u.dept || "—", ouPath(u.ou).split("/")[0], u.status, "Never"]);
    closeSheet(); render(); dToast(`Created ${u.name}: ${u.upnName}@${u.upnDom}, ${AD_DOMAINS[u.org].netbios}\\${u.sam}, in ${gs.length || "no"} group${gs.length === 1 ? "" : "s"}.`);
  },
  "d-utab": (x) => { DIR["d-usave"]({ id: D().uId, keep: true }); userSheet(D().users.find((y) => y.id === D().uId), x.t); },
  "d-usave": (x) => {
    const u = D().users.find((y) => y.id === x.id); if (!u) return;
    const t = D().uTab;
    if (t === "general" && $("#duf")) { const f = readUserForm(false, u.id); if (D().users.some((y) => y.id !== u.id && y.sam === f.sam)) return toast(`The logon name ${f.sam} is taken.`); if (f.dept && !(D2().depts[u.org] || []).includes(f.dept)) (D2().depts[u.org] = D2().depts[u.org] || []).push(f.dept); delete f.org; Object.assign(u, f); u.name = f.display || u.name; }
    if (t === "groups" && $(".gpick")) { const want = new Set(pickedGroups()); D().groups.forEach((g) => { const has = g.members.some((m) => m.k === "u" && m.id === u.id); if (want.has(g.id) && !has) g.members.push({ k: "u", id: u.id }); if (!want.has(g.id) && has) g.members = g.members.filter((m) => !(m.k === "u" && m.id === u.id)); }); }
    if (t === "security" && $("#duen")) { u.mustChange = fc("dumc"); u.status = fc("duen") ? (u.status === "Disabled" ? "Active" : u.status) : "Disabled"; }
    if (x.keep) return;
    closeSheet(); render(); dToast(`Saved ${u.name}.`);
  },
  // domains & naming
  "d-domnew": () => sheet(`<header><h2>Add a domain</h2><p>People in that company can then sign in with it, and it can be used for email.</p></header><div class="bd"><label class="f"><span>Domain name</span><input class="in mono" id="ddn" placeholder="contoso-labs.example"></label><label class="f" style="margin-top:12px"><span>Company</span><select class="in" id="ddo">${ORGS.map((o) => `<option value="${o.id}" ${o.id === (S.org || "contoso") ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select></label><div class="stack" style="gap:6px;margin-top:12px"><label class="row"><input type="checkbox" id="ddu" checked> Use for sign-in names</label><label class="row"><input type="checkbox" id="dde" checked> Use for email addresses</label></div></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-domadd">Add domain</button></footer>`),
  "d-domadd": () => { const n = fv("ddn").toLowerCase(); if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(n)) return toast("Enter a domain like contoso-labs.example."); if (D2().domains.some((x) => x.name === n)) return toast(`${n} is already added.`); const dm = { name: n, org: fv("ddo"), kind: "upn", verified: false, upn: fc("ddu"), email: fc("dde"), def: false, txt: "od-verify=" + Math.random().toString(36).slice(2, 6).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase() }; D2().domains.push(dm); render(); DIR["d-domtxt"]({ n }); dToast(`Added ${n}. Add the DNS record to verify it.`); },
  "d-domtxt": (x) => { S.menu2 = null; render(); const dm = D2().domains.find((y) => y.name === x.n); const txt = dm.txt || "od-verify=VERIFIED"; sheet(`<header><h2>Verify ${esc(dm.name)}</h2><p>Add this TXT record at your DNS provider. Checking usually works within a few minutes.</p></header><div class="bd"><table class="t dense"><tbody><tr><td class="muted">Type</td><td class="mono">TXT</td></tr><tr><td class="muted">Name</td><td class="mono">@ (${esc(dm.name)})</td></tr><tr><td class="muted">Value</td><td><div class="code"><span class="mono">${esc(txt)}</span><button class="btn sm" data-copy="${esc(txt)}">${ic("copy")}Copy</button></div></td></tr></tbody></table></div><footer><button class="btn" data-close>Close</button>${dm.verified ? "" : `<button class="btn pri" data-act="d-domverify" data-n="${esc(dm.name)}">Check now</button>`}</footer>`); },
  "d-domverify": (x) => { const dm = D2().domains.find((y) => y.name === x.n); dm.verified = true; closeSheet(); render(); dToast(`${dm.name} is verified. People in ${orgName(dm.org)} can now sign in with it.`); },
  "d-domdef": (x) => { const dm = D2().domains.find((y) => y.name === x.n); D2().domains.forEach((y) => { if (y.org === dm.org) y.def = false; }); dm.def = true; S.menu2 = null; render(); dToast(`New users in ${orgName(dm.org)} get @${dm.name} sign-in names by default.`); },
  "d-domdel": (x) => { const n = D().users.filter((u) => u.upnDom === x.n).length; S.menu2 = null; if (n) { render(); return toast(`${n} user${n === 1 ? "" : "s"} sign in with @${x.n}. Change their sign-in names first.`); } D2().domains = D2().domains.filter((y) => y.name !== x.n); render(); dToast(`Removed ${x.n}.`); },
  "d-deptadd": (x) => sheet(`<header><h2>Add a department</h2><p>For ${esc(orgName(x.o))}.</p></header><div class="bd"><label class="f"><span>Department</span><input class="in" id="ddp"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-deptsave" data-o="${x.o}">Add</button></footer>`),
  "d-deptsave": (x) => { const v = fv("ddp"); if (!v) return toast("Enter a name."); const l = D2().depts[x.o] = D2().depts[x.o] || []; if (!l.includes(v)) l.push(v); l.sort(); closeSheet(); render(); toast(`Added ${v}.`); },
  "d-deptdel": (x) => { D2().depts[x.o] = D2().depts[x.o].filter((v) => v !== x.v); render(); toast(`Removed ${x.v}. People already in it keep it until you change them.`); },
  // delegation
  "d-delnew": () => { S.menu2 = null; delSheet({}); },
  "d-deledit": (x) => { S.menu2 = null; render(); const dl = D2().dels.find((y) => y.id === x.id); delSheet(Object.assign({}, dl, { untilPick: dl.until ? "1 day" : "Permanent" })); },
  "d-delu": (x) => { const dr = delDraftFromForm(); dr.untilPick = x.v; delSheet(dr); },
  "d-delsave": () => { const dr = delDraftFromForm(); if (!dr.perms.length) return toast("Pick at least one permission."); dr.until = dr.untilPick === "Permanent" ? "" : `In ${dr.untilPick}`; const d = D2(); if (dr.id) Object.assign(d.dels.find((y) => y.id === dr.id), dr); else d.dels.push(Object.assign(dr, { id: did("dl"), by: ME(), when: "Just now" })); closeSheet(); render(); dToast(`${whoName(dr.who)} now has ${dr.tpl === "custom" ? `${dr.perms.length} permission${dr.perms.length === 1 ? "" : "s"}` : DEL_TPL[dr.tpl][0]} on ${ouLabel(dr.ou, dr.sub)}${dr.until ? ", until " + dr.untilPick.toLowerCase() + " from now" : ""}.`); },
  "d-delrm": (x) => { const d = D2(), dl = d.dels.find((y) => y.id === x.id); d.dels = d.dels.filter((y) => y !== dl); S.menu2 = null; render(); dToast(`Removed ${whoName(dl.who)}'s delegation on ${ouLabel(dl.ou, dl.sub)}.`); },
  // access policies
  "d-iamtab": (x) => { D2().iam.tab = x.t; render(); },
  "d-polnew": () => { S.menu2 = null; polSheet({ name: "", desc: "", managed: false, stmts: [{ eff: "Allow", acts: [], res: "all", conds: [] }], att: [] }, "visual"); },
  "d-poledit": (x) => { S.menu2 = null; render(); polSheet(D2().iam.pols.find((y) => y.id === x.id), "visual"); },
  "d-polcopy": (x) => { S.menu2 = null; const p = D2().iam.pols.find((y) => y.id === x.id); const c = JSON.parse(JSON.stringify(p)); c.id = did("p"); c.name = p.name + "Copy"; c.managed = false; c.att = []; D2().iam.pols.push(c); render(); polSheet(c, "visual"); toast(`Made a copy: ${c.name}.`); },
  "d-poldel": (x) => { S.menu2 = null; const I = D2().iam, p = I.pols.find((y) => y.id === x.id); I.pols = I.pols.filter((y) => y !== p); render(); dToast(`Deleted ${p.name}. ${p.att.length ? `It was attached to ${p.att.length}.` : ""}`); },
  "d-polview": (x) => { polKeep(); D2().iam.view = x.v; polSheetDraw(false); },
  "d-poleff": (x) => { polKeep(); D2().iam.draft.stmts[+x.i].eff = x.v; polSheetDraw(false); },
  "d-poladdst": () => { polKeep(); D2().iam.draft.stmts.push({ eff: "Allow", acts: [], res: "all", conds: [] }); polSheetDraw(false); },
  "d-polrmst": (x) => { polKeep(); D2().iam.draft.stmts.splice(+x.i, 1); polSheetDraw(false); },
  "d-polrmc": (x) => { polKeep(); D2().iam.draft.stmts[+x.i].conds.splice(+x.j, 1); polSheetDraw(false); },
  "d-polsave": () => { polKeep(); const I = D2().iam, p = I.draft; if (!/^[A-Za-z0-9+=,.@_-]{1,64}$/.test(p.name)) return toast("Give it a name: letters, numbers and + = , . @ _ - only, no spaces."); if (p.stmts.some((s) => !s.acts.length)) return toast("Each statement needs at least one action."); if (I.pols.some((y) => y.name === p.name && y.id !== p.id)) return toast(`There's already a policy called ${p.name}.`); if (p.id) Object.assign(I.pols.find((y) => y.id === p.id), p); else I.pols.push(Object.assign(p, { id: did("p") })); closeSheet(); render(); dToast(`Saved ${p.name}.${p.att.length ? "" : " Attach it to a user, group or role so it takes effect."}`); },
  "d-polatt": (x) => { S.menu2 = null; const p = D2().iam.pols.find((y) => y.id === x.id); sheet(`<header><h2>Attach ${esc(p.name)}</h2><p>It takes effect at their next request.</p></header><div class="bd"><table class="t dense"><tbody>${p.att.map((a, i) => `<tr><td>${esc(princName(a))}</td><td class="num"><button class="btn sm ghost" data-act="d-poldet" data-id="${p.id}" data-i="${i}">Detach</button></td></tr>`).join("") || `<tr><td class="muted">Not attached to anyone yet.</td></tr>`}</tbody></table><div class="row" style="margin-top:10px;flex-wrap:nowrap"><select class="in" id="dpat">${D().groups.map((g) => `<option value="g:${g.id}">${esc(g.name)} (group)</option>`).join("")}${D2().iam.roles.map((r) => `<option value="r:${r.id}">${esc(r.name)} (role)</option>`).join("")}${D().users.map((u) => `<option value="u:${u.id}">${esc(u.name)}</option>`).join("")}</select><button class="btn" data-act="d-polattgo" data-id="${p.id}">${ic("link")}Attach</button></div></div><footer><button class="btn pri" data-close>Done</button></footer>`); },
  "d-polattgo": (x) => { const p = D2().iam.pols.find((y) => y.id === x.id), [k, id] = fv("dpat").split(":"); if (p.att.some((a) => a.k === k && a.id === id)) return toast("Already attached there."); p.att.push({ k, id }); render(); DIR["d-polatt"](x); dToast(`Attached ${p.name} to ${princName({ k, id })}.`); },
  "d-poldet": (x) => { const p = D2().iam.pols.find((y) => y.id === x.id), a = p.att.splice(+x.i, 1)[0]; render(); DIR["d-polatt"](x); dToast(`Detached ${p.name} from ${princName(a)}.`); },
  "d-rolenew": () => sheet(`<header><h2>New role</h2><p>Access people switch into for a while.</p></header><div class="bd"><label class="f"><span>Role name</span><input class="in" id="drn" placeholder="For example NightShiftOperator"></label><label class="f" style="margin-top:12px"><span>Description</span><input class="in" id="drd"></label><label class="f" style="margin-top:12px"><span>Who can take it</span><select class="in" id="drw">${D().groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></label><label class="f" style="margin-top:12px"><span>Lasts up to</span><select class="in" id="drm">${[[60, "1 hour"], [240, "4 hours"], [480, "8 hours"]].map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label><label class="row" style="margin-top:12px"><input type="checkbox" id="drf" checked> Require two-factor sign-in to take it</label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-rolesave">Create role</button></footer>`),
  "d-rolesave": () => { const n = fv("drn"); if (!n) return toast("Enter a role name."); D2().iam.roles.push({ id: did("r"), name: n, desc: fv("drd"), trusted: [{ k: "g", id: fv("drw") }], mfa: fc("drf"), max: +fv("drm"), pols: [] }); closeSheet(); render(); dToast(`Created the role ${n}. Attach a policy to it to give it access.`); },
  "d-roledel": (x) => { const I = D2().iam, r = I.roles.find((y) => y.id === x.id); I.roles = I.roles.filter((y) => y !== r); I.pols.forEach((p) => { p.att = p.att.filter((a) => !(a.k === "r" && a.id === r.id)); }); render(); dToast(`Deleted the role ${r.name}.`); },
  // group policy
  "d-gponew": () => { S.menu2 = null; sheet(`<header><h2>New GPO</h2><p>Create it, link it to an OU, then choose its settings.</p></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="dgpn" placeholder="For example Finance Printers"></label><label class="f" style="margin-top:12px"><span>Description</span><input class="in" id="dgpd"></label><label class="f" style="margin-top:12px"><span>Start from</span><select class="in" id="dgps"><option value="">Empty</option>${D2().gpos.map((g) => `<option value="${g.id}">A copy of ${esc(g.name)}</option>`).join("")}</select></label><label class="f" style="margin-top:12px"><span>Link it to</span><select class="in" id="dgpl2"><option value="">Don't link it yet</option>${ouOptions(S.route === "ous" ? D().ouSel : "")}</select></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-gpocreate">Create and edit</button></footer>`); },
  "d-gpocreate": () => { const n = fv("dgpn"); if (!n) return toast("Enter a name."); if (D2().gpos.some((g) => g.name.toLowerCase() === n.toLowerCase())) return toast(`There's already a GPO called ${n}.`); const src = gpoById(fv("dgps")); const g = { id: did("gp"), name: n, desc: fv("dgpd"), status: "Enabled", filter: src ? JSON.parse(JSON.stringify(src.filter)) : [{ k: "auth" }], os: src ? src.os : "all", enforced: [], ver: 1, modified: "Just now", settings: src ? { ...src.settings } : {} }; D2().gpos.push(g); const ou = fv("dgpl2"); if (ou) ouById(ou).gpos.push(g.name); D2().gpoSel = g.id; D2().gpoTab = "settings"; closeSheet(); go("gpo"); dToast(`Created ${g.name}${ou ? ` and linked it to ${ouPath(ou)}` : ""}.`); },
  "d-gpoopen": (x) => { S.menu2 = null; D2().gpoSel = x.id; D2().gpoTab = D2().gpoTab || "scope"; go("gpo"); },
  "d-gpotab": (x) => { D2().gpoTab = x.t; render(); },
  "d-gpocat": (x) => { D2().gpoCat = x.k; render(); },
  "d-gsclr": (x) => { const g = gpoById(D2().gpoSel); delete g.settings[x.k]; gpoTouch(g); render(); },
  "d-gpolnk": () => { const g = gpoById(D2().gpoSel), ou = fv("dgpl"); if (!ou) return; ouById(ou).gpos.push(g.name); gpoTouch(g); render(); dToast(`Linked ${g.name} to ${ouPath(ou)}.`); },
  "d-gpounl": (x) => { const g = gpoById(D2().gpoSel), o = ouById(x.ou); o.gpos = o.gpos.filter((n) => n !== g.name); g.enforced = g.enforced.filter((y) => y !== o.id); render(); dToast(`Unlinked ${g.name} from ${ouPath(o.id)}.`); },
  "d-gpofadd": () => { const g = gpoById(D2().gpoSel), v = fv("dgpf"); const f = v === "auth" ? { k: "auth" } : { k: v.split(":")[0], id: v.split(":")[1] }; if (g.filter.some((y) => y.k === f.k && y.id === f.id)) return toast("Already in the list."); if (f.k !== "auth") g.filter = g.filter.filter((y) => y.k !== "auth"); g.filter.push(f); gpoTouch(g); render(); dToast(`${g.name} now applies only to the listed users and groups.`); },
  "d-gpofrm": (x) => { const g = gpoById(D2().gpoSel); g.filter.splice(+x.i, 1); if (!g.filter.length) g.filter = [{ k: "auth" }]; gpoTouch(g); render(); },
  "d-gporen": (x) => { S.menu2 = null; render(); const g = gpoById(x.id); sheet(`<header><h2>Rename ${esc(g.name)}</h2><p>Links stay as they are.</p></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="dgpn" value="${esc(g.name)}"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="d-gporensave" data-id="${g.id}">Save</button></footer>`); },
  "d-gporensave": (x) => { const g = gpoById(x.id), n = fv("dgpn"); if (!n) return toast("Enter a name."); D().ous.forEach((o) => { o.gpos = o.gpos.map((y) => (y === g.name ? n : y)); }); g.name = n; gpoTouch(g); closeSheet(); render(); dToast(`Renamed to ${n}.`); },
  "d-gpocopy": (x) => { S.menu2 = null; const g = gpoById(x.id); const c = JSON.parse(JSON.stringify(g)); c.id = did("gp"); c.name = `Copy of ${g.name}`; c.enforced = []; c.ver = 1; c.modified = "Just now"; D2().gpos.push(c); render(); dToast(`Copied to ${c.name}. It isn't linked anywhere yet.`); },
  "d-gpobak": (x) => { S.menu2 = null; render(); toast(`Backed up ${gpoById(x.id).name}. Restore it from Backup & Restore.`); },
  "d-gpodel": (x) => { S.menu2 = null; const g = gpoById(x.id), n = gpoLinks(g).length; render(); sheet(`<header><h2>Delete ${esc(g.name)}?</h2><p>${n ? `It's linked to ${n} OU${n === 1 ? "" : "s"}; the links go too, and its settings stop applying at the next policy refresh.` : "It isn't linked anywhere."}</p></header><div class="bd"><p class="ink2" style="margin:0">Back it up first if you might want it again.</p></div><footer><button class="btn" data-close>Cancel</button><button class="btn dng" data-act="d-gpodelgo" data-id="${g.id}">Delete</button></footer>`); },
  "d-gpodelgo": (x) => { const g = gpoById(x.id); D().ous.forEach((o) => { o.gpos = o.gpos.filter((y) => y !== g.name); }); D2().gpos = D2().gpos.filter((y) => y !== g); closeSheet(); if (S.route === "gpo") go("gpos"); else render(); dToast(`Deleted ${g.name}.`); },
});
// Form fields that change state as you type or pick.
function dirChange(e) {
  const t = e.target, d = t.dataset;
  if (d.du !== undefined && t.id === "duco") { const f = readUserForm(true, null); userSheetKeep(f); return true; }
  if (d.du !== undefined || t.id === "dud") { const prev = $("#duprev"); const isNew = !D().uId; const f = readUserForm(isNew, D().uId); if (prev) { prev.innerHTML = adPreview(f, f.org); icons(); } return true; }
  if (d.dn !== undefined) { D2().naming[d.dn] = t.value; render(); toast("Naming rule saved. Applies to new users."); return true; }
  if (d.dlt !== undefined) { const dr = delDraftFromForm(); dr.tpl = t.value; dr.perms = t.value === "custom" ? dr.perms : [...DEL_TPL[t.value][2]]; delSheet(dr); return true; }
  if (d.pa !== undefined) { polKeep(); const s = D2().iam.draft.stmts[+d.pa]; if (t.value === "*") s.acts = t.checked ? ["*"] : []; else s.acts = t.checked ? [...s.acts.filter((a) => a !== "*"), t.value] : s.acts.filter((a) => a !== t.value); polSheetDraw(false); return true; }
  if (d.pr !== undefined) { polKeep(); D2().iam.draft.stmts[+d.pr].res = t.value; polSheetDraw(false); return true; }
  if (d.pc !== undefined) { if (t.value === "") return true; polKeep(); D2().iam.draft.stmts[+d.pc].conds.push([...IAM_CONDS[+t.value]]); polSheetDraw(false); return true; }
  if (d.sim !== undefined) { const s = D2().iam.sim; s[d.sim] = d.sim === "mfa" ? t.checked : t.value; render(); return true; }
  if (d.gs !== undefined) { const g = gpoById(D2().gpoSel), def = GPO_SETTINGS.flatMap((c) => c[3]).find((x) => x[0] === d.gs); let v = t.value; if (v === "") delete g.settings[d.gs]; else g.settings[d.gs] = def[2] === "toggle" ? v === "true" : def[2] === "number" ? +v : v; gpoTouch(g); render(); return true; }
  if (d.gpoenf !== undefined) { const g = gpoById(D2().gpoSel); g.enforced = t.checked ? [...g.enforced, d.gpoenf] : g.enforced.filter((y) => y !== d.gpoenf); gpoTouch(g); render(); dToast(t.checked ? `${g.name} is enforced on ${ouPath(d.gpoenf)}. OUs below can't block it.` : `${g.name} is no longer enforced there.`); return true; }
  if (d.gpoos !== undefined) { const g = gpoById(D2().gpoSel); g.os = t.value; gpoTouch(g); render(); return true; }
  if (d.gpost !== undefined) { const g = gpoById(D2().gpoSel); g.status = t.value; gpoTouch(g); render(); dToast(`${g.name}: ${t.value}.`); return true; }
  if (d.gpodesc !== undefined) { const g = gpoById(D2().gpoSel); g.desc = t.value; gpoTouch(g); render(); return true; }
  return false;
}
function userSheetKeep(f) { userSheet(null); ["duf", "dul"].forEach((id) => { const el = $("#" + id); if (el) el.value = id === "duf" ? f.first : f.last; }); const co = $("#duco"); if (co) co.value = f.org; userSheetRefreshOrg(f.org, f); }
function userSheetRefreshOrg(org, f) {
  // Rebuild the company-specific lists after switching company.
  const x = { first: f.first, last: f.last, ou: f.ou, org, title: f.title };
  const box = $(".sheet .bd"); if (!box) return; const picked = pickedGroups();
  box.innerHTML = userForm(x, true) + box.innerHTML.slice(box.innerHTML.indexOf('<div class="stack" style="gap:8px;margin-top:12px">'));
  document.querySelectorAll(".gpick input").forEach((i) => { i.checked = picked.includes(i.value); }); icons(); readUserForm(true, null); const p = $("#duprev"); if (p) p.innerHTML = adPreview(readUserForm(true, null), org);
}
function dirInput(e) {
  const t = e.target;
  if (t.dataset.gq !== undefined) { const q = t.value.trim().toLowerCase(); document.querySelectorAll(".gpick-i").forEach((r) => { r.style.display = !q || r.dataset.gname.includes(q) ? "" : "none"; }); return true; }
  if (t.dataset.du !== undefined) { if (t.dataset.auto === undefined && t.tagName === "INPUT") t.dataset.touched = "1"; const f = readUserForm(!D().uId, D().uId); const p = $("#duprev"); if (p) { p.innerHTML = adPreview(f, f.org); icons(); } return true; }
  return false;
}

PAGES.delegation = delegationPage; PAGES.gpos = gposPage; PAGES.domains = domainsPage; PAGES.iam = iamPage; PAGES.gpo = gpoPage;

/* ---------- render ---------- */
/* ---------- Adaptive layout: Window switch ----------
   Same breakpoints as apps/window-shapes.json (and the real apps). "Fit"
   uses this browser window, so dragging it narrower or shorter switches
   layouts live, like the real app. */
const WIN_BP = { compact: 600, expanded: 840, extraLarge: 1600, veryShort: 360, short: 480, tallMaxAspect: 0.62, tallMaxWidth: 840 };
const WINDOW_SHAPES = [["fit", "Fit", null], ["narrow", "Narrow", [390, 844]], ["medium", "Medium", [720, 1000]], ["wide", "Wide", [1280, 800]], ["very-wide", "Very wide", [2200, 1000]], ["short-wide", "Short", [844, 390]], ["very-short", "Very short", [1200, 330]]];
function shapeOf(w, h) {
  if (h < WIN_BP.veryShort) return "very-short";
  if (h < WIN_BP.short) return "short-wide";
  if (w < WIN_BP.compact || (w / h <= WIN_BP.tallMaxAspect && w < WIN_BP.tallMaxWidth)) return "narrow";
  if (w < WIN_BP.expanded) return "medium";
  if (w < WIN_BP.extraLarge) return "wide";
  return "very-wide";
}
function applyWindow() {
  const f = $("#frame"); if (!f) return;
  // The strip wraps onto a second row in narrow browser windows; the app starts below it.
  const sh = Math.ceil($(".strip")?.getBoundingClientRect().height || 38);
  document.documentElement.style.setProperty("--strip", sh + "px"); document.documentElement.style.setProperty("--strip-h", sh + "px");
  const preset = (WINDOW_SHAPES.find(([k]) => k === (S.win || "fit")) || [])[2];
  let w, h;
  if (preset) {
    [w, h] = preset;
    const fs = Math.min(1, (innerWidth - 24) / w, (innerHeight - sh - 24) / h);
    f.style.setProperty("--fw", w + "px"); f.style.setProperty("--fh", h + "px"); f.style.setProperty("--fs", fs);
  } else { w = innerWidth; h = innerHeight - sh; }
  f.classList.toggle("winsize", !!preset); document.body.classList.toggle("framed", !!preset);
  const shape = shapeOf(w, h), nav = shape === "narrow" ? "bottom" : shape === "wide" || shape === "very-wide" ? "sidebar" : "rail";
  f.dataset.shape = shape; f.dataset.nav = nav; f.classList.toggle("more-open", !!S.moreNav && nav !== "sidebar");
  let lab = $(".winlabel"); if (!lab) { lab = document.createElement("div"); lab.className = "winlabel"; document.body.appendChild(lab); }
  lab.textContent = preset ? `${w} × ${h} · ${shape.replace("-", " ")} layout` : "";
  const ws = $("#wins"); if (ws) ws.innerHTML = WINDOW_SHAPES.map(([k, l]) => `<button class="${(S.win || "fit") === k ? "on" : ""}" data-win="${k}">${l}</button>`).join("");
}
// The strip's dropdowns: Screen and Data.
document.addEventListener("change", (e) => {
  if (e.target.id === "roles") { e.stopPropagation(); setRole(e.target.value); }
  else if (e.target.id === "screens") { e.stopPropagation(); go(e.target.value); }
  else if (e.target.id === "states") { e.stopPropagation(); S.state = e.target.value; render(); }
  else if (e.target.id === "themes") { e.stopPropagation(); S.theme = e.target.value; S.cmode = null; saveLook(); render(); }
}, true);
addEventListener("resize", () => { const was = $("#frame")?.dataset.shape; applyWindow(); if ($("#frame")?.dataset.shape !== was) icons(); });
// Closes a menu the way its own button would: every menu opens from a button next to it.
function closeMenu(m) {
  const t = m.parentElement && [...m.parentElement.children].find((c) => c !== m && c.matches("[data-act], button"));
  if (t) t.click(); else { S.menu2 = null; render(); }
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const m = [...document.querySelectorAll(".menu2")].find((x) => x.getBoundingClientRect().width);
  if (m) { e.stopImmediatePropagation(); closeMenu(m); }
}, true);
document.addEventListener("click", (e) => {
  const w = e.target.closest("[data-win]"); if (w) { S.win = w.dataset.win; S.moreNav = false; applyWindow(); e.stopPropagation(); return; }
  const mc = e.target.closest(".menu2 > .mclose") ? e.target.closest(".menu2") : e.target.classList && e.target.classList.contains("menu2") ? e.target : null;
  if (mc) { e.stopPropagation(); e.preventDefault(); closeMenu(mc); return; }
  const m = e.target.closest("[data-more-nav]"); if (m) { S.moreNav = !S.moreNav; applyWindow(); e.stopPropagation(); return; }
  if (S.moreNav && e.target.closest("aside.side a[href]")) { S.moreNav = false; applyWindow(); }
}, true);

function render() {
  applyLook();
  applyWindow();
  $("#screens").innerHTML = SCREENS.filter(([k]) => !routeOff(k)).map(([k, l]) => `<option value="${k}"${S.route === k ? " selected" : ""}>${l}</option>`).join("") + (SCREENS.some(([k]) => k === S.route) ? "" : `<option selected disabled>Other page</option>`);
  $("#roles").innerHTML = [["admin", "Domain Admin", "Full IT management: directory, endpoints and the service desk (tickets, calendar, chat, docs, billing)"], ["server", "Endpoints only", "A Domain Admin on a Management Server in Server mode: directory, endpoints, Group Policy and server roles. No tickets or other service desk tools (Settings > Features)"], ["tech", "Help Desk", "Help Desk Tier 1: tickets and remote support with limited permissions"], ["remote", "Remote only", "Remote access only, a custom role made in Delegation of Control: see endpoints and remote desktop into them with the user's OK. Nothing else"]].map(([k, l, t]) => `<option value="${k}" title="${t}"${(k === "server" ? S.role === "admin" && serverMode() : k === "admin" ? S.role === "admin" && !serverMode() : S.role === k) ? " selected" : ""}>${l}</option>`).join("");
  $("#states").innerHTML = ["normal", "empty", "loading", "error"].map((k) => `<option value="${k}"${S.state === k ? " selected" : ""}>${k[0].toUpperCase() + k.slice(1)}</option>`).join("");
  $("#themes").innerHTML = [["system", "System"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => `<option value="${k}"${S.theme === k ? " selected" : ""}>${l}</option>`).join("");
  const r = S.route;
  const page = r === "security" ? securityPage() : r === "linked-devices" ? devicesPage() : r === "endpoint" ? endpointPage() : r === "endpoints" ? endpointsPage() : r === "overview" ? (featOn("tickets") ? overviewPage() : serverOverviewPage()) : r === "users" ? dirUsersPage() : r === "helpdesk" ? helpdeskPage() : r === "audit" ? auditPage() : r === "profile" ? profilePage() : r === "tickets" ? ticketsPage() : r === "orgs" ? orgsPage() : r === "user" ? userPage() : r === "notif" ? notifPage() : r === "reports" ? reportsPage() : r === "calendar" ? calendarPage() : r === "billing" ? billingPage() : r === "kb" || r === "docs" ? docsPage() : r === "passwords" ? passwordsPage() : r === "company" ? companyPage() : r === "remote-rules" ? rulesPage() : r === "learn" ? learnPage() : PAGES[r] ? PAGES[r]() : r === "replicas" ? replicasPage() : r === "remote-access" ? remoteAccessPage() : r === "endpoint-notif" ? endpointNotifPage() : r === "endpoint-protection" ? epProtPage() : r === "features" ? featuresPage() : r === "updates" ? updatesPage() : r === "appearance" ? appearancePage() : r === "app-icon" ? iconConceptsPage() : r === "backups" ? backupsPage() : r === "mobile-app" ? mobilePage() : r === "netsvc" ? netsvcPage() : r === "replication" ? replPage() : null;
  const m0 = $("#main"), keepTop = m0 && S._rr === r ? m0.scrollTop : 0; S._rr = r; // same page: stay where you are
  const adminOnly = ["notif", "billing", "security", "linked-devices", "updates", "backups", "remote-rules", "remote-access", "endpoint-notif", "endpoint-protection", "gpos", "ous", "delegation", "patches", "enroll", "recycle", "password-policies", "features"].includes(r) && limited() || (S.role === "remote" && !REMOTE_ROUTES.includes(r));
  redraw($("#app"), page === null ? signinPage() : shell(adminOnly ? deniedPage() : routeOff(r) ? featureOffPage(r) : page));
  const wasIn = S._in; S._in = page !== null;
  if (S._in !== wasIn || (S._in && !$("#session .stabs"))) { let el = $("#session"); if (!el) { el = document.createElement("div"); el.id = "session"; ($("#frame") || document.body).appendChild(el); } document.body.classList.toggle("stabs-on", S._in); el.innerHTML = S._in ? sessTabs() + sessionView() : ""; fitTabs(); }
  collapseLists();
  icons();
  overlays();
  const m1 = $("#main"); if (m1 && keepTop) m1.scrollTop = keepTop;
  const pq = $("#popq"); if (pq && S.pop && !S.pop.startsWith("nt|")) { pq.focus(); pq.setSelectionRange(pq.value.length, pq.value.length); }
}
function go(r) { if (location.hash !== "#" + r) location.hash = r; else { S.route = r; render(); } }
function fromHash() { const h = location.hash.slice(1); S.route = SCREENS.some(([k]) => k === h) ? h : "sign-in"; closeSheet(); render(); const m = $("#main"); m && (m.scrollTop = 0); }
window.addEventListener("hashchange", fromHash);

/* ---------- events ---------- */
function pwCheck(el) {
  const k = el.dataset.pw, v = el.value, n = v.length;
  const common = ["password1234", "123456789012", "qwertyuiopas", "letmein12345"].includes(v.toLowerCase());
  const score = Math.min(100, n * 5 + (/[A-Z]/.test(v) ? 10 : 0) + (/[0-9]/.test(v) ? 10 : 0) + (/[^A-Za-z0-9]/.test(v) ? 15 : 0));
  const c = $("#pwc-" + k), m = $("#pwm-" + k);
  if (c) c.innerHTML = common ? `<span class="bad">That's a common password. Pick another.</span>` : n > 64 ? `<span class="bad">${n} / 64 characters · ${n - 64} too many</span>` : n < 12 ? `${n} / 64 characters · ${12 - n} more needed` : `${n} / 64 characters · <span class="${score > 70 ? "good" : "warn"}">${score > 70 ? "Strong" : "OK, but longer is stronger"}</span>`;
  if (m) { m.style.width = (common ? 8 : score) + "%"; m.style.background = common || n < 12 ? "var(--bad)" : score > 70 ? "var(--good)" : "var(--warn)"; }
}
document.addEventListener("focusin", (e) => { if (e.target.dataset && e.target.dataset.en) S.en.field = e.target.dataset.en; });
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.en) { S.en.field = t.dataset.en; enSet(t.dataset.en, t.value); enRefresh(); return; }
  if (dirInput(e)) return;
  if (t.dataset.dauto !== undefined) { const s2 = $("#dus"); if (s2 && !s2.readOnly && !s2.dataset.touched) { const f = fv("duf"), l = fv("dul"); s2.value = (f[0] || "") .toLowerCase() + l.toLowerCase().replace(/[^a-z0-9]/g, ""); const up = $("#dupn"); if (up) up.value = s2.value + "@" + DOMAIN; } return; }
  if (t.id === "dus") { t.dataset.touched = "1"; const up = $("#dupn"); if (up) up.value = t.value.toLowerCase() + "@" + DOMAIN; }
  if ("tsearch" in t.dataset) { tfilter(t); return; }
  if ("dchk" in t.dataset) { const dd = DOCS.find((x) => x.id === S.doc); if (dd) { let n = -1; dd.body = dd.body.replace(/^- \[( |x)\] /gm, (m) => (++n === +t.dataset.dchk ? (t.checked ? "- [x] " : "- [ ] ") : m)); dd.upd = "Just now by " + ME(); } return; }
  if ("suser" in t.dataset && S.sess && t.value === "system") { S.sess.user = "system"; renderSession(); toast(`Background session now runs as ${SYS_ACCT()}.`); return; }
  if ("suser" in t.dataset && S.sess) { const u = t.value, x = devUser(u); S.sess.user = u; if (x[3] === "off" && S.sess.kind !== "bg") S.sess.kind = "bg"; renderSession(); toast(x[3] === "off" ? `${x[1]} isn't signed in, so this became a background session signed in as ${x[1]}. Nothing shows on screen.` : `Switched to ${x[1]}'s session${S.sess.kind === "live" ? "; they see the red bar" : ""}.`); return; }
  if ("odshow" in t.dataset) { S.odShow = t.checked; render(); toast(t.checked ? "odadmin will show on LT-AVERY-01's sign-in screen at the next check-in" : "odadmin will be hidden on LT-AVERY-01 at the next check-in"); return; }
  if ("audres" in t.dataset) { S.audF = { ...(S.audF || {}), res: t.value }; render(); return; }
  if (t.id === "orgq") { S.orgq = t.value; render(); const q2 = $("#orgq"); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); return; }
  if (t.id === "dq") { S.dq = t.value; render(); const q2 = $("#dq"); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); return; }
  if (t.id === "dbody") { const dd = DOCS.find((x) => x.id === S.doc) || DOCS[0]; dd.body = t.value; dd.upd = "Just now by " + ME(); const v = $("#dview"); if (v) { v.innerHTML = md(t.value); icons(); } return; }
  if (t.id === "lq") { S.lq = t.value; linkSheet(); const q2 = $("#lq"); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); return; }
  if (t.id === "popq") { S.popq = t.value; if (S.pop.startsWith("nt|")) overlays(); else render(); return; }
  if (t.id === "pq") { S.panel.q = t.value; overlays(); const q = $("#pq"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); return; }
  if (t.id === "tmfrom" || t.id === "tmto") { S.tm[t.id === "tmfrom" ? "from" : "to"] = t.value; const [a, b] = [S.tm.from, S.tm.to].map((x) => { const [h, m] = x.split(":").map(Number); return h * 60 + m; }); const dd = $("#tmdur"); if (dd) dd.textContent = fmtM(Math.max(0, b - a)); return; }
  if (t.id === "nttitle") { S.nt.title = t.value; return; }
  if (t.id === "ntdesc") { S.nt.desc = t.value; return; }
  if (t.id === "gq") { S.gq = t.value; render(); const g = $("#gq"); if (g) { g.focus(); g.setSelectionRange(g.value.length, g.value.length); } return; }
  if (t.id === "mq") { S.q = t.value; S.msel = []; $("#mbody").innerHTML = manageRows(); icons(); collapseLists($("#mbody").closest("section")); const { rows, total } = mData(); $("#mcount").textContent = rows.length === total ? `${total} ${S.mtab}` : `${rows.length} of ${total}`; return; }
  if (t.dataset.cc || (t.dataset.ch && /^#[0-9a-f]{6}$/i.test(t.value))) { const k = t.dataset.cc || t.dataset.ch; const cm = S.cmode || (isDark() ? "dark" : "light"); const P = S.custom[cm]; P[k] = t.value.toLowerCase(); if (P.wallKind) P.wall = wallFor(P.wallKind, P, cm === "dark"); S.preset = "custom"; if (S.theme === "system" || S.theme !== cm) S.theme = cm; saveLook(); applyLook(); clearTimeout(S._ct); S._ct = setTimeout(() => { const f = document.activeElement && document.activeElement.dataset.ch; render(); if (f) { const el = $(`[data-ch="${f}"]`); if (el) { el.focus(); el.setSelectionRange(9, 9); } } }, t.dataset.cc ? 250 : 600); return; }
  if (t.dataset.pw) pwCheck(t);
  if (t.dataset.pw2) { const a = $(`[data-pw="${t.dataset.pw2}"]`), x = $("#pwx-" + t.dataset.pw2); if (x) x.innerHTML = !t.value ? "" : t.value === a.value ? `<span class="good">Matches</span>` : `<span class="bad">Doesn't match yet</span>`; }
  if (t.dataset.otp !== undefined && t.value) { t.value = t.value.replace(/\D/g, ""); const nx = t.nextElementSibling; if (t.value && nx) nx.focus(); }
  if (t.id === "ppw") { const n = t.value.length; S.phone.entry = "x".repeat(n); const c = t.closest(".body").querySelector(".cap"); if (c && !S.phone.tries) c.textContent = `${n} / 64 characters${n < 12 ? ` · ${12 - n} more` : ""}`; }
});
document.addEventListener("change", (e) => {
  if (dirChange(e)) return;
  if (e.target.dataset.dfilt !== undefined) { D()[e.target.dataset.dfilt] = e.target.value; render(); return; }
  if (e.target.dataset.ra !== undefined) { const k = e.target.dataset.ra, v = +e.target.value; if (["sessMax", "pcapDef", "pcapMax"].includes(k)) { S[k] = v; if (k === "pcapMax" && S.pcapDef > v) S.pcapDef = v; render(); } toast(k === "sessMax" ? (v ? `Remote sessions now end after ${fmtMin(v)}. Recorded in the Audit Log.` : "Remote sessions no longer end on their own. Recorded in the Audit Log.") : k === "pcapDef" ? `New captures stop after ${fmtMin(v)} by default.` : k === "pcapMax" ? `Captures can run for at most ${fmtMin(v)}.` : "Saved. Recorded in the Audit Log."); return; }
  if (e.target.dataset.tm !== undefined) { const m = e.target.value.match(/^(\d+):(\d{1,2})$/); if (m) { S.time[+e.target.dataset.tm].min = +m[1] * 60 + +m[2]; render(); } return; }
  if (e.target.dataset.tw !== undefined) { S.time[+e.target.dataset.tw].work = e.target.value; return; }
  if (e.target.dataset.tb !== undefined) { S.time[+e.target.dataset.tb].bill = e.target.checked; render(); return; }
  if (e.target.dataset.chan !== undefined) { S.chan[e.target.dataset.chan] = e.target.checked; return; }
  if (e.target.dataset.dscope !== undefined) { S.dscope = e.target.value; render(); return; }
  if (e.target.dataset.orgf !== undefined) { S.orgf = e.target.value; render(); return; }
  if (e.target.dataset.group !== undefined) { S.group = e.target.value; render(); return; }
  if (e.target.dataset.tfield === "subj") { const t = S.tickets.find((x) => x.id === S.tk); if (t.subj !== e.target.value) { actFor(t).push({ k: "change", who: ME(), t: "now", field: "Title", from: t.subj, to: e.target.value }); t.subj = e.target.value; render(); } return; }
  if (e.target.dataset.tkf !== undefined) { S.tkF[e.target.dataset.tkf] = e.target.value; render(); return; }
  if (e.target.dataset.tf !== undefined) { const t = S.tickets.find((x) => x.id === S.tk); const k = e.target.dataset.tf; if (String(t[k] ?? "") === e.target.value) delete S.tkEdit[k]; else S.tkEdit[k] = e.target.value; if (k === "cat") { S.tkEdit.sub = subOpts(e.target.value)[0]; } if (k === "impact" || k === "urgency") { const im = S.tkEdit.impact || t.impact, ur = S.tkEdit.urgency || t.urgency; const sc = { Low: 1, Medium: 2, High: 3 }; const p = ["Low", "Low", "Normal", "High", "Urgent", "Urgent", "Urgent"][sc[im] + sc[ur] - 2 + (sc[im] === 3 && sc[ur] === 3 ? 1 : 0)]; if (p !== t.pri) S.tkEdit.pri = p; } render(); return; }
  if (e.target.dataset.bulk !== undefined && e.target.value) { const k = e.target.dataset.bulk, v = e.target.value; S.tickets.forEach((t) => { if (S.tkSel.includes(t.id)) t[k] = v; }); toast(`Updated ${S.tkSel.length} tickets`); S.tkSel = []; render(); return; }
  if (e.target.id === "fup") { [...e.target.files].forEach((f) => startXfer(f.name, "up")); return; }
  if (e.target.dataset.macro !== undefined && e.target.value) { const b = $("#tkbody"); if (b) b.value = { "Driver installed, please try again": "Hi Avery, I've installed the signed label printer driver. Could you try printing a label now and let me know?", "Need more information": "Thanks for reaching out. Could you tell me when this started and send a screenshot of the error?", "Restart your computer": "Please save your work and restart your computer, then try again.", "Closing: no reply in 3 days": "I haven't heard back, so I'm closing this ticket. Reply any time to reopen it." }[e.target.value] || ""; e.target.value = ""; return; }
  if (e.target.id === "mf") { S.mfilter = e.target.value; S.msel = []; render(); } });
document.addEventListener("keydown", (e) => {
  const typing = e.target.closest && e.target.closest("input, textarea, select");
  if (e.target.id === "popq" && e.key === "Enter") { e.preventDefault(); const [tg, k] = S.pop.split("|"); const first = document.querySelector(".pop .popi"); const v = e.target.value.trim(); if (v && ["sub", "contact", "due"].includes(k) && !(first && first.textContent.trim().toLowerCase() === v.toLowerCase())) applyProp(tg, k, v); else if (first) applyProp(tg, k, first.dataset.pick.split("|").slice(2).join("|")); S.pop = null; S.popq = ""; render(); return; }
  if (e.key === "Escape" && (S.pop || S.panel || S.nt || S.tm)) { if (S.pop) S.pop = null; else if (S.tm) S.tm = null; else if (S.nt) S.nt = null; else S.panel = null; render(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { if (S.nt) { e.preventDefault(); document.querySelector("[data-act=nt-create]").click(); return; } if (e.target.id === "tkbody") { e.preventDefault(); document.querySelector("[data-act=tk-send]").click(); return; } }
  if (!typing && !e.ctrlKey && !e.metaKey && !S.nt && !S.tm && $("#layer").innerHTML === "" && S.route === "tickets") {
    const k = e.key.toLowerCase();
    if (k === "c") { e.preventDefault(); document.querySelector("[data-act=nt-open]").click(); return; }
    if (!S.tk && (k === "j" || k === "k")) { S.kf = Math.max(0, Math.min((S._flat || []).length - 1, S.kf + (k === "j" ? 1 : -1))); render(); const r = document.querySelector(".trow.kf"); if (r) r.scrollIntoView({ block: "nearest" }); return; }
    if (!S.tk && k === "enter" && S._flat && S._flat[S.kf]) { openTicket(S._flat[S.kf]); return; }
    if (!S.tk && k === "x" && S._flat && S._flat[S.kf]) { const id = S._flat[S.kf]; S.tkSel = S.tkSel.includes(id) ? S.tkSel.filter((x) => x !== id) : [...S.tkSel, id]; render(); return; }
    if (!S.tk && k === "/") { e.preventDefault(); const sb = document.querySelector("[data-tsearch]"); if (sb) sb.focus(); return; }
    if (S.tk && (k === "j" || k === "k")) { const b = document.querySelector(`[data-tknav][aria-label^="${k === "j" ? "Next" : "Previous"}"]`); if (b && !b.disabled) b.click(); return; }
    if (S.tk && k === "escape") { document.querySelector("[data-act=tk-back]").click(); return; }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { const g = $("#gq"); if (g) { e.preventDefault(); g.focus(); } }
  if (e.target.id === "tin" && e.key === "Enter") { runCmd(e.target.value); renderSession(); return; }
  if (e.key === "Escape" && S.menu2) { S.menu2 = null; render(); }
  if (e.key === "Escape") closeSheet();
  if (e.key === "Backspace" && e.target.dataset && e.target.dataset.otp !== undefined && !e.target.value) { const pv = e.target.previousElementSibling; pv && pv.focus(); }
  if ((e.key === "Enter" || e.key === " ") && e.target.dataset && e.target.dataset.sw) { e.preventDefault(); e.target.click(); }
  if (S.route === "mobile-app" && S.phone.screen === "lock" && S.phone.mode === "pin" && !e.target.closest("input")) { if (/^\d$/.test(e.key)) press(e.key); if (e.key === "Backspace") press("del"); }
});
function press(k) {
  const p = S.phone; if (p.wait) return;
  if (k === "del") p.entry = p.entry.slice(0, -1);
  else if (k === "bio") { p.screen = "servers"; p.entry = ""; p.tries = 0; toast("Unlocked with fingerprint"); }
  else if (k === "ok") { const v = ($("#ppw") || {}).value || ""; if (v === "correct horse battery") { p.screen = "servers"; p.tries = 0; } else wrong(); }
  else if (p.entry.length < 12) { p.entry += k; if (p.entry.length >= 4 && p.entry === "2580") { p.screen = "servers"; p.entry = ""; p.tries = 0; toast("Unlocked. The wrong-try counter is reset."); } else if (p.entry.length === 6) wrong(); }
  render();
}
function wrong() {
  const p = S.phone; p.tries++; p.entry = "";
  if (p.tries === 5) { p.wait = 30; const t = setInterval(() => { p.wait--; if (p.wait <= 0) { p.wait = 0; clearInterval(t); } if (S.route === "mobile-app") render(); }, 1000); }
}
document.addEventListener("submit", (e) => {
  e.preventDefault(); const f = e.target.dataset.form, s = S.signin;
  if (f === "pw") { const v = $("#pw").value; if (v.toLowerCase() === "wrong") { s.tries++; if (s.tries >= 5) { s.wait = 30; s.tries = 0; const t = setInterval(() => { s.wait--; if (s.wait <= 0) { s.wait = 0; clearInterval(t); } if (S.route === "sign-in") render(); }, 1000); } } else { s.tries = 0; s.step = "totp"; s.bad = false; } }
  if (f === "totp") { const v = [...document.querySelectorAll("[data-otp]")].map((i) => i.value).join(""); if (v === "123456") { s.step = "password"; toast("Signed in. This browser is remembered for 30 days."); go("security"); return; } s.bad = true; }
  if (f === "rec") { s.step = "password"; S.codesLeft--; toast(`Signed in with a recovery code. ${S.codesLeft} left.`); go("security"); return; }
  if (f === "setup") { s.setup = false; if (S.state === "empty") S.state = "normal"; toast("Admin account created"); mfaSetupSheet(1); return; }
  render();
});
addEventListener("resize", () => { if (S.sessions.length) renderSession(); else fitTabs(); });
document.addEventListener("keydown", (e) => { if (e.ctrlKey && e.key === "`" && S.sessions.length) { e.preventDefault(); const n = S.sessions.length + 1, cur = S.view == null ? 0 : S.view + 1, nx = (cur + 1) % n; S.view = nx === 0 ? null : nx - 1; renderSession(); } });
document.addEventListener("click", (e) => {
  if (S.menu2 && !e.target.closest(".split, .orgbtn, .menu2")) { S.menu2 = null; render(); }
  if (S.pop && !e.target.closest(".pv-wrap")) { S.pop = null; S.popq = ""; render(); }
  if (e.target.dataset && e.target.dataset.msel !== undefined) { const id = +e.target.dataset.msel; S.msel = e.target.checked ? [...S.msel, id] : S.msel.filter((x) => x !== id); render(); return; }
  if (e.target.closest(".menu2 label")) return;
  const t = e.target.closest("button, a, [data-avis], [data-uconn], [data-dtoc], [data-odvis], [data-stab], [data-audrow], [data-audf], [data-sw], [data-ph], [data-close], [data-go], [data-hd], [data-tk], [data-kpi], [data-org], [data-hit], [data-tknav], [data-user], [data-cev], [data-calday], [data-pick], [data-popk], [data-company], [data-pw], [data-doc], .drop");
  if (!t) return;
  const d = t.dataset;
  if ("close" in d && (t.classList.contains("scrim") ? e.target === t : true)) { if (t.classList.contains("scrim") && e.target !== t) return; closeSheet(); return; }
  const sx = e.target.closest(".stx"); if (sx) d.stabx = sx.dataset.stabx;
  if (d.avis) { const was = S.agentVis; S.agentVis = d.avis; S.avisOverride = d.avis !== "visible" || S.avisOverride; S.menu2 = null; closeSheet(); render(); if (was !== d.avis) toast(d.avis === "hidden" ? "LT-AVERY-01's agent will be hidden at the next check-in. The tray icon and window go away; Avery's tickets continue by email." : "LT-AVERY-01's agent will be visible at the next check-in. Avery gets the tray icon and can follow tickets there."); return; }
  if (d.uconn) { const [u, k] = d.uconn.split("|"); if (k === "shell") { S.sess = { kind: "shell", shell: SHELLS[S.eos][0], as: u, user: u, lines: [`${SHELLS[S.eos][0]} on ${S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"} · ${devUser(u)[1]} (${u}) · type help for mockup commands`, ""] }; } else { S.sess = { kind: k, phase: "on", user: u }; } render(); renderSession(); toast(k === "live" ? `Connected to ${devUser(u)[1]}'s session. They see the red “IT is connected” bar.` : k === "bg" ? `Signed in as ${devUser(u)[1]} on a hidden desktop. Nothing shows on screen.` : `Shell as ${devUser(u)[1]}.`); return; }
  if (d.odvis) { S.odvis = d.odvis; odVisSheet(); render(); toast(`odadmin default: ${OD_VIS.find((x) => x[0] === d.odvis)[1].replace(" (recommended)", "")}. Applies at the next check-in.`); return; }
  if (d.audf !== undefined) { const [c, r] = d.audf.split("|"); S.audF = { cat: c, res: r }; S.audRow = null; render(); return; }
  if (d.audrow !== undefined) { S.audRow = +d.audrow; render(); return; }
  if (d.stabx !== undefined) { const i = +d.stabx, k = S.sessions[i].kind; S.sessions.splice(i, 1); if (S.view === i) S.view = null; else if (S.view > i) S.view--; renderSession(); toast(k === "shell" ? "Shell closed" : "Session ended"); return; }
  if (d.stab !== undefined) { S.view = d.stab === "home" ? null : +d.stab; S.menu2 = null; S.stabMore = false; renderSession(); render(); return; }
  if (d.go) { if (S.view != null) { S.view = null; renderSession(); } go(d.go); return; }
  if (d.role) { setRole(d.role); return; }
  if (d.locked) { const k = d.locked; sheet(`<header><h2>Request temporary access</h2><p>Your role, Help Desk Tier 1, doesn't include “${esc(permName(k))}”. A Domain Admin can give it to you for a while; it ends on its own.</p></header><div class="bd"><dl class="rows"><dt>Permission</dt><dd>${esc(permName(k))}</dd><dt>Endpoint</dt><dd>LT-AVERY-01</dd></dl><label class="f" style="margin-top:12px"><span>Why?</span><input class="in" value="Ticket #1042: printer driver needs reinstalling"></label><label class="f" style="margin-top:12px"><span>For</span><select class="in"><option>1 hour</option><option>Until end of day</option></select></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn" data-act="perm-req-grant" data-k="${k}">Mockup: admin approves</button><button class="btn pri" data-act="perm-req-send">Send request</button></footer>`); return; }
  if (e.target.closest(".drop") && !e.target.closest("input")) { const f = $("#fup"); if (f) { f.click(); } return; }
  if (d.more) { S.exp[d.more] = !S.exp[d.more]; collapseLists(); return; }
  if (e.target.dataset && e.target.dataset.tksel !== undefined) { const id = +e.target.dataset.tksel; S.tkSel = e.target.checked ? [...S.tkSel, id] : S.tkSel.filter((x) => x !== id); render(); return; }
  if (e.target.dataset && e.target.dataset.tkall !== undefined) { S.tkSel = e.target.checked ? [...document.querySelectorAll("[data-tksel]")].map((x) => +x.dataset.tksel) : []; render(); return; }
  if (e.target.dataset && e.target.dataset.task !== undefined) { S.tasks[+e.target.dataset.task][1] = e.target.checked; render(); return; }
  if (d.tk) { openTicket(+d.tk); return; }
  if (d.calday !== undefined && !e.target.closest(".cev")) { const r = t.getBoundingClientRect(); const h = Math.round(((e.clientY - r.top) / 34 + 7) * 2) / 2; S.calEdit = null; calSheet(+d.calday, h, 1, "ticket", ""); return; }
  if (d.company) { S.cid = d.company; S.ctab = "overview"; S.menu2 = null; go("company"); return; }
  if (d.ctab) { S.ctab = d.ctab; render(); return; }
  if (d.pin) { S.pinned = S.pinned.includes(d.pin) ? S.pinned.filter((x) => x !== d.pin) : [...S.pinned, d.pin]; render(); toast(S.pinned.includes(d.pin) ? "Pinned to the organization switcher" : "Unpinned"); return; }
  if (d.dtoc !== undefined) { const h = [...document.querySelectorAll("#dview h3, #dview h4")][+d.dtoc]; if (h) h.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  if (d.doc) { S.doc = d.doc; S.dmode = "view"; S.dq = ""; closeSheet(); S.panel = null; go("docs"); render(); return; }
  if (d.docname) { const dd = DOCS.find((x) => x.title === d.docname); if (dd) { S.doc = dd.id; render(); } else toast("Not in this mockup"); return; }
  if (d.dmode) { S.dmode = d.dmode; render(); return; }
  if (d.mdins !== undefined) { const ta = $("#dbody"); if (ta) { const p0 = ta.selectionStart; ta.value = ta.value.slice(0, p0) + d.mdins + ta.value.slice(ta.selectionEnd); ta.focus(); ta.selectionStart = ta.selectionEnd = p0 + d.mdins.length; ta.dispatchEvent(new Event("input", { bubbles: true })); } return; }
  if (d.pw) { pwSheet(PW.find((x) => x.id === d.pw)); return; }
  if (d.pwname) { const pp = PW.find((x) => x.name === d.pwname); if (pp) pwSheet(pp); else toast("Not in this mockup"); return; }
  if (d.pwcopy) { toast("Password copied. Your clipboard clears in 30 seconds. Logged."); return; }
  if (d.pwf !== undefined) { S.pwf = d.pwf; render(); return; }
  if (d.linkadd) { const [k, id, ...l] = d.linkadd.split("|"); (S.links[S.tk] = S.links[S.tk] || []).push([k, k === "tk" ? +id : id, l.join("|")]); closeSheet(); render(); toast("Linked both ways"); return; }
  if (d.popk) { S.pop = S.pop === d.popk ? null : d.popk; S.popq = ""; render(); return; }
  if (d.pick !== undefined) { const [tg, k, ...v] = d.pick.split("|"); applyProp(tg, k, v.join("|")); S.pop = null; S.popq = ""; render(); if (tg === "tk") toast(`${PROPS[k][0]} updated`); return; }
  if (d.afilter) { S.afilter = d.afilter; render(); return; }
  if (d.editact !== undefined) { S.editAct = +d.editact; render(); const b = $("#editbody"); if (b) b.focus(); return; }
  if (d.timeedit !== undefined) { const a = actFor(S.tickets.find((x) => x.id === S.tk))[+d.timeedit]; S.tm = { ...a, i: +d.timeedit }; render(); return; }
  if (d.tmadj) { const [h, m] = S.tm.to.split(":").map(Number); let v = h * 60 + m + (+d.tmadj); S.tm.to = `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`; S.tm.note = ($("#tmnote") || {}).value ?? S.tm.note; overlays(); return; }
  if (d.ttadj) { S.tt.secs = Math.max(0, S.tt.secs + (+d.ttadj) * 60); render(); return; }
  if (d.panel) { const [kind, ...k] = d.panel.split("|"); S.panel = { kind, key: k.join("|"), tab: "open" }; render(); return; }
  if (d.ptab) { S.panel.tab = d.ptab; overlays(); return; }
  if (d.chantog) { S.chan[d.chantog] = !S.chan[d.chantog]; if (S.nt) overlays(); else render(); return; }
  if (d.user) { S.uname = d.user; S.utab = "general"; go("user"); return; }
  if (d.utab) { S.utab = d.utab; render(); return; }
  if (d.ntab) { S.ntab = d.ntab; render(); return; }
  if (d.rtab) { S.rtab = d.rtab; render(); return; }
  if (d.rel) { const k = d.rel[0] === "c" ? "relC" : "relO"; S[k] = S[k] === d.rel ? null : d.rel; render(); return; }
  if (d.tadj) { const [i, v] = d.tadj.split(":"); if (i === "run") S.tt.secs = Math.max(0, S.tt.secs + (+v) * 60); else S.time[+i].min = Math.max(0, S.time[+i].min + (+v)); render(); return; }
  if (d.cev !== undefined) { const ev = S.events[+d.cev]; S.calEdit = +d.cev; calSheet(...ev); return; }
  if (d.tknav) { openTicket(+d.tknav); return; }
  if (d.tksub) { S.tksub = null; S.tkSub = d.tksub; render(); return; }
  if (d.org) { S.org = d.org; S.menu2 = null; S.tkSel = []; if (S.route === "orgs" && d.org !== "all") go("overview"); else render(); toast(d.org === "all" ? "Showing all organizations" : `Switched to ${orgOf(d.org).name}`); return; }
  if (d.hit) { S.gq = ""; if (d.hit.startsWith("tk:")) { go("tickets"); openTicket(+d.hit.slice(3)); } else go(d.hit); return; }
  if (d.kpi) { if (d.kpi === "approvals" || d.kpi === "alerts") { toast(d.kpi === "approvals" ? "Approvals are listed on the right" : "Alerts are listed on the right"); return; } S.tkTab = d.kpi; S.tk = null; go("tickets"); return; }
  if (d.tktab) { S.tkTab = d.tktab; S.tkSel = []; render(); return; }
  if (d.tkmode) { S.tkMode = d.tkmode; render(); return; }
  if (d.eos) { S.eos = d.eos; S.menu2 = null; render(); return; }
  if (d.mtab) { S.mtab = d.mtab; S.q = ""; S.mfilter = "all"; S.msel = []; S.sortK = d.mtab === "processes" ? "cpu" : d.mtab === "services" ? "disp" : "name"; S.sortD = d.mtab === "processes" ? -1 : 1; render(); return; }
  if (d.sort) { if (S.sortK === d.sort) S.sortD = -S.sortD; else { S.sortK = d.sort; S.sortD = ["cpu", "mem", "size"].includes(d.sort) ? -1 : 1; } render(); return; }
  if (d.hd !== undefined) { S.hdSel = +d.hd; render(); return; }
  if (d.etab) { S.etab = d.etab; render(); return; }
  if (d.state) { S.state = d.state; render(); return; }
  if (d.themeSet) { S.theme = d.themeSet; S.cmode = null; saveLook(); render(); return; }
  if (d.cmode) { S.cmode = d.cmode; S.theme = d.cmode; S.preset = "custom"; saveLook(); render(); return; }
  if (d.wall !== undefined) { const cm = S.cmode || (isDark() ? "dark" : "light"); const P = S.custom[cm]; P.wallKind = d.wall; P.wall = wallFor(d.wall, P, cm === "dark"); S.preset = "custom"; saveLook(); render(); return; }
  if (d.preset) { S.preset = d.preset; saveLook(); render(); return; }
  if (d.look) { if (d.look === "theme") S.cmode = null; S[d.look] = d.val === "true" ? true : d.val === "false" ? false : d.val; saveLook(); render(); return; }
  if (d.copy !== undefined) { navigator.clipboard && navigator.clipboard.writeText(d.copy).catch(() => {}); toast("Copied"); return; }
  if (d.sw) {
    const on = !t.classList.contains("on"); t.classList.toggle("on", on); t.setAttribute("aria-checked", on);
    if (d.sw.startsWith("prot:")) { S.prot[d.sw.slice(5)] = on; toast(d.sw === "prot:code" ? `Unenroll code ${on ? "required" : "not required"}` : `Offline alerts turned ${on ? "on" : "off"}`); render(); return; }
    if (d.sw.startsWith("feat:")) { S.feat[d.sw.slice(5)] = on; const f = FEATURES.find(([k]) => k === d.sw.slice(5)); toast(`${f[1]} turned ${on ? "on" : "off"}`); render(); return; }
    if (d.sw === "keep") S.signin.keep = on; if (d.sw === "remember") S.signin.remember = on; if (d.sw === "disc") S.discovery = on; if (d.sw === "auto") { S.upd.auto = on; render(); }
    if (d.sw === "local") { S.signin.local = on; render(); }
    if (d.sw === "live") { S.live = on; return; }
    if (d.sw === "ntmore") { S.ntMore = on; return; }
    if (d.sw === "tmbill") { S.tm.bill = on; return; }
    if (d.sw === "clipsync") { S.clipSync = on; return; }
    if (d.sw.startsWith("rule-")) { const r = S.rules.find((x) => "rule-" + x.id === d.sw); r.on = on; render(); toast(`${r.name} ${on ? "on" : "off"}`); return; }
    if (d.sw === "solid") { S.solid = on; saveLook(); render(); }
    return;
  }
  if (d.ltab) { linkSheet(d.ltab); return; }
  if (d.test) { testSheet(S.devices.find((x) => x.id == d.test)); return; }
  if (d.rename) { const dv = S.devices.find((x) => x.id == d.rename); sheet(`<header><h2>Rename device</h2></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="rn" value="${esc(dv.name)}"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="rn" data-id="${dv.id}">Save</button></footer>`); return; }
  if (d.revoke) { const dv = S.devices.find((x) => x.id == d.revoke); sheet(`<header><h2>Revoke ${esc(dv.name)}?</h2><p>Its device key stops working immediately and the server's keys rotate. To use it again, link it again.</p></header><footer><button class="btn" data-close>Cancel</button><button class="btn dngf" data-act="rv" data-id="${dv.id}">Revoke</button></footer>`); return; }
  if (d.signout) { S.sessions = S.sessions.filter((x) => x.id != d.signout); render(); toast("Signed out that browser"); return; }
  if (d.run) { toast("Backup started. It runs at low priority and streams to the destination."); return; }
  if (d.ptest) { const p = S.plans.find((x) => x.id == d.ptest); toast(p.lastOk ? `${p.name}: connected, can write and delete a test file (210 ms)` : `${p.name}: still timing out after 30 s. Check the endpoint and firewall.`); return; }
  if (d.restore !== undefined) { restoreSheet(1); return; }
  if ("preset" in d) { document.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("on", b === t)); return; }
  if (d.ptab) { S.phone.linkTab = d.ptab; S.phone.found = false; render(); return; }
  if ("pmode" in d) { S.phone.mode = S.phone.mode === "pin" ? "password" : "pin"; S.phone.entry = ""; render(); return; }
  if (d.pk) { press(d.pk); return; }
  if (d.ph) {
    const p = S.phone;
    if (d.ph === "match") p.found = "match";
    else if (d.ph === "linked") { p.screen = "servers"; p.found = false; toast("Linked to DC01. Test connection passed."); }
    else { p.screen = d.ph; if (d.ph === "lock") { p.entry = ""; } if (d.ph === "link") { p.linkTab = "nearby"; p.found = false; } }
    render(); return;
  }
  const a = d.act; if (!a) return;
  if (DIR[a]) { DIR[a](d, t, e); return; }
  if (FEAT_ACTS[a]) { FEAT_ACTS[a](d); return; }
  const acts = {
    other: () => toast("That screen isn't part of this mockup; it stays as it is today."),
    enter: () => go("security"),
    sso: () => toast("Hands off to your OpenID Connect provider (not in this mockup)."),
    back: () => { S.signin.step = "password"; render(); },
    "use-recovery": () => { S.signin.step = "recovery"; render(); },
    "back-totp": () => { S.signin.step = "totp"; render(); },
    retry: () => { S.state = "normal"; render(); },
    diag: () => toast("Copied diagnostics. They leave out names, addresses and secrets."),
    chpw: () => sheet(`<header><h2>Change password</h2><p>Every other browser and the od CLI are signed out. Linked devices keep working.</p></header><div class="bd"><label class="f"><span>Current password</span><input class="in" type="password"></label><div style="height:12px"></div>${pwFields("ch")}</div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="chpw-ok">Change password</button></footer>`),
    "chpw-ok": () => { closeSheet(); S.sessions = S.sessions.filter((x) => x.current); render(); toast("Password changed. 2 other browsers were signed out."); },
    codes: () => sheet(`<header><h2>Make new recovery codes?</h2><p>Your ${S.codesLeft} remaining codes stop working.</p></header><div class="bd"><label class="f"><span>Your password</span><input class="in" type="password"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="codes-new">Make new codes</button></footer>`),
    "codes-new": () => codesSheet(false),
    "codes-done": () => { closeSheet(); S.mfa = true; S.codesLeft = 10; if (S.state === "empty") S.state = "normal"; render(); toast("Two-step sign-in is on"); },
    forget: () => { S.sessions.forEach((x) => { if (!x.current) x.remembered = false; }); render(); toast("Other browsers will be asked for a code next time"); },
    "mfa-off": () => sheet(`<header><h2>Turn off two-step sign-in</h2><p>Needs your password and a current code (or run the reset command on the server host).</p></header><div class="bd"><label class="f"><span>Password</span><input class="in" type="password"></label><label class="f" style="margin-top:12px"><span>Code from your app</span><input class="in mono" inputmode="numeric" maxlength="6"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn dngf" data-act="mfa-off-ok">Turn off</button></footer>`),
    "mfa-off-ok": () => { closeSheet(); S.mfa = false; render(); },
    "mfa-on": () => mfaSetupSheet(1), "mfa-2": () => mfaSetupSheet(2), "mfa-3": () => mfaSetupSheet(3),
    "signout-all": () => { S.sessions = S.sessions.filter((x) => x.current); render(); toast("Signed out every other browser"); },
    link: () => { S._req = false; S._noAddr = false; linkSheet("qr"); },
    req: () => { S._req = true; linkSheet("nearby"); },
    "req-no": () => { S._req = false; closeSheet(); toast("Request declined. The phone was told no."); },
    "req-yes": () => { S._req = false; closeSheet(); S.devices.unshift({ id: Date.now(), name: "Avery's Pixel 9", type: "Android app", icon: "smartphone", conn: "LAN", seen: "Just now", status: "online" }); if (S.state === "empty") S.state = "normal"; render(); toast("Linked Avery's Pixel 9 with its own device key"); },
    "addr-err": () => { S._noAddr = true; linkSheet("qr"); }, "addr-fix": () => { S._noAddr = false; linkSheet("qr"); },
    rn: () => { const dv = S.devices.find((x) => x.id == d.id); dv.name = $("#rn").value || dv.name; closeSheet(); render(); },
    rv: () => { const dv = S.devices.find((x) => x.id == d.id); S.devices = S.devices.filter((x) => x !== dv); closeSheet(); render(); toast(`Revoked ${dv.name}. It was disconnected immediately.`); },
    "revoke-all": () => sheet(`<header><h2>Revoke every linked device?</h2><p>All ${S.devices.length} devices are disconnected now and must be linked again. Endpoints enrolled with the Endpoint Agent aren't affected.</p></header><footer><button class="btn" data-close>Cancel</button><button class="btn dngf" data-act="rv-all">Revoke all</button></footer>`),
    "rv-all": () => { S.devices = []; closeSheet(); render(); toast("Revoked every linked device"); },
    check: () => { S.upd.status = "available"; render(); toast("OpenDirectory 0.18.0 is available"); },
    "upd-now": () => runUpdate(false), "upd-fail": () => runUpdate(true),
    "upd-reset": () => { S.upd.step = -1; S.upd.fail = false; render(); },
    "srv-upd": () => toast("Updating the Management Server. This page reconnects on its own."),
    "bk-now": () => sheet(`<header><h2>Back up now</h2><p>Downloads one encrypted file to this computer.</p></header><div class="bd">${sw("e2", true, "<b>Encrypt</b> (recommended)")}<div style="height:10px"></div>${pwFields("now").replace("Password", "Passphrase")}</div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="bk-ok">Download backup</button></footer>`),
    "bk-ok": () => { closeSheet(); toast("Saved opendirectory-2026-12-08.odbak (48.2 MB)"); },
    "toast-refresh": () => toast("Inventory refresh requested"), "toast-agent": () => toast("Agent restart requested"),
    "toast-upd": () => toast("Updating Microsoft 365 Apps with winget"), "toast-install": () => toast("Installing Fluke Label Printer from the software catalog"), "toast-un": () => toast("Uninstall queued (mockup)"),
    "toast-svc": () => toast("Restarting Print Spooler"), "toast-script": () => toast("Clear print queue finished in 2 s (exit 0)"), "toast-reply": () => toast("Sent to Avery"), "toast-cad": () => toast("Sent Ctrl+Alt+Del"), "z-in": () => setZoom((Z_STEPS.find((x) => x > (S.sess.z || 1) + .01)) || 6), "z-out": () => setZoom([...Z_STEPS].reverse().find((x) => x < (S.sess.z || 1) - .01) || 1), "z-fit": () => setZoom(1), "z-1": () => setZoom(2.4), "sbar-more": () => { S.sbarMore = !S.sbarMore; renderSession(); },
    "msg-user": () => sheet(`<header><h2>Message the user at LT-AVERY-01</h2><p>Shown to Avery as a notification.</p></header><div class="bd"><label class="f"><span>Title</span><input class="in" value="Message from IT"></label><label class="f" style="margin-top:12px"><span>Message</span><textarea class="in" rows="3">Please save your work; I'll restart the print service in 5 minutes.</textarea></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="msg-ok">Send</button></footer>`),
    "msg-ok": () => { closeSheet(); toast("Message sent to Avery"); },
    "odvis-open": () => odVisSheet(),
    "avis-menu": () => { S.menu2 = S.menu2 === "avis" ? null : "avis"; render(); },
    "avis-compare": () => { S.menu2 = null; render(); avisSheet(); },
    "avis-reset": () => { S.agentVis = "visible"; S.avisOverride = false; closeSheet(); render(); toast("Back to Group Policy: Visible"); },
    "laps-show": () => { S.laps = true; render(); toast("Password shown. This view is in the Audit Log."); },
    "laps-rotate": () => toast("odadmin's password will rotate at the next check-in"),
    "req-approve": () => { S.req = false; render(); toast("Approved. Avery's installer is starting as administrator."); },
    "req-deny": () => { S.req = false; render(); toast("Denied. Avery sees your note in a notification."); },
    escalate: () => toast("Sent to Domain Admins with the ticket attached"),
    "my-access": () => sheet(`<header><h2>My access</h2><p>Riley Park · Help Desk Tier 1, granted by Jordan Smith in Delegation of Control</p></header><div class="bd">
      <dl class="rows" style="margin-bottom:12px"><dt>Scope</dt><dd>Staff OU and its child OUs (128 endpoints, 141 users)</dd><dt>Expires</dt><dd>Never${S.access.length ? ` · plus temporary: ${S.access.map(permName).join(", ")} until 15:00` : ""}</dd></dl>
      <table class="t"><tbody>${PERMS.map(([k, l, ok]) => `<tr><td>${l}</td><td class="num">${ok || S.access.includes(k) ? `<span class="good">✓ Yes</span>` : `<span class="muted">✕ No</span>`}</td></tr>`).join("")}</tbody></table></div><footer><button class="btn pri" data-close>Done</button></footer>`, true),
    "perm-req-send": () => { closeSheet(); toast("Request sent to Domain Admins. You'll get a notification."); },
    "perm-req-grant": () => { const k = d.k; S.access.push(k); closeSheet(); render(); toast(`Mockup: Jordan approved ${permName(k)} until 15:00`); },
    "rd-pick": () => { S.rdK = d.k; S.menu2 = null; if (S.plusMenu) { S.plusMenu = false; renderSession(); } render(); rdPickSheet(); },
    "rd-go": () => { const u = (document.querySelector("input[name=rdu]:checked") || {}).value || "achen", k = S.rdK, x = u === "system" ? null : devUser(u); closeSheet();
      if (k === "live") { const c = consentFor(), ask = c.action === "ask" && x && x[3] === "on"; S.sess = { kind: "live", phase: ask ? "waiting" : "on", user: u }; render(); renderSession(); if (!ask) toast(x && x[3] === "off" ? `Signing in as ${x[1]} on the computer's screen. Anyone there sees the red “IT is connected” bar.` : `Connected to ${x[1]}'s session. They see “IT is connected”.`); }
      else if (k === "obs") { S.sess = { kind: "obs", user: u }; render(); renderSession(); toast(`Observing ${x[1]}'s screen (view only). Recorded in the Audit Log.`); }
      else { S.sess = { kind: "bg", user: u }; render(); renderSession(); toast(`Background session as ${x ? x[1] : SYS_ACCT()}. Nothing shows on screen.`); } },
    "unenroll-code": () => { S.menu2 = null; render(); unenrollCodeSheet(S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"); },
    "ep-more": () => { S.menu2 = S.menu2 === "epmore" ? null : "epmore"; render(); },
    "blk-open": () => { S.menu2 = null; render(); blkSheet(); },
    "blk-apply": () => { const m = (document.querySelector("input[name=blkm]:checked") || {}).value || "msg"; S.blk = { mode: m, msg: ($("#blkmsg") || {}).value || BLK_MSG, input: !!($("#blkin") || {}).checked, since: "10:52" }; closeSheet(); render(); renderSession(); toast(m === "msg" ? "LT-AVERY-01's screen is black with your message. Recorded in the Audit Log." : "LT-AVERY-01's screen is black. Recorded in the Audit Log."); },
    "blk-menu": () => { if (S.sess) { S.sess.blkMenu = !S.sess.blkMenu; renderSession(); } },
    "blk-set": () => { S.blk = { mode: d.m, msg: ($("#blkmsg2") || {}).value || BLK_MSG, input: !!($("#blkin2") || {}).checked, since: "10:52" }; if (S.sess) S.sess.blkMenu = false; renderSession(); toast(d.m === "msg" ? "Screen blacked out with your message" : "Screen blacked out"); },
    "blk-off": () => { S.blk = null; if (S.sess) S.sess.blkMenu = false; closeSheet(); render(); renderSession(); toast("Blackout off. The screen is back."); },
    "pwr": () => { S.menu2 = null; render(); const P = { restart: ["Restart", "rotate-ccw"], shutdown: ["Shut down", "power"], sleep: ["Sleep", "moon"] }[d.p]; S.pwrK = d.p; sheet(`<header><h2>${P[0]} LT-AVERY-01?</h2><p>Avery Chen and Marco Ruiz are signed in. Unsaved work can be lost.</p></header><div class="bd"><label class="opt2" style="margin-bottom:6px"><input type="radio" name="pwrw" checked><span><b>Warn them first</b><small>A 5-minute countdown with “${P[0]} now” and “Save my work”. ${S.agentNotif === "off" ? "Notifications are off on this computer, so no warning can show." : ""}</small></span></label><label class="opt2"><input type="radio" name="pwrw"><span><b>Right away</b></span></label>${d.p === "shutdown" ? `<p class="muted" style="font-size:12px;margin:10px 0 0">You can turn it back on with Wake-on-LAN from another endpoint on the same network.</p>` : ""}</div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="pwr-go">${P[0]}</button></footer>`); },
    "pwr-go": () => { closeSheet(); toast(`${{ restart: "Restart", shutdown: "Shutdown", sleep: "Sleep" }[S.pwrK]} sent to LT-AVERY-01. Recorded in the Audit Log.`); },
    "aud-ep": () => { S.audF = { cat: "endpoint", res: "" }; S.audRow = null; go("audit"); },
    "notif-open": () => notifSheet(),
    "notif-set": () => { S.agentNotif = d.n; S.notifOverride = true; notifSheet(); render(); toast(`Agent notifications on LT-AVERY-01: ${NOTIF_LV.find((x) => x[0] === d.n)[1]}. Applies at the next check-in.`); },
    "notif-reset": () => { S.agentNotif = "all"; S.notifOverride = false; notifSheet(); render(); },
    "nstab": () => { S.nstab = d.t; render(); },
    "pcap-new": () => { S.menu2 = null; if (S.plusMenu) { S.plusMenu = false; renderSession(); } render(); pcapNewSheet(d.where); },
    "pcap-w": () => pcapNewSheet(d.w),
    "pcf": () => { const f = $("#pcf"); if (f) f.value = d.f; },
    "stab-plus": () => { S.plusMenu = !S.plusMenu; S.stabMore = false; renderSession(); },
    "plus-shell": () => { const shell = SHELLS[S.eos][0]; S.plusMenu = false; S.sess = { kind: "shell", shell, as: "admin", lines: [`${shell} on ${S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"} · ${ADMIN_NAME()}`, ""] }; render(); renderSession(); },
    "pcap-start": () => { const P = pcaps(); const f = ($("#pcf") || {}).value || ""; const mins = +(($("#pcm") || {}).value || S.pcapDef); const ep = S.pcw === "ep"; const c = { id: Math.max(...P.map((x) => x.id)) + 1, name: S.pcw === "net" ? "Staff LAN capture" : S.pcw === "srv" ? "od-primary eth0 capture" : "LT-AVERY-01 capture", where: S.pcw === "net" ? "Staff LAN 192.168.1.0/24 · via od-primary eth0" : S.pcw === "srv" ? "od-primary · eth0" : "LT-AVERY-01 · Wi-Fi", filter: f, by: ME(), when: "Just now", size: "0 KB · 0 packets", st: "Running", snap: "Headers only", t0: Date.now(), mins, ep }; P.unshift(c); S.pcapId = c.id; closeSheet(); openPcapTab(c.id); toast(`Capture started. It stops on its own after ${fmtMin(mins)}. Recorded in the Audit Log.`); },
    "pcap-view": () => openPcapTab(+d.id),
    "pcap-ext": () => { const c = pcaps().find((x) => x.id === +d.id); if (c) { c.mins = Math.min(S.pcapMax, c.mins + 5); render(); renderSession(); toast(`Added 5 minutes: the capture now stops after ${fmtMin(c.mins)} in total. Recorded in the Audit Log.`); } },
    "pcap-stop": () => { const c = pcaps().find((x) => x.id === +d.id); if (c) { c.st = "Finished"; c.why = `Stopped by ${ME()}`; c.size = c.size.startsWith("0 KB") ? "212 KB · 1,108 packets" : c.size; } render(); renderSession(); toast("Capture stopped. The file is ready to download."); },
    "pcap-dl": () => toast("Downloading the .pcapng file (mockup). Recorded in the Audit Log."),
    "repl-sync": () => toast(`Asked all ${REPLS.length} replicas to copy the directory now`),
    "rf": () => { S.rf = d.f; render(); },
    "repl-add": () => sheet(`<header><h2>Add a replica</h2><p>Install OpenDirectory on the new server, then run this there. The code works once and expires in 1 hour.</p></header><div class="bd"><div class="code"><span class="mono" style="font-size:12px">sudo opendirectory-server join --primary https://192.168.1.20:8443 --code 4KQZ-9TMB-2XHD</span><button class="btn sm" data-copy="sudo opendirectory-server join --primary https://192.168.1.20:8443 --code 4KQZ-9TMB-2XHD">${ic("copy")}Copy</button></div><p class="muted" style="font-size:12px;margin:10px 0 0">The replica copies the directory, including the secret key, over TLS. Keep it as protected as the primary. Agents learn about it at their next check-in.</p></div><footer><button class="btn pri" data-close>Done</button></footer>`),
    "repl-promote": () => sheet(`<header><h2>Promote ${esc(d.n)} to primary?</h2><p>Only do this if the primary is gone and won't be back soon.</p></header><div class="bd">${callout("warn", "", `${esc(d.n)} starts accepting changes and the epoch goes from 3 to 4. Agents switch to it within a minute. If od-primary comes back, it sees it was replaced and turns read-only. Changes made on od-primary since ${esc(d.n)}'s last copy (${esc(d.l || "24 s ago")}) are lost.`)}<label class="f" style="margin-top:12px"><span>Type the server name to confirm</span><input class="in mono" placeholder="${esc(d.n)}"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn dng" data-act="toast-mock">Promote</button></footer>`),
    "rd-menu": () => { S.menu2 = S.menu2 === "rd" ? null : "rd"; render(); },
    "sh-menu": () => { S.menu2 = S.menu2 === "sh" ? null : "sh"; render(); },
    "live-start": () => { S.menu2 = null; const c = consentFor(); S.sess = { kind: "live", phase: c.action === "ask" ? "waiting" : "on" }; render(); renderSession(); if (c.action !== "ask") toast(`Connected without asking (rule “${c.rule}”). Avery sees “IT is connected”.`); },
    "live-allowed": () => { S.sess.phase = "on"; renderSession(); },
    "live-declined": () => { S.sess = null; renderSession(); toast("Avery declined the live session"); },
    "bg-start": () => { S.menu2 = null; S.sess = { kind: "bg" }; render(); renderSession(); },
    "aud-close": () => { S.audRow = null; render(); },
    "stab-more": () => { S.stabMore = !S.stabMore; renderSession(); },
    "stab-endothers": () => { const keep = S.sess; S.sessions = keep ? [keep] : []; S.view = keep ? 0 : null; S.stabMore = false; renderSession(); toast("Ended every other session"); },
    "stab-demo": () => { const hosts = ["DT-FRONTDESK", "LT-DANA-03", "SRV-FILE01", "LT-BLAKE-02", "MB-GRACE", "DT-LAB-04", "LT-HUGO-02"]; const kinds = ["obs", "bg", "shell", "live", "obs", "bg", "shell"]; hosts.forEach((h, i) => { if (S.sessions.length >= SESS_LIMIT) return; const k = kinds[i]; S.sessions.push(Object.assign({ kind: k, id: ++sessSeq, host: h, phase: "on" }, k === "shell" ? { shell: "PowerShell 7", as: "admin", lines: [`PowerShell 7 on ${h}`, ""] } : {})); }); renderSession(); },
    "shot-take": () => { S.menu2 = null; S.shot = { at: "10:52", attached: false }; render(); },
    "shot-attach": () => { S.shot.attached = true; render(); toast("Screenshot attached to ticket #1042 as an internal note. Avery wasn't notified; recorded in the Audit Log."); },
    "shot-close": () => { S.shot = null; render(); },
    "obs-start": () => { S.menu2 = null; S.sess = { kind: "obs" }; render(); renderSession(); toast("Observing Avery's screen (view only). Nothing shows on Avery's screen; recorded in the Audit Log."); },
    "cam-menu": () => { S.menu2 = S.menu2 === "cam" ? null : "cam"; render(); },
    "cammic-open": () => { const cap = (document.querySelector("input[name=capk]:checked") || {}).value || "cammic"; const con = (document.querySelector("input[name=capc]:checked") || {}).value || "ask"; S.menu2 = null; S.sess = { kind: "cap", cap, phase: con === "ask" ? "waiting" : "on", ai: false }; render(); renderSession(); if (con !== "ask") toast(`${capLabel(cap)} started. Avery sees the camera/mic indicator — it can't be turned off.`); },
    "cap-allowed": () => { S.sess.phase = "on"; renderSession(); },
    "cap-declined": () => { S.sess = null; renderSession(); toast("Avery declined camera and microphone access"); },
    "cap-ai": () => { S.sess.ai = !S.sess.ai; renderSession(); },
    "sh-open": () => { const shell = (document.querySelector("input[name=shk]:checked") || {}).value || SHELLS[S.eos][0]; const as = (document.querySelector("input[name=sha]:checked") || {}).value || "admin"; S.menu2 = null; S.sess = { kind: "shell", shell, as, lines: [`${shell} on ${S.eos === "macos" ? "AVERY-MBP" : "LT-AVERY-01"} · ${as === "admin" ? ADMIN_NAME() : `${devUser(as)[1]} (${as})`} · type help for mockup commands`, ""] }; render(); renderSession(); },
    "sess-end": () => { const k = S.sess && S.sess.kind; S.sess = null; render(); renderSession(); toast(k === "shell" ? "Shell closed" : k === "pcap" ? "Tab closed. A running capture keeps going until its time limit; reopen it from Packet captures." : "Session ended"); },
    "sh-clear": () => { S.sess.lines = []; renderSession(); },
    "all-procs": () => { S.etab = "manage"; S.mtab = "processes"; S.q = ""; S.mfilter = "all"; S.sortK = "cpu"; S.sortD = -1; render(); },
    mclear: () => { S.q = ""; S.mfilter = "all"; render(); },
    "msel-clear": () => { S.msel = []; render(); },
    "toast-kill": () => toast("End task sent"), "toast-clip": () => toast("Clipboard synced both ways"), "toast-shot": () => toast("Screenshot saved to the ticket"), "toast-upload": () => toast("Choose a file to send (mockup)"),
    "toast-unlock": () => toast("Casey Okafor's account is unlocked"), "toast-assign": () => toast("Assigned to you. The user now sees your name and contact details."), "toast-close": () => toast("Chat closed"),
    "toast-export": () => toast("Exported 8 entries as CSV (mockup)"), "toast-photo": () => toast("Choose a photo (mockup)"), "toast-saved": () => toast("Profile saved"), "toast-signout": () => go("sign-in"),
    "reset-pw": () => sheet(`<header><h2>Reset ${esc(d.u)}'s password</h2><p>They'll choose a new one at their next sign-in.</p></header><div class="bd"><label class="f"><span>Temporary password</span><div class="code"><span class="mono">Maple-Harbor-42-Quiet</span><button class="btn sm" data-copy="Maple-Harbor-42-Quiet">${ic("copy")}Copy</button></div></label><div style="margin-top:12px">${sw("must", true, "Must change it at next sign-in")}</div><div style="margin-top:8px">${sw("unl", true, "Also unlock the account")}</div></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="reset-ok">Reset password</button></footer>`),
    "reset-ok": () => { closeSheet(); toast("Password reset. Share the temporary password over the phone or in person."); },
    "drawer-clip": () => { S.sess.drawer = S.sess.drawer === "clip" ? null : "clip"; renderSession(); },
    "drawer-files": () => { S.sess.drawer = S.sess.drawer === "files" ? null : "files"; renderSession(); },
    "drawer-close": () => { S.sess.drawer = null; renderSession(); },
    "clip-send": () => toast("Pasted on Avery's PC clipboard. Press Ctrl+V in the session."),
    "file-get": () => startXfer(d.n, "down"),
    "rule-edit": () => ruleSheet(S.rules.find((x) => x.id == d.id)), "rule-new": () => ruleSheet(null), "rule-save": () => { closeSheet(); toast("Rule saved"); },
    "tk-back": () => { if (S.tk) { S.tkLast = S.tk; S.tt.running = false; S.tt.why = "you left the ticket"; } S.tk = null; S.tkView = "queue"; S.tkEdit = {}; render(); },
    "tk-conn": () => { S.tkView = "connections"; S.tk = null; render(); },
    "conn-open": () => connSheet(d.n), "conn-test": () => toast("Connected. Read 1 ticket and wrote a test comment."), "conn-save": () => { closeSheet(); toast("Connection saved. Syncing now."); },
    "tk-new": () => sheet(`<header><h2>New ticket</h2></header><div class="bd"><div class="grid2" style="gap:12px"><label class="f"><span>Requester</span><input class="in" value="Avery Chen"></label><label class="f"><span>Device</span><input class="in" value="LT-AVERY-01"></label></div><label class="f" style="margin-top:12px"><span>Subject</span><input class="in" placeholder="Short summary"></label><label class="f" style="margin-top:12px"><span>Description</span><textarea class="in" rows="4"></textarea></label><div class="grid3" style="gap:12px;margin-top:12px"><label class="f"><span>Priority</span><select class="in"><option>Normal</option><option>Low</option><option>High</option><option>Urgent</option></select></label><label class="f"><span>Category</span><select class="in"><option>Hardware</option><option>Software</option><option>Printing</option><option>Accounts</option><option>Network</option></select></label><label class="f"><span>Assign to</span><select class="in"><option>Me</option><option>Service Desk</option><option>Infrastructure</option></select></label></div></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="tk-created">Create ticket</button></footer>`, true),
    "tk-created": () => { closeSheet(); toast("Ticket #1051 created"); },
    "tk-send": () => { const b = $("#tkbody"); const v = (b && b.value.trim()) || ""; if (!v) { toast("Write something first"); return; } S.tkThread.push({ k: S.tkMode === "note" ? "note" : "pub", who: limited() ? "Riley Park" : "Jordan Smith", role: S.tkMode === "note" ? "Internal note" : "IT", t: "10:46", body: v }); const after = ($("#tkafter") || {}).value; if (after) { S.tkThread.push({ k: "sys", t: "10:46", body: "Status changed to " + after.replace("Set to ", "") }); const tk = S.tickets.find((x) => x.id === S.tk); tk.status = after.replace("Set to ", ""); } render(); toast(S.tkMode === "note" ? "Note added. Only IT can see it." : "Reply sent to Avery (agent and email), and synced to ServiceNow."); },
    "tt-toggle": () => { S.tt.running = !S.tt.running; S.tt.auto = false; S.tt.why = S.tt.running ? "" : "paused by you"; render(); },
    "tt-add": () => sheet(`<header><h2>Add time</h2></header><div class="bd"><div class="grid2" style="gap:12px"><label class="f"><span>Time spent</span><input class="in" value="0:15"></label><label class="f"><span>Date</span><input class="in" value="Today"></label></div><label class="f" style="margin-top:12px"><span>What did you do?</span><input class="in" value="Called Avery to walk through the printer setup"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="tt-add-ok">Add</button></footer>`),
    "tt-add-ok": () => { closeSheet(); S.tt.secs += 900; render(); toast("Added 15 minutes"); },
    "tk-rd": () => { S.etab = "overview"; go("endpoint"); },
    "tk-link": () => toast("Pick a system: ServiceNow, Jira, Zendesk… (mockup)"), "tk-merge": () => toast("Pick the ticket to merge into (mockup)"),
    "toast-mock": () => toast("Not part of this mockup yet; it works like the real app today."),
    "org-menu": () => { S.menu2 = S.menu2 === "org" ? null : "org"; render(); },
    "new-menu": () => { S.menu2 = S.menu2 === "new" ? null : "new"; render(); },
    bell: () => { S.menu2 = S.menu2 === "bell" ? null : "bell"; render(); },
    "close-menu": () => { S.menu2 = S.menu2 === "close" ? null : "close"; render(); },
    "org-new": () => { S.menu2 = null; sheet(`<header><h2>Add organization</h2><p>Gets its own directory, policies, enrollment tokens and data.</p></header><div class="bd"><div class="grid2" style="gap:12px"><label class="f"><span>Name</span><input class="in" placeholder="Litware Inc."></label><label class="f"><span>Primary domain</span><input class="in mono" placeholder="corp.litware.example"></label><label class="f"><span>Start from template</span><select class="in"><option>Small office baseline</option><option>Dental and medical (HIPAA)</option><option>Retail with POS</option><option>Empty</option></select></label><label class="f"><span>Contract</span><select class="in"><option>Managed (10 h/month)</option><option>Managed Plus (40 h/month)</option><option>Pay as you go</option></select></label><label class="f"><span>SLA plan</span><select class="in"><option>Standard (4 h / 2 d)</option><option>Business (1 h / 8 h)</option><option>Priority (30 min / 4 h)</option></select></label><label class="f"><span>Technicians</span><select class="in"><option>Service Desk team</option><option>Choose people…</option></select></label></div><div style="margin-top:12px">${sw("ownbrand", true, "Use the organization's own logo and colors for its users")}</div><div style="margin-top:8px">${sw("sync", false, "Sync tickets with the organization's own ServiceNow or Jira")}</div></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="org-made">Add organization</button></footer>`, true); },
    "org-made": () => { closeSheet(); toast("Organization added. Enrollment token and welcome email are ready."); },
    "take-next": () => { const t = S.tickets.find((x) => inOrg(x) && !x.who && OPEN.includes(x.status)); if (t) { t.who = limited() ? "Riley Park" : "Jordan Smith"; t.status = "Open"; go("tickets"); openTicket(t.id); toast(`Assigned #${t.id} to you`); } },
    "toast-approved": () => toast("Approved. Avery's installer is starting as administrator."),
    "toast-ticketed": () => toast("Ticket created from the alert and assigned to the Service Desk"),
    "tk-cols": () => sheet(`<header><h2>Columns</h2><p>Choose what the ticket list shows.</p></header><div class="bd"><div class="grid2" style="gap:6px 14px">${Object.entries(TKCOL).map(([k, [l]]) => `<label class="row" style="flex-wrap:nowrap"><input type="checkbox" data-col="${k}" ${S.tkCols.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div></div><footer><button class="btn pri" data-act="cols-ok">Done</button></footer>`),
    "cols-ok": () => { S.tkCols = [...document.querySelectorAll("[data-col]:checked")].map((x) => x.dataset.col); closeSheet(); render(); },
    "tkf-clear": () => { S.tkF = { status: "", pri: "", who: "", type: "", contact: "", org: "" }; render(); },
    "tkf-contact-x": () => { S.tkF.contact = ""; render(); }, "tkf-org-x": () => { S.tkF.org = ""; render(); },
    "tk-filter-contact": () => { S.tkF.contact = d.v; S.tkTab = "closed" === S.tkTab ? "open" : S.tkTab; S.tk = null; S.tkTab = "all"; render(); },
    "tk-filter-company": () => { S.tkF.org = d.v; S.tk = null; S.tkTab = "all"; render(); },
    "fb-send": () => sheet(`<header><h2>Send feedback form</h2><p>Asks ${esc((S.tickets.find((x) => x.id === S.tk) || {}).contact || "the contact")} to rate this ticket. Uses the survey in Notifications and feedback.</p></header><div class="bd"><label class="f"><span>Send by</span><div class="chans" style="font-size:13px"><label><input type="checkbox" checked>Email</label><label><input type="checkbox" checked>Agent</label><label><input type="checkbox">SMS</label></div></label><label class="f" style="margin-top:12px"><span>Message (optional)</span><textarea class="in" rows="3">Hi Avery, how did we do on this one? It takes one click.</textarea></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="fb-sent">Send</button></footer>`),
    "fb-sent": () => { closeSheet(); S.tkThread.push({ k: "sys", t: "10:49", body: "Feedback form sent to the contact by email and agent" }); render(); toast("Feedback form sent"); },
    "cal-new": () => calSheet(1, 12, 0.5, "lunch", "Lunch"),
    "cal-sync": () => sheet(`<header><h2>Calendar sync</h2><p>Meetings come in so your day is complete; scheduled tickets and on-site visits go out to your calendar.</p></header><div class="bd"><table class="t">${[["Microsoft 365 / Outlook", "Connected · two-way · jordan.smith@contoso.example"], ["Google Calendar", "Not connected"], ["Apple iCloud (CalDAV)", "Not connected"], ["iCal feed (read-only, for phones)", "On · copy link"]].map(([a, b2]) => `<tr><td><b style="font-weight:500">${a}</b><div class="muted" style="font-size:12px">${b2}</div></td><td class="num"><button class="btn sm ${b2.startsWith("Not") ? "pri" : ""}" data-act="toast-mock">${b2.startsWith("Not") ? "Connect" : "Manage"}</button></td></tr>`).join("")}</table><div style="margin-top:12px">${sw("busy", true, "Show my scheduled tickets as busy in Outlook")}</div><div style="margin-top:8px">${sw("private", true, "Import meeting times only, not titles or attendees (private)")}</div></div><footer><button class="btn pri" data-close>Done</button></footer>`),
    "cal-save": () => { const ty = $("#cty").value, title = $("#ctt").value || EVT[ty][1]; const day = +$("#cday").value, st = parseFloat($("#cst").value), du = parseFloat($("#cdu").value); if (S.calEdit != null) S.events[S.calEdit] = [day, st, du, ty, title]; else S.events.push([day, st, du, ty, title]); S.calEdit = null; closeSheet(); render(); toast("Saved to your calendar and timesheet"); },
    "cal-del": () => { if (S.calEdit != null) S.events.splice(S.calEdit, 1); S.calEdit = null; closeSheet(); render(); },
    "ts-submit": () => toast("Timesheet sent to Jordan Smith for approval"),
    "tksel-clear": () => { S.tkSel = []; render(); },
    "bulk-close": () => { S.tickets.forEach((t) => { if (S.tkSel.includes(t.id)) t.status = "Closed"; }); toast(`Closed ${S.tkSel.length} tickets; contacts were emailed`); S.tkSel = []; render(); },
    "bulk-silent": () => { S.tickets.forEach((t) => { if (S.tkSel.includes(t.id)) t.status = "Closed (silent)"; }); toast(`Closed ${S.tkSel.length} tickets silently; nobody was notified`); S.tkSel = []; render(); },
    "tk-update": () => { const t = S.tickets.find((x) => x.id === S.tk); const ch = Object.entries(S.tkEdit); ch.forEach(([k, v]) => { t[k] = v; }); S.tkThread.push({ k: "sys", t: "10:47", body: `${limited() ? "Riley Park" : "Jordan Smith"} changed ${ch.map(([k, v]) => `${k === "pri" ? "priority" : k === "who" ? "assignee" : k === "org" ? "company" : k} → ${k === "org" ? orgOf(v).name : v || "none"}`).join(", ")}` }); S.tkEdit = {}; render(); toast(`Ticket updated (${ch.length} ${ch.length === 1 ? "change" : "changes"})`); },
    "tk-discard": () => { S.tkEdit = {}; render(); },
    "tk-take": () => { const t = S.tickets.find((x) => x.id === S.tk); t.who = limited() ? "Riley Park" : "Jordan Smith"; if (t.status === "New") t.status = "Open"; render(); toast("Assigned to you"); },
    "tk-close": () => { const t = S.tickets.find((x) => x.id === S.tk); t.status = "Closed"; S.menu2 = null; S.tkThread.push({ k: "sys", t: "10:48", body: "Closed · resolution and satisfaction survey emailed to " + t.contact }); render(); toast(`Closed #${t.id}. ${t.contact} was emailed.`); },
    "tk-close-silent": () => { const t = S.tickets.find((x) => x.id === S.tk); t.status = "Closed (silent)"; S.menu2 = null; S.tkThread.push({ k: "sys", t: "10:48", body: "Closed silently · no email, notification or survey" }); render(); toast(`Closed #${t.id} silently. Nobody was notified.`); },
    "task-add": () => { const v = ($("#newtask") || {}).value; if (v) { S.tasks.push([v, false, limited() ? "Riley Park" : "Jordan Smith"]); render(); } },
    plan: () => planSheet(),
    "from-current": () => { const L = activeLook(); if (L.id === "default") { S.custom = { light: { accent: "#007aff", bg: "#f5f5f7", panel: "#ffffff", sidebar: "#ececf0", ink: "#1d1d1f", wall: "" }, dark: { accent: "#0a84ff", bg: "#161618", panel: "#1f1f22", sidebar: "#28282c", ink: "#f5f5f7", wall: "" } }; } else S.custom = JSON.parse(JSON.stringify({ light: L.light, dark: L.dark })); S.preset = "custom"; saveLook(); render(); },
    "save-theme": () => sheet(`<header><h2>Save as a theme</h2><p>It appears with the presets, for you only.</p></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="tname" value="My theme"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="save-theme-ok">Save</button></footer>`),
    "save-theme-ok": () => { const n = ($("#tname").value || "My theme").slice(0, 32); const id = "saved-" + Date.now(); S.saved.push({ ...JSON.parse(JSON.stringify(S.custom)), id, name: n, saved: true }); S.preset = id; closeSheet(); saveLook(); render(); toast(`Saved “${n}”`); },
    "export-theme": () => { const j = JSON.stringify({ name: "My OpenDirectory theme", ...S.custom }, null, 2); navigator.clipboard && navigator.clipboard.writeText(j).catch(() => {}); toast("Copied the theme as JSON. Share it with other admins."); },
    "import-theme": () => sheet(`<header><h2>Import a theme</h2><p>Paste a theme someone copied as JSON.</p></header><div class="bd"><textarea class="in mono" id="tjson" rows="8" placeholder='{"light":{"accent":"#0e7c86",…},"dark":{…}}'></textarea><p id="terr" class="bad" style="font-size:12px"></p></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="import-ok">Import</button></footer>`),
    "import-ok": () => { try { const j = JSON.parse($("#tjson").value); const okP = (P) => P && ["accent", "bg", "panel", "sidebar", "ink"].every((k) => /^#[0-9a-f]{6}$/i.test(P[k] || "")); if (!okP(j.light) || !okP(j.dark)) throw new Error("It needs light and dark sets, each with accent, bg, panel, sidebar and ink as #rrggbb colors."); S.custom = { light: { wall: "", ...j.light }, dark: { wall: "", ...j.dark } }; S.preset = "custom"; closeSheet(); saveLook(); render(); toast("Theme imported"); } catch (x) { $("#terr").textContent = x.message.startsWith("It needs") ? x.message : "That isn't valid theme JSON."; } },
    "reset-look": () => { S.theme = "system"; S.preset = "default"; S.round = "default"; S.density = "comfortable"; S.textSize = "default"; S.solid = false; S.icon.variant = "default"; saveIcon(); saveLook(); render(); toast("Appearance reset"); },
    ptest: () => { const r = $("#ptres"); r.innerHTML = `<span class="spin" style="display:inline-block;vertical-align:middle"></span> Connecting…`; setTimeout(() => { r.innerHTML = `<span class="good">✓ Connected. Wrote, read and deleted a test file (240 ms).</span>`; }, 900); },
    "plan-save": () => { closeSheet(); if (S.state === "empty") S.state = "normal"; render(); toast("Backup plan saved. First backup runs in 6 hours."); },
    "rs-2": () => restoreSheet(2), "rs-3": () => restoreSheet(3), "rs-go": () => restoreSheet(4),
    "rs-done": () => { closeSheet(); toast("Safety backup taken. Restore staged; the server restarts in a moment."); },
    "nt-open": () => { S.menu2 = null; S.pop = null; S.nt = { title: "", desc: "", status: "New", pri: "Normal", who: "", team: "Service Desk", org: allOrgs() ? "contoso" : S.org, contact: S.panel && S.panel.kind === "contact" ? S.panel.key : "", type: "Incident", cat: "Hardware", sub: "Display", due: "Tomorrow 12:00", dev: "" }; S.panel = null; render(); setTimeout(() => { const t2 = $("#nttitle"); if (t2) t2.focus(); }, 0); },
    "nt-close": () => { S.nt = null; S.pop = null; render(); },
    "nt-create": () => { const n = S.nt; if (!n.title.trim()) { toast("Give the ticket a title"); $("#nttitle").focus(); return; } if (!n.contact) { toast("Pick a contact"); S.pop = "nt|contact"; overlays(); return; } const id = Math.max(...S.tickets.map((x) => x.id).filter((x) => x < 2000)) + 1; S.tickets.unshift({ id, subj: n.title, contact: n.contact, org: n.org, status: n.status, pri: n.pri, impact: "Low", urgency: "Medium", type: n.type, team: n.team, who: n.who, cat: n.cat, sub: n.sub, src: "Admin Center", sla: "Respond in 1 h", slaT: "ok", due: n.due, upd: "Just now", dev: n.dev, cc: [], tags: [] }); S.act[id] = [{ k: "msg", who: ME(), role: "it", via: Object.keys(S.chan).filter((c) => S.chan[c] && c !== "teams").map((c) => ({ email: "Email", agent: "Agent", sms: "SMS" })[c]), to: person(n.contact).email, t: "now", body: n.desc || n.title }, { k: "event", who: "System", t: "now", icon: "sparkles", text: `Created by ${ME()} in the Admin Center` }]; toast(`Ticket #${id} created`); if (S.ntMore) { S.nt = { ...n, title: "", desc: "" }; overlays(); $("#nttitle").focus(); } else { S.nt = null; openTicket(id); } },
    "tk-send": () => { const b = $("#tkbody"); const v = (b && b.value.trim()) || ""; if (!v) { toast("Write something first"); return; } const t = S.tickets.find((x) => x.id === S.tk); const via = Object.keys(S.chan).filter((c) => S.chan[c]).map((c) => ({ email: "Email", agent: "Agent", sms: "SMS", teams: "Teams" })[c]); actFor(t).push(S.tkMode === "note" ? { k: "note", who: ME(), t: "now", body: v } : { k: "msg", who: ME(), role: "it", via: via.length ? via : ["Email"], to: person(t.contact).email + (t.cc.length ? " · Cc " + t.cc.join(", ") : ""), t: "now", body: v }); const after = ($("#tkafter") || {}).value; if (after) applyProp("tk", "status", after); render(); toast(S.tkMode === "note" ? "Note added" : `Sent by ${via.join(" and ")}`); },
    "edit-save": () => { const t = S.tickets.find((x) => x.id === S.tk); const a = actFor(t)[S.editAct]; const v = $("#editbody").value; if (v !== a.body) { a.body = v; a.edited = true; a.editedBy = ME(); } S.editAct = null; render(); toast("Saved"); },
    "edit-cancel": () => { S.editAct = null; render(); },
    "tk-take": () => { applyProp("tk", "who", ME()); const t = S.tickets.find((x) => x.id === S.tk); if (t.status === "New") applyProp("tk", "status", "Open"); render(); },
    "tk-close": () => { S.menu2 = null; applyProp("tk", "status", "Closed"); const t = S.tickets.find((x) => x.id === S.tk); actFor(t).push({ k: "event", who: "System", t: "now", icon: "mail", text: `Resolution and feedback survey sent to ${t.contact} by ${S.chan.sms ? "email and SMS" : "email"}` }); render(); toast(`Closed #${t.id}. ${t.contact} was emailed.`); setTimeout(() => { if (!fbOf(t)) { actFor(t).push({ k: "feedback", who: t.contact, t: "now", rating: 4, comment: "Fixed, but it took a while to get admin rights for the installer.", answers: [["Was it fixed the first time?", "No"]] }); if (S.tk === t.id) render(); toast(`${t.contact} rated #${t.id}: 🙂 Good`); } }, 3500); },
    "tk-close-silent": () => { S.menu2 = null; applyProp("tk", "status", "Closed (silent)"); const t = S.tickets.find((x) => x.id === S.tk); actFor(t).push({ k: "event", who: "System", t: "now", icon: "bell-off", text: "Closed silently. No email, notification or survey was sent." }); render(); toast(`Closed #${t.id} silently`); },
    "fb-sent": () => { closeSheet(); const t = S.tickets.find((x) => x.id === S.tk); actFor(t).push({ k: "event", who: ME(), t: "now", icon: "smile", text: `Feedback form sent to ${t.contact} by email and agent` }); render(); toast("Feedback form sent"); setTimeout(() => { if (!fbOf(t)) { actFor(t).push({ k: "feedback", who: t.contact, t: "now", rating: 5, comment: "Riley sorted it quickly. Thanks!", answers: [["Was it fixed the first time?", "Yes"]] }); if (S.tk === t.id) render(); toast(`${t.contact} rated #${t.id}: 😀 Great`); } }, 3500); },
    "more-menu": () => { S.menu2 = S.menu2 === "more" ? null : "more"; render(); },
    "panel-close": () => { S.panel = null; render(); },
    "tm-new": () => { const now = new Date(); const to = "10:52", from = "10:37"; S.tm = { who: ME(), from, to, work: "Remote support", bill: true, note: "" }; render(); },
    "tm-close": () => { S.tm = null; render(); },
    "tm-save": () => { const t = S.tickets.find((x) => x.id === S.tk); const m = S.tm; const [a, b] = [m.from, m.to].map((x) => { const [h, mm] = x.split(":").map(Number); return h * 60 + mm; }); const e2 = { k: "time", who: m.who, t: m.i != null ? (actFor(t)[m.i].t) : "now", from: m.from, to: m.to, min: Math.max(0, b - a), work: $("#tmwork").value, bill: m.bill, note: $("#tmnote").value }; if (m.i != null) actFor(t)[m.i] = e2; else actFor(t).push(e2); S.tm = null; render(); toast(m.i != null ? "Time entry updated" : `Logged ${fmtM(e2.min)}`); },
    "tm-del": () => { const t = S.tickets.find((x) => x.id === S.tk); actFor(t).splice(S.tm.i, 1); S.tm = null; render(); toast("Time entry deleted"); },
    "tt-commit": () => { const t = S.tickets.find((x) => x.id === S.tk); const min = Math.max(1, Math.round(S.tt.secs / 60)); actFor(t).push({ k: "time", who: ME(), t: "now", from: "10:40", to: `10:${String(40 + Math.min(min, 19)).padStart(2, "0")}`, min, work: "Remote support", bill: true, note: "From the timer" }); S.tt.secs = 0; render(); toast(`Saved ${fmtM(min)} from the timer`); },
    "tt-add": () => { S.tm = { who: ME(), from: "10:37", to: "10:52", work: "Remote support", bill: true, note: "" }; render(); },
    "tk-filter-contact": () => { S.tkF.contact = d.v; S.tk = null; S.tkTab = "all"; render(); },
    "doc-more": () => { S.menu2 = S.menu2 === "docmore" ? null : "docmore"; render(); },
    "doc-reviewed": () => { const dd = DOCS.find((x) => x.id === S.doc); if (dd) dd.rev = null; render(); toast("Marked as reviewed. Next review in 6 months."); },
    "doc-new": () => { S.dmode = "split"; const id = "d" + (DOCS.length + 10); DOCS.unshift({ id, org: allOrgs() ? "global" : S.org, cat: "Procedures", title: "Untitled document", upd: "Just now", tags: [], vis: "Internal", body: "# Untitled document\n\nStart typing. Use [[ to link a ticket, document or asset, and {{password:Name}} to reference a password." }); S.doc = id; S.dq = ""; S.dmode = "split"; go("docs"); render(); setTimeout(() => { const ta = $("#dbody"); if (ta) ta.focus(); }, 0); },
    "pw-new": () => sheet(`<header><h2>New password</h2><p>${allOrgs() ? "Pick the organization" : orgOf2(S.org).name}'s vault</p></header><div class="bd"><div class="grid2" style="gap:12px"><label class="f"><span>Name</span><input class="in" placeholder="Firewall admin"></label><label class="f"><span>Folder</span><select class="in"><option>Network</option><option>Servers</option><option>Cloud</option><option>Vendors</option><option>Printers</option></select></label><label class="f"><span>Username</span><input class="in mono"></label><label class="f"><span>URL</span><input class="in mono" placeholder="https://"></label></div><label class="f" style="margin-top:12px"><span>Password</span><div class="code"><span class="mono">tK8#pZ2!wQe7-Rn4vX</span><button class="btn sm" data-act="pw-gen">${ic("refresh-cw")}Generate</button></div><small>20 characters, symbols on · strength: strong · not found in known breaches</small></label><div class="grid2" style="gap:12px;margin-top:12px"><label class="f"><span>One-time codes (TOTP secret)</span><input class="in mono" placeholder="Optional"></label><label class="f"><span>Linked asset</span><input class="in" placeholder="e.g. FW-HQ"></label><label class="f"><span>Who can see it</span><select class="in"><option>All technicians on this organization</option><option>Infrastructure team</option><option>Domain Admins only</option></select></label><label class="f"><span>Remind me to rotate</span><select class="in"><option>Every 90 days</option><option>Every year</option><option>Never</option></select></label></div></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="pw-saved">Save</button></footer>`, true),
    "pw-saved": () => { closeSheet(); toast("Saved to the vault"); },
    "pw-gen": () => toast("New password generated (20 characters)"),
    "pw-reveal": () => { const reason = ($("#pwreason") || {}).value; if (!reason) { toast("Give a reason first"); return; } S.pwShown = d.id; pwSheet(PW.find((x) => x.id === d.id)); toast(`Revealed. Logged with reason “${reason}”.`); setTimeout(() => { S.pwShown = null; }, 30000); },
    "pw-share": () => toast("One-time link copied. It works once and expires in 24 hours."),
    "link-pick": () => { S.lq = ""; linkSheet(); },
  };
  acts[a] && acts[a]();
});
function runUpdate(fail) {
  const u = S.upd; u.step = 0; u.progress = 0; u.fail = false; render();
  const t = setInterval(() => {
    if (u.step === 0) { u.progress += 20; if (u.progress >= 100) u.step = 1; }
    else if (u.step === 1 && fail) { u.fail = true; clearInterval(t); }
    else if (u.step < 4) u.step++;
    else { clearInterval(t); u.step = -1; u.status = "current"; toast("Updated to 0.18.0 and restarted"); }
    if (S.route === "updates") render();
  }, 600);
}

// Menus stay inside the window: on a phone-shaped window they open as bottom sheets (styles.css);
// elsewhere a menu that would run off an edge opens upward, moves in from the side, or scrolls.
function fitMenus() {
  const f = document.getElementById("frame"); if (!f) return;
  if (f.dataset.shape === "narrow") { document.querySelectorAll(".menu2").forEach((m) => { if (!m.querySelector(":scope > .mclose")) m.insertAdjacentHTML("beforeend", `<button class="mclose" type="button">Cancel</button>`); }); return; }
  const fr = f.getBoundingClientRect(), sc = fr.width / (f.offsetWidth || fr.width) || 1, pad = 8 * sc;
  const bottomOf = (sel) => { const e = document.querySelector(sel); const r = e && e.getBoundingClientRect(); return r && r.height ? r.bottom : -Infinity; };
  document.querySelectorAll(".menu2").forEach((m) => {
    if (m.dataset.fitted) return; m.dataset.fitted = "1";
    let r = m.getBoundingClientRect(); if (!r.width) return;
    // Below the mockup's strip, the session tabs and, for menus on the page, the top bar.
    const top = Math.max(fr.top, bottomOf(".strip"), bottomOf("#session .stabs"), m.closest(".topbar, .sess") ? -Infinity : bottomOf(".topbar"));
    if (r.right > fr.right - pad) m.style.translate = `${-Math.ceil((r.right - fr.right + pad) / sc)}px 0`;
    else if (r.left < fr.left + pad) m.style.translate = `${Math.ceil((fr.left + pad - r.left) / sc)}px 0`;
    r = m.getBoundingClientRect();
    if (r.bottom > fr.bottom - pad) {
      const anchor = m.parentElement.getBoundingClientRect(), above = anchor.top - top - pad, below = fr.bottom - pad - anchor.bottom;
      if (above > below && r.height > below) { m.style.top = "auto"; m.style.bottom = "calc(100% + 4px)"; m.style.maxHeight = `${Math.floor(above / sc)}px`; }
      else m.style.maxHeight = `${Math.floor((fr.bottom - pad - r.top) / sc)}px`;
      m.style.overflowY = "auto";
    }
  });
}
new MutationObserver(() => requestAnimationFrame(fitMenus)).observe(document.body, { childList: true, subtree: true });

fromHash();
}
