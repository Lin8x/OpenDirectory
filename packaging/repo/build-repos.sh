#!/usr/bin/env bash
# Build the signed APT and DNF/Zypper repository metadata for a release.
#
#   REPO_SIGNING_KEY="$(cat private.asc)" packaging/repo/build-repos.sh <tag> <pkg-dir> <out-dir>
#
# <pkg-dir> holds the .deb and .rpm files of the release <tag>. Everything in
# <out-dir> is attached to the GitHub release with the tag `repodata`, so both
# repositories have the base URL .../releases/download:
#
#   repodata/InRelease, Packages   APT:        deb [signed-by=...] <base> repodata/
#   repodata/repomd.xml            DNF/Zypper: baseurl=<base>
#   v1.2.3/<package>               the packages, already attached to their release
#
#   opendirectory.asc    the signing key (ASCII armor)
#   opendirectory.gpg    the signing key (binary keyring for APT signed-by)
#   opendirectory.repo   repository definition for /etc/yum.repos.d and zypper
#
# Needs apt-ftparchive (apt-utils), createrepo_c and gpg.
set -euo pipefail

usage="usage: build-repos.sh <tag> <pkg-dir> <out-dir>"
tag=${1:?$usage}
pkg_dir=$(cd "${2:?$usage}" && pwd)
out=${3:?$usage}
mkdir -p "$out"
out=$(cd "$out" && pwd)
: "${REPO_SIGNING_KEY:?REPO_SIGNING_KEY must hold the armored private signing key}"
base_url=${REPO_BASE_URL:-https://github.com/Lin8x/OpenDirectory/releases/download}

GNUPGHOME=$(mktemp -d)
root=$(mktemp -d)
export GNUPGHOME
trap 'rm -rf "$GNUPGHOME" "$root"' EXIT
printf '%s\n' "$REPO_SIGNING_KEY" | gpg --batch --quiet --import
key_id=$(gpg --batch --list-secret-keys --with-colons | awk -F: '/^fpr:/ {print $10; exit}')
sign() { gpg --batch --yes --pinentry-mode loopback --passphrase '' --local-user "$key_id" "$@"; }

gpg --batch --armor --export "$key_id" >"$out/opendirectory.asc"
gpg --batch --export "$key_id" >"$out/opendirectory.gpg"

# The same layout as the URLs, so the metadata points at <tag>/<package>.
mkdir -p "$root/$tag"
cp "$pkg_dir"/*.deb "$pkg_dir"/*.rpm "$root/$tag/"

# --- APT
(
  cd "$root"
  apt-ftparchive packages "$tag" >"$out/Packages"
  cd "$out"
  gzip -9kfn Packages
  # Written elsewhere first, so that Release doesn't list itself.
  mkdir "$root/apt"
  cp Packages Packages.gz "$root/apt/"
  apt-ftparchive \
    -o APT::FTPArchive::Release::Origin=OpenDirectory \
    -o APT::FTPArchive::Release::Label=OpenDirectory \
    -o APT::FTPArchive::Release::Suite=stable \
    -o APT::FTPArchive::Release::Codename=repodata/ \
    -o APT::FTPArchive::Release::Architectures=amd64 \
    release "$root/apt" >Release
  sign --clearsign -o InRelease Release
  sign --armor --detach-sign -o Release.gpg Release
)

# --- DNF and Zypper
createrepo_c --quiet --excludes 'apt/*' "$root"
cp "$root"/repodata/* "$out/"
sign --armor --detach-sign -o "$out/repomd.xml.asc" "$out/repomd.xml"
cp "$out/opendirectory.asc" "$out/repomd.xml.key"

cat >"$out/opendirectory.repo" <<REPO
[opendirectory]
name=OpenDirectory
baseurl=$base_url
enabled=1
# An outage here must not stop other updates.
skip_if_unavailable=1
# Repository metadata is signed and lists every package's SHA-256.
repo_gpgcheck=1
gpgcheck=0
gpgkey=$base_url/repodata/opendirectory.asc
REPO

find "$out" -maxdepth 1 -type f | sort
