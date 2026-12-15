// OpenDirectory endpoint desktop mockup: what an employee sees with the Endpoint Agent
// in visible or hidden mode. Plain JS, made-up data, nothing connects anywhere.
{
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n, extra = "") => `<i data-lucide="${n}" ${extra}></i>`;
const icons = () => { try { window.lucide && lucide.createIcons({ attrs: { class: "i" } }); } catch (e) { /* icons are optional */ } };

const S = {
  os: "windows", mode: "visible", consent: "ask",
  menu: null, win: { agent: false, chat: false }, tab: "status", dlg: null, toasts: [], session: false, camlive: null, ghost: null,
  issue: false, version: "0.17.0", chatTk: 1042, cvInfo: false, utk: null, reopenAsk: null, nt: { cat: null, imp: "slow", shot: true, text: "" },
  utickets: [
    { id: 1042, subj: "Floor 2 printer offline again", status: "In progress", prio: "I can't work", cat: "Printer", opened: "Today 09:58", upd: "10:43", who: "Riley Park", title: "IT Support Technician", ext: "4105", thread: [["You", "The printer on floor 2 says offline again. I need to print shipping labels before the 11:00 pickup.", "09:58", "printer-error.png"], ["*", "Ticket created · status New", "09:58"], ["*", "Riley Park picked this up · status In progress", "10:00"], ["Riley Park (IT)", "Thanks Avery, looking at it now. I can see the label printer driver is missing on your laptop.", "10:01"], ["You", "I tried installing the driver but it asks for an admin password.", "10:43"]] },
    { id: 1022, subj: "Outlook keeps asking for password", status: "Pending", prio: "Slowing me down", cat: "Email", opened: "Mon 14:02", upd: "Yesterday", who: "Riley Park", title: "IT Support Technician", ext: "4105", thread: [["You", "Outlook keeps asking for my password every few minutes.", "Mon 14:02"], ["*", "Riley Park picked this up · status In progress", "Mon 14:05"], ["Riley Park (IT)", "I've reset your Outlook profile. It should stop asking now. Reply here if it comes back.", "Mon 14:40"], ["*", "Status Waiting for you · Riley thinks this is fixed", "Mon 14:40"]] },
    { id: 1031, subj: "VPN won't connect from home", status: "Closed", closedOn: "3 Dec", reopenUntil: "17 Dec", prio: "I can't work", cat: "Wi-Fi or internet", opened: "2 Dec 18:20", upd: "3 Dec", who: "Jordan Smith", title: "IT Support Technician", ext: "4102", thread: [["You", "VPN says 'connection failed' when I'm working from home.", "2 Dec 18:20"], ["*", "Jordan Smith picked this up · status In progress", "3 Dec 08:05"], ["Jordan Smith (IT)", "Your VPN certificate had expired. I've pushed a new one; reconnect and it should work.", "3 Dec 08:30"], ["*", "Closed by Jordan Smith", "3 Dec 08:31"]] },
    { id: 998, subj: "Label printer error 0x0000011b", status: "Closed", closedOn: "12 Nov", reopenUntil: null, prio: "Slowing me down", cat: "Printer", opened: "12 Nov 09:10", upd: "12 Nov", who: "Jordan Smith", title: "IT Support Technician", ext: "4102", thread: [["You", "Getting error 0x0000011b when printing labels.", "12 Nov 09:10"], ["*", "Jordan Smith picked this up · status In progress", "12 Nov 09:20"], ["Jordan Smith (IT)", "Fixed by reinstalling the driver.", "12 Nov 09:45"], ["*", "Closed by Jordan Smith", "12 Nov 09:46"]] },
  ], elev: null, elevPolicy: "approve", enforce: "window",
  activity: [
    ["refresh-cw", "Policies applied", "Screen lock after 10 minutes, Wi-Fi “Contoso-Staff”, firewall on", "Today 08:31"],
    ["download", "2 updates installed", "Security update for the OS, browser update", "Yesterday 22:05"],
  ],
  explain: null,
  // Settings › Endpoint notifications in the Admin Center, as the device sees it.
  en: { k: "it_message", del: "native", title: null, body: null }, inbox: [],
};
try { const h = location.hash.slice(1).split("-"); if (["windows", "macos", "linux", "android"].includes(h[0])) S.os = h[0]; if (["visible", "hidden"].includes(h[1])) S.mode = h[1]; } catch (e) { /* default view */ }

const NOW = { windows: "10:42\n08/12/2026", macos: "Tue 8 Dec  10:42", linux: "10:42\nTue 8 Dec" };
const OS_NAME = { windows: "Windows 11", macos: "macOS", linux: "Linux (KDE Plasma)", android: "Android phone" };
// Android agent: tamper and removal protection (Settings › Endpoint protection in the Admin Center).
S.an = { tab: "status", code: false, owner: false, admin: false, dlg: null, typed: "", left: false, events: [] };

/* ---------- Android agent (phone): uninstall protection and leaving management ---------- */
const AN_CODE = "7KQM2XPA9DWE";
function anLog(t, d) { S.an.events.unshift([t, d]); S.an.events = S.an.events.slice(0, 6); }
function anPhone() {
  const A = S.an;
  let body;
  if (A.left) {
    body = `<h2 class="an-h">OpenDirectory Agent</h2><p>This phone left management. ${A.admin || A.owner ? "Uninstall protection is off, so you can uninstall the app now." : "You can uninstall the app now."}</p><p class="an-m">Contoso IT was told when you left.</p><button class="an-b" data-an="reset">Start over (mockup)</button>`;
  } else {
    const prot = A.owner ? "On (company phone)" : A.admin ? "On" : "Off";
    body = `<div class="an-seg">${[["status", "Status"], ["helpdesk", "Help desk"], ["about", "About"]].map(([k, l]) => `<span class="${A.tab === k ? "on" : ""}">${l}</span>`).join("")}</div>
      <h2 class="an-h">This device is managed</h2><p class="an-m">Server: https://dc01.corp.contoso.example:8443</p><p>Last check-in: Today 10:41</p>
      <div class="an-g"><div class="an-r"><span>Uninstall protection</span><span>${prot}</span></div><div class="an-r"><span>Leaving management</span><span>${A.code ? "Needs a code from IT" : "Allowed"}</span></div></div>
      ${A.owner ? `<p class="an-m">This is a company phone: the app can't be uninstalled and factory reset is turned off in Settings while it's managed.</p>`
        : A.admin ? `<p class="an-m">The app can't be uninstalled. Turning this off in Settings is reported to IT.</p>`
        : `<button class="an-b" data-an="admin">Turn on uninstall protection</button><p class="an-m">Stops this app from being uninstalled, by accident or by someone else, while the phone is managed. IT may ask you to turn it on.</p>`}
      <button class="an-b">Check in now</button>
      <button class="an-b d" data-an="leave">Leave management</button>`;
  }
  let dlg = "";
  if (A.dlg === "admin") dlg = `<div class="an-dlg"><div><h4>Activate device admin app?</h4><p><b>OpenDirectory Agent</b></p><p>Keeps the OpenDirectory Agent from being uninstalled while this device is managed. Your IT team is told if it's turned off.</p><p class="an-m">This is Android's own screen. The agent uses no other device admin powers: it can't lock, wipe or see more.</p><div class="acts"><button data-an="x">Cancel</button><button data-an="admin-yes">Activate</button></div></div></div>`;
  if (A.dlg === "leave") dlg = `<div class="an-dlg"><div><h4>Leave management?</h4><p>This phone stops reporting to Contoso. IT is told that you left.</p><div class="acts"><button data-an="x">Cancel</button><button data-an="leave-go">Leave</button></div></div></div>`;
  if (A.dlg === "code" || A.dlg === "wrong") dlg = `<div class="an-dlg"><div><h4>Unenroll code</h4><p>Contoso requires a code from IT to leave management. Ask IT for this phone's code.</p><input id="an-code" placeholder="XXXX-XXXX-XXXX" value="${esc(A.typed)}" autocomplete="off">${A.dlg === "wrong" ? `<p class="an-err">That code is wrong or expired. IT can generate a new one. This attempt was reported to IT.</p>` : ""}<div class="acts"><button data-an="x">Cancel</button><button data-an="code-go">Leave</button></div></div></div>`;
  if (A.dlg === "deact") dlg = `<div class="an-dlg"><div><h4>Deactivate?</h4><p>Your IT team is told when this is turned off. Turning it off lets the OpenDirectory Agent be uninstalled, which takes this device out of management.</p><p class="an-m">Android shows this warning from the agent in Settings › Device admin apps.</p><div class="acts"><button data-an="x">Cancel</button><button data-an="deact-go">OK</button></div></div></div>`;
  return `<div class="an-wrap"><div class="an-phone"><div class="an-scr"><div class="an-bar"><span>10:42</span><span>5G</span></div>${body}${dlg}</div></div></div>`;
}
function anPanel() {
  const A = S.an;
  const tog = (k, on, label, note) => `<button class="simx" data-an="t-${k}" style="text-align:left;width:100%">${ic(on ? "toggle-right" : "toggle-left")}<span>${label}<small>${note}</small></span></button>`;
  return `<h2>What employees see</h2><p>The Android agent on a managed phone: tamper and removal protection.</p>
  <h3>Set in the Admin Center</h3><div class="sim" style="grid-template-columns:1fr">
    ${tog("code", A.code, `Require an unenroll code: <b>${A.code ? "on" : "off"}</b>`, "Settings › Endpoint protection. The code that works here is 7KQM-2XPA-9DWE.")}
    ${tog("owner", A.owner, `Company phone (Device Owner): <b>${A.owner ? "yes" : "no"}</b>`, "Set up with adb or a QR code before enrollment. Blocks uninstall and factory reset.")}
  </div>
  <h3>Try on the phone</h3><div class="sim" style="grid-template-columns:1fr">
    <button class="simx" data-an="leave" style="text-align:left;width:100%">${ic("log-out")}<span>Leave management<small>${A.code ? "Asks for the code" : "Reported to IT, then leaves"}</small></span></button>
    ${A.admin && !A.owner ? `<button class="simx" data-an="deact" style="text-align:left;width:100%">${ic("settings")}<span>Turn off uninstall protection in Settings<small>Android shows the agent's warning; IT is told</small></span></button>` : ""}
  </div>
  <h3>What IT sees (Audit Log)</h3>${A.events.length ? `<div class="explain">${A.events.map(([t, d]) => `<b style="font-size:12px;margin:6px 0 2px">${t}</b>${d}`).join("")}</div>` : `<p>Nothing yet. Every step above that matters to IT shows here.</p>`}
  <p style="margin-top:12px">Phones can't report being uninstalled or wiped. IT sees that as the phone going offline (after 4 hours by default).</p>`;
}

