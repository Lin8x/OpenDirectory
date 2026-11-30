#!/usr/bin/env sh
# Build OpenDirectory.
#
#   ./scripts/build.sh                 server, agent and CLI (same as `cargo x build`)
#   ./scripts/build.sh --app           ... plus the Admin Center installer for this OS
#   ./scripts/build.sh android         both Android apps (needs JDK 17 and the Android SDK)
#   ./scripts/build.sh docker          the container image
#   ./scripts/build.sh ios             the unsigned .ipa (macOS with Xcode and XcodeGen)
#   ./scripts/build.sh ios-xcode       OpenDirectory-iOS-Xcode.zip, checked to build with signing off
#
# Outputs of android, docker, ios and ios-xcode go to dist/.
set -e
root="$(cd "$(dirname -- "$0")/.." && pwd)"
case "${1:-}" in
  android)
    mkdir -p "$root/dist"
    for app in android-mobile android-agent; do (cd "$root/apps/$app" && ./gradlew -q assembleRelease); done
    cp "$root/apps/android-mobile/app/build/outputs/apk/release/app-release.apk" "$root/dist/OpenDirectory.apk"
    cp "$root/apps/android-agent/app/build/outputs/apk/release/app-release.apk" "$root/dist/OpenDirectory-Agent-android.apk"
    ls -l "$root/dist/"*.apk ;;
  docker) docker build -t opendirectory:local "$root" ;;
  ios) exec "$root/packaging/ios/build.sh" ipa "$root/dist" ;;
  ios-xcode) exec "$root/packaging/ios/build.sh" xcode "$root/dist" ;;
  *) exec "$root/scripts/x.sh" build "$@" ;;
esac
