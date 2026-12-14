/* OpenDirectory setup wizard mockup: the Active Directory step and what Test connection says.
   The wording mirrors crates/od-server/src/api/ad_diagnose.rs. Made-up data only. */
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n) => `<i data-lucide="${n}"></i>`;
const icons = () => { try { window.lucide && lucide.createIcons({ attrs: { class: "i" } }); } catch (e) { /* optional */ } };
const ticks = (t) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>");

const S = { screen: "wizard", scenario: "no_ldaps_cert", theme: "light", testing: false, result: null, raw: false,
  url: "ldaps://dc01.lab.harborline.example", base: "", bind: "svc-opendirectory@lab.harborline.example", pw: "••••••••••••", starttls: false, selfsigned: true };

const hostPort = () => {
  const scheme = (S.url.split("://")[0] || "ldap").toLowerCase();
  const hp = (S.url.split("://")[1] || S.url).split(/[/?]/)[0];
  const [h, p] = hp.split(":");
  return [h || "dc01", Number(p) || (scheme === "ldaps" ? 636 : 389)];
};

const TRUST = "To trust your CA on this computer instead, export its root certificate on the CA with `certutil -ca.cert C:\\root.cer`, copy it here and import it: Windows `certutil -addstore -f Root root.cer` (admin PowerShell); Linux `sudo openssl x509 -inform der -in root.cer -out /usr/local/share/ca-certificates/ad-root.crt && sudo update-ca-certificates`; macOS `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain root.cer`. Then quit and reopen the Admin Center.";
function scenarios() {
  const [host, port] = hostPort(), hp = `${host}:${port}`;
  const pre = `Couldn't reach the domain controller at ${S.url}:`;
  const ps = `From this computer, run \`Test-NetConnection ${host} -Port ${port}\` (PowerShell) or \`nc -vz ${host} ${port}\`.`;
  const bind = (data) => `The domain controller rejected the bind account: x (rc=49 (invalidCredentials), dn: "", text: "80090308: LdapErr: DSID-0C090447, comment: AcceptSecurityContext error, data ${data}, v4563")`;
  const upn = "Enter the bind account as a UPN (`svc-od@corp.example.com`) or full DN (`CN=svc-od,OU=Service Accounts,DC=corp,DC=example,DC=com`)";
  return [
    { id: "ok", label: "Success", ok: true, message: `Signed in to lab.harborline.example on ${host}. Found 44 users, 18 groups, 23 computers and 9 OUs under DC=lab,DC=harborline,DC=example.` },
    { id: "no_ldaps_cert", label: "No LDAPS certificate (connection reset on 636)", raw: `${pre} I/O error: An existing connection was forcibly closed by the remote host. (os error 10054)`,
      title: "The domain controller has no LDAPS certificate",
      summary: `${host} closed the connection during the TLS handshake on port 636. A DC only accepts LDAPS once it has a server authentication certificate in its computer store. The usual way to get one is an Enterprise CA (Active Directory Certificate Services), which issues it to every DC.`,
      steps: [
        "On the DC, open PowerShell as Administrator, signed in as a member of Enterprise Admins (the domain's built-in Administrator is one). If the domain already has an Enterprise CA, skip to step 4.",
        "Add the role: `Install-WindowsFeature ADCS-Cert-Authority -IncludeManagementTools`.",
        "Configure it as a CA: `Install-AdcsCertificationAuthority -CAType EnterpriseRootCA -Force`. Adding the role alone doesn't create a CA. In Server Manager, the same step is the flag icon > Configure Active Directory Certificate Services > tick Certification Authority > Enterprise CA > Root CA > keep the defaults > Configure.",
        "Request the DC's certificate: `Get-Certificate -Template DomainController -CertStoreLocation Cert:\\LocalMachine\\My`. It should end with `Status: Issued`. If it says the template isn't available, wait two minutes and run it again.",
        `Check it's there: \`Get-ChildItem Cert:\\LocalMachine\\My | Format-List Subject, DnsNameList, EnhancedKeyUsageList\`. You should see \`${host}\` and Server Authentication. In the GUI: \`certlm.msc\` > Personal > Certificates.`,
        `Restart the DC (\`Restart-Computer\`) so the LDAP service loads the certificate. Then check it: open \`ldp.exe\` on the DC, choose Connection > Connect, enter \`${host}\`, port \`636\`, tick SSL. It should connect and show the rootDSE.`,
        "The certificate comes from your own CA, which this computer doesn't trust yet. For a lab, turn on \"Accept a self-signed certificate\" here. Otherwise trust the CA on this computer, as the next step explains.",
        TRUST,
        "Then click Test connection again."] },
    { id: "refused", label: "Connection refused", raw: `${pre} I/O error: No connection could be made because the target machine actively refused it. (os error 10061)`,
      title: `Connection refused on ${hp}`,
      summary: `${host} answered, but nothing accepts connections on port ${port}. Either the port is wrong, the host isn't a domain controller, or a host firewall rejects it.`,
      steps: ["Use port `636` for `ldaps://` or `389` for `ldap://` (with or without StartTLS). Global Catalog ports are `3269`/`3268`.",
        `Make sure \`${host}\` is a domain controller: \`nltest /dsgetdc:<your domain>\` lists them.`,
        `Allow inbound TCP ${port} in Windows Defender Firewall on the DC (rule group "Active Directory Domain Services").`, ps] },
    { id: "timeout", label: "Timeout / no route", raw: `${pre} timeout: deadline has elapsed`,
      title: `No response from ${hp}`,
      summary: "The connection attempt timed out or the host is unreachable. A firewall is usually dropping the traffic, or the address points at the wrong machine or network.",
      steps: [`Check that \`${host}\` is the right address and that this computer can reach it (\`ping ${host}\`).`, ps,
        `Open TCP ${port} inbound on the DC's firewall and on any network firewall, VPN or NSG in between.`] },
    { id: "dns", label: "DNS can't resolve the name", raw: `${pre} I/O error: No such host is known. (os error 11001)`,
      title: `DNS can't resolve ${host}`,
      summary: "This computer couldn't look up the domain controller's name. It usually means it isn't using the domain's DNS servers, or the name is misspelled.",
      steps: [`Check the spelling of \`${host}\`. Use the DC's fully qualified domain name (FQDN), e.g. \`dc01.corp.example.com\`.`,
        `Run \`nslookup ${host}\`. If it fails, point this computer's DNS at a domain controller (AD-integrated DNS) or add a host record.`,
        "To find DCs for a domain, run `nslookup -type=SRV _ldap._tcp.dc._msdcs.<your domain>`."] },
    { id: "cert_untrusted", label: "Certificate not trusted", raw: `${pre} I/O error: invalid peer certificate: UnknownIssuer`,
      title: "The DC's certificate isn't trusted",
      summary: "The DC presented a certificate issued by a CA this computer doesn't trust, such as your enterprise CA or a self-signed certificate.",
      steps: ["Quickest, for a lab: turn on \"Accept a self-signed certificate\" above and test again. This skips certificate checks, so don't use it in production.", TRUST] },
    { id: "cert_name", label: "Certificate name mismatch", raw: `${pre} I/O error: invalid peer certificate: NotValidForName`,
      title: "The certificate doesn't match the server name",
      summary: `The DC's certificate is valid, but its subject / subject alternative names (SAN) don't include \`${host}\`.`,
      steps: ["Connect with the DC's FQDN as it appears in the certificate, e.g. `ldaps://dc01.corp.example.com`.",
        "Or reissue the certificate with that name in the SAN (the Domain Controller or Kerberos Authentication template does this)."] },
    { id: "bad_credentials", label: "Wrong password (49 / 52e)", raw: bind("52e"),
      title: "Wrong user name or password (LDAP 49, data 52e)", summary: "The DC found no account with that name and password combination.",
      steps: ["Re-enter the password; check Caps Lock and the keyboard layout.", `${upn}. A bare \`sAMAccountName\` isn't accepted for a simple bind.`] },
    { id: "locked_out", label: "Account locked out (49 / 775)", raw: bind("775"),
      title: "Bind account is locked out (LDAP 49, data 775)", summary: "Too many failed sign-ins locked the account.",
      steps: ["Unlock it in Active Directory Users and Computers (Account tab) or with `Unlock-ADAccount <name>`.", "Find what's using an old password before trying again, or it will lock out again."] },
    { id: "password_expired", label: "Password expired (49 / 532)", raw: bind("532"),
      title: "Bind account's password has expired (LDAP 49, data 532)", summary: "The account's password is past its maximum age.",
      steps: ["Reset the password, then enter the new one here.", "For a service account, set \"Password never expires\" or use a fine-grained password policy."] },
    { id: "base_dn", label: "Base DN not found", raw: `The search under DC=lab,DC=harborline,DC=com failed: x (rc=32 (noSuchObject), dn: "", text: "0000208D: NameErr: DSID-03100241, problem 2001 (NO_OBJECT)")`,
      title: "Base DN not found: DC=lab,DC=harborline,DC=com", summary: "No object exists at the base DN you entered on this domain controller.",
      steps: ["Leave Base DN empty to use the domain's default naming context, or enter it as `DC=corp,DC=example,DC=com`.",
        "To start at an OU, copy its distinguishedName from the Attribute Editor tab in Active Directory Users and Computers."] },
    { id: "starttls", label: "StartTLS unsupported", raw: `Couldn't reach the domain controller at ldap://${host}: LDAP operation result: rc=2 (protocolError), dn: "", text: "unsupported extended operation"`,
      title: "The server doesn't support StartTLS", summary: "The DC refused the StartTLS request on the LDAP port.",
      steps: [`Connect with \`ldaps://${host}\` on port 636 instead, with StartTLS off.`, "If neither works, the DC has no LDAPS certificate; install one (see AD CS) and try again."] },
    { id: "signing", label: "LDAP signing required", raw: `The domain controller rejected the bind account: x (rc=8 (strongerAuthRequired), dn: "", text: "00002028: LdapErr: DSID-0C090259, comment: The server requires binds to turn on integrity checking if SSL\\TLS are not already active on the connection, data 0, v4563")`,
      title: "The DC requires LDAP signing or an encrypted connection",
      summary: "The domain requires LDAP signing (\"Domain controller: LDAP server signing requirements\"), so it rejects simple binds over unencrypted LDAP.",
      steps: [`Use \`ldaps://${host}\` on port 636, or turn on StartTLS.`, "Both need an LDAPS certificate on the DC."] },
    { id: "unknown", label: "Unrecognized error (no diagnosis)", raw: `${pre} something unexpected happened` },
  ];
}
const current = () => scenarios().find((x) => x.id === S.scenario);