/* ---------- desktop chrome ---------- */
function trayIcon() {
  if (S.mode !== "visible") return "";
  return `<button class="tb agent-ic ${S.menu === "tray" ? "on" : ""}" data-act="tray" title="OpenDirectory Agent: managed by Contoso IT" aria-label="OpenDirectory Agent">${ic("network")}${unread() ? `<span class="nbadge">${unread()}</span>` : ""}<span class="badge" style="background:${S.issue ? "#ff9f0a" : (S.session || S.camlive) ? "#ff453a" : "#30d158"}"></span></button>`;
}
function chrome() {
  const clock = NOW[S.os].split("\n").map(esc).join("<br>");
  const deskIcons = `<div class="icons"><button class="dicon" data-act="noop">${`<span class="g">${ic("folder")}</span>`}Documents</button><button class="dicon" data-act="chat"><span class="g">${ic("life-buoy")}</span>Contact IT</button></div>`;
  if (S.os === "macos") return `<div class="wall"></div>${deskIcons}
    <div class="menubar"><span style="font-size:15px">●</span><b>Finder</b><span>File</span><span>Edit</span><span>View</span><span>Go</span><span>Window</span><span>Help</span>
      <span class="tray">${trayIcon()}<span class="tb">${ic("wifi")}</span><span class="tb">${ic("battery-medium")}</span><span style="font-size:12.5px;padding-left:6px">${clock}</span></span></div>
    <div class="dock">${["folder", "globe", "mail", "calendar", "settings"].map((i, k) => `<button class="tb ${k < 2 ? "run" : ""}" data-act="noop">${ic(i)}</button>`).join("")}${S.win.chat ? `<button class="tb run" data-act="chatwin">${ic("life-buoy")}</button>` : ""}</div>`;
  const apps = ["layout-grid", "search", "folder", "globe", "mail"].map((i, k) => `<button class="tb ${k === 3 ? "run" : ""}" data-act="noop" aria-label="${i}">${ic(i)}</button>`).join("")
    + (S.win.chat ? `<button class="tb run on" data-act="chatwin" aria-label="Contact IT">${ic("life-buoy")}</button>` : "") + (S.win.agent && S.mode === "visible" ? `<button class="tb run on" data-act="agent" aria-label="OpenDirectory Agent">${ic("network")}</button>` : "");
  return `<div class="wall"></div>${deskIcons}
    <div class="taskbar"><div class="apps">${apps}</div>
    <div class="tray">${S.os === "windows" ? `<span class="tb">${ic("chevron-up")}</span>` : ""}${trayIcon()}<span class="tb">${ic("wifi")}</span><span class="tb">${ic("volume-2")}</span><span class="tb">${ic("battery-medium")}</span><span class="clock">${clock}</span></div></div>`;
}

