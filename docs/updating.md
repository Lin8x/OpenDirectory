# Updating OpenDirectory

Every part of OpenDirectory updates from inside the app. Nothing is installed until its signature matches the official keys (see [verify.md](verify.md)).

## Admin Center (desktop)

**Settings → About and updates** shows your version, how the app was installed, the last check, the release notes and **Update now**. Checks run once a day by default, with up to an hour of random delay. You can switch to weekly or manual, choose **Tell me** or **Download it, then ask before installing**, and pick the **Stable** or **Beta** channel.

| Installed with | What Update now does |
| --- | --- |
| `.msi`, setup `.exe`, `.dmg`, AppImage, Homebrew cask | Downloads the signed update, installs it and restarts |
| `.deb`, `.rpm` (also from the APT/DNF repository) | Same, and your system asks for your password (PolicyKit) |
| Portable `.zip`, Linux tarball | Downloads the new version, checks it against the signed `SHA256SUMS`, swaps it in and restarts |
| Arch package from the release | Same checks, then `pacman -U` (asks for your password) |
| Flatpak | Asks Flatpak to update the app through its portal, then restarts into the new version |
| Snap | Snaps update on their own; Update now opens the app in your software store |
| Scoop, Chocolatey | Closes the app, runs `scoop update opendirectory` or `choco upgrade opendirectory` (administrator prompt), reopens it |
| AUR, Nix | Opens a terminal running your AUR helper or `nix profile upgrade` |

If the Admin Center hosts the directory, the directory database is copied to `pre-update/` first.

## Management Server

**Settings → Management Server updates** (web console or Admin Center) checks GitHub daily. Turn it off with `OD_UPDATE_CHECK=0` on networks without internet access.

- **Package (.deb/.rpm) or binary, run as a service:** Update now downloads and verifies the new version, installs it and restarts the service.
- **Docker:** run `docker compose pull && docker compose up -d`. To update from the console instead, set `OD_DOCKER_SELF_UPDATE=1` and mount `/var/run/docker.sock`. The server then pulls the new image and replaces its container with the same settings, and starts the old container again if the new one isn't healthy within two minutes. Mounting the socket gives the container control of Docker on the host, so only do this where you trust the server.

Before a new version changes the database, the server saves a copy in `pre-update/` (the newest three are kept). If the upgrade fails, the copy is put back so the previous version still starts.

## Endpoint Agents

Agents update from the Management Server, not GitHub: **Settings → Endpoint Agent updates** sets the rollout (as fast as possible, in stages, pilot OUs only, or off). Each agent checks the build's SHA-256 and rolls back if the new version can't check in.

Android phones follow the same rollout. Fully managed phones (Device Owner) install the update on their own at the next check-in. Android asks for a tap on every other phone, so those show a notification instead. Android can't go back to an older version, so there's no rollback on phones.

## Web console

It updates with the server. When a new version is deployed, the console shows **Update ready, reload**.

## Android

**About → Update now** downloads the APK, checks it against `SHA256SUMS` and the official signing certificate, and hands it to Android's installer. The first time, Android asks you to allow **Install unknown apps** for OpenDirectory. Installed through Obtainium or F-Droid? Update now opens them instead.

## iPhone and iPad

iOS doesn't let apps update themselves. **About → Update** opens TestFlight or the App Store once OpenDirectory is listed there, and until then AltStore or SideStore with the OpenDirectory source, where the update installs in one tap.
