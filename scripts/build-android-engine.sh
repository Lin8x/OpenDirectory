#!/usr/bin/env bash
# Builds the backup engine (crates/od-android) for the Android Endpoint Agent.
# Gradle runs this before it packs the app. Needs Rust with the Android
# targets and the Android NDK.
#   build-android-engine.sh OUT_DIR [ABI...]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$1"; shift
[ $# -gt 0 ] || set -- arm64-v8a armeabi-v7a x86_64
command -v cargo >/dev/null || export PATH="$HOME/.cargo/bin:$PATH"
sdk="${ANDROID_HOME:-$HOME/Android/Sdk}"
ndk="${ANDROID_NDK_HOME:-$(ls -d "$sdk"/ndk/* | sort -V | tail -1)}"
bin="$(ls -d "$ndk"/toolchains/llvm/prebuilt/*/bin)"
cd "$root"
for abi in "$@"; do
  case "$abi" in
    arm64-v8a) t=aarch64-linux-android; clang=$t ;;
    armeabi-v7a) t=armv7-linux-androideabi; clang=armv7a-linux-androideabi ;;
    x86_64) t=x86_64-linux-android; clang=$t ;;
    *) echo "Unknown ABI $abi" >&2; exit 1 ;;
  esac
  v="${t//-/_}"
  # 16 KB pages: Android 15 phones may need them.
  env "CC_$v=$bin/${clang}26-clang" "AR_$v=$bin/llvm-ar" \
    "CARGO_TARGET_$(echo "$v" | tr a-z A-Z)_LINKER=$bin/${clang}26-clang" \
    "CARGO_TARGET_$(echo "$v" | tr a-z A-Z)_RUSTFLAGS=-C link-arg=-Wl,-z,max-page-size=16384" \
    CARGO_PROFILE_RELEASE_OPT_LEVEL="${OPT_LEVEL:-s}" \
    cargo build -q --release --locked -p od-android --target "$t"
  mkdir -p "$out/$abi"
  cp "${CARGO_TARGET_DIR:-target}/$t/release/libodbackup.so" "$out/$abi/"
done
