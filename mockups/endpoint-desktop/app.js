// OpenDirectory endpoint desktop mockup: what an employee sees with the Endpoint Agent
// in visible or hidden mode. Plain JS, made-up data, nothing connects anywhere.
{
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n, extra = "") => `<i data-lucide="${n}" ${extra}></i>`;
const icons = () => { try { window.lucide && lucide.createIcons({ attrs: { class: "i" } }); } catch (e) { /* icons are optional */ } };

const S = {
  os: "windows", mode: "visible", consent: "ask",
  menu: null, win: { agent: false, chat: false }, tab: "status", dlg: null, toasts: [], session: false, ghost: null,
  issue: false, version: "0.17.0",
  chat: [{ it: false, who: "You", text: "The printer on floor 2 says offline again.", at: "09:58" }, { it: true, who: "Jordan Smith (IT)", text: "Thanks Avery, looking at it now.", at: "10:01" }],
  activity: [
    ["refresh-cw", "Policies applied", "Screen lock after 10 minutes, Wi-Fi “Contoso-Staff”, firewall on", "Today 08:31"],
    ["download", "2 updates installed", "Security update for the OS, browser update", "Yesterday 22:05"],
  ],
  explain: null,
};
try { const h = location.hash.slice(1).split("-"); if (["windows", "macos", "linux"].includes(h[0])) S.os = h[0]; if (["visible", "hidden"].includes(h[1])) S.mode = h[1]; } catch (e) { /* default view */ }

const NOW = { windows: "10:42\n08/12/2026", macos: "Tue 8 Dec  10:42", linux: "10:42\nTue 8 Dec" };
const OS_NAME = { windows: "Windows 11", macos: "macOS", linux: "Linux (KDE Plasma)" };

