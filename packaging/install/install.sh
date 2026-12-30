#!/bin/sh
# Install the OpenDirectory Admin Center on Linux or macOS.
#
#   curl -fsSL https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.sh | sh
#
# Options (after `sh -s --`):
#   --format deb|rpm|pacman|appimage|dmg   pick the package instead of detecting it
#   --version v0.13.0                     install a specific release (default: latest)
#   --no-repo                             don't add the OpenDirectory APT/DNF repository
#   --dry-run                             download and verify, but only print the install steps
#   --uninstall                           remove the Admin Center (your settings are kept)
#
# Running it again updates an existing install to the latest release.
#
# Linux: uses the .deb with apt, the .rpm with dnf, yum or zypper, the Arch
# package with pacman, and otherwise the AppImage in ~/.local/bin. With apt,
# dnf, yum and zypper it also adds the signed OpenDirectory repository, so
# routine system updates keep the Admin Center current.
# macOS: copies the app from the .dmg into /Applications.
# Every download is checked against the release's SHA256SUMS, and SHA256SUMS
# against its GPG signature (SHA256SUMS.asc) when gpg is installed.
set -eu

repo=Lin8x/OpenDirectory
base=${OD_RELEASE_BASE:-}
version=latest
format=
dry_run=0
use_repo=1
uninstall=0
repo_url=${OD_REPO_URL:-https://github.com/$repo/releases/download}

say() { printf '%s\n' "$*"; }
die() { printf 'install.sh: %s\n' "$*" >&2; exit 1; }
run() {
  if [ "$dry_run" = 1 ]; then say "+ $*"; else "$@"; fi
}

while [ $# -gt 0 ]; do
  case "$1" in
    --format) format=${2:?--format needs a value}; shift 2 ;;
    --format=*) format=${1#*=}; shift ;;
    --version) version=${2:?--version needs a value}; shift 2 ;;
    --version=*) version=${1#*=}; shift ;;
    --dry-run) dry_run=1; shift ;;
    --no-repo) use_repo=0; shift ;;
    --uninstall) uninstall=1; shift ;;
    -h | --help)
      say "Usage: install.sh [--format deb|rpm|pacman|appimage|dmg] [--version vX.Y.Z] [--no-repo] [--dry-run] [--uninstall]"
      exit 0 ;;
    *) die "unknown option: $1 (try --help)" ;;
  esac
done

if [ -z "$base" ]; then
  if [ "$version" = latest ]; then
    base="https://github.com/$repo/releases/latest/download"
  else
    base="https://github.com/$repo/releases/download/v${version#v}"
  fi
fi

sudo=
if [ "$(id -u)" != 0 ]; then
  if command -v sudo >/dev/null 2>&1; then sudo=sudo
  elif command -v doas >/dev/null 2>&1; then sudo=doas
  fi
fi
as_root() {
  if [ "$(id -u)" != 0 ] && [ -z "$sudo" ]; then die "this step needs root; install sudo or run as root"; fi
  run $sudo "$@"
}

have() { command -v "$1" >/dev/null 2>&1; }

os=$(uname -s)
arch=$(uname -m)

if [ "$uninstall" = 1 ]; then
  removed=0
  if [ "$os" = Darwin ]; then
    for d in /Applications "$HOME/Applications"; do
      if [ -d "$d/OpenDirectory Admin Center.app" ]; then
        if [ -w "$d" ]; then run rm -rf "$d/OpenDirectory Admin Center.app"; else as_root rm -rf "$d/OpenDirectory Admin Center.app"; fi
        removed=1
      fi
    done
    have brew && brew list --cask opendirectory >/dev/null 2>&1 && { run brew uninstall --cask opendirectory; removed=1; }
    data="$HOME/Library/Application Support/dev.opendirectory.admincenter"
  else
    if have dpkg && dpkg -s open-directory-admin-center >/dev/null 2>&1; then
      as_root apt-get remove -y open-directory-admin-center; removed=1
      as_root rm -f /etc/apt/sources.list.d/opendirectory.list /usr/share/keyrings/opendirectory.gpg
    fi
    if have rpm && rpm -q open-directory-admin-center >/dev/null 2>&1; then
      if have dnf; then as_root dnf remove -y open-directory-admin-center
      elif have yum; then as_root yum remove -y open-directory-admin-center
      else as_root zypper --non-interactive remove open-directory-admin-center; fi
      removed=1
      as_root rm -f /etc/yum.repos.d/opendirectory.repo
      have zypper && as_root zypper --non-interactive removerepo opendirectory >/dev/null 2>&1 || true
    fi
    if have pacman && pacman -Q opendirectory-admin-center >/dev/null 2>&1; then
      as_root pacman -R --noconfirm opendirectory-admin-center; removed=1
    fi
    if [ -f "$HOME/.local/bin/opendirectory-admin-center" ]; then
      run rm -f "$HOME/.local/bin/opendirectory-admin-center"; removed=1
    fi
    data="${XDG_DATA_HOME:-$HOME/.local/share}/dev.opendirectory.admincenter"
  fi
  if [ "$removed" = 1 ]; then
    say "Removed the OpenDirectory Admin Center."
  else
    say "The OpenDirectory Admin Center isn't installed by this script (Snap, Flatpak and other package managers remove it themselves)."
  fi
  [ -d "$data" ] && say "Your settings and any built-in server data are still in $data. Delete that folder to remove them too."
  exit 0