/* ---------- agent pieces ---------- */
function trayMenu() {
  const pos = S.os === "macos" ? "top:30px;right:150px" : "right:10px;bottom:56px";
  return `<div class="menu" style="${pos}" role="menu">
    <div class="hd"><div class="logo">${ic("network")}</div><div style="flex:1"><b>Managed by Contoso IT</b><div style="font-size:11.5px;color:var(--ink-3)"><span class="dot" style="background:${S.issue ? "var(--warn)" : "var(--good)"}"></span> ${S.issue ? "1 thing needs your attention" : "Connected to DC01 · checked in 2 min ago"}</div></div></div>
    ${S.session ? `<button class="mi" data-act="end" role="menuitem">${ic("monitor-off")}End IT's remote session<small>Active</small></button><hr>` : ""}
    ${S.elev && S.elev !== "pending" ? `<button class="mi" data-act="elev-end" role="menuitem">${ic("key-round")}You're an administrator<small>until ${S.elev.until} · End now</small></button><hr>` : ""}
    <button class="mi" data-act="agent" data-tab="notes" role="menuitem">${ic("bell")}Notifications<small>${unread() ? unread() + " new" : "None new"}</small></button>
    <button class="mi" data-act="chat" role="menuitem">${ic("life-buoy")}Chat with IT…</button>
    <button class="mi" data-act="newtk" role="menuitem">${ic("ticket")}New ticket…</button>
    <button class="mi" data-act="mytk" role="menuitem">${ic("inbox")}My tickets<small>${S.utickets.filter((t) => !isClosed(t)).length} open</small></button>
    ${S.elevPolicy !== "off" && !S.elev ? `<button class="mi" data-act="elev-ask" role="menuitem">${ic("key-round")}Request admin access…</button>` : S.elev === "pending" ? `<button class="mi" role="menuitem">${ic("key-round")}Admin access requested<small>Waiting for IT</small></button>` : ""}
    <hr><button class="mi" data-act="checkin" role="menuitem">${ic("refresh-cw")}Check in now</button>
    <button class="mi" data-act="agent" data-tab="about" role="menuitem">${ic("info")}About<small>v${S.version}</small></button>
  </div>`;
}
function winFrame(id, title, style, body) {
  return `<div class="win" style="${style}" role="dialog" aria-label="${esc(title)}"><div class="tbar"><span class="lights"><i data-close="${id}"></i><i></i><i></i></span><span class="t">${esc(title)}</span><span class="ctl"><button aria-label="Minimize">${ic("minus")}</button><button class="x" data-close="${id}" aria-label="Close">${ic("x")}</button></span></div><div class="wb">${body}</div></div>`;
}
function encMsgTitle() { return S.os === "windows" ? (S.enforce === "now" ? "IT is turning on BitLocker" : S.enforce === "user" ? "BitLocker: pick a time" : "BitLocker turns on tonight") : S.os === "macos" ? "FileVault turns on when you next sign out" : "Disk encryption can't be turned on in place"; }
function encMsgBody() { return S.os === "windows" ? (S.enforce === "now" ? "The agent is turning it on now, in the background. Your PC stays usable and doesn't need a restart. The recovery key is saved to Contoso IT." : S.enforce === "user" ? "Contoso IT requires disk encryption by Friday 18:00. Choose when it starts; your PC stays usable either way." : "During the maintenance window (after 18:00, when plugged in). Your PC stays usable and doesn't need a restart. Required by Friday 18:00.") : S.os === "macos" ? "Contoso IT requires FileVault by Friday. macOS needs your password once to turn it on, so you'll be asked when you sign out. You don't need to be an administrator." : "Contoso IT requires an encrypted disk, and Linux can only encrypt it during installation. IT will contact you to arrange a reinstall; your files are backed up first."; }
function agentWin() {
  const tabs = [["status", "Status"], ["notes", `Notifications${unread() ? ` (${unread()})` : ""}`], ["activity", "Activity"], ["privacy", "Privacy"], ["about", "About"]];
  let b = "";
  if (S.tab === "status") b = `${S.elev && S.elev !== "pending" ? `<div class="callout info">${ic("key-round")}<div><b>You're an administrator until ${S.elev.until}</b>Approved by Jordan Smith for “Install the Fluke label printer driver”. Everything you do as an administrator is logged. <button class="btn sm" data-act="elev-end">End now</button></div></div>` : ""}${S.issue ? `<div class="callout info">${ic("lock")}<div><b>${encMsgTitle()}</b>${encMsgBody()}<div style="margin-top:8px"><button class="btn sm" data-act="chat">Questions? Contact IT</button></div></div></div>`
      : `<div class="callout good">${ic("circle-check")}<div><b>This computer meets Contoso's requirements</b>Last checked 2 minutes ago.</div></div>`}
    ${[["Screen lock after 10 minutes", true], ["Firewall on", true], [S.os === "windows" ? "BitLocker disk encryption" : S.os === "macos" ? "FileVault disk encryption" : "Disk encryption (LUKS)", !S.issue], ["Updates installed (last: yesterday)", true], ["Antivirus running", true]].map(([t, ok]) => `<div class="item"><span class="s ${ok ? "ok" : "no"}">${ok ? "✓" : "!"}</span><div>${t}</div></div>`).join("")}`;
  if (S.tab === "notes") { b = S.inbox.length ? `<p style="margin:0 0 6px;color:var(--ink-3);font-size:12px">Notifications from Contoso IT. Newest first.</p>${S.inbox.map((n) => `<div class="item ${n.read ? "" : "unread"}"><span class="s info">${ic(n.icon, 'style="width:11px;height:11px"')}</span><div style="flex:1"><b style="font-weight:${n.read ? 500 : 600}">${esc(n.title)}</b><small style="white-space:pre-wrap">${esc(n.text)}</small></div><small style="white-space:nowrap">${n.at}</small></div>`).join("")}` : `<div style="text-align:center;color:var(--ink-3);padding:40px 10px">${ic("bell-off")}<p>No notifications yet.</p></div>`; setTimeout(() => { if (S.tab === "notes" && S.win.agent && unread()) { S.inbox.forEach((n) => { n.read = true; n.at = n.at === "Just now" ? "10:42" : n.at; }); } }, 0); }
  if (S.tab === "activity") b = `<p style="margin:0 0 6px;color:var(--ink-3);font-size:12px">Everything IT did on this computer in the last 30 days. Remote sessions are always listed.</p>${S.activity.map(([i, t, d, w]) => `<div class="item"><span class="s info">${ic(i, 'style="width:11px;height:11px"')}</span><div style="flex:1">${esc(t)}<small>${esc(d)}</small></div><small style="white-space:nowrap">${w}</small></div>`).join("")}`;
  if (S.tab === "privacy") b = `<p style="margin:0 0 12px;color:var(--ink-2);font-size:12.5px">Contoso IT manages this computer, so it has the same access as an administrator: it can open files on it and see the screen when it needs to support or protect it. Keep personal files on your own devices.</p>
    <div class="can"><div><b>Collected automatically</b><ul><li>Computer name, model and serial number</li><li>OS version, updates and installed apps</li><li>Disk, memory and battery health</li><li>Whether security settings are on</li><li>Who is signed in</li></ul></div><div><b>What IT can do when it chooses</b><ul><li>Run commands and scripts with full access</li><li>See and control your screen (remote desktop)</li><li>Work in a hidden desktop you don't see${S.mode === "visible" ? " (listed in Activity afterwards)" : ""}</li><li>Install, remove and stop apps and services</li><li>Sign in with the managed local admin account (odadmin)</li><li>Make you an administrator for a while, if you ask</li><li>Reset your directory password (it can't read it)</li></ul></div></div>
    <p style="font-size:12px;color:var(--ink-3);margin:12px 0 0">Remote desktop on this computer: <b style="color:var(--ink)">${S.consent === "ask" ? "IT must ask, and you choose Allow or Decline" : S.consent === "notify" ? "you get a notification when it starts" : "no prompt, set by your organization"}</b>. Remote commands, scripts and background sessions don't ask. Everything IT does is recorded in the Admin Center's Audit Log.</p>`;
  if (S.tab === "about") b = `<dl class="rows"><dt>Agent version</dt><dd>${S.version}</dd><dt>Managed by</dt><dd>Contoso IT · corp.contoso.example</dd><dt>Server</dt><dd>DC01 (192.168.1.20:8443)</dd><dt>Device</dt><dd>${S.os === "macos" ? "AVERY-MBP" : "LT-AVERY-01"} · OU Staff/Laptops</dd><dt>Local admin</dt><dd>odadmin, password managed by IT (changes every 30 days)</dd><dt>Verification</dt><dd style="color:var(--good)">✓ Matches the official OpenDirectory key</dd><dt>Help</dt><dd>it-help@contoso.example · ext. 4100</dd></dl>
    <p style="font-size:12px;color:var(--ink-3);margin:12px 0 0">Updates are installed by your organization automatically. You can't remove this app; ask IT if you have questions.</p>`;
  return winFrame("agent", "OpenDirectory Agent", "left:14%;top:9%;width:min(560px,70%);height:min(460px,78%)",
    `<div class="aw-head"><div class="logo" style="width:40px;height:40px;border-radius:10px">${ic("network")}</div><div><h1>${S.os === "macos" ? "AVERY-MBP" : "LT-AVERY-01"}</h1><p>Managed by Contoso IT · Avery Chen</p></div></div>
    <div class="aw-tabs">${tabs.map(([k, l]) => `<button class="${S.tab === k ? "on" : ""}" data-tabset="${k}">${l}</button>`).join("")}</div><div class="aw-body">${b}</div>`);
}
/* ---------- Contact IT: one window, requests on the left, conversation on the right ---------- */
const stPill = (x) => `<span class="tpill ${x === "Reopened" ? "r" : ["Open", "New", "In progress"].includes(x) ? "o" : x === "Pending" ? "p" : "d"}">${x === "Pending" ? "Waiting for you" : x}</span>`;
const initials = (n) => n.split(" ").map((x) => x[0]).join("");
function lastLine(t) {
  for (let i = t.thread.length - 1; i >= 0; i--) { const [w, x] = t.thread[i]; if (w === "*") continue; if (w === "#") return "Riley: " + ({ survey: "How did we do?", fix: "Sent you a fix to run", connect: "Asked to connect", book: "Wants to book a time", kb: "Shared a help article", ask: "Has a few questions" })[x]; return (w === "You" ? "You: " : w.split(" ")[0] + ": ") + x; }
  return "";
}
function reqList() {
  const open = S.utickets.filter((t) => !isClosed(t)), closed = S.utickets.filter(isClosed);
  const item = (t) => `<button class="rli ${S.utk === t.id ? "on" : ""}" data-utk="${t.id}"><div class="rli-1"><b>${esc(t.subj)}</b><time>${t.upd}</time></div><div class="rli-2">${esc(lastLine(t))}</div><div class="rli-3"><span>#${t.id} · ${t.who === "Service Desk" ? "Not picked up yet" : t.who}</span>${stPill(t.status)}</div></button>`;
  return `<aside class="rl"><div class="rl-top"><b>Your requests</b><button class="btn sm pri" data-utk="new">${ic("plus")}New</button></div>
    <label class="rl-q">${ic("search")}<input placeholder="Search your requests" aria-label="Search your requests"></label>
    <div class="rl-list"><div class="rl-sec">Open · ${open.length}</div>${open.map(item).join("")}<div class="rl-sec">Closed · ${closed.length}</div>${closed.map(item).join("")}</div>
    <p class="rl-foot">Replies also arrive by email at avery.chen@contoso.example</p></aside>`;
}
function convView(t) {
  const done = isClosed(t), picked = t.who !== "Service Desk";
  const STEPS = ["New", t.status === "Reopened" ? "Reopened" : "In progress", "Waiting for you", "Closed"]; const cur = t.status === "Pending" ? 2 : done ? 3 : t.status === "Reopened" ? 1 : STEPS.indexOf(t.status);
  const mail = picked ? t.who.toLowerCase().replace(" ", ".") + "@contoso.example" : "it-help@contoso.example";
  return `<header class="cvh">
      <div class="cvh-1"><div class="cvh-t"><h2>${esc(t.subj)}</h2><div class="cvh-sub">Ticket #${t.id} · ${t.cat} · ${t.prio}</div></div>${stPill(t.status)}<button class="cvh-i ${S.cvInfo ? "on" : ""}" data-act="cv-info" title="Ticket details" aria-label="Ticket details" aria-expanded="${!!S.cvInfo}">${ic("info")}</button></div>
      <div class="cvh-who">${picked ? `<span class="av">${initials(t.who)}</span><span><b>${t.who}</b> ${done ? "helped you" : `is helping you <i class="on">● Online</i>`}</span>` : `<span class="av wait">${ic("clock")}</span><span><b>Waiting for someone from IT</b> · urgent? ext. 4100</span>`}</div>
      <ol class="tksteps">${STEPS.map((x, k) => `<li class="${k < cur ? "done" : k === cur ? "cur" : ""}">${x}</li>`).join("")}</ol></header>
    ${S.cvInfo ? `<div class="cvd"><dl><dt>Ticket</dt><dd>#${t.id} · ${t.status === "Pending" ? "Waiting for you" : t.status}</dd><dt>Priority</dt><dd>${t.prio}</dd><dt>Topic</dt><dd>${t.cat}</dd><dt>Opened</dt><dd>${t.opened}</dd><dt>Updated</dt><dd>${t.upd}</dd><dt>${picked ? "Technician" : "Team"}</dt><dd>${picked ? `${t.who}, ${t.title}<br>${mail} · ext. ${t.ext}<br><span class="sub">Mon–Fri 8:00–17:00 · usually replies within 15 min</span>` : `Contoso IT Service Desk<br>${mail} · ext. 4100`}</dd></dl><button class="btn sm" data-copy-contact>${ic("copy")} Copy contact</button><p class="sub">IT can see your messages and this device's name.</p></div>` : ""}
    <main id="msgs">${t.thread.map(([w, x, at, att], i) => w === "#" ? itCard(x, at, att, i) : w === "*" ? `<div class="sep2">${esc(x)} · ${at}</div>` : `<div class="m ${w === "You" ? "me" : ""}">${esc(x)}${att ? `<div class="meta">📎 ${att}</div>` : ""}<div class="meta">${esc(w)} · ${at}</div></div>`).join("")}</main>
    ${t.status === "Pending" && !done ? `<div class="tkask">${t.who.split(" ")[0]} thinks this is fixed. Did it work? <button class="btn sm" data-act="utk-ok">Yes, close it</button><button class="btn sm" data-act="utk-reopen">No, still a problem</button></div>` : ""}
    ${done && S.reopenAsk === t.id ? `<form data-form="utk-reopen" class="tkwarn"><div class="tkwarn-h">${ic("triangle-alert")}<b>Reopen #${t.id}?</b></div>
      <ul><li>Only reopen it if it's <b>the same problem</b> coming back. For anything new, start a new request so it reaches the right person.</li><li>${t.who} will be notified, and the status changes to <b>Reopened</b>.</li><li>You can reopen it until ${t.reopenUntil}, 14 days after it was closed. Reopening is recorded on the ticket.</li></ul>
      <label><div>What's still wrong? <span>(required)</span></div><textarea id="ro-why" rows="2" required placeholder="e.g. The same error came back this morning"></textarea></label>
      <div class="tkbtns2"><button type="button" class="btn sm" data-act="utk-reopen-cancel">Cancel</button><button type="button" class="btn sm" data-act="utk-follow">New request instead</button><button class="btn sm warn">Reopen ticket</button></div></form>`
    : done ? `<div class="tkclosed">${ic("lock")}${t.reopenUntil ? `<div><b>This ticket is closed</b><span>Replies are off. Same problem back? You can reopen it until <b>${t.reopenUntil}</b>.</span></div><div class="tkbtns"><button class="btn sm" data-act="utk-reopen-closed">Reopen</button><button class="btn sm pri" data-act="utk-follow">New request</button></div>` : `<div><b>This ticket is closed</b><span>Closed on ${t.closedOn || "an earlier date"}; tickets can be reopened for 14 days. If it's back, start a new request (it links to #${t.id}).</span></div><div class="tkbtns"><button class="btn sm pri" data-act="utk-follow">New request</button></div>`}</div>`
    : `<form data-form="utk-reply" class="cmp"><textarea id="ur" placeholder="Message ${picked ? t.who.split(" ")[0] : "IT"}…" aria-label="Message"></textarea><button aria-label="Send">${ic("send")}</button></form>`}`;
}
function newForm() {
  const n = S.nt;
  const chips = [["printer", "Printer"], ["wifi", "Wi-Fi or internet"], ["mail", "Email"], ["key-round", "Password or sign-in"], ["download", "Install an app"], ["monitor", "Screen or hardware"]];
  const imp = [["low", "Minor"], ["slow", "Slowing me down"], ["stop", "I can't work"]];
  return `<main class="nt-wrap"><form data-form="utk-new" class="nt">
    <div class="nt-h"><b>What's going on?</b><span>Write it like a message to a coworker. IT sorts out the rest.</span></div>
    <div class="nt-chips">${chips.map(([i, l]) => `<button type="button" class="chip ${n.cat === l ? "on" : ""}" data-ntc="${l}">${ic(i)}${l}</button>`).join("")}</div>
    <textarea id="un-body" class="nt-box" rows="5" placeholder="e.g. My second monitor went black after I plugged into the dock this morning" aria-label="Describe the problem">${esc(n.text)}</textarea>
    <div class="nt-lbl">How much is it affecting you?</div>
    <div class="nt-seg" role="radiogroup">${imp.map(([k, l]) => `<button type="button" role="radio" aria-checked="${n.imp === k}" class="${n.imp === k ? "on " + k : ""}" data-nti="${k}">${l}</button>`).join("")}</div>
    ${n.shot ? `<div class="nt-att"><div class="nt-thumb"></div><div><b>Screenshot attached</b><span>Taken when you opened this. Shows IT what you see.</span></div><button type="button" class="linkb" data-ntshot="0">Remove</button></div>` : `<button type="button" class="linkb" data-ntshot="1" style="justify-self:start">${ic("image")} Add a screenshot</button>`}
    <p class="nt-fine">${ic("info")} Your computer's name and recent errors are included, so IT won't need to ask.</p>
    <div class="nt-foot"><button type="button" class="btn" data-utk="">Cancel</button><button class="btn pri">Send to IT</button></div></form></main>`;
}
function chatWin() {
  const vis = S.mode === "visible";
  if (!vis && S.utk !== "new") S.utk = S.chatTk;
  const t = typeof S.utk === "number" ? S.utickets.find((x) => x.id === S.utk) : null;
  const pane = S.utk === "new" || (!vis && !t) ? newForm() : t ? convView(t) : `<div class="cv-empty">${ic("messages-square")}<b>Pick a request</b><span>Or start a new one. Every conversation with IT is a ticket you can come back to.</span><button class="btn pri" data-utk="new">${ic("plus")}New request</button></div>`;
  if (!vis) return winFrame("chat", "Contact IT", "right:4%;top:6%;width:min(440px,90%);height:min(580px,86%)", `<div class="chat cw one"><section class="cv">${pane}</section></div>`);
  return winFrame("chat", "Contact IT", "right:2%;top:4%;width:min(820px,95%);height:min(600px,88%)", `<div class="chat cw">${reqList()}<section class="cv">${pane}</section></div>`);
}
/* ---------- things IT can do inside a ticket chat ---------- */
const BOOKDAYS = [["Today", "Thu 10"], ["Fri", "11 Dec"], ["Mon", "14 Dec"], ["Tue", "15 Dec"], ["Wed", "16 Dec"]];
const BUSY = [["11:00", "11:30", "14:30"], ["08:00", "08:30", "09:00", "15:00", "15:30", "16:00", "16:30"], ["10:00", "10:30", "13:00"], [], ["09:00", "14:00", "14:30"]];
// Every 30-minute start inside Riley's hours (08:00–17:00, lunch 12–13), minus busy ones; today starts after now (10:49).
function bookSlots(k) { const out = []; for (let m = 8 * 60; m < 17 * 60; m += 30) { if (m >= 12 * 60 && m < 13 * 60) continue; if (k === 0 && m < 11 * 60) continue; const tm = `${String(m / 60 | 0).padStart(2, "0")}:${m % 60 ? "30" : "00"}`; out.push([tm, BUSY[k].includes(tm)]); } return out; }
const FACES = ["😞", "🙁", "😐", "🙂", "😀"];
function itCard(kind, at, st, i) {
  const by = `<div class="itc-by">Riley Park (IT) · ${at}</div>`, btn = (a, l, pri) => `<button class="btn sm ${pri ? "pri" : ""}" data-card="${i}:${a}">${l}</button>`;
  const done = (txt) => `<div class="itc-done">${ic("check")} ${txt}</div>`;
  let h = "", b = "";
  if (kind === "survey") { h = `${ic("smile")} How did we do?`; b = st.v ? done(`Thanks! You rated it ${FACES[st.v - 1]}${st.c ? ` and said “${esc(st.c)}”` : ""}.`) : `<p>Riley closed “Floor 2 printer offline again”. How was the help you got?</p><div class="faces">${FACES.map((f, k) => `<button class="${st.pick === k + 1 ? "on" : ""}" data-card="${i}:face${k + 1}" aria-label="Rating ${k + 1} of 5">${f}</button>`).join("")}</div>${st.pick ? `<textarea id="sv-c" rows="2" placeholder="Anything to add? (optional)"></textarea><div class="itc-acts">${btn("send", "Send feedback", 1)}</div>` : `<p class="fine">One tap. Your rating goes to Contoso IT's service desk lead.</p>`}`; }
  if (kind === "fix") { h = `${ic("wand-sparkles")} Riley sent you a fix to run`; b = st.v === "run" ? done("Clear print queue ran · finished in 4 s · the printer is back online.") : st.v === "running" ? `<p>${ic("loader")} Running “Clear print queue”…</p>` : `<p><b>Clear print queue</b><br>Stops the print spooler, deletes stuck jobs, and starts it again. Takes a few seconds; you don't need admin rights.</p><div class="itc-acts">${btn("skip", "Not now")}${btn("run", "Run it", 1)}</div>`; if (st.v === "skip") b = done("You skipped the fix. Riley can run it later."); }
  if (kind === "connect") { h = `${ic("monitor")} Riley would like to connect`; b = st.v === "yes" ? done("You allowed it. The red “IT is connected” bar is at the top of your screen; end it any time.") : st.v === "no" ? done("You declined. Riley was told.") : `<p>Riley wants to see and control your screen to install the driver. You'll see a red bar the whole time and can end it any time.</p><div class="itc-acts">${btn("no", "Decline")}${btn("yes", "Allow", 1)}</div>`; }
  if (kind === "book") { h = `${ic("calendar-clock")} Riley wants to book a time`;
    const d = BOOKDAYS[st.day || 0], open = bookSlots(st.day || 0);
    b = st.v ? done(st.v === "any" ? "You said any time works. Riley will pick a free slot and it'll show up here and in your calendar." : `Booked: ${st.v} (30 min). Added to your calendar; Riley will call ext. 2231.`) + `<div class="itc-acts">${btn("change", "Change")}</div>`
      : `<p>“The fix needs a restart, so let's pick a time that won't interrupt you.”</p>
      <div class="bk-av">${ic("clock")}<span>Riley is available <b>Mon–Fri 08:00–17:00</b> (your time). Busy times are greyed out.</span></div>
      <div class="bk-days">${BOOKDAYS.map((x, k) => `<button class="${(st.day || 0) === k ? "on" : ""}" data-card="${i}:day${k}"><span>${x[0]}</span><b>${x[1]}</b></button>`).join("")}</div>
      <div class="bk-times">${open.length ? open.map(([tm, busy]) => `<button ${busy ? "disabled" : ""} class="${st.time === tm ? "on" : ""}" data-card="${i}:t${tm.replace(":", "")}">${tm}</button>`).join("") : `<span class="fine">No free times left today. Pick another day.</span>`}</div>
      <div class="itc-acts" style="justify-content:space-between">${btn("any", "Any time works")}${st.time ? btn("book", `Book ${d[0] === "Today" ? "today" : d[0] + " " + d[1]} ${st.time}`, 1) : `<button class="btn sm pri" disabled>Pick a time</button>`}</div>`; }
  if (kind === "kb") { h = `${ic("book-open")} Riley shared a help article`; b = `<a class="kb" href="javascript:void 0"><b>Add the Floor 2 printer on your laptop</b><span>Contoso IT help · 2 min read</span></a>${st.v === "helped" ? done("You said this helped.") : `<div class="itc-acts">${btn("helped", "This helped")}</div>`}`; }
  if (kind === "ask") { h = `${ic("list-checks")} Riley has a few questions`; b = st.v ? done("Answers sent: Building 2 · Asset tag CT-04417 · Yes, it worked last week.") : `<form class="askf" data-form="card-ask" data-i="${i}"><label>Which building are you in?<select><option>Building 2</option><option>Building 1</option><option>Remote</option></select></label><label>Asset tag (sticker under the laptop)<input value="CT-04417"></label><label>Did it work before?<select><option>Yes, it worked last week</option><option>No, never</option></select></label><div class="itc-acts"><button class="btn sm pri">Send answers</button></div></form>`; }
  return `<div class="itc"><div class="itc-h">${h}</div>${b}${by}</div>`;
}
const isClosed = (t) => ["Closed", "Closed (silent)"].includes(t.status);
function dialog() {
  const d = S.dlg; if (!d) return "";
  const head = `<div class="logo">${ic("network")}</div>`;
  if (d === "enask") return `<div class="dlg" role="alertdialog">${head}<h2>${esc(S.enAsk.title)}</h2><p>${esc(S.enAsk.text)}</p><div class="acts"><button class="btn" data-act="dlg-close">Deny</button><button class="btn pri" data-act="dlg-close">Allow</button></div></div>`;
  if (d === "notice") return `<div class="dlg" role="alertdialog">${head}<h2>Contoso computer</h2><p>This computer belongs to Contoso and is managed by Contoso IT. By using it, you agree to the Contoso acceptable use policy, including that IT may access this computer and its contents to support and protect it.</p><p class="fine"><button data-act="notice-more" style="background:none;border:0;padding:0;color:var(--accent);cursor:pointer;font:inherit">What IT can see and do</button> · Read the acceptable use policy</p><div class="acts"><button class="btn" data-act="later">Remind me later</button><button class="btn pri" data-act="ack">OK</button></div></div>`;
  if (d === "ask") return `<div class="dlg" role="alertdialog">${head}${S.askFor === "camera" ? `<h2>Jordan Smith from IT wants to turn on your camera and microphone</h2><p>They'll see and hear you through this computer. A red indicator shows the whole time, and you'll be told when it ends.</p>` : S.askFor === "observe" ? `<h2>Jordan Smith from IT wants to view your screen</h2><p>View only: they can see your screen but can't click or type. A bar shows while they're viewing.</p>` : `<h2>Jordan Smith from IT wants to see your screen</h2><p>They'll be able to see and control this computer until you or they end the session. You can end it any time from the red bar at the top.</p>`}<p class="fine">If you don't answer within <b id="cd">60</b> seconds, the request is declined.</p><div class="acts"><button class="btn" data-act="decline">Decline</button><button class="btn pri" data-act="allow">Allow</button></div></div>`;
  if (d === "restart") return `<div class="dlg" role="alertdialog">${head}<h2>Restart to finish installing updates</h2><p>Contoso IT installed 3 updates, including a security fix. Save your work, then restart. If you don't, this computer restarts on its own on <b>Friday at 18:00</b>.</p><div class="acts"><select class="btn" aria-label="Snooze"><option>Remind me in 1 hour</option><option>Remind me in 4 hours</option><option>Remind me tomorrow</option></select><button class="btn" data-act="snooze">Snooze</button><button class="btn pri" data-act="restart-now">Restart now</button></div><p class="fine" style="margin-top:10px">You can snooze 3 more times.</p></div>`;
  if (d === "enc-when") return `<div class="dlg" role="dialog">${head}<h2>Contoso IT needs to turn on BitLocker</h2><p>It encrypts your disk in the background. You can keep working, and no restart is needed. It must be on by <b>Friday at 18:00</b>.</p><div class="acts"><button class="btn" data-act="enc-later">Tonight after 18:00</button><button class="btn pri" data-act="enc-now">Start now</button></div></div>`;
  if (d === "uac") return S.elevPolicy === "off"
    ? `<div class="dlg" role="alertdialog"><div style="font-size:12px;color:var(--ink-3)">${S.os === "windows" ? "User Account Control" : S.os === "macos" ? "Installer" : "Authentication required"}</div><h2>${S.os === "windows" ? "Do you want to allow this app to make changes to your device?" : "Installer is trying to install new software."}</h2><p><b>Fluke Label Printer Setup</b> · Verified publisher: Fluke Corporation</p><p>Enter an administrator user name and password to continue.</p><input class="btn" style="width:100%;margin-bottom:6px" placeholder="User name"><input class="btn" type="password" style="width:100%" placeholder="Password"><div class="callout info" style="margin-top:10px">${ic("network")}<div>You don't have admin rights on this Contoso computer. <button data-act="uac-chat" style="color:var(--accent);background:none;border:0;padding:0;cursor:pointer;font:inherit">Contact IT</button> and they'll install it or help you.</div></div><div class="acts"><button class="btn" data-act="dlg-close">Cancel</button><button class="btn pri" disabled style="opacity:.5">Yes</button></div></div>`
    : `<div class="dlg" role="alertdialog">${head}<h2>This needs administrator approval</h2><p><b>Fluke Label Printer Setup.exe</b><br><span class="fine">Publisher: Fluke Corporation (signed) · SHA-256 9c1e…a07b</span></p><p>${S.elevPolicy === "auto" ? "Contoso lets you run trusted installers as administrator. Only this app gets admin rights, and it's logged." : "Contoso IT can approve running just this app as administrator. You'll get a notification, usually within a few minutes."}</p><label style="display:block;font-size:12px;font-weight:500;margin-bottom:4px">Why do you need it?</label><input class="btn" style="width:100%;text-align:left" value="Need the label printer for shipping"><div class="acts"><button class="btn" data-act="dlg-close">Cancel</button><button class="btn pri" data-act="${S.elevPolicy === "auto" ? "uac-run" : "uac-ask"}">${S.elevPolicy === "auto" ? "Run as administrator" : "Ask IT to approve"}</button></div></div>`;
  if (d === "elev") return `<div class="dlg" role="dialog">${head}<h2>Request admin access</h2><p>For installing software or changing a setting that needs an administrator. Your own account becomes an administrator for the time IT approves, then goes back to normal by itself, even if you're offline.</p>
    <label style="display:block;font-size:12px;font-weight:500;margin-bottom:4px">Why do you need it?</label><textarea class="btn" style="width:100%;height:60px;padding:8px;text-align:left" aria-label="Reason">Install the Fluke label printer driver</textarea>
    <label style="display:block;font-size:12px;font-weight:500;margin:10px 0 4px">For how long?</label><select class="btn" style="width:100%" aria-label="Duration"><option>15 minutes</option><option selected>1 hour</option><option>4 hours (the most Contoso allows)</option></select>
    <p class="fine" style="margin-top:10px">${S.elevPolicy === "auto" ? "Contoso approves requests automatically. IT is told, and everything you do is logged." : "Jordan Smith or another IT admin approves it. You'll get a notification."}</p>
    <div class="acts"><button class="btn" data-act="dlg-close">Cancel</button><button class="btn pri" data-act="elev-send">Send request</button></div></div>`;
  return "";
}
function toasts() {
  return `<div class="toasts">${S.toasts.map((t, i) => `<div class="toast" data-toast="${i}" role="status"><div class="logo" style="width:28px;height:28px;border-radius:7px">${ic(t.icon || "network", 'style="width:15px;height:15px"')}</div><div style="flex:1"><div class="app">OpenDirectory · now</div><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></div>`).join("")}</div>`;
}