/* ---------- desktop chrome ---------- */
function trayIcon() {
  if (S.mode !== "visible") return "";
  return `<button class="tb agent-ic ${S.menu === "tray" ? "on" : ""}" data-act="tray" title="OpenDirectory Agent: managed by Contoso IT" aria-label="OpenDirectory Agent">${ic("network")}<span class="badge" style="background:${S.issue ? "#ff9f0a" : S.session ? "#ff453a" : "#30d158"}"></span></button>`;
}
function chrome() {
  const clock = NOW[S.os].split("\n").map(esc).join("<br>");
  const deskIcons = `<div class="icons"><button class="dicon" data-act="noop">${`<span class="g">${ic("folder")}</span>`}Documents</button><button class="dicon" data-act="chat"><span class="g">${ic("life-buoy")}</span>Contact IT</button></div>`;
  if (S.os === "macos") return `<div class="wall"></div>${deskIcons}
    <div class="menubar"><span style="font-size:15px">●</span><b>Finder</b><span>File</span><span>Edit</span><span>View</span><span>Go</span><span>Window</span><span>Help</span>
      <span class="tray">${trayIcon()}<span class="tb">${ic("wifi")}</span><span class="tb">${ic("battery-medium")}</span><span style="font-size:12.5px;padding-left:6px">${clock}</span></span></div>
    <div class="dock">${["folder", "globe", "mail", "calendar", "settings"].map((i, k) => `<button class="tb ${k < 2 ? "run" : ""}" data-act="noop">${ic(i)}</button>`).join("")}${S.win.chat ? `<button class="tb run" data-act="chat">${ic("life-buoy")}</button>` : ""}</div>`;
  const apps = ["layout-grid", "search", "folder", "globe", "mail"].map((i, k) => `<button class="tb ${k === 3 ? "run" : ""}" data-act="noop" aria-label="${i}">${ic(i)}</button>`).join("")
    + (S.win.chat ? `<button class="tb run on" data-act="chat" aria-label="Contact IT">${ic("life-buoy")}</button>` : "") + (S.win.agent && S.mode === "visible" ? `<button class="tb run on" data-act="agent" aria-label="OpenDirectory Agent">${ic("network")}</button>` : "");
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
    <button class="mi" data-act="chat" role="menuitem">${ic("life-buoy")}Contact IT…</button>
    <button class="mi" data-act="agent" data-tab="status" role="menuitem">${ic("shield-check")}Device status<small>${S.issue ? "1 issue" : "All good"}</small></button>
    <button class="mi" data-act="agent" data-tab="activity" role="menuitem">${ic("history")}What IT did recently</button>
    <button class="mi" data-act="agent" data-tab="privacy" role="menuitem">${ic("eye")}What IT can see and do</button>
    <hr><button class="mi" data-act="checkin" role="menuitem">${ic("refresh-cw")}Check in now</button>
    <button class="mi" data-act="agent" data-tab="about" role="menuitem">${ic("info")}About<small>v${S.version}</small></button>
  </div>`;
}
function winFrame(id, title, style, body) {
  return `<div class="win" style="${style}" role="dialog" aria-label="${esc(title)}"><div class="tbar"><span class="lights"><i data-close="${id}"></i><i></i><i></i></span><span class="t">${esc(title)}</span><span class="ctl"><button aria-label="Minimize">${ic("minus")}</button><button class="x" data-close="${id}" aria-label="Close">${ic("x")}</button></span></div><div class="wb">${body}</div></div>`;
}
function agentWin() {
  const tabs = [["status", "Status"], ["activity", "Activity"], ["privacy", "Privacy"], ["about", "About"]];
  let b = "";
  if (S.tab === "status") b = `${S.issue ? `<div class="callout warn">${ic("triangle-alert")}<div><b>Turn on disk encryption</b>Contoso IT requires ${S.os === "windows" ? "BitLocker" : S.os === "macos" ? "FileVault" : "LUKS disk encryption"} on this computer. Until it's on, you may lose access to company Wi-Fi on Friday.<div style="margin-top:8px"><button class="btn sm pri" data-act="fix">Turn it on</button> <button class="btn sm" data-act="chat">Ask IT</button></div></div></div>`
      : `<div class="callout good">${ic("circle-check")}<div><b>This computer meets Contoso's requirements</b>Last checked 2 minutes ago.</div></div>`}
    ${[["Screen lock after 10 minutes", true], ["Firewall on", true], [S.os === "windows" ? "BitLocker disk encryption" : S.os === "macos" ? "FileVault disk encryption" : "Disk encryption (LUKS)", !S.issue], ["Updates installed (last: yesterday)", true], ["Antivirus running", true]].map(([t, ok]) => `<div class="item"><span class="s ${ok ? "ok" : "no"}">${ok ? "✓" : "!"}</span><div>${t}</div></div>`).join("")}`;
  if (S.tab === "activity") b = `<p style="margin:0 0 6px;color:var(--ink-3);font-size:12px">Everything IT did on this computer in the last 30 days. Remote sessions are always listed.</p>${S.activity.map(([i, t, d, w]) => `<div class="item"><span class="s info">${ic(i, 'style="width:11px;height:11px"')}</span><div style="flex:1">${esc(t)}<small>${esc(d)}</small></div><small style="white-space:nowrap">${w}</small></div>`).join("")}`;
  if (S.tab === "privacy") b = `<div class="callout warn">${ic("triangle-alert")}<div><b>IT has full administrator access to this computer</b>The agent runs as ${S.os === "windows" ? "SYSTEM" : "root"}. Anyone at Contoso IT with remote access can open any file on it, including your documents, photos, local email and browser history and saved passwords, and can see your screen. Don't keep personal things on a work computer.</div></div>
    <div class="can"><div><b>Collected automatically</b><ul><li>Computer name, model and serial number</li><li>OS version, updates and installed apps</li><li>Disk, memory and battery health</li><li>Whether security settings are on</li><li>Who is signed in</li></ul></div><div><b>What IT can do when it chooses</b><ul><li>Run commands and scripts with full access</li><li>See and control your screen (remote desktop)</li><li>Work in a hidden desktop you don't see${S.mode === "visible" ? " (listed in Activity afterwards)" : ""}</li><li>Install, remove and stop apps and services</li><li>Reset your directory password (it can't read it)</li></ul></div></div>
    <p style="font-size:12px;color:var(--ink-3);margin:12px 0 0">Remote desktop on this computer: <b style="color:var(--ink)">${S.consent === "ask" ? "IT must ask, and you choose Allow or Decline" : S.consent === "notify" ? "you get a notification when it starts" : "no prompt, set by your organization"}</b>. Remote commands, scripts and background sessions don't ask. Everything IT does is recorded in the Admin Center's Audit Log.</p>`;
  if (S.tab === "about") b = `<dl class="rows"><dt>Agent version</dt><dd>${S.version}</dd><dt>Managed by</dt><dd>Contoso IT · corp.contoso.example</dd><dt>Server</dt><dd>DC01 (192.168.1.20:8443)</dd><dt>Device</dt><dd>${S.os === "macos" ? "AVERY-MBP" : "LT-AVERY-01"} · OU Staff/Laptops</dd><dt>Verification</dt><dd style="color:var(--good)">✓ Matches the official OpenDirectory key</dd><dt>Help</dt><dd>it-help@contoso.example · ext. 4100</dd></dl>
    <p style="font-size:12px;color:var(--ink-3);margin:12px 0 0">Updates are installed by your organization automatically. You can't remove this app; ask IT if you have questions.</p>`;
  return winFrame("agent", "OpenDirectory Agent", "left:14%;top:9%;width:min(560px,70%);height:min(460px,78%)",
    `<div class="aw-head"><div class="logo" style="width:40px;height:40px;border-radius:10px">${ic("network")}</div><div><h1>${S.os === "macos" ? "AVERY-MBP" : "LT-AVERY-01"}</h1><p>Managed by Contoso IT · Avery Chen</p></div></div>
    <div class="aw-tabs">${tabs.map(([k, l]) => `<button class="${S.tab === k ? "on" : ""}" data-tabset="${k}">${l}</button>`).join("")}</div><div class="aw-body">${b}</div>`);
}
function chatWin() {
  const msgs = S.chat.map((m) => `<div class="m ${m.it ? "" : "me"}">${esc(m.text)}<div class="meta">${esc(m.who)} · ${m.at}</div></div>`).join("");
  return winFrame("chat", "Contact IT", "right:4%;top:7%;width:min(380px,90%);height:min(480px,80%)",
    `<div class="chat"><header><h1>Contact IT</h1><p>Messages go to your organization's IT team. IT can see your messages and this device's name. Other ways to reach IT: it-help@contoso.example · ext. 4100</p></header>
    <main id="msgs">${msgs}</main><form data-form="chat"><textarea id="ct" placeholder="Describe the problem…" aria-label="Message"></textarea><button>Send</button></form></div>`);
}
function dialog() {
  const d = S.dlg; if (!d) return "";
  const head = `<div class="logo">${ic("network")}</div>`;
  if (d === "notice") return `<div class="dlg" role="alertdialog">${head}<h2>This computer is managed by Contoso IT</h2><p>Contoso IT has full administrator access to this computer. It can install and remove apps, apply security settings, run commands, see and control the screen, and open any file on it. Don't keep personal files, email or passwords on it. Use of this computer is subject to the Contoso acceptable use policy.</p><p class="fine">Your acknowledgement is recorded with your name and the time. You'll only see this again if the notice changes.</p><div class="acts"><button class="btn" data-act="later">Remind me later</button><button class="btn pri" data-act="ack">I understand</button></div></div>`;
  if (d === "ask") return `<div class="dlg" role="alertdialog">${head}<h2>Jordan Smith from IT wants to see your screen</h2><p>They'll be able to see and control this computer until you or they end the session. You can end it any time from the red bar at the top.</p><p class="fine">If you don't answer within <b id="cd">60</b> seconds, the request is declined.</p><div class="acts"><button class="btn" data-act="decline">Decline</button><button class="btn pri" data-act="allow">Allow</button></div></div>`;
  if (d === "restart") return `<div class="dlg" role="alertdialog">${head}<h2>Restart to finish installing updates</h2><p>Contoso IT installed 3 updates, including a security fix. Save your work, then restart. If you don't, this computer restarts on its own on <b>Friday at 18:00</b>.</p><div class="acts"><select class="btn" aria-label="Snooze"><option>Remind me in 1 hour</option><option>Remind me in 4 hours</option><option>Remind me tomorrow</option></select><button class="btn" data-act="snooze">Snooze</button><button class="btn pri" data-act="restart-now">Restart now</button></div><p class="fine" style="margin-top:10px">You can snooze 3 more times.</p></div>`;
  if (d === "fix") return `<div class="dlg" role="alertdialog">${head}<h2>Turning on ${S.os === "windows" ? "BitLocker" : S.os === "macos" ? "FileVault" : "disk encryption"}</h2><p>Encryption runs in the background; you can keep working. Your recovery key is saved to Contoso IT, so they can unlock this disk if you forget your password.</p><div class="acts"><button class="btn pri" data-act="fixed">OK</button></div></div>`;
  return "";
}
function toasts() {
  return `<div class="toasts">${S.toasts.map((t, i) => `<div class="toast" data-toast="${i}" role="status"><div class="logo" style="width:28px;height:28px;border-radius:7px">${ic(t.icon || "network", 'style="width:15px;height:15px"')}</div><div style="flex:1"><div class="app">OpenDirectory · now</div><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></div>`).join("")}</div>`;
}

