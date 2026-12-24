# Icons

The sources of the OpenDirectory app icon, in a macOS Big Sur style: one front-facing object with depth on a shared rounded square. The app icon is `concepts/01-tree.svg`, picked from twelve concepts in the [Admin Center mockup](../../mockups/admin-center/) (App icon concepts). The other eleven are only shown there.

`concepts/NN-name.svg` are the sources. Each has a 1024 px canvas, the same 824 px shape, and these layers:

| Layer | Used for |
|---|---|
| `background` | The rounded square, its gradient and top light |
| `object` | The detailed drawing |
| `small` | A simpler drawing for 32 px and below |
| `mono` | One color, for the minimal version, themed Android icons, tinted iOS icons, trays and Linux symbolic icons |

`small` and `mono` are hidden in the file; show them in an SVG editor to edit them. A gradient can carry `data-light`, `data-dark` and `data-color` with two colors each, which replace its own in those versions of the icon. Keep the `<!-- layer:… -->` comments, because the build reads the layers between them.

After editing, run `./scripts/icons.sh`. It needs Chrome and `apps/admin-center/node_modules`, and draws every file at its own size, so nothing is resized. `./scripts/lint.sh` and `./scripts/test.sh` fail if the exports are older than the sources.

| Platform | Exported to |
|---|---|
| Windows, macOS, Linux | `apps/admin-center/src-tauri/icons` (`.ico`, `.icns`, tiles, PNG sizes for hicolor, SVG and symbolic SVG, and `alt/` for the App icon setting) |
| Web | `apps/admin-center/public` (favicon, manifest and maskable icons, Apple touch icon, `app-icons/`) |
| Android | `res/mipmap-*` and `res/drawable` in both apps (background, foreground and monochrome layers, round icon, notification icon, TV banner) |
| iPhone and iPad | `apps/ios/OpenDirectory/Assets.xcassets` (light, dark, tinted, and a set for each other version) |
| README, stores, social preview | `docs/brand` |

The versions people can choose are listed in `compose.mjs`. Adding one also means adding it to `appIcon.ts` and `icons.rs` in the Admin Center, `AppIcon.kt` and the manifest on Android, and `AppIcon.swift` on iOS.

## Section icons

Inside the apps, features and settings have a white glyph on a small colored tile, with one color per section. `sections.json` holds the colors. The Admin Center reads that file (`src/lib/sections.ts`); `Section.kt` and `Section.swift` repeat the colors the mobile apps use, and `./scripts/lint.sh` fails if they differ. The glyphs are Lucide icons, which the build also exports for Android as `ic_section_*.xml`, and SF Symbols on iPhone. Icons in toolbars, buttons and bottom tabs stay flat.

`node scripts/icon-screenshots.mjs` checks the App icon setting, the icons at their real sizes and the section tiles, and saves screenshots to `target/icon-screenshots/`.