function result(r) {
  if (!r) return "";
  if (r.ok) return `<div class="callout good">${ic("circle-check")}<div>${esc(r.message)}</div></div>`;
  if (!r.title) return `<div class="callout warn">${ic("triangle-alert")}<div><div class="t">Test connection failed</div><div style="user-select:text">${esc(r.raw)}</div></div></div>`;
  return `<div class="callout warn">${ic("triangle-alert")}<div>
    <div class="t">${esc(r.title)}</div><p>${ticks(r.summary)}</p>
    ${r.steps.length ? `<div class="h">What to do</div><ol>${r.steps.map((s) => `<li>${ticks(s)}</li>`).join("")}</ol>` : ""}
    <button class="det" data-act="raw" aria-expanded="${S.raw}">${ic(S.raw ? "chevron-down" : "chevron-right")}Details</button>
    ${S.raw ? `<pre class="raw">${esc(r.raw)}</pre>` : ""}</div></div>`;
}

function wizard() {
  const steps = ["Organization", "Active Directory", "Domain Admin", "Baseline", "Customize", "Review"];
  const ok = S.result && S.result.ok;
  return `<div class="wiz"><aside><h3>Set up your domain</h3><ol>${steps.map((s, i) => `<li class="${i === 0 ? "done" : i === 1 ? "on" : ""}"><span>${i === 0 ? "✓" : i + 1}</span>${s}</li>`).join("")}</ol></aside>
  <section>
    <div class="hd"><div class="badge">${ic("building-2")}</div><div><h1>Connect to Active Directory</h1><p>OpenDirectory reads your domain with a service account and keeps it in sync. Active Directory stays authoritative.</p></div></div>
    <div class="grid2">
      <label class="f"><span>Domain controller</span><input class="in" data-f="url" value="${esc(S.url)}"><small>ldaps:// on port 636 is recommended</small></label>
      <label class="f"><span>Base DN</span><input class="in" data-f="base" value="${esc(S.base)}" placeholder="DC=corp,DC=contoso,DC=com"><small>Leave empty to detect it</small></label>
      <label class="f"><span>Service account</span><input class="in" data-f="bind" value="${esc(S.bind)}"></label>
      <label class="f"><span>Password</span><input class="in" type="password" data-f="pw" value="${esc(S.pw)}"></label>
    </div>
    <div class="sw ${S.starttls ? "on" : ""}" data-act="starttls" role="switch" aria-checked="${S.starttls}"><i></i>Use StartTLS on port 389</div>
    <div class="sw ${S.selfsigned ? "on" : ""}" data-act="selfsigned" role="switch" aria-checked="${S.selfsigned}"><i></i>Accept a self-signed certificate (lab only)</div>
    <label class="f"><span>Domain Admins group</span><input class="in" value="Domain Admins"><small>Members of this AD group can sign in to the Admin Center here as Domain Admins. Leave empty to turn this off.</small></label>
    <div class="row"><button class="btn" data-act="test" ${S.testing ? "disabled" : ""}>${S.testing ? '<span class="spin"></span>' : ""}Test connection</button>${!S.result && !S.testing ? '<span class="muted">Test the connection to continue.</span>' : ""}</div>
    ${result(S.result)}
    <div class="foot"><button class="btn ghost">${ic("arrow-left")}Back</button><button class="btn pri" ${ok ? "" : "disabled"} data-act="cont">Continue${ic("arrow-right")}</button></div>
  </section></div>`;
}

