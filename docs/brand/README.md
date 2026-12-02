# OpenDirectory logo

![Logo preview](preview.png)

The mark is a directory tree: an open ring (the "O" of OpenDirectory) as the root,
a trunk, and two entries branching off it. It sits on a soft systemBlue gradient
(`#5CB8FF` to `#0A6CF0`) in an Apple-style squircle.

- `logo.svg` is the master (same file as `apps/admin-center/public/logo.svg`).
- `gen.py` draws every variant (desktop, macOS grid with shadow, iOS light/dark/tinted, PWA maskable).
- `build.py` renders them and writes all platform assets into the repo:
  `python3 docs/brand/build.py` (needs Pillow and google-chrome).
- Android launcher, themed (monochrome) and notification icons are vectors in
  `apps/android-*/app/src/main/res/drawable` with the same geometry.
