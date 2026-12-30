# Architecture

OpenDirectory follows the same shape as an Active Directory domain with Group Policy and an endpoint management tool such as Intune or SCCM, but uses one agent per computer instead of relying on the operating system's own domain join. That choice is what lets it manage Windows Home, unactivated Windows, macOS and Linux the same way.

```
 ┌────────────────────────── Admin Center (desktop app) ─────────────────────────┐
 │  React UI  ──invoke("api_request")──▶  Rust shell  ──▶  embedded Management   │
 │                                         (Tauri)          Server (optional)    │
 └───────────────────────────────────────────────┬───────────────────────────────┘
                                                 │ HTTPS :8443 (pinned TLS)
           od CLI ──────────────────────────────▶│◀───────────── other admins
                                                 │
                    ┌────────────────────────────┴───────────────────────────┐
                    │                Management Server                       │
                    │  REST API /api/v1 · SQLite directory · GPO engine      │
                    └───────▲───────────────────▲────────────────────▲───────┘
                            │ check-in /15 s     │                    │
                   Endpoint Agent        Endpoint Agent        Endpoint Agent
                   Windows Service       launchd daemon        systemd unit
```

## Management Server (`od-server`)

- **Storage.** One SQLite database (bundled, no external DB) holding the organization, OUs, users, groups, endpoints, enrollment tokens, GPOs, jobs and the audit log.
- **API.** axum over TLS on `0.0.0.0:8443`. On first start it creates a self-signed certificate; clients pin its SHA-256 fingerprint instead of trusting a CA, the same way SSH pins host keys. A loopback-only HTTP listener exists for the embedded case so the desktop app never leaves the machine.
- **Authentication.**
  - Admins: username + password (Argon2id hashes), then `Authorization: Bearer <session>`.
  - Agents: `Authorization: Endpoint <id>.<secret>`, issued once at enrollment; only a hash is stored server-side.
- **User passwords for endpoints.** Directory passwords are stored twice: an Argon2 hash for directory sign-in, and a copy sealed with XChaCha20-Poly1305 under a server key in the data directory. The sealed copy is what lets the server hand an agent the password it needs to create a matching local account. It is sent only to authenticated agents, only for accounts that GPOs assign to that endpoint, and only when the account version changed.
- **Embedded or standalone.** `od_server::start()` is a library call. The Admin Center calls it in-process ("Create a new directory"); `opendirectory-server` is the same code as a headless service.

## Group Policy engine (`od-core::policy`)

A GPO is a list of **intents** ("lock the screen after 10 minutes"), not registry keys. Each intent maps to a native mechanism per OS; the catalog records which OS supports what and the AD equivalent, and the UI shows that to the admin.

- **Targeting.** A GPO links to *all endpoints* or to OUs. Links inherit down the OU tree, like AD.
- **Precedence.** Lower priority number wins when two GPOs set the same setting. `Sign-in accounts` and `Required software` accumulate across GPOs instead of overriding.
- **RSoP.** The server computes the Resultant Set of Policy for each endpoint and sends it on every check-in; the Admin Center and `od endpoint rsop` show the same result, including which GPO each setting came from.

| Setting | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Password minimum length | `net accounts` | `pwpolicy` | pam_pwquality |
| Screen lock | `InactivityTimeoutSecs` policy value | `com.apple.screensaver` idle time + ask for password | GNOME dconf (locked) |
| Firewall | `netsh advfirewall` | Application Firewall (`socketfilterfw`) | ufw / firewalld |
| Disk encryption | BitLocker status (report) | FileVault status via `fdesetup` (report) | LUKS/dm-crypt via `lsblk` (report) |
| Automatic updates | Windows Update `AU` policy keys | `com.apple.SoftwareUpdate` preferences | unattended-upgrades / dnf-automatic |
| Login banner | `legalnoticecaption` / `legalnoticetext` | `/Library/Security/PolicyBanner.txt` | `/etc/issue` |
| Required software | winget | Homebrew | apt / dnf |
| Sign-in accounts | `New-LocalUser` | `dscl` | `useradd` |