/* ---------- side panel ---------- */
const SIMOPTS = { itchat: [["survey", "Feedback survey"], ["fix", "Send a fix to run"], ["connect", "Ask to connect"], ["book", "Book a time"], ["kb", "Share a help article"], ["ask", "Ask questions"]], observe: [["ask", "Ask first"], ["notify", "Notify"], ["silent", "Silent"]], camera: [["ask", "Ask first"], ["start", "No prompt"]] };
const SIMS = [
  ["notice", "user-check", "Avery signs in", "Managed-device notice (Consent notice policy)"],
  ["remote", "monitor", "IT opens Remote Desktop", "Follows the Remote session consent policy"],
  ["background", "ghost", "IT starts a background session", "Hidden desktop for maintenance"],
  ["observe", "eye", "IT observes the screen (view only)", "Pick how it starts:"],
  ["screenshot", "camera", "IT takes a screenshot", "Silent: nothing shows, Avery isn't asked"],
  ["camera", "video", "IT turns on camera & mic", "Pick how it starts (the live indicator always shows):"],
  ["newchat", "message-square-plus", "Avery starts a new chat", "Before anyone from IT has picked it up"],
  ["ticket", "ticket", "Avery opens a ticket", "From the tray: New ticket (visible agent only)"],
  ["itchat", "message-square-more", "IT does something in a ticket chat", "Shows up in ticket #1042's chat:"],
  ["itreply", "reply", "IT replies to Avery's ticket", "Appears in the ticket thread and as a notification"],
  ["message", "message-circle", "IT replies in Help Desk", "Notification, then the Contact IT chat"],
  ["restart", "rotate-ccw", "A patch needs a restart", "Restart prompt with a deadline (new)"],
  ["compliance", "shield-alert", "Disk encryption isn't on", "The agent enforces it; no admin rights needed"],
  ["uac", "package", "Avery tries to install an app", "Something that needs admin rights"],
  ["elevate", "key-round", "Avery asks for admin rights", "Temporary admin access from the tray (new)"],
  ["expire", "timer-off", "Temporary admin access ends", "The agent removes it on time, even offline"],
  ["script", "terminal", "IT runs a script", "“Clear print queue” from the Script Library"],
  ["update", "download", "The agent updates itself", "0.17.0 → 0.18.0, signature checked"],
];
function panel() {
  const e = S.explain;
  return `<h2>What employees see</h2><p>${OS_NAME[S.os]} · agent <b>${S.mode}</b>. Play an IT action from the Admin Center and watch the desktop.</p>
  ${S.req ? `<h3>IT's view (Admin Center)</h3><div class="explain" style="border:1.5px solid var(--accent)">
    <b style="display:flex;gap:6px;align-items:center">${ic("key-round")}Admin request from Avery Chen</b>
    <dl class="rows" style="margin:6px 0 10px"><dt>Device</dt><dd>${S.os === "macos" ? "AVERY-MBP" : "LT-AVERY-01"} · Staff/Laptops</dd><dt>Wants</dt><dd>${S.req.kind === "app" ? "Run one app as administrator" : "Admin rights for the whole computer"}</dd>
    ${S.req.kind === "app" ? `<dt>App</dt><dd>Fluke Label Printer Setup.exe<br><span style="color:var(--ink-3)">Fluke Corporation (signed) · SHA-256 9c1e…a07b</span></dd>` : `<dt>For</dt><dd>1 hour</dd>`}<dt>Reason</dt><dd>“${esc(S.req.reason)}”</dd><dt>Sent</dt><dd>Just now · Help Desk ticket #1042</dd></dl>
    <label style="display:block;font-size:11px;color:var(--ink-3);margin-bottom:3px">Note to Avery (optional)</label><input id="itnote" class="btn" style="width:100%;text-align:left;margin-bottom:8px" placeholder="e.g. Approved for the label printer only">
    <div style="display:flex;gap:6px;flex-wrap:wrap">${S.req.kind === "full" ? `<select id="itdur" class="btn" aria-label="Duration"><option>15 minutes</option><option selected>1 hour</option><option>4 hours</option></select>` : `<label style="display:flex;gap:5px;align-items:center;font-size:11.5px"><input type="checkbox" id="italways"> Always allow this app (by hash)</label>`}
    <span style="flex:1"></span><button class="btn sm" data-act="it-deny">Deny</button><button class="btn sm pri" data-act="it-approve">Approve</button></div></div>` : ""}
  <h3>Endpoint notifications</h3><div class="explain enp">
    <p class="fine" style="margin:0 0 8px">Set in the Admin Center under Settings › Endpoint notifications. Pick a type, change its text and delivery, then show it.</p>
    <label class="enl">Notification<select id="en-k" class="btn">${EN.map(([k, n]) => `<option value="${k}" ${S.en.k === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <label class="enl">Title<input id="en-t" class="btn" value="${esc(S.en.title ?? enDef()[3])}"></label>
    <label class="enl">Message<textarea id="en-b" class="btn" rows="2">${esc(S.en.body ?? enDef()[4])}</textarea></label>
    ${S.en.k === "session_request" ? `<p class="fine" style="margin:4px 0 8px">Delivery: always a prompt (the user must answer).</p>` : `<div class="enseg">${EN_DEL.map(([k, l]) => `<button class="${S.en.del === k ? "on" : ""}" data-endel="${k}">${l}</button>`).join("")}</div>`}
    <div style="display:flex;gap:6px;justify-content:flex-end;margin-top:8px">${S.en.title !== null || S.en.body !== null ? `<button class="btn sm" data-act="en-reset">Default text</button>` : ""}<button class="btn sm pri" data-act="en-show">Show on the desktop</button></div></div>
  <h3>Simulate from the Admin Center</h3><div class="sim">${SIMS.map(([k, i, t, s]) => SIMOPTS[k] ? `<div class="simx">${ic(i)}<span>${t}<small>${s}</small><span class="simopts">${(S.camlive && k === "camera" ? [["off", "Turn off"]] : SIMOPTS[k]).map(([h, l]) => `<button data-sim="${k}" data-how="${h}">${l}</button>`).join("")}</span></span></div>` : `<button data-sim="${k}">${ic(i)}<span>${t}<small>${s}</small></span></button>`).join("")}</div>
  <h3>When required changes run</h3><div class="sim" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[["window", "Maintenance window"], ["now", "Right away"], ["user", "User picks"]].map(([k, l]) => `<button data-enforce="${k}" style="justify-content:center;text-align:center;${S.enforce === k ? "background:var(--accent);color:#fff" : ""}">${l}</button>`).join("")}</div>
  <h3>Temporary admin policy</h3><div class="sim" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[["off", "Off"], ["approve", "IT approves"], ["auto", "Automatic"]].map(([k, l]) => `<button data-elevpol="${k}" style="justify-content:center;${S.elevPolicy === k ? "background:var(--accent);color:#fff" : ""}">${l}</button>`).join("")}</div>
  <h3>What the user saw</h3><div class="explain">${e ? `<b>${esc(e.t)}${e.tag ? `<span class="tag">${e.tag}</span>` : ""}</b>${e.d}` : `<b>Nothing yet</b>${S.mode === "visible" ? "In visible mode, the agent's icon sits in the " + (S.os === "macos" ? "menu bar" : "system tray") + ". Click it." : "In hidden mode there's no icon or window. Only the Contact IT shortcut and anything policy requires (notice, consent prompts, restarts) appear."}`}</div>
  <h3>Visible vs hidden</h3><table class="compare"><thead><tr><th></th><th>Visible</th><th>Hidden</th></tr></thead><tbody>
  <tr><td>Tray / menu bar icon</td><td>Yes, with status dot</td><td>No</td></tr>
  <tr><td>Status window</td><td>Status, Activity, Privacy, About</td><td>No</td></tr>
  <tr><td>Tickets</td><td>Create, follow and reply from the tray</td><td>No (email replies only)</td></tr>
  <tr><td>Contact IT</td><td>Tray menu and shortcut</td><td>Shortcut (policy can hide it)</td></tr>
  <tr><td>Managed-device notice</td><td colspan="2">Shown in both, if the policy is set</td></tr>
  <tr><td>Remote desktop</td><td>Consent policy + red “IT is connected” bar</td><td>Consent policy only</td></tr>
  <tr><td>Background session</td><td>Nothing on screen; listed in Activity</td><td>Nothing at all</td></tr>
  <tr><td>Camera &amp; microphone</td><td colspan="2">Always on: a live indicator the user can't turn off. There is no hidden camera or microphone mode.</td></tr>
  <tr><td>Compliance problems</td><td>The agent fixes them; status and a notice when the user must act</td><td>The agent fixes them; only IT sees status</td></tr>
  <tr><td>Temporary admin</td><td>User requests it from the tray; IT approves</td><td>IT grants it from the Admin Center; user is notified</td></tr>
  <tr><td>Restart prompts</td><td colspan="2">Shown in both (can be set to restart outside work hours instead)</td></tr>
  </tbody></table>
  <p style="margin-top:10px">Set per OU in Group Policy: <b>Endpoint Agent → Visibility</b> (Visible or Hidden), next to the existing Remote session consent and Consent notice settings.</p>`;
}

function camBanner() {
  const c = S.camlive, what = c === "cam" ? "Camera" : c === "mic" ? "Microphone" : "Camera & microphone";
  const onWord = c === "mic" ? "microphone is" : c === "cam" ? "camera is" : "camera or microphone is";
  return `<div class="cambanner" role="status"><span class="camdot"></span><span>${ic("video")} <b>${what} in use</b> by Contoso IT</span><span class="camfine">Shown whenever your ${onWord} on — it can't be turned off.</span></div>`;
}