/* ---------- side panel ---------- */
const SIMS = [
  ["notice", "user-check", "Avery signs in", "Managed-device notice (Consent notice policy)"],
  ["remote", "monitor", "IT opens Remote Desktop", "Follows the Remote session consent policy"],
  ["background", "ghost", "IT starts a background session", "Hidden desktop for maintenance"],
  ["message", "message-circle", "IT replies in Help Desk", "Notification, then the Contact IT chat"],
  ["restart", "rotate-ccw", "A patch needs a restart", "Restart prompt with a deadline (new)"],
  ["compliance", "shield-alert", "Disk encryption gets turned off", "Device falls out of compliance"],
  ["script", "terminal", "IT runs a script", "“Clear print queue” from the Script Library"],
  ["update", "download", "The agent updates itself", "0.17.0 → 0.18.0, signature checked"],
];
function panel() {
  const e = S.explain;
  return `<h2>What employees see</h2><p>${OS_NAME[S.os]} · agent <b>${S.mode}</b>. Play an IT action from the Admin Center and watch the desktop.</p>
  <h3>Simulate from the Admin Center</h3><div class="sim">${SIMS.map(([k, i, t, s]) => `<button data-sim="${k}">${ic(i)}<span>${t}<small>${s}</small></span></button>`).join("")}</div>
  <h3>What the user saw</h3><div class="explain">${e ? `<b>${esc(e.t)}${e.tag ? `<span class="tag">${e.tag}</span>` : ""}</b>${e.d}` : `<b>Nothing yet</b>${S.mode === "visible" ? "In visible mode, the agent's icon sits in the " + (S.os === "macos" ? "menu bar" : "system tray") + ". Click it." : "In hidden mode there's no icon or window. Only the Contact IT shortcut and anything policy requires (notice, consent prompts, restarts) appear."}`}</div>
  <h3>Visible vs hidden</h3><table class="compare"><thead><tr><th></th><th>Visible</th><th>Hidden</th></tr></thead><tbody>
  <tr><td>Tray / menu bar icon</td><td>Yes, with status dot</td><td>No</td></tr>
  <tr><td>Status window</td><td>Status, Activity, Privacy, About</td><td>No</td></tr>
  <tr><td>Contact IT</td><td>Tray menu and shortcut</td><td>Shortcut (policy can hide it)</td></tr>
  <tr><td>Managed-device notice</td><td colspan="2">Shown in both, if the policy is set</td></tr>
  <tr><td>Remote desktop</td><td>Consent policy + red “IT is connected” bar</td><td>Consent policy only</td></tr>
  <tr><td>Background session</td><td>Nothing on screen; listed in Activity</td><td>Nothing at all</td></tr>
  <tr><td>Compliance problems</td><td>Orange dot + notification with fix steps</td><td>Only IT sees them</td></tr>
  <tr><td>Restart prompts</td><td colspan="2">Shown in both (can be set to restart outside work hours instead)</td></tr>
  </tbody></table>
  <p style="margin-top:10px">Set per OU in Group Policy: <b>Endpoint Agent → Visibility</b> (Visible or Hidden), next to the existing Remote session consent and Consent notice settings.</p>`;
}