Settings an OS can't do are reported as *Unsupported* in compliance instead of failing silently.

## Endpoint Agent (`od-agent`)

### Running in the background at all times

`opendirectory-agent install` registers the agent with the OS service manager, which starts it at boot (before anyone signs in) and restarts it if it crashes:

| OS | Mechanism | Location |
| --- | --- | --- |
| Windows | Windows Service `OpenDirectoryAgent`, LocalSystem, automatic start, `sc failure` restart actions | `C:\ProgramData\OpenDirectory\agent` |
| macOS | LaunchDaemon `dev.opendirectory.agent` with `KeepAlive` | `/Library/Application Support/OpenDirectory/agent` |
| Linux | systemd unit `opendirectory-agent.service`, `Restart=always`, `StartLimitIntervalSec=0` | `/var/lib/opendirectory-agent` |

The agent runs as SYSTEM / root because creating accounts and changing security settings requires it.

### Tamper and removal protection

Every agent (desktop, headless and Android) reports leaving management to the server first (`POST /agent/unenroll`, over its endpoint credential), and reports tamper events at once (`POST /agent/tamper`) or with the next check-in (`CheckinRequest.tamper`). Desktop agents restore a deleted or edited service definition and re-enable a disabled service. They report stops that aren't a shutdown, and notice at start, from a heartbeat file and the boot time, when they weren't running. The Android agent can hold Device Admin (blocks uninstall) or Device Owner (also blocks factory reset). The server records `endpoint.unenroll` and `endpoint.tamper`, revokes the credential on unenroll, and runs a monitor that raises `endpoint.offline`, `endpoint.stale` and `endpoint.online` once per transition (`api/protection.rs`). An optional policy requires a one-time unenroll code per endpoint; agents get its salted hash (`od_core::protection`) to check it offline. Details and limits: [tamper-protection.md](tamper-protection.md).

### Headless and low-footprint

The agent has no tray icon or window. It isn't hidden: it runs under its own service name in the standard program folder, and `opendirectory-agent status` shows it. To stay out of the user's way it:

- runs on a single-threaded async runtime (it mostly waits on the network), with a small blocking pool for OS commands;
- runs at low priority by default: systemd `Nice=10`, `CPUWeight=20`, `IOWeight=20` and best-effort I/O priority 7; launchd `ProcessType=Background`, `LowPriorityIO` and `Nice 10`; Windows `BELOW_NORMAL_PRIORITY_CLASS`. `install --priority normal` turns this off. A self-update rewrites the unit file so new tuning reaches old installs;
- checks who is signed in without a full inventory, and keeps one previous log file (10 MB cap) on Windows.

When the agent needs the user (managed-device notice, remote session prompt, Message user), it borrows their desktop briefly: `WTSSendMessage` on Windows, `osascript` via `launchctl asuser` on macOS, and kdialog, zenity or notify-send via `runuser` on Linux.

### Help desk chat

With the Help desk chat setting on, the agent serves a chat page on `127.0.0.1:47800` only and adds a "Contact IT" shortcut (Start menu `.url`, `/Applications/Contact IT.webloc`, or a `.desktop` entry). The page checks `Host` and `Origin` and needs a custom header on POST, so other websites can't use it. Messages go straight to the server; replies arrive at the next check-in (a reply wakes the agent through the long poll) and show as a desktop notification. Anyone signed in to the computer can read the chat on that machine.

### Internet Gateway

An optional second TLS listener (default port 8444) for agents outside the LAN. It serves only `/api/v1/agent/*`, never the admin API or web UI. Each agent creates a key and gets a device certificate from the built-in Device Identity CA (CN = endpoint ID, 1 year, renewed 30 days before expiry). The gateway asks for client certificates; apart from enrollment and a device's first certificate request, it refuses requests without a registered certificate, and the certificate must belong to the endpoint in the `Authorization` header. Retiring an endpoint deletes its certificates. Agents pin the server fingerprint as on the LAN, so no public CA or DNS name is needed. Failed enrollments are rate limited per IP.

