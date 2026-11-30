# Installation

The README's [Installation](../README.md#installation) section has a download button and one-line install for every platform: Windows, macOS, Linux, Docker, Android, iPhone and iPad, and the web app. This page lists every file a release has.

| File | What it is |
| --- | --- |
| `OpenDirectory-AdminCenter-windows-x64.msi`, `-setup.exe`, `-portable.zip` | Admin Center for Windows |
| `OpenDirectory-AdminCenter-macos-universal.dmg` | Admin Center for macOS (Apple silicon and Intel) |
| `OpenDirectory-AdminCenter-linux-amd64.deb`, `-x86_64.rpm`, `-x86_64.pkg.tar.zst`, `-x86_64.AppImage`, `-x86_64.flatpak`, `-amd64.snap`, `-x86_64.tar.gz` | Admin Center for Linux |
| `install.sh`, `install.ps1` | One-line installers (also `--uninstall`) |
| `OpenDirectory.apk` | Read-only Android app |
| `OpenDirectory-Agent-android.apk` | Android Endpoint Agent |
| `OpenDirectory-iOS.ipa`, `OpenDirectory-iOS-Xcode.zip`, `altstore-source.json` | iOS and iPadOS app |
| `OpenDirectory-Agent-windows-x64.msi`, `-macos-universal.pkg`, `opendirectory-agent-linux-*` | Endpoint Agent fleet packages |
| `opendirectory-server-*`, `od-*` | Management Server and CLI binaries and Linux packages |
| `ghcr.io/lin8x/opendirectory` | Container image (amd64, arm64) |
| `SHA256SUMS`, `SHA256SUMS.asc`, `SHA256SUMS.sig`, `release-key.asc`, `OpenDirectory-sbom.spdx.json` | Checksums, signatures, public key and SBOM ([verify.md](verify.md)) |
| `latest.json`, `OpenDirectory-scoop.json`, `store-manifests.tar.gz` | Update manifest and package-manager manifests |

Requirements: Windows 10/11 x64; macOS 11+; Linux x86_64 with glibc (WebKitGTK 4.1); Android 8+; iOS/iPadOS 16+; any current browser.
