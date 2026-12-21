# Adaptive layout

Every OpenDirectory app picks its layout from the space its window actually has, width **and** height, and updates live as that space changes. It never decides "this is a phone" or "this is a desktop" from the device type. A desktop window dragged narrow, a browser tab in split screen, an iPad in Slide Over, a folded foldable and the web console on a phone all get the phone layout, and dragging the window wider moves back to the tablet and desktop layouts with no reload.

## Window shapes

The breakpoints are named in one place, [`apps/window-shapes.json`](../apps/window-shapes.json). Sizes are in dp: CSS px on the web, dp on Android, points on iOS. The first rule that matches wins:

| Shape | Rule | Navigation | Typical windows |
|---|---|---|---|
| very short | height < 360 | rail | split screen top and bottom |
| short wide | height < 480 | rail | phone in landscape, short laptop or docked window |
| narrow | width < 600, or width / height ≤ 0.62 and width < 840 (about 9:16) | bottom bar | phone in portrait, narrow window, folded foldable, Slide Over |
| medium | width < 840 | rail | small tablet, unfolded foldable, half-screen window |
| wide | width < 1600 | sidebar | tablet in landscape, laptop, desktop |
| very wide | otherwise | sidebar | ultrawide monitor, TV |

What each shape does:

* **Narrow:** one pane, bottom navigation with 56dp tabs, dialogs and drawers open as bottom sheets, 40px buttons and fields (16px text, so mobile browsers don't zoom). **More** opens every page and the account menu as a bottom sheet, so nothing is out of reach.
* **Medium:** a navigation rail (icon over a short label) with the main destinations; **More** opens the full list beside it. Lists and details sit side by side where they fit.
* **Wide:** the full sidebar, two or three panes, more columns.
* **Very wide:** the same, with room for more columns, but page content stops at a readable width (1560) instead of stretching.
* **Short wide:** navigation moves to the side, headings, buttons and fields shrink, and the content keeps most of the height.
* **Very short:** secondary panels and decorations hide first (Learn mode explanations, page subtitles, the demo banner, an empty session tab bar). Everything still scrolls and every action stays reachable.

Height counts as much as width. The on-screen keyboard is not counted as lost height (so the layout never flips while someone types); instead the bottom bar hides while the keyboard is open, the app shrinks to the space above it, and the focused field is scrolled into view.

Every layout can do everything the others can; only the arrangement changes. Switching layout keeps the open page, the selection, the scroll position and anything being typed, and animates gently (instantly with Reduce motion).

## Where it lives

| App | Code | Mirrors the breakpoints |
|---|---|---|
| Admin Center (web console and desktop app) | `apps/admin-center/src/lib/windowShape.ts` measures the window and sets `<html data-shape data-nav>`; `components/Shell.tsx`, `ClassicShell.tsx` and `pages/Operator.tsx` arrange the frame. Pages use the Tailwind variants `narrow:`, `medium:`, `wide:`, `very-wide:`, `short:`, `very-short:`, `nav-bottom:`, `nav-rail:`, `nav-sidebar:` and `keyboard:` from `index.css`. | Reads the JSON directly; Tailwind's `sm` `md` `lg` `xl` are set to the same widths (600, 840, 1200, 1600). |
| Android (OpenDirectory and the Endpoint Agent) | `apps/android-shared/java/dev/opendirectory/shared/WindowShape.kt` (`WindowShape`, `AdaptiveFrame`). The activities handle size changes themselves (`configChanges`), so resizing, rotating, folding and split screen only move the navigation. | Constants in `WindowShape.kt` |
| iOS and iPadOS | `apps/ios/OpenDirectory/WindowShape.swift` (`WindowShape`, `AdaptiveFrame`, `Browse` keeps the selection and search text across layouts). | Constants in `WindowShape.swift` |
| Mockup | `mockups/admin-center` has a **Window** switch in its control strip (Fit, Narrow, Medium, Wide, Very wide, Short, Very short). Fit follows the browser window. | `WIN_BP` in `app.js` |

To change a breakpoint, change `apps/window-shapes.json` and the mirrors above. `./scripts/test.sh` runs `scripts/window-shapes-check.mjs`, which fails until they all match and checks the rule against a table of window sizes.

## Checking it

* Drag a desktop or browser window from full screen down to phone width and height and back. Every page must look right at every step.
* `node scripts/window-screenshots.mjs` signs in to a demo Management Server and opens the main pages at one size per shape (390×844, 720×1000, 1280×800, 2200×1000, 844×390, 1200×330). It checks the shape and navigation for each, that the window never scrolls sideways, and that typed text and the open page survive resizing through every shape. Screenshots go to `target/window-screenshots/`. How to start the demo server is at the top of the script.
* In the mockup, use the Window switch, or choose Fit and resize the browser.