There are four ways in from outside, and any number can be on (`GET /internet-gateway`, `ways`): a forwarded port, Cloudflare Tunnel, another tunnel or reverse proxy, and a VPN. Their addresses are sent to agents at the end of the failover list, in that order. A VPN uses the main port inside the VPN, not the gateway.

`reachability.rs` connects to each address the way an agent would, every 30 seconds (10 while it fails), and keeps the result as `state` and `live`. An agent that checked in over a way since the check began to fail, and in the last 90 seconds, also counts as proof, because some routers can't reach their own public address. Three failures in a row raise an Overview alert and `gateway.down` in the audit log; recovery writes `gateway.up`.

A replica has its own ways in, set in its own Admin Center and stored in `replication.json`, not in the replicated database. It reports its addresses with every pull. Agents get the primary's addresses with the primary's fingerprint, then each replica's with that replica's. `enroll --server` takes several addresses separated by commas: the first that answers is used and all are remembered.

Tunnels and proxies that end TLS would break pinning and mutual TLS, so for them there is a relay (`relay.rs`, port 8445 or `OD_TUNNEL_PORT`, only listening when needed). An agent given a `tunnel+https://host` address opens a WebSocket to `/agent-tunnel`, checked against the public CAs, and runs its normal pinned mutual TLS connection to the gateway inside it (`od-client/src/tunnel.rs`, `Tunnel.kt`). The relay only copies bytes to the gateway on loopback; besides that it serves the agent downloads. Commands that download through a tunnel carry a ticket derived from the enrollment token, which can't enroll. The client address a proxy reports is used for rate limits and display only. Agents before 0.26.0 don't know the `tunnel+` scheme and skip those addresses.

`cloudflare.rs` creates the tunnel, its ingress rule and one DNS record with an API token that is used for that one request and never stored. It refuses a name that already has another record.

### Check-in loop

Every 15 seconds the agent sends inventory (on change or every few minutes), compliance results and the versions of the accounts it manages. The server answers with the current RSoP, the accounts to create or update, and queued jobs (remote script, refresh inventory, restart agent). Network failures back off exponentially. Pull-only means endpoints need no inbound ports and work behind NAT.

### Security Alerts

Off by default; a Domain Admin turns it on (`PUT /settings/security-alerts`). `crates/od-server/src/security.rs` holds the detections, which use data the server already has:

- **Sign-ins.** Five failures for one account within an hour, or one address failing on eight accounts. A sign-in that works after five failures makes the alert High. RADIUS clients ask for others, so they don't count as an address.
- **New devices.** The first DHCP lease of a MAC address that no endpoint has. Devices with a lease when it's turned on are taken as known.
- **Sign-ins to endpoints.** Agents read SSH sign-ins from the journal on Linux and events 4625 and 4624 from the Security log on Windows once a minute. Ten failures in an hour raise one alert for the endpoint. One that works after ten failures from the same address is Critical.
- **Second DHCP server.** The built-in DHCP server asks its own network for an address every ten minutes, and anyone else who answers is reported.
- **Agent tampering.** The reports described under tamper protection.
- **DNS lookups.** 150 different long, random-looking names under one domain from one device in ten minutes, on networks that use the built-in DNS server.
- **Connections.** Agents (`crates/od-agent/src/netwatch/`) ask `GET /agent/network-watch` every five minutes what to watch, look at the TCP connection table every 10 seconds (30 on macOS), and compare it themselves: addresses on the threat list, one program trying 30 local addresses on a port within five minutes, programs that newly accept connections, and, off by default, connections at even intervals. Only matches go to `POST /agent/network-findings`, with the program's path, command line, user, parent and SHA-256. The server decides the severity and wording.
- **Packets.** On Linux the agent reads packets from an `AF_PACKET` socket, keeps the headers (and DNS and DHCP contents) of about the last three minutes in memory, up to 24 MB, and a minute after an alert sends the ones that match it to `POST /agent/packets/{alert}`. The settings can start only at the alert, keep full packets, or turn it off. At most 5,000 packets or 2 MB are kept for an alert, encrypted with the server's key, for seven days. Seeing them needs `endpoint:CapturePackets` and is audited. Above about 60,000 packets a second some are missed. Windows and macOS don't save packets yet.
- **Threat list.** The server downloads Spamhaus DROP once a day and hands it to agents. Its date and copyright line stay with it and are shown on the page, as its terms ask.