fi
if [ -z "$format" ]; then
  case "$os" in
    Darwin) format=dmg ;;
    Linux)
      [ "$arch" = x86_64 ] || die "the Admin Center is built for x86_64 Linux only (this is $arch)"
      if have apt-get && have dpkg; then format=deb
      elif have dnf || have yum || have zypper; then format=rpm
      elif have pacman; then format=pacman
      else format=appimage
      fi ;;
    *) die "unsupported OS: $os (on Windows use install.ps1)" ;;
  esac
fi

case "$format" in
  deb) asset=OpenDirectory-AdminCenter-linux-amd64.deb ;;
  rpm) asset=OpenDirectory-AdminCenter-linux-x86_64.rpm ;;
  pacman) asset=OpenDirectory-AdminCenter-linux-x86_64.pkg.tar.zst ;;
  appimage) asset=OpenDirectory-AdminCenter-linux-x86_64.AppImage ;;
  dmg) asset=OpenDirectory-AdminCenter-macos-universal.dmg ;;
  *) die "unknown format: $format (deb, rpm, pacman, appimage or dmg)" ;;
esac

have curl || die "curl is required"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM
file="$tmp/$asset"

# The OpenDirectory release key. Its fingerprint is published in the README,
# SECURITY.md and docs/verify.md. SHA256SUMS.asc must be signed by it.
release_fpr=4B512DE132A9FA7ABE6BCD9143CC60D1FA77EB79
release_key='-----BEGIN PGP PUBLIC KEY BLOCK-----

mDMEawy3LxYJKwYBBAHaRw8BAQdAHUJuXmUT+oDqJ14dzqfnjB+efyv83SpZcM5p
Tww/b0C0N09wZW5EaXJlY3RvcnkgUmVsZWFzZXMgKExpbjh4KSA8bGluOHguZ2l0
aHViQGdtYWlsLmNvbT6IkAQTFgoAOBYhBEtRLeEyqfp6vmvNkUPMYNH6d+t5BQJr
DLcvAhsDBQsJCAcCBhUKCQgLAgQWAgMBAh4BAheAAAoJEEPMYNH6d+t5bmcBAMvi
7EmsIal5Zjh7KG9/6kYWnw41LyIUUmInH/PL8ZFWAP9CPU/jdlKmuSqaHIX7+kKZ
sSL8fLSColRITukHxo1cCQ==
=9QoD
-----END PGP PUBLIC KEY BLOCK-----'

verify_signature() {
  # shellcheck disable=SC2086
  if ! curl -fsSL $proto -o "$tmp/SHA256SUMS.asc" "$base/SHA256SUMS.asc" 2>/dev/null; then
    say "No SHA256SUMS.asc for this release (releases before v0.14.0 aren't signed); skipping the signature check."
    return 0
  fi
  if ! have gpg; then
    say "gpg isn't installed, so the release signature wasn't checked (the checksum was). Install gnupg to check it too."
    return 0
  fi
  gnupg="$tmp/gnupg"; mkdir -p "$gnupg"; chmod 700 "$gnupg"
  printf '%s\n' "$release_key" | gpg --homedir "$gnupg" --batch --quiet --import 2>/dev/null \
    || die "couldn't load the release key"
  status=$(gpg --homedir "$gnupg" --batch --status-fd 1 --verify "$tmp/SHA256SUMS.asc" "$tmp/SHA256SUMS" 2>/dev/null || true)
  printf '%s\n' "$status" | grep -q "^\[GNUPG:\] VALIDSIG $release_fpr " \
    || die "SHA256SUMS.asc isn't signed by the official OpenDirectory release key ($release_fpr). Don't install this download."
  say "Signature verified: matches the official OpenDirectory release key."
}

