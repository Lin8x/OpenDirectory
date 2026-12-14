/* Tamper and removal protection mockup. Plain DOM, no framework; all data is made up. */
"use strict";

const S = {
  screen: "settings",
  theme: "light",
  require: false,
  alerts: true,
  hDesk: 24,
  hMob: 4,
  stale: 14,
  saved: true,
  sel: "ws-114",
  menu: false,
  code: null, // { host, code }
  phone: "status", // status | enroll
  adminOn: false,
  adminPrompt: false,
  leave: null, // null | "confirm" | "code" | "wrong" | "done"
  typed: "",
};

const EPS = [
  { host: "ws-114", os: "Windows 11 Pro", kind: "Windows", seen: "Online", st: "on", prot: "Service (restarts automatically)", tamper: "Agent service stopped, 2 h ago (restarted by the agent 5 s later)" },
  { host: "mbp-ops-07", os: "macOS 15.2", kind: "macOS", seen: "Offline for 26 h", st: "off", prot: "Service (restarts automatically)", tamper: null },
  { host: "lnx-build-03", os: "Ubuntu 24.04 LTS", kind: "Linux", seen: "Online", st: "on", prot: "Service (restarts automatically)", tamper: "Service definition changed, yesterday (restored)" },
  { host: "pixel-8-rmendez", os: "Android 15", kind: "Android", seen: "Offline for 5 h", st: "off", prot: "Device Admin (blocks uninstall)", tamper: null },
  { host: "galaxy-a55-floor2", os: "Android 14", kind: "Android", seen: "Online", st: "on", prot: "Device Owner (fully managed)", tamper: null },
  { host: "lt-sales-19", os: "Windows 11 Pro", kind: "Windows", seen: "Left management 3 days ago", st: "left", prot: "None", tamper: null, left: "opendirectory-agent unenroll, by jkowalski (command line), with a valid unenroll code" },
  { host: "old-kiosk-2", os: "Windows 10 IoT", kind: "Windows", seen: "No check-in for 19 days", st: "stale", prot: "Service (restarts automatically)", tamper: null },
];

const AUDIT = [
  ["14:02", "Monitoring", "endpoint.offline", "pixel-8-rmendez", "No check-in for over 4 h (mobile device threshold); last check-in 5 h ago"],
  ["12:40", "Endpoint Agent", "endpoint.tamper", "ws-114", "Agent service stopped: The OpenDirectory Endpoint Agent service was stopped (service_stopped)"],
  ["11:15", "Monitoring", "endpoint.online", "lnx-build-03", "Checking in again after being offline"],
  ["Yesterday", "Endpoint Agent", "endpoint.tamper", "lnx-build-03", "Agent service definition changed: /etc/systemd/system/opendirectory-agent.service was edited; the agent restored it (service_modified)"],
  ["Yesterday", "Monitoring", "endpoint.offline", "mbp-ops-07", "No check-in for over 24 h (computer threshold); last check-in 25 h ago"],
  ["3 days ago", "Endpoint Agent", "endpoint.unenroll", "lt-sales-19", "opendirectory-agent unenroll, by jkowalski (command line), with a valid unenroll code"],
  ["3 days ago", "avery.chen", "endpoint.unenroll_code", "lt-sales-19", "Unenroll code generated, valid for 72 hours"],
  ["4 days ago", "Endpoint Agent", "endpoint.tamper", "lt-sales-19", "Unenroll without a valid code blocked: No unenroll code given; opendirectory-agent uninstall --purge; by jkowalski (command line) (unenroll_blocked)"],
  ["5 days ago", "Monitoring", "endpoint.stale", "old-kiosk-2", "No check-in for over 14 days; last check-in 14 days ago"],
];

const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const $ = (sel) => document.querySelector(sel);
const set = (patch) => { Object.assign(S, patch); render(); };

function sw(id, on, title, note) {
  return `<div class="sw ${on ? "on" : ""}" data-sw="${id}" role="switch" aria-checked="${on}"><i></i><div><b>${title}</b>${note ? `<small>${note}</small>` : ""}</div></div>`;
}

// ------------------------------------------------------------ Admin Center
function shell(active, body) {
  const nav = [["overview", "Overview"], ["endpoints", "Endpoints"], ["audit", "Audit Log"], ["settings", "Settings"]];
  return `<div class="shell"><nav class="side"><div class="org">Northpoint Labs</div>
    ${nav.map(([k, l]) => `<a data-go="${k}" class="${active === k ? "on" : ""}">${l}</a>`).join("")}
    <div class="grp">Mockup</div><a data-go="android">Android agent</a><a data-go="computer">Computer (command line)</a>
  </nav><div class="content">${body}</div></div>`;
}