/* ---------- render ---------- */
function render() {
  $("#oses").innerHTML = [["windows", "Windows 11"], ["macos", "macOS"], ["linux", "Linux (KDE)"], ["android", "Android phone"]].map(([k, l]) => `<button class="${S.os === k ? "on" : ""}" data-os="${k}">${l}</button>`).join("");
  $("#modes").innerHTML = [["visible", "Visible"], ["hidden", "Hidden"]].map(([k, l]) => `<button class="${S.mode === k ? "on" : ""}" data-mode="${k}">${l}</button>`).join("");
  $("#consents").innerHTML = [["off", "No prompt"], ["notify", "Notify"], ["ask", "Ask"]].map(([k, l]) => `<button class="${S.consent === k ? "on" : ""}" data-consent="${k}">${l}</button>`).join("");
  if (S.os === "android") { const sc = $("#screen"); sc.className = "screen os-android"; sc.innerHTML = anPhone(); $("#panel").innerHTML = anPanel(); icons(); const f = $("#an-code"); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } return; }
  const draft = $("#ct") ? $("#ct").value : "";
  const sc = $("#screen"); sc.className = `screen os-${S.os}`;
  sc.innerHTML = chrome()
    + (S.win.agent && S.mode === "visible" ? agentWin() : "") + (S.win.chat ? chatWin() : "")
    + (S.menu === "tray" && S.mode === "visible" ? trayMenu() : "")
    + (S.session && S.mode === "visible" ? `<div class="sessbar"><span class="rec"></span>Jordan Smith from IT is connected to this screen<button class="btn" data-act="end">End session</button></div>` : "")
    + (S.camlive ? camBanner() : "")
    + (S.ghost ? `<div class="ghostnote">${S.ghost}</div>` : "")
    + dialog() + toasts();
  $("#panel").innerHTML = panel(); if (S.req && !S._reqShown) { $("#panel").scrollTop = 0; S._reqShown = true; } if (!S.req) S._reqShown = false;
  icons();
  const m = $("#msgs"); if (m) m.scrollTop = m.scrollHeight;
  if (draft && $("#ct")) $("#ct").value = draft;
}
function toast(t) { S.toasts.unshift(t); S.toasts = S.toasts.slice(0, 3); const ref = t; setTimeout(() => { S.toasts = S.toasts.filter((x) => x !== ref); render(); }, 7000); }
function log(i, t, d) { S.activity.unshift([i, t, d, "Today 10:42"]); }
function explain(t, d, tag) { S.explain = { t, d, tag }; }
function ghost(msg) { S.ghost = msg; clearTimeout(S._g); S._g = setTimeout(() => { S.ghost = null; render(); }, 4500); }