say "Downloading $asset from $base"
# HTTPS only, unless OD_RELEASE_BASE points somewhere else (local testing).
proto="--proto =https"
[ -n "${OD_RELEASE_BASE:-}" ] && proto=
# shellcheck disable=SC2086
curl -fL -# $proto --retry 3 -o "$file" "$base/$asset" || die "download failed: $base/$asset"

# shellcheck disable=SC2086
if curl -fsSL $proto -o "$tmp/SHA256SUMS" "$base/SHA256SUMS" 2>/dev/null; then
  want=$(awk -v f="$asset" '$2 == f || $2 == "*" f {print $1}' "$tmp/SHA256SUMS")
  [ -n "$want" ] || die "$asset isn't listed in SHA256SUMS"
  if have sha256sum; then got=$(sha256sum "$file" | cut -d' ' -f1)
  else got=$(shasum -a 256 "$file" | cut -d' ' -f1)
  fi
  [ "$want" = "$got" ] || die "checksum mismatch for $asset (expected $want, got $got)"
  say "Checksum verified."
  verify_signature
else
  say "No SHA256SUMS for this release; skipping checksum verification."
fi

# Add the signed APT/DNF/Zypper repository for future updates. The download above
# is all an install needs, so any problem here only means going without it.
add_repo() {
  [ "$use_repo" = 1 ] || return 0
  rproto="--proto =https"
  [ -n "${OD_REPO_URL:-}" ] && rproto=
  case "$1" in
    deb) files="opendirectory.gpg InRelease" ;;
    rpm) files="opendirectory.asc opendirectory.repo repomd.xml" ;;
  esac
  for f in $files; do
    # shellcheck disable=SC2086
    curl -fsSL $rproto --retry 2 -o "$tmp/$f" "$repo_url/repodata/$f" 2>/dev/null || {
      say "The OpenDirectory package repository isn't reachable; installing without it."
      return 0
    }
  done
  case "$1" in
    deb)
      printf 'deb [signed-by=/usr/share/keyrings/opendirectory.gpg] %s repodata/\n' "$repo_url" >"$tmp/opendirectory.list"
      as_root install -m 0644 "$tmp/opendirectory.gpg" /usr/share/keyrings/opendirectory.gpg
      as_root install -m 0644 "$tmp/opendirectory.list" /etc/apt/sources.list.d/opendirectory.list ;;
    rpm)
      as_root rpm --import "$tmp/opendirectory.asc"
      if have zypper && ! have dnf; then
        as_root zypper --non-interactive addrepo --refresh "$tmp/opendirectory.repo" ||
          say "(the repository may already be added)"
      else
        as_root install -m 0644 "$tmp/opendirectory.repo" /etc/yum.repos.d/opendirectory.repo
      fi ;;
  esac
  say "Added the OpenDirectory repository: system updates now include the Admin Center."
}

case "$format" in
  deb)
    add_repo deb
    as_root apt-get install -y "$file" ;;
  rpm)
    add_repo rpm
    if have dnf; then as_root dnf install -y "$file"
    elif have yum; then as_root yum install -y "$file"
    else as_root zypper --non-interactive install --allow-unsigned-rpm "$file"
    fi ;;
  pacman)
    as_root pacman -U --noconfirm "$file" ;;
  appimage)
    dest="$HOME/.local/bin/opendirectory-admin-center"
    run mkdir -p "$HOME/.local/bin"
    run install -m 0755 "$file" "$dest"
    say "Installed $dest. Make sure ~/.local/bin is on your PATH."
    say "AppImages need FUSE 2 (libfuse2) to run." ;;
  dmg)
    mnt="$tmp/mnt"
    run mkdir -p "$mnt"
    run hdiutil attach -nobrowse -quiet -mountpoint "$mnt" "$file"
    app="OpenDirectory Admin Center.app"
    dest=/Applications
    [ -w "$dest" ] || dest_sudo=$sudo
    run ${dest_sudo:-} rm -rf "$dest/$app"
    run ${dest_sudo:-} cp -R "$mnt/$app" "$dest/"
    run hdiutil detach -quiet "$mnt"
    say "Installed $dest/$app."
    say "It isn't notarized yet: the first time, right-click it in Applications and choose Open." ;;
esac

case "$format" in
  appimage | dmg) say "OpenDirectory Admin Center is installed. It updates itself from GitHub Releases." ;;
  *) say "OpenDirectory Admin Center is installed. Launch it from your applications menu." ;;
esac