function settings() {
  return shell("settings", `
    <div><h1>Settings</h1><p class="sub">Only the new card is shown; the rest of Settings is unchanged.</p></div>
    <section class="card" id="endpoint-protection">
      <h2>Endpoint protection</h2>
      <p class="lead">Alerts when endpoints stop checking in, and what it takes to remove an agent. Alerts and tamper events go to the Audit Log and to every webhook, Slack and Teams connection in Integrations.</p>
      ${sw("alerts", S.alerts, "Alert when endpoints go offline", "Raises endpoint.offline, endpoint.stale and endpoint.online once per change, not on every check.")}
      <div class="grid3">
        <label class="f"><span>Computers offline after</span><div class="unit"><input class="in" data-num="hDesk" type="number" min="1" max="720" value="${S.hDesk}" ${S.alerts ? "" : "disabled"}> hours</div><small>Windows, macOS and Linux. Laptops sleep, so keep this longer.</small></label>
        <label class="f"><span>Mobile devices offline after</span><div class="unit"><input class="in" data-num="hMob" type="number" min="1" max="720" value="${S.hMob}" ${S.alerts ? "" : "disabled"}> hours</div><small>Android phones and tablets check in about every 15 minutes.</small></label>
        <label class="f"><span>Stale after</span><div class="unit"><input class="in" data-num="stale" type="number" min="1" max="365" value="${S.stale}" ${S.alerts ? "" : "disabled"}> days</div><small>Any endpoint. Stale endpoints are candidates to retire.</small></label>
      </div>
      <hr style="border:0;border-top:1px solid var(--line);margin:2px 0">
      ${sw("require", S.require, "Require an unenroll code to remove the agent", "Leave management on Android, and <code>opendirectory-agent unenroll</code> or <code>uninstall</code> on computers, need a one-time code you generate on the endpoint's page. Attempts without one are refused and logged as tamper events.")}
      ${S.require ? `<div class="callout warn"><b>Before you turn this on:</b> people can no longer remove the agent on their own. Removing the Linux package or uninstalling the Windows .msi without a code leaves the agent running; give IT staff the code when a device is reassigned or returned.</div>` : ""}
      <div class="callout info">Uninstall protection on Android needs the agent's Device Admin turned on (people can do it from the agent's Status screen) or Device Owner enrollment for company-owned phones. Computers always run the agent as a service that restarts on its own, restores its service settings and reports when it was stopped.</div>
      <div class="row end"><span class="muted">${S.saved ? "Saved" : "Unsaved changes"}</span><button class="btn pri" data-act="save" ${S.saved ? "disabled" : ""}>Save</button></div>
    </section>`);
}

function statusCell(e) {
  const label = { on: "Online", off: e.seen, stale: e.seen, left: "Left management" }[e.st];
  return `<span class="dot ${e.st}"></span>${h(label)}`;
}

function endpoints() {
  return shell("endpoints", `
    <div><h1>Endpoints</h1><p class="sub">Status now includes Left management, and a Tamper chip when an agent reported one in the last 7 days.</p></div>
    <section class="card" style="padding:6px 8px">
      <table><thead><tr><th>Name</th><th>OS</th><th>Status</th><th>Uninstall protection</th></tr></thead><tbody>
      ${EPS.map((e) => `<tr class="click" data-ep="${e.host}"><td><b>${h(e.host)}</b>${e.tamper ? `<span class="chip warn">Tamper</span>` : ""}</td><td>${h(e.os)}</td><td>${statusCell(e)}</td><td class="muted">${h(e.prot)}</td></tr>`).join("")}
      </tbody></table>
    </section>`);
}

