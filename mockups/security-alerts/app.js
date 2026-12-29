// Security Alerts mockup. Plain JS, made-up data, nothing connects anywhere.
{
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<i data-lucide="${n}"></i>`;
  const RANK = { Critical: 4, High: 3, Medium: 2, Low: 1 };
  const TYPES = { traffic: "Suspicious traffic", signin: "Sign-ins", device: "Devices on the network", tamper: "Agent tampering" };
  const EPS = {
    "lt-avery": ["LT-AVERY-01", "Windows 11 Pro 25H2", "Sales", "app-window"], "build-02": ["build-02", "Debian 12", "Servers", "terminal"],
    "web-01": ["web-01", "Ubuntu 24.04 LTS", "Servers", "terminal"], "srv-files": ["SRV-FILES", "Windows Server 2022", "Servers", "app-window"],
    "kiosk": ["KIOSK-LOBBY", "Ubuntu 24.04 LTS", "Front desk", "terminal"], "lt-casey": ["LT-CASEY-03", "Windows 11 Home 25H2", "Sales", "app-window"],
  };
  // act: extra next steps this alert offers. proc = end the program, cap = packet capture, user = open the account.
  const ALERTS = [
    { id: 1, type: "traffic", sev: "Critical", ep: "lt-avery", when: "8 minutes ago", title: "Connected to an address on a threat list", sum: "updater32.exe reached 203.0.113.66, which is on a list of networks run by criminals.",
      facts: [["Program", "C:\\Users\\avery\\AppData\\Roaming\\updater32.exe"], ["Run by", "CONTOSO\\avery"], ["Address", "203.0.113.66, port 443"], ["Threat list", "Known malicious networks, updated today"]],
      ev: [["10:42:07", "First connection"], ["10:43 to 10:50", "8 more connections, one a minute"], ["10:50:11", "Latest connection, still open"]],
      ok: "Rarely harmless. A shared hosting address can end up on a list by mistake.", todo: ["End the program and see whether it starts again.", "Run a full antivirus scan on the endpoint.", "If Avery signed in to anything today, reset the password."], act: ["proc", "cap"] },
    { id: 2, type: "signin", sev: "Critical", ep: "web-01", when: "26 minutes ago", title: "Many failed SSH sign-ins, then one that worked", sum: "198.51.100.24 failed 212 times as deploy, then signed in.",
      facts: [["Account", "deploy (local account on web-01)"], ["From", "198.51.100.24"], ["Service", "SSH, port 22"]], ev: [["09:58:12", "First failed sign-in"], ["09:58 to 10:31", "212 failed sign-ins"], ["10:31:40", "Signed in with a password"]],
      ok: "Can be a person or script with an old saved password that someone then corrected.", todo: ["Ask whoever uses deploy whether this was them.", "If not, change its password and end its sessions.", "Turn off password sign-in for SSH with Group Policy."], act: ["cap"] },
    { id: 3, type: "traffic", sev: "High", ep: "build-02", when: "1 hour ago", title: "Scanning the local network", sum: "python3 tried port 445 on 241 addresses in 3 minutes.",
      facts: [["Program", "/usr/bin/python3 /tmp/s.py"], ["Run by", "ci"], ["Tried", "241 addresses in 10.20.10.0/24, port 445 (file sharing)"]], ev: [["09:47:03", "Started"], ["09:50:21", "Stopped, 6 addresses answered"]],
      ok: "Network inventory and monitoring tools do this on purpose.", todo: ["Check who started the script and why.", "If it's one of your tools, close this alert as expected."], act: ["proc", "cap"] },
    { id: 4, type: "device", sev: "High", where: "10.20.10.0/24", when: "2 hours ago", title: "Second DHCP server on the network", sum: "10.20.10.200 is handing out addresses alongside your DHCP server.",
      facts: [["Address", "10.20.10.200"], ["MAC address", "02:00:5e:10:00:c8"], ["Offers", "Gateway 10.20.10.200, DNS 10.20.10.200"], ["Seen by", "LT-AVERY-01, KIOSK-LOBBY"]], ev: [["08:51:30", "First offer seen by KIOSK-LOBBY"], ["09:12:04", "Offer seen by LT-AVERY-01"]],
      ok: "Often a home router plugged in with its LAN port.", todo: ["Find the device by its MAC address in your switch.", "Unplug it, or turn off DHCP on it."], act: [] },
    { id: 5, type: "traffic", sev: "Medium", ep: "kiosk", when: "3 hours ago", title: "Unusual DNS lookups", sum: "940 long, random-looking names under one domain in 10 minutes.",
      facts: [["Domain", "t.example.net"], ["Example", "mzxw6ytboi4dcmjq.t.example.net"], ["Seen by", "DNS server on this Management Server"]], ev: [["07:40 to 07:50", "940 lookups, normally about 30"]],
      ok: "Some antivirus and content delivery services use long names too.", todo: ["Find the program making the lookups.", "Data can be smuggled out this way, so treat an unknown program as suspect."], act: ["cap"] },
    { id: 6, type: "signin", sev: "Medium", where: "Admin Center", when: "5 hours ago", title: "One address tried 24 accounts", sum: "10.20.10.88 failed once or twice on each of 24 user names.",
      facts: [["From", "10.20.10.88"], ["Signing in to", "Admin Center"], ["Accounts", "admin, avery, casey, jsmith and 20 more"]], ev: [["05:44 to 05:52", "31 failed sign-ins, none worked"]],
      ok: "Unlikely to be harmless. People don't mistype 24 different names.", todo: ["Find the device at 10.20.10.88.", "Require two-factor sign-in for every Domain Admin."], act: [] },
    { id: 7, type: "device", sev: "Low", where: "10.20.10.143", when: "Yesterday 16:20", title: "New device on the network", sum: "A device that isn't enrolled got an address from your DHCP server.",
      facts: [["Name it gave", "android-7f3c"], ["Address", "10.20.10.143"], ["MAC address", "da:a1:19:42:7e:10 (private address)"]], ev: [["Yesterday 16:20", "First lease"]],
      ok: "Usually a visitor's or an employee's phone.", todo: ["If nobody knows it, block it in your access point or switch."], act: [] },
    { id: 8, type: "tamper", sev: "Medium", ep: "lt-casey", when: "Yesterday 14:02", title: "Agent service stopped", sum: "Someone stopped the Endpoint Agent. It was off for 47 minutes.",
      facts: [["Stopped by", "LT-CASEY-03\\casey"], ["Off for", "47 minutes"]], ev: [["Yesterday 14:02", "Service stopped"], ["Yesterday 14:49", "Service running again"]],
      ok: "Can happen during troubleshooting.", todo: ["Ask Casey what they were doing.", "Remove local admin rights if they aren't needed."], act: [] },
  ];
  // what, looks at, where the data comes from, limits, on
  const WATCH = [
    ["traffic", "Connections to addresses on a threat list", "Endpoint Agent", "7 of 8 endpoints", true], ["traffic", "Scanning the network", "Endpoint Agent", "7 of 8 endpoints", true],
    ["traffic", "New program listening for connections", "Endpoint Agent", "7 of 8 endpoints", true], ["traffic", "Unusual DNS lookups", "DNS server", "Endpoints that use this server for DNS", true],
    ["traffic", "Same address contacted at regular intervals", "Endpoint Agent", "Many false alarms, so off to start with", false],
    ["signin", "Repeated failed sign-ins to OpenDirectory", "Sign-in log", "Admin Center, LDAP and RADIUS", true], ["signin", "Repeated failed SSH, Remote Desktop and local sign-ins", "Endpoint Agent", "7 of 8 endpoints", true],
    ["device", "New device on the network", "DHCP server", "Networks where this server runs DHCP", true], ["device", "Second DHCP server, or the gateway changing identity", "Endpoint Agent", "Networks with at least one endpoint", true],
    ["tamper", "Agent stopped, disabled or removed", "Endpoint Agent", "All 8 endpoints", true],
  ].map(([type, name, src, cover, on]) => ({ type, name, src, cover, on }));
  const S = { page: "list", tab: "open", ep: null, q: "", sev: "", type: "", state: "normal", theme: "", dlg: null, notify: "High", lists: true,
    closed: [{ title: "Scanning the local network", where: "SRV-FILES", why: "Expected, won't alert again", by: "jsmith", at: "Monday 11:15" }, { title: "Connected to an address on a threat list", where: "DT-LAB-07", why: "Real, dealt with", by: "jsmith", at: "12 December 09:03" }] };
  const where = (a) => (a.ep ? EPS[a.ep][0] : a.where);
  const open = () => (S.state === "clear" ? [] : ALERTS.filter((a) => !a.done)).sort((a, b) => RANK[b.sev] - RANK[a.sev] || a.id - b.id);
  const sev = (s) => `<span class="sev ${s}">${s}</span>`;
  const toast = (m) => { const t = document.createElement("div"); t.className = "toast"; t.textContent = m; $("#toasts").append(t); setTimeout(() => t.remove(), 4200); };
  const radio = (name, val, cur, label, hint) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${val === cur ? "checked" : ""}><span>${label}${hint ? `<small>${hint}</small>` : ""}</span></label>`;
  const opts = (l, cur) => l.map(([v, t]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${t}</option>`).join("");

  /* ---- shell ---- */
  const NAV = [["", [["layout-dashboard", "Overview"]]], ["Directory", [["users", "Users"], ["users-round", "Security Groups"], ["folder-tree", "Organizational Units"]]], ["Endpoints", [["monitor", "Endpoints", "eps"], ["download", "Patch Management"], ["shield-alert", "Vulnerabilities"]]], ["Policy", [["shield-check", "Group Policy"]]], ["Monitoring", [["siren", "Security Alerts", "list"], ["network", "Topology Map"], ["scroll-text", "Audit Log"], ["copy-plus", "Replication & Failover"]]], ["Administration", [["globe", "Network Services"], ["settings", "Settings"]]]];
  function shell() {
    const n = S.state === "normal" ? open().filter((a) => RANK[a.sev] > 2).length : 0, on = S.page === "list" ? "list" : "eps";
    $("#side").innerHTML = `<div class="brand"><div class="logo">${ic("folder-tree")}</div><div><b>Contoso IT</b><span>corp.contoso.example</span></div></div>` + NAV.map(([h, l]) => `${h ? `<h6>${h}</h6>` : ""}${l.map(([i, t, r]) => `<a href="#" class="${r === on ? "on" : ""}" data-nav="${r || ""}" title="${t}">${ic(i)}<span>${t}</span>${r === "list" && n ? `<span class="n">${n}</span>` : ""}</a>`).join("")}`).join("");
    $("#bnav").innerHTML = [["layout-dashboard", "Overview"], ["monitor", "Endpoints", "eps"], ["siren", "Alerts", "list"], ["menu", "More"]].map(([i, t, r]) => `<a href="#" class="${r === on ? "on" : ""}" data-nav="${r || ""}">${ic(i)}${t}</a>`).join("");
  }
  const loading = () => `<div class="card">${[70, 90, 60, 80, 75].map((w) => `<div class="skel" style="width:${w}%"></div>`).join("")}</div>`;
  const error = () => `<div class="card empty">${ic("wifi-off")}<h3>Couldn't load security alerts</h3><p>The Management Server didn't answer. Check that it's running, then try again.</p><button class="btn" data-act="retry">Try again</button></div>`;
  const off = () => `<div class="card empty">${ic("siren")}<h3>Get told about suspicious activity</h3><p>OpenDirectory can watch network connections, sign-ins and new devices, and tell you when something needs a look.</p><ul><li>Each endpoint checks its own connections and reports only the ones that raise an alert. Normal browsing isn't sent or stored.</li><li>It sees which program talked to which address, never what was said.</li><li>Threat lists are downloaded to this server. No addresses or names are sent out.</li><li>It alerts you. It doesn't block anything on its own.</li></ul><button class="btn pri" data-act="turnon">Turn on</button></div>`;
  const stateView = () => ({ off, loading, error })[S.state];

  /* ---- all alerts ---- */
  function listPage() {
    const v = stateView();
    let h = `<div class="ph"><div><h1>Security Alerts</h1><p>Suspicious traffic, sign-ins and changes on your endpoints and network that someone should look at.</p></div>${v ? "" : `<div class="row"><button class="btn" data-act="settings">${ic("settings-2")}Settings…</button></div>`}</div>`;
    if (v) return h + v();
    h += `<div class="tabs" role="tablist">${[["open", `Open (${open().length})`], ["closed", "Closed"], ["watch", "What's watched"]].map(([k, l]) => `<button role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>`;
    return h + (S.tab === "open" ? `<div class="card">${openTable()}</div>` : S.tab === "closed" ? closedTable() : watchTable());
  }
  const row = (a, inEp) => `<tr class="click" data-alert="${a.id}" tabindex="0"><td class="sevc">${sev(a.sev)}</td><td class="main"><b>${esc(a.title)}</b><div class="muted small">${esc(a.sum)}</div></td>${inEp ? "" : `<td class="hide">${esc(where(a))}<div class="muted small">${TYPES[a.type]}</div></td>`}<td class="muted wide">${inEp ? "" : `<span class="ph-only">${esc(where(a))} · </span>`}${a.when}</td></tr>`;
  const head = (inEp) => `<thead><tr><th>Severity</th><th>What happened</th>${inEp ? "" : "<th>Where</th>"}<th>When</th></tr></thead>`;
  function openTable() {
    if (!open().length) return `<div class="empty">${ic("shield-check")}<h3>Nothing needs your attention</h3><p>See What's watched for what is covered and what can't be seen.</p></div>`;
    const q = S.q.toLowerCase(), l = open().filter((a) => (!q || [a.title, a.sum, where(a), ...a.facts.flat()].join(" ").toLowerCase().includes(q)) && (!S.sev || a.sev === S.sev) && (!S.type || a.type === S.type));
    return `<div class="tools"><label class="search">${ic("search")}<input id="q" value="${esc(S.q)}" placeholder="Search endpoint, address, program or user" aria-label="Search alerts"></label><select class="in" id="typef" aria-label="Type">${opts([["", "All types"], ...Object.entries(TYPES)], S.type)}</select><select class="in" id="sevf" aria-label="Severity">${opts([["", "All severities"], ...Object.keys(RANK).map((k) => [k, k])], S.sev)}</select></div>` +
      (l.length ? `<table>${head()}<tbody>${l.map((a) => row(a)).join("")}</tbody></table>` : `<div class="empty"><h3>Nothing matches</h3><p>Change the search or filters.</p><button class="btn" data-act="clearf">Clear filters</button></div>`);
  }
  const closedTable = () => `<div class="card"><table><thead><tr><th>Closed</th><th>Alert</th><th>Reason</th><th>By</th></tr></thead><tbody>${S.closed.map((c) => `<tr class="plain"><td class="muted wide">${c.at}</td><td class="main"><b>${esc(c.title)}</b><div class="muted small">${esc(c.where)}</div></td><td class="wide">${c.why}${c.why.includes("won't alert") ? ` <button class="btn ghost" data-act="again">Alert again</button>` : ""}</td><td class="muted hide">${c.by}</td></tr>`).join("")}</tbody></table></div>`;
  const watchTable = () => `<div class="card"><table><thead><tr><th>Watches for</th><th>Seen by</th><th>Covers</th><th class="act">On</th></tr></thead><tbody>${WATCH.map((w, i) => `<tr class="plain"><td class="main"><b>${w.name}</b><div class="muted small">${TYPES[w.type]}</div></td><td class="hide">${w.src}</td><td class="muted wide">${w.cover}</td><td class="act"><button class="sw" type="button" role="switch" aria-checked="${w.on}" aria-label="${w.name}" data-w="${i}"><i></i><span></span></button></td></tr>`).join("")}</tbody></table></div>
    <div class="card cant"><h3 style="margin-bottom:8px">What this can't see</h3><ul class="tick">${["What's inside encrypted traffic, such as web pages and messages. Only the address, port, program and time.", "Traffic of devices without the Endpoint Agent, such as printers and visitors' phones. Only that they joined.", "Lookups by programs that use their own encrypted DNS.", "Connections made by apps on Android phones."].map((t) => `<li>${ic("eye-off")}<span>${t}</span></li>`).join("")}</ul><p class="small" style="margin:10px 0 0">This doesn't replace antivirus. No alerts doesn't prove that nothing is wrong.</p></div>`;

  /* ---- one endpoint ---- */
  function epPage() {
    const [name, sys, ou, icon] = EPS[S.ep], l = open().filter((a) => a.ep === S.ep), v = stateView();
    const h = `<button class="btn ghost" data-nav="list">${ic("arrow-left")}Security Alerts</button><div class="eph"><div class="ico">${ic(icon)}</div><div><h1 style="font-size:22px">${name}<span class="dot"></span></h1><p class="muted">${sys} · ${ou}</p></div></div><div class="tabs">${["Overview", "Policy & compliance", "Vulnerabilities", "Security Alerts", "Manage", "Remote scripts"].map((t) => `<button class="${t === "Security Alerts" ? "on" : ""}" data-act="${t === "Security Alerts" ? "" : "other"}">${t}${t === "Security Alerts" && l.length && !v ? ` (${l.length})` : ""}</button>`).join("")}</div>`;
    return h + (v ? v() : `<div class="card">${l.length ? `<table>${head(true)}<tbody>${l.map((a) => row(a, true)).join("")}</tbody></table>` : `<div class="empty">${ic("shield-check")}<h3>No open alerts for ${name}</h3></div>`}</div>`);
  }

  /* ---- dialogs ---- */
  function sheet() {
    const d = S.dlg; if (!d) { $("#layer").innerHTML = ""; return; }
    let t, sub, b, f; const a = d.id && ALERTS.find((x) => x.id === d.id);
    if (d.k === "alert") {
      t = a.title; sub = `${where(a)} · ${a.when}`;
      const steps = [a.act.includes("proc") ? `<button class="btn" data-act="proc">${ic("octagon-x")}End the program…</button>` : "", a.act.includes("cap") ? `<button class="btn" data-act="cap">${ic("activity")}Start packet capture…</button>` : "", a.ep ? `<button class="btn" data-ep="${a.ep}">${ic("monitor")}Open ${where(a)}</button>` : ""].join("");
      b = `<div class="row">${sev(a.sev)}<span class="muted">${TYPES[a.type]}</span></div><p style="margin-top:10px">${esc(a.sum)}</p><dl>${a.facts.map(([k, v]) => `<dt>${k}</dt><dd class="${/Program|MAC|Example/.test(k) ? "mono" : ""}">${esc(v)}</dd>`).join("")}</dl><h3>Timeline</h3><div class="ev">${a.ev.map(([w, x]) => `<div><time>${w}</time><span>${esc(x)}</span></div>`).join("")}</div><h3>What to do</h3><ul class="tick">${a.todo.map((x) => `<li>${ic("chevron-right")}<span>${esc(x)}</span></li>`).join("")}</ul><h3>Could it be harmless?</h3><p>${esc(a.ok)}</p>${steps ? `<h3>Look closer</h3><div class="next">${steps}</div>` : ""}`;
      f = `<button class="btn" data-act="close">Done</button><button class="btn pri" data-act="toclose">Close alert…</button>`;
    } else if (d.k === "close") {
      t = "Close alert"; sub = `${a.title} · ${where(a)}`;
      b = `<fieldset><legend>What was it?</legend>${radio("why", "Real, dealt with", d.why, "Real, and dealt with")}${radio("why", "False alarm", d.why, "False alarm", "You're told again if it happens again.")}${radio("why", "Expected, won't alert again", d.why, "Expected here", `Don't alert again for the same thing on ${esc(where(a))}. You can undo this in Closed.`)}</fieldset><label><b style="font-weight:600">Note (optional)</b><textarea class="in" id="note" style="margin-top:6px"></textarea></label><p class="muted small" style="margin-top:8px">Saved in the Audit Log with your name.</p>`;
      f = `<button class="btn" data-act="back">Back</button><button class="btn pri" data-act="doclose">Close alert</button>`;
    } else {
      t = "Security Alerts settings"; sub = "For all endpoints.";
      b = `<fieldset><legend>Send to Slack, Teams or a webhook</legend>${radio("notify", "Critical", S.notify, "Critical only")}${radio("notify", "High", S.notify, "High and above")}${radio("notify", "All", S.notify, "Everything")}${radio("notify", "None", S.notify, "Nothing", "Alerts still show here and on the Overview.")}<button class="btn ghost" data-act="other">Set up where they go in Cloud &amp; Alerts</button></fieldset>
        <fieldset><legend>Threat lists</legend><button class="sw" type="button" role="switch" aria-checked="${S.lists}" data-act="lists"><i></i><span>Download lists of known malicious addresses every day<small class="muted" style="display:block">Without them, connections to known malicious addresses aren't noticed.</small></span></button></fieldset>
        <fieldset style="margin:0"><legend>Security Alerts</legend><button class="btn" data-act="turnoff">Turn off for all endpoints</button></fieldset>`;
      f = `<button class="btn pri" data-act="close">Done</button>`;
    }
    const top = ($("#layer .b") || {}).scrollTop || 0;
    $("#layer").innerHTML = `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(t)}"><header><h2>${esc(t)}</h2><p>${esc(sub)}</p></header><div class="b">${b}</div><footer>${f}</footer></div></div>`;
    $("#layer .b").scrollTop = d.keep ? top : 0; d.keep = true;
  }
  let shown = "";
  function render() {
    const dark = S.theme ? S.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", dark);
    const m = $("#main"), key = S.page + S.ep, top = key === shown ? m.scrollTop : 0, f = document.activeElement?.id === "q" ? $("#q").selectionStart : null;
    shell(); m.innerHTML = `<div class="page">${S.page === "list" ? listPage() : epPage()}</div>`; sheet();
    if (window.lucide) window.lucide.createIcons({ attrs: { class: "i" } });
    m.scrollTop = top; shown = key;
    if (f !== null && $("#q")) { $("#q").focus(); $("#q").setSelectionRange(f, f); }
  }
  document.addEventListener("click", (ev) => {
    const g = (s) => ev.target.closest(s); let x;
    if (g("a")) ev.preventDefault();
    if ((x = g("[data-nav]"))) { if (x.dataset.nav === "list") { S.page = "list"; S.dlg = null; } else if (x.dataset.nav === "eps") { S.page = "ep"; S.ep = S.ep || "lt-avery"; S.dlg = null; } else return toast("This page isn't part of this mockup."); }
    else if ((x = g("[data-ep]"))) { S.page = "ep"; S.ep = x.dataset.ep; S.dlg = null; }
    else if ((x = g("[data-tab]"))) S.tab = x.dataset.tab;
    else if ((x = g("[data-w]"))) WATCH[x.dataset.w].on = !WATCH[x.dataset.w].on;
    else if ((x = g("[data-alert]"))) S.dlg = { k: "alert", id: +x.dataset.alert };
    else if ((x = g("[data-act]"))) {
      const a = x.dataset.act;
      if (a === "close") { if (x.classList.contains("scrim") && ev.target !== x) return; S.dlg = null; }
      else if (a === "settings") S.dlg = { k: "settings" };
      else if (a === "toclose") S.dlg = { k: "close", id: S.dlg.id, why: "Real, dealt with" };
      else if (a === "back") S.dlg = { k: "alert", id: S.dlg.id };
      else if (a === "doclose") { const al = ALERTS.find((y) => y.id === S.dlg.id); al.done = true; S.closed.unshift({ title: al.title, where: where(al), why: S.dlg.why, by: "you", at: "Just now" }); S.dlg = null; toast("Alert closed"); }
      else if (a === "again") { S.closed[[...document.querySelectorAll("tbody tr")].indexOf(x.closest("tr"))].why = "Expected"; toast("You're told again if it happens again."); }
      else if (a === "lists") S.lists = !S.lists;
      else if (a === "turnoff") { S.state = "off"; S.dlg = null; } else if (a === "turnon" || a === "retry") S.state = "normal";
      else if (a === "clearf") S.q = S.sev = S.type = "";
      else if (a === "proc") return toast("Asks first, then ends the program, as in Manage › Processes.");
      else if (a === "cap") return toast("Opens New packet capture with this endpoint and address filled in.");
      else if (a === "other") return toast("This isn't part of this mockup.");
      else return;
      $("#states").value = S.state;
    } else return;
    render();
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.id === "states") { S.state = t.value; S.dlg = null; } else if (t.id === "themes") S.theme = t.value; else if (t.id === "sevf") S.sev = t.value; else if (t.id === "typef") S.type = t.value;
    else if (t.name === "why") { S.dlg.why = t.value; return; } else if (t.name === "notify") { S.notify = t.value; return; } else return;
    render();
  });
  document.addEventListener("input", (ev) => { if (ev.target.id === "q") { S.q = ev.target.value; render(); } });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && S.dlg) { S.dlg = null; render(); } if (ev.key === "Enter" && ev.target.matches("tr")) ev.target.click(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
  render();
}
