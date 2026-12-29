// Conditional Access mockup. Plain JS, made-up data, nothing connects anywhere.
{
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<i data-lucide="${n}"></i>`;
  // Access levels only ever take away: nobody gets more than their account already has.
  const LV = [
    ["Blocked", "Can't sign in to the Admin Center."],
    ["View only", "Look at endpoints, users and reports. Change nothing."],
    ["Help desk", "Also Help Desk chat and remote help that the user agrees to."],
    ["Endpoint admin", "Also manage one endpoint at a time and reset standard users' passwords."],
    ["Full access", "Everything the account is allowed to do."],
  ];
  const CAPS = [
    ["View endpoints, users and reports", 1], ["Help Desk chat", 2], ["Remote help, with the user's consent", 2], ["Updates, services and restarts", 3], ["Run a script on one endpoint", 3], ["Reset a standard user's password", 3],
    ["Run scripts on many endpoints", 4], ["Read LAPS passwords", 4], ["Accounts, groups and access policies", 4], ["Group Policy", 4], ["Server settings, backups and replicas", 4],
  ];
  const ACC = { jordan: ["Jordan Lee", "Domain Admin", 4], sam: ["Sam Ortiz", "Endpoint operator, Sales OU", 3], riley: ["Riley Novak", "Help Desk", 2] };
  // kind: ep = used to sign in from, srv = server signed in through, any = everything without a proven identity
  const MACH = {
    paw: { n: "ADMIN-PAW-01", d: "Windows 11 Pro, admin workstation", kind: "ep", i: "monitor", lv: 4, risk: "Low", why: ["Encrypted, up to date and compliant", "Only used for administration"], last: "Jordan, 12 minutes ago", ex: { riley: 0 } },
    lt: { n: "LT-JORDAN-02", d: "Windows 11 Pro, everyday laptop", kind: "ep", i: "laptop", lv: 3, risk: "Medium", why: ["2 security updates are overdue", "Used for email and browsing"], last: "Jordan, yesterday", ex: {} },
    sam: { n: "LT-SAM-01", d: "macOS 26, everyday laptop", kind: "ep", i: "laptop", lv: 2, risk: "Low", why: ["Encrypted, up to date and compliant"], last: "Sam, 1 hour ago", ex: { sam: 3 } },
    ph: { n: "Jordan's phone", d: "Android 16, linked device", kind: "ep", i: "smartphone", lv: 2, risk: "Low", why: ["Linked with a PIN lock"], last: "Jordan, 3 days ago", ex: {} },
    kiosk: { n: "KIOSK-LOBBY", d: "Ubuntu 24.04, shared computer", kind: "ep", i: "monitor", lv: 0, risk: "High", why: ["The Endpoint Agent service was stopped yesterday", "Disk isn't encrypted"], last: "Never", ex: {} },
    any: { n: "Unidentified devices", d: "Browsers, and computers without the Endpoint Agent", kind: "any", i: "help-circle", lv: 1, risk: "Unknown", why: ["The server can't tell which machine this is"], last: "Riley, 2 days ago", ex: {} },
    dc1: { n: "dc01", d: "Management Server, primary", kind: "srv", i: "server", lv: 4, risk: "Low", why: ["Up to date"], last: "Jordan, 12 minutes ago", ex: {} },
    dc2: { n: "dc02-branch", d: "Replica, branch office", kind: "srv", i: "copy-plus", lv: 1, risk: "Medium", why: ["In an unlocked room, set by Jordan"], last: "Riley, last week", ex: {} },
  };
  const S = { page: "ca", tab: "machines", mode: "report", q: "", type: "", dlg: null, theme: "", a: "jordan", m: "lt", s: "dc1", high: 1, med: 4, mfa: "all", sso: true, days: 7, roll: "staged", pause: true, waitH: "24", keep: false };
  const LOG = [["Today 14:02", "jordan", "paw", "dc1", null], ["Today 13:10", "sam", "sam", "dc1", null], ["Yesterday 17:44", "jordan", "lt", "dc1", "Edit a Group Policy Object"], ["27 Dec 09:15", "riley", "any", "dc1", "Start remote help"], ["26 Dec 20:31", "jordan", "ph", "dc1", "Create a user"]];
  const toast = (m) => { const t = document.createElement("div"); t.className = "toast"; t.textContent = m; $("#toasts").append(t); setTimeout(() => t.remove(), 4600); };
  const lvl = (n) => `<span class="lvl l${n}"><i class="p" aria-hidden="true">${[1, 2, 3, 4].map((x) => `<b class="${x <= n ? "f" : ""}"></b>`).join("")}</i>${LV[n][0]}</span>`;
  const riskCap = (r) => (r === "High" ? S.high : r === "Medium" ? S.med : 4);
  const risk = (r) => `<span class="sev ${r === "High" ? "High" : r === "Medium" ? "Medium" : ""}">${r}</span>`;
  const opts = (o, v) => o.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? "selected" : ""}>${esc(t)}</option>`).join("");
  const lvOpts = (v, max = 4) => opts(LV.map((l, i) => [i, l[0]]).filter(([i]) => i <= max).reverse(), v);
  const btn = (t, act, cls = "", x = "") => `<button class="btn ${cls}" data-act="${act}" ${x}>${t}</button>`;
  const sw = (id, on, t, sub) => `<button class="sw" role="switch" aria-checked="${on}" data-sw="${id}"><i></i><span>${t}${sub ? `<br><small class="muted">${sub}</small>` : ""}</span></button>`;

  /** What an account gets: the lowest of everything that applies. */
  function access(a, m, s) {
    const M = MACH[m], V = MACH[s];
    const parts = [[`${ACC[a][0]}'s own access`, ACC[a][2]], a in M.ex ? [`Limit for this account on ${M.n}`, M.ex[a]] : [M.n, M.lv]];
    if (riskCap(M.risk) < 4) parts.push([`${M.risk} risk on ${M.n}`, riskCap(M.risk)]);
    parts.push([`Through ${V.n}`, a in V.ex ? V.ex[a] : V.lv]);
    if (riskCap(V.risk) < 4) parts.push([`${V.risk} risk on ${V.n}`, riskCap(V.risk)]);
    return { n: Math.min(...parts.map((p) => p[1])), parts };
  }

  function side() {
    const NAV = [["", [["layout-dashboard", "Overview"]]], ["Directory", [["users", "Users"], ["users-round", "Security Groups"], ["shield-half", "Delegation of Control"], ["file-lock-2", "Access Policies"], ["monitor-check", "Conditional Access", "ca"]]], ["Endpoints", [["monitor", "Endpoints"], ["terminal", "Script Library"], ["life-buoy", "Help Desk"]]], ["Policy", [["shield-check", "Group Policy"]]], ["Monitoring", [["scroll-text", "Audit Log"], ["copy-plus", "Replication & Failover"]]], ["Administration", [["settings", "Settings", "mfa"]]]];
    const on = S.page === "upd" ? "mfa" : S.page;
    $("#side").innerHTML = `<div class="brand"><div class="logo">${ic("folder-tree")}</div><div><b>Contoso IT</b><span>corp.contoso.example</span></div></div>` + NAV.map(([h, l]) => `${h ? `<h6>${h}</h6>` : ""}${l.map(([i, t, r]) => `<a href="#" class="${r === on ? "on" : ""}" data-nav="${r || ""}" title="${t}">${ic(i)}<span>${t}</span></a>`).join("")}`).join("");
    $("#bnav").innerHTML = [["layout-dashboard", "Overview"], ["monitor", "Endpoints"], ["monitor-check", "Access", "ca"], ["settings", "Settings", "mfa"]].map(([i, t, r]) => `<a href="#" class="${r === on ? "on" : ""}" data-nav="${r || ""}">${ic(i)}${t}</a>`).join("");
  }

  const MODES = {
    off: ["shield-off", "Conditional Access is off", "Accounts have the same access from every machine."],
    report: ["eye", "Report only", "Nothing is limited yet. Sign-ins shows what would have been."],
    on: ["shield-check", "Conditional Access is on", "Limits apply to every sign-in and every request."],
  };

  function check() {
    const r = access(S.a, S.m, S.s), low = r.n;
    const from = Object.entries(MACH).filter(([, m]) => m.kind !== "srv").map(([k, m]) => [k, m.n]), thr = Object.entries(MACH).filter(([, m]) => m.kind === "srv").map(([k, m]) => [k, m.n]);
    return `<div class="card"><header><div><h3>Check access</h3><p>See what an account could do before you change anything</p></div></header><div class="bd">
      <div class="flow"><label>Account<select class="in" id="ca-a">${opts(Object.entries(ACC).map(([k, a]) => [k, `${a[0]} (${a[1]})`]), S.a)}</select></label><label>Signed in from<select class="in" id="ca-m">${opts(from, S.m)}</select></label><label>Through server<select class="in" id="ca-s">${opts(thr, S.s)}</select></label></div>
      <div class="res"><div><h2 class="${low ? "" : "bad"}">${LV[low][0]}</h2><p class="muted">${LV[low][1]} The lowest limit wins.</p><ul class="why">${r.parts.map(([t, n]) => `<li class="${n === low ? "low" : ""}"><span>${esc(t)}</span><span>${LV[n][0]}</span></li>`).join("")}</ul></div>
      <ul class="caps">${CAPS.map(([t, n]) => `<li class="${n <= low ? "" : "no"}">${ic(n <= low ? "check" : "minus")}<span>${t}</span></li>`).join("")}</ul></div></div></div>`;
  }

  function machines() {
    const rows = Object.entries(MACH).filter(([, m]) => (!S.type || (S.type === "srv") === (m.kind === "srv")) && (m.n + m.d).toLowerCase().includes(S.q.toLowerCase()));
    return `${check()}<div class="card"><header><div><h3>Machines</h3><p>The most accounts can do from each one, unless an account has its own limit</p></div></header>
      <div class="tools"><div class="search">${ic("search")}<input id="q" placeholder="Search machines" aria-label="Search machines" value="${esc(S.q)}"></div><select class="in" id="typef" aria-label="Type">${opts([["", "All types"], ["ep", "Endpoints and devices"], ["srv", "Servers and replicas"]], S.type)}</select></div>
      ${rows.length ? `<table><thead><tr><th>Machine</th><th>Risk</th><th>Access level</th><th>Account limits</th><th>Last admin sign-in</th></tr></thead><tbody>${rows.map(([k, m]) => {
        const e = Object.entries(m.ex), cut = riskCap(m.risk) < m.lv;
        return `<tr class="click plain" tabindex="0" data-m="${k}"><td class="main"><b>${esc(m.n)}</b><br><span class="muted small">${m.d}</span></td><td>${risk(m.risk)}</td><td class="wide lv">${lvl(Math.min(m.lv, riskCap(m.risk)))}${cut ? `<br><span class="warn small">Lowered from ${LV[m.lv][0]} by its risk</span>` : ""}</td><td class="wide">${e.length ? e.map(([a, n]) => `${ACC[a][0]}: ${LV[n][0]}`).join("<br>") : '<span class="muted hide-ph">None</span>'}</td><td class="hide muted">${m.last}</td></tr>`;
      }).join("")}</tbody></table>` : `<div class="empty">${ic("search")}<h3>No machines match</h3><p>Try another name or type.</p>${btn("Clear filters", "clearf")}</div>`}
      <div class="foot"><span>New endpoints start at the level of Unidentified devices until you choose one.</span></div></div>`;
  }

  function signins() {
    return `<div class="card"><header><div><h3>Sign-ins in the last 7 days</h3><p>${S.mode === "on" ? "What each sign-in was limited to" : "What each sign-in would have been limited to"}</p></div></header><table><thead><tr><th>When</th><th>Account</th><th>From</th><th>Access level</th><th>${S.mode === "on" ? "Was blocked" : "Would have been blocked"}</th></tr></thead><tbody>${LOG.map(([w, a, m, s, b]) => `<tr class="plain"><td class="main"><span class="muted">${w}</span></td><td class="wide"><b>${ACC[a][0]}</b></td><td class="wide">${esc(MACH[m].n)}</td><td class="wide">${lvl(access(a, m, s).n)}</td><td class="wide"><span class="ph-only muted">Blocked: </span>${b ? `<span class="warn">${b}</span>` : '<span class="muted">Nothing</span>'}</td></tr>`).join("")}</tbody></table></div>`;
  }

  function rules() {
    return `<div class="card"><header><div><h3>When a machine is at risk</h3><p>Risk comes from encryption, updates, vulnerabilities, compliance and agent tampering. You can also set it by hand.</p></div></header><div class="bd"><div class="two"><label class="f">High risk allows at most<select class="in" id="r-high">${lvOpts(S.high)}</select></label><label class="f">Medium risk allows at most<select class="in" id="r-med">${lvOpts(S.med)}</select></label></div><p class="muted small">Access returns by itself once the problem is fixed.</p></div></div>
      <div class="card"><header><h3>How this is enforced</h3></header><div class="bd"><ul class="tick">${[
        ["fingerprint", "<b>Machines prove who they are.</b> The Endpoint Agent signs each sign-in with its device key. A machine can't pass for another, and a copied session doesn't work elsewhere."],
        ["globe", "<b>Browsers can't prove it.</b> They count as an unidentified device, so use the Admin Center app for more access."],
        ["arrow-up-from-line", "<b>No climbing.</b> A session can't open, script or change a machine that allows more than the session itself does."],
        ["ban", "<b>Limits only take away.</b> No machine gives an account more than it already has."],
        ["life-buoy", "<b>You can't be locked out for good.</b> An administrator on the primary server itself can always turn this off with <span class=\"mono\">opendirectory-server conditional-access off</span>."],
      ].map(([i, t]) => `<li>${ic(i)}<span>${t}</span></li>`).join("")}</ul><div class="note w">${ic("alert-triangle")}<span><b>A replica holds a full copy of the directory and its keys.</b> A limit stops people working through it, but doesn't protect that copy if someone takes over the replica. Only put replicas where you'd put the primary.</span></div></div></div>`;
  }

  function ca() {
    const m = MODES[S.mode];
    return `<div class="page"><div class="ph"><div><h1>Conditional Access</h1><p>Decide how much each account can do from each endpoint, server and replica, so one compromised machine can't reach everything.</p></div></div>
      ${S.keep ? `<div class="limit">${ic("timer")}<div><b>Keep these limits?</b> They turn off by themselves in 10 minutes unless you confirm that you still have access.</div>${btn("Keep", "keep", "pri")}${btn("Turn off", "off")}</div>` : ""}
      <div class="card auto">${ic(m[0])}<div><b>${m[1]}</b><br><span class="muted">${m[2]}</span></div>${S.mode === "on" ? btn("Report only", "report") + btn("Turn off", "off") : S.mode === "report" ? btn("Turn off", "off") + btn("Turn on…", "ask", "pri") : btn("Start with report only", "report", "pri")}</div>
      <div class="tabs" role="tablist">${[["machines", "Machines"], ["signins", "Sign-ins"], ["rules", "Risk and rules"]].map(([k, t]) => `<button role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? "on" : ""}" data-tab="${k}">${t}</button>`).join("")}</div>
      ${S.tab === "machines" ? machines() : S.tab === "signins" ? signins() : rules()}</div>`;
  }

  function sess() {
    const n = access("jordan", "lt", "dc1").n, no = (min) => (n >= min ? "" : "disabled");
    if (!n) return `<div class="page"><div class="card empty">${ic("shield-x")}<h3>You can't sign in from LT-JORDAN-02</h3><p>Your password was right, but this machine isn't allowed to use the Admin Center. Use another machine, or ask a Domain Admin to change its access level.</p></div></div>`;
    return `<div class="page locked"><div class="ph"><div><h1>LT-AVERY-01</h1><p>Windows 11 Pro, Sales. Signed in as Jordan Lee, Domain Admin.</p></div></div>
      ${n < 4 ? `<div class="limit">${ic("monitor-check")}<div><b>${LV[n][0]} on this machine.</b> LT-JORDAN-02 is limited. For full access, use a machine such as ADMIN-PAW-01.</div>${btn("Why?", "why")}</div>` : ""}
      <div class="card"><header><h3>Actions</h3></header><div class="bd row">${[["Help Desk chat", 2], ["Remote help", 2], ["Restart", 3], ["Run a script", 3], ["Install updates", 3], ["Read LAPS password", 4], ["Edit Group Policy", 4]].map(([t, x]) => btn(t, "demo", "", no(x))).join("")}</div>${n < 4 ? `<div class="foot"><span>Greyed-out actions need a machine with more access. Every refused attempt is in the Audit Log.</span></div>` : ""}</div>
      <p class="muted small">Change LT-JORDAN-02's level under Conditional Access to see this screen change. In the real app, limits apply only while Conditional Access is on.</p></div>`;
  }

  const setTabs = () => `<div class="tabs">${[["mfa", "Sign-in"], ["upd", "Agent updates"]].map(([k, t]) => `<button class="${S.page === k ? "on" : ""}" data-nav="${k}">${t}</button>`).join("")}</div>`;
  const radio = (name, v, cur, t, sub) => `<label class="opt"><input type="radio" name="${name}" value="${v}" ${cur === v ? "checked" : ""}><span>${t}<small>${sub}</small></span></label>`;

  const mfa = () => `<div class="page"><div class="ph"><div><h1>Settings</h1></div></div>${setTabs()}<div class="card"><header><div><h3>Multi-factor authentication</h3><p>A code from an authenticator app, in addition to the password</p></div></header><div class="bd">
      <fieldset><legend>Who must use it</legend>${radio("mfa", "all", S.mfa, "Every account", "Domain Admins included. Recommended.")}${radio("mfa", "delegated", S.mfa, "Delegated operators", "Domain Admins choose for themselves.")}${radio("mfa", "optional", S.mfa, "Nobody", "Optional for everyone. A stolen password is then enough to sign in.")}</fieldset>
      ${S.mfa === "optional" ? `<div class="note w">${ic("alert-triangle")}<span>1 of 3 accounts doesn't use it: Riley Novak.</span></div>` : `${sw("sso", S.sso, "Also ask after single sign-on", "Off trusts your identity provider to have asked already.")}<label class="f" style="max-width:260px">Time to set it up<select class="in" id="days">${opts([[0, "At the next sign-in"], [7, "7 days"], [14, "14 days"]], S.days)}</select></label><div class="note">${ic("info")}<span>1 account still has to set it up: Riley Novak. ${+S.days ? `Riley sees a reminder at every sign-in for ${S.days} days, then can't continue without it.` : "Riley is asked at the next sign-in and can't continue without it."}</span></div>`}</div></div></div>`;

  function upd() {
    const st = [["check-circle-2", "done", "Pilot OUs: IT, Test lab", "6 of 6 updated"], ["loader", "now", "25% of endpoints", "18 of 31 updated"], ["circle", "", "Everyone else", "Starts tomorrow at 09:20"]];
    return `<div class="page"><div class="ph"><div><h1>Settings</h1></div></div>${setTabs()}<div class="card"><header><div><h3>Endpoint Agent updates</h3><p>Agents update themselves from this server. A failed update rolls back on its own.</p></div></header><div class="bd">
      <fieldset><legend>Rollout</legend>${radio("roll", "fast", S.roll, "As fast as possible", "Every endpoint updates at its next check-in.")}${radio("roll", "staged", S.roll, "In stages", "A few endpoints first, then more, then everyone.")}${radio("roll", "pilot", S.roll, "Pilot OUs only", "Everyone else waits until you change this.")}${radio("roll", "off", S.roll, "Off", "You update agents yourself.")}</fieldset>
      ${S.roll === "staged" ? `<div class="two"><label class="f">Wait between stages<select class="in" id="waitH">${opts([["4", "4 hours"], ["24", "1 day"], ["72", "3 days"], ["168", "1 week"]], S.waitH)}</select></label></div>${sw("pause", S.pause, "Stop if updates fail", "Pauses and alerts you when more than 5% of a stage rolls back or stops checking in.")}` : ""}</div></div>
      ${S.roll === "staged" ? `<div class="card"><header><div><h3>Agent 0.27.0 is rolling out</h3><p>24 of 126 endpoints updated, none failed</p></div><div class="row">${btn("Pause", "pauseroll")}${btn("Update everyone now", "nowroll")}</div></header><div class="bd"><ul class="stages">${st.map(([i, c, t, x]) => `<li class="${c}">${ic(i)}<b>${t}</b><span class="muted">${x}</span></li>`).join("")}</ul></div></div>` : ""}</div>`;
  }

  function sheet() {
    const d = S.dlg; if (!d) return "";
    let h = "", b = "", f = btn("Done", "close", "pri");
    if (d.k === "m") {
      const m = MACH[d.id], srv = m.kind === "srv", max = d.id === "dc2" ? 1 : 4;
      h = `<h2>${esc(m.n)}</h2><p>${m.d}</p>`;
      b = `<h3>${srv ? "The most accounts can do through this server" : "The most accounts can do from here"}</h3><fieldset>${LV.map((l, i) => [l, i]).reverse().map(([l, i]) => `<label class="opt ${i > max ? "dis" : ""}"><input type="radio" name="mlv" value="${i}" ${m.lv === i ? "checked" : ""} ${i > max ? "disabled" : ""}><span>${l[0]}<small>${l[1]}</small></span></label>`).join("")}</fieldset>
        ${max < 4 ? `<div class="note">${ic("info")}<span>A replica is read-only, so View only is the most it offers. To promote it when the primary is gone, sign in on the replica itself.</span></div>` : ""}
        <h3>Limits for single accounts</h3><div class="ev">${Object.entries(m.ex).map(([a, n]) => `<div><div><b>${ACC[a][0]}</b><br><span class="muted small">${ACC[a][1]}</span></div><select class="in" data-ex="${a}" aria-label="Level for ${ACC[a][0]}">${lvOpts(n, max)}</select>${btn(ic("x"), "rmex", "ghost", `data-a="${a}" aria-label="Remove limit for ${ACC[a][0]}"`)}</div>`).join("")}${Object.keys(ACC).filter((a) => !(a in m.ex)).length ? `<div><div class="muted">Used instead of the level above</div><select class="in" id="addex" aria-label="Add an account"><option value="">Add an account…</option>${opts(Object.entries(ACC).filter(([a]) => !(a in m.ex)).map(([a, x]) => [a, x[0]]), "")}</select></div>` : ""}</div>
        ${m.kind === "any" ? "" : `<h3>Risk</h3><div class="row"><select class="in" id="mrisk" aria-label="Set risk">${opts([["Low", "Low"], ["Medium", "Medium"], ["High", "High"]], m.risk)}</select></div><ul class="tick" style="margin-top:8px">${m.why.map((w) => `<li>${ic("dot")}<span>${esc(w)}</span></li>`).join("")}</ul>`}`;
    } else if (d.k === "on") {
      const good = access("jordan", "paw", "dc1").n === 4;
      h = "<h2>Turn on Conditional Access?</h2><p>Limits then apply to people who are signed in now, too.</p>";
      b = `<ul class="tick">${[[good, good ? "Jordan Lee keeps full access on ADMIN-PAW-01, which you're using now." : "No Domain Admin would have full access from this machine. Give ADMIN-PAW-01 full access first."], [true, "Jordan Lee signed in there with MFA today."], [true, "The primary server's own console can turn this off if something goes wrong."]].map(([ok, t]) => `<li>${ic(ok ? "check" : "x")}<span class="${ok ? "" : "bad"}">${t}</span></li>`).join("")}</ul><div class="note">${ic("timer")}<span>You then have 10 minutes to confirm that everything works. Without that, it goes back to report only.</span></div>`;
      f = btn("Cancel", "close") + btn("Turn on", "on", "pri", good ? "" : "disabled");
    } else {
      const r = access("jordan", "lt", "dc1");
      h = "<h2>Why is this session limited?</h2><p>The lowest limit wins.</p>";
      b = `<div class="ev">${r.parts.map(([t, n]) => `<div><div>${esc(t)}</div>${lvl(n)}</div>`).join("")}</div>`;
    }
    return `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true"><header>${h}</header><div class="b">${b}</div><footer>${f}</footer></div></div>`;
  }

  function render() {
    const id = document.activeElement?.id, pos = id === "q" ? $("#q").selectionStart : null, top = $("#main").scrollTop, st = $(".sheet > .b")?.scrollTop;
    document.documentElement.classList.toggle("dark", S.theme ? S.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
    side();
    $("#main").innerHTML = { ca, sess, mfa, upd }[S.page]();
    $("#layer").innerHTML = sheet();
    $("#screens").value = S.page;
    if (window.lucide) window.lucide.createIcons({ attrs: { class: "i" } });
    $("#main").scrollTop = top; if (st) $(".sheet > .b") && ($(".sheet > .b").scrollTop = st);
    if (id && document.getElementById(id)) { document.getElementById(id).focus(); if (pos !== null) $("#q").setSelectionRange(pos, pos); }
  }

  document.addEventListener("click", (ev) => {
    const g = (s) => ev.target.closest(s); let x;
    if (g("a[href='#']")) ev.preventDefault();
    if ((x = g("[data-nav]"))) { if (!x.dataset.nav) return toast("This page isn't part of this mockup."); S.page = x.dataset.nav; S.dlg = null; $("#main").scrollTop = 0; }
    else if ((x = g("[data-tab]"))) S.tab = x.dataset.tab;
    else if ((x = g("[data-m]"))) S.dlg = { k: "m", id: x.dataset.m };
    else if ((x = g("[data-sw]"))) S[x.dataset.sw] = !S[x.dataset.sw];
    else if ((x = g("[data-act]"))) {
      const a = x.dataset.act;
      if (a === "close") { if (x.classList.contains("scrim") && ev.target !== x) return; S.dlg = null; }
      else if (a === "ask") S.dlg = { k: "on" };
      else if (a === "why") S.dlg = { k: "why" };
      else if (a === "on") { S.mode = "on"; S.keep = true; S.dlg = null; }
      else if (a === "keep") { S.keep = false; toast("Limits stay on"); }
      else if (a === "off" || a === "report") { S.mode = a; S.keep = false; }
      else if (a === "clearf") S.q = S.type = "";
      else if (a === "rmex") delete MACH[S.dlg.id].ex[x.dataset.a];
      else if (a === "demo") return toast("Allowed from this machine.");
      else if (a === "pauseroll") return toast("Pauses after the endpoints that are updating now.");
      else if (a === "nowroll") return toast("Asks first, then offers 0.27.0 to every endpoint.");
      else return;
    } else return;
    render();
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target, v = t.value;
    if (t.id === "screens") { S.page = v; S.dlg = null; } else if (t.id === "themes") S.theme = v; else if (t.id === "typef") S.type = v;
    else if (t.id === "ca-a") S.a = v; else if (t.id === "ca-m") S.m = v; else if (t.id === "ca-s") S.s = v;
    else if (t.id === "r-high") S.high = +v; else if (t.id === "r-med") S.med = +v;
    else if (t.name === "mlv") MACH[S.dlg.id].lv = +v; else if (t.dataset.ex) MACH[S.dlg.id].ex[t.dataset.ex] = +v;
    else if (t.id === "addex") { if (v) MACH[S.dlg.id].ex[v] = Math.max(0, MACH[S.dlg.id].lv - 1); }
    else if (t.id === "mrisk") { MACH[S.dlg.id].risk = v; MACH[S.dlg.id].why = ["Set by hand"]; }
    else if (t.name === "mfa" || t.name === "roll") S[t.name] = v; else if (t.id === "days" || t.id === "waitH") S[t.id] = v; else return;
    render();
  });
  document.addEventListener("input", (ev) => { if (ev.target.id === "q") { S.q = ev.target.value; render(); } });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && S.dlg) { S.dlg = null; render(); } if (ev.key === "Enter" && ev.target.matches("tr")) ev.target.click(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
  render();
}