function detail() {
  const e = EPS.find((x) => x.host === S.sel) || EPS[0];
  const left = e.st === "left";
  return shell("endpoints", `
    <a data-go="endpoints" class="muted" style="cursor:pointer">&larr; Endpoints</a>
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><h1>${h(e.host)}${e.tamper ? `<span class="chip warn">Tamper</span>` : ""}${left ? `<span class="chip bad">Left management</span>` : ""}</h1><p class="sub">${h(e.os)} · ${statusCell(e)}</p></div>
      <div class="row">
        <button class="btn">Refresh inventory</button><button class="btn">Message user</button>
        <span class="menu"><button class="btn" data-act="menu" aria-label="More actions">&middot;&middot;&middot;</button>
          ${S.menu ? `<div class="pop"><button data-act="code" ${left ? "disabled" : ""}>Generate unenroll code&hellip;</button><button>Restart agent</button><button class="danger">Retire&hellip;</button></div>` : ""}
        </span>
      </div>
    </div>
    ${left ? `<div class="callout warn"><b>This endpoint left management.</b> ${h(e.left)}. Its agent credential no longer works. Retire it to remove it from the list, or enroll the device again.</div>` : ""}
    <section class="card">
      <h2>Protection</h2>
      <dl>
        <dt>Uninstall protection</dt><dd>${h(e.prot)}${e.kind === "Android" && e.prot.startsWith("Device Admin") ? `<div class="muted">Turning it off on the phone is reported here as a tamper event.</div>` : ""}</dd>
        <dt>Unenroll code</dt><dd>${S.require ? "Required to remove the agent" : "Not required (Settings > Endpoint protection)"}</dd>
        <dt>Last tamper event</dt><dd>${e.tamper ? h(e.tamper) + ` <a data-go="audit" style="cursor:pointer;color:var(--accent)">Audit Log</a>` : "None reported"}</dd>
        <dt>Offline alert</dt><dd>After ${e.kind === "Android" ? S.hMob : S.hDesk} hours without a check-in (${e.kind === "Android" ? "mobile device" : "computer"} threshold)</dd>
      </dl>
    </section>`);
}

function audit() {
  return shell("audit", `
    <div><h1>Audit Log</h1><p class="sub">Filtered to <span class="ev">endpoint.</span> The same events reach webhooks, Slack and Teams.</p></div>
    <section class="card" style="padding:6px 8px">
      <table><thead><tr><th>When</th><th>Who</th><th>Event</th><th>Target</th><th>Details</th></tr></thead><tbody>
      ${AUDIT.map((a) => `<tr><td class="muted">${a[0]}</td><td>${h(a[1])}</td><td class="ev">${a[2]}</td><td>${h(a[3])}</td><td>${h(a[4])}</td></tr>`).join("")}
      </tbody></table>
    </section>`);
}

function overview() {
  return shell("overview", `
    <div><h1>Overview</h1><p class="sub">The existing alert list gains a Protection category; nothing else changes.</p></div>
    <section class="card"><h2>Alerts</h2>
      <table><tbody>
        <tr><td><span class="chip warn">Warning</span></td><td>Protection</td><td><b>lt-sales-19</b> Left management</td><td class="muted">opendirectory-agent unenroll, by jkowalski. Retire it if this was expected.</td></tr>
        <tr><td><span class="chip warn">Warning</span></td><td>Protection</td><td><b>ws-114</b> Tamper event</td><td class="muted">Reported 2 hours ago; see the Audit Log</td></tr>
        <tr><td><span class="chip warn">Warning</span></td><td>Availability</td><td><b>pixel-8-rmendez</b> Offline</td><td class="muted">No check-in for 5 hours</td></tr>
        <tr><td><span class="chip warn">Warning</span></td><td>Availability</td><td><b>mbp-ops-07</b> Offline</td><td class="muted">No check-in for 26 hours</td></tr>
      </tbody></table>
    </section>`);
}