The same thing happening again updates the open alert. Closing one as expected mutes it until someone chooses Alert again. A new alert, or one that gets worse, at or above the chosen severity writes `security.alert` to the Audit Log, which is what Slack, Teams and webhooks receive. Delegated operators see only the alerts of their own endpoints, and only a Domain Admin can close one. 

### Vulnerability management

Off by default; a Domain Admin turns scanning on (`PUT /settings/vulnerabilities`).

- **Report.** The agent (`crates/od-agent/src/vuln.rs`) sends its installed software to `POST /agent/software` when it changes, once a day, and when asked (`JobKind::ScanVulnerabilities`): apt packages with their source package and available update, dnf security advisories, winget, Homebrew and the OS's list of programs, and the Windows build or macOS version. Of the installed kernels only the running one counts.
- **Match.** The server (`crates/od-server/src/vuln/`) compares it with public data: OSV for Ubuntu and Debian, dnf's own advisories for Fedora and RHEL, Microsoft's security updates of the last six months for Windows, Apple's releases (through SOFA) for macOS, and the National Vulnerability Database for about 45 common apps on Windows and macOS. CISA's Known Exploited Vulnerabilities list marks what is being exploited. Answers are cached for a day in `vuln-cache.db`, which isn't backed up or replicated. The distribution's or vendor's severity wins over the CVSS score.
- **Unfixed CVEs** are listed too, except for the Linux kernel, where only what an update fixes or what is being exploited is listed.
- **Fix.** `POST /vulnerabilities/fix` turns findings into one `FixVulnerabilities` job per endpoint, for one endpoint, some CVEs or everything (`dry_run` returns the plan). The agent updates only the named packages, plus the OS's security updates when a finding needs them, then reports again. A finding closes when the next report no longer has it, never because a job said so.
- **Automatic fixes** run in a maintenance window (server time), by severity, targets and a waiting period that exploited vulnerabilities skip. Each endpoint can follow the settings, always be fixed or never be fixed. It needs agent 0.25.0.

A source that can't be reached closes nothing; the summary lists the problem.

### Sign-in accounts (user logins on each OS)

OpenDirectory does not domain-join machines. Instead, a GPO's *Sign-in accounts* setting names security groups; the agent creates a **local account** for every member, with the same username and password as the directory. Members can be made local administrators.

Safety rules:

- The agent only modifies accounts it created (tracked in its state file). Pre-existing local accounts with the same name are left alone and reported.
- Removing a user from the group, or disabling them in the directory, **disables** the local account; it never deletes home folders.
- Reserved names (`root`, `Administrator`, `Guest`, system accounts…) are refused by both server and agent.
- Passwords are passed to OS tools on stdin, never on the command line.

### Why this works on Windows Home and unactivated Windows

Windows Home can't join an AD domain and ignores Group Policy, and the Pro features of unactivated Windows are the same as activated. The agent avoids both: it is an ordinary Windows Service using local APIs (local users, registry, `netsh`, winget) that exist on every edition. Activation status does not affect services, local accounts or the registry.

## Admin Center (`apps/admin-center`)

- **Native app, not a web console.** Tauri 2 wraps a React UI in the OS webview. All API calls go through a Rust command (`api_request`) so the UI has no network access of its own and works with no internet connection.
- **Two modes.** *Host* runs the Management Server inside the app (data in the app data folder) and keeps it running from the tray when the window is closed. *Connect* talks to a remote server with a pinned fingerprint.
- **Onboarding.** Welcome screen → domain setup wizard → Overview with a getting-started checklist. *Learn mode* adds plain-language explanations with the matching AD term on every page; the Learn page is a full glossary (`od explain` uses the same text).

## Security model summary

