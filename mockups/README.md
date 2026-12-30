# UI mockups

Clickable HTML prototypes of new or reworked screens. Each one is approved before the real screens are built, then kept here as a reference. Mockups are never shipped and aren't app code: the real apps stay native (React + Tauri for the Admin Center, Kotlin for Android, SwiftUI for iOS, Rust for the Endpoint Agent).

## Mockups

| Mockup | What it covers | Status | Link |
|---|---|---|---|
| [admin-center](admin-center/) | Tickets and ticketing connections, Remote Access Rules, remote sessions with clipboard and file transfer, managing an endpoint, the Help Desk technician role with limited permissions, web console sign-in with two-step codes and recovery codes, Settings → Sign-in & security, Settings → Linked devices (QR code, Find nearby, Type it in), Settings → About and updates, Backup & Restore, the mobile app's PIN or password lock and server linking, and tamper and removal protection (Settings → Endpoint protection, Left management and Tamper status, one-time unenroll codes), and the adaptive layout at every window shape (Window switch in the control strip), and twelve app icon concepts to pick from with the Settings → Appearance → App icon setting | Draft | [Open](https://claude.ai/artifact/FUHPbLWUEyQ9nZtvxj2LX9) |
| [endpoint-desktop](endpoint-desktop/) | What employees see on a managed Windows, macOS or Linux computer, with the Endpoint Agent visible (tray icon, status window) or hidden (no icon), including the managed-device notice, remote session consent, Help Desk chat, restart prompts and compliance alerts, plus an Android phone with the agent's uninstall protection and Leave management with a code | Draft | [Open](https://claude.ai/artifact/7hbuHYJ5zFPurRU8Vn3UU7) |
| [setup-wizard](setup-wizard/) | The setup wizard's Connect to Active Directory step and what Test connection says for each failure (no LDAPS certificate, refused, timeout, DNS, certificate problems, LDAP 49 bind codes, base DN not found, StartTLS, LDAP signing), with next steps and the raw error behind Details; the same on Integrations | Approved | [Open](https://claude.ai/artifact/JEFpuFuR5x6WXYonXYo8Yk) |
| [connections](connections/) | The existing Enrollment, Settings → Internet access for agents, Connect another Admin Center, Replication and Endpoints screens, with local network or internet at enrollment, and Cloudflare Tunnel, VPN and other tunnels beside port forwarding | Approved | [Open](https://claude.ai/artifact/Dfs7NMCHegJkDye44TY1rq) |
| [vulnerabilities](vulnerabilities/) | Vulnerabilities across all endpoints and per endpoint: turning scanning on, open and fixed lists, a CVE and where it is, fixing one endpoint or all with a plan first, progress, and automatic fixes with a maintenance window | Approved | [Open](https://claude.ai/artifact/QKvW8cnQA2VLF2ReMY7rh5) |
| [backups](backups/) | Endpoint backup: backup jobs with scope, repositories (including Proxmox Backup Server), schedule and Proxmox-style retention policy, a local backup cache, notifications, restore points and restore | Approved | [Open](https://claude.ai/artifact/WU2jTG49PWVyT7CVpWbpni) |
| [conditional-access](conditional-access/) | Limiting what each account can do from each endpoint, server and replica: access levels, single-account limits, risk, a check of what an account gets, report only and turning on without a lockout, and a limited session. Also the MFA requirement and staged Endpoint Agent updates in Settings | Approved | [Open](https://claude.ai/artifact/K1w8Cdpp6rsvi91qEeHbvp) |
| [security-alerts](security-alerts/) | Monitoring → Security Alerts: suspicious traffic, sign-ins, new devices and agent tampering, alert details with evidence, the suspicious packets and next steps, closing an alert, what's watched and what can't be seen, and the endpoint's Security Alerts tab | Approved | [Open](https://claude.ai/artifact/SgViM9yC9gNjuVzGb4YmvT) |

Run `./scripts/mockup-status.sh` (or `.ps1` on Windows) for the live list, including which mockups are stale.

## How it works

1. **Mock it first.** Before building a new or reworked screen, flow or layout, make a mockup in `mockups/<name>/` from the current real screens, so changes start from what exists. A mockup is a plain web page with no framework: `index.html`, one stylesheet and `app.js`. It simulates the screens, navigation, states (empty, loading, error) and key interactions, with made-up people and data only.
2. **Publish it** as a Claude Artifact and put the link in `mockup.json`.
3. **Review it.** The maintainer clicks through it and gives feedback; the mockup is changed and republished to the same link until it's approved.
4. **Record the approval** in `mockup.json`: set `status` to `approved`, and fill in `approved_at` (date), `approved_version` and `approved_commit`, plus any decisions in `notes`.
5. **Build the real screens** to match, and list their files in `sources`.
6. **Keep it current.** If the real UI changes later, update the mockup and republish it, or set `status` to `superseded` with `superseded_by` naming the replacement.

## mockup.json

| Field | Meaning |
|---|---|
| `name`, `title` | Folder name and a one-line description |
| `artifact` | The published link |
| `status` | `draft`, `approved` or `superseded` |
| `approved_at`, `approved_version`, `approved_commit` | When it was approved, and the app version and commit at that time |
| `sources` | The real files or folders this mockup stands for. Used to detect staleness |
| `screens` | The screens and flows it covers |
| `notes` | Decisions made during review |
| `superseded_by` | The replacement mockup, when superseded |

## When a mockup is stale

`./scripts/mockup-status.sh` marks an approved mockup **stale** when any of its `sources` changed since `approved_commit` (and lists those commits), or when it's more than 3 minor releases or 90 days old (`MOCKUP_MAX_RELEASES`, `MOCKUP_MAX_DAYS`). It exits with 1 if any approved mockup is stale, so CI can warn. Before using a stale mockup as a reference, check the real app and update the mockup. Also refresh any mockup that looks dated next to current platform conventions (Apple HIG, Material 3, Fluent).

## Viewing locally

The pages load their icons from unpkg.com, so they need a network connection. From the repo root:

```bash
python3 -m http.server 8000 --directory mockups
```

Then open http://localhost:8000/admin-center/ or http://localhost:8000/endpoint-desktop/ or http://localhost:8000/setup-wizard/ or http://localhost:8000/vulnerabilities/ or http://localhost:8000/connections/ or http://localhost:8000/backups/ or http://localhost:8000/conditional-access/ or http://localhost:8000/security-alerts/.
