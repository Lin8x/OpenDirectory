// OpenDirectory Admin Center mockup. Plain JS, made-up data, nothing connects anywhere.
{
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n, extra = "") => `<i data-lucide="${n}" ${extra}></i>`;
const icons = () => { try { window.lucide && lucide.createIcons({ attrs: { class: "i" } }); } catch (e) { /* icons are optional */ } };

const SCREENS = [
  ["sign-in", "Sign-in page"], ["endpoint", "Manage an endpoint"], ["security", "Sign-in & security"], ["linked-devices", "Linked devices"],
  ["updates", "About and updates"], ["appearance", "Appearance"], ["backups", "Backup & Restore"], ["mobile-app", "Mobile app"],
];
const S = {
  route: "sign-in", state: "normal", theme: "light", role: "admin", etab: "overview", req: true, laps: false, rd: null, access: [],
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
    { id: 4, name: "ops-laptop", type: "od CLI (Linux)", icon: "terminal", conn: "Internet (od.contoso.example)", seen: "3 days ago", status: "offline" },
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
S.theme = "system"; S.preset = "default"; S.round = "default"; S.density = "comfortable"; S.textSize = "default"; S.solid = false;
S.custom = { accent: "#007aff", bg: "#f5f5f7", panel: "#ffffff", sidebar: "#ececf0", ink: "#1d1d1f", dark: false };
S.saved = [];
const PRESETS = [
  { id: "default", name: "Default", note: "Follows System, Light or Dark" },
  { id: "graphite", name: "Graphite", accent: "#5f6368", bg: "#f3f3f4", panel: "#ffffff", sidebar: "#e7e7ea", ink: "#1c1c1e" },
  { id: "ocean", name: "Ocean", accent: "#0e7c86", bg: "#edf5f6", panel: "#ffffff", sidebar: "#d9e9ec", ink: "#0f2a2e" },
  { id: "forest", name: "Forest", accent: "#2f7d4f", bg: "#f0f4ef", panel: "#ffffff", sidebar: "#dfe8dc", ink: "#16241a" },
  { id: "sunset", name: "Sunset", accent: "#d9480f", bg: "#faf3ee", panel: "#ffffff", sidebar: "#f0e2d8", ink: "#2b1d14" },
  { id: "midnight", name: "Midnight", dark: true, accent: "#58a6ff", bg: "#0d1117", panel: "#161b22", sidebar: "#11161d", ink: "#e6edf3" },
  { id: "slate", name: "Slate", dark: true, accent: "#38bdf8", bg: "#0f172a", panel: "#1e293b", sidebar: "#131c31", ink: "#e2e8f0" },
  { id: "contrast", name: "High contrast", accent: "#0040dd", bg: "#ffffff", panel: "#ffffff", sidebar: "#ffffff", ink: "#000000", contrast: true },
];
try { const t = JSON.parse(localStorage.getItem("od-mock-appearance") || "null"); if (t) Object.assign(S, t); } catch (e) { /* no storage */ }
const saveLook = () => { try { localStorage.setItem("od-mock-appearance", JSON.stringify({ theme: S.theme, preset: S.preset, custom: S.custom, saved: S.saved, round: S.round, density: S.density, textSize: S.textSize, solid: S.solid })); } catch (e) { /* ignore */ } };
const viewerDark = () => document.documentElement.getAttribute("data-theme") === "dark" || (!document.documentElement.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
function lum(hex) { const c = hex.replace("#", "").match(/../g).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function activeLook() {
  if (S.preset === "custom") return S.custom;
  const sv = S.saved.find((x) => x.id === S.preset); if (sv) return sv;
  return PRESETS.find((x) => x.id === S.preset) || PRESETS[0];
}
const VARS = ["--accent", "--bg", "--panel", "--sidebar", "--ink", "--panel-2", "--line", "--ink-2", "--ink-3", "--accent-soft", "--fill", "--material", "--hairline", "--accent-ink"];
function applyLook() {
  const root = document.documentElement, L = activeLook();
  const dark = L.id === "default" ? (S.theme === "dark" || (S.theme === "system" && viewerDark())) : !!L.dark;
  root.classList.toggle("dark", dark);
  VARS.forEach((v) => root.style.removeProperty(v));
  if (L.id !== "default") {
    const mix = (a, b, p) => `color-mix(in srgb, ${a} ${p}%, ${b})`;
    const set = (k, v) => root.style.setProperty(k, v);
    set("--accent", L.accent); set("--bg", L.bg); set("--panel", L.panel); set("--sidebar", L.sidebar); set("--ink", L.ink);
    set("--panel-2", mix(L.panel, L.ink, 94)); set("--line", L.contrast ? L.ink : mix(L.panel, L.ink, 86));
    set("--ink-2", mix(L.ink, L.panel, L.contrast ? 100 : 78)); set("--ink-3", mix(L.ink, L.panel, L.contrast ? 85 : 55));
    set("--accent-soft", mix(L.accent, L.panel, dark ? 22 : 12)); set("--fill", mix(L.ink, L.panel, dark ? 16 : 9));
    set("--material", mix(L.panel, "transparent", 94)); set("--hairline", L.contrast ? L.ink : mix(L.ink, "transparent", 12));
    set("--accent-ink", contrast(L.accent, "#ffffff") >= 3 ? "#ffffff" : "#000000");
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
  document.body.appendChild(t); icons(); setTimeout(() => t.remove(), 3200);
}
function sheet(html, wide) {
  $("#layer").innerHTML = `<div class="scrim" data-close><div class="sheet ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div></div>`;
  icons(); const f = $("#layer input, #layer button.pri"); f && f.focus();
}
const closeSheet = () => { $("#layer").innerHTML = ""; clearInterval(S._timer); };
const loading = () => `<div class="grid2">${[1, 2, 3, 4].map(() => card(`<span class="skel" style="width:140px;margin:0"></span>`, `<div class="skel" style="width:80%"></div><div class="skel" style="width:60%"></div><div class="skel" style="width:70%"></div>`)).join("")}</div>`;
const errorBox = (what) => card(`${ic("wifi-off")}Can't reach the Management Server`, `${callout("bad", "Couldn't load " + what, "The Management Server at 192.168.1.20:8443 didn't answer within 10 seconds. It reconnects on its own; nothing you change here is lost.")}<div class="row" style="margin-top:12px"><button class="btn" data-act="retry">${ic("refresh-cw")}Try again</button><button class="btn ghost" data-act="diag">Copy diagnostics</button></div>`);

/* ---------- shell ---------- */
const NAV = [
  ["", [["layout-dashboard", "Overview"]]],
  ["Directory", [["users", "Users"], ["users-round", "Security Groups"], ["folder-tree", "Organizational Units"], ["shield-half", "Delegation of Control"], ["file-lock-2", "Access Policies"], ["key-round", "Password Policies"], ["trash-2", "Recycle Bin"]]],
  ["Endpoints", [["monitor", "Endpoints", "endpoint"], ["smartphone", "Mobile Devices"], ["circle-plus", "Enrollment"], ["terminal", "Script Library"], ["download", "Patch Management"], ["life-buoy", "Help Desk"]]],
  ["Policy", [["shield-check", "Group Policy"]]],
  ["Monitoring", [["network", "Topology Map"], ["scroll-text", "Audit Log"], ["copy-plus", "Replication & Failover"]]],
  ["Administration", [["globe", "Network Services"], ["flask-conical", "Network Lab"], ["database-backup", "Backup & Restore", "backups"], ["link", "Linked Devices", "linked-devices", true], ["settings", "Settings", "updates"]]],
];
function shell(content) {
  const settingsRoutes = ["security", "linked-devices", "updates", "appearance"];
  const tech = S.role === "tech";
  const TECH_OK = ["Overview", "Users", "Security Groups", "Endpoints", "Mobile Devices", "Help Desk", "Script Library", "Audit Log"];
  const nav = NAV.map(([sec, items]) => [sec, tech ? items.filter(([, l]) => TECH_OK.includes(l)) : items]).filter(([, items]) => items.length).map(([sec, items]) => `${sec ? `<h6>${sec}</h6>` : ""}${items.map(([i, l, r, isNew]) => {
    const on = r && (r === S.route || (l === "Settings" && settingsRoutes.includes(S.route) && S.route !== "linked-devices"));
    return `<a ${r ? `href="#${r}"` : `data-act="other"`} class="${on ? "on" : ""}" tabindex="0">${ic(i)}${l}${isNew ? `<span class="new">New</span>` : ""}</a>`;
  }).join("")}`).join("");
  return `<aside class="side"><div class="brand"><div class="logo">${ic("network")}</div><div><div class="n">OpenDirectory</div><div class="d">corp.contoso.example</div></div></div>
    <div class="search">${ic("search")}<span>Search</span><kbd>Ctrl K</kbd></div>
    <nav class="nav">${nav}</nav>
    <div class="foot"><a data-act="other">${ic("book-open")}Learn</a>
      <div class="ver" data-go="updates">${S.upd.status === "available" ? `<span class="dot"></span>Update available: 0.18.0` : `${ic("circle-check")}Version 0.17.0 · up to date`}</div>
      ${tech ? `<a data-act="my-access">${ic("badge-check")}My access</a>` : ""}
      <div class="me">${tech ? `<div class="av" style="background:linear-gradient(160deg,#ffb35c,#e8590c)">RP</div><div><div style="font-weight:600">Riley Park</div><div class="muted" style="font-size:11px">Help Desk Tier 1 · Staff OU</div></div>` : `<div class="av">JS</div><div><div style="font-weight:600">Jordan Smith</div><div class="muted" style="font-size:11px">Domain Admin</div></div>`}</div></div></aside>
    <main id="main"><div class="page">${content}</div></main>`;
}
function settingsTabs() {
  const t = [["server", "Server & connection"], ["security", "Sign-in & security"], ["linked-devices", "Linked devices"], ["appearance", "Appearance"], ["updates", "About and updates"]];
  return `<div class="ph"><div><h1>Settings</h1><p>How this Management Server is reached, who can sign in, which devices are linked, and how OpenDirectory stays up to date.</p></div></div>
  <div class="tabs" role="tablist">${t.map(([k, l]) => `<button role="tab" class="${S.route === k ? "on" : ""}" ${k === "server" ? `data-act="other"` : `data-go="${k}"`}>${l}</button>`).join("")}</div>`;
}

/* ---------- sign-in page ---------- */
function signinPage() {
  const s = S.signin;
  const brand = `<div style="display:flex;justify-content:center"><div class="logo" style="width:52px;height:52px;border-radius:13px">${ic("network", 'style="width:28px;height:28px"')}</div></div>`;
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
  ${card(`${ic("link")}Linked devices`, list.length ? `<table class="t"><thead><tr><th>Device</th><th>Connection</th><th class="num">Last seen</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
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

/* ---------- appearance ---------- */
function swatch(L) {
  if (L.id === "default") return `<span style="display:flex;height:100%"><span style="flex:1;background:#f5f5f7"></span><span style="flex:1;background:#161618"></span></span>`;
  return `<span style="display:grid;grid-template-columns:30% 1fr;height:100%;background:${L.bg}"><span style="background:${L.sidebar};border-right:1px solid rgb(0 0 0 / .08)"></span><span style="padding:8px"><span style="display:block;height:22px;border-radius:5px;background:${L.panel};box-shadow:0 0 0 .5px rgb(0 0 0 / .12)"></span><span style="display:block;width:46%;height:8px;border-radius:4px;background:${L.accent};margin-top:7px"></span><span style="display:block;width:70%;height:5px;border-radius:3px;background:${L.ink};opacity:.5;margin-top:6px"></span></span></span>`;
}
function appearancePage() {
  if (S.state === "loading") return settingsTabs() + loading();
  if (S.state === "error") return settingsTabs() + errorBox("appearance");
  const all = [...PRESETS, ...(S.state === "empty" ? [] : S.saved)];
  const tiles = all.map((L) => `<button class="theme-tile ${S.preset === L.id ? "on" : ""}" data-preset="${L.id}" aria-pressed="${S.preset === L.id}"><span class="sw-prev">${swatch(L)}</span><span class="tn">${esc(L.name)}</span><span class="muted" style="font-size:11px">${L.id === "default" ? "Light and dark" : L.dark ? "Dark" : L.contrast ? "Light · WCAG AAA text" : L.saved ? "Your theme" : "Light"}</span></button>`).join("")
    + `<button class="theme-tile ${S.preset === "custom" ? "on" : ""}" data-preset="custom"><span class="sw-prev">${swatch({ ...S.custom, id: "c" })}</span><span class="tn">Custom</span><span class="muted" style="font-size:11px">Edit below</span></button>`;
  const c = S.custom;
  const field = (k, l) => `<label class="f"><span>${l}</span><span class="row" style="flex-wrap:nowrap"><input type="color" value="${c[k]}" data-cc="${k}" aria-label="${l}" style="width:40px;height:30px;border:1px solid var(--line);border-radius:7px;background:none;padding:2px;cursor:pointer"><input class="in mono" value="${c[k]}" data-ch="${k}" maxlength="7" aria-label="${l} hex"></span></label>`;
  const ratio = contrast(c.ink, c.bg), aratio = contrast(c.accent, c.panel);
  const seg = (key, opts) => `<div class="tabs" style="margin:0">${opts.map(([v, l]) => `<button class="${String(S[key]) === v ? "on" : ""}" data-look="${key}" data-val="${v}">${l}</button>`).join("")}</div>`;
  return settingsTabs() + `<div class="stack">
  ${card(`${ic("palette")}Theme`, `<div class="themes">${tiles}</div>
    <div class="row" style="margin-top:14px"><span class="muted">Mode for Default:</span>${seg("theme", [["system", "System"], ["light", "Light"], ["dark", "Dark"]])}</div>`,
    { sub: "Only changes how the Admin Center looks for you. Your organization's logo and accent from Branding stay the default for everyone else." })}
  ${card(`${ic("pipette")}Custom colors`, `<div class="grid3" style="grid-template-columns:repeat(5,minmax(0,1fr));gap:12px">${field("accent", "Accent")}${field("bg", "Background")}${field("panel", "Cards and panels")}${field("sidebar", "Sidebar")}${field("ink", "Text")}</div>
    <div style="margin-top:12px">${sw("cdark", c.dark, "This is a dark theme (dark scroll bars, form controls and charts)")}</div>
    <div style="margin-top:12px">${ratio < 4.5 ? callout("warn", `Text contrast is ${ratio.toFixed(1)}:1`, "Below the 4.5:1 that WCAG AA asks for, so text may be hard to read. Darken the text or lighten the background.") : callout("good", `Text contrast ${ratio.toFixed(1)}:1 · accent ${aratio.toFixed(1)}:1`, ratio >= 7 ? "Passes WCAG AAA." : "Passes WCAG AA.")}</div>
    <div class="row" style="margin-top:12px"><button class="btn" data-act="from-current">Start from the current theme</button><button class="btn" data-act="save-theme">${ic("save")}Save as a theme</button><button class="btn" data-act="export-theme">${ic("copy")}Copy as JSON</button><button class="btn" data-act="import-theme">${ic("upload")}Import</button></div>`,
    { sub: "Pick any color. Lines, muted text and tints are worked out from these, so everything stays readable." })}
  ${card(`${ic("sliders-horizontal")}Layout and text`, `<div class="grid2" style="gap:14px">
    <label class="f"><span>Corners</span>${seg("round", [["square", "Square"], ["default", "Rounded"], ["round", "Extra round"]])}</label>
    <label class="f"><span>Density</span>${seg("density", [["compact", "Compact"], ["comfortable", "Comfortable"]])}<small>Compact fits more rows in tables and lists.</small></label>
    <label class="f"><span>Text size</span>${seg("textSize", [["small", "Small"], ["default", "Default"], ["large", "Large"]])}</label>
    <div>${sw("solid", S.solid, "Reduce transparency (solid sidebar and menus)")}<p class="muted" style="font-size:12px;margin:6px 0 0">Also follows the OS setting when that's on.</p></div></div>
    <div class="row" style="margin-top:14px"><button class="btn dng" data-act="reset-look">Reset appearance</button></div>`)}
  </div>`;
}

/* ---------- endpoint management ---------- */
const PERMS = [
  ["view_endpoints", "See endpoints, inventory and compliance", true], ["remote_desktop", "Remote desktop (with the user's OK)", true], ["help_desk", "Chat with users (Help Desk)", true],
  ["endpoint_actions", "Refresh, restart the agent, install updates, message the user", true], ["manage_software", "Install, update and remove apps", true],
  ["view_users", "See user accounts", true], ["reset_passwords", "Reset passwords (never admins)", true], ["approve_apps", "Approve apps from the software catalog for users", true],
  ["background_session", "Background (hidden) sessions", false], ["remote_shell", "Remote shell", false], ["run_scripts", "Run scripts", false], ["read_laps", "See the local admin password (LAPS)", false],
  ["manage_services", "Manage services and processes", false], ["grant_admin", "Give users admin rights on the whole computer", false], ["edit_policy", "Edit GPOs and settings", false],
];
const can = (k) => S.role === "admin" || (PERMS.find((x) => x[0] === k) || [])[2] || S.access.includes(k);
const permName = (k) => (PERMS.find((x) => x[0] === k) || [k, k])[1];
const lockBtn = (k, label, icon) => `<button class="btn" data-locked="${k}" title="Needs: ${esc(permName(k))}">${ic("lock")}${label}</button>`;
function locked(k, what) {
  return card(`${ic("lock")}${what}`, `<div class="empty" style="padding:22px 10px"><div class="ei">${ic("lock")}</div><h4>Not included in your role</h4><p>Help Desk Tier 1 can't ${esc(permName(k).toLowerCase())} on endpoints. A Domain Admin can do it, or give you temporary access.</p>
    <div class="row" style="justify-content:center"><button class="btn pri" data-locked="${k}">Request temporary access</button><button class="btn" data-act="escalate">Hand it to an admin</button></div></div>`);
}
function deniedPage() {
  return card(`${ic("lock")}Settings`, `<div class="empty"><div class="ei">${ic("lock")}</div><h4>Only Domain Admins can open this</h4><p>You're signed in as Riley Park (Help Desk Tier 1). Server settings, backups and linked devices are managed by Domain Admins.</p><button class="btn" data-act="my-access">See my access</button></div>`);
}
function endpointPage() {
  const tech = S.role === "tech";
  if (S.state === "loading") return loading();
  if (S.state === "error") return errorBox("LT-AVERY-01");
  if (S.state === "empty") return `<div class="ph"><div><h1>Endpoints</h1><p>${tech ? "Endpoints in your scope: Staff OU and its child OUs." : "Every computer and server with the Endpoint Agent."}</p></div></div>` + card(`${ic("monitor")}Endpoints`, `<div class="empty"><div class="ei">${ic("monitor")}</div><h4>${tech ? "No endpoints in your scope yet" : "No endpoints yet"}</h4><p>${tech ? "A Domain Admin decides which OUs you can manage." : "Install the Endpoint Agent with an enrollment token to add one."}</p>${tech ? "" : `<button class="btn pri" data-act="other">Enroll an endpoint</button>`}</div>`);
  const tabs = [["overview", "Overview"], ["policy", "Policy"], ["manage", "Manage"], ["scripts", "Scripts"], ["shell", "Remote shell"], ["helpdesk", "Help Desk"], ["activity", "Activity"]];
  const lockedTab = { scripts: "run_scripts", shell: "remote_shell" };
  const head = `<div class="muted" style="font-size:12px;margin-bottom:6px"><a class="acc" data-act="other" style="cursor:pointer">Endpoints</a> › Staff › Laptops</div>
  <div class="ph"><div><h1 style="display:flex;align-items:center;gap:10px">LT-AVERY-01 <span class="pill good">● Online</span>${S.issue ? "" : ""}</h1>
    <p>Windows 11 Pro 24H2 · Dell Latitude 7450 · Avery Chen signed in · Staff/Laptops · Endpoint Agent 0.17.0 (visible)</p></div></div>
  <div class="row" style="margin:-6px 0 16px">
    <button class="btn pri" data-act="rd-start">${ic("monitor-play")}Remote desktop</button>
    ${can("background_session") ? `<button class="btn" data-act="bg-start">${ic("eye-off")}Background mode</button>` : lockBtn("background_session", "Background mode")}
    <button class="btn" data-act="toast-refresh">${ic("refresh-cw")}Refresh inventory</button>
    <button class="btn" data-act="msg-user">${ic("message-square")}Message user</button>
    <button class="btn" data-act="toast-agent">${ic("rotate-cw")}Restart agent</button>
    ${tech ? "" : `<button class="btn ghost dng" data-act="other">${ic("trash-2")}Retire</button>`}
  </div>
  ${tech ? callout("info", "", `You're working as <strong>Riley Park, Help Desk Tier 1</strong>. Locked buttons need a permission your role doesn't have. <button class="link" data-act="my-access">See my access</button>`) + `<div style="height:14px"></div>` : ""}
  ${S.req ? requestCard() + `<div style="height:16px"></div>` : ""}
  ${S.rd ? rdCard() + `<div style="height:16px"></div>` : ""}
  <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="${S.etab === k ? "on" : ""}" data-etab="${k}">${lockedTab[k] && !can(lockedTab[k]) ? "🔒 " : ""}${l}</button>`).join("")}</div>`;
  let body = "";
  const t = S.etab;
  if (t === "overview") body = `<div class="grid2"><div class="stack">
    ${card("Hardware", `<dl class="rows"><dt>Manufacturer</dt><dd>Dell Inc.</dd><dt>Model</dt><dd>Latitude 7450</dd><dt>Serial number</dt><dd class="mono sel">7HQX2M3</dd><dt>Processor</dt><dd>Intel Core Ultra 7 165U (14 threads)</dd><dt>Memory</dt><dd>32 GB</dd><dt>Storage</dt><dd>512 GB NVMe · 61% free</dd><dt>Uptime</dt><dd>2 days, 4 hours</dd></dl>`)}
    ${card(`${ic("network")}Network`, `<dl class="rows"><dt>IP address</dt><dd class="mono">192.168.1.58</dd><dt>Connection</dt><dd>Wi-Fi “Contoso-Staff” · LAN</dd><dt>MAC</dt><dd class="mono">3C:22:FB:9A:41:0E</dd><dt>Last check-in</dt><dd>1 minute ago</dd></dl>`)}
  </div><div class="stack">
    ${card(`${ic("shield-check")}Security and compliance`, `<dl class="rows"><dt>Compliance</dt><dd><span class="good">Compliant</span> · 14 of 14 settings</dd><dt>Disk encryption</dt><dd class="good">BitLocker on (recovery key escrowed)</dd><dt>Firewall</dt><dd class="good">On</dd><dt>Updates</dt><dd>Up to date · last installed yesterday</dd><dt>Local admins</dt><dd>odadmin (LAPS)${S.elevGranted ? " · <b>Avery Chen until 11:42 (temporary)</b>" : ""}</dd></dl>`)}
    ${card(`${ic("key-round")}Local admin password (LAPS)`, can("read_laps") ? (S.laps ? `<div class="code"><span class="mono">k7Q#vD2m!xR9pT4w</span><button class="btn sm" data-copy="k7Q#vD2m!xR9pT4w">${ic("copy")}Copy</button></div><p class="muted" style="font-size:12px;margin:8px 0 0">Account odadmin · viewed by you just now (logged). It rotates automatically 8 hours after it's viewed.</p>` : `<dl class="rows"><dt>Account</dt><dd>odadmin</dd><dt>Rotated</dt><dd>12 days ago · next in 18 days</dd></dl><div class="row" style="margin-top:12px"><button class="btn" data-act="laps-show">${ic("eye")}Show password</button><button class="btn ghost" data-act="laps-rotate">Rotate now</button></div>`)
      : `<dl class="rows"><dt>Account</dt><dd>odadmin</dd><dt>Rotated</dt><dd>12 days ago</dd></dl><div class="row" style="margin-top:12px">${lockBtn("read_laps", "Show password")}</div>`)}
    ${card(`${ic("user-check")}End-user experience`, `<dl class="rows"><dt>Signed in</dt><dd>Avery Chen (achen) since 08:12</dd><dt>Agent</dt><dd>Visible (tray icon)</dd><dt>Remote desktop</dt><dd>${tech ? "Always asks the user (technicians)" : "Asks the user (policy)"}</dd><dt>Temporary admin</dt><dd>IT approves</dd><dt>Notice</dt><dd>Acknowledged by achen on 2 Dec</dd></dl>`)}
  </div></div>`;
  if (t === "policy") body = card("Resultant Set of Policy", `<table class="t"><thead><tr><th>Setting</th><th>From GPO</th><th>Status</th></tr></thead><tbody>${[["Screen lock after 10 minutes", "Baseline Security"], ["BitLocker required (maintenance window)", "Laptop Encryption"], ["Endpoint Agent visibility: Visible", "Staff Defaults"], ["Remote session consent: Ask", "Staff Defaults"], ["Temporary admin: IT approves", "Staff Defaults"], ["Local admin password rotation (30 days)", "Baseline Security"], ["Wi-Fi “Contoso-Staff” (WPA3-Enterprise)", "Office Network"]].map(([a, b]) => `<tr><td>${a}</td><td class="muted">${b}</td><td><span class="pill good">Applied</span></td></tr>`).join("")}</tbody></table>`,
    { flush: true, sub: tech ? "Read-only for your role. Domain Admins edit GPOs in Group Policy." : "Every setting that applies here, the GPO it comes from, and what the agent last reported", act: tech ? "" : `<button class="btn sm" data-act="other">Open Group Policy</button>` });
  if (t === "manage") body = `<div class="stack">${card(`${ic("package")}Software`, `<table class="t"><thead><tr><th>App</th><th>Version</th><th></th></tr></thead><tbody>${[["Google Chrome", "131.0.6778.86", "Up to date"], ["Microsoft 365 Apps", "16.0.18227", "Update available"], ["Zoom Workplace", "6.2.11", "Up to date"], ["Fluke Label Printer", "—", "Requested by user"]].map(([a, v, st]) => `<tr><td>${a}</td><td class="mono">${v}</td><td class="num">${st === "Update available" ? `<button class="btn sm" data-act="toast-upd">Update</button>` : st === "Requested by user" ? `<button class="btn sm pri" data-act="toast-install">Install</button>` : `<span class="muted">${st}</span>`} <button class="btn sm ghost" data-act="toast-un">Uninstall</button></td></tr>`).join("")}</tbody></table>`, { flush: true, act: `<button class="btn sm" data-act="toast-install">${ic("plus")}Install an app</button>` })}
    ${can("manage_services") ? card(`${ic("cpu")}Services and processes`, `<table class="t"><thead><tr><th>Service</th><th>Status</th><th></th></tr></thead><tbody>${[["Print Spooler", "Running"], ["Windows Update", "Running"], ["OpenDirectory Agent", "Running"]].map(([a, b]) => `<tr><td>${a}</td><td class="good">${b}</td><td class="num"><button class="btn sm" data-act="toast-svc">Restart</button> <button class="btn sm ghost">Stop</button></td></tr>`).join("")}</tbody></table>`, { flush: true }) : locked("manage_services", "Services and processes")}</div>`;
  if (t === "scripts") body = can("run_scripts") ? card(`${ic("terminal")}Run a script`, `<p class="muted" style="margin-top:0">Runs as SYSTEM on LT-AVERY-01.</p><label class="f"><span>From the Script Library</span><select class="in"><option>Clear print queue</option><option>Disk usage</option><option>Reset Windows Update</option></select></label><div class="row" style="margin-top:12px"><button class="btn pri" data-act="toast-script">${ic("play")}Run</button></div>`) : locked("run_scripts", "Scripts");
  if (t === "shell") body = can("remote_shell") ? card(`${ic("terminal")}Remote shell`, `<pre class="mono" style="margin:0;background:#1d1d1f;color:#e5e5ea;border-radius:9px;padding:12px;min-height:160px;user-select:text">PS C:\\Windows\\system32> Get-Printer | Select Name, PrinterStatus

Name                     PrinterStatus
----                     -------------
Floor 2 - Ricoh          Normal
Fluke Label Printer      Offline

PS C:\\Windows\\system32> <span style="opacity:.6">▌</span></pre>`, { sub: "PowerShell as SYSTEM · every command is in the Audit Log" }) : locked("remote_shell", "Remote shell");
  if (t === "helpdesk") body = card(`${ic("life-buoy")}Help Desk · Avery Chen`, `<div class="stack" style="font-size:13px">
    <div class="spread"><span class="muted">Ticket #1042 · opened 09:58</span><span class="pill acc">Assigned to ${tech ? "you" : "Riley Park"}</span></div>
    <div style="background:var(--panel-2);border-radius:12px;padding:8px 12px;max-width:75%">The printer on floor 2 says offline again.<div class="muted" style="font-size:11px">Avery · 09:58</div></div>
    <div style="background:var(--accent);color:var(--accent-ink);border-radius:12px;padding:8px 12px;max-width:75%;margin-left:auto">Thanks Avery, looking at it now.<div style="font-size:11px;opacity:.75">${tech ? "You" : "Riley Park"} · 10:01</div></div>
    <div class="row" style="flex-wrap:nowrap"><input class="in" placeholder="Reply to Avery…"><button class="btn pri" data-act="toast-reply">Send</button></div></div>`);
  if (t === "activity") body = card("Activity on this endpoint", `<table class="t"><tbody>${[["10:43", "Avery Chen", "Asked to run Fluke Label Printer Setup as administrator"], ["10:01", "Riley Park", "Replied in Help Desk ticket #1042"], ["08:31", "System", "Applied 7 policy settings"], ["Yesterday 22:05", "System", "Installed 2 updates"], ["2 Dec", "Avery Chen", "Acknowledged the managed-device notice"]].map(([a, b, c]) => `<tr><td class="muted" style="white-space:nowrap">${a}</td><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody></table>`, { flush: true });
  return head + body;
}
function requestCard() {
  const tech = S.role === "tech";
  return card(`${ic("key-round")}Admin request from Avery Chen`, `<dl class="rows"><dt>Wants</dt><dd>Run one app as administrator</dd><dt>App</dt><dd>Fluke Label Printer Setup.exe · Fluke Corporation (signed) · SHA-256 9c1e…a07b<br><span class="good">In the approved software catalog</span></dd><dt>Reason</dt><dd>“Need the label printer for shipping”</dd><dt>Sent</dt><dd>2 minutes ago · ticket #1042</dd></dl>
    <label class="f" style="margin-top:12px"><span>Note to Avery (optional)</span><input class="in" id="reqnote" placeholder="Approved for the label printer only"></label>
    <div class="row" style="margin-top:12px">${sw("always", false, "Always allow this app on Staff computers")}<span style="flex:1"></span><button class="btn" data-act="req-deny">Deny</button><button class="btn pri" data-act="req-approve">Approve</button></div>
    ${tech ? `<p class="muted" style="font-size:12px;margin:10px 0 0">You can approve apps from the software catalog. Requests for admin rights on the whole computer go to Domain Admins.</p>` : ""}`, { sub: "Waiting for IT · Avery sees your answer as a notification" });
}
function rdCard() {
  const st = S.rd;
  return card(`${ic("monitor-play")}${st === "bg" ? "Background session" : "Remote desktop"} · LT-AVERY-01`, st === "waiting"
    ? `<div class="empty" style="padding:24px"><div class="ei"><span class="spin"></span></div><h4>Waiting for Avery to allow it</h4><p>Avery sees “${S.role === "tech" ? "Riley Park" : "Jordan Smith"} from IT wants to see your screen” with Allow and Decline. ${S.role === "tech" ? "Technicians always need the user's OK." : "Policy for Staff is Ask."}</p><button class="btn sm" data-act="rd-allowed">Mockup: Avery allows</button> <button class="btn sm ghost" data-act="rd-end">Cancel</button></div>`
    : `<div style="aspect-ratio:16/9;max-height:320px;border-radius:9px;background:linear-gradient(160deg,#0b2a6b,#0f4bb8 55%,#6fb3ff);position:relative;overflow:hidden">${st === "bg" ? `<div style="position:absolute;inset:0;background:#0c2a5a;display:grid;place-items:center;color:#cfe0ff;font-size:12px">Separate hidden desktop as SYSTEM · Avery's screen is untouched</div>` : `<div style="position:absolute;left:18%;top:16%;width:46%;height:52%;background:#fff;border-radius:6px;box-shadow:0 10px 30px rgb(0 0 0 / .35)"><div style="height:18px;background:#f3f3f5;border-bottom:1px solid #ddd;border-radius:6px 6px 0 0;font-size:10px;padding:2px 8px;color:#333">Printers &amp; scanners</div></div><div style="position:absolute;top:6px;left:50%;transform:translateX(-50%);background:rgb(215 0 21 / .9);color:#fff;font-size:10px;padding:3px 10px;border-radius:10px">Avery sees: IT is connected</div>`}<div style="position:absolute;left:0;right:0;bottom:0;height:22px;background:rgb(32 32 36 / .8)"></div></div>
      <div class="row" style="margin-top:10px"><span class="muted">18 ms · 1920×1200 · H.264</span><span style="flex:1"></span><button class="btn sm" data-act="toast-cad">Send Ctrl+Alt+Del</button><button class="btn sm dngf" data-act="rd-end">End session</button></div>`);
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
    ${card(`${ic("history")}History`, `<table class="t"><thead><tr><th>When</th><th>Plan</th><th>Result</th><th class="num">Size</th><th class="num">Took</th></tr></thead><tbody>${hist}</tbody></table>`, { flush: true, act: `<button class="btn sm" data-restore="0">${ic("upload")}Restore from a file</button>` })}`;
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
  return `<div class="body" style="padding-top:30px;text-align:center"><div class="logo" style="margin:0 auto;width:48px;height:48px;border-radius:12px">${ic("network")}</div>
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

/* ---------- render ---------- */
function render() {
  applyLook();
  $("#screens").innerHTML = SCREENS.map(([k, l]) => `<button class="${S.route === k ? "on" : ""}" data-go="${k}">${l}</button>`).join("");
  $("#roles").innerHTML = [["admin", "Domain Admin"], ["tech", "Help Desk tech"]].map(([k, l]) => `<button class="${S.role === k ? "on" : ""}" data-role="${k}">${l}</button>`).join("");
  $("#states").innerHTML = ["normal", "empty", "loading", "error"].map((k) => `<button class="${S.state === k ? "on" : ""}" data-state="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("");
  $("#themes").innerHTML = [["system", "System"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => `<button class="${S.preset === "default" && S.theme === k ? "on" : ""}" data-theme-set="${k}">${l}</button>`).join("");
  const r = S.route;
  const page = r === "security" ? securityPage() : r === "linked-devices" ? devicesPage() : r === "endpoint" ? endpointPage() : r === "updates" ? updatesPage() : r === "appearance" ? appearancePage() : r === "backups" ? backupsPage() : r === "mobile-app" ? mobilePage() : null;
  const adminOnly = ["security", "linked-devices", "updates", "appearance", "backups"].includes(r) && S.role === "tech" && r !== "appearance";
  $("#app").innerHTML = page === null ? signinPage() : shell(adminOnly ? deniedPage() : page);
  icons();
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
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.cc || (t.dataset.ch && /^#[0-9a-f]{6}$/i.test(t.value))) { const k = t.dataset.cc || t.dataset.ch; S.custom[k] = t.value.toLowerCase(); S.preset = "custom"; saveLook(); applyLook(); clearTimeout(S._ct); S._ct = setTimeout(() => { const f = document.activeElement && document.activeElement.dataset.ch; render(); if (f) { const el = $(`[data-ch="${f}"]`); if (el) { el.focus(); el.setSelectionRange(9, 9); } } }, t.dataset.cc ? 250 : 600); return; }
  if (t.dataset.pw) pwCheck(t);
  if (t.dataset.pw2) { const a = $(`[data-pw="${t.dataset.pw2}"]`), x = $("#pwx-" + t.dataset.pw2); if (x) x.innerHTML = !t.value ? "" : t.value === a.value ? `<span class="good">Matches</span>` : `<span class="bad">Doesn't match yet</span>`; }
  if (t.dataset.otp !== undefined && t.value) { t.value = t.value.replace(/\D/g, ""); const nx = t.nextElementSibling; if (t.value && nx) nx.focus(); }
  if (t.id === "ppw") { const n = t.value.length; S.phone.entry = "x".repeat(n); const c = t.closest(".body").querySelector(".cap"); if (c && !S.phone.tries) c.textContent = `${n} / 64 characters${n < 12 ? ` · ${12 - n} more` : ""}`; }
});
document.addEventListener("keydown", (e) => {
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
document.addEventListener("click", (e) => {
  const t = e.target.closest("button, a, [data-sw], [data-ph], [data-close]");
  if (!t) return;
  const d = t.dataset;
  if ("close" in d && (t.classList.contains("scrim") ? e.target === t : true)) { if (t.classList.contains("scrim") && e.target !== t) return; closeSheet(); return; }
  if (d.go) { go(d.go); return; }
  if (d.role) { S.role = d.role; S.rd = null; if (S.route === "sign-in" || (S.role === "tech" && ["security", "linked-devices", "updates", "backups"].includes(S.route))) go("endpoint"); else render(); return; }
  if (d.locked) { const k = d.locked; sheet(`<header><h2>Request temporary access</h2><p>Your role, Help Desk Tier 1, doesn't include “${esc(permName(k))}”. A Domain Admin can give it to you for a while; it ends on its own.</p></header><div class="bd"><dl class="rows"><dt>Permission</dt><dd>${esc(permName(k))}</dd><dt>Endpoint</dt><dd>LT-AVERY-01</dd></dl><label class="f" style="margin-top:12px"><span>Why?</span><input class="in" value="Ticket #1042: printer driver needs reinstalling"></label><label class="f" style="margin-top:12px"><span>For</span><select class="in"><option>1 hour</option><option>Until end of day</option></select></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn" data-act="perm-req-grant" data-k="${k}">Mockup: admin approves</button><button class="btn pri" data-act="perm-req-send">Send request</button></footer>`); return; }
  if (d.etab) { S.etab = d.etab; render(); return; }
  if (d.state) { S.state = d.state; render(); return; }
  if (d.themeSet) { S.theme = d.themeSet; S.preset = "default"; saveLook(); render(); return; }
  if (d.preset) { S.preset = d.preset; saveLook(); render(); return; }
  if (d.look) { if (d.look === "theme") S.preset = "default"; S[d.look] = d.val === "true" ? true : d.val === "false" ? false : d.val; saveLook(); render(); return; }
  if (d.copy !== undefined) { navigator.clipboard && navigator.clipboard.writeText(d.copy).catch(() => {}); toast("Copied"); return; }
  if (d.sw) {
    const on = !t.classList.contains("on"); t.classList.toggle("on", on); t.setAttribute("aria-checked", on);
    if (d.sw === "keep") S.signin.keep = on; if (d.sw === "remember") S.signin.remember = on; if (d.sw === "disc") S.discovery = on; if (d.sw === "auto") { S.upd.auto = on; render(); }
    if (d.sw === "local") { S.signin.local = on; render(); }
    if (d.sw === "cdark") { S.custom.dark = on; S.preset = "custom"; saveLook(); render(); }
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
    "rd-start": () => { S.rd = "waiting"; render(); $("#main").scrollTop = 0; },
    "rd-allowed": () => { S.rd = "on"; render(); },
    "bg-start": () => { S.rd = "bg"; render(); toast("Background session started. Avery isn't shown anything."); },
    "rd-end": () => { S.rd = null; render(); },
    "toast-refresh": () => toast("Inventory refresh requested"), "toast-agent": () => toast("Agent restart requested"),
    "toast-upd": () => toast("Updating Microsoft 365 Apps with winget"), "toast-install": () => toast("Installing Fluke Label Printer from the software catalog"), "toast-un": () => toast("Uninstall queued (mockup)"),
    "toast-svc": () => toast("Restarting Print Spooler"), "toast-script": () => toast("Clear print queue finished in 2 s (exit 0)"), "toast-reply": () => toast("Sent to Avery"), "toast-cad": () => toast("Sent Ctrl+Alt+Del"),
    "msg-user": () => sheet(`<header><h2>Message the user at LT-AVERY-01</h2><p>Shown to Avery as a notification.</p></header><div class="bd"><label class="f"><span>Title</span><input class="in" value="Message from IT"></label><label class="f" style="margin-top:12px"><span>Message</span><textarea class="in" rows="3">Please save your work; I'll restart the print service in 5 minutes.</textarea></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="msg-ok">Send</button></footer>`),
    "msg-ok": () => { closeSheet(); toast("Message sent to Avery"); },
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
    plan: () => planSheet(),
    "from-current": () => { const L = activeLook(); const cs = getComputedStyle(document.documentElement); const hex = (v) => { const x = document.createElement("i"); x.style.color = cs.getPropertyValue(v); document.body.appendChild(x); const m = getComputedStyle(x).color.match(/\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join(""); x.remove(); return "#" + m; };
      S.custom = L.id === "default" ? { accent: hex("--accent"), bg: hex("--bg"), panel: hex("--panel"), sidebar: hex("--bg"), ink: hex("--ink"), dark: document.documentElement.classList.contains("dark") } : { accent: L.accent, bg: L.bg, panel: L.panel, sidebar: L.sidebar, ink: L.ink, dark: !!L.dark };
      S.preset = "custom"; saveLook(); render(); },
    "save-theme": () => sheet(`<header><h2>Save as a theme</h2><p>It appears with the presets, for you only.</p></header><div class="bd"><label class="f"><span>Name</span><input class="in" id="tname" value="My theme"></label></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="save-theme-ok">Save</button></footer>`),
    "save-theme-ok": () => { const n = ($("#tname").value || "My theme").slice(0, 32); const id = "saved-" + Date.now(); S.saved.push({ ...S.custom, id, name: n, saved: true }); S.preset = id; closeSheet(); saveLook(); render(); toast(`Saved “${n}”`); },
    "export-theme": () => { const j = JSON.stringify({ name: "My OpenDirectory theme", ...S.custom }, null, 2); navigator.clipboard && navigator.clipboard.writeText(j).catch(() => {}); toast("Copied the theme as JSON. Share it with other admins."); },
    "import-theme": () => sheet(`<header><h2>Import a theme</h2><p>Paste a theme someone copied as JSON.</p></header><div class="bd"><textarea class="in mono" id="tjson" rows="8" placeholder='{"accent":"#0e7c86","bg":"#edf5f6",…}'></textarea><p id="terr" class="bad" style="font-size:12px"></p></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" data-act="import-ok">Import</button></footer>`),
    "import-ok": () => { try { const j = JSON.parse($("#tjson").value); const ok = ["accent", "bg", "panel", "sidebar", "ink"].every((k) => /^#[0-9a-f]{6}$/i.test(j[k] || "")); if (!ok) throw new Error("It needs accent, bg, panel, sidebar and ink as #rrggbb colors."); S.custom = { accent: j.accent, bg: j.bg, panel: j.panel, sidebar: j.sidebar, ink: j.ink, dark: !!j.dark }; S.preset = "custom"; closeSheet(); saveLook(); render(); toast("Theme imported"); } catch (x) { $("#terr").textContent = x.message.startsWith("It needs") ? x.message : "That isn't valid theme JSON."; } },
    "reset-look": () => { S.theme = "system"; S.preset = "default"; S.round = "default"; S.density = "comfortable"; S.textSize = "default"; S.solid = false; saveLook(); render(); toast("Appearance reset"); },
    ptest: () => { const r = $("#ptres"); r.innerHTML = `<span class="spin" style="display:inline-block;vertical-align:middle"></span> Connecting…`; setTimeout(() => { r.innerHTML = `<span class="good">✓ Connected. Wrote, read and deleted a test file (240 ms).</span>`; }, 900); },
    "plan-save": () => { closeSheet(); if (S.state === "empty") S.state = "normal"; render(); toast("Backup plan saved. First backup runs in 6 hours."); },
    "rs-2": () => restoreSheet(2), "rs-3": () => restoreSheet(3), "rs-go": () => restoreSheet(4),
    "rs-done": () => { closeSheet(); toast("Safety backup taken. Restore staged; the server restarts in a moment."); },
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

fromHash();
}
