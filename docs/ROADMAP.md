# Roadmap

## Done (v0.1)

- Directory: users, security groups, organizational units, Domain Admin role, audit log, search.
- Group Policy: cross-platform GPOs with priority, OU links with inheritance, Resultant Set of Policy per endpoint.
- Settings: password minimum length, screen lock, firewall, disk encryption (report), automatic updates, login banner, required software, sign-in accounts.
- Endpoint Agent as a native background service on Windows, macOS and Linux, with enrollment tokens, hardware/OS/network/storage inventory, compliance reporting, remote scripts, inventory refresh and agent restart.
- Admin Center desktop app with embedded server, onboarding wizard, Learn mode and glossary, command palette, tray icon, light/dark theme.
- `od` CLI covering the same features.

## Done (v0.3)

- Script Library with 20 templates, parameters, and runs against endpoints, security groups (computer members) and OUs.
- GPO scripts: startup, sign-in, scheduled and run-once scripts that inherit through OU links.
- 18 more GPO settings: account lockout, password age, history and complexity, USB storage, Guest account, Remote Desktop, SSH server, automatic sign-in, NTP, hide last user name, AutoRun, SMBv1, LLMNR, antivirus, SmartScreen/Gatekeeper, security auditing, update deferral (patch rings).
- Onboarding with 7 security baselines, modifiers, compliance packs, staged rollout and a full preview.
- Launch at startup for the Admin Center; `opendirectory-server install-service`; headless `od init`.
- Clear "You're up to date" status for in-app updates.

## Done (v0.4)

