# Build OpenDirectory for iPhone and iPad with Xcode

This folder has everything Xcode needs: the source, `OpenDirectory.xcodeproj`, and no third-party packages to download.

## Steps

1. Open `OpenDirectory.xcodeproj` in Xcode.
2. Choose your Team: select the **OpenDirectory** target, open **Signing & Capabilities**, and pick your Apple ID's team. (Or put your Team ID in `Signing.xcconfig` as `DEVELOPMENT_TEAM`.)
3. Plug in your iPhone or iPad and select it at the top of the window.
4. Press **Run** (⌘R).

If Xcode says the bundle ID is taken, set `BUNDLE_ID_SUFFIX` in `Signing.xcconfig` to something of your own, such as `.yourname`. Your copy then installs next to the official app instead of replacing it.

## Good to know

- **Xcode:** 15 or later. **iOS / iPadOS:** 16 or later.
- **Free Apple ID:** apps you build expire after 7 days. Run them again from Xcode to renew. A paid Apple Developer account lasts a year.
- **Developer Mode:** on iOS 16 and later, turn it on in **Settings → Privacy & Security → Developer Mode** the first time, then restart the device.
- The first launch may ask you to trust the developer: **Settings → General → VPN & Device Management**.
- The app is read-only: it shows your directory, devices and audit log. Make changes in the Admin Center or the web console.

## Updating

Download the newer `OpenDirectory-iOS-Xcode.zip` from the [releases](https://github.com/Lin8x/OpenDirectory/releases) and build again. Keep your `Signing.xcconfig`.