// ------------------------------------------------------------ Android agent
function phone() {
  let body;
  if (S.phone === "enroll") {
    body = `<h2>OpenDirectory Agent</h2><p class="m">Connect this device to your organization's Management Server.</p>
      <div class="group"><div class="r"><span>Server</span><span>https://10.0.0.4:8443</span></div><div class="r"><span>Token</span><span>K7QM-2XPA-…</span></div></div>
      <p class="m" style="margin-top:12px">Once enrolled, IT can see this device's model, Android version, security patch level, storage, network addresses and whether a screen lock and encryption are on. IT can't see your apps' data, messages, photos or location. ${S.require ? "<b>Your organization requires a code from IT to leave management.</b>" : "You can leave at any time from this app."}</p>
      <button class="pb" data-ph="enrolled">Enroll</button>`;
  } else {
    body = `<div class="seg2"><span class="on">Status</span><span>Help desk</span><span>About</span></div>
      <h2>This device is managed</h2><p class="m">Server: https://10.0.0.4:8443</p><p>Last check-in: Today 14:31</p>
      <div class="group">
        <div class="r"><span>Uninstall protection</span><span>${S.adminOn ? "On (Device Admin)" : "Off"}</span></div>
        <div class="r"><span>Leaving management</span><span>${S.require ? "Needs a code from IT" : "Allowed"}</span></div>
      </div>
      ${S.adminOn ? `<p class="m">Turning this off in Settings is reported to IT.</p>` : `<button class="pb" data-ph="admin">Turn on uninstall protection</button><p class="m">Keeps this app from being uninstalled by accident or by someone else while the device is managed. Your IT team may ask you to turn it on.</p>`}
      <button class="pb">Check in now</button>
      <button class="pb d" data-ph="leave">Leave management</button>`;
  }
  let dlg = "";
  if (S.adminPrompt) {
    dlg = `<div class="adlg"><div><h4>Activate device admin app?</h4><p><b>OpenDirectory Agent</b></p><p>Keeps the OpenDirectory Agent from being uninstalled while this device is managed. Your IT team is told if it's turned off.</p><p class="m">This is Android's own screen; the agent opens it.</p><div class="acts"><button data-ph="admin-no">Cancel</button><button data-ph="admin-yes">Activate</button></div></div></div>`;
  } else if (S.leave === "confirm") {
    dlg = `<div class="adlg"><div><h4>Leave management?</h4><p>This device stops reporting to your organization. IT is told that you left.</p><div class="acts"><button data-ph="cancel">Cancel</button><button data-ph="leave-go">Leave</button></div></div></div>`;
  } else if (S.leave === "code" || S.leave === "wrong") {
    dlg = `<div class="adlg"><div><h4>Unenroll code</h4><p>Your organization requires a code from IT to leave management. Ask IT for this device's code.</p><input id="pcode" placeholder="XXXX-XXXX-XXXX" value="${h(S.typed)}" autocomplete="off">${S.leave === "wrong" ? `<p class="err">That code is wrong or expired. IT can generate a new one. This attempt was reported.</p>` : ""}<div class="acts"><button data-ph="cancel">Cancel</button><button data-ph="code-go">Leave</button></div></div></div>`;
  } else if (S.leave === "done") {
    body = `<h2>OpenDirectory Agent</h2><p>This device left management. ${S.adminOn ? "Uninstall protection was turned off; you can uninstall the app now." : "You can uninstall the app now."}</p><button class="pb" data-ph="reset">Start over (mockup)</button>`;
  }
  return `<div class="phone"><div class="screen">${body}${dlg}</div></div>`;
}

function android() {
  return shell("", `
    <div><h1>Android agent</h1><p class="sub">The agent's Status screen gains Uninstall protection, and Leave management asks for a code when the policy requires one.</p></div>
    <div class="phonewrap">${phone()}
      <div class="notes">
        <h3>Try it</h3>
        <p>Tick <b>Require unenroll code</b> in the toolbar, then tap Leave management. The code that works here is <span class="ev">7KQM-2XPA-9DWE</span>; anything else shows the wrong-code message.</p>
        <p>Show the enrollment screen: <button class="btn" data-ph="enroll">Enrollment</button> <button class="btn" data-ph="enrolled">Status</button></p>
        <h3>Behind the screen (built)</h3>
        <p>Leaving reports <span class="ev">endpoint.unenroll</span> first; refused attempts are <span class="ev">endpoint.tamper</span>. When the phone is offline, the code is checked against a hash the agent got at its last check-in.</p>
        <p>Company-owned phones can be set up as Device Owner (adb or QR provisioning). Then the app can't be uninstalled and factory reset is blocked in Settings; leaving with a code lifts both.</p>
      </div>
    </div>`);
}

function computer() {
  const req = S.require;
  return shell("", `
    <div><h1>Computer (command line)</h1><p class="sub">There's no new window on computers: the agent stays headless. This is what IT staff see in a terminal.</p></div>
    <div class="term">${req ? `<span class="p">$ sudo opendirectory-agent unenroll</span>
<span class="e">Error: The Management Server refused: Your organization requires an unenroll code to leave management. Ask IT for this device's code (Admin Center &gt; Endpoints &gt; this endpoint &gt; Generate unenroll code).</span>

<span class="p">$ sudo opendirectory-agent unenroll --code 7KQM-2XPA-9DWE --reason "Laptop returned to IT"</span>
Reported to https://10.0.0.4:8443: this endpoint left management.
This computer left management: service removed and local state deleted.` : `<span class="p">$ sudo opendirectory-agent unenroll --reason "Laptop returned to IT"</span>
Reported to https://10.0.0.4:8443: this endpoint left management.
This computer left management: service removed and local state deleted.`}

<span class="p">$ sudo opendirectory-agent status</span>
Enrolled:   yes (https://10.0.0.4:8443)
Unenroll:   ${req ? "needs an unenroll code from IT" : "no code required"}
Service:    active (headless, low priority)</div>
    <div class="callout info">Stopping the service (<span class="ev">systemctl stop</span>, Services.msc) is reported right away on Linux and Windows, and on macOS at the next start. A deleted or edited service definition is restored, and a disabled service is turned back on, each reported as a tamper event.</div>`);
}

