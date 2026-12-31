<div align="center">

<img src="docs/brand/logo.svg" width="112" height="112" alt="OpenDirectory logo">

# OpenDirectory

**The directory for every computer you manage.**

Users, security groups, Group Policy and endpoint management for Windows, macOS, Linux and Android.<br>The parts of Windows Server and Active Directory you use every day, in one app that runs anywhere.

<a href="https://github.com/Lin8x/OpenDirectory/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Lin8x/OpenDirectory?label=release&color=3a63f3&style=for-the-badge"></a> <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/github/license/Lin8x/OpenDirectory?color=7b4fe0&style=for-the-badge"></a> <a href="https://github.com/Lin8x/OpenDirectory/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Lin8x/OpenDirectory/total?color=2ea44f&style=for-the-badge"></a> <a href="https://github.com/Lin8x/OpenDirectory/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Lin8x/OpenDirectory/ci.yml?branch=main&label=CI&style=for-the-badge"></a>

<br>

<a href="#windows"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-windows.svg"><img src="docs/buttons/light/get-windows.svg" width="210" height="54" alt="Get it for Windows"></picture></a> <a href="#macos"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-macos.svg"><img src="docs/buttons/light/get-macos.svg" width="210" height="54" alt="Get it for macOS"></picture></a> <a href="#linux"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-linux.svg"><img src="docs/buttons/light/get-linux.svg" width="210" height="54" alt="Get it for Linux"></picture></a><br>
<a href="#android"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-android.svg"><img src="docs/buttons/light/get-android.svg" width="210" height="54" alt="Get it for Android"></picture></a> <a href="#iphone-and-ipad"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-ios.svg"><img src="docs/buttons/light/get-ios.svg" width="210" height="54" alt="Get it for iPhone and iPad"></picture></a> <a href="#web-app"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-web.svg"><img src="docs/buttons/light/get-web.svg" width="210" height="54" alt="Open it as a web app"></picture></a> <a href="#docker"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-docker.svg"><img src="docs/buttons/light/get-docker.svg" width="210" height="54" alt="Run it in Docker"></picture></a><br>
<a href="https://github.com/Lin8x/OpenDirectory/releases"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/get-releases.svg"><img src="docs/buttons/light/get-releases.svg" width="210" height="54" alt="All releases and downloads"></picture></a>

<br>

<p align="center">
  <img src="docs/screenshots/card-1.webp" width="32%" alt="Every computer on one page. See what needs attention before somebody calls.">
  <img src="docs/screenshots/card-2.webp" width="32%" alt="Windows, Mac and Linux. Even the laptops that came with Windows Home.">
  <img src="docs/screenshots/card-3.webp" width="32%" alt="Check on it from your phone. The same servers and devices in the Android app.">
  <br><sub>Made-up company and people.</sub>
</p>

