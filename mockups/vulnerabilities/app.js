// Vulnerability management mockup. Plain JS, made-up data, nothing connects anywhere.
{
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<i data-lucide="${n}"></i>`;
  const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith("y") ? w.slice(0, -1) + "ies" : w + (w.endsWith("x") ? "es" : "s")}`;
  const OS = { windows: "app-window", macos: "laptop", linux: "terminal" };
  const RANK = { Critical: 4, High: 3, Medium: 2, Low: 1 };

  const EPS = [
    { id: "lt-avery", name: "LT-AVERY-01", os: "windows", sys: "Windows 11 Pro 25H2", ou: "Sales", online: true, scan: "12 minutes ago" },
    { id: "dt-lab", name: "DT-LAB-07", os: "windows", sys: "Windows 11 Pro 24H2", ou: "Engineering", online: true, scan: "9 minutes ago" },
    { id: "srv-files", name: "SRV-FILES", os: "windows", sys: "Windows Server 2022", ou: "Servers", online: true, scan: "20 minutes ago" },
    { id: "web-01", name: "web-01", os: "linux", sys: "Ubuntu 24.04 LTS", ou: "Servers", online: true, scan: "4 minutes ago" },
    { id: "build-02", name: "build-02", os: "linux", sys: "Debian 12", ou: "Servers", online: true, scan: "31 minutes ago" },
    { id: "mb-riley", name: "MB-RILEY", os: "macos", sys: "macOS 27.2", ou: "Design", online: true, scan: "1 hour ago" },
    { id: "lt-casey", name: "LT-CASEY-03", os: "windows", sys: "Windows 11 Home 25H2", ou: "Sales", online: false, scan: "3 days ago" },
    { id: "kiosk", name: "KIOSK-LOBBY", os: "linux", sys: "Ubuntu 24.04 LTS", ou: "Front desk", online: true, scan: "16 minutes ago" },
  ];
  // fix: how it gets fixed. null = the vendor hasn't released a fix.
  const CVES = [
    { id: "CVE-2026-90011", sev: "Critical", score: 9.8, kev: true, app: "Firefox", title: "Memory corruption lets a web page run code", from: "146.0", to: "146.0.1", fix: "winget", reboot: false, on: ["lt-avery", "dt-lab", "lt-casey"] },
    { id: "CVE-2026-90027", sev: "Critical", score: 9.1, kev: false, app: "openssl", title: "Crafted certificate can crash or take over a TLS service", from: "3.0.13-0ubuntu3.6", to: "3.0.13-0ubuntu3.7", fix: "apt", reboot: false, on: ["web-01", "kiosk"] },
    { id: "CVE-2026-90034", sev: "High", score: 8.8, kev: true, app: "Windows", title: "Kernel flaw gives a signed-in user SYSTEM rights", from: "26200.9445", to: "26200.10248 (KB5135566)", fix: "Windows Update", reboot: true, on: ["lt-avery", "lt-casey", "dt-lab"] },
    { id: "CVE-2026-90035", sev: "High", score: 7.8, kev: false, app: "Windows", title: "Print Spooler elevation of privilege", from: "20348.4405", to: "20348.4529 (KB5135571)", fix: "Windows Update", reboot: true, on: ["srv-files"] },
    { id: "CVE-2026-90042", sev: "High", score: 8.1, kev: false, app: "linux", title: "Use-after-free in the network stack", from: "6.8.0-88.89", to: "6.8.0-90.91", fix: "apt", reboot: true, on: ["web-01", "kiosk"] },
    { id: "CVE-2026-90050", sev: "High", score: 7.5, kev: false, app: "macOS", title: "A malicious image can run code", from: "27.2", to: "27.3.1", fix: "Software Update", reboot: true, on: ["mb-riley"] },
    { id: "CVE-2026-90063", sev: "Medium", score: 6.5, kev: false, app: "curl", title: "Credentials can leak on a redirect", from: "7.88.1-10+deb12u12", to: "7.88.1-10+deb12u14", fix: "apt", reboot: false, on: ["build-02"] },
    { id: "CVE-2026-90071", sev: "Medium", score: 5.5, kev: false, app: "7-Zip", title: "Opening a crafted archive can overwrite files", from: "25.01", to: "26.00", fix: "winget", reboot: false, on: ["lt-avery", "srv-files", "dt-lab"] },
    { id: "CVE-2026-90088", sev: "Medium", score: 5.3, kev: false, app: "ghostscript", title: "Sandbox can be bypassed by a crafted PDF", from: "10.0.0", to: null, fix: null, reboot: false, on: ["build-02", "web-01"] },
    { id: "CVE-2026-90090", sev: "Low", score: 3.1, kev: false, app: "tar", title: "Extracting an archive can follow a symlink", from: "1.35", to: null, fix: null, reboot: false, on: ["web-01", "kiosk", "build-02"] },
  ];
  const S = {
    page: "list", tab: "cves", ep: null, q: "", sev: "", quick: "", state: "normal", sel: new Set(), dlg: null, jobs: {},
    open: new Set(CVES.flatMap((c) => c.on.map((e) => c.id + "|" + e))),
    fixed: [{ cve: "CVE-2026-88120", app: "Google Chrome", ep: "LT-AVERY-01", by: "Automatic fixing", at: "Yesterday 22:14" }, { cve: "CVE-2026-88007", app: "sudo", ep: "web-01", by: "jsmith", at: "Tuesday 09:40" }, { cve: "CVE-2026-87914", app: "Windows", ep: "SRV-FILES", by: "Automatic fixing", at: "Sunday 22:31" }],
    auto: { on: false, sev: "High", kev: true, scope: "all", ous: ["Sales"], days: "every", from: "22:00", to: "05:00", wait: "0", reboot: "window" },
    epAuto: {},
  };
  const has = (c, e) => S.open.has(c.id + "|" + e.id);
  const epsOf = (c) => EPS.filter((e) => has(c, e));
  const cvesOf = (e) => CVES.filter((c) => has(c, e)).sort((a, b) => b.kev - a.kev || b.score - a.score);
  const live = () => CVES.filter((c) => epsOf(c).length);
  const ep = (id) => EPS.find((e) => e.id === id);
  const sev = (s) => `<span class="sev ${s}">${s}</span>`;
  const kev = (c) => (c.kev ? `<div class="bad small">Being exploited now</div>` : "");
  const sw = (key, on, label, hint) => `<button class="sw" type="button" role="switch" aria-checked="${on}" data-sw="${key}"><i></i><span>${label}${hint ? `<small class="muted" style="display:block">${hint}</small>` : ""}</span></button>`;
  const radio = (name, val, cur, label, hint) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${val === cur ? "checked" : ""}><span>${label}${hint ? `<small>${hint}</small>` : ""}</span></label>`;
  const autoText = () => { const a = S.auto; return `${a.sev === "All" ? "Everything with a fix" : a.sev === "Critical" ? "Critical" : `${a.sev} and above`}${a.kev && a.sev !== "All" ? ", plus anything being exploited" : ""} · ${a.scope === "all" ? "all endpoints" : a.ous.join(", ") || "no endpoints chosen"} · ${{ every: "every day", weekend: "weekends", week: "weekdays" }[a.days]} ${a.from} to ${a.to}`; };
  const toast = (m) => { const t = document.createElement("div"); t.className = "toast"; t.textContent = m; $("#toasts").append(t); setTimeout(() => t.remove(), 4200); };

  /* ---- shell ---- */
  const NAV = [["Endpoints", [["monitor", "Endpoints", "eps"], ["circle-plus", "Enrollment"], ["terminal", "Script Library"], ["download", "Patch Management"], ["shield-alert", "Vulnerabilities", "list"]]], ["Directory", [["users", "Users"], ["users-round", "Security Groups"], ["folder-tree", "Organizational Units"]]], ["Policy", [["shield-check", "Group Policy"]]], ["Monitoring", [["scroll-text", "Audit Log"]]]];
  function shell() {
    const crit = S.state === "normal" ? live().filter((c) => c.sev === "Critical").length : 0, on = S.page === "list" ? "list" : "eps";
    $("#side").innerHTML = `<div class="brand"><div class="logo">${ic("folder-tree")}</div><div><b>Contoso IT</b><span>corp.contoso.example</span></div></div>` + NAV.map(([h, l]) => `<h6>${h}</h6>${l.map(([i, n, r]) => `<a href="#" class="${r === on ? "on" : ""}" data-nav="${r || ""}" title="${n}">${ic(i)}<span>${n}</span>${r === "list" && crit ? `<span class="n">${crit}</span>` : ""}</a>`).join("")}`).join("");
    $("#bnav").innerHTML = [["layout-dashboard", "Overview"], ["monitor", "Endpoints", "eps"], ["shield-alert", "Vulnerabilities", "list"], ["menu", "More"]].map(([i, n, r]) => `<a href="#" class="${r === on ? "on" : ""}" data-nav="${r || ""}">${ic(i)}${n}</a>`).join("");
  }
  const loading = () => `<div class="card">${[70, 90, 60, 80, 75].map((w) => `<div class="skel" style="width:${w}%"></div>`).join("")}</div>`;
  const error = () => `<div class="card empty">${ic("wifi-off")}<h3>Couldn't load vulnerabilities</h3><p>The Management Server didn't answer. Check that it's running, then try again.</p><button class="btn" data-act="retry">Try again</button></div>`;
  const offCard = () => `<div class="card empty">${ic("shield-alert")}<h3>Find known vulnerabilities on your endpoints</h3><p>The Management Server compares each endpoint's operating system and installed apps with public vulnerability databases, then shows what to update.</p><ul><li>It looks up app and package names with their versions at OSV and NVD, and downloads lists from Microsoft, Apple and CISA.</li><li>Endpoint names, users and addresses are never sent.</li><li>Nothing is installed until you choose Fix or turn on automatic fixing.</li></ul><button class="btn pri" data-act="turnon">Turn on scanning</button></div>`;

  /* ---- all endpoints ---- */
  function listPage() {
    const head = (acts) => `<div class="ph"><div><h1>Vulnerabilities</h1><p>Known security problems (CVEs) in the operating systems and apps on your endpoints, and the updates that fix them.</p></div><div class="row">${acts}</div></div>`;
    if (S.state === "off") return head("") + offCard();
    if (S.state === "loading") return head("") + loading();
    if (S.state === "error") return head("") + error();
    const L = live(), fixable = [...S.open].filter((k) => CVES.find((c) => c.id === k.split("|")[0]).fix).length;
    const acts = `<button class="btn" data-act="scan">${ic("refresh-cw")}Scan now</button><button class="btn pri" data-act="fixall" ${fixable ? "" : "disabled"}>${ic("wrench")}Fix all…</button>`;
    const tile = (k, n, l, cls) => `<button data-quick="${k}" class="${S.quick === k ? "on" : ""}" aria-pressed="${S.quick === k}"><b class="${n ? cls : ""}">${n}</b><span class="muted">${l}</span></button>`;
    const affected = EPS.filter((e) => cvesOf(e).length).length;
    let h = head(acts) + `<div class="card sum">${tile("kev", L.filter((c) => c.kev).length, "Being exploited now", "bad")}${tile("crit", L.filter((c) => c.sev === "Critical").length, "Critical", "bad")}${tile("fix", L.filter((c) => c.fix).length, "Have a fix", "")}${tile("eps", `${affected} of ${EPS.length}`, "Endpoints affected", "")}</div>`;
    h += `<div class="card auto">${ic("calendar-clock")}<div><b>Automatic fixing is ${S.auto.on ? "on" : "off"}</b><div class="muted small">${S.auto.on ? esc(autoText()) : "Vulnerabilities stay until someone chooses Fix."}</div></div><button class="btn" data-act="auto">${S.auto.on ? "Change…" : "Set up…"}</button></div>`;
    h += `<div class="tabs" role="tablist">${[["cves", "By vulnerability"], ["eps", "By endpoint"], ["fixed", "Fixed"]].map(([k, l]) => `<button role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>`;
    return h + `<div class="card" id="tbl">${S.tab === "cves" ? cveTable() : S.tab === "eps" ? epTable() : fixedTable()}</div>`;
  }
  const tools = (ph) => `<div class="tools"><label class="search">${ic("search")}<input id="q" value="${esc(S.q)}" placeholder="${ph}" aria-label="${ph}"></label>${S.tab === "cves" ? `<select class="in" id="sevf" aria-label="Severity">${[["", "All severities"], ["Critical", "Critical"], ["High", "High"], ["Medium", "Medium"], ["Low", "Low"]].map(([v, l]) => `<option value="${v}" ${S.sev === v ? "selected" : ""}>${l}</option>`).join("")}</select>` : ""}<button class="btn" data-act="csv">${ic("download")}Export CSV</button></div>`;
  const clear = (t) => `<div class="empty">${ic("shield-check")}<h3>${t}</h3><p>Every endpoint was compared with today's vulnerability lists. The next scan runs on its own within 6 hours.</p></div>`;
  function cveTable() {
    if (!live().length) return clear("No known vulnerabilities");
    const q = S.q.toLowerCase();
    const rows = live().filter((c) => (!q || [c.id, c.app, c.title, ...epsOf(c).map((e) => e.name)].join(" ").toLowerCase().includes(q)) && (!S.sev || c.sev === S.sev) && (S.quick !== "kev" || c.kev) && (S.quick !== "crit" || c.sev === "Critical") && (S.quick !== "fix" || c.fix)).sort((a, b) => b.kev - a.kev || b.score - a.score);
    return tools("Search CVE, app or endpoint") + (rows.length ? `<table><thead><tr><th>Severity</th><th>Vulnerability</th><th>App</th><th>Endpoints</th><th class="act"></th></tr></thead><tbody>${rows.map((c) => `<tr class="click" data-cve="${c.id}" tabindex="0"><td>${sev(c.sev)}</td><td class="main"><b>${esc(c.title)}</b><div class="muted small">${c.id} · CVSS ${c.score}</div>${kev(c)}</td><td class="hide">${esc(c.app)}<div class="muted small">${c.fix ? `Update to ${esc(c.to)}` : "No fix released yet"}</div></td><td class="hide">${epsOf(c).length}</td><td class="act wide">${busyCve(c) || (c.fix ? `<button class="btn" data-fixcve="${c.id}">Fix on ${plural(epsOf(c).length, "endpoint")}…</button>` : `<span class="muted small">Waiting for a fix</span>`)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty"><h3>Nothing matches</h3><p>Change the search or filters.</p><button class="btn" data-act="clearf">Clear filters</button></div>`) + `<div class="foot"><span>${rows.length} of ${plural(live().length, "vulnerability")}</span><span>Lists updated today at 14:05</span></div>`;
  }
  const busyCve = (c) => { const n = epsOf(c).filter((e) => S.jobs[e.id] && S.jobs[e.id].ids.has(c.id)).length; return n ? `<span class="muted small">Fixing on ${plural(n, "endpoint")}…</span>` : ""; };
  function epTable() {
    if (!live().length) return clear("No known vulnerabilities");
    const q = S.q.toLowerCase();
    const rows = EPS.filter((e) => !q || (e.name + e.sys + e.ou).toLowerCase().includes(q)).sort((a, b) => (RANK[(cvesOf(b)[0] || {}).sev] || 0) - (RANK[(cvesOf(a)[0] || {}).sev] || 0) || cvesOf(b).length - cvesOf(a).length);
    return tools("Search endpoints") + `<table><thead><tr><th>Worst</th><th>Endpoint</th><th>Found</th><th>Last scan</th><th class="act"></th></tr></thead><tbody>${rows.map((e) => { const l = cvesOf(e), f = l.filter((c) => c.fix).length, worst = [...l].sort((a, b) => b.score - a.score)[0]; return `<tr class="click" data-ep="${e.id}" tabindex="0"><td>${worst ? sev(worst.sev) : `<span class="good small">Clear</span>`}</td><td class="main"><b>${e.name}</b><span class="dot ${e.online ? "" : "off"}" title="${e.online ? "Online" : "Offline"}"></span><div class="muted small">${e.sys} · ${e.ou}</div></td><td class="hide">${l.length}<div class="muted small">${f} with a fix</div></td><td class="hide muted">${e.scan}</td><td class="act wide">${S.jobs[e.id] ? progress(e) : f ? `<button class="btn" data-fixep="${e.id}">Fix ${f}…</button>` : ""}</td></tr>`; }).join("")}</tbody></table>`;
  }
  const fixedTable = () => tools("Search fixed vulnerabilities") + `<table><thead><tr><th>When</th><th>Vulnerability</th><th>Endpoint</th><th>Fixed by</th></tr></thead><tbody>${S.fixed.filter((f) => !S.q || Object.values(f).join(" ").toLowerCase().includes(S.q.toLowerCase())).map((f) => `<tr class="plain"><td class="muted wide">${f.at}</td><td class="main"><b>${f.cve}</b><div class="muted small">${esc(f.app)}</div></td><td>${f.ep}</td><td class="muted wide">${f.by}</td></tr>`).join("")}</tbody></table>`;
  const progress = (e) => { const j = S.jobs[e.id]; return j.queued ? `<span class="muted small">Waiting until it's online</span>` : `<div style="min-width:130px;text-align:left"><span class="muted small">${j.p < 80 ? "Installing updates" : "Scanning again"}</span><div class="bar"><i style="width:${j.p}%"></i></div></div>`; };

  /* ---- one endpoint ---- */
  function epPage() {
    const e = ep(S.ep), l = S.state === "clear" ? [] : cvesOf(e), fx = l.filter((c) => c.fix), mode = S.epAuto[e.id] || "follow";
    let h = `<button class="btn ghost" data-nav="${S.back || "list"}">${ic("arrow-left")}${S.back === "eps" ? "Endpoints" : "Vulnerabilities"}</button><div class="eph"><div class="ico">${ic(OS[e.os])}</div><div><h1 style="font-size:22px">${e.name}<span class="dot ${e.online ? "" : "off"}"></span></h1><p class="muted">${e.sys} · ${e.online ? "Online" : "Last seen 3 days ago"}</p></div></div>
      <div class="tabs">${["Overview", "Policy & compliance", "Vulnerabilities", "Manage", "Remote scripts"].map((t) => `<button class="${t === "Vulnerabilities" ? "on" : ""}" data-act="${t === "Vulnerabilities" ? "" : "other"}">${t}${t === "Vulnerabilities" && l.length ? ` (${l.length})` : ""}</button>`).join("")}</div>`;
    if (S.state === "off") return h + offCard(); if (S.state === "loading") return h + loading(); if (S.state === "error") return h + error();
    if (!e.online) h += `<div class="note w">${ic("clock")}<div>${e.name} is offline. A fix you start now waits and runs when it's back online.</div></div>`;
    const n = [...S.sel].length;
    h += `<div class="card"><header><div><h3>${l.length ? `${plural(l.length, "vulnerability")}, ${fx.length} with a fix` : "Nothing found"}</h3><p>Scanned ${S.scanned || e.scan}</p></div><div class="row"><button class="btn" data-act="scan1">Scan now</button>${S.jobs[e.id] ? progress(e) : fx.length ? `<button class="btn pri" data-act="fixsel">${n ? `Fix ${n} selected…` : `Fix all ${fx.length}…`}</button>` : ""}</div></header>`;
    h += l.length ? `<table><thead><tr><th style="width:34px"><input type="checkbox" data-act="selall" aria-label="Select all with a fix" ${n && n === fx.length ? "checked" : ""}></th><th>Vulnerability</th><th>Severity</th><th>Installed</th><th>Fixed in</th></tr></thead><tbody>${l.map((c) => `<tr class="click" data-cve="${c.id}" tabindex="0"><td><input type="checkbox" data-sel="${c.id}" aria-label="Select ${c.id}" ${c.fix ? "" : "disabled"} ${S.sel.has(c.id) ? "checked" : ""}></td><td><b>${esc(c.app)}: ${esc(c.title)}</b><div class="muted small">${c.id} · CVSS ${c.score}</div>${kev(c)}</td><td>${sev(c.sev)}</td><td class="mono hide">${esc(c.from)}</td><td class="mono fixed">${c.fix ? esc(c.to) : `<span class="muted">No fix released yet</span>`}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">${ic("shield-check")}<h3>No known vulnerabilities</h3><p>The operating system and apps on ${e.name} are up to date with today's lists.</p></div>`;
    h += `</div><div class="card"><header><div><h3>Automatic fixing for this endpoint</h3><p>${S.auto.on ? `Organization setting: ${esc(autoText())}` : "Off for the organization"}</p></div><button class="btn" data-act="auto">Organization setting…</button></header><div class="bd">${radio("epauto", "follow", mode, "Follow the organization setting")}${radio("epauto", "always", mode, "Always fix automatically", "Uses the same severity and maintenance window, even when the organization setting is off or leaves this endpoint out.")}${radio("epauto", "never", mode, "Never fix automatically", "For endpoints where updates need planning. You can still choose Fix.")}</div></div>`;
    return h;
  }

  /* ---- dialogs ---- */
  function sheet() {
    const d = S.dlg; if (!d) { $("#layer").innerHTML = ""; return; }
    let t = "", sub = "", b = "", f = `<button class="btn" data-act="close">Cancel</button>`;
    if (d.k === "cve") {
      const c = CVES.find((x) => x.id === d.id), l = epsOf(c);
      t = c.title; sub = `${c.id} · ${c.app}`;
      b = `<div class="row">${sev(c.sev)}<span>CVSS ${c.score} out of 10</span></div>${c.kev ? `<div class="note b">${ic("flame")}<div>Attackers are using this now, according to CISA's Known Exploited Vulnerabilities list. Fix it first.</div></div>` : ""}<dl><dt>Affects</dt><dd class="mono">${esc(c.app)} ${esc(c.from)}</dd><dt>Fixed in</dt><dd class="mono">${c.fix ? esc(c.to) : "No fix released yet"}</dd>${c.fix ? `<dt>How it's fixed</dt><dd>Update with ${c.fix}${c.reboot ? ", then restart" : ""}</dd>` : ""}<dt>Read more</dt><dd><a href="https://nvd.nist.gov/" style="color:var(--accent)">Full description at NVD</a></dd></dl><h3 style="margin-bottom:6px">${plural(l.length, "endpoint")} affected</h3><div class="eplist">${l.map((e) => `<div>${ic(OS[e.os])}<span>${e.name}${e.online ? "" : ` <span class="muted">offline</span>`}</span><button class="btn ghost" data-ep="${e.id}">Open</button></div>`).join("")}</div>${c.fix ? "" : `<div class="note w">${ic("info")}<div>The vendor hasn't released a fix. This is checked every day. Until then, consider removing the app where it isn't needed.</div></div>`}`;
      f = `<button class="btn" data-act="close">Close</button>${c.fix && l.length ? `<button class="btn pri" data-fixcve="${c.id}">Fix on ${plural(l.length, "endpoint")}…</button>` : ""}`;
    }
    if (d.k === "fix") {
      const w = work(d), off = w.eps.filter((e) => !ep(e.id).online);
      t = d.ep ? `Fix ${ep(d.ep).name}` : d.cve ? `Fix ${CVES.find((c) => c.id === d.cve).app} everywhere` : "Fix vulnerabilities on all endpoints";
      sub = "Installs the updates that fix what was found, then scans again to confirm.";
      if (!d.ep && !d.cve) b += `<fieldset><legend>What to fix</legend>${radio("fsev", "All", d.sev, "Everything with a fix")}${radio("fsev", "High", d.sev, "Critical and High")}${radio("fsev", "kev", d.sev, "Only what's being exploited now")}</fieldset>`;
      if (!d.ep) b += `<fieldset><legend>Endpoints</legend><div class="eplist">${w.all.map((e) => `<label><input type="checkbox" data-fep="${e.id}" ${d.skip.has(e.id) ? "" : "checked"}><span>${e.name}${e.online ? "" : ` <span class="muted">offline, fixed when it's back</span>`}</span><span class="muted" style="flex:none">${plural(e.n, "fix")}</span></label>`).join("") || `<div class="muted">Nothing to fix with this choice.</div>`}</div></fieldset>`;
      b += `<fieldset><legend>What will be updated</legend><div class="eplist">${w.apps.map(([a, v, n]) => `<div><span>${esc(a)}</span><span class="mono" style="flex:none;max-width:60%">${esc(v)}</span>${d.ep ? "" : `<span class="muted" style="flex:none">× ${n}</span>`}</div>`).join("") || `<div class="muted">Nothing</div>`}</div></fieldset>`;
      if (w.reboot) b += `<fieldset><legend>Restart</legend>${radio("frb", "no", d.rb, "Don't restart", `${plural(w.reboot, "endpoint")} won't be fully fixed until the next restart.`)}${radio("frb", "yes", d.rb, "Restart when an update needs it", "Signed-in people get a one-minute warning.")}</fieldset>`;
      if (w.nofix && !d.cve) b += `<div class="note">${ic("info")}<div>${plural(w.nofix, "vulnerability")} ${w.nofix === 1 ? "has" : "have"} no fix yet, so ${w.nofix === 1 ? "it stays" : "they stay"} on the list.</div></div>`;
      f += `<button class="btn pri" data-act="dofix" ${w.eps.length ? "" : "disabled"}>${w.eps.length ? `Fix ${plural(w.eps.length, "endpoint")}` : "Fix"}</button>`;
    }
    if (d.k === "auto") {
      const a = d.a; t = "Automatic fixing"; sub = "Installs the updates that fix reported vulnerabilities, without anyone choosing Fix.";
      b = sw("on", a.on, "<b>Fix vulnerabilities automatically</b>");
      if (a.on) b += `<div style="height:12px"></div><fieldset><legend>What to fix</legend>${radio("asev", "Critical", a.sev, "Critical only")}${radio("asev", "High", a.sev, "High and above")}${radio("asev", "All", a.sev, "Everything with a fix")}${a.sev !== "All" ? sw("kev", a.kev, "Also fix anything being exploited now, whatever its severity") : ""}</fieldset>
        <fieldset><legend>Which endpoints</legend>${radio("ascope", "all", a.scope, "All endpoints")}${radio("ascope", "ous", a.scope, "Only these")}${a.scope === "ous" ? `<div class="row" style="padding-left:25px">${a.ous.map((o) => `<span class="chip">${o}<button data-rmou="${o}" aria-label="Remove ${o}">×</button></span>`).join("")}<button class="btn" data-act="addou">${ic("plus")}Add OU or group</button></div>${a.pick ? `<div class="eplist" style="margin:8px 0 0 25px">${[...new Set(EPS.map((e) => e.ou))].map((o) => `<label><input type="checkbox" data-ou="${o}" ${a.ous.includes(o) ? "checked" : ""}><span>${o}</span></label>`).join("")}</div>` : ""}` : ""}</fieldset>
        <fieldset><legend>Maintenance window</legend><div class="row"><select class="in" data-a="days" aria-label="Days">${[["every", "Every day"], ["week", "Weekdays"], ["weekend", "Weekends"]].map(([v, l]) => `<option value="${v}" ${a.days === v ? "selected" : ""}>${l}</option>`).join("")}</select> from <input class="in" type="time" data-a="from" value="${a.from}" aria-label="From"> to <input class="in" type="time" data-a="to" value="${a.to}" aria-label="To"></div><p class="muted small" style="margin-top:5px">In the Management Server's time zone. An endpoint that's off then is fixed in the next window it's online for.</p></fieldset>
        <fieldset><legend>Wait before installing a new fix</legend><select class="in" data-a="wait" aria-label="Wait">${[["0", "Don't wait"], ["3", "3 days"], ["7", "7 days"]].map(([v, l]) => `<option value="${v}" ${a.wait === v ? "selected" : ""}>${l}</option>`).join("")}</select><p class="muted small" style="margin-top:5px">Waiting avoids bad updates. Vulnerabilities being exploited now never wait.</p></fieldset>
        <fieldset style="margin:0"><legend>Restart</legend>${radio("arb", "never", a.reboot, "Never restart automatically", "Fixes that need a restart finish at the next one.")}${radio("arb", "window", a.reboot, "Restart when needed, inside the window", "Signed-in people get a one-minute warning.")}</fieldset>`;
      f += `<button class="btn pri" data-act="saveauto">Save</button>`;
    }
    const top = ($("#layer .b") || {}).scrollTop || 0;
    $("#layer").innerHTML = `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(t)}"><header><h2>${esc(t)}</h2><p>${esc(sub)}</p></header><div class="b">${b}</div><footer>${f}</footer></div></div>`;
    $("#layer .b").scrollTop = top;
  }
  function work(d) {
    const match = (c) => c.fix && (!d.cve || c.id === d.cve) && (!d.ids || d.ids.has(c.id)) && (d.ep || d.cve || d.sev === "All" || (d.sev === "kev" ? c.kev : RANK[c.sev] >= 3));
    const all = EPS.filter((e) => (!d.ep || e.id === d.ep) && !S.jobs[e.id]).map((e) => ({ ...e, l: cvesOf(e).filter(match) })).filter((e) => e.l.length).map((e) => ({ ...e, n: e.l.length }));
    const eps = all.filter((e) => !d.skip.has(e.id)), apps = new Map();
    eps.forEach((e) => new Map(e.l.map((c) => [c.app + "|" + c.to, c])).forEach((c, k) => apps.set(k, [c.app, c.to, ((apps.get(k) || [])[2] || 0) + 1])));
    return { all, eps, apps: [...apps.values()], reboot: eps.filter((e) => e.l.some((c) => c.reboot)).length, nofix: live().filter((c) => !c.fix && (!d.ep || has(c, ep(d.ep)))).length };
  }
  function runFix(d) {
    const w = work(d);
    w.eps.forEach((e) => { S.jobs[e.id] = { p: 5, queued: !e.online, ids: new Set(e.l.map((c) => c.id)) }; });
    toast(`Fixing ${plural(w.eps.length, "endpoint")}. Progress also shows in the job history.`);
    const tick = setInterval(() => {
      let busy = false;
      w.eps.forEach((e) => { const j = S.jobs[e.id]; if (!j || j.queued) return; j.p += 9 + (e.name.length % 5); if (j.p < 100) { busy = true; return; } j.ids.forEach((id) => { S.open.delete(id + "|" + e.id); S.fixed.unshift({ cve: id, app: CVES.find((c) => c.id === id).app, ep: e.name, by: "jsmith", at: "Just now" }); }); delete S.jobs[e.id]; toast(`${e.name}: fixed ${j.ids.size}, confirmed by a new scan`); });
      render(); if (!busy) clearInterval(tick);
    }, 600);
  }

  function render() {
    const m = $("#main"), top = m.scrollTop, f = document.activeElement && document.activeElement.id, pos = f === "q" ? document.activeElement.selectionStart : 0;
    if (S.state === "clear" && S.open.size) { S.kept = S.open; S.open = new Set(); } else if (S.state !== "clear" && S.kept) { S.open = S.kept; S.kept = null; }
    document.documentElement.classList.toggle("dark", S.theme ? S.theme === "dark" : document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
    shell(); m.innerHTML = `<div class="page">${S.page === "ep" ? epPage() : S.page === "eps" ? `<div class="ph"><div><h1>Endpoints</h1><p>The existing list gains a Vulnerabilities column. Open an endpoint to see its tab.</p></div></div><div class="card">${epTable()}</div>` : listPage()}</div>`;
    sheet(); m.scrollTop = top; if (f === "q" && $("#q")) { $("#q").focus(); $("#q").setSelectionRange(pos, pos); }
    try { window.lucide && lucide.createIcons({ attrs: { class: "i" } }); } catch (e) { /* icons are optional */ }
  }
  const openEp = (id) => { S.back = S.page === "ep" ? S.back : S.page; S.page = "ep"; S.ep = id; S.sel.clear(); S.dlg = null; S.scanned = ""; $("#main").scrollTop = 0; };
  const fixDlg = (o) => { S.dlg = { k: "fix", sev: "All", rb: "no", skip: new Set(), ...o }; };

  document.addEventListener("click", (ev) => {
    const t = ev.target, g = (s) => t.closest(s); let x;
    if (g(".sheet") && !g("button, a, input, label")) return;
    if (t.matches("input[type=checkbox][data-sel]")) { S.sel.has(t.dataset.sel) ? S.sel.delete(t.dataset.sel) : S.sel.add(t.dataset.sel); render(); return; }
    if ((x = g("[data-nav]"))) { ev.preventDefault(); if (!x.dataset.nav) { toast("This page isn't part of this mockup."); return; } S.page = x.dataset.nav; S.dlg = null; S.q = ""; $("#main").scrollTop = 0; }
    else if ((x = g("[data-tab]"))) { S.tab = x.dataset.tab; S.q = ""; }
    else if ((x = g("[data-quick]"))) { const k = x.dataset.quick; if (k === "eps") { S.tab = "eps"; S.quick = ""; } else { S.quick = S.quick === k ? "" : k; S.tab = "cves"; } }
    else if ((x = g("[data-fixcve]"))) fixDlg({ cve: x.dataset.fixcve });
    else if ((x = g("[data-fixep]"))) fixDlg({ ep: x.dataset.fixep });
    else if ((x = g("[data-sw]"))) S.dlg.a[x.dataset.sw] = !S.dlg.a[x.dataset.sw];
    else if ((x = g("[data-rmou]"))) S.dlg.a.ous = S.dlg.a.ous.filter((o) => o !== x.dataset.rmou);
    else if ((x = g("[data-act]")) && !(x.classList.contains("scrim") && g(".sheet"))) {
      const a = x.dataset.act; if (!a) return;
      if (a === "close") S.dlg = null;
      if (a === "auto") S.dlg = { k: "auto", a: { ...S.auto, ous: [...S.auto.ous], on: true, pick: false } };
      if (a === "saveauto") { S.auto = S.dlg.a; S.dlg = null; toast(S.auto.on ? "Automatic fixing is on. Recorded in the Audit Log." : "Automatic fixing is off."); }
      if (a === "addou") S.dlg.a.pick = !S.dlg.a.pick;
      if (a === "fixall") fixDlg({});
      if (a === "fixsel") fixDlg({ ep: S.ep, ids: S.sel.size ? new Set(S.sel) : null });
      if (a === "dofix") { const d = S.dlg; S.dlg = null; S.sel.clear(); runFix(d); }
      if (a === "selall") { const f = cvesOf(ep(S.ep)).filter((c) => c.fix); S.sel = S.sel.size === f.length ? new Set() : new Set(f.map((c) => c.id)); }
      if (a === "scan") toast(`Scanning ${EPS.filter((e) => e.online).length} online endpoints. Results update as each one reports.`);
      if (a === "scan1") { S.scanned = "just now"; toast("Scan finished"); }
      if (a === "turnon" || a === "retry") { S.state = "normal"; $("#states").value = "normal"; if (a === "turnon") toast("Scanning is on. First results take a few minutes."); }
      if (a === "clearf") { S.q = S.sev = S.quick = ""; }
      if (a === "csv") toast("Downloads vulnerabilities.csv with the rows shown.");
      if (a === "other") toast("This tab isn't part of this mockup.");
    }
    else if ((x = g("button[data-ep], tr[data-ep]"))) openEp(x.dataset.ep);
    else if ((x = g("tr[data-cve]"))) S.dlg = { k: "cve", id: x.dataset.cve };
    else return;
    render();
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target, d = S.dlg;
    if (t.id === "states") S.state = t.value; else if (t.id === "themes") S.theme = t.value; else if (t.id === "sevf") S.sev = t.value;
    else if (t.name === "epauto") { S.epAuto[S.ep] = t.value; toast("Saved"); }
    else if (t.name === "fsev") d.sev = t.value; else if (t.name === "frb") d.rb = t.value;
    else if (t.name === "asev") d.a.sev = t.value; else if (t.name === "ascope") d.a.scope = t.value; else if (t.name === "arb") d.a.reboot = t.value;
    else if (t.dataset.fep) d.skip.has(t.dataset.fep) ? d.skip.delete(t.dataset.fep) : d.skip.add(t.dataset.fep);
    else if (t.dataset.ou) d.a.ous = t.checked ? [...d.a.ous, t.dataset.ou] : d.a.ous.filter((o) => o !== t.dataset.ou);
    else if (t.dataset.a) { d.a[t.dataset.a] = t.value; return; } else return;
    render();
  });
  document.addEventListener("input", (ev) => { if (ev.target.id === "q") { S.q = ev.target.value; render(); } });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && S.dlg) { S.dlg = null; render(); } if (ev.key === "Enter" && ev.target.matches("tr")) ev.target.click(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
  render();
}