function integrations() {
  return `<div class="page"><h1>Integrations</h1><p>Directories, identity providers and notifications connected to OpenDirectory.</p>
  <div class="card"><ul>
    <li><div style="flex:1"><b style="font-weight:500">Harborline Lab AD</b> <span class="pill">Coexistence</span><div class="muted">Last sync 12 minutes ago</div></div>
      <button class="btn sm" data-act="test">${S.testing ? '<span class="spin"></span>' : ""}Test</button><button class="btn sm">Browse</button><button class="btn sm pri">Sync now</button>
      ${S.result && !S.result.ok ? `<div class="full">${result(S.result)}</div>` : ""}</li>
    <li><div style="flex:1"><b style="font-weight:500">#it-alerts</b> <span class="pill">Slack</span></div><button class="btn sm">Test</button></li>
  </ul></div><p class="muted" style="margin-top:10px">A successful test shows a notification banner, as today. A failed test of a directory connection opens the diagnosis under its row.</p></div>`;
}

function render() {
  document.documentElement.classList.toggle("dark", S.theme === "dark");
  const seg = (id, items, key) => { document.getElementById(id).innerHTML = items.map(([v, l]) => `<button class="${S[key] === v ? "on" : ""}" data-${key}="${v}">${l}</button>`).join(""); };
  seg("screens", [["wizard", "Setup wizard"], ["integrations", "Integrations"]], "screen");
  seg("themes", [["light", "Light"], ["dark", "Dark"]], "theme");
  const sel = document.getElementById("scenario");
  if (!sel.options.length) sel.innerHTML = scenarios().map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join("");
  sel.value = S.scenario;
  document.getElementById("app").innerHTML = S.screen === "wizard" ? wizard() : integrations();
  icons();
}

