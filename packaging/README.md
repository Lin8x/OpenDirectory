# Packaging

Everything here is driven by `.github/workflows/release.yml`. When `main`
carries a new version, the workflow builds the Admin Center (Tauri) and the
agent, server and CLI binaries, then repackages them into every format below and
attaches them to the GitHub Release. To rebuild only the packages for an
existing release, run the **Release** workflow by hand (Actions > Release > Run
workflow). It repackages the latest release by default; enter a tag such as
`v0.12.0` under *repackage* for an older one. From a terminal:
`gh workflow run release.yml -R Lin8x/OpenDirectory`.

## What each release carries

| Asset | Built by | Notes |
| --- | --- | --- |
| `OpenDirectory-AdminCenter-windows-x64.msi`, `-windows-x64-setup.exe` | Tauri, renamed by `linux-packages` | Stable names, so `releases/latest/download/<name>` always works |
| `OpenDirectory-AdminCenter-macos-universal.dmg` | Tauri | |
| `OpenDirectory-AdminCenter-linux-amd64.deb`, `-x86_64.rpm`, `-x86_64.AppImage` | Tauri | The `.rpm` also serves openSUSE |
| `OpenDirectory-AdminCenter-linux-x86_64.pkg.tar.zst` | `linux/build-admin-center-arch.sh` | Arch package repackaged from the `.deb` with nfpm |
| `OpenDirectory-AdminCenter-linux-amd64.snap` | `snap/snapcraft.yaml` | |
| `OpenDirectory-AdminCenter-linux-x86_64.flatpak` | `flatpak/` | Bundle for `flatpak install --user` |
| `OpenDirectory-Agent-windows-x64.msi` | `windows/agent.wxs` (WiX v5) | `SERVER`, `TOKEN`, `FINGERPRINT` properties enroll unattended |
| `OpenDirectory-Agent-macos-universal.pkg` | `macos/build-agent-pkg.sh` | Reads a staged `enroll.conf` |
| `opendirectory-{agent,server,cli}-linux-*.deb/.rpm/.pkg.tar.zst` | `linux/build-packages.sh` (nfpm) | The agent package reads `/etc/opendirectory/enroll.conf` |
| `install.sh`, `install.ps1` | `install/` | One-line Admin Center installers |
| `SHA256SUMS` | `publish` job | Checked by both install scripts |
| `store-manifests.tar.gz` | `render-manifests.sh` | Flathub manifest, AUR `PKGBUILD`, Homebrew cask and Nix pin, filled in for this release |

No Alpine `.apk`: the binaries link against glibc and Alpine uses musl. Alpine
users can run the Admin Center from the Flatpak.

## One-time setup (Dan)

These steps need your own accounts or repository settings, so the workflow
can't do them. Each one is optional: until it's done, the matching job skips
itself and the rest of the release still publishes.

1. **Let `gh` push workflow files.** The `gh` token on the dev machine lacks the
   `workflow` scope, so pushes that touch `.github/workflows` are rejected:

   ```bash
   gh auth refresh -h github.com -s workflow
   ```

2. **APT and DNF/Zypper repositories.** Nothing to set up. After each stable
   release, `package-repos.yml` attaches the signed repository metadata to the
   release with the tag `repodata`; the packages are served from their own
   release. To rebuild it: `gh workflow run package-repos.yml -f tag=v0.27.0`.
   Don't delete the `repodata` release: installed systems get updates from it.
   - The metadata is signed with the OpenDirectory release key (the same
     key that signs `SHA256SUMS`, see [docs/verify.md](../docs/verify.md)).
     It's already stored as both the `RELEASE_SIGNING_KEY` and `REPO_SIGNING_KEY`
     secrets. `packaging/repo/create-signing-key.sh` is only for forks that need
     their own key.