/* ---------- endpoint notifications (Settings › Endpoint notifications) ---------- */
const EN = [
  ["it_message", "Message from IT", "message-circle", "Printer maintenance tonight", "The 3rd floor printers are offline from 18:00 to 20:00."],
  ["helpdesk_reply", "Help Desk chat reply", "life-buoy", "Jordan Smith from IT", "Try signing out and back in, then open Outlook again."],
  ["session_started", "Remote session started", "monitor", "Remote session started", "Jordan Smith from IT started a remote desktop session on this device."],
  ["session_request", "Remote session request", "monitor", "Allow remote session?", "Jordan Smith from IT wants to start a remote desktop session on this device. Allow it?"],
  ["it_change", "Change made by IT", "wrench", "Change made by IT", "Jordan Smith from IT: Restart the Print Spooler service"],
];
const EN_DEL = [["native", "Native"], ["inapp", "In the agent"], ["both", "Both"]];
const enDef = () => EN.find((x) => x[0] === S.en.k);
const unread = () => S.inbox.filter((n) => !n.read).length;
function enShow() {
  const [k, name, icon, t0, b0] = enDef(), title = (S.en.title ?? t0).trim() || name, text = S.en.body ?? b0, vis = S.mode === "visible";
  const nat = { windows: "a Windows notification (toast), also kept in Action Center", macos: "a Notification Center banner", linux: "a KDE Plasma desktop notification (libnotify)" }[S.os];
  if (k === "session_request") { S.dlg = "enask"; S.enAsk = { title, text }; explain("Always a prompt", "The user has to answer, so this always shows as a dialog on top of other windows, whatever delivery is set. Only the text can be changed."); return; }
  const inApp = (S.en.del === "inapp" || S.en.del === "both") && vis, native = S.en.del !== "inapp" || !vis;
  if (inApp) S.inbox.unshift({ title, text, icon, at: "Just now", read: false });
  if (native) toast({ title, text, icon, open: inApp ? "notes" : undefined });
  const how = S.en.del === "both" ? (vis ? `It pops up as ${nat} and stays in the agent's Notifications tab until read.` : `It pops up as ${nat}. Hidden agents have no window, so nothing is kept.`)
    : S.en.del === "inapp" ? (vis ? "Nothing pops up. A blue count appears on the agent's tray icon, and the notification waits in the agent's Notifications tab. Click the tray icon to see it." : `Hidden agents have no window, so it's sent as ${nat} instead. Nothing is lost.`)
    : `It pops up as ${nat}. Nothing is kept in the agent.`;
  explain(name, how, EN_DEL.find((x) => x[0] === S.en.del)[1]);
}

function sim(k, how) {
  const vis = S.mode === "visible";
  S.menu = null;
  if (k === "notice") { S.dlg = "notice"; explain("Managed-device notice", "Appears after sign-in, in both modes, when the Consent notice policy is set. With “Require acknowledgement”, the Admin Center records who clicked OK and when; Remind me later asks again in 8 hours."); }
  if (k === "remote") { S.askFor = null;
    if (S.consent === "ask") { S.dlg = "ask"; startCountdown(); explain("Consent prompt", "Policy is set to Ask, so the user decides in both modes. Declining or not answering in 60 seconds tells the admin the session was refused."); }
    else if (S.consent === "notify") { toast({ title: "Remote session started", text: "Jordan Smith from IT started a remote desktop session on this device.", icon: "monitor" }); startSession(); explain("Notification", `Policy is Notify: a notification appears in both modes.${vis ? " In visible mode the red bar also stays on screen with End session." : " In hidden mode nothing else stays on screen."}`); }
    else { startSession(); if (!vis) ghost("Nothing appears. Policy is No prompt and the agent is hidden: IT sees the screen without the user being told."); explain("No prompt", vis ? "Policy is No prompt, but a visible agent still shows the red “IT is connected” bar so the user knows. (Proposal: this bar is new.)" : "Policy is No prompt and the agent is hidden: nothing on screen. The session is still recorded in the Audit Log.", vis ? "New" : ""); }
  }
  if (k === "background") { ghost("Nothing changes on this screen. IT is working in a separate, hidden desktop session; the user keeps working undisturbed."); if (vis) log("ghost", "Background maintenance session", "Jordan Smith from IT, 6 minutes"); explain("Background session", vis ? "Nothing on screen while it runs. Afterwards it's listed in the agent's Activity tab, so the user can see IT was there. (Proposal: listing it is new.)" : "Nothing on screen and nothing listed. Needs Remote desktop and Background sessions allowed by policy; always in the Audit Log.", vis ? "New" : ""); }
  if (k === "ticket") { if (!vis) { explain("Tickets need the visible agent", "In hidden mode there's no tray menu or ticket list. Avery can still chat through the Contact IT shortcut, and IT can turn a chat into a ticket."); } else { S.win.chat = true; S.utk = "new"; explain("New ticket", "Message-first: one box to describe it in their own words, optional quick-pick topics, a three-button \"how bad is it\", and a screenshot already attached (removable). No subject line or category dropdown: the subject comes from the first sentence, and IT (or AI triage) sets the category. Computer details ride along automatically. It lands in the Tickets queue in the Admin Center (and syncs to ServiceNow or Jira if connected).", "New"); } }
  if (k === "itchat") {
    if (!vis) { explain("Needs the visible agent", "In hidden mode there's no ticket chat; IT reaches the user by email instead."); render(); return; }
    const t = S.utickets.find((x) => x.id === 1042); S.win.chat = true; S.utk = 1042;
    if (how === "survey") { t.status = "Closed"; t.reopenUntil = "24 Dec"; t.closedOn = "10 Dec"; t.thread.push(["*", "Closed by Riley Park", "10:52"]); }
    t.thread.push(["#", how, "10:52", {}]);
    toast({ title: "Riley Park · #1042", text: { survey: "How did we do? Rate the help you got.", fix: "I sent you a fix to run.", connect: "Can I connect to your computer?", book: "Let's book a time for the restart.", kb: "Here's a help article.", ask: "I have a few quick questions." }[how], icon: "ticket", open: "ticket" });
    explain("In the ticket chat", { survey: "After closing, the feedback survey appears right in the chat (and by email if the agent is hidden). One tap to rate, an optional comment, and the rating goes to the team lead. Low ratings can open a follow-up for the lead (Admin Center › Notifications and feedback › Feedback survey).", fix: "IT sends a pre-approved script from the Script Library as a button. It runs with the agent's rights, so no admin password is needed, and the result is posted back to the ticket.", connect: "The same consent as Remote Desktop, but asked inside the chat. Allowing it starts the session with the red bar.", book: "The user can pick any free 30-minute slot within the technician's working hours (from their Admin Center calendar and hours), over the next five working days, or say any time works and let IT pick. Busy times are greyed out. The booking goes on both calendars and can be changed.", kb: "A link to the Documentation article; 'This helped' is tracked for deflection reporting.", ask: "A short form built in the Admin Center (or from a request template). Answers land in the ticket's fields, not just as text." }[how], "New");
    render(); return;
  }
  if (k === "itreply") { const t = S.utickets[0]; t.thread.push(["Riley Park (IT)", "I've approved the label printer installer for you. Try installing it again now; it'll run as administrator just this once.", "10:47"]); t.upd = "10:47"; toast({ title: "Riley Park replied to #1042", text: "I've approved the label printer installer for you…", icon: "ticket", open: "ticket" }); explain("Ticket reply", vis ? "A notification, and the reply in My tickets. Avery replies in the same thread, like a long conversation. Internal notes from IT never show here." : "Hidden mode: Avery gets the reply by email only."); }
  if (k === "newchat") { if (!S.utickets.some((x) => x.id === 1052)) S.utickets.unshift({ id: 1052, subj: "My second monitor stopped working after the update", status: "New", prio: "Slowing me down", cat: "Not set yet", opened: "Today 10:42", upd: "Just now", who: "Service Desk", title: "Waiting for a technician", ext: "4100", thread: [["You", "My second monitor stopped working after the update.", "10:42"], ["*", "Request created · status New", "10:42"]] }); S.chatTk = 1052; S.utk = 1052; S.win.chat = true; explain("Waiting for IT", "Every conversation with IT is a ticket. Until a technician picks it up, the header says “Waiting for someone from IT” with the team's extension. Once someone replies, their name shows instead, and the full contact card is under ⓘ."); }
  if (k === "message") { const tk = S.utickets.find((x) => x.id === S.chatTk) || S.utickets[0]; const rt = tk.id === 1052 ? "Hi Avery, I'm Jordan. I've rolled back the display driver from this morning's update. Can you unplug the monitor and plug it back in?" : "Hi Avery, Riley here. I've approved the driver install, so give it another try."; if (tk.who === "Service Desk") Object.assign(tk, { who: "Jordan Smith", title: "IT Support Technician", ext: "4102", status: "In progress" }); tk.thread.push([tk.who + " (IT)", rt, "10:44"]); tk.upd = "10:44"; toast({ title: `${tk.who} · #${tk.id}`, text: rt, icon: "message-circle", open: "chat" }); explain("Reply from IT", "A notification in both modes. Clicking it opens Contact IT on that conversation. Hidden mode still has the chat, just without the list of requests."); }
  if (k === "restart") { S.dlg = "restart"; explain("Restart prompt", "Shown in both modes, with snoozes and a deadline set in Patch Management. Alternative per policy: restart quietly outside working hours instead of asking.", "New"); }
  if (k === "compliance") { S.issue = true;
    if (S.os === "windows" && S.enforce === "user") S.dlg = "enc-when";
    else if (vis) toast({ title: encMsgTitle(), text: S.os === "windows" ? (S.enforce === "now" ? "It runs in the background. You don't need to do anything." : "Tonight after 18:00, when plugged in. No restart needed.") : S.os === "macos" ? "You'll be asked for your password once when you sign out." : "IT will contact you to arrange it.", icon: "lock", open: "agent" });
    else ghost("Nothing appears. The agent applies it by itself as " + (S.os === "windows" ? "SYSTEM" : "root") + (S.enforce === "now" ? " right away" : " in the maintenance window") + "; only IT sees the status.");
    if (S.os === "windows" && S.enforce === "now") setTimeout(() => { if (S.issue) { S.issue = false; log("lock", "BitLocker turned on by IT", "Recovery key saved to Contoso IT"); render(); } }, 6000);
    if (S.os === "windows" && S.enforce === "window") log("calendar-clock", "BitLocker scheduled", "Tonight after 18:00, in the maintenance window");
    explain("New policy: disk encryption required", "A new or changed policy never disrupts someone mid-work. The device gets a grace period (default 7 days, shown as the deadline) before it counts as non-compliant. The change runs " + ({ window: "in the OU's maintenance window (default)", now: "right away, which is fine for BitLocker since it encrypts in the background with no restart", user: "when the user picks, before the deadline" })[S.enforce] + ". Anything that needs a restart follows the restart policy (snoozes and a deadline). " + (S.os === "macos" ? "macOS waits for the next sign-out because FileVault needs the user's password once." : S.os === "linux" ? "Linux can't encrypt in place, so IT gets an alert instead." : ""), "New"); }
  if (k === "uac") { S.dlg = "uac"; explain("Something needs admin rights", S.elevPolicy === "off" ? "Temporary admin is Off, so the agent doesn't step in: the OS asks for an administrator's name and password, which Avery doesn't have. The agent adds a line pointing to Contact IT." : "The agent catches the OS elevation prompt (like Intune Endpoint Privilege Management or Admin By Request) and offers to elevate just this app. " + (S.elevPolicy === "auto" ? "Policy is Automatic, so it runs as administrator right away, logged." : "Policy is IT approves, so IT sees the request with the app's name, publisher and file hash."), "New"); }
  if (k === "elevate") { if (S.elevPolicy === "off") { explain("Temporary admin is off", "The policy is Off, so there's no request option. The user asks IT through Contact IT, and an IT admin signs in with the managed local admin account (odadmin) if needed."); } else if (vis) { S.dlg = "elev"; explain("Admin access request", "From the tray menu or here. The user's own account is added to the local Administrators group for the approved time; no shared password is handed out."); } else { S.elev = { until: "11:42" }; toast({ title: "You're an administrator until 11:42", text: "Contoso IT gave you temporary admin access. Everything you do is logged.", icon: "key-round" }); explain("Granted by IT", "Hidden mode has no tray menu, so the user asks through Contact IT and IT grants it from the endpoint's page. The user is still told, because their rights changed.", "New"); } }
  if (k === "approve") { if (S.elev !== "pending") { explain("Nothing to approve", vis ? "Send a request first: Avery needs admin rights." : "In hidden mode, IT grants access directly: use Avery needs admin rights."); } else grantElev(); }
  if (k === "expire") { if (!S.elev || S.elev === "pending") explain("No admin access to end", "Grant temporary admin first."); else endElev("Your admin access ended", "Your account is a standard user again."); }
  if (k === "script") { ghost("Nothing appears. The script runs as a background service."); if (vis) log("terminal", "IT ran “Clear print queue”", "Finished in 2 s"); explain("Script", vis ? "Runs silently, then shows in the Activity tab." : "Runs silently; only the Admin Center shows the output."); }
  if (k === "update") { S.version = "0.18.0"; if (vis) log("download", "OpenDirectory Agent updated to 0.18.0", "Signature matched the official key"); ghost("Nothing appears. The agent updated itself, checked the signature, and restarted its service in about 3 seconds."); explain("Agent update", vis ? "Silent. The Activity tab and About show the new version." : "Silent. Nothing visible."); }
  if (k === "screenshot") { ghost("Nothing appears. IT captured this screen silently; Avery isn't asked or told."); if (vis) log("camera", "IT took a screenshot", "Jordan Smith · attached to ticket #1042"); explain("Silent screenshot", "IT can take a screenshot any time from the Admin Center (Remote desktop › Take screenshot). No prompt, no notification, nothing on screen, whatever the consent policy. Always in the Audit Log." + (vis ? " A visible agent lists it afterwards in its Activity tab." : " With a hidden agent, Avery sees nothing at all."), "New"); render(); return; }
  if (k === "observe") {
    const h = how || (S.consent === "ask" ? "ask" : S.consent === "notify" ? "notify" : "silent");
    if (h === "ask") { S.askFor = "observe"; S.dlg = "ask"; startCountdown(); explain("Observe: ask first", "Avery gets a prompt and decides. If she allows it, a bar shows while IT is viewing. Used when the Remote session consent policy is Ask, or when the technician picks Ask first."); }
    else if (h === "notify") { toast({ title: "IT is viewing your screen", text: "Jordan Smith from IT is viewing this screen (view only).", icon: "eye" }); explain("Observe: notify", "Avery is told IT is viewing, but nothing blocks her and she doesn't have to answer. View only, logged."); }
    else { ghost("Nothing appears. IT is watching this screen, view only, and Avery isn't interrupted."); if (vis) log("eye", "IT viewed the screen (view only)", "Jordan Smith · 4 minutes"); explain("Observe: silent", "No prompt, no bar, no notification: IT watches the screen to diagnose without interrupting. View only, so no clicks or keystrokes are sent. Always in the Audit Log." + (vis ? " With a visible agent it's listed afterwards in the agent's Activity tab." : " With a hidden agent, Avery sees nothing at all."), "New"); }
  }
  if (k === "camera") {
    if (S.camlive || how === "off") { if (!S.camlive) return render(); S.camlive = null; toast({ title: "Camera & microphone off", text: "Contoso IT ended the camera and microphone session.", icon: "video-off" }); explain("Ended by IT", "The indicator disappears only when the camera and microphone are actually off."); }
    else if (how === "ask") { S.askFor = "camera"; S.dlg = "ask"; startCountdown(); explain("Camera & mic: ask first", "Avery decides. If she allows it, the live indicator shows for as long as it's on."); }
    else { camOn(); explain("Camera & mic: no prompt", "There's no prompt, so it starts right away, but the red live indicator and glowing tray icon always show, in both visible and hidden modes, and can't be turned off. There is no silent camera or microphone mode. Logged in the Audit Log. Use Turn off to end it.", "New"); }
  }
  render();
}
function camOn() { S.camlive = "cammic"; toast({ title: "Camera & microphone on", text: "Jordan Smith from IT turned on this device's camera and microphone.", icon: "video" }); log("video", "Camera & microphone used by IT", "Jordan Smith · live indicator shown"); }
function grantElev() { S.elev = { until: "11:42" }; log("key-round", "Temporary admin access for 1 hour", "Approved by Jordan Smith: Install the Fluke label printer driver"); toast({ title: "You're an administrator until 11:42", text: "Approved by Jordan Smith. Everything you do as an administrator is logged.", icon: "key-round", open: "agent" }); explain("Admin access granted", "Avery's account is in the local Administrators group until 11:42. The agent removes it on time even if the computer is offline, and the Admin Center lists every grant."); }
function endElev(t, d) { S.elev = null; log("key-round", "Temporary admin access ended", d); toast({ title: t, text: d, icon: "key-round" }); explain("Back to a standard user", "The agent removed Avery from Administrators. Anything installed stays; it's in the Activity tab and the Audit Log."); }
function startSession() { S.session = true; log("monitor", "Remote desktop session", "Jordan Smith from IT"); }
function startCountdown() { let n = 60; clearInterval(S._cd); S._cd = setInterval(() => { n--; const e = $("#cd"); if (!e || n <= 0) { clearInterval(S._cd); if (e) { S.dlg = null; explain("Request declined", "Nobody answered within 60 seconds, so the session didn't start. The admin sees “The user didn't answer the remote session prompt within 60 seconds.”"); render(); } return; } e.textContent = n; }, 1000); }