/* ---------- render ---------- */
function render() {
  $("#oses").innerHTML = [["windows", "Windows 11"], ["macos", "macOS"], ["linux", "Linux (KDE)"]].map(([k, l]) => `<button class="${S.os === k ? "on" : ""}" data-os="${k}">${l}</button>`).join("");
  $("#modes").innerHTML = [["visible", "Visible"], ["hidden", "Hidden"]].map(([k, l]) => `<button class="${S.mode === k ? "on" : ""}" data-mode="${k}">${l}</button>`).join("");
  $("#consents").innerHTML = [["off", "No prompt"], ["notify", "Notify"], ["ask", "Ask"]].map(([k, l]) => `<button class="${S.consent === k ? "on" : ""}" data-consent="${k}">${l}</button>`).join("");
  const draft = $("#ct") ? $("#ct").value : "";
  const sc = $("#screen"); sc.className = `screen os-${S.os}`;
  sc.innerHTML = chrome()
    + (S.win.agent && S.mode === "visible" ? agentWin() : "") + (S.win.chat ? chatWin() : "")
    + (S.menu === "tray" && S.mode === "visible" ? trayMenu() : "")
    + (S.session && S.mode === "visible" ? `<div class="sessbar"><span class="rec"></span>Jordan Smith from IT is connected to this screen<button class="btn" data-act="end">End session</button></div>` : "")
    + (S.ghost ? `<div class="ghostnote">${S.ghost}</div>` : "")
    + dialog() + toasts();
  $("#panel").innerHTML = panel();
  icons();
  const m = $("#msgs"); if (m) m.scrollTop = m.scrollHeight;
  if (draft && $("#ct")) $("#ct").value = draft;
}
function toast(t) { S.toasts.unshift(t); S.toasts = S.toasts.slice(0, 3); const ref = t; setTimeout(() => { S.toasts = S.toasts.filter((x) => x !== ref); render(); }, 7000); }
function log(i, t, d) { S.activity.unshift([i, t, d, "Today 10:42"]); }
function explain(t, d, tag) { S.explain = { t, d, tag }; }
function ghost(msg) { S.ghost = msg; clearTimeout(S._g); S._g = setTimeout(() => { S.ghost = null; render(); }, 4500); }

