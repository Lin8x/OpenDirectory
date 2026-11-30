#!/usr/bin/env bash
# Build the iOS app on macOS (or the CI macOS runner).
#
#   packaging/ios/build.sh ipa  <out-dir>   unsigned OpenDirectory-iOS.ipa (AltStore / SideStore re-sign it)
#   packaging/ios/build.sh xcode <out-dir>  OpenDirectory-iOS-Xcode.zip, checked to build with signing off
#
# Needs Xcode and XcodeGen (brew install xcodegen).
set -euo pipefail
what=${1:?ipa or xcode}
out=$(mkdir -p "${2:?out-dir}" && cd "$2" && pwd)
root=$(cd "$(dirname -- "$0")/../.." && pwd)
version=$(sed -n '/^\[workspace.package\]/,/^\[/s/^version = "\(.*\)"/\1/p' "$root/Cargo.toml" | head -1)
build=$(printf '%s' "$version" | awk -F'[.-]' '{print $1*10000 + $2*100 + $3}')

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R "$root/apps/ios" "$work/OpenDirectory-iOS"
cd "$work/OpenDirectory-iOS"
sed -i '' -e "s/MARKETING_VERSION: \".*\"/MARKETING_VERSION: \"$version\"/" -e "s/CURRENT_PROJECT_VERSION: \".*\"/CURRENT_PROJECT_VERSION: \"$build\"/" project.yml
xcodegen generate --quiet

case "$what" in
  ipa)
    xcodebuild -project OpenDirectory.xcodeproj -scheme OpenDirectory -configuration Release \
      -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build \
      CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" DEVELOPMENT_TEAM="" \
      STRIP_INSTALLED_PRODUCT=YES DEPLOYMENT_POSTPROCESSING=YES -quiet build
    mkdir -p Payload
    cp -R build/Build/Products/Release-iphoneos/OpenDirectory.app Payload/
    rm -f "$out/OpenDirectory-iOS.ipa"
    zip -qry "$out/OpenDirectory-iOS.ipa" Payload
    ls -l "$out/OpenDirectory-iOS.ipa"
    ;;
  xcode)
    rm -rf build
    cp "$root/LICENSE" .
    cd ..
    rm -f "$out/OpenDirectory-iOS-Xcode.zip"
    zip -qry "$out/OpenDirectory-iOS-Xcode.zip" OpenDirectory-iOS
    # The zip must build as-is, with nothing but Xcode and signing turned off.
    check=$(mktemp -d)
    (cd "$check" && unzip -q "$out/OpenDirectory-iOS-Xcode.zip" && cd OpenDirectory-iOS &&
      xcodebuild -project OpenDirectory.xcodeproj -scheme OpenDirectory -sdk iphonesimulator \
        -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO -quiet build)
    rm -rf "$check"
    ls -l "$out/OpenDirectory-iOS-Xcode.zip"
    ;;
  *) echo "usage: $0 ipa|xcode <out-dir>" >&2; exit 2 ;;
esac
