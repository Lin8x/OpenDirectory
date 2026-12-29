// Connections mockup: linking devices, "Connect away from home", testing and
// troubleshooting. Plain JS, made-up data, nothing connects anywhere.
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<i data-lucide="${n}"></i>`;

  // The two rulebooks differ on a few names, so the strip can switch between them.
  const WORDS = {
    plain: { away: "Connect away from home", Away: "Away-from-home address", server: "your server", Server: "Your server", home: "Home network", linked: "Linked devices", link: "Link a device", gate: "Gate", sync: "Sync", anywhere: "You can now use OpenDirectory anywhere", endpoint: "A computer to manage", key: "This device's key" },
    admin: { away: "Connect from outside the network", Away: "Public address", server: "the Management Server", Server: "Management Server", home: "LAN", linked: "Linked devices", link: "Link a device", gate: "Mutual TLS gate", sync: "Agent check-in", anywhere: "OpenDirectory is reachable from any network", endpoint: "An endpoint", key: "Device identity key" },
  };
  const DEVICES = [
    { id: 1, name: "Dana's phone", icon: "smartphone", type: "Phone app, Android", group: "apps", perm: "Full app", route: "Home", key: "Hardware key", by: "Approved on the server's own screen", seen: "Now" },
    { id: 2, name: "Office desktop", icon: "monitor", type: "Admin Center, Windows", group: "apps", perm: "Full app", route: "Home", key: "Hardware key", by: "Dana, on Dana's phone", seen: "2 minutes ago" },
    { id: 3, name: "LT-AVERY-01", icon: "laptop", type: "Endpoint Agent, Windows 11", group: "endpoints", perm: "Managed endpoint only", route: "Home", key: "Hardware key", by: "Dana, on Office desktop", seen: "Now" },
    { id: 4, name: "web-01", icon: "server", type: "Endpoint Agent, Ubuntu 24.04", group: "endpoints", perm: "Managed endpoint only", route: "Home", key: "Older link", by: "Enrollment token, before approvals existed", seen: "Now", old: true },
    { id: 5, name: "dc02", icon: "database-backup", type: "Replica server", group: "other", perm: "Replicate the directory", route: "Home", key: "Software key", by: "Dana, on Office desktop", seen: "1 minute ago" },
    { id: 6, name: "Nightly report script", icon: "terminal", type: "od command line", group: "other", perm: "Read-only", route: "Home", key: "Software key", by: "Dana, on Office desktop", seen: "Today at 02:00" },
  ];
  const fresh = () => ({ route: "devices", words: "plain", devices: DEVICES.map((d) => ({ ...d })), away: { asked: false, m: "cloudflare", i: 0, on: [], domain: "contoso.example", manual: false }, link: null, filter: "all", q: "" });
  let S = fresh(), fail = "", timer = 0, checks = {};
  try { const v = JSON.parse(localStorage.getItem("od-conn-mockup") || "null"); if (v && v.devices) S = { ...fresh(), ...v, link: null }; } catch { /* storage is optional */ }
  const save = () => { try { localStorage.setItem("od-conn-mockup", JSON.stringify({ ...S, link: null })); } catch { /* storage is optional */ } };
  const w = (k) => WORDS[S.words][k];

  const code = (label, text) => `<div class="code"><pre>${label ? `<small>${label}</small>` : ""}${esc(text)}</pre><button class="btn" data-copy="${esc(text)}">${ic("copy")}Copy</button></div>`;
  const note = (kind, icon, html) => `<div class="note ${kind}">${ic(icon)}<div>${html}</div></div>`;
  const tech = (rows) => `<details class="tech"><summary>Technical details</summary><dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl></details>`;
  const pick = (act, v, icon, t, s, on, tag = "") => `<button class="pick" role="radio" aria-checked="${on}" data-act="${act}" data-v="${v}">${ic(icon)}<span><b>${t}</b><small>${s}</small></span>${tag}</button>`;
  const sketch = (where, hot, before = 2) => `<div class="sketch"><div>What it looks like: ${where}</div><div class="in2">${'<div class="ln" style="width:62%"></div><div class="ln" style="width:84%"></div>'.repeat(before / 2)}<div class="hot">${hot}</div><div class="ln" style="width:48%"></div></div></div>`;
  const toast = (m) => { const e = document.createElement("div"); e.className = "toast"; e.textContent = m; $("#toasts").append(e); setTimeout(() => e.remove(), 3200); };
  const icons = () => window.lucide?.createIcons({ attrs: { class: "i", "aria-hidden": "true" } });

  /* A list of checks that runs by itself and ends in ✓ or one problem with a fix. */
  const checklist = (key, rows, bad) => {
    const c = checks[key] || (checks[key] = { n: 0, state: "run" });
    return `<ul class="chk" data-check="${key}" aria-live="polite">${rows.map(([t, s], i) => {
      const st = c.state === "bad" && i === c.n ? "no" : i < c.n || c.state === "ok" ? "ok" : i === c.n && c.state === "run" ? "run" : "";
      return `<li class="${st}"><span class="st">${st === "ok" ? "✓" : st === "no" ? "!" : ""}</span><span class="t">${t}${st === "ok" && s ? `<small>${s}</small>` : ""}</span></li>`;
    }).join("")}</ul>${c.state === "bad" ? note("b", "triangle-alert", `<b>${bad.t}</b><br>${bad.d}<br><button class="btn" style="margin-top:8px" data-act="fixed" data-v="${key}">${bad.b}</button>`) : ""}`;
  };
  const runCheck = (key, len, badAt) => {
    clearInterval(timer);
    const c = checks[key]; if (!c || c.state !== "run") return;
    timer = setInterval(() => {
      if (badAt >= 0 && c.n === badAt) { c.state = "bad"; clearInterval(timer); } else { c.n++; if (c.n >= len) { c.state = "ok"; clearInterval(timer); } }
      render(true);
    }, 550);
  };
  const done = (key) => checks[key]?.state === "ok";
  let pending = null;
  const check = (key, rows, bad) => { const at = bad && fail === bad.when ? bad.at : -1; if (!checks[key]) checks[key] = { n: 0, state: "run" }; pending = [key, rows.length, at]; return checklist(key, rows, bad || {}); };

  /* ---------- linked devices ---------- */
  const routeName = () => S.away.on.length ? S.away.on.map((m) => METHODS[m].short).join(", ") : "";
  function devicesPage() {
    const q = S.q.toLowerCase(), list = S.devices.filter((d) => (S.filter === "all" || d.group === S.filter) && (d.name + d.type).toLowerCase().includes(q));
    const on = routeName();
    return `<div class="ph"><div><h1>${w("linked")}</h1><p>Everything that can talk to ${w("server")}. Each one has its own key, so you can remove one without touching the rest.</p></div><button class="btn pri big" data-act="link">${ic("plus")}${w("link")}</button></div>
    <section class="card"><div class="route">${ic(on ? "globe" : "house")}<div><b>${on ? `Works anywhere, through ${on}` : "Works on this network only"}</b><div class="muted">${on ? "Devices pick the fastest route by themselves." : "Phones and laptops lose the connection when they leave."}</div></div><button class="btn ${on ? "" : "pri"}" data-go="${on ? "test" : "away"}">${on ? "Test connection" : w("away")}</button></div></section>
    <section class="card"><div class="tools"><div class="tabs" style="margin:0">${[["all", "All"], ["apps", "Apps"], ["endpoints", "Endpoints"], ["other", "Servers and scripts"]].map(([k, l]) => `<button class="${S.filter === k ? "on" : ""}" data-act="filter" data-v="${k}">${l}</button>`).join("")}</div><label class="search">${ic("search")}<input id="q" value="${esc(S.q)}" placeholder="Search" aria-label="Search linked devices"></label></div>
    ${list.length ? `<table><thead><tr><th>Name</th><th>Allowed to</th><th>Connected through</th><th>Last seen</th><th class="act"></th></tr></thead><tbody>${list.map((d) => `<tr class="click plain" data-act="open" data-v="${d.id}"><td class="main"><b>${esc(d.name)}</b>${d.old ? ` <span class="tag w">Upgrade security</span>` : ""}<div class="muted small">${d.type}</div></td><td>${d.perm}</td><td class="hide">${d.route}</td><td class="muted hide">${d.seen}</td><td class="act"><button class="btn ghost" data-act="open" data-v="${d.id}">Details</button></td></tr>`).join("")}</tbody></table>` : `<div class="empty">${ic("search-x")}<h3>No match</h3><p>Nothing is linked under that name.</p></div>`}
    <div class="foot"><span>${S.devices.length} linked</span><span>Endpoints stay in Endpoints too. This list is about their connection.</span></div></section>`;
  }
  function deviceSheet(id) {
    const d = S.devices.find((x) => x.id === +id); if (!d) return;
    sheet(esc(d.name), d.type, `${d.old ? note("w", "shield-alert", `<b>This link was made before approvals existed.</b> It keeps working. Upgrading gives it a stronger key and takes a few seconds.<br><button class="btn" style="margin-top:8px" data-act="upgrade" data-v="${d.id}">Upgrade security</button>`) : ""}
      <label class="f"><span>Name</span><input class="in" id="rename" value="${esc(d.name)}"></label>
      <dl><dt>Allowed to</dt><dd>${d.perm}</dd><dt>Connected through</dt><dd>${d.route}</dd><dt>Key</dt><dd>${d.key}</dd><dt>Approved by</dt><dd>${esc(d.by)}</dd><dt>Last seen</dt><dd>${d.seen}</dd></dl>`,
      `<button class="btn" style="color:var(--bad)" data-act="ask-lost" data-v="${d.id}">Lost device</button><button class="btn" style="color:var(--bad)" data-act="ask-remove" data-v="${d.id}">Remove</button><button class="btn pri" data-act="rename" data-v="${d.id}">Save</button>`);
  }
  const sheet = (t, p, b, f) => { $("#layer").innerHTML = `<div class="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-label="${t}"><header><h2>${t}</h2><p>${p}</p></header><div class="b">${b}</div><footer><button class="btn" data-act="close">Cancel</button>${f}</footer></div></div>`; icons(); ($(".sheet input") || $(".sheet button")).focus(); };
  const close = () => { $("#layer").innerHTML = ""; };
  /* Risky actions always ask who you are again. */
  const confirmYou = (title, why, act, v, label, extra = "") => sheet(title, why, `${extra}<label class="f"><span>Your password</span><input class="in" id="pw" type="password" autocomplete="off" placeholder="Type anything in this mockup"></label><p class="muted small">On a phone this is your fingerprint or face plus your app PIN.</p>`, `<button class="btn pri" data-act="${act}" data-v="${v}">${label}</button>`);

  /* ---------- linking ---------- */
  const KINDS = {
    phone: { icon: "smartphone", t: "A phone or tablet", s: "The OpenDirectory app for Android, iPhone or iPad", dev: "Dana's tablet", type: "Tablet app, Android", perm: "Full app", group: "apps", key: "Hardware key" },
    computer: { icon: "monitor", t: "A computer for administrators", s: "The Admin Center on Windows, macOS or Linux", dev: "Home desktop", type: "Admin Center, macOS", perm: "Full app", group: "apps", key: "Hardware key" },
    endpoint: { icon: "laptop", t: () => w("endpoint"), s: "Installs the Endpoint Agent, so policies and updates apply to it", dev: "LT-CASEY-03", type: "Endpoint Agent, Windows 11", perm: "Managed endpoint only", group: "endpoints", key: "Hardware key" },
    server: { icon: "database-backup", t: "Another server", s: "Keeps a copy of the directory and takes over if this one fails", dev: "dc03", type: "Replica server", perm: "Replicate the directory", group: "other", key: "Software key" },
    cli: { icon: "terminal", t: "The command line or a script", s: "The od command, for automation", dev: "Backup script", type: "od command line", perm: "Read-only", group: "other", key: "Software key" },
  };
  const PERMS = { phone: ["Full app", "Read-only", "Help desk only"], computer: ["Full app", "Read-only", "Help desk only"], endpoint: ["Managed endpoint only"], server: ["Replicate the directory", "Store backups"], cli: ["Read-only", "Enroll endpoints", "Run approved scripts"] };
  const CODE = "QX7-4MD-92K", DIG = "482 913";
  const address = () => S.away.on.includes("cloudflare") ? `https://od-api.${S.away.domain}` : "https://192.168.1.20:8443";
  const COMMANDS = {
    windows: () => `irm ${address()}/install.ps1 | iex; opendirectory-agent link ${address()}`,
    macos: () => `curl -fsS ${address()}/install.sh | sudo sh && sudo opendirectory-agent link ${address()}`,
    linux: () => `curl -fsS ${address()}/install.sh | sudo sh && sudo opendirectory-agent link ${address()}`,
  };
  const label = (k) => typeof KINDS[k].t === "function" ? KINDS[k].t() : KINDS[k].t;
  function linkPage() {
    const L = S.link || (S.link = { i: 0, kind: "phone", how: "qr", os: "windows", shown: false, dev: 0, perm: null });
    const K = KINDS[L.kind], titles = 4;
    if (L.i === 4) return `<div class="wiz"><section class="card hero"><div class="c">${ic("check")}</div><h2>Connected ✓</h2><p><b>${esc(K.dev)}</b> is linked, through ${S.away.on.length ? METHODS[S.away.on[0]].short : "your home network"}. ${S.away.on.length ? "It keeps working when it leaves this network." : "It works on this network only for now."}</p><div class="row">${S.away.on.length ? "" : `<button class="btn big pri" data-go="away">${w("away")}</button>`}<button class="btn big ${S.away.on.length ? "pri" : ""}" data-go="devices">Done</button><button class="btn big" data-act="link">Link another</button></div></section></div>`;
    let b = "", next = "", dev = "";
    if (L.i === 0) {
      b = `<h2>What do you want to link?</h2><p class="why">Pick one. You approve it at the end, so nothing gets in by itself.</p><div role="radiogroup" aria-label="What to link">${Object.keys(KINDS).map((k) => pick("kind", k, KINDS[k].icon, label(k), KINDS[k].s, L.kind === k)).join("")}</div>`;
      next = `<button class="btn pri" data-act="lnext">Continue</button>`;
    }
    if (L.i === 1) {
      const exp = fail === "expired";
      const typed = code("Address", address()) + code("Code, works once", CODE);
      if (exp) b = `<h2>That code has expired</h2><p class="why">Codes stop working after 10 minutes, so an old photo of one is useless. Make a new one and carry on.</p><button class="btn pri big" data-act="newcode">Make a new code</button>`;
      else if (L.kind === "phone") {
        const how = { qr: `<h2>Scan this with the new device</h2><p class="why">Open the OpenDirectory app on it and tap <b>Link to a server</b>.</p>${L.shown ? `<div class="qr" role="img" aria-label="QR code">${qr()}</div><p class="muted" style="text-align:center;margin-top:6px">Works once, for the next <span id="cd">10:00</span></p>` : `<button class="qr" data-act="showqr">Tap to show the code</button><p class="muted" style="text-align:center;margin-top:6px">Hidden so nobody behind you can scan it.</p>`}`,
          near: `<h2>Pick ${w("server")} on the new device</h2><p class="why">Both must be on the same network. Open the app on it, tap <b>Link to a server</b>, then <b>Find nearby</b>.</p>${note("", "radar", "This server shows up as <b>Contoso directory</b>.")}`,
          type: `<h2>Type these on the new device</h2><p class="why">Open the app on it, tap <b>Link to a server</b>, then <b>Type it in</b>.</p>${typed}` };
        b = how[L.how] + `<details class="more" ${L.how !== "qr" ? "open" : ""}><summary>More options</summary>${[["qr", "qr-code", "Scan a QR code", "Best for phones and tablets"], ["near", "radar", "Find nearby", "Same network, nothing to type"], ["type", "keyboard", "Type an address and code", "Works everywhere"]].filter((x) => x[0] !== L.how).map((x) => pick("how", x[0], x[1], x[2], x[3], false)).join("")}</details>`;
      } else if (L.kind === "computer") b = `<h2>Type these on the new computer</h2><p class="why">Open the Admin Center there, choose <b>Connect to a server</b> and enter both.</p>${typed}`;
      else if (L.kind === "endpoint") b = `<h2>Run this on the computer</h2><p class="why">It installs the Endpoint Agent, then asks for the code below.</p><div class="tabs" style="margin-bottom:4px">${[["windows", "Windows"], ["macos", "macOS"], ["linux", "Linux"]].map(([k, l]) => `<button class="${L.os === k ? "on" : ""}" data-act="os" data-v="${k}">${l}</button>`).join("")}</div>${code(L.os === "windows" ? "PowerShell, as administrator" : "Terminal", COMMANDS[L.os]())}${code("Code, works once", CODE)}
        <details class="more"><summary>Linking many computers at once?</summary>${note("", "users", `<b>Approve them together.</b> Make a code for up to 50 computers that lasts 7 days. It only works on this network or your VPN. From anywhere else, each computer still waits for you.<br><button class="btn" style="margin-top:8px" data-act="bulk">Make a code for many</button>`)}</details>`;
      else b = `<h2>Run this on ${L.kind === "server" ? "the other server" : "the computer that runs the script"}</h2><p class="why">It asks for the code, so the code never ends up in the command history.</p>${code("Terminal", L.kind === "server" ? `sudo opendirectory-server link ${address()}` : `od link ${address()}`)}${code("Code, works once", CODE)}`;
      if (!exp) { b += tech([["Address", address()], [w("key"), "Made on the new device, never leaves it"], ["Server fingerprint", `<span class="mono">4F9A 61D2 0B7E 33C8 … C107</span>`]]); dev = device(L, 1); }
      next = `<span class="muted" style="align-self:center">${exp ? "" : "Waiting for the new device…"}</span>`;
    }
    if (L.i === 2) {
      b = `<h2>Do both screens show the same code?</h2><p class="why">If they do, nothing is sitting between the two devices.</p><div class="digits" aria-label="Code ${DIG}">${DIG}</div><p class="muted" style="text-align:center">${esc(K.dev)}, ${K.type}</p>`;
      next = `<div class="row"><button class="btn" data-act="nomatch">They're different</button><button class="btn pri" data-act="lnext">They match</button></div>`; dev = device(L, 2);
    }
    if (L.i === 3) {
      const ps = PERMS[L.kind], p = L.perm || ps[0];
      b = `<h2>Let ${esc(K.dev)} in?</h2><p class="why">${ps.length > 1 ? "The usual choice is already selected. You can change it later." : "It can only receive policies and report about itself. It can never manage other computers."}</p>${ps.length > 1 ? `<div role="radiogroup" aria-label="Allowed to">${ps.map((x) => pick("perm", x, x === "Read-only" ? "eye" : x === "Full app" ? "shield-check" : "circle-check", x, { "Full app": "Everything your own account can do", "Read-only": "Look, but change nothing", "Help desk only": "Chat, reset passwords, remote support", "Replicate the directory": "Keeps a full copy", "Store backups": "Holds encrypted backups it can't read", "Enroll endpoints": "Create enrollment codes, nothing else", "Run approved scripts": "Only scripts already in the Script Library" }[x], x === p)).join("")}</div>` : ""}${K.group === "other" ? note("", "info", "It can never approve other devices or do risky things, whatever you pick here.") : ""}`;
      next = `<div class="row"><button class="btn" data-act="deny">Don't allow</button><button class="btn pri" data-act="approve">Approve</button></div>`; dev = device(L, 3);
    }
    return `<div class="wiz ${dev ? "duo" : ""}"><div>${progress(L.i + 1, titles)}<section class="card"><div class="bd">${b}</div><div class="wfoot"><button class="btn" data-act="lback">Back</button>${next}</div></section></div>${dev}</div>`;
  }
  const progress = (n, of) => `<div class="prog"><span>Step ${n} of ${of}</span><div class="bar"><i style="width:${(n / of) * 100}%"></i></div></div>`;
  /* The new device's own screen, drawn beside the wizard. */
  function device(L, i) {
    const digits = fail === "digits" ? "716 204" : DIG, cap = `<h4>Pretend this is the new device</h4>`;
    if (["phone", "computer"].includes(L.kind)) {
      const a = { qr: "Scan the code", near: "Find nearby: Contoso directory", type: "I typed it in" }[L.kind === "phone" ? L.how : "type"];
      const blocked = L.kind === "phone" && L.how === "qr" && !L.shown;
      const c = i === 1 ? `<h3>Link to a server</h3><p>${blocked ? "Show the code on the other screen first, then scan it here." : "Ready when you are."}</p><div class="sp"></div><button class="btn pri" data-act="devgo" ${blocked ? "disabled" : ""}>${a}</button>` : i === 2 ? `<h3>Same code on both?</h3><div class="digits">${digits}</div><p>Check it on the other screen and answer there.</p>` : `<h3>Waiting for approval</h3><p>Approve this device on the other screen.</p>`;
      return `<div class="dev">${cap}<div class="phone ${L.kind === "computer" ? "pc" : ""}">${c}</div></div>`;
    }
    const cmd = L.kind === "endpoint" ? `opendirectory-agent link` : L.kind === "server" ? "opendirectory-server link" : "od link";
    return `<div class="dev">${cap}<div class="term">$ ${cmd} ${address()}\n${i === 1 ? `Code: \n\n<button class="btn" data-act="devgo">Run it and type the code</button>` : `Code: ***-***-***\n<b>✓</b> Found the server\n\nBoth screens must show:\n\n   <b>${digits}</b>\n\n${i === 3 ? "Waiting for approval…" : "Check it on the other screen."}`}</div></div>`;
  }
  const qr = () => { const n = 25; let r = 7, s = ""; const eye = (x, y) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { r = (r * 1103515245 + 12345) & 0x7fffffff; if (!eye(x, y) && (r >> 12) & 1) s += `<rect x="${x}" y="${y}" width="1" height="1"/>`; } [[0, 0], [n - 7, 0], [0, n - 7]].forEach(([x, y]) => { s += `<path fill-rule="evenodd" d="M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3"/>`; }); return `<svg viewBox="0 0 ${n} ${n}" fill="#111">${s}</svg>`; };

  /* ---------- connect away from home ---------- */
  const DOWN = { when: "down", at: 1, t: "The address doesn't answer yet", d: "New addresses can take a minute to start working. If it still fails, the tunnel on your server isn't running.", b: "Restart the tunnel and check again" };
  const WRONG = { when: "wrong", at: 2, t: "This isn't your server", d: "Something answered, but it couldn't prove it's your server, so nothing was sent to it. The address probably points at another machine.", b: "Point the address at this server" };
  const finalRows = () => [["Your server is running", "Contoso directory"], [`${w("Away")} answers`, "Reached from outside in 41 ms"], ["This is your server", "It proved its identity key"], [`${w("gate")} blocks strangers`, "A device without approval got nothing"], ["Encryption", "Encrypted between both ends, inside the tunnel"]];
  const finalStep = (key) => ({ t: "Test it", why: "This tries the real route from outside your network, the way a phone would.", body: () => check(key, finalRows(), fail === "wrong" ? WRONG : DOWN), key });
  const host = () => S.away.domain;
  const METHODS = {
    cloudflare: { icon: "cloud", t: "Cloudflare Tunnel", s: "Free. No ports to open, and your home address stays hidden. Needs a domain on Cloudflare.", short: "Cloudflare", steps: () => S.away.manual ? CF_MANUAL : CF_EASY },
    vpn: { icon: "shield", t: "VPN (Tailscale, WireGuard, ZeroTier)", s: "No public address at all. Every device needs the VPN app.", short: "Tailscale", steps: () => VPN },
    self: { icon: "server-cog", t: "Your own tunnel (Pangolin, frp, rathole)", s: "Uses a small server you rent. No other company in between.", short: "Your tunnel", steps: () => SELF },
    other: { icon: "link", t: "Another tunnel (Tailscale Funnel, ngrok)", s: "You already have an https address? Paste it.", short: "Tunnel", steps: () => OTHER },
    proxy: { icon: "globe-lock", t: "Your own domain and reverse proxy", s: "Advanced. Opens a port and shows your home address to the internet.", short: "Your domain", steps: () => PROXY },
    home: { icon: "house", t: "Stay on this network only", s: "Nothing leaves your network. You can change this any time.", short: "", steps: () => [] },
  };
  const PERM_LIST = [["Account", "Cloudflare Tunnel", "Edit"], ["Zone", "DNS", "Edit"], ["Zone", "SSL and Certificates", "Edit"], ["Zone", "Zone WAF", "Edit"]];
  const CF_EASY = [
    { t: "Protect your Cloudflare account", why: "Whoever controls it controls your connection, so sign in there with a passkey or security key.", next: "I've done this", body: () => `${sketch("Cloudflare, My Profile, Authentication", "Add a passkey or security key")}<button class="btn" data-act="open" data-v="cf">${ic("external-link")}Open Cloudflare</button>` },
    { t: "Create a setup token", why: "It lets OpenDirectory set everything up for you, once. You delete it at the end.", next: "I copied the token", body: () => `${sketch("Cloudflare, My Profile, API Tokens", "Create Token", 2)}<p>Choose <b>Create Custom Token</b> and add these four rows:</p><table style="margin:6px 0 12px"><tbody>${PERM_LIST.map((r) => `<tr class="plain">${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table><p>Under <b>Zone Resources</b>, pick only the domain you'll use.</p><div class="row" style="margin-top:12px"><button class="btn" data-act="open" data-v="cf">${ic("external-link")}Open the token page</button></div>` },
    { t: "Paste the token", why: "It's used for this setup only. It's never saved, logged or shown again.", body: () => S.away.tok ? `${check("token", [["The token works", "Valid until tomorrow"], ["It can do what's needed", "4 of 4 permissions, nothing extra"], ["Domains found", "contoso.example, contoso-lab.example"]], { when: "token", at: 1, t: "The token is missing a permission", d: "It can't edit DNS, so the address can't be created. Edit the token in Cloudflare and add Zone, DNS, Edit. You don't need a new one.", b: "I added it, check again" })}${done("token") ? `<label class="f"><span>Which domain?</span><select class="in" id="domain"><option ${host() === "contoso.example" ? "selected" : ""}>contoso.example</option><option ${host() === "contoso-lab.example" ? "selected" : ""}>contoso-lab.example</option></select></label>` : ""}` : `<label class="f"><span>Setup token</span><input class="in" id="tok" type="password" autocomplete="off" placeholder="Don't paste a real token into this mockup"></label><button class="btn" data-act="tok">Use a sample token</button>`, key: "token" },
    { t: "Let OpenDirectory set it up", why: "Here's everything it will change. Nothing else in your Cloudflare account is touched.", body: () => S.away.go ? check("create", [["Tunnel created", "opendirectory"], ["Address created", `od-api.${host()}`], [`${w("gate")} turned on`, "Only approved devices get through"], ["Safety settings", "Newest encryption, no caching, limit on sign-in attempts"], ["Tunnel started on your server", "Connected"], ["Setup token forgotten", "Nothing was saved"]]) : `<ul>${[`Add a tunnel called <b>opendirectory</b>`, `Add the address <b>od-api.${host()}</b>`, `Add one rule on that address that blocks unapproved devices`, `Turn on strict encryption for that address`].map((x) => `<li style="margin:6px 0">${x}</li>`).join("")}</ul><button class="btn pri big" data-act="cfgo">Set it up</button>${tech([["Block rule", `<span class="mono">http.host eq "od-api.${host()}" and (not cf.tls_client_auth.cert_verified or cf.tls_client_auth.cert_revoked)</span>`], ["Browser access", "Off. You can turn it on later with a passkey sign-in in front."], ["Device limit", "Cloudflare allows 100 device certificates per domain on its Free, Pro and Business plans"]])}`, key: "create" },
    finalStep("final-cf"),
  ];
  const CF_MANUAL = [
    CF_EASY[0],
    { t: "Create a tunnel", why: "In Cloudflare, open Networking, then Tunnels, and create one called opendirectory.", next: "I created it", body: () => sketch("Cloudflare, Tunnels", "Create a tunnel") + code("Name", "opendirectory") },
    { t: "Start the tunnel on your server", why: "Cloudflare shows a long token after you name the tunnel. Paste it here and OpenDirectory runs it for you.", body: () => S.away.tok ? check("mtun", [["The tunnel connected", "opendirectory"]]) : `<label class="f"><span>Tunnel token</span><input class="in" id="tok" type="password" autocomplete="off" placeholder="Don't paste a real token into this mockup"></label><button class="btn" data-act="tok">Use a sample token</button>`, key: "mtun" },
    { t: "Add the address", why: "In the tunnel, add a published application with these values.", next: "I added it", body: () => sketch("Your tunnel, Routes", "Add a published application") + code("Address", `od-api.${host()}`) + code("Service", "https://localhost:8445") },
    { t: "Let Cloudflare check devices", why: "In SSL/TLS, open Client Certificates and add your address to the list of hosts.", next: "I added it", body: () => sketch("SSL/TLS, Client Certificates", "Hosts: Edit") + code("Host", `od-api.${host()}`) },
    { t: "Block everyone else", why: "In Security rules, create a custom rule, paste this and choose Block.", next: "I created it", body: () => sketch("Security rules", "Create rule") + code("Rule", `http.host eq "od-api.${host()}" and (not cf.tls_client_auth.cert_verified or cf.tls_client_auth.cert_revoked)`) },
    finalStep("final-cfm"),
  ];
  const VPN = [
    { t: "Your server is already on Tailscale", why: "OpenDirectory found it, so there's nothing to install here.", body: () => check("vpn", [["VPN found on your server", "Tailscale, 100.101.5.12"], ["OpenDirectory answers on it", "Port 8443"]]) + `<details class="more"><summary>Your server runs in Docker?</summary><p style="margin:4px 0">Publish the port on the VPN address only, so nobody else can reach it:</p>${code("compose.yaml", `ports:\n  - "192.168.1.20:8443:8443"\n  - "100.101.5.12:8443:8443"`)}</details>`, key: "vpn" },
    { t: "Add the VPN to your other devices", why: "Install Tailscale on each phone or computer and sign in with the same account. Devices already linked switch over by themselves.", next: "I've done this", body: () => note("", "info", "Computers you manage need it too. For those, a tunnel is usually less work.") },
    { t: "Test it", why: "This tries the VPN route from a linked device.", body: () => check("final-vpn", [["VPN works at both ends", "Dana's phone and your server"], ["Your server answers", "18 ms"], ["This is your server", "It proved its identity key"], ["Encryption", "Encrypted between both ends, inside the VPN"]], fail === "wrong" ? WRONG : { ...DOWN, t: "The phone can't reach the VPN", d: "Tailscale is off on Dana's phone. Open Tailscale there and turn it on.", b: "I turned it on, check again" }), key: "final-vpn" },
  ];
  const SELF = [
    { t: "Which tunnel do you use?", why: "Pangolin is the easiest: it has its own setup page and gets certificates by itself.", next: "Continue", body: () => `<div role="radiogroup">${[["pangolin", "Pangolin"], ["frp", "frp"], ["rathole", "rathole"]].map(([k, l]) => pick("tool", k, "server-cog", l, { pangolin: "Web interface, uses WireGuard", frp: "One small program at each end", rathole: "Like frp, lighter" }[k], (S.away.tool || "pangolin") === k, k === "pangolin" ? `<span class="tag">Recommended</span>` : "")).join("")}</div><label class="f"><span>Address of your rented server</span><input class="in" id="vps" value="${esc(S.away.vps || "tunnel.contoso.example")}"></label>` },
    { t: "Put this on your rented server", why: "It's filled in already. Copy it, paste it, press Enter.", next: "I ran it", body: () => { const v = S.away.vps || "tunnel.contoso.example"; return { pangolin: code("In Pangolin, add a site, then a raw TCP resource", `Name: opendirectory\nPort: 8445`), frp: code("frps.toml", `bindPort = 7000\nauth.token = "kept-secret-made-by-opendirectory"`), rathole: code("server.toml", `[server]\nbind_addr = "0.0.0.0:2333"\n\n[server.services.opendirectory]\ntoken = "kept-secret-made-by-opendirectory"\nbind_addr = "0.0.0.0:8445"`) }[S.away.tool || "pangolin"] + `<p class="muted">Open port 8445 on ${esc(v)}. Nothing changes on your own router.</p>`; } },
    { t: "Your server connects by itself", why: "OpenDirectory runs the other end for you.", body: () => check("self", [["Tunnel program started", ""], ["Connected to your rented server", ""]]), key: "self" },
    finalStep("final-self"),
  ];
  const OTHER = [
    { t: "Paste the address", why: "The tunnel gives you one that starts with https://.", next: "Continue", body: () => `<label class="f"><span>Address</span><input class="in" id="oaddr" value="${esc(S.away.oaddr || "https://dc01.tail1234.ts.net")}"></label><p>Point the tunnel at this port on your server:</p>${code("Tailscale Funnel", "tailscale funnel --bg --tcp=443 tcp://localhost:8445")}${code("ngrok", "ngrok http https://localhost:8445")}` },
    finalStep("final-other"),
  ];
  const PROXY = [
    { t: "Before you start", why: "This way opens a port on your router and shows your home address to anyone who looks. Cloudflare Tunnel does neither.", next: "Continue anyway", body: () => `<button class="btn" data-act="method-now" data-v="cloudflare">Use Cloudflare Tunnel instead</button>` },
    { t: "Which address will you use?", why: "Its DNS record must point at your home.", next: "Continue", body: () => `<label class="f"><span>Address</span><input class="in" id="paddr" value="${esc(S.away.paddr || "od.contoso.example")}"></label>` },
    { t: "Add this to your reverse proxy", why: "It's filled in for Caddy. nginx and Traefik are under More options.", next: "I added it", body: () => { const a = S.away.paddr || "od.contoso.example"; return code("Caddyfile", `${a} {\n  reverse_proxy https://192.168.1.20:8445 {\n    transport http {\n      tls_insecure_skip_verify\n    }\n  }\n}`) + `<p class="muted small">Skipping that check is safe here: devices check your server's identity themselves, inside this connection.</p><details class="more"><summary>More options</summary>${code("nginx", `server {\n  listen 443 ssl;\n  server_name ${a};\n  location / {\n    proxy_pass https://192.168.1.20:8445;\n    proxy_http_version 1.1;\n    proxy_set_header Upgrade $http_upgrade;\n    proxy_set_header Connection "upgrade";\n    proxy_read_timeout 90s;\n  }\n}`)}${code("Traefik label", `traefik.http.routers.od.rule=Host(\`${a}\`)`)}</details>`; } },
    { t: "Open the port on your router", why: "Forward this one port to the computer that runs your reverse proxy. Forward nothing else.", next: "I opened it", body: () => code("Outside port", "443") + code("Send it to", "192.168.1.20, port 443") },
    finalStep("final-proxy"),
  ];
  function awayPage() {
    const A = S.away;
    if (A.finished) return `<div class="wiz"><section class="card hero"><div class="c">${ic("check")}</div><h2>${w("anywhere")} ✓</h2><p>Connected through ${METHODS[A.m].short}. Your linked devices already know the new address, so there's nothing to do on them.</p>${A.m === "cloudflare" && !A.manual ? note("w", "key-round", `<b>One last thing:</b> delete the setup token in Cloudflare. OpenDirectory has forgotten it.<br><button class="btn" style="margin-top:8px" data-act="open" data-v="cf">${ic("external-link")}Open the token page</button>`).replace('class="note', 'style="text-align:left" class="note') : ""}<div class="row"><button class="btn pri big" data-act="link">${w("link")}</button><button class="btn big" data-go="devices">Done</button></div></section></div>`;
    if (!A.asked) return A.on.length ? awaySettings() : `<div class="wiz"><section class="card hero"><div class="c q">${ic("globe")}</div><h2>Do you want to use OpenDirectory ${S.words === "plain" ? "away from home" : "from outside the network"}?</h2><p>Laptops, phones and managed computers then stay connected wherever they are. It takes about 5 minutes.</p><div class="row"><button class="btn pri big" data-act="yes">Yes</button><button class="btn big" data-act="notnow">Not now</button></div></section></div>`;
    if (A.i === 0) return `<div class="wiz"><section class="card"><div class="bd"><h2>How should it connect?</h2><p class="why">The recommended way is already selected. Your data is protected the same way whichever you pick.</p><div role="radiogroup" aria-label="Method">${pick("method", "cloudflare", METHODS.cloudflare.icon, METHODS.cloudflare.t, METHODS.cloudflare.s, A.m === "cloudflare", `<span class="tag">Recommended</span>`)}<details class="more" ${A.m !== "cloudflare" ? "open" : ""}><summary>More options</summary>${Object.keys(METHODS).slice(1).map((k) => pick("method", k, METHODS[k].icon, METHODS[k].t, METHODS[k].s, A.m === k, A.on.includes(k) ? `<span class="tag g">On</span>` : "")).join("")}</details></div>${A.m === "cloudflare" ? `<details class="more"><summary>Set Cloudflare up by hand instead</summary><label class="opt"><input type="checkbox" id="manual" ${A.manual ? "checked" : ""}><span>Show me each setting<small>Same result, no setup token. 7 steps instead of 5.</small></span></label></details>` : ""}</div><div class="wfoot"><button class="btn" data-act="aback">Back</button><button class="btn pri" data-act="anext">Continue</button></div></section></div>`;
    const steps = METHODS[A.m].steps(), s = steps[A.i - 1], last = A.i === steps.length, body = s.body();
    const ready = !s.key || done(s.key);
    return `<div class="wiz">${progress(A.i, steps.length)}<section class="card"><div class="bd"><h2>${s.t}</h2><p class="why">${s.why}</p>${body}</div><div class="wfoot"><button class="btn" data-act="aback">Back</button><button class="btn pri" data-act="anext" ${ready ? "" : "disabled"}>${last ? "Finish" : s.next || "Continue"}</button></div></section><p class="muted" style="text-align:center">Your progress is saved. You can leave and come back.</p></div>`;
  }
  const awaySettings = () => `<div class="ph"><div><h1>${w("away")}</h1><p>Devices try your home network first, then a VPN, then a public address. They switch by themselves.</p></div><button class="btn" data-act="yes">${ic("plus")}Add another way</button></div><section class="card"><table><tbody>${S.away.on.map((m) => `<tr class="plain"><td class="main"><b>${METHODS[m].t}</b><div class="muted small">${m === "cloudflare" ? `od-api.${host()}` : m === "vpn" ? "100.101.5.12" : "Working"}</div></td><td><span class="tag">Working</span></td><td class="act"><button class="btn" data-act="offm" data-v="${m}">Turn off</button></td></tr>`).join("")}</tbody></table></section><section class="card"><div class="auto">${ic("eye-off")}<div><b>Never use a public address</b><div class="muted">This Admin Center then connects through your home network or VPN only.</div></div><button class="sw" style="width:auto" role="switch" aria-checked="${!!S.away.never}" aria-label="Never use a public address" data-act="never"><i></i></button></div></section>`;

  /* ---------- test ---------- */
  function testPage() {
    const on = S.away.on, pub = on.some((m) => m !== "vpn"), vpn = on.includes("vpn"), bad = pub && !S.away.never && (fail === "down" || fail === "wrong");
    const via = pub && !S.away.never ? METHODS[on.find((m) => m !== "vpn")].short : vpn ? "Tailscale" : "Home";
    const rows = [
      [w("home"), "ok", "Your server answers in 2 ms"],
      ["VPN", vpn ? "ok" : "off", vpn ? "Tailscale works at both ends" : "Not set up. You don't need it."],
      [w("Away"), !pub ? "off" : S.away.never ? "off" : fail === "down" ? "no" : "ok", !pub ? "Not set up, so this only works at home" : S.away.never ? "Turned off for this app" : fail === "down" ? "It doesn't answer. The tunnel on your server has stopped." : "Answers in 41 ms", !pub ? ["away", "Set it up"] : fail === "down" ? ["", "Restart the tunnel"] : null],
      ["This is your server", fail === "wrong" && bad ? "no" : "ok", fail === "wrong" && bad ? "Another machine answered at that address. Nothing was sent to it." : "It proved its identity key", fail === "wrong" && bad ? ["", "Point the address at this server"] : null],
      ["This device is approved", "ok", "Office desktop, full app"],
      [w("gate"), pub ? "ok" : "off", pub ? "Strangers are blocked before they reach your server" : "Only needed with a public address"],
      ["Encryption", "ok", "Encrypted between this device and your server"],
      [w("sync"), "ok", "Up to date, 4 seconds ago"],
    ];
    return `<div class="wiz"><div class="ph"><div><h1>Test connection</h1><p>Between this device and ${w("server")}, checked just now.</p></div><button class="btn" data-act="again">${ic("refresh-cw")}Test again</button></div><section class="card"><div class="route">${ic(bad ? "triangle-alert" : "circle-check")}<div><b style="font-size:15px">${bad ? "Works at home, but not away" : "Connected through: Home"}</b><div class="muted">${bad ? "One thing needs fixing below." : on.length ? `Away from this network it uses ${via}.` : "Only on this network."}</div></div></div><div style="padding:0 16px;border-top:1px solid var(--line)"><ul class="chk">${rows.map(([t, st, d, fx]) => `<li class="${st}"><span class="st">${{ ok: "✓", no: "!", off: "–" }[st]}</span><span class="t"><b style="font-weight:500">${t}</b><small>${d}</small></span>${fx ? `<button class="btn ${st === "no" ? "pri" : ""}" ${fx[0] ? `data-go="${fx[0]}"` : `data-act="unfail"`}>${fx[1]}</button>` : ""}</li>`).join("")}</ul></div></section>
    ${tech([["Channel", "TLS 1.3 inside the tunnel, X25519MLKEM768"], ["Identity", "Pinned server identity key"], ["Order tried", "LAN, VPN, public address, 300 ms apart"]])}</div>`;
  }

  /* ---------- troubleshooting ---------- */
  const TROUBLE = [
    ["It works at home but not away", "The device has no route from outside, or the tunnel stopped.", "Run the test. It names the part that failed.", ["test", "Test connection"]],
    ["It keeps asking me to sign in", "The device's clock is wrong, or its approval was removed.", "Set the clock to automatic. If it still asks, link the device again.", ["link", "Link it again"]],
    ["It says \"This isn't your server\"", "Something else answered at your address, so the app refused to talk to it.", "If you moved or reinstalled the server, restore its backup so it keeps its identity. If not, don't continue.", ["test", "Test connection"]],
    ["The gate blocks a device", "Its certificate for the gate expired or was removed.", "Bring it home once and it renews by itself. Or link it again.", ["devices", "Open linked devices"]],
    ["Large uploads or updates stop", "Some tunnels cut off big transfers.", "Nothing is lost. OpenDirectory sends them in smaller parts and carries on where it stopped.", ["test", "Test connection"]],
    ["Remote desktop stutters", "The public route is slower than a direct one.", "A VPN is usually faster, because it can connect the two devices directly.", ["away", "Add a VPN"]],
    ["I lost a device", "Someone else may have it.", "Mark it as lost. It's cut off at once, and its keys stop working.", ["devices", "Open linked devices"]],
    ["I lost my recovery words", "They restore your directory if every device is gone. The server can't show them again.", "While one approved device still works, you can make new words. The old ones stop working.", ["words", "Make new words"]],
    ["I want to change provider", "Nothing depends on the one you use now.", "Add the new one first, test it, then turn the old one off. Nobody has to link again.", ["away", "Add another way"]],
  ];
  const helpPage = () => `<div class="ph"><div><h1>Fix a problem</h1><p>Pick what you see.</p></div></div><section class="card">${TROUBLE.map(([t, a, b, [g, l]], i) => `<details style="border-bottom:${i < TROUBLE.length - 1 ? 1 : 0}px solid var(--line);padding:4px 16px"><summary style="cursor:pointer;padding:10px 0;font-size:14px">${t}</summary><p style="margin:0 0 4px"><b>What happened:</b> ${a}</p><p><b>What to do:</b> ${b}</p><button class="btn pri" style="margin:10px 0 14px" ${["link", "words"].includes(g) ? `data-act="${g}"` : `data-go="${g}"`}>${l}</button></details>`).join("")}</section>`;

  /* ---------- command line ---------- */
  const CLI = {
    "link-code": () => `Link a device to Contoso directory\n\n  Code         ${CODE}   (works once, 10 minutes)\n  Address      https://192.168.1.20:8443${S.away.on.includes("cloudflare") ? `\n               https://od-api.${host()}` : ""}\n  Fingerprint  4F9A 61D2 0B7E 33C8 … C107\n\n  [ a QR code is drawn here ]\n\nWaiting for the new device. Both screens must show the same 6 digits.`,
    status: () => `Contoso directory is running\n\n  ${w("home").padEnd(26)}working\n  ${"VPN".padEnd(26)}${S.away.on.includes("vpn") ? "working, Tailscale" : "not set up"}\n  ${w("Away").padEnd(26)}${S.away.on.some((m) => m !== "vpn") ? "working" : "not set up"}\n  ${"Linked devices".padEnd(26)}${S.devices.length}`,
    test: () => `✓ ${w("home")}\n${S.away.on.length ? `✓ ${w("Away")}` : `– ${w("Away")}: not set up\n  To set it up: opendirectory-server away`}\n✓ This is your server\n✓ Encryption\n✓ ${w("sync")}`,
    devices: () => S.devices.map((d) => `${String(d.id).padEnd(4)}${d.name.padEnd(24)}${d.perm.padEnd(26)}${d.seen}`).join("\n"),
    revoke: () => `Remove LT-AVERY-01? It's cut off at once and must be linked again.\nType its name to confirm: LT-AVERY-01\n✓ Removed`,
    away: () => `Do you want to use OpenDirectory away from home? [Y/n] y\n\nStep 1 of 5  Protect your Cloudflare account\n  Add a passkey or security key at dash.cloudflare.com\n  Whoever controls it controls your connection.\n\nPress Enter when it's done, or type "more" for other ways.`,
  };
  const cliPage = () => { const k = S.cmd || "link-code"; return `<div class="ph"><div><h1>Command line</h1><p>For servers without a screen. Same words and same steps as here.</p></div></div><div class="tabs">${Object.keys(CLI).map((c) => `<button class="${k === c ? "on" : ""}" data-act="cmd" data-v="${c}">${c}</button>`).join("")}</div><div class="term" style="overflow-x:auto;white-space:pre">$ opendirectory-server ${k}${k === "revoke" ? " 3" : ""}\n\n${esc(CLI[k]())}</div>`; };

  /* ---------- shell ---------- */
  const NAV = () => [["devices", "link", w("linked")], ["away", "globe", w("away")], ["test", "activity", "Test connection"], ["help", "life-buoy", "Fix a problem"], ["cli", "terminal", "Command line"]];
  const PAGES = { devices: devicesPage, link: linkPage, away: awayPage, test: testPage, help: helpPage, cli: cliPage };
  function render(keep) {
    const m = $("#main"), top = m.scrollTop, open = $$("details[open] > summary", m).map((x) => x.textContent), f = document.activeElement?.id, sel = document.activeElement?.selectionStart;
    pending = null;
    m.innerHTML = `<div class="page">${PAGES[S.route]()}</div>`;
    if (keep) { $$("details", m).forEach((d) => { if (open.includes(d.firstElementChild.textContent)) d.open = true; }); m.scrollTop = top; if (f && $("#" + f)) { const e = $("#" + f); e.focus(); if (f === "q") e.setSelectionRange(sel, sel); } } else m.scrollTop = 0;
    const cur = S.route === "link" ? "devices" : S.route;
    $("#side").innerHTML = `<div class="brand"><div class="logo">${ic("folder-tree")}</div><div><b>Contoso</b><span>OpenDirectory</span></div></div>` + NAV().map(([k, i, l]) => `<a href="#" class="${cur === k ? "on" : ""}" data-go="${k}" title="${l}">${ic(i)}<span>${l}</span></a>`).join("");
    $("#bnav").innerHTML = NAV().slice(0, 4).map(([k, i], n) => `<a href="#" class="${cur === k ? "on" : ""}" data-go="${k}">${ic(i)}${["Devices", "Away", "Test", "Fix"][n]}</a>`).join("");
    icons(); save();
    if (pending) runCheck(...pending); else clearInterval(timer);
  }
  let cd = 0;
  const go = (r) => { close(); if (r === "away" && S.away.finished) { S.away.finished = false; S.away.asked = false; } S.route = r; render(); };
  const take = () => { for (const [id, k] of [["domain", "domain"], ["vps", "vps"], ["oaddr", "oaddr"], ["paddr", "paddr"]]) { const e = $("#" + id); if (e) S.away[k] = e.value.trim() || S.away[k]; } };
  const ACT = {
    close, filter: (v) => { S.filter = v; render(true); }, open: (v) => v === "cf" ? toast("In the real app this opens Cloudflare. Nothing to do in the mockup.") : deviceSheet(v),
    rename: (v) => { const d = S.devices.find((x) => x.id === +v); d.name = $("#rename").value.trim() || d.name; close(); render(true); toast("Saved"); },
    upgrade: (v) => confirmYou("Upgrade security", "The device keeps working while its key is replaced.", "do-upgrade", v, "Upgrade"),
    "do-upgrade": (v) => { const d = S.devices.find((x) => x.id === +v); d.old = false; d.key = "Hardware key"; close(); render(true); toast(`${d.name} now uses a stronger key`); },
    "ask-remove": (v) => confirmYou("Remove this device?", "It's cut off right away. To use it again, link it again.", "remove", v, "Remove"),
    "ask-lost": (v) => confirmYou("Mark it as lost?", "It's cut off right away, its keys stop working, and your other devices are told.", "remove", v, "Mark as lost"),
    remove: (v) => { const d = S.devices.find((x) => x.id === +v); S.devices = S.devices.filter((x) => x !== d); close(); render(true); toast(`${d.name} was cut off`); },
    link: () => { close(); S.link = null; clearInterval(cd); S.route = "link"; render(); },
    kind: (v) => { S.link.kind = v; S.link.perm = null; render(true); }, how: (v) => { S.link.how = v; render(); }, os: (v) => { S.link.os = v; render(true); }, perm: (v) => { S.link.perm = v; render(true); },
    showqr: () => { S.link.shown = true; render(true); let s = 600; clearInterval(cd); cd = setInterval(() => { const e = $("#cd"); if (!e) return clearInterval(cd); s--; e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 1000); },
    newcode: () => { setFail(""); render(); }, bulk: () => toast("Code for up to 50 computers made. It works on this network or your VPN only."),
    lnext: () => { S.link.i++; render(); }, lback: () => { if (S.link.i === 0) go("devices"); else { S.link.i--; render(); } }, devgo: () => { S.link.i = 2; render(); },
    nomatch: () => { setFail(""); S.link.i = 1; S.link.shown = false; render(); sheet("Stopped, nothing was linked", "Different codes can mean another device answered instead of yours.", "<p>Try again with a new code. If it keeps happening, use a different network, such as your phone's own connection.</p>", `<button class="btn pri" data-act="close">Try again</button>`); },
    deny: () => { toast("Not allowed. Nothing was linked."); go("devices"); },
    approve: () => confirmYou(`Approve ${KINDS[S.link.kind].dev}`, "Letting a device in is a risky action, so confirm it's you.", "do-approve", "", "Approve"),
    "do-approve": () => { const L = S.link, K = KINDS[L.kind]; let name = K.dev, n = 2; while (S.devices.some((d) => d.name === name)) name = `${K.dev} ${n++}`; S.devices.unshift({ id: Math.max(0, ...S.devices.map((d) => d.id)) + 1, name, icon: K.icon, type: K.type, group: K.group, perm: L.perm || PERMS[L.kind][0], route: "Home", key: K.key, by: "Dana, on Office desktop", seen: "Now" }); L.i = 4; close(); render(); },
    yes: () => { S.away.asked = true; S.away.i = 0; checks = {}; render(); }, notnow: () => { toast("You can turn this on any time from Linked devices."); go("devices"); },
    method: (v) => { S.away.m = v; render(true); }, "method-now": (v) => { S.away.m = v; S.away.i = 1; render(); }, tool: (v) => { take(); S.away.tool = v; render(true); },
    tok: () => { S.away.tok = true; render(); }, cfgo: () => { S.away.go = true; render(); },
    anext: () => { take(); const A = S.away; if (A.i === 0 && A.m === "home") { S.away = { ...fresh().away }; toast("Staying on this network only"); return go("devices"); } if (A.i === 0) { A.tok = A.go = false; checks = {}; } const n = METHODS[A.m].steps().length; if (A.i === n) { if (!A.on.includes(A.m)) A.on.push(A.m); A.finished = true; A.asked = false; A.i = 0; A.tok = A.go = false; } else A.i++; render(); },
    aback: () => { take(); if (S.away.i === 0) S.away.asked = false; else S.away.i--; render(); },
    offm: (v) => { S.away.on = S.away.on.filter((m) => m !== v); render(); toast("Turned off. Devices use the next route."); }, never: () => { S.away.never = !S.away.never; render(true); },
    fixed: (v) => { setFail(""); checks[v].state = "run"; render(true); }, unfail: () => { setFail(""); render(true); toast("Fixed"); }, again: () => { render(true); toast("Tested just now"); },
    words: () => confirmYou("Make new recovery words?", "The old words stop working.", "do-words", "", "Continue"), "do-words": () => { close(); toast("The recovery words screens come in a separate mockup."); },
    cmd: (v) => { S.cmd = v; render(true); },
  };
  const setFail = (v) => { fail = v; $("#fail").value = v; };
  const theme = () => { const v = $("#themes").value || document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); document.documentElement.classList.toggle("dark", v === "dark"); };
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-copy]"); if (c) { navigator.clipboard?.writeText(c.dataset.copy).then(() => toast("Copied"), () => toast("Select the text and copy it")); return; }
    const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); return go(g.dataset.go); }
    const a = e.target.closest("[data-act]"); if (a) return ACT[a.dataset.act](a.dataset.v);
    if (e.target.classList.contains("scrim")) close();
  });
  document.addEventListener("input", (e) => { if (e.target.id === "q") { S.q = e.target.value; render(true); } if (e.target.id === "tok" && e.target.value.length > 7) { e.target.value = ""; ACT.tok(); } });
  document.addEventListener("change", (e) => { if (e.target.id === "manual") { S.away.manual = e.target.checked; save(); } if (["domain", "vps", "oaddr", "paddr"].includes(e.target.id)) { take(); save(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); if (e.key === "Enter" && e.target.matches(".sheet input")) $(".sheet footer .pri")?.click(); });
  $("#fail").onchange = (e) => { fail = e.target.value; checks = {}; render(true); };
  $("#words").onchange = (e) => { S.words = e.target.value; render(true); }; $("#words").value = S.words;
  $("#themes").onchange = theme; matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme); new MutationObserver(theme).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  $("#reset").onclick = () => { S = fresh(); checks = {}; setFail(""); $("#words").value = "plain"; close(); render(); };
  theme(); render();
}
