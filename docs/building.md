# Building from source

See the README's [Building from source](../README.md#building-from-source) for the scripts. Per platform:

| Platform | Command | Needs |
| --- | --- | --- |
| Server, agent, CLI | `./scripts/build.sh` | Rust (`./scripts/setup.sh` checks) |
| Admin Center installer for this OS | `./scripts/build.sh --app` | Rust, Node 20+, WebKitGTK 4.1 (Linux) / WebView2 (Windows) / Xcode tools (macOS) |
| Docker image | `docker build -t opendirectory .` | Docker |
| Android apps | `cd apps/android-mobile && ./gradlew assembleRelease` (and `apps/android-agent`) | JDK 17, Android SDK 35 |
| iOS `.ipa` / Xcode zip | `packaging/ios/build.sh ipa out` / `packaging/ios/build.sh xcode out` | macOS, Xcode 15+, XcodeGen |
| Linux packages | `packaging/linux/build-packages.sh` | nfpm |

Building the iOS app yourself with Xcode alone: [BUILD-iOS.md](BUILD-iOS.md).

Local builds are signed with development keys. Official releases are built and signed by GitHub Actions; see [verify.md](verify.md).