- TLS everywhere off-box, with certificate pinning for agents, CLI and remote Admin Centers.
- Enrollment tokens are single- or limited-use and expire after 7 days by default.
- Every change is written to the audit log with the acting admin.
- The last Domain Admin can't be deleted, disabled or demoted.
- Delegated access is IAM-style (`crates/od-server/src/iam.rs`, API in `api/iam.rs`). Policy documents are evaluated on every request through `rbac::Access`. An explicit Deny wins, and anything without an Allow is denied. Out-of-scope objects return 404. Resources are ODRNs (`odrn:ou/<id>/*`, `odrn:tag/k=v`, ...), and each object's ODRN set covers its own name, its OU chain, the groups it belongs to and its tags. Policies, attachments, roles, role sessions and tags live in the `meta` table (`iam_*` keys), so replicas and backups carry them. They are never written to a synced Active Directory. Delegation of Control entries are customer-managed policies with a `delegation` origin, and the legacy `delegations` key is migrated once (the original is kept in `delegations_migrated`). Domain Admins bypass policies, like the AWS root user, and are never inside a delegated scope.
- Conditional Access (`crates/od-server/src/access.rs`, API in `api/conditional_access.rs`) limits accounts by machine: `blocked < view < help_desk < endpoint_admin < full`, and the lowest of the machine, the server it goes through and the machine's risk wins. One middleware checks every API route against a table, and a route that isn't listed needs full access. Machines prove themselves with the agent's device key: the client makes a key in memory, the agent vouches for it on `127.0.0.1:47801`, and each request is signed. Browsers and phones can't, and count as unidentified devices. A limited session can't control an endpoint that allows more than it does. Turning it on needs a confirmation within 10 minutes. `opendirectory-server conditional-access off` is the break-glass switch.
- The server key that seals user passwords lives in the data directory; protect and back up that directory like an AD database (NTDS.dit).

## Known limitations

- Vulnerability management covers only the apps in `crates/od-server/src/vuln/apps.rs` on Windows and macOS. Programs that no package manager owns are reported but have to be updated by hand. Macs with Apple silicon may ask their owner to approve macOS updates. Linux without apt or dnf isn't scanned.
- No LDAP/Kerberos yet, so AD-aware applications can't authenticate against OpenDirectory directly (see roadmap).
- Settings removed from a GPO are not reverted on the endpoint.
- Disk encryption is reported, not enforced (enabling BitLocker/FileVault/LUKS needs user interaction or recovery key escrow).
- Remote scripts are fire-and-collect, not interactive. Live remote desktop is on the roadmap.
- The Android agent reports and informs but doesn't enforce settings: that needs Android Enterprise (Device Owner), which isn't included yet.

## Updates and releases

- **Admin Center.** Uses the Tauri updater. On launch it fetches `latest.json` from the newest GitHub Release, and if a newer version exists it shows *Update now* / *Remind me later* (snoozes for a day). Checks can be turned off in Settings → Updates. Update bundles are signed with a minisign key; the public half is in `tauri.conf.json`, so a tampered download is rejected before install.
- **Release pipeline.** `cargo x release <patch|minor|major>` bumps every manifest, writes `CHANGELOG.md` from Conventional Commits, tags `vX.Y.Z` and pushes. When `main` has a version with no GitHub Release yet, `.github/workflows/release.yml` builds the Admin Center installers (Windows `.msi`/`.exe`, macOS universal `.dmg`, Linux `.deb`/`.rpm`/`.AppImage`), the agent/server/CLI binaries for each OS, signs the update bundles when the `TAURI_SIGNING_PRIVATE_KEY` secrets are present, and publishes everything to the GitHub Release.
- **Endpoint Agent.** The Enrollment page downloads the agent straight from the latest release (`releases/latest/download/opendirectory-agent-<os>-<arch>`), or you can copy the file over for offline networks. Agents then update themselves from the Management Server: as fast as possible, in stages (pilot OUs, 25%, everyone, pausing on failures), in pilot OUs only, or never (`crates/od-server/src/api/agent_updates.rs`).

## Account lockout

Five wrong passwords for the same username lock Admin Center sign-in for that name for five minutes (AD's account lockout threshold and duration). Every failure is in the audit log under *Failed sign-ins*.