function sim(k) {
  const vis = S.mode === "visible";
  S.menu = null;
  if (k === "notice") { S.dlg = "notice"; explain("Managed-device notice", "Appears after sign-in, in both modes, when the Consent notice policy is set. With “Require acknowledgement”, the Admin Center records who clicked I understand and when; Remind me later asks again in 8 hours."); }
  if (k === "remote") {
    if (S.consent === "ask") { S.dlg = "ask"; startCountdown(); explain("Consent prompt", "Policy is set to Ask, so the user decides in both modes. Declining or not answering in 60 seconds tells the admin the session was refused."); }
    else if (S.consent === "notify") { toast({ title: "Remote session started", text: "Jordan Smith from IT started a remote desktop session on this device.", icon: "monitor" }); startSession(); explain("Notification", `Policy is Notify: a notification appears in both modes.${vis ? " In visible mode the red bar also stays on screen with End session." : " In hidden mode nothing else stays on screen."}`); }
    else { startSession(); if (!vis) ghost("Nothing appears. Policy is No prompt and the agent is hidden: IT sees the screen without the user being told."); explain("No prompt", vis ? "Policy is No prompt, but a visible agent still shows the red “IT is connected” bar so the user knows. (Proposal: this bar is new.)" : "Policy is No prompt and the agent is hidden: nothing on screen. The session is still recorded in the Audit Log.", vis ? "New" : ""); }
  }
  if (k === "background") { ghost("Nothing changes on this screen. IT is working in a separate, hidden desktop session; the user keeps working undisturbed."); if (vis) log("ghost", "Background maintenance session", "Jordan Smith from IT, 6 minutes"); explain("Background session", vis ? "Nothing on screen while it runs. Afterwards it's listed in the agent's Activity tab, so the user can see IT was there. (Proposal: listing it is new.)" : "Nothing on screen and nothing listed. Needs Remote desktop and Background sessions allowed by policy; always in the Audit Log.", vis ? "New" : ""); }
  if (k === "message") { S.chat.push({ it: true, who: "Jordan Smith (IT)", text: "I've reinstalled the floor 2 printer driver. Can you try printing again?", at: "10:42" }); toast({ title: "Jordan Smith from IT", text: "I've reinstalled the floor 2 printer driver. Can you try printing again?", icon: "message-circle", open: "chat" }); explain("Help Desk reply", "A notification in both modes. Clicking it opens the Contact IT chat (the same window the agent opens today). Hidden mode still allows chat; only the tray icon is gone."); }
  if (k === "restart") { S.dlg = "restart"; explain("Restart prompt", "Shown in both modes, with snoozes and a deadline set in Patch Management. Alternative per policy: restart quietly outside working hours instead of asking.", "New"); }
  if (k === "compliance") { S.issue = true; if (vis) { toast({ title: "Action needed", text: `Turn on ${S.os === "windows" ? "BitLocker" : S.os === "macos" ? "FileVault" : "disk encryption"} to keep access to company Wi-Fi.`, icon: "shield-alert", open: "agent" }); } else ghost("Nothing appears. In hidden mode only IT sees the problem in the Admin Center (Endpoints → Needs attention)."); explain("Out of compliance", vis ? "The tray dot turns orange and a notification links to the Status tab with fix steps, so the user can fix it without calling IT." : "Nothing on screen. The endpoint shows as non-compliant in the Admin Center, and IT follows up.", vis ? "New" : ""); }
  if (k === "script") { ghost("Nothing appears. The script runs as a background service."); if (vis) log("terminal", "IT ran “Clear print queue”", "Finished in 2 s"); explain("Script", vis ? "Runs silently, then shows in the Activity tab." : "Runs silently; only the Admin Center shows the output."); }
  if (k === "update") { S.version = "0.18.0"; if (vis) log("download", "OpenDirectory Agent updated to 0.18.0", "Signature matched the official key"); ghost("Nothing appears. The agent updated itself, checked the signature, and restarted its service in about 3 seconds."); explain("Agent update", vis ? "Silent. The Activity tab and About show the new version." : "Silent. Nothing visible."); }
  render();
}
function startSession() { S.session = true; log("monitor", "Remote desktop session", "Jordan Smith from IT"); }
function startCountdown() { let n = 60; clearInterval(S._cd); S._cd = setInterval(() => { n--; const e = $("#cd"); if (!e || n <= 0) { clearInterval(S._cd); if (e) { S.dlg = null; explain("Request declined", "Nobody answered within 60 seconds, so the session didn't start. The admin sees “The user didn't answer the remote session prompt within 60 seconds.”"); render(); } return; } e.textContent = n; }, 1000); }