function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.innerHTML = `${ic("circle-check")}<span>${esc(msg)}</span>`;
  document.body.appendChild(t); icons(); setTimeout(() => t.remove(), 2600);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act],[data-screen],[data-theme]"); if (!b) return;
  if (b.dataset.screen) { S.screen = b.dataset.screen; S.result = null; S.raw = false; return render(); }
  if (b.dataset.theme) { S.theme = b.dataset.theme; return render(); }
  const a = b.dataset.act;
  if (a === "raw") { S.raw = !S.raw; return render(); }
  if (a === "starttls" || a === "selfsigned") { S[a] = !S[a]; S.result = null; return render(); }
  if (a === "cont") return toast("Next: Domain Admin");
  if (a === "test" && !S.testing) {
    S.testing = true; S.result = null; S.raw = false; render();
    setTimeout(() => {
      S.testing = false; const r = current();
      if (S.screen === "integrations" && r.ok) { render(); return toast(r.message); }
      S.result = r; render();
    }, 900);
  }
});
document.addEventListener("input", (e) => { const f = e.target.dataset.f; if (f) { S[f] = e.target.value; } });
document.addEventListener("change", (e) => { if (e.target.id === "scenario") { S.scenario = e.target.value; S.result = null; S.raw = false; render(); } });
render();
// Start on the case that prompted this: show it already tested.
S.result = current(); render();