// ------------------------------------------------------------ dialogs
function sheet() {
  if (!S.code) return "";
  return `<div class="scrim" data-act="close"><div class="dialog" onclick="event.stopPropagation()">
    <h3>Unenroll code for ${h(S.code.host)}</h3>
    <p class="muted" style="margin:0">Give this to the person removing the agent. It works once, only on this endpoint, for 72 hours. It's shown only now; generating another replaces it.</p>
    <div class="bigcode">${S.code.code}</div>
    ${S.require ? "" : `<div class="callout warn">Codes aren't required right now. Turn on <b>Require an unenroll code</b> in Settings &gt; Endpoint protection for this to matter.</div>`}
    <p class="muted" style="margin:0">Recorded in the Audit Log as <span class="ev">endpoint.unenroll_code</span>.</p>
    <div class="row end"><button class="btn">Copy</button><button class="btn pri" data-act="close">Done</button></div>
  </div></div>`;
}

// ------------------------------------------------------------ render and events
const SCREENS = [["settings", "Settings"], ["endpoints", "Endpoints"], ["detail", "Endpoint"], ["audit", "Audit Log"], ["overview", "Overview"], ["android", "Android"], ["computer", "Computer"]];

function render() {
  document.documentElement.classList.toggle("dark", S.theme === "dark");
  $("#screens").innerHTML = SCREENS.map(([k, l]) => `<button data-go="${k}" class="${S.screen === k ? "on" : ""}">${l}</button>`).join("");
  $("#themes").innerHTML = ["light", "dark"].map((t) => `<button data-theme="${t}" class="${S.theme === t ? "on" : ""}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("");
  $("#require").checked = S.require;
  const view = { settings, endpoints, detail, audit, overview, android, computer }[S.screen] || settings;
  const keep = document.scrollingElement.scrollTop;
  $("#app").innerHTML = view();
  $("#sheet").innerHTML = sheet();
  document.scrollingElement.scrollTop = keep;
  const pc = $("#pcode");
  if (pc) { pc.focus(); pc.setSelectionRange(pc.value.length, pc.value.length); }
}

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-go],[data-theme],[data-sw],[data-act],[data-ep],[data-ph]");
  if (!t) { if (S.menu) set({ menu: false }); return; }
  const d = t.dataset;
  if (d.go) return set({ screen: d.go, menu: false });
  if (d.theme) return set({ theme: d.theme });
  if (d.ep) return set({ screen: "detail", sel: d.ep, menu: false });
  if (d.sw === "alerts") return set({ alerts: !S.alerts, saved: false });
  if (d.sw === "require") return set({ require: !S.require, saved: false });
  if (d.act === "save") return set({ saved: true });
  if (d.act === "menu") return set({ menu: !S.menu });
  if (d.act === "code") return set({ menu: false, code: { host: S.sel, code: "7KQM-2XPA-9DWE" } });
  if (d.act === "close") return set({ code: null });
  switch (d.ph) {
    case "admin": return set({ adminPrompt: true });
    case "admin-no": return set({ adminPrompt: false });
    case "admin-yes": return set({ adminPrompt: false, adminOn: true });
    case "leave": return set({ leave: "confirm", typed: "" });
    case "cancel": return set({ leave: null });
    case "leave-go": return set({ leave: S.require ? "code" : "done" });
    case "code-go": {
      const ok = S.typed.replace(/[^a-z0-9]/gi, "").toUpperCase() === "7KQM2XPA9DWE";
      return set({ leave: ok ? "done" : "wrong" });
    }
    case "reset": return set({ leave: null, adminOn: false, phone: "status" });
    case "enroll": return set({ phone: "enroll", leave: null });
    case "enrolled": return set({ phone: "status", leave: null });
  }
});

document.addEventListener("input", (ev) => {
  const t = ev.target;
  if (t.id === "pcode") { S.typed = t.value; return; }
  if (t.dataset.num) { S[t.dataset.num] = Number(t.value); S.saved = false; $("[data-act=save]").disabled = false; $(".row.end .muted").textContent = "Unsaved changes"; }
});

$("#require").addEventListener("change", (ev) => set({ require: ev.target.checked }));
// Deep links for review: ?screen=android&require=1&theme=dark
const q = new URLSearchParams(location.search);
if (q.get("screen")) S.screen = q.get("screen");
if (q.get("require")) S.require = q.get("require") === "1";
if (q.get("theme")) S.theme = q.get("theme");
if (q.get("code")) S.code = { host: S.sel, code: "7KQM-2XPA-9DWE" };
if (q.get("leave")) S.leave = q.get("leave");
render();