/* ---------- events ---------- */
window.addEventListener("hashchange", () => { const h = location.hash.slice(1).split("-"); if (["windows", "macos", "linux"].includes(h[0])) S.os = h[0]; if (["visible", "hidden"].includes(h[1])) S.mode = h[1]; render(); });
const setHash = () => { try { history.replaceState(null, "", `#${S.os}-${S.mode}`); } catch (e) { /* ignore */ } };
document.addEventListener("submit", (e) => {
  e.preventDefault(); const t = $("#ct"); if (!t || !t.value.trim()) return;
  S.chat.push({ it: false, who: "You", text: t.value.trim(), at: "10:43" }); render();
  setTimeout(() => { S.chat.push({ it: true, who: "Jordan Smith (IT)", text: "Got it, thanks. I'll take a look in a few minutes.", at: "10:44" }); if (S.win.chat) render(); }, 1500);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { S.menu = null; render(); }
  if (e.target.id === "ct" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
});
document.addEventListener("click", (e) => {
  const t = e.target.closest("button, [data-close], [data-toast]");
  if (!t) { if (S.menu && !e.target.closest(".menu")) { S.menu = null; render(); } return; }
  const d = t.dataset;
  if (d.os) { S.os = d.os; setHash(); render(); return; }
  if (d.mode) { S.mode = d.mode; S.menu = null; S.explain = null; setHash(); render(); return; }
  if (d.consent) { S.consent = d.consent; render(); return; }
  if (d.sim) { sim(d.sim); return; }
  if (d.close) { S.win[d.close] = false; render(); return; }
  if (d.tabset) { S.tab = d.tabset; render(); return; }
  if (d.toast !== undefined) { const ts = S.toasts[+d.toast]; S.toasts.splice(+d.toast, 1); if (ts && ts.open === "chat") S.win.chat = true; if (ts && ts.open === "agent" && S.mode === "visible") { S.win.agent = true; S.tab = "status"; } render(); return; }
  const a = d.act; if (!a) return;
  const acts = {
    noop: () => {},
    tray: () => { S.menu = S.menu === "tray" ? null : "tray"; },
    chat: () => { S.win.chat = true; S.menu = null; },
    agent: () => { S.win.agent = true; S.tab = d.tab || S.tab; S.menu = null; },
    checkin: () => { S.menu = null; toast({ title: "Checked in", text: "Policies are up to date.", icon: "refresh-cw" }); },
    end: () => { S.session = false; S.menu = null; log("monitor-off", "You ended IT's remote session", "Jordan Smith was told"); explain("Session ended by the user", "The admin's remote desktop closes with “Avery Chen ended the session.”"); },
    ack: () => { S.dlg = null; explain("Notice acknowledged", "Recorded in the Admin Center: Avery Chen acknowledged the notice at 10:42. The endpoint's Consent notice item turns compliant."); },
    later: () => { S.dlg = null; explain("Reminded later", "The notice comes back in 8 hours or at the next sign-in. The endpoint shows “Waiting for avery to acknowledge the notice” in the Admin Center."); },
    allow: () => { clearInterval(S._cd); S.dlg = null; startSession(); explain("Session allowed", S.mode === "visible" ? "The red bar stays at the top with End session. The session is in the Activity tab and the Audit Log." : "The session starts. Hidden mode shows no bar, but the user agreed to it. Logged in the Audit Log."); },
    decline: () => { clearInterval(S._cd); S.dlg = null; explain("Session declined", "The admin sees “Avery Chen declined the remote session.” Nothing starts."); },
    snooze: () => { S.dlg = null; explain("Restart snoozed", "Asks again in 1 hour. 3 snoozes left before the Friday 18:00 deadline."); },
    "restart-now": () => { S.dlg = null; ghost("The computer restarts and finishes installing updates."); explain("Restarting", "Patch Management in the Admin Center shows the endpoint as up to date after it checks in."); },
    fix: () => { S.dlg = "fix"; },
    fixed: () => { S.dlg = null; S.issue = false; log("shield-check", "Disk encryption turned on", "Recovery key saved to Contoso IT"); explain("Fixed by the user", "Encryption started; the dot goes back to green and the endpoint turns compliant in the Admin Center."); },
  };
  acts[a] && acts[a](); render();
});

render();
}
