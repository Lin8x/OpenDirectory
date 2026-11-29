#!/usr/bin/env sh
# Check that a downloaded OpenDirectory file is the official one.
#
#   ./scripts/verify.sh <file> [more files...]
#   ./scripts/verify.sh --image ghcr.io/lin8x/opendirectory:latest
#
# For release files it looks for SHA256SUMS and SHA256SUMS.asc next to the file
# (or downloads them from the latest release with --download, or from a given
# release with --version vX.Y.Z), checks the GPG signature against the official
# release key, then checks each file's SHA-256. For .apk files it also checks
# the APK signing certificate. With --image it checks the cosign signature of a
# container image. See docs/verify.md.
set -eu

release_fpr=4B512DE132A9FA7ABE6BCD9143CC60D1FA77EB79
apk_cert_sha256=cd18a14a11460ee691a305c54242bb7c5cdbb3defbdadff309cde9e3d158705b
repo=Lin8x/OpenDirectory
here=$(cd "$(dirname -- "$0")/.." && pwd)

say() { printf '%s\n' "$*"; }
die() { printf 'verify.sh: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

download=0; version=latest; image=
files=
while [ $# -gt 0 ]; do
  case "$1" in
    --download) download=1; shift ;;
    --version) version=${2:?}; download=1; shift 2 ;;
    --image) image=${2:?}; shift 2 ;;
    -h|--help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) files="$files
$1"; shift ;;
  esac
done

if [ -n "$image" ]; then
  have cosign || die "install cosign first: https://docs.sigstore.dev/cosign/system_config/installation/"
  cosign verify "$image" \
    --certificate-identity-regexp "^https://github.com/$repo/.github/workflows/" \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com >/dev/null
  say "OK  $image: signed by the official OpenDirectory release workflow."
  [ -z "$files" ] && exit 0
fi

[ -n "$files" ] || die "give a file to check (try --help)"
have gpg || die "install gnupg first (apt install gnupg, brew install gnupg, or Gpg4win)"

tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT INT TERM
gnupg="$tmp/gnupg"; mkdir -p "$gnupg"; chmod 700 "$gnupg"
gpg --homedir "$gnupg" --batch --quiet --import "$here/docs/release-key.asc" 2>/dev/null \
  || die "couldn't load docs/release-key.asc"

first=$(printf '%s\n' "$files" | sed -n 2p)
dir=$(dirname -- "$first")
if [ "$download" = 1 ] || [ ! -f "$dir/SHA256SUMS" ]; then
  if [ "$version" = latest ]; then base="https://github.com/$repo/releases/latest/download"
  else base="https://github.com/$repo/releases/download/v${version#v}"; fi
  say "Downloading SHA256SUMS and SHA256SUMS.asc from $base"
  curl -fsSL --proto =https -o "$tmp/SHA256SUMS" "$base/SHA256SUMS"
  curl -fsSL --proto =https -o "$tmp/SHA256SUMS.asc" "$base/SHA256SUMS.asc"
  sums="$tmp/SHA256SUMS"; sig="$tmp/SHA256SUMS.asc"
else
  sums="$dir/SHA256SUMS"; sig="$dir/SHA256SUMS.asc"
  [ -f "$sig" ] || die "$sig is missing. Download it from the same release as the file."
fi

status=$(gpg --homedir "$gnupg" --batch --status-fd 1 --verify "$sig" "$sums" 2>/dev/null || true)
printf '%s\n' "$status" | grep -q "^\[GNUPG:\] VALIDSIG $release_fpr " \
  || die "SHA256SUMS is NOT signed by the official release key $release_fpr. Don't trust these files."
say "OK  SHA256SUMS: signed by the official OpenDirectory release key ($release_fpr)."

fail=0
printf '%s\n' "$files" | sed '/^$/d' | while IFS= read -r f; do
  [ -f "$f" ] || { say "BAD $f: no such file"; exit 1; }
  name=$(basename -- "$f")
  want=$(awk -v f="$name" '$2 == f || $2 == "*" f {print $1}' "$sums")
  [ -n "$want" ] || { say "BAD $name: not listed in SHA256SUMS (renamed, or from another release?)"; exit 1; }
  if have sha256sum; then got=$(sha256sum "$f" | cut -d' ' -f1); else got=$(shasum -a 256 "$f" | cut -d' ' -f1); fi
  [ "$want" = "$got" ] || { say "BAD $name: checksum doesn't match. Don't install it."; exit 1; }
  say "OK  $name: checksum matches."
  case "$name" in
    *.apk)
      if have apksigner; then
        cert=$(apksigner verify --print-certs "$f" | awk -F': ' '/certificate SHA-256 digest/ {print $2; exit}')
        [ "$cert" = "$apk_cert_sha256" ] || { say "BAD $name: APK signing certificate $cert isn't the official one."; exit 1; }
        say "OK  $name: signed with the official OpenDirectory Android certificate."
      else
        say "    (install apksigner from the Android SDK build-tools to check the APK certificate too)"
      fi ;;
  esac
done || fail=1
exit $fail