3. **Homebrew tap.** The cask lives in [Lin8x/homebrew-tap](https://github.com/Lin8x/homebrew-tap)
   (`brew install --cask lin8x/tap/opendirectory`). For the release workflow to update it
   automatically, create a fine-grained token with *Contents: read and write* on that repository
   only and save it as the `HOMEBREW_TAP_TOKEN` secret. If FluidMessages already has one, reuse it:

   ```bash
   gh secret set HOMEBREW_TAP_TOKEN --repo Lin8x/OpenDirectory
   ```

   Until then, the rendered cask in `store-manifests.tar.gz` can be copied into the tap by hand.

4. **Snap Store.** Sign in at https://snapcraft.io with an Ubuntu One account,
   register the name, then export credentials for CI:

   ```bash
   sudo snap install snapcraft --classic
   snapcraft login
   snapcraft register opendirectory-admin-center
   snapcraft export-login --snaps=opendirectory-admin-center --channels=stable --acls=package_access,package_push,package_update,package_release - | gh secret set SNAPCRAFT_STORE_CREDENTIALS --repo Lin8x/OpenDirectory
   ```

   The snap uses strict confinement, so it doesn't need a manual store review.

5. **Flathub.** Flathub builds from its own repository, one per app:
   - Fork https://github.com/flathub/flathub, branch from `new-pr`, and add the
     rendered `flatpak/io.github.lin8x.OpenDirectory.yml` and `.metainfo.xml`
     from the release's `store-manifests.tar.gz`, plus `shared-modules` as a git
     submodule (`git submodule add https://github.com/flathub/shared-modules.git`).
   - Open the pull request against `new-pr` and follow the reviewers. After it's
     merged you get `flathub/io.github.lin8x.OpenDirectory`; for each release,
     update the version and `sha256` there (Flathub's bot can do this through
     `x-checker-data`).
   - The app ID `io.github.lin8x.OpenDirectory` is verified through your GitHub
     account, so no domain is needed.

6. **AUR.** Create an account at https://aur.archlinux.org and add your SSH
   public key to it, then:

   ```bash
   git clone ssh://aur@aur.archlinux.org/opendirectory-admin-center-bin.git
   # copy PKGBUILD and .SRCINFO from store-manifests.tar.gz (aur/opendirectory-admin-center-bin/)
   cd opendirectory-admin-center-bin && git add PKGBUILD .SRCINFO && git commit -m "Update to <version>" && git push
   ```

7. **Nix.** The flake in `nix/` reads `nix/sources.json`. After a release,
   replace that file with the one in `store-manifests.tar.gz` (`nix/sources.json`)
   in the next PR.

8. **winget.** Create a classic GitHub token with the `public_repo` scope
   (it opens a pull request to microsoft/winget-pkgs from a fork) and save it:
   `gh secret set WINGET_TOKEN --repo Lin8x/OpenDirectory`. Until then the
   manifests are in each release's `store-manifests.tar.gz`
   (`winget/manifests/l/Lin8x/OpenDirectory/<version>/`).

9. **Chocolatey.** Create an account at https://community.chocolatey.org,
   copy your API key from your account page, and save it:
   `gh secret set CHOCOLATEY_API_KEY --repo Lin8x/OpenDirectory`. The first
   version goes through Chocolatey's moderation queue.

10. **Scoop.** Nothing to set up. Each release has `OpenDirectory-scoop.json`, so
    `scoop install https://github.com/Lin8x/OpenDirectory/releases/latest/download/OpenDirectory-scoop.json` works.
    Scoop's `checkver`/`autoupdate` fields let it pick up later releases.

11. **Container image.** The first release pushes `ghcr.io/lin8x/opendirectory`.
    If `docker pull` asks for a login, open the package at
    https://github.com/users/Lin8x/packages/container/package/opendirectory,
    then **Package settings → Change visibility → Public**.

12. **Code signing (later).** Without signatures, Windows SmartScreen warns,
   macOS needs right-click > Open, and Intune refuses the agent `.pkg`. Signing
   needs a Windows code-signing certificate and an Apple Developer ID
   ($99/year).

## Building locally

```bash
packaging/linux/build-packages.sh v0.12.0 <dir-with-linux-binaries> out/   # needs nfpm
packaging/render-manifests.sh v0.12.0 <dir-with-release-assets> rendered/
OD_RELEASE_BASE=http://127.0.0.1:8000 sh packaging/install/install.sh --dry-run
```