**Jump to:** [Overview](#overview) · [Installation](#installation) · [Quick start](#quick-start) · [Why I made this](#why-i-made-this) · [Building from source](#building-from-source) · [Verifying downloads](#verifying-downloads) · [Self-hosting](#self-hosting) · [Documentation](#documentation) · [Contributing](#contributing) · [Security](#security) · [License](#license)

</div>

<br>

# Overview

It starts with three computers and somebody who remembers all the passwords. Then there are fifteen, one person has left, and nobody is sure which laptops they could still sign in to. The usual answer is Windows Server and Active Directory, and that wants a server, licenses, and Windows Pro on every desk.

OpenDirectory is for the people who'd rather not. It manages users, security groups, organizational units, Group Policy, scripts, patches and device inventory for a whole fleet from one console. It works on the editions Active Directory can't reach, including **Windows Home** and unactivated Windows, and on **macOS, Linux and Android** too. Run the directory inside the desktop app for a small office or homelab, or on a dedicated Management Server, in Docker, or with replicas for failover. Check on it from your phone with the read-only Android and iOS apps.

<p align="center"><img src="docs/screenshots/overview.png" alt="The Admin Center overview: users, security groups, endpoints, compliance and recent activity" width="900"></p>

> **Status:** early but working. Linux is verified end to end. Windows and macOS build in CI on every change and still need more real-hardware testing. See the [roadmap](docs/ROADMAP.md).

## Features


<p align="center">
  <img src="docs/screenshots/how-it-works.svg" width="600" alt="A rule that says lock after 10 minutes goes out from one card to a Windows, a Mac and a Linux computer. Each one locks and gets a check mark.">
</p>

<table>
<tr>
<td width="50%" valign="top"><h3>👥 Give people an account</h3>One sign-in for every computer.</td>
<td width="50%" valign="top"><h3>📜 Set a rule once</h3>It works on Windows, Mac and Linux.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>💻 See every computer</h3>What's on, what's off and what needs help.</td>
<td width="50%" valign="top"><h3>🛠️ Fix it from your desk</h3>See the screen and take over.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>⬆️ Keep them up to date</h3>Send updates to all of them at once.</td>
<td width="50%" valign="top"><h3>💾 Back up everything</h3>Locked copies, on a schedule.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🛟 Stay up when a server fails</h3>A second one takes over.</td>
<td width="50%" valign="top"><h3>🎓 Learn as you go</h3>Every hard word is explained.</td>
</tr>
</table>

<details>
<summary><b>📋 The whole list, for IT people</b></summary>
<br>

#### Directory
Users, security groups and OUs with AD-style naming, fine-grained password policies (PSOs), self-service password change, LAPS and a 180-day Recycle Bin. Or run alongside your existing Active Directory domain (coexistence), migrate off it with password capture and a cutover, or add a directory-only replica that reads another OpenDirectory server.

#### Group Policy for every OS
One GPO applies through each platform's native mechanism (`net accounts`, `pwpolicy`, PAM, systemd and more), with OU links, priority, platform filters and RSoP.

#### Endpoint management
Live inventory and compliance, a Script Library with 20 templates, patch management, remote shell, remote desktop in the browser (a GPU-encoded low-latency stream for games and creative apps, plus RDP and VNC), RDP/VNC/SSH tunnels and a help desk chat. Agents report when they're removed, stopped or tampered with, and endpoints that go quiet raise alerts. No inbound ports needed.

#### Network services
Optional DNS, DHCP, an internal certificate authority with auto-enrollment, RADIUS, a read-only LDAP/LDAPS server and an experimental Samba AD domain controller.

#### Built for operations
Security baselines on day one, encrypted scheduled backups of the server and every endpoint to 10+ kinds of storage, replica servers with failover, agents that update themselves in rollout rings, and a full audit log.

#### Approachable
Learn mode explains every term next to its Active Directory equivalent, a Network Lab simulates designs before you build them, and a Classic layout feels like ADUC and GPMC.

</details>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/endpoints.png" alt="Endpoints list with OS, serial number, IP address, OU, compliance and status"><br><sub><b>Endpoints.</b> Every managed computer with its live status and compliance.</sub></td>
<td width="50%"><img src="docs/screenshots/endpoint-detail.png" alt="Endpoint detail with hardware, security, LAPS, signed-in users and network"><br><sub><b>Endpoint detail.</b> Hardware, security, LAPS, remote shell and help desk.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/gpo-editor.png" alt="GPO editor showing how each setting is enforced on Windows, macOS and Linux"><br><sub><b>Group Policy.</b> Each setting shows how it's enforced on every OS.</sub></td>
<td><img src="docs/screenshots/enrollment.png" alt="Enrollment page with a one-line install command that downloads the agent from the Management Server"><br><sub><b>Enrollment.</b> One command downloads the agent from your server and enrolls.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/topology.png" alt="Live topology map of the Management Server, subnets and endpoints"><br><sub><b>Topology Map.</b> A live view of servers, subnets and endpoints.</sub></td>
<td><img src="docs/screenshots/lab.png" alt="Network Lab designer with firewall, router, VLANs, servers and endpoints"><br><sub><b>Network Lab.</b> Design a network and simulate it before you build it.</sub></td>
</tr>
</table>

<br>

<sub>Click a section to expand it.</sub>

<details>
<summary><b>🔐 Identity and access</b></summary>

<br>

- **Password policies:** a Default Domain Password Policy plus fine-grained policies (PSOs) for groups, with history, expiry and lockout. Users change their own password, or redeem a one-time code from the help desk, with **Change password** on any sign-in screen.
- **LAPS:** each endpoint keeps a local administrator account with its own rotating password, stored encrypted on the server. Viewing it is audited.
- **Recycle Bin:** deleted users, groups, OUs, GPOs and scripts come back with their memberships and passwords for 180 days.
- **Domain Controller (experimental):** on a Linux Management Server with Samba installed, OpenDirectory provisions a Samba AD domain controller and keeps it in sync (users, groups and passwords). Windows, macOS and Linux computers can then do a real domain join with Kerberos. It hasn't been tested on real hardware yet, so try it on a test server first.

</details>

<details>
<summary><b>📜 Group Policy and scripts</b></summary>

<br>

- **GPOs** describe intents such as "lock the screen after 10 minutes", and the Endpoint Agent applies each one with the native mechanism on Windows, macOS, Linux and Android. Link GPOs to the domain or OUs, set priority, filter by platform, and see the resultant set of policy (RSoP) for any endpoint.
- **Script Library:** save scripts with parameters (passed as `OD_PARAM_<NAME>` environment variables, never pasted into the script), start from 20 built-in templates, and run them against any mix of endpoints, security groups and OUs. Attach a script to a GPO to run it **at startup, at sign-in, on a schedule or once**, inherited through OU links like GPO scripts in AD. From the CLI: `od script run "Disk usage report" --ou Servers -p PATH=/var`.

</details>

<details>
<summary><b>💻 Endpoints</b></summary>

<br>

- **Endpoint Agent:** a headless, low-priority background service (Windows Service, launchd daemon or systemd unit) that checks in every 15 seconds over the LAN, or from outside it through a forwarded port, Cloudflare Tunnel, another tunnel or a VPN. The **Internet Gateway** serves only agents and uses device certificates. The **Android agent** checks in about every 15 minutes through the system job scheduler.
- **Patch Management:** pending OS updates on every endpoint, with scan and install for endpoints, groups or OUs.
- **Remote support:** an interactive terminal on any endpoint, RDP, VNC or SSH through an encrypted tunnel, user notifications and a help desk chat. Endpoints never need inbound ports.
- **Agent updates:** agents older than the server download the matching build from the Management Server, check its SHA-256, swap it in and roll back on their own if the new version can't check in. Choose the rollout ring in **Settings > Endpoint Agent updates**: all endpoints, pilot OUs only, or off. Older agents keep working with a newer server.
- **Mobile devices:** track phones and tablets and download Apple configuration profiles for Wi-Fi, passcode rules and your root CA. Over-the-air MDM enrollment isn't supported yet.

</details>

<details>
<summary><b>🌐 Network services</b></summary>

<br>

The Management Server can host the roles a Windows Server usually provides, each off until you turn it on in **Network Services**: a **DNS server** for the domain with records for every endpoint, a **DHCP server**, an internal **certificate authority** (with GPO settings to trust it and auto-enroll machine certificates), a **RADIUS server** for VPNs and network devices (PAP and MS-CHAPv2), and a read-only **LDAP/LDAPS server** with an AD-style schema.

</details>

<details>
<summary><b>🛟 Availability and recovery</b></summary>

<br>

- **Replication and failover:** add read-only **replica servers** under **Replication & Failover**. Each copies the whole directory every minute and serves agents, sign-in, DNS, RADIUS and LDAP. Agents learn every server and fail over automatically. If the primary is lost, **promote** a replica.
- **Endpoint backups:** back up user profiles, files, entire computers, databases, Docker containers, Proxmox VE guests and Android phones, on any schedule, to one or more repositories. Backups are encrypted on the endpoint and only changes are sent. They wait on the endpoint while there is no connection, follow Proxmox-style retention, and restore to the same or another endpoint after a test restore. See [docs/backups.md](docs/backups.md).
- **Server Backup:** one `.odbackup` file holds the whole configuration, encrypted with a passphrase (Argon2id + XChaCha20-Poly1305). Jobs run on any schedule (every N minutes to months, monthly, or a cron expression) with keep-last, daily/weekly/monthly and age-based retention, retries and failure alerts, to a local folder or SMB/NFS share, SFTP, FTPS/FTP, WebDAV, S3-compatible storage, any HTTPS endpoint, Google Drive, OneDrive or Dropbox. Restores are verified first and keep the old data in a `pre-restore` folder.

<details>
<summary><b>Sign-in and break-glass recovery</b></summary>

The Admin Center always asks for a sign-in, because it can run scripts, open remote shells and change Group Policy on every enrolled endpoint. The first Domain Admin is the account you create in the setup wizard; there is no default or generated password. Two-factor sign-in with any authenticator app is built in, and a policy can require it. **Delegation of Control** lets accounts that aren't Domain Admins sign in and manage only the endpoints, OUs, groups and users delegated to them, optionally until a set time. **Conditional Access** limits what any account can do from each endpoint, server or replica, so one compromised machine can't reach everything. If it locks you out, run `sudo opendirectory-server conditional-access off` on the server.

If every Domain Admin is locked out and the directory is hosted in the Admin Center on this computer, click **Forgot password?** on the sign-in screen. Your operating system asks for an administrator password in its own prompt (polkit on Linux, UAC on Windows, the macOS authorization dialog), so OpenDirectory never sees it. Then you pick the Domain Admin and set a new password.

On a standalone Management Server, recover from the console of the server host. These commands read the directory on disk, need root (Administrator on Windows) or the account that owns the data directory, have no network API, and write a `user.password_reset.break_glass` entry to the audit log:

```bash
sudo opendirectory-server admin list
sudo opendirectory-server admin reset-password <user>             # prompts for the new password
sudo opendirectory-server admin reset-password <user> --generate  # prints a random temporary password
```

The reset follows the password policy, signs out the account's existing sessions and, with `--enable`, re-enables a disabled account. The default data directory is `/var/lib/opendirectory` (`C:\ProgramData\OpenDirectory\server` on Windows). For the Admin Center's built-in server, pass `--data-dir ~/.local/share/dev.opendirectory.admincenter/server` (`%APPDATA%\dev.opendirectory.admincenter\server` on Windows, `~/Library/Application Support/dev.opendirectory.admincenter/server` on macOS).

</details>

<details>
<summary><b>Reset settings and factory reset</b></summary>

**Settings → Reset** has two options. Both ask for your password again and for the domain name typed out, and both are written to the audit log first.

- **Reset settings to defaults** restores server settings (Default Domain Password Policy, branding, retention, naming convention, agent update rollout, DNS/DHCP/RADIUS/LDAP settings, backup plans, integrations) and, optionally, the Admin Center's own preferences. Users, groups, OUs, computers, GPOs, scripts and certificates are kept.
- **Factory reset** erases the whole data directory (directory, GPOs, enrolled endpoints, keys, certificates and the audit log) and opens the setup wizard. It offers a backup first. In the Admin Center hosting the directory, your operating system asks for an administrator password before anything is erased. A standalone server is reset on its host: stop the service, then run `sudo opendirectory-server factory-reset`. The new directory's first audit log entry records the reset.

</details>

</details>

<details>
<summary><b>⬆️ Updates and verification</b></summary>

<br>

- **Everything updates from inside the app.** The Admin Center works out how it was installed and updates the right way: its signed updater for installers, AppImage, .deb and .rpm; the package manager for Flatpak, Snap, Scoop, Chocolatey, the AUR, pacman and Nix. Choose daily, weekly or manual checks, notify or download-then-ask, and the stable or beta channel in **Settings → About and updates**.
- **The Management Server** checks daily and updates itself from **Settings** (packages, services and binaries; in Docker, optionally through the Docker socket). It saves the database before migrating and puts it back if the new version can't upgrade it.
- **Endpoint Agents** update from the Management Server in rollout rings. The web console shows **Update ready, reload** when the server is upgraded, and the mobile apps check daily.
- **Every download is verified** against the official keys before anything is installed. See [Verifying downloads](#verifying-downloads).

</details>

<br>

# Installation

<p align="center">
Install the <b>Admin Center</b>, the app you run everything from, on your computer.<br>
<sub>Every button downloads the latest release from GitHub. After that, the app updates itself.</sub>
</p>

## Windows

<p align="center">
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-windows-x64-setup.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/exe.svg"><img src="docs/buttons/light/exe.svg" width="248" height="64" alt="Download the Windows .exe installer"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-windows-x64.msi"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/msi.svg"><img src="docs/buttons/light/msi.svg" width="248" height="64" alt="Download the Windows .msi package"></picture></a>
<a href="#windows-one-command"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/terminal.svg"><img src="docs/buttons/light/terminal.svg" width="248" height="64" alt="Install on Windows with one command"></picture></a>
</p>

<a id="windows-one-command"></a>Or install with one command in PowerShell (run it as your usual user, not as admin):

```powershell
irm https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.ps1 | iex
```

Or use a package manager:

```powershell
scoop install https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-scoop.json
winget install Lin8x.OpenDirectory          # once the winget-pkgs listing is approved
choco install opendirectory                 # once the Chocolatey listing is approved
```

<sub>Windows 10 and 11, x64. Pick the <code>.msi</code> to deploy with Group Policy, Intune or ConfigMgr, the <code>.exe</code> for a single PC, or the <a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-windows-x64-portable.zip">portable .zip</a> to run it without installing.</sub>

**Update:** Settings → About and updates → **Update now** (or run the one-line install again). **Uninstall:** Settings → Apps, or `& ([scriptblock]::Create((irm https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.ps1))) -Uninstall`.

## macOS

<p align="center">
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-macos-universal.dmg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/dmg.svg"><img src="docs/buttons/light/dmg.svg" width="248" height="64" alt="Download the macOS .dmg disk image"></picture></a>
<a href="#macos-one-command"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/terminal.svg"><img src="docs/buttons/light/terminal.svg" width="248" height="64" alt="Install on macOS with one command"></picture></a>
<a href="#macos-homebrew"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/homebrew.svg"><img src="docs/buttons/light/homebrew.svg" width="248" height="64" alt="Install with Homebrew"></picture></a>
</p>

<a id="macos-one-command"></a>Or install with one command in Terminal:

```bash
curl -fsSL https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.sh | sh
```

<a id="macos-homebrew"></a>Or with Homebrew:

```bash
brew install --cask lin8x/tap/opendirectory
```

<sub>One universal app for Apple silicon and Intel Macs. It isn't notarized yet: the first time, right-click it in Applications and choose <b>Open</b>.</sub>

**Update:** Settings → About and updates → **Update now**. **Uninstall:** drag it to the Trash, `brew uninstall --cask opendirectory`, or `curl -fsSL https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.sh | sh -s -- --uninstall`.

## Linux

<p align="center">
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-amd64.deb"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/deb.svg"><img src="docs/buttons/light/deb.svg" width="248" height="64" alt="Download the .deb package for Debian and Ubuntu"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-x86_64.rpm"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/rpm.svg"><img src="docs/buttons/light/rpm.svg" width="248" height="64" alt="Download the .rpm package for Fedora, RHEL and openSUSE"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-x86_64.pkg.tar.zst"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/arch.svg"><img src="docs/buttons/light/arch.svg" width="248" height="64" alt="Download the Arch Linux package"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-x86_64.AppImage"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/appimage.svg"><img src="docs/buttons/light/appimage.svg" width="248" height="64" alt="Download the AppImage"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-x86_64.flatpak"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/flatpak.svg"><img src="docs/buttons/light/flatpak.svg" width="248" height="64" alt="Download the .flatpak bundle"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-amd64.snap"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/snap.svg"><img src="docs/buttons/light/snap.svg" width="248" height="64" alt="Download the .snap package"></picture></a>
<a href="#linux-one-command"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/terminal.svg"><img src="docs/buttons/light/terminal.svg" width="248" height="64" alt="Install on Linux with one command"></picture></a>
<a href="#linux-repositories"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/apt.svg"><img src="docs/buttons/light/apt.svg" width="248" height="64" alt="Install from the APT repository"></picture></a>
<a href="#linux-repositories"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/dnf.svg"><img src="docs/buttons/light/dnf.svg" width="248" height="64" alt="Install from the DNF and Zypper repository"></picture></a>
</p>

<p align="center">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/flathub.svg"><img src="docs/buttons/light/flathub.svg" width="248" height="64" alt="Coming soon to Flathub"></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/snapstore.svg"><img src="docs/buttons/light/snapstore.svg" width="248" height="64" alt="Coming soon to the Snap Store"></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/aur.svg"><img src="docs/buttons/light/aur.svg" width="248" height="64" alt="Coming soon to the AUR"></picture>
</p>

<a id="linux-one-command"></a>Or install with one command. It picks the right package for your distribution:

```bash
curl -fsSL https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.sh | sh
```

<sub>64-bit PCs (x86_64). A <a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-AdminCenter-linux-x86_64.tar.gz">tarball</a> runs from any folder. On Alpine, use the Flatpak (the app needs glibc).</sub>

**Update:** Settings → About and updates → **Update now** (it asks for your password for .deb and .rpm, and runs `flatpak update` or your AUR helper when those installed it). **Uninstall:** your package manager, or `curl -fsSL https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.sh | sh -s -- --uninstall`.

<a id="linux-repositories"></a>
<details>
<summary><b>Install with apt, dnf or zypper</b></summary>

<br>

System updates then keep the Admin Center current. The repositories also have `opendirectory-server`, `opendirectory-agent` and `opendirectory-cli` (the `odctl` command), and are signed with the [release key](docs/verify.md).

**Debian, Ubuntu, Linux Mint, Pop!_OS (APT)**

```bash
curl -fsSL https://github.com/Lin8x/OpenDirectory/releases/download/repodata/opendirectory.gpg | sudo tee /usr/share/keyrings/opendirectory.gpg >/dev/null
echo "deb [signed-by=/usr/share/keyrings/opendirectory.gpg] https://github.com/Lin8x/OpenDirectory/releases/download repodata/" | sudo tee /etc/apt/sources.list.d/opendirectory.list
sudo apt update && sudo apt install open-directory-admin-center
```

**Fedora, RHEL 10, Rocky Linux 10, AlmaLinux 10 (DNF)**

```bash
sudo curl -fsSL -o /etc/yum.repos.d/opendirectory.repo https://github.com/Lin8x/OpenDirectory/releases/download/repodata/opendirectory.repo
sudo dnf install open-directory-admin-center
```

On Rocky Linux 10 and AlmaLinux 10, first run `sudo dnf install epel-release dnf-plugins-core && sudo dnf config-manager --set-enabled crb`. On RHEL 10, turn on [EPEL](https://docs.fedoraproject.org/en-US/epel/getting-started/) and CodeReady Builder. Version 9 has no WebKitGTK 4.1, which the Admin Center needs, so use the Flatpak there. The server and agent packages install on both.

**openSUSE (Zypper)**

```bash
sudo zypper addrepo --refresh https://github.com/Lin8x/OpenDirectory/releases/download/repodata/opendirectory.repo
sudo zypper install open-directory-admin-center
```

If dnf or zypper asks you to trust a key, its fingerprint must be `4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79`.

</details>

<details>
<summary><b>AUR, Flathub, Snap Store and Nix</b> (coming soon)</summary>

<br>

These go live as each one is published.

**Arch, Manjaro, EndeavourOS (AUR)**

```bash
yay -S opendirectory-admin-center-bin
```

**Flathub, Snap Store and Nix**

```bash
flatpak install flathub io.github.lin8x.OpenDirectory
sudo snap install opendirectory-admin-center
nix profile install 'github:Lin8x/OpenDirectory?dir=packaging/nix'
```

</details>

## Docker

```bash
docker run -d --name opendirectory --restart unless-stopped -p 8443:8443 \
  -e OD_PUBLIC_HOST=<this host's name or IP> -v opendirectory-data:/var/lib/opendirectory \
  ghcr.io/lin8x/opendirectory:latest
```

Then open `https://<host>:8443` in any browser. A small multi-arch image (amd64, arm64) with a health check, signed with cosign. [`compose.yaml`](compose.yaml), a [Portainer stack](packaging/docker/portainer-stack.yml) and templates for [Unraid](packaging/docker/unraid-opendirectory.xml), [TrueNAS](packaging/docker/truenas-compose.yaml) and [CasaOS](packaging/docker/casaos-compose.yaml) are included. See [Self-hosting](#self-hosting).

**Update:** `docker compose pull && docker compose up -d`, or **Update now** in Settings when self-update is turned on. **Uninstall:** `docker compose down` (add `-v` to delete the data volume).

## Android

<p align="center">
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory.apk"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/apk.svg"><img src="docs/buttons/light/apk.svg" width="248" height="64" alt="Download the Android app"></picture></a>
<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/Lin8x/OpenDirectory"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/obtainium.svg"><img src="docs/buttons/light/obtainium.svg" width="248" height="64" alt="Add to Obtainium"></picture></a>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/fdroid.svg"><img src="docs/buttons/light/fdroid.svg" width="248" height="64" alt="Coming soon to F-Droid"></picture>
</p>

**OpenDirectory for Android** is a read-only Admin Center: the overview, users, devices and the audit log of your Management Server, in a 50 KB app with no trackers. Make changes in the desktop Admin Center or the web console. To manage the phone itself, install the **Endpoint Agent** from **Admin Center → Enrollment → Android** ([`OpenDirectory-Agent-android.apk`](https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-Agent-android.apk)).

<p align="center"><img src="docs/screenshots/android-overview.png" width="260" alt="The Android app's overview (demo data)"> <img src="docs/screenshots/android-devices.png" width="260" alt="The Android app's device list (demo data)"></p>

**Update:** About → **Update now** downloads the new APK, checks it and asks Android to install it (or opens Obtainium or F-Droid if they installed it). **Uninstall:** long-press the icon → Uninstall.

## iPhone and iPad

<p align="center">
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-iOS.ipa"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/ipa.svg"><img src="docs/buttons/light/ipa.svg" width="248" height="64" alt="Download the .ipa"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/altstore-source.json"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/altstore.svg"><img src="docs/buttons/light/altstore.svg" width="248" height="64" alt="Add the source to AltStore or SideStore"></picture></a>
<a href="https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-iOS-Xcode.zip"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/xcode.svg"><img src="docs/buttons/light/xcode.svg" width="248" height="64" alt="Build it yourself with Xcode"></picture></a>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/testflight.svg"><img src="docs/buttons/light/testflight.svg" width="248" height="64" alt="Coming soon to TestFlight"></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/appstore.svg"><img src="docs/buttons/light/appstore.svg" width="248" height="64" alt="Coming soon to the App Store"></picture>
</p>

The same read-only app for iOS and iPadOS 16+, in SwiftUI. Until it's on TestFlight and the App Store:

- **AltStore or SideStore:** add the source `https://github.com/Lin8x/OpenDirectory/releases/latest/download/altstore-source.json` (in the EU, AltStore PAL works too), then install OpenDirectory. With a free Apple ID, sideloaded apps must be refreshed every 7 days, which AltStore and SideStore do for you.
- **Xcode:** download `OpenDirectory-iOS-Xcode.zip`, open the project, pick your Team and press Run. Steps are in [BUILD-iOS.md](apps/ios/BUILD-iOS.md).
- **No install:** open your server's web console in Safari and choose **Share → Add to Home Screen** (see [Web](#web-app)).

**Update:** About → **Update** opens AltStore or SideStore on the new version (iOS doesn't let apps update themselves). **Uninstall:** long-press the icon → Remove App.

## Web app

<a href="#self-hosting"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/buttons/dark/web.svg"><img src="docs/buttons/light/web.svg" width="248" height="64" alt="Use the web app"></picture></a>

Every Management Server serves the Admin Center to browsers at its own address, for example `https://192.168.1.10:8443/`. Install it as an app from Chrome, Edge or Safari (**Install** / **Add to Home Screen**). It updates when the server does, and shows **Update ready, reload**.

<details>
<summary><b>Endpoint Agent, Management Server and CLI</b></summary>

<br>

You don't download the Endpoint Agent by hand: **Admin Center > Enrollment** shows one command that downloads it from your Management Server and enrolls the computer. To roll it out to a whole fleet, every release also has agent packages for your deployment tool:

| OS | Package | Unattended install |
| --- | --- | --- |
| Windows | `OpenDirectory-Agent-windows-x64.msi` | `msiexec /i OpenDirectory-Agent-windows-x64.msi /qn SERVER=https://dc01.example.com:8443 TOKEN=<token> FINGERPRINT=<sha256>` (Group Policy, Intune, ConfigMgr, RMM) |
| macOS | `OpenDirectory-Agent-macos-universal.pkg` | Stage `/Library/Application Support/OpenDirectory/enroll.conf` with `SERVER=`, `TOKEN=` and `FINGERPRINT=` lines, then install the package with your MDM |
| Linux | `opendirectory-agent-linux-amd64.deb`, `-x86_64.rpm`, `-x86_64.pkg.tar.zst` | Stage `/etc/opendirectory/enroll.conf` the same way, then install the package (Ansible, Puppet, Salt, kickstart) |

The **Management Server** and the **od CLI** are built into the Admin Center. For a dedicated server, use the [Docker image](docs/DOCKER.md), the `opendirectory-server` and `opendirectory-cli` Linux packages (there the command is `odctl`, because Linux already has an `od`), or the raw binaries on the [Releases page](https://github.com/Lin8x/OpenDirectory/releases/latest). Packaging details are in [packaging/README.md](packaging/README.md).

</details>

<br>

# Quick start

> **New to directory services?** Open **Guide** in the Admin Center's sidebar. The [Beginner's guide](apps/admin-center/guide/README.md) explains domains, OUs, users, groups, Group Policy, agents and enrollment in plain language, then walks you from installing to managing your first computer, with screenshots and a glossary of Active Directory equivalents.

**1. Install the Admin Center** from [Download](#installation) and open it.

**2. Create your domain.** Choose **Create a new directory**. The setup wizard creates the domain and the first Domain Admin, then applies a **security baseline**: Custom, Minimal, Home/Homelab, Small Business, Enterprise, Education or High Security. You can layer modifiers on top: security level, patch rings, device ownership, admin model, USB policy, remote access, compliance packs (HIPAA, PCI DSS, SOC 2, CMMC, GDPR, FERPA, CIPA) and rollout. A review screen shows every OU, group and GPO before anything is created. Turn on **Launch at startup** so the directory comes back after a reboot.

**3. Enroll computers.** Open **Enrollment**, create a token, and run the command it shows on each computer as Administrator or root. The command downloads the Endpoint Agent from your Management Server, checks its SHA-256 and installs the background service. Prefer a file? The same page builds a ready-to-run installer (Windows .zip, macOS .command, Linux .sh) with the server and token built in. Use the fleet packages (see [Download](#installation)) to roll it out through Group Policy, Intune or an MDM.

**4. Let people sign in.** Create users, add them to a security group, then add a **Sign-in accounts** setting to a GPO. The agent creates matching local accounts on each endpoint.

<details>
<summary><b>Headless server (no GUI)</b></summary>

```bash
sudo opendirectory-server install-service     # systemd, launchd or a Windows Service; starts at boot
od init --server https://<host>:8443 --fingerprint <sha256>   # interactive wizard, or pass --baseline, --organization, ... flags
od status
```

With the `opendirectory-cli` Linux package, type `odctl` instead of `od`.

`od init --help` lists every flag, so setup can be fully scripted (`OD_PASSWORD` supplies the password). `od init --dry-run` prints the plan without creating anything. For Docker, see [Docker and web mode](#docker).

</details>

<br>

# Why I made this

Looking after a handful of computers shouldn't need a Windows Server license, and it shouldn't leave out the Macs, the Linux machines and the laptops that came with Windows Home. I wanted those tools to be free and to work on all of them.

In 2022 a man told Tim Cook that he couldn't send his mum certain videos, because he had an iPhone and she didn't, and asked if Apple would fix it. Cook's answer was ["Buy your mom an iPhone."](https://www.npr.org/2022/09/08/1121756012/iphone-android-text-message-green-blue-tim-cook) Apple had already talked about this in private. Years before, one of its executives [wrote in an email](https://www.theverge.com/2021/4/9/22375128/apple-imessage-android-eddy-cue-emails-epic-deposition) that putting iMessage on Android would make it easier for iPhone families to give their kids Android phones. The green bubble was a decision, and it sells iPhones.

Samsung does its own version of this. It ran ads making fun of Apple for taking away the headphone jack, and when it took away its own, it [quietly took the ads down](https://appleinsider.com/articles/19/08/08/samsung-removes-ads-mocking-apple-after-removing-headphone-jack).

After a while you see it everywhere. Your phone or your app won't do some ordinary thing, and you assume it must be hard. Usually it isn't. Somebody worked out that they'd make more money if you couldn't. That bothers me, because tech is the one place where a person with an idea can make almost anything, and most people only ever get to see the fences. You should have some of that freedom too.

So I want there to be free, open source versions of the apps we use every day. They should be safe, with all the code out in the open so anyone can check it. You should be able to back them up, and they should feel good enough that you'd put them on your mum's phone. I build them with AI because that's the quickest way for me to get an app to that point, keep it free, and still add the things people ask for. If something is missing or broken, [tell me](https://github.com/Lin8x/OpenDirectory/issues).

If you'd like to help me keep going, you can [support me on PayPal](https://paypal.me/parprogrammer) (@parprogrammer). The apps stay free either way.

<br>

# Building from source

New to Rust, Cargo or Tauri? Start with [docs/GUIDE.md](docs/GUIDE.md), a plain-language tour of the whole project.

Every developer task has a script in `scripts/`: `.sh` for Linux and macOS, `.ps1` for Windows. They all hand off to `xtask/`, a small Rust program, so each task behaves the same on every OS. If Rust isn't installed yet, the scripts tell you how to install it.

```bash
./scripts/setup.sh        # first time: UI deps, rustfmt/clippy, git hooks, then doctor
./scripts/doctor.sh       # check your toolchain and environment, with a fix for anything missing
./scripts/dev.sh          # Admin Center with hot reload
./scripts/dev.sh --browser   # dev Management Server + UI in your browser
./scripts/test.sh         # Rust tests + UI typecheck
./scripts/lint.sh         # rustfmt, clippy (warnings are errors), UI typecheck
./scripts/fmt.sh          # format Rust code
./scripts/build.sh --app  # release binaries + the Admin Center installer for this OS
./scripts/clean.sh        # remove build output
./scripts/commit.sh       # guided Conventional Commit
./scripts/x.sh help       # everything else
```

On Windows, run the same names with `.ps1` in PowerShell, for example `.\scripts\dev.ps1 --browser`. If PowerShell refuses to run scripts, allow local scripts once with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

<details>
<summary><b>Every script</b></summary>

| Script | Does |
| --- | --- |
| `setup` | First-time setup: UI dependencies, Rust components, git hooks, then `doctor` |
| `doctor` | Checks Rust, Node, OS packages, git and signing setup, and prints a fix for each problem |
| `dev` | Runs the Admin Center with hot reload (`--browser` for a dev server + browser UI) |
| `build` | Release build of the server, agent and CLI (`--app` adds the Admin Center installer) |
| `test` | Rust tests and the UI typecheck |
| `lint` | Formatting check, clippy and the UI typecheck |
| `check` | `lint` + `test`, exactly what CI runs |
| `fmt` | Formats all Rust code |
| `clean` | Deletes build output (`target/`, UI `dist/`) |
| `trim [GB]` | Shrinks `target/` when it's over a size cap (default 40 GB). `build`, `test`, `lint`, `check`, `dev` and `release` do this automatically first; set `OD_TARGET_MAX_GB` to change the cap, or `0` to turn it off |
| `commit` | Walks you through a Conventional Commit message |
| `hooks` | Turns on the git hooks in `.githooks/` |
| `version` | Shows the version in every manifest and whether they agree |
| `release` | Cuts a release (see below) |
| `updater-keys` | Generates the in-app update signing key (one time) |
| `updater-secrets` | Uploads that key to GitHub Actions secrets with `gh` |
| `x` | Runs any task by name: `./scripts/x.sh <task>` |

</details>

Prefer typing Cargo? `cargo x <task>` does the same thing as `./scripts/<task>.sh`.

<details>
<summary><b>Releasing</b></summary>

<br>

```bash
./scripts/status.sh                    # read-only: local, main, the latest release and what's unreleased
./scripts/release.sh patch --dry-run   # preview the version bump and changelog
./scripts/release.sh patch             # or minor / major / 1.4.0
```

`status` changes nothing apart from a `git fetch` (`--no-fetch` works offline, `--json` is machine-readable). It uses `gh` when you're signed in and falls back to the public GitHub API. `release` stops unless you're on `main` with a clean tree, fast-forwards `main` with `git pull --ff-only` (it stops, and never merges or resets, if the histories have diverged), runs lint and tests, bumps the version everywhere, prepends the changelog from Conventional Commits, commits `chore(release): vX.Y.Z`, tags it, pushes and finishes with `status`. Whenever `main` carries a version without a GitHub Release, `.github/workflows/release.yml` builds every platform (including the Android apps and, on a macOS runner, the iOS app), signs everything, writes `SHA256SUMS`, `SHA256SUMS.asc`, the update manifests and the SBOM, pushes the signed container image and updates the Homebrew tap, the AltStore source and the package manifests. A version like `0.15.0-beta.1` goes out as a pre-release on the beta channel. If `main` is protected, use `--no-push`, push the commit to a branch and merge it: the release is published when it lands.

Releases are signed in CI with keys kept only in GitHub secrets: the OpenPGP release key (`SHA256SUMS.asc`), the update key (`SHA256SUMS.sig` and the Admin Center's update bundles), the Android certificate and keyless cosign for the image.

</details>

<br>

# Verifying downloads

Every release is signed, so you can prove a download is the official one.

| | Fingerprint |
| --- | --- |
| **Release key** (OpenPGP), signs `SHA256SUMS` | `4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79` |
| **Android certificate** (SHA-256) | `CD:18:A1:4A:11:46:0E:E6:91:A3:05:C5:42:42:BB:7C:5C:DB:B3:DE:FB:DA:DF:F3:09:CD:E9:E3:D1:58:70:5B` |
| **Container image** | cosign, keyless, from this repository's release workflow |

```bash
./scripts/verify.sh ~/Downloads/OpenDirectory-AdminCenter-linux-amd64.deb
```

Or by hand: `gpg --verify SHA256SUMS.asc SHA256SUMS`, then `sha256sum --ignore-missing -c SHA256SUMS`. The one-line installers do both before installing anything, and the apps check every update against the official keys. Step-by-step instructions for each platform, and the key rotation policy, are in [docs/verify.md](docs/verify.md). The public key is in [`docs/release-key.asc`](docs/release-key.asc).

Installers aren't code-signed by Apple or Microsoft yet: Windows SmartScreen asks you to confirm (**More info** → **Run anyway**), and on macOS you right-click the app and choose **Open** the first time.

<br>

# Self-hosting

The Management Server runs anywhere: inside the desktop Admin Center, as a system service (`sudo opendirectory-server install-service`), or in [Docker](#docker). It serves the web console, the API, the `od` CLI and the Endpoint Agents on one HTTPS port.

- **Docker, Compose, Portainer, Unraid, TrueNAS, CasaOS:** [docs/DOCKER.md](docs/DOCKER.md).
- **Reverse proxy:** ready-made [Caddy](packaging/reverse-proxy/Caddyfile), [nginx](packaging/reverse-proxy/nginx.conf) and [Traefik](packaging/reverse-proxy/traefik-compose.yaml) configurations. Set `OD_TRUST_PROXY=1` behind one.
- **Health and monitoring:** `/healthz`, `/readyz`, and Prometheus metrics at `/metrics` with `OD_METRICS=1`.
- **Single sign-on:** optional OpenID Connect (Entra ID, Google, Okta, Keycloak, Authentik) under **Settings**.
- **Settings:** command-line flags or `OD_*` environment variables (`opendirectory-server --help`); structured JSON logs with `OD_LOG_FORMAT=json`.
- **Privacy:** no telemetry. Update checks are plain requests to GitHub with no identifiers.

<br>

# Documentation

- [Beginner's guide](apps/admin-center/guide/README.md): domains, OUs, Group Policy and enrollment in plain language (also built into the app under **Guide**).
- [Docker and self-hosting](docs/DOCKER.md) · [Tamper and removal protection](docs/tamper-protection.md) · [Verifying downloads](docs/verify.md) · [Packaging](packaging/README.md) · [Building for iOS](apps/ios/BUILD-iOS.md)
- [Architecture](docs/ARCHITECTURE.md) · [Code tour](docs/GUIDE.md) · [Roadmap](docs/ROADMAP.md) · [Changelog](CHANGELOG.md)

<details>
<summary><b>How it works</b></summary>

<br>

```mermaid
flowchart LR
    AC["Admin Center<br/>(desktop or browser)"] -- HTTPS --> MS
    CLI["od CLI"] -- HTTPS --> MS
    MS["Management Server<br/>directory · GPO engine · API"]
    MS -- "replicates" --> R["Replica servers"]
    EA["Endpoint Agents<br/>Windows · macOS · Linux"] -- "check in over pinned TLS<br/>(LAN or Internet Gateway)" --> MS
    AA["Android agent"] -- "check in" --> MS
```

| Component | Binary | What it is |
| --- | --- | --- |
| Admin Center | `opendirectory-admin-center` | Native desktop app (Tauri). Hosts the Management Server in-process (a tray icon keeps it running while it does), or connects to a remote one and quits when closed. |
| Management Server | `opendirectory-server` | Directory database (SQLite), Group Policy engine and REST API over TLS. Same code as the embedded server. |
| Endpoint Agent | `opendirectory-agent` | Low-priority background service that applies GPOs, runs jobs and reports inventory and compliance. |
| Android agent | `apps/android-agent` | 48 KB Android app with inventory, security status, the managed-device notice and help desk chat. |
| Android app | `apps/android-mobile` | Read-only Admin Center for phones and tablets (about 50 KB). |
| iOS / iPadOS app | `apps/ios` | Read-only Admin Center in SwiftUI. |
| CLI | `od` (`odctl` in the Linux packages) | Everything the Admin Center does, scriptable, with `od explain <term>` for newcomers. |

Agents always connect out to the Management Server and pin its certificate fingerprint, so endpoints never need inbound ports. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the details.

<details>
<summary><b>Repository layout</b></summary>

```
crates/od-core     shared model, Group Policy engine (RSoP), agent protocol
crates/od-client   HTTPS client with certificate pinning
crates/od-server   Management Server (axum + SQLite)
crates/od-agent    Endpoint Agent
crates/od-cli      `od`
apps/admin-center  Admin Center (React + Tauri)
apps/android-agent Android Endpoint Agent (Kotlin, no AndroidX)
apps/android-mobile read-only Android app
apps/android-shared code both Android apps share (updates, About screen)
apps/ios           read-only iOS / iPadOS app (SwiftUI)
packaging/         installers, store manifests and install scripts
docs/              guide, architecture, roadmap and screenshots
```

</details>

</details>

<br>

# Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, commit conventions and git hooks, and the [Code of Conduct](CODE_OF_CONDUCT.md).

# Security

Please report vulnerabilities privately: see [SECURITY.md](SECURITY.md).

# License

OpenDirectory is licensed under the [Apache License 2.0](LICENSE).