- Backup & Restore: one encrypted `.odbackup` file; scheduled plans with retention to a folder or SMB/NFS share, SFTP, FTPS/FTP, WebDAV, S3-compatible storage, Proxmox Backup Server, any HTTPS endpoint, Google Drive, OneDrive and Dropbox; verified restores.
- Branding: logo, accent color, product name and support contact.
- Coexist with or migrate from an existing Active Directory domain, at setup or later (migration captures passwords at sign-in, shows progress, and has a cutover): syncs the OU tree, users, security groups and computer accounts (pre-staged until an agent enrolls), maps an AD group to Domain Admins, checks sign-ins against the DC (LDAP bind) and caches the password, disables users deleted in AD, and a live domain browser, and a directory-only replica that reads users, groups and OUs from an OpenDirectory primary over LDAP. Not yet: nested group expansion, username renames, and testing against a real Windows Server DC (tested against OpenDirectory's own AD-schema LDAP service).
- Integrations: import users and groups from Entra ID; webhooks, Slack and Teams alerts; guides and reachability tests for SMB, DNS, DHCP, WSUS, RDS, print and AD CS.
- Classic console interface modeled on ADUC and GPMC.
- Network Lab (design and simulate) and a live Topology Map.
- Web mode and a Docker image with docker-compose and Portainer instructions.

## Done (v0.5)

- Recycle Bin for users, groups, OUs, GPOs and scripts (180 days, exact restore).
- Fine-grained password policies (PSOs) with precedence; Default Domain Password Policy; history, expiry and lockout; resultant policy per user.
- Self-service password change and one-time help-desk reset codes.
- LAPS: rotating local admin passwords escrowed on the server, audited reads, rotate on demand.
- Patch management: pending OS updates from Windows Update, apt, dnf and softwareupdate; scan and install on endpoints, groups or OUs.
- Interactive remote shell, and remote desktop/SSH through secure tunnels (desktop app).
- Agents wake up instantly for jobs, shells and rotations (long poll).

## Done (v0.6)

- DNS server: authoritative zone with admin records, the server's own records and dynamic records for endpoints and DHCP clients; forwarding; UDP and TCP.
- DHCP server: scopes, reservations, relay support and leases (off by default).
- Certificate authority: root CA, issue or sign CSRs, revoke, CRL; Trusted root certificate GPO setting.
- RADIUS server: PAP and MS-CHAPv2 for VPNs and network devices, per-client group restriction. EAP (WPA2/3-Enterprise) is not yet supported.

## Done (v0.7)

- Mobile devices (basic MDM): inventory of phones and tablets by serial, IMEI, owner and OS, and downloadable Apple configuration profiles (Wi-Fi, passcode, root CA). No over-the-air Apple MDM or Android Enterprise enrollment yet.
- LDAP server: read-only LDAP and LDAPS with an AD-style schema (users, groups, OUs, computers) for apps, NAS boxes and printers.
- Domain Controller role (experimental, Linux): provisions a Samba AD DC and syncs users, groups and passwords into it, so Windows, macOS and Linux can do a real domain join with Kerberos. Shows FSMO roles, sites and subnets, replication and trusts, with transfer, seize, site and replicate actions. Multi-DC and trusts are run through Samba and are only lightly wrapped.
- Domain join, printer deployment templates; secret script parameters hidden from job history.
- Machine certificate auto-enrollment GPO setting. Windows gets the key and certificate as files; importing into the Windows certificate store is still to do.
- DFS: guidance only (use Windows DFS or Samba). Print: deployment scripts only, no print server.

## Done (v0.8)

- Domain Controller role tested against a real Samba AD database (user create, password sync, group membership, disable and delete), run automatically when Samba's AD packages are installed.
- Network Lab: reference designs (Homelab, Campus, Enterprise tiered multi-site, High security hardened) and a Stop button.
- Knowledge Base on the Learn page: a guide per service or concept with a video, Wikipedia and further links, plus a Microsoft / AD counterpart tab.

## Done (v0.9 and v0.10)

- Knowledge Base links open from the desktop app; each topic has The standard, In OpenDirectory and Microsoft / AD views.
- Replica servers: join codes, a full copy every minute, read-only replicas that serve agents, sign-in, DNS, RADIUS and LDAP, automatic agent failover, and promotion with an epoch so a returning old primary is detected. Single writable primary (no multi-master); up to a minute of changes can be lost if the primary fails; no DHCP failover yet.

## Done (v0.12)

- Version-aware check-ins: older agents get only the settings and jobs they understand; agents skip unknown ones.
- Agent self-update from the Management Server with SHA-256 check, automatic rollback, and rollout rings (all, pilot OUs, off).

## Done (v0.13)

- Headless, low-footprint agent service: single-threaded runtime, below-normal CPU and I/O priority on every OS (`install --priority low|normal`), capped log file, and a lighter sign-in check. No tray or window, and not hidden: it runs under its own service name and `status` shows it.
- End-user experience GPO settings: managed-device notice with recorded acknowledgement, remote session consent (off, notify, ask; unattended access), help desk chat, and remote tools on/off. A Message user action and a Help Desk page.
- GPO links can target individual endpoints and filter by platform (like a WMI filter).
- Internet Gateway: an agent-only listener with mutual TLS. A built-in Device Identity CA issues each agent a certificate bound to its endpoint; agents fall back to it off the LAN and can enroll through it.
- Android Endpoint Agent (`apps/android-agent`): a 48 KB app with JobScheduler check-ins every 15 minutes, inventory and security status, the managed-device notice and help desk. Report-only: no Device Owner (Android Enterprise) yet, so it can't enforce settings, and it isn't built by CI yet.

## Done (unreleased)

- Delegation of Control: users or groups get scoped permissions (view, remote desktop, remote shell, actions, scripts, LAPS, help desk, users, password reset, and service, software, process and container management) over endpoints, OUs (with inheritance) or groups, with optional expiry. Delegated operators get their own console and see nothing outside their scope.
- Access policies (IAM): JSON policy documents with Effect, Action, Resource (OUs, groups, endpoints, users, tags) and Condition (time, source IP, MFA, tags, OS). Explicit deny wins, and everything else is denied by default. Policies attach to users, groups (including synced AD groups) and roles, optionally scoped. It ships OpenDirectory managed policies, a visual and JSON editor with validation, roles with Switch role, resource tags, a policy simulator and Access Analyzer. Delegations are stored as policies and older ones migrate automatically.
- Two-factor sign-in (TOTP) with a domain policy to require it, Reset two-factor for admins and `admin reset-mfa` for break-glass.
- Conditional Access: an access level for every endpoint, server and replica, lowered while a machine is at risk, with report only, a sign-in report and a confirmation when turning it on. Endpoints prove themselves with their device certificate. Browsers and phones count as unidentified devices.
- Two-factor sign-in can also be asked for after single sign-on, with a number of days to set it up.
- Agent updates in stages (pilot OUs, 25%, everyone), pausing by themselves when updates fail.
- Web console served by the desktop app's built-in server as well as standalone and Docker servers.
- Remote desktop in the browser: a low-latency stream encoded on the endpoint's GPU (NVENC, AMF, Quick Sync, VAAPI, VideoToolbox, software fallback) with keyboard, mouse and game mode on Windows and Linux; RDP through guacd; VNC with noVNC.
- Background mode: a hidden desktop session the signed-in user doesn't see. On Linux the agent runs a virtual display (Xvfb, Xvnc, or headless KWin with rootful Xwayland) with its own desktop session, streamed with XTEST input; on Windows Server it's a separate RDS session over browser RDP. Its own delegable permission (Background session), a Remote tools GPO switch, and background.open/close audit events. Needs agent 0.14.0.
- Tamper and removal protection on every agent: signed unenroll reports, tamper events (service stopped, disabled or edited, agent not running, Android Device Admin turned off), offline/stale/online alerts with shorter mobile thresholds, an optional one-time unenroll code, and Android Device Admin and Device Owner. See [tamper-protection.md](tamper-protection.md).
- Vulnerability management: finds known vulnerabilities on every endpoint (Ubuntu, Debian, Fedora, RHEL, Windows, macOS and common apps), marks the ones being exploited, and fixes them on one endpoint, all endpoints or automatically in a maintenance window. API and `od vuln`; the Admin Center pages follow. Needs agent 0.25.0.
- Security Alerts: connections to networks on a threat list, network scans, new listening programs, unusual DNS lookups, repeated failed sign-ins (to OpenDirectory, and to endpoints over SSH and Remote Desktop), one address trying many accounts, new devices on networks where OpenDirectory runs DHCP, a second DHCP server, and agent tampering, with what to do, closing, and Slack, Teams and webhook notifications. On Linux, the packets behind an alert are saved too. Saving them on Windows and macOS comes next.
- Internet access for agents: port forwarding, Cloudflare Tunnel, other tunnels and reverse proxies, and VPN addresses, any number at once, each with a setup page and a connection test. Not tried yet with a real Cloudflare account.
- Endpoint backups: user profiles, files, entire computers, databases, containers, Proxmox VE guests and Android phones, with retention, an offline queue, verification, alerts, and restores to the same or another endpoint. Not yet: Proxmox Backup Server as a repository, Windows disk images and locked files (VSS), and databases on Windows. Not tried yet on real Windows, macOS or Proxmox VE systems.

## Next

1. **Real-hardware validation** on Windows 10/11 and macOS 14+, and of the Domain Controller role on a clean Ubuntu or Debian server. Ship signed installers.
2. **Revert removed settings.** When a setting leaves a GPO, return the endpoint to its previous value.
3. **Windows certificate store import** for auto-enrolled certificates, and EAP-TLS in the RADIUS server.
4. **Over-the-air MDM.** Apple MDM (needs an APNs certificate) and Android Enterprise.
5. **Remote desktop follow-ups.** Audio in the low-latency stream, multi-monitor selection, keyboard and mouse control on macOS (the stream is view-only there today), and clipboard sync. Browser RDP through guacd still needs testing against real Windows hosts. Background mode: a just-in-time local account for Windows Server background sessions (today the operator signs in with their own), keeping a background session alive across reconnects, and a GNOME (Wayland-only) desktop option.
6. **Tamper protection follow-ups.** Device Owner provisioning by QR code, remote lock, wipe and lost mode for Device Owner phones, and refusing service stops on computers once packaging can stop the agent another way.
7. **DHCP failover** between primary and replica, and automatic promotion with a witness.
