# Verifying downloads

Every OpenDirectory release is signed, so you can check that a file really came from this project and wasn't changed on the way.

## Official keys and fingerprints

| What | Fingerprint |
| --- | --- |
| **Release key** (OpenPGP, Ed25519), signs `SHA256SUMS` | `4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79` |
| **Android signing certificate** (SHA-256), signs every `.apk` | `CD:18:A1:4A:11:46:0E:E6:91:A3:05:C5:42:42:BB:7C:5C:DB:B3:DE:FB:DA:DF:F3:09:CD:E9:E3:D1:58:70:5B` |
| **Container images** | cosign keyless, signed by `https://github.com/Lin8x/OpenDirectory/.github/workflows/release.yml` |
| **In-app updater** (Admin Center, minisign) | key ID `A6F71513D82343EC` |

The release key's public half is in this repository as [`docs/release-key.asc`](release-key.asc) (also [`KEYS`](../KEYS)) and on [keys.openpgp.org](https://keys.openpgp.org/search?q=4B512DE132A9FA7ABE6BCD9143CC60D1FA77EB79). The same fingerprint is listed in the README, [SECURITY.md](../SECURITY.md) and the Admin Center's **Settings → About and updates**. If any of these disagree, don't trust the download, and report it (see SECURITY.md).

## The quick way

From a clone of this repository:

```bash
./scripts/verify.sh ~/Downloads/OpenDirectory-AdminCenter-linux-amd64.deb
```

It downloads `SHA256SUMS` and `SHA256SUMS.asc` if they aren't next to the file, checks the signature against the release key, then checks the file's checksum. For a `.apk` it also checks the signing certificate. `--version v0.14.0` checks against a specific release, and `--image ghcr.io/lin8x/opendirectory:latest` checks a container image.

The one-line installers (`install.sh` and `install.ps1`) run the same checks before they install anything.

## By hand

### Linux and macOS

```bash
# 1. Get the release key (once) and check its fingerprint
curl -fsSL https://raw.githubusercontent.com/Lin8x/OpenDirectory/main/docs/release-key.asc | gpg --import
gpg --fingerprint lin8x.github@gmail.com    # must show 4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79

# 2. Download SHA256SUMS and SHA256SUMS.asc from the same release as your file, then:
gpg --verify SHA256SUMS.asc SHA256SUMS      # look for "Good signature from OpenDirectory Releases"
sha256sum --ignore-missing -c SHA256SUMS     # macOS: shasum -a 256 --ignore-missing -c SHA256SUMS
```

gpg may warn that the key "is not certified with a trusted signature". That's normal: it means you haven't signed the key yourself. What matters is that the fingerprint matches.

### Windows (PowerShell)

Install [Gpg4win](https://gpg4win.org) (or use the `gpg` that comes with Git for Windows), then:

```powershell
gpg --import release-key.asc
gpg --verify SHA256SUMS.asc SHA256SUMS
(Get-FileHash .\OpenDirectory-AdminCenter-windows-x64.msi -Algorithm SHA256).Hash   # compare with SHA256SUMS
```

### Android

```bash
apksigner verify --print-certs OpenDirectory-Mobile.apk
# "Signer #1 certificate SHA-256 digest" must be:
# cd18a14a11460ee691a305c54242bb7c5cdbb3defbdadff309cde9e3d158705b
```

Android itself refuses an update signed with a different certificate, so once you've installed the official app, every later update is checked automatically.

### Container images

```bash
cosign verify ghcr.io/lin8x/opendirectory:latest \
  --certificate-identity-regexp '^https://github.com/Lin8x/OpenDirectory/.github/workflows/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

### iOS

The `.ipa` is checked through `SHA256SUMS` like any other file. Once the app is on TestFlight or the App Store, Apple signs it and iOS checks that signature itself.

## Platform code signing

- **Windows:** installers aren't Authenticode-signed yet, so SmartScreen asks you to confirm ("More info" → "Run anyway"). Check the file with the steps above first.
- **macOS:** the app isn't notarized yet. The first time, right-click it and choose **Open**.
- **Commits and tags** are SSH-signed and show as **Verified** on GitHub.

## If the key changes

A key is only replaced if it's lost or compromised. If that happens, the new key is signed by the old one (when it's still available), a signed notice goes in the release notes and SECURITY.md, and the old fingerprint stays listed below as retired.

Retired keys: none.
