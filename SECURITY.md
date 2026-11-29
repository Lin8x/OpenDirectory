# Security policy

## Supported versions

Only the latest release gets security fixes. The Admin Center, the Endpoint Agents and the Management Server all update from inside the app, so staying current takes one click.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately in either of these ways:

- GitHub: [Report a vulnerability](https://github.com/Lin8x/OpenDirectory/security/advisories/new) (preferred)
- Email: **lin8x.github@gmail.com**. You can encrypt it to the release key below.

Include what you found, how to reproduce it, and which version you're on. You'll get a reply within 7 days. Once a fix ships, the advisory is published and you're credited, unless you'd rather not be.

## Verifying releases

Every release's `SHA256SUMS` is signed with the OpenDirectory release key:

- **Release key fingerprint:** `4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79`
- **Android certificate SHA-256:** `CD:18:A1:4A:11:46:0E:E6:91:A3:05:C5:42:42:BB:7C:5C:DB:B3:DE:FB:DA:DF:F3:09:CD:E9:E3:D1:58:70:5B`

The public key is in [`docs/release-key.asc`](docs/release-key.asc). See [docs/verify.md](docs/verify.md) for the steps on each platform and for the key rotation policy.

## What OpenDirectory does to keep you safe

- No telemetry. Update checks send only a normal HTTPS request to GitHub, with no identifiers.
- Releases are built by GitHub Actions from this repository. Signing keys live only in GitHub secrets and offline backups, never in the repository or release files.
- Container images are signed with cosign, and every release includes an SBOM.
