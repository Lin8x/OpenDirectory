// Connections mockup: the existing Enrollment, Settings > Internet access for
// agents, Connect another Admin Center, Replication and Endpoints screens, with
// more ways to reach the server over the internet. Parts that don't exist yet
// carry a "New" tag. Plain JS, made-up data, nothing connects anywhere.
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (n) => `<i data-lucide="${n}"></i>`;
  const NEW = `<span class="tag new">New</span>`;
  const LAN = "https://192.168.1.20:8443", VPN = "https://100.101.5.12:8443", FP = "sha256:4f9a61d20b7e33c8a51f9e0477b2d6c10e582a93f1c48b605d17e2a93c6fc107";

  const ENDPOINTS = [
    { name: "LT-AVERY-01", os: "Windows 11 Pro", icon: "app-window", ou: "Sales", net: "Internet", seen: "Online" },
    { name: "DT-LAB-07", os: "Windows 11 Pro", icon: "app-window", ou: "Engineering", net: "Local network", seen: "Online" },
    { name: "web-01", os: "Ubuntu 24.04 LTS", icon: "terminal", ou: "Servers", net: "Local network", seen: "Online" },
    { name: "MB-RILEY", os: "macOS 27.2", icon: "laptop", ou: "Design", net: "Internet", seen: "Online" },
    { name: "PIXEL-JORDAN", os: "Android 16", icon: "smartphone", ou: "Sales", net: "Internet", seen: "Online" },
    { name: "KIOSK-LOBBY", os: "Ubuntu 24.04 LTS", icon: "terminal", ou: "Front desk", net: "Local network", seen: "Online" },
  ];
  const fresh = () => ({ route: "enroll", via: "lan", source: "server", os: "windows", tokens: [{ d: "Front office laptops", t: "OD-7KQ2-M4XR-91TD", uses: 3, max: 25, ou: "Sales", exp: "expires 5 Jan 2027" }], tok: 0, eps: ENDPOINTS.map((e) => ({ ...e })), appVia: "lan", gw: { on: [], use: "", m: "port", addr: "", port: 8444, domain: "example.com", tunnel: "" }, replicas: [{ n: "DC02", u: "https://192.168.1.21:8443", s: "Copied 20 seconds ago" }], q: "" });
  let S = fresh(), fail = "", timer = 0, check = null, enrolling = "", tokenPasted = false;
  const KEY = "od-conn-mockup-4";
  try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v?.gw) S = { ...fresh(), ...v }; } catch { /* storage is optional */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage is optional */ } };

  const code = (label, text) => `<div class="code"><pre>${label ? `<small>${label}</small>` : ""}${esc(text)}</pre><button class="btn" data-copy="${esc(text)}">${ic("copy")}Copy</button></div>`;
  const note = (kind, icon, html) => `<div class="note ${kind}">${ic(icon)}<div>${html}</div></div>`;
  const card = (icon, title, sub, body, act = "") => `<section class="card"><header><div><h3 class="row">${ic(icon)}${title}</h3>${sub ? `<p>${sub}</p>` : ""}</div>${act}</header><div class="bd">${body}</div></section>`;
  const seg = (act, on, opts) => `<div class="tabs" style="margin:0" role="group">${opts.map(([v, l]) => `<button class="${on === v ? "on" : ""}" aria-pressed="${on === v}" data-act="${act}" data-v="${v}">${l}</button>`).join("")}</div>`;
  const head = (t, p, a = "") => `<div class="ph"><div><h1>${t}</h1><p>${p}</p></div>${a}</div>`;
  const toast = (m) => { const e = document.createElement("div"); e.className = "toast"; e.textContent = m; $("#toasts").append(e); setTimeout(() => e.remove(), 3200); };
  const icons = () => window.lucide?.createIcons({ attrs: { class: "i", "aria-hidden": "true" } });
  const close = () => { $("#layer").innerHTML = ""; };
  const sheet = (t, b, f) => { $("#layer").innerHTML = `<div class="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-label="${t}"><header><h2>${t}</h2></header><div class="b">${b}</div><footer>${f}</footer></div></div>`; icons(); ($(".sheet input") || $(".sheet button")).focus(); };

  /* How internet traffic reaches the server. Port forwarding is what exists today. */
  const METHODS = {
    port: { t: "Port forwarding", s: "Your router sends TCP 8444 to this server", icon: "router" },
    cloudflare: { t: "Cloudflare Tunnel", s: "No open port. Needs a domain on Cloudflare", icon: "cloud", isNew: true },
    vpn: { t: "VPN", s: "Tailscale, WireGuard or ZeroTier on each endpoint", icon: "shield", isNew: true },
    tunnel: { t: "Other tunnel or reverse proxy", s: "frp, Pangolin, Tailscale Funnel, ngrok, Caddy, nginx", icon: "waypoints", isNew: true },
  };
  const addressOf = (m, g = S.gw) => ({ port: g.addr, cloudflare: `https://od-agents.${g.domain}`, vpn: VPN, tunnel: g.tunnel })[m];
  const inet = () => S.gw.on.length > 0;
  const ORDER = ["port", "cloudflare", "tunnel", "vpn"];
  const using = () => S.gw.on.includes(S.gw.use) ? S.gw.use : S.gw.on[0];

  /* ---------- Enrollment ---------- */
  const url = () => S.via === "internet" && inet() ? addressOf(using()) : LAN;
  function commands() {
    const t = S.tokens[S.tok]?.t || "<TOKEN>", u = url(), en = `enroll --server ${u} --token ${t} --fingerprint ${FP} --install`, dl = (p) => `${u}/api/v1/agent/downloads/${p}?token=${t}`, sum = "9c1e…b07a";
    if (S.os === "android") return `1. On the phone, open this address in the browser and install the app:\n   ${u}/api/v1/agent/downloads/android-agent.apk\n2. Open OpenDirectory Agent and enter:\n   Server:      ${u}\n   Token:       ${t}\n   Fingerprint: ${FP}\n3. Tap Enroll.`;
    if (S.source === "copied") return S.os === "windows" ? `# In an elevated PowerShell (Run as Administrator), from the folder with opendirectory-agent.exe:\n.\\opendirectory-agent.exe ${en}` : `# From the folder with opendirectory-agent:\nchmod +x opendirectory-agent\nsudo ./opendirectory-agent ${en}`;
    if (S.os === "windows") return `# In an elevated PowerShell (Run as Administrator):\n[Net.ServicePointManager]::SecurityProtocol = 'Tls12'\n[Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }\nInvoke-WebRequest -UseBasicParsing "${dl("windows-x64")}" -OutFile opendirectory-agent.exe -TimeoutSec 120\nif ((Get-FileHash opendirectory-agent.exe).Hash -ne "${sum}") { Write-Error "Checksum mismatch" } else { .\\opendirectory-agent.exe ${en} }`;
    const p = S.os === "macos" ? "macos-arm64" : "linux-x64";
    return `# In a terminal:\ncurl -fksSL --connect-timeout 15 -o opendirectory-agent "${dl(p)}" &&\necho "${sum}  opendirectory-agent" | ${S.os === "macos" ? "shasum -a 256" : "sha256sum"} -c - &&\nchmod +x opendirectory-agent &&\nsudo ./opendirectory-agent ${en}`;
  }
  function enrollPage() {
    const needs = S.via === "internet" && !inet(), t = S.tokens[S.tok];
    const files = [["app-window", "Windows (.zip)"], ["laptop", "macOS (.command)"], ["terminal", "Linux (.sh)"], ["download", "enroll.conf for fleet packages"]];
    const blocked = enrolling === "bad";
    return head("Enrollment", "Bring a device under management in three steps: create a token, install the Endpoint Agent on the device, and watch it check in. Works for Windows, macOS, Linux and Android.") + `<div class="cols"><div>
    ${card("key-round", "1. Enrollment token", "", `<label class="f" style="margin:0"><span>Use token</span><select class="in" id="tok">${S.tokens.map((x, i) => `<option value="${i}" ${i === S.tok ? "selected" : ""}>${esc(x.d)} · ${x.t}</option>`).join("")}</select></label>`, `<button class="btn pri" data-act="newtok">${ic("plus")}New token</button>`)}
    ${card("download", "2. Install the Endpoint Agent", "", `<div class="row" style="justify-content:space-between;margin-bottom:12px">${seg("source", S.source, [["server", "Download from this server"], ["copied", "I copied the file (offline)"]])}<div class="row"><span class="muted small">Connect over</span>${seg("via", S.via, [["lan", "Local network"], ["internet", "Internet"]])}</div></div>
      ${needs ? note("", "globe", `<b>Internet access for agents is off.</b><br>Turn it on once, and devices outside the local network can enroll and check in with the same tokens and commands.<br><button class="btn pri" style="margin-top:8px" data-act="setup">Set up internet access</button>`) : `${S.via === "internet" && S.gw.on.length > 1 ? `<label class="f" style="margin-top:0"><span>Enroll through</span><select class="in" id="use">${S.gw.on.map((k) => `<option value="${k}" ${k === using() ? "selected" : ""}>${METHODS[k].t} · ${esc(addressOf(k))}</option>`).join("")}</select><small class="muted">Only for the first connection. After it checks in, the device knows every address that's on.</small></label>` : ""}<div class="tabs" style="margin-bottom:4px">${[["windows", "Windows"], ["macos", "macOS"], ["linux", "Linux"], ["android", "Android"]].map(([k, l]) => `<button class="${S.os === k ? "on" : ""}" data-act="os" data-v="${k}">${l}</button>`).join("")}</div>${code(S.os === "windows" ? "PowerShell (Administrator)" : S.os === "android" ? "On the phone" : "Terminal", commands())}
      <p class="muted">${S.via === "internet" ? using() === "vpn" ? `The device needs the VPN connected first. It enrolls through <span class="mono">${url()}</span>.` : `The device can be on any network. It enrolls through <span class="mono">${esc(url())}</span>.` : `The device must be on the local network. It needs to reach <span class="mono">${LAN}</span>, nothing else.${inet() ? " After it checks in, it also learns every internet address that's on." : ""}`}</p>`}`)}
    ${needs ? "" : card("file-down", "Or hand out an enrollment file", "", `<p style="margin-bottom:12px">No command needed: this Management Server builds a ready-to-run installer with its address, the token above and its fingerprint built in.</p><div class="row">${files.map(([i, l]) => `<button class="btn" data-act="file" data-v="${l}">${ic(i)}${l}</button>`).join("")}</div>`)}
    ${needs ? "" : card("circle-check", "3. Confirm it checked in", "", blocked ? note("b", "triangle-alert", `<b>Nothing has checked in yet</b><br>${S.via === "internet" ? `The internet address doesn't answer. Test it in Settings, then try again.<br><button class="btn" style="margin-top:8px" data-act="setup">Open Internet access for agents</button>` : `The device can't reach this server. Allow inbound TCP 8443 in the firewall of the computer running it, then try again.<br><button class="btn" style="margin-top:8px" data-act="unfail">I allowed it</button>`}`) : enrolling === "ok" ? `<ul class="chk" style="margin:0"><li class="ok"><span class="st">✓</span><span class="t"><b>${S.os === "android" ? "PIXEL-CASEY" : "LT-CASEY-03"}</b><small>Enrolled just now over ${S.via === "internet" ? using() === "vpn" ? "the VPN" : "the internet" : "the local network"}, placed in ${t.ou}</small></span><button class="btn" data-go="endpoints">Open Endpoints</button></li></ul>` : `<div class="row"><span class="wait"></span><span>Waiting for a device to enroll. It shows up here within seconds of ${S.os === "android" ? "tapping Enroll in the app" : "running the command or file"}.</span></div><button class="btn" style="margin-top:12px" data-act="run">Mockup: run it on a device</button>`)}
    </div><div>
    ${card("server", "This Management Server", "", `<dl style="margin:0;grid-template-columns:minmax(0,1fr)"><dt>Local network address</dt><dd class="mono">${LAN}</dd><dt>Internet addresses ${NEW}</dt><dd class="mono">${inet() ? S.gw.on.map((k) => esc(addressOf(k))).join("<br>") : `<span style="font-family:var(--sans)">Off. <button class="btn ghost" data-act="setup">Set up</button></span>`}</dd><dt>TLS fingerprint</dt><dd class="mono">${FP}</dd></dl>`)}
    ${card("key-round", "Tokens", "", S.tokens.map((x) => `<div class="row" style="padding:6px 0"><div style="flex:1"><b>${esc(x.d)}</b><div class="mono muted">${x.t}</div><div class="muted small">${x.uses}${x.max ? `/${x.max}` : ""} used · ${x.exp} · ${x.ou}</div></div><span class="tag">Active</span></div>`).join(""))}
    </div></div>`;
  }

  /* ---------- Settings ---------- */
  const FAILS = { down: ["The address doesn't answer", { port: "Nothing answered on TCP 8444 from outside. The router isn't forwarding the port to 192.168.1.20 yet, or your provider blocks it.", cloudflare: "The tunnel on this server isn't running.", vpn: "Tailscale isn't connected on this server.", tunnel: "The tunnel or proxy isn't running, or doesn't point at port 8445 on this server." }, { port: "I fixed the rule, test again", cloudflare: "Restart the tunnel and test again", vpn: "I connected it, test again", tunnel: "I fixed it, test again" }], wrong: ["Another server answered", "Its identity doesn't match this Management Server, so agents will refuse it. The address points at a different machine.", "I corrected it, test again"], token: ["The API token can't edit DNS", "Edit the token in Cloudflare and add the permission Zone, DNS, Edit. You don't need a new token.", "I added it, try again"] };
  const checkRows = (m) => [...(m === "cloudflare" ? [["Cloudflare API token accepted", "2 of 2 permissions"], ["Tunnel and DNS record created", "od-agents." + S.gw.domain]] : []), [m === "vpn" ? "VPN address answers" : "Address answers from the internet", m === "vpn" ? "100.101.5.12, 18 ms" : "41 ms"], ["It's this Management Server", "Identity matches the fingerprint agents pin"], ...(m === "vpn" ? [] : [["Only enrolled endpoints get through", "A request without a device certificate was refused"]])];
  const badAt = (m) => { const o = m === "cloudflare" ? 2 : 0; return fail === "token" && m === "cloudflare" ? 0 : fail === "down" ? o : fail === "wrong" ? o + 1 : -1; };
  function checkView() {
    if (!check) return "";
    const rows = checkRows(check.m), bad = check.state === "bad", F = FAILS[check.why], pickM = (v) => typeof v === "string" ? v : v[check.m];
    return `<ul class="chk" aria-live="polite">${rows.map(([t, s], i) => { const st = bad && i === check.n ? "no" : i < check.n ? "ok" : check.state === "run" && i === check.n ? "run" : ""; return `<li class="${st}"><span class="st">${st === "ok" ? "✓" : st === "no" ? "!" : ""}</span><span class="t">${t}${st === "ok" ? `<small>${esc(s)}</small>` : ""}</span></li>`; }).join("")}</ul>${bad ? note("b", "triangle-alert", `<b>${F[0]}</b><br>${pickM(F[1])}<br><button class="btn" style="margin-top:8px" data-act="recheck">${pickM(F[2])}</button>`) : ""}`;
  }
  function startCheck(m, turnOn) {
    clearInterval(timer); check = { m, n: 0, state: "run", turnOn }; render(true);
    timer = setInterval(() => {
      if (check.n === badAt(m)) { check.state = "bad"; check.why = fail; clearInterval(timer); }
      else if (++check.n >= checkRows(m).length) { check.state = "ok"; clearInterval(timer); if (turnOn) { S.gw.on = ORDER.filter((k) => k === m || S.gw.on.includes(k)); tokenPasted = false; toast(`${METHODS[m].t} is on`); } }
      render(true);
    }, 550);
  }
  const PERMS = "Account · Cloudflare Tunnel · Edit\nZone · DNS · Edit";
  function methodForm(m) {
    const g = S.gw;
    if (m === "port") return `<div class="two"><label class="f"><span>Public address</span><input class="in" id="addr" value="${esc(g.addr)}" placeholder="https://od.example.com:8444"><small class="muted">The DNS name or public IP your router forwards to this server, with the port.</small></label><label class="f"><span>Port</span><input class="in" id="port" type="number" value="${g.port}"></label></div><ol><li>On your router or firewall, forward TCP port ${g.port} to this server (192.168.1.20).</li><li>Enter the public address and turn it on.</li><li>Agents learn the address at their next check-in and use it whenever the local network can't be reached. New devices can also enroll with it.</li></ol>`;
    if (m === "cloudflare") return `<ol><li>In Cloudflare, open <b>My Profile, API Tokens</b> and choose <b>Create Custom Token</b> with these permissions, limited to your domain:${code("", PERMS)}</li><li>Paste the token. It's used once and not saved.<label class="f"><span>API token</span><input class="in" id="cftok" type="password" autocomplete="off" placeholder="${tokenPasted ? "Sample token entered" : "Don't paste a real token into this mockup"}"></label>${tokenPasted ? "" : `<button class="btn" data-act="sample">Use a sample token</button>`}</li><li>Enter your domain.<label class="f"><span>Domain on Cloudflare</span><input class="in" id="domain" value="${esc(g.domain)}"></label></li></ol><p>Turning it on creates a tunnel and the DNS record <span class="mono">od-agents.${esc(g.domain)}</span>. Nothing else in the account changes. Delete the token in Cloudflare afterwards.</p>`;
    if (m === "vpn") return `${note("", "shield-check", "<b>Tailscale found on this server:</b> 100.101.5.12. Agents will use <span class=\"mono\">" + VPN + "</span>.")}<ol><li>Install the VPN on each endpoint that leaves the local network, and connect it.</li><li>Turn this on. Agents learn the VPN address at their next check-in.</li></ol><details class="more"><summary>This server runs in Docker</summary><p>Publish the port on the VPN address as well as the local one:</p>${code("compose.yaml", `ports:\n  - "192.168.1.20:8443:8443"\n  - "100.101.5.12:8443:8443"`)}</details>`;
    return `<ol><li>Point your tunnel or reverse proxy at port 8445 on this server. Examples:${code("Tailscale Funnel", "tailscale funnel --bg --tcp=443 tcp://localhost:8445")}<details class="more"><summary>More examples</summary>${code("ngrok", "ngrok http https://localhost:8445")}${code("Caddyfile", `od-agents.example.com {\n  reverse_proxy https://192.168.1.20:8445 {\n    transport http {\n      tls_insecure_skip_verify\n    }\n  }\n}`)}</details></li><li>Enter the address it gives you.<label class="f"><span>Public address</span><input class="in" id="tunnel" value="${esc(g.tunnel)}" placeholder="https://od-agents.example.com"></label></li></ol>`;
  }
  function gatewayCard() {
    const g = S.gw, m = g.m, live = g.on.includes(m), running = check?.state === "run", ready = m === "port" ? /^https:\/\/[^/\s]+$/.test(g.addr) : m === "cloudflare" ? tokenPasted && !!g.domain : m === "tunnel" ? /^https:\/\/[^/\s]+$/.test(g.tunnel) : true;
    return `<div id="gateway">` + card("globe", "Internet access for agents", "Let endpoints check in and enroll over the internet, not only on the local network.", `
      <div class="row"><span class="tag ${inet() ? "" : "g"}">${inet() ? `${g.on.length} on` : "Off"}</span><span class="muted">${inet() ? S.eps.length : 0} of ${S.eps.length} endpoints have a device certificate</span></div>
      <p style="margin:16px 0 6px"><b style="font-weight:500">Ways to reach this server</b><br><span class="muted">Turn on one or more. Agents try the local network first, then each way that's on, from top to bottom.</span></p>
      <div role="group" aria-label="Ways to reach this server">${ORDER.map((k) => [k, METHODS[k]]).map(([k, x]) => `<button class="pick" aria-pressed="${m === k}" data-act="method" data-v="${k}">${ic(x.icon)}<span><b>${x.t}</b><small>${x.s}</small></span>${g.on.includes(k) ? `<span class="tag">On</span>` : x.isNew ? NEW : `<span class="tag g">Today's method</span>`}</button>`).join("")}</div>
      ${live ? `<dl><dt>Address for agents</dt><dd class="mono">${esc(addressOf(m))}</dd></dl>` : `<div class="form">${methodForm(m)}</div>`}
      ${checkView()}
      <div class="row" style="margin-top:12px">${live ? `<button class="btn" data-act="test" ${running ? "disabled" : ""}>Test connection</button>${NEW}<button class="btn" data-act="off" ${running ? "disabled" : ""}>Turn off</button>` : `<button class="btn pri" data-act="on" id="on" ${ready && !running ? "" : "disabled"}>Turn on</button>`}</div>
      ${inet() && !live ? `<p class="muted small" style="margin-top:8px">This is added to ${g.on.map((k) => METHODS[k].t).join(" and ")}, which ${g.on.length > 1 ? "stay" : "stays"} on. Enrolled endpoints don't enroll again.</p>` : ""}
      ${note("", "lightbulb", m === "vpn" ? "Nothing is open to the internet. Agents use the server's normal port inside the VPN and pin its fingerprint, as on the local network." : "This serves only Endpoint Agents, never the Admin Center or sign-in. Each agent presents its own device certificate and pins this server's fingerprint. Retiring an endpoint revokes its certificate.")}`) + `</div>`;
  }
  function settingsPage() {
    const net = S.appVia === "vpn", a = net ? VPN : LAN;
    return head("Server &amp; connection", "Details other admins and endpoints need to reach this Management Server, and your Admin Center preferences.") + `<div class="half"><div>
    ${card("server", "Management Server", "", `<dl style="margin:0"><dt>Organization</dt><dd>Contoso</dd><dt>Domain</dt><dd>corp.contoso.example</dd><dt>Version</dt><dd>0.25.0</dd><dt>Hosted</dt><dd>On this computer</dd></dl>`)}
    ${card("link-2", "Connect another Admin Center or od CLI", "", `<div class="row" style="margin-bottom:8px"><span class="muted small">Connect over</span>${seg("appvia", S.appVia, [["lan", "Local network"], ["vpn", "VPN"]])}${NEW}</div>${code("Server address", a)}${code("Web console (open in any browser)", a + "/")}${code("TLS fingerprint", FP)}${code("od CLI", `od login --server ${a} --fingerprint ${FP} --username jsmith`)}<p class="muted">${net ? "The other computer needs the same VPN connected. Sign-in works as it does on the local network." : "The other computer must be on the local network. From outside it, use the VPN address. The Admin Center isn't served over the internet."}</p>`)}
    </div><div>${gatewayCard()}</div></div>`;
  }

  /* ---------- Endpoints and Replication ---------- */
  const endpointsPage = () => { const l = S.eps.filter((e) => (e.name + e.os + e.ou + net(e)).toLowerCase().includes(S.q.toLowerCase())); return head("Endpoints", "Every device running the Endpoint Agent.", `<button class="btn pri" data-go="enroll">${ic("plus")}Enroll endpoint</button>`) + `<section class="card"><div class="tools"><label class="search">${ic("search")}<input id="q" value="${esc(S.q)}" placeholder="Search endpoints" aria-label="Search endpoints"></label></div>${l.length ? `<table><thead><tr><th>Endpoint</th><th>Operating system</th><th>OU</th><th>Connected over ${NEW}</th><th>Last seen</th></tr></thead><tbody>${l.map((e) => `<tr class="plain"><td class="main"><b>${e.name}</b></td><td class="hide">${e.os}</td><td class="hide">${e.ou}</td><td>${net(e)}</td><td class="hide">${net(e) === "Not connected" ? "2 hours ago" : e.seen}</td></tr>`).join("")}</tbody></table>` : `<div class="empty"><h3>No match</h3><p>No endpoint matches that search.</p></div>`}</section>`; };
  const net = (e) => { if (e.net === "Local network") return e.net; const on = S.gw.on, k = on.includes(e.by) ? e.by : on[0]; return !k ? "Not connected" : METHODS[k].t; };
  const replicationPage = () => head("Replication &amp; Failover", "Run replica servers that copy this domain and keep endpoints, sign-in, DNS, RADIUS and LDAP working if the primary goes down.", `<button class="btn pri" data-act="addrep">${ic("plus")}Add replica server</button>`) + card("copy-plus", `Replica servers (${S.replicas.length})`, "", S.replicas.map((r) => `<div class="row" style="padding:7px 0"><div style="flex:1"><b>${esc(r.n)}</b><div class="mono muted">${r.u}</div></div><span class="muted">${r.s}</span></div>`).join("")) + `<div class="half"><div>${card("arrow-left-right", "How failover works", "", "<p>Agents learn every server and switch automatically when one can't be reached, then return to the primary when it's back.</p>")}</div><div>${card("copy-plus", "Make this server a replica", "", "<p>Use a join code from the primary. This replaces this server's directory with the primary's copy.</p>")}</div></div>`;

  /* ---------- shell: the Admin Center's own sidebar ---------- */
  const NAV = [["", [["layout-dashboard", "Overview"]]], ["Directory", [["users", "Users"], ["users-round", "Security Groups"], ["folder-tree", "Organizational Units"], ["shield-half", "Delegation of Control"], ["file-lock-2", "Access Policies"], ["key-round", "Password Policies"], ["trash-2", "Recycle Bin"]]], ["Endpoints", [["monitor", "Endpoints", "endpoints"], ["smartphone", "Mobile Devices"], ["circle-plus", "Enrollment", "enroll"], ["terminal", "Script Library"], ["download", "Patch Management"], ["shield-alert", "Vulnerabilities"], ["life-buoy", "Help Desk"]]], ["Policy", [["shield-check", "Group Policy"]]], ["Monitoring", [["network", "Topology Map"], ["scroll-text", "Audit Log"], ["copy-plus", "Replication & Failover", "replication"]]], ["Integrations", [["server", "Domain Controller"], ["server", "Windows Services"], ["plug", "Cloud & Alerts"]]], ["Administration", [["globe", "Network Services"], ["flask-conical", "Network Lab"], ["database-backup", "Backup & Restore"], ["settings", "Settings", "settings"]]]];
  const PAGES = { enroll: enrollPage, settings: settingsPage, endpoints: endpointsPage, replication: replicationPage };
  function render(keep) {
    const m = $("#main"), top = m.scrollTop, st = $("#side").scrollTop, open = $$("details[open] > summary", m).map((x) => x.textContent), f = document.activeElement?.id;
    m.innerHTML = `<div class="page">${PAGES[S.route]()}</div>`;
    if (keep) { $$("details", m).forEach((d) => { if (open.includes(d.firstElementChild.textContent)) d.open = true; }); m.scrollTop = top; if (f && f !== "main" && $("#" + f)) { const e = $("#" + f); e.focus(); if (f === "q") e.setSelectionRange(e.value.length, e.value.length); } } else m.scrollTop = 0;
    $("#side").innerHTML = `<div class="brand"><div class="logo">${ic("folder-tree")}</div><div><b>OpenDirectory</b><span>corp.contoso.example</span></div></div>` + NAV.map(([h, l]) => `${h ? `<h6>${h}</h6>` : ""}${l.map(([i, t, r]) => `<a href="#" title="${t}" ${r ? `data-go="${r}"` : `data-act="other"`} class="${r === S.route ? "on" : r ? "" : "dim"}">${ic(i)}<span>${t}</span></a>`).join("")}`).join("");
    $("#side").scrollTop = st;
    $("#bnav").innerHTML = [["enroll", "circle-plus", "Enrollment"], ["endpoints", "monitor", "Endpoints"], ["replication", "copy-plus", "Replication"], ["settings", "settings", "Settings"]].map(([k, i, l]) => `<a href="#" class="${S.route === k ? "on" : ""}" data-go="${k}">${ic(i)}${l}</a>`).join("");
    icons(); save();
  }
  const go = (r) => { close(); clearInterval(timer); check = null; S.route = r; render(); };
  const setFail = (v) => { fail = v; $("#fail").value = v; };
  const ACT = {
    close, other: () => toast("This page isn't part of the mockup. Nothing changes on it."),
    source: (v) => { S.source = v; render(true); }, via: (v) => { S.via = v; enrolling = ""; render(true); }, os: (v) => { S.os = v; enrolling = ""; render(true); }, appvia: (v) => { S.appVia = v; render(true); },
    file: (v) => toast(v.startsWith("enroll.conf") ? "enroll.conf downloaded" : `${v} enrollment file downloaded`),
    setup: () => { go("settings"); $("#gateway").scrollIntoView({ block: "start" }); },
    run: () => { if (fail === "down") enrolling = "bad"; else { enrolling = "ok"; const t = S.tokens[S.tok]; t.uses++; const n = S.os === "android" ? "PIXEL-CASEY" : "LT-CASEY-03"; if (!S.eps.some((e) => e.name === n)) S.eps.unshift({ name: n, os: { windows: "Windows 11 Pro", macos: "macOS 27.2", linux: "Ubuntu 24.04 LTS", android: "Android 16" }[S.os], icon: "monitor", ou: t.ou, net: S.via === "internet" ? "Internet" : "Local network", by: S.via === "internet" ? using() : "", seen: "Online" }); } render(true); },
    unfail: () => { setFail(""); enrolling = ""; render(true); },
    newtok: () => sheet("New enrollment token", `<label class="f"><span>Description</span><input class="in" id="nd" placeholder="Front office laptops"></label><label class="f"><span>Place new endpoints in</span><select class="in" id="no"><option>Sales</option><option>Engineering</option><option>Servers</option></select></label><div class="two"><label class="f"><span>Maximum uses</span><input class="in" id="nm" type="number" min="1" placeholder="Unlimited"></label><label class="f"><span>Expires after</span><select class="in" id="ne"><option>1 day</option><option selected>7 days</option><option>30 days</option></select></label></div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="mktok">Create token</button>`),
    mktok: () => { S.tokens.unshift({ d: $("#nd").value.trim() || "Untitled", t: "OD-3WHF-8PLC-60ZN", uses: 0, max: +$("#nm").value || 0, ou: $("#no").value, exp: `expires in ${$("#ne").value}` }); S.tok = 0; enrolling = ""; close(); render(true); toast("Token created"); },
    method: (v) => { take(); if (check?.state === "run") return; S.gw.m = v; check = null; render(true); }, sample: () => { take(); tokenPasted = true; render(true); },
    on: () => { take(); startCheck(S.gw.m, true); }, test: () => startCheck(S.gw.m, false), recheck: () => { setFail(""); startCheck(check.m, check.turnOn); },
    off: () => { const m = S.gw.m; S.gw.on = S.gw.on.filter((k) => k !== m); check = null; render(true); toast(inet() ? `${METHODS[m].t} is off. Agents use ${S.gw.on.map((k) => METHODS[k].t).join(" or ")}.` : "Internet access is off. Endpoints check in when they're back on the local network."); },
    addrep: () => sheet("Add a replica server", `<label class="f"><span>Server name</span><input class="in" id="rn" value="DC03"></label><fieldset style="margin:0"><legend>The new server reaches this one over ${NEW}</legend><label class="opt"><input type="radio" name="rv" value="lan" checked><span>Local network<small>${LAN}</small></span></label><label class="opt"><input type="radio" name="rv" value="vpn"><span>VPN, for another site<small>${VPN}</small></span></label></fieldset>`, `<button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="mkrep">Create join code</button>`),
    mkrep: () => { const n = $("#rn").value.trim() || "DC03", a = $("[name=rv]:checked").value === "vpn" ? VPN : LAN; sheet(`Join code for ${esc(n)}`, `<p>Install OpenDirectory on the new server, open its Admin Center, choose <b>Join an existing domain as a replica</b> and paste this code. It's shown once and works only for this replica.</p>${code("Join code", "ODREPL-eyJ1IjoiaHR0cHM6Ly8xOTIuMTY4…")}${note("", "info", `The replica must be able to reach this server at <span class="mono">${a}</span>.`)}`, `<button class="btn pri" data-act="close">Done</button>`); },
  };
  const take = () => { const g = S.gw; for (const [id, k] of [["addr", "addr"], ["domain", "domain"], ["tunnel", "tunnel"]]) { const e = $("#" + id); if (e) g[k] = e.value.trim().replace(/\/+$/, ""); } if ($("#port")) g.port = +$("#port").value || 8444; };
  const theme = () => { const v = $("#themes").value || document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); document.documentElement.classList.toggle("dark", v === "dark"); };
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-copy]"); if (c) { navigator.clipboard?.writeText(c.dataset.copy).then(() => toast("Copied"), () => toast("Select the text and copy it")); return; }
    const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); return go(g.dataset.go); }
    const a = e.target.closest("[data-act]"); if (a) { if (a.tagName === "A") e.preventDefault(); return ACT[a.dataset.act](a.dataset.v); }
    if (e.target.classList.contains("scrim")) close();
  });
  document.addEventListener("input", (e) => { const id = e.target.id; if (id === "q") { S.q = e.target.value; render(true); } if (id === "cftok" && e.target.value.length > 7) { e.target.value = ""; ACT.sample(); } if (["addr", "tunnel", "domain"].includes(id)) { take(); save(); const v = e.target.value.trim(); $("#on").disabled = id === "domain" ? !v || !tokenPasted : !/^https:\/\/[^/\s]+\/?$/.test(v); } });
  document.addEventListener("change", (e) => { if (e.target.id === "use") { S.gw.use = e.target.value; enrolling = ""; render(true); } if (e.target.id === "tok") { S.tok = +e.target.value; enrolling = ""; render(true); } if (["port", "domain"].includes(e.target.id)) { take(); render(true); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); if (e.key === "Enter" && e.target.matches(".sheet input")) $(".sheet footer .pri")?.click(); });
  $("#fail").onchange = (e) => { fail = e.target.value; };
  $("#themes").onchange = theme; matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme); new MutationObserver(theme).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  $("#reset").onclick = () => { clearInterval(timer); S = fresh(); check = null; enrolling = ""; tokenPasted = false; setFail(""); close(); render(); };
  theme(); render();
}