/* ---------- events ---------- */
window.addEventListener("hashchange", () => { const h = location.hash.slice(1).split("-"); if (["windows", "macos", "linux", "android"].includes(h[0])) S.os = h[0]; if (["visible", "hidden"].includes(h[1])) S.mode = h[1]; render(); });
const setHash = () => { try { history.replaceState(null, "", `#${S.os}-${S.mode}`); } catch (e) { /* ignore */ } };
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === "utk-new") { const body = ($("#un-body").value || "My second monitor went black after I plugged into the dock this morning").trim(); const first = body.split(/[.\n!?]/)[0].trim(); const subj = first.length > 48 ? first.slice(0, 48).replace(/\s+\S*$/, "") + "…" : first; const pr = { low: "Minor", slow: "Slowing me down", stop: "I can't work" }[S.nt.imp]; const cat = S.nt.cat || "Not set yet"; S.nt = { cat: null, imp: "slow", shot: true, text: "" }; S.utickets.unshift({ id: 1051, subj, status: "New", prio: pr, cat, opened: "Today 10:48", upd: "Just now", who: "Service Desk", title: "Waiting for a technician", ext: "4100", thread: [["You", body, "10:48", "screenshot.png"], ["*", "Ticket created · status New", "10:48"]] }); S.utk = 1051; S.chatTk = 1051; toast({ title: "Ticket #1051 sent to IT", text: "You'll get a notification when someone replies.", icon: "ticket" }); render(); return; }
  if (f === "card-ask") { const t = S.utickets.find((x) => x.id === S.utk); t.thread[+e.target.dataset.i][3].v = true; render(); return; }
  if (f === "utk-reopen") { const why = ($("#ro-why").value || "").trim(); if (!why) { $("#ro-why").focus(); return; } const t = S.utickets.find((x) => x.id === S.utk); S.reopenAsk = null; t.status = "Reopened"; t.upd = "Just now"; t.thread.push(["*", `You reopened this ticket · status Reopened · ${t.who} was notified`, "10:50"], ["You", why, "10:50"]); toast({ title: `Ticket #${t.id} reopened`, text: `${t.who} was notified and will see your note.`, icon: "ticket" }); render(); return; }
  if (f === "utk-reply") { const v = ($("#ur").value || "").trim(); if (!v) return; const t = S.utickets.find((x) => x.id === S.utk); t.thread.push(["You", v, "10:49"]); if (isClosed(t)) return; if (t.status === "Pending") { t.status = "In progress"; t.thread.push(["*", "You replied · status In progress", "10:49"]); } render(); if (t.who === "Service Desk") setTimeout(() => { Object.assign(t, { who: "Jordan Smith", title: "IT Support Technician", ext: "4102", status: "In progress" }); t.thread.push(["*", "Jordan Smith picked this up · status In progress", "10:50"], ["Jordan Smith (IT)", "Got it, thanks. I'll take a look in a few minutes.", "10:50"]); render(); }, 1500); return; }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { S.menu = null; render(); }
  if (e.target.id === "un-body" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.target.form.requestSubmit(); }
  if (e.target.id === "ur" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "en-t") S.en.title = e.target.value;
  if (e.target.id === "en-b") S.en.body = e.target.value;
});
document.addEventListener("change", (e) => {
  if (e.target.id === "en-k") { S.en.k = e.target.value; S.en.title = null; S.en.body = null; render(); }
});
document.addEventListener("click", (e) => {
  const t = e.target.closest("button, [data-close], [data-toast]");
  if (!t) { if (S.menu && !e.target.closest(".menu")) { S.menu = null; render(); } return; }
  const d = t.dataset;
  if ("copyContact" in d) { try { navigator.clipboard.writeText("Jordan Smith, IT Support Technician, jordan.smith@contoso.example, ext. 4102").catch(() => {}); } catch (x) { /* ignore */ } toast({ title: "Copied", text: "Jordan Smith's contact details", icon: "copy" }); render(); return; }
  const keep = () => { const b = $("#un-body"); if (b) S.nt.text = b.value; };
  if (d.ntc) { keep(); S.nt.cat = S.nt.cat === d.ntc ? null : d.ntc; render(); const b = $("#un-body"); if (b) b.focus(); return; }
  if (d.nti) { keep(); S.nt.imp = d.nti; render(); return; }
  if (d.ntshot) { keep(); S.nt.shot = d.ntshot === "1"; render(); return; }
  if (d.utk !== undefined) { S.utk = d.utk === "" ? S.chatTk : d.utk === "new" ? "new" : +d.utk; S.reopenAsk = null; render(); return; }
  if (d.an) {
    const A = S.an, v = d.an;
    if (v === "t-code") A.code = !A.code;
    else if (v === "t-owner") { A.owner = !A.owner; if (A.owner) A.admin = true; }
    else if (v === "admin") A.dlg = "admin";
    else if (v === "admin-yes") { A.dlg = null; A.admin = true; anLog("Uninstall protection on", "PX-AVERY · Device Admin turned on by the user"); }
    else if (v === "x") A.dlg = null;
    else if (v === "leave") { A.dlg = "leave"; A.typed = ""; }
    else if (v === "leave-go") { if (A.code) A.dlg = "code"; else { A.dlg = null; A.left = true; anLog("endpoint.unenroll", "PX-AVERY · Leave management in the app, by Device user · credential revoked"); } }
    else if (v === "code-go") { const f = $("#an-code"); A.typed = f ? f.value : ""; if (A.typed.replace(/[^a-z0-9]/gi, "").toUpperCase() === AN_CODE) { A.dlg = null; A.left = true; anLog("endpoint.unenroll", `PX-AVERY · Leave management in the app, by Device user, with a valid unenroll code${A.owner ? " · Device Owner removed" : ""}`); } else { A.dlg = "wrong"; anLog("endpoint.tamper", "PX-AVERY · Unenroll without a valid code blocked"); } }
    else if (v === "deact") A.dlg = "deact";
    else if (v === "deact-go") { A.dlg = null; A.admin = false; anLog("endpoint.tamper", "PX-AVERY · Device Admin deactivation requested"); anLog("endpoint.tamper", "PX-AVERY · Device Admin turned off; the app can now be uninstalled"); }
    else if (v === "reset") Object.assign(A, { left: false, admin: false, owner: false, dlg: null, events: [] });
    render(); return;
  }
  if (d.os) { S.os = d.os; setHash(); render(); return; }
  if (d.mode) { S.mode = d.mode; S.menu = null; S.explain = null; setHash(); render(); return; }
  if (d.consent) { S.consent = d.consent; render(); return; }
  if (d.enforce) { S.enforce = d.enforce; render(); return; }
  if (d.elevpol) { S.elevPolicy = d.elevpol; if (d.elevpol === "off" && S.elev === "pending") S.elev = null; render(); return; }
  if (d.card) { const [i, a] = d.card.split(":"); const t = S.utickets.find((x) => x.id === S.utk); const m = t && t.thread[+i]; if (!m) return; const st = m[3];
    if (a.startsWith("face")) st.pick = +a.slice(4);
    else if (a === "send") { st.v = st.pick; st.c = ($("#sv-c") || {}).value || ""; toast({ title: "Thanks for the feedback", text: "Contoso IT got your rating.", icon: "smile" }); }
    else if (a.startsWith("day")) { st.day = +a.slice(3); st.time = null; }
    else if (/^t\d{4}$/.test(a)) st.time = a.slice(1, 3) + ":" + a.slice(3);
    else if (a === "book") { const dd = BOOKDAYS[st.day || 0]; st.v = `${dd[0] === "Today" ? "Today" : dd[0] + " " + dd[1]} ${st.time}`; t.thread.push(["*", `Restart booked for ${st.v} with Riley Park`, "10:54"]); toast({ title: "Time booked", text: `${st.v} with Riley Park. Added to your calendar.`, icon: "calendar-clock" }); }
    else if (a === "any") { st.v = "any"; t.thread.push(["*", "You said any time works · Riley will pick a slot", "10:54"]); }
    else if (a === "change") { st.v = null; st.time = null; }
    else if (a === "run") { st.v = "running"; render(); setTimeout(() => { st.v = "run"; t.thread.push(["*", "Clear print queue ran on AVERY-LT · success", "10:53"]); render(); }, 1500); return; }
    else if (a === "yes" && m[1] === "connect") { st.v = "yes"; startSession(); }
    else st.v = a;
    render(); return; }
  if (d.sim) { sim(d.sim, d.how); return; }
  if (d.close) { S.win[d.close] = false; render(); return; }
  if (d.tabset) { S.tab = d.tabset; render(); return; }
  if (d.endel) { S.en.del = d.endel; render(); return; }
  if (d.toast !== undefined) { const ts = S.toasts[+d.toast]; S.toasts.splice(+d.toast, 1); if (ts && ts.open === "chat") { S.win.chat = true; S.utk = S.chatTk; } if (ts && ts.open === "ticket") { S.win.chat = true; S.utk = 1042; } if (ts && ts.open === "notes" && S.mode === "visible") { S.win.agent = true; S.tab = "notes"; } if (ts && ts.open === "agent" && S.mode === "visible") { S.win.agent = true; S.tab = "status"; } render(); return; }
  const a = d.act; if (!a) return;
  const acts = {
    noop: () => {},
    newtk: () => { S.menu = null; S.win.chat = true; S.utk = "new"; },
    mytk: () => { S.menu = null; S.win.chat = true; S.utk = S.chatTk; },
    "utk-ok": () => { const t = S.utickets.find((x) => x.id === S.utk); t.status = "Closed"; t.thread.push(["*", "You confirmed it's fixed · Closed", "10:49"]); toast({ title: "Thanks!", text: `Ticket #${t.id} closed.`, icon: "ticket" }); },
    "utk-reopen": () => { const t = S.utickets.find((x) => x.id === S.utk); t.status = "Reopened"; t.upd = "Just now"; t.thread.push(["*", `You said it's still not fixed · status Reopened · ${t.who} was notified`, "10:49"]); toast({ title: `Ticket #${t.id} reopened`, text: `It wasn't fixed, so ${t.who} was notified and it's marked Reopened.`, icon: "ticket" }); },
    "utk-reopen-closed": () => { S.reopenAsk = S.utk; setTimeout(() => { const r = $("#ro-why"); if (r) r.focus(); }, 0); },
    "utk-reopen-cancel": () => { S.reopenAsk = null; },
    "utk-follow": () => { S.reopenAsk = null; const t = S.utickets.find((x) => x.id === S.utk); S.nt = { cat: t.cat === "Email" ? "Email" : t.cat, imp: "slow", shot: true, text: `Follow-up to #${t.id} (${t.subj}): ` }; S.utk = "new"; },
    tray: () => { S.menu = S.menu === "tray" ? null : "tray"; },
    "en-show": () => enShow(),
    "en-reset": () => { S.en.title = null; S.en.body = null; },
    chat: () => { S.win.chat = true; S.menu = null; S.utk = S.chatTk; },
    "cv-info": () => { S.cvInfo = !S.cvInfo; },
    chatwin: () => { S.win.chat = true; S.menu = null; },
    agent: () => { S.win.agent = true; S.tab = d.tab || S.tab; S.menu = null; },
    checkin: () => { S.menu = null; toast({ title: "Checked in", text: "Policies are up to date.", icon: "refresh-cw" }); },
    end: () => { S.session = false; S.menu = null; log("monitor-off", "You ended IT's remote session", "Jordan Smith was told"); explain("Session ended by the user", "The admin's remote desktop closes with “Avery Chen ended the session.”"); },
    "notice-more": () => { S.dlg = null; if (S.mode === "visible") { S.win.agent = true; S.tab = "privacy"; } explain("Details on request", S.mode === "visible" ? "The full details are one click away in the agent's Privacy tab, so the notice itself stays short." : "In hidden mode this opens a short web page from the Management Server with the same details."); },
    ack: () => { S.dlg = null; explain("Notice acknowledged", "Recorded in the Admin Center: Avery Chen acknowledged the notice at 10:42. The endpoint's Consent notice item turns compliant."); },
    later: () => { S.dlg = null; explain("Reminded later", "The notice comes back in 8 hours or at the next sign-in. The endpoint shows “Waiting for avery to acknowledge the notice” in the Admin Center."); },
    allow: () => { clearInterval(S._cd); S.dlg = null; const f = S.askFor; S.askFor = null; if (f === "camera") { camOn(); explain("Allowed", "The live indicator stays on until IT turns the camera and microphone off."); return; } startSession(); explain("Session allowed", S.mode === "visible" ? "The red bar stays at the top with End session. The session is in the Activity tab and the Audit Log." : "The session starts. Hidden mode shows no bar, but the user agreed to it. Logged in the Audit Log."); },
    decline: () => { clearInterval(S._cd); S.dlg = null; S.askFor = null; explain("Session declined", "The admin sees “Avery Chen declined the remote session.” Nothing starts."); },
    snooze: () => { S.dlg = null; explain("Restart snoozed", "Asks again in 1 hour. 3 snoozes left before the Friday 18:00 deadline."); },
    "restart-now": () => { S.dlg = null; ghost("The computer restarts and finishes installing updates."); explain("Restarting", "Patch Management in the Admin Center shows the endpoint as up to date after it checks in."); },
    "dlg-close": () => { S.dlg = null; },
    "enc-now": () => { S.dlg = null; toast({ title: "Turning on BitLocker", text: "Keep working; it runs in the background.", icon: "lock" }); setTimeout(() => { if (S.issue) { S.issue = false; log("lock", "BitLocker turned on", "Started by Avery · recovery key saved to Contoso IT"); render(); } }, 6000); },
    "enc-later": () => { S.dlg = null; log("calendar-clock", "BitLocker scheduled by Avery", "Tonight after 18:00"); toast({ title: "Scheduled for tonight", text: "BitLocker turns on after 18:00 when plugged in.", icon: "lock" }); },
    "uac-chat": () => { S.dlg = null; S.win.chat = true; const t = S.utickets.find((x) => x.id === 1042); t.thread.push(["You", "I need the Fluke label printer driver installed, please.", "10:43"]); S.chatTk = 1042; S.utk = 1042; },
    "uac-run": () => { S.dlg = null; log("package", "Ran Fluke Label Printer Setup as administrator", "Allowed automatically by policy"); toast({ title: "Installing Fluke Label Printer", text: "Only this app has admin rights. Logged.", icon: "package" }); },
    "uac-ask": () => { S.dlg = null; S.req = { kind: "app", reason: (document.querySelector(".dlg input") || {}).value || "Need the label printer for shipping" }; toast({ title: "Request sent to IT", text: "Fluke Label Printer Setup: you'll be notified when it's approved.", icon: "key-round" }); log("package", "Asked IT to approve Fluke Label Printer Setup", "Waiting for IT"); explain("Waiting for IT", "IT gets a notification in the Admin Center and the request on the endpoint's page and in Help Desk. IT's prompt is shown on the right: approve or deny it."); },
    "elev-ask": () => { S.menu = null; S.dlg = "elev"; },
    "elev-send": () => { S.dlg = null; if (S.elevPolicy === "auto") grantElev(); else { S.elev = "pending"; S.req = { kind: "full", reason: (document.querySelector(".dlg textarea") || {}).value || "Install the Fluke label printer driver" }; toast({ title: "Request sent to IT", text: "You'll get a notification when it's approved.", icon: "key-round" }); explain("Waiting for IT", "IT gets a notification in the Admin Center and the request on the endpoint's page and in Help Desk. IT's prompt is shown on the right: approve or deny it."); } },
    "it-approve": () => { const note = ($("#itnote") || {}).value || ""; const r = S.req; S.req = null;
      if (r.kind === "app") { const always = ($("#italways") || {}).checked; log("package", "Ran Fluke Label Printer Setup as administrator", "Approved by Jordan Smith" + (always ? " · always allowed from now on" : "")); toast({ title: "IT approved your request", text: (note ? `Jordan Smith: “${note}” ` : "") + "Fluke Label Printer Setup is starting as administrator.", icon: "badge-check" }); explain("Approved by IT", "Only that installer ran with admin rights" + (always ? ", and it's now allowed automatically on every Contoso computer (matched by file hash)." : ".") + " Logged in the Audit Log."); }
      else { const dur = ($("#itdur") || {}).value || "1 hour"; S.elev = { until: dur === "15 minutes" ? "10:57" : dur === "4 hours" ? "14:42" : "11:42" }; log("key-round", "Temporary admin access for " + dur, "Approved by Jordan Smith"); toast({ title: "You're an administrator until " + S.elev.until, text: (note ? `Jordan Smith: “${note}” ` : "Approved by Jordan Smith. ") + "Everything you do as an administrator is logged.", icon: "key-round", open: "agent" }); explain("Approved by IT", "Avery's account is in the local Administrators group until " + S.elev.until + ". IT can shorten the time when approving. The agent removes it on time, even offline."); } },
    "it-deny": () => { const note = ($("#itnote") || {}).value || "I'll install it for you remotely in a few minutes."; const r = S.req; S.req = null; if (r.kind === "full") S.elev = null; log("key-round", "Admin request declined", "Jordan Smith: " + note); toast({ title: "IT declined your request", text: `Jordan Smith: “${note}”`, icon: "key-round", open: "chat" }); explain("Denied by IT", "Avery sees IT's note, and the conversation continues in Contact IT."); },
    "elev-end": () => { S.menu = null; endElev("You ended your admin access", "Your account is a standard user again."); },
  };
  acts[a] && acts[a](); render();
});

render();
}
