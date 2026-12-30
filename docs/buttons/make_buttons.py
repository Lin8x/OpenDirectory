#!/usr/bin/env python3
"""Generate the README download buttons (light and dark SVGs).

    python3 docs/buttons/make_buttons.py

Brand glyphs in icons.json come from Simple Icons (CC0); the Windows and
terminal glyphs are drawn here. Edit BUTTONS below and rerun to change them.
"""
import json
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
ICONS = json.loads((HERE / "icons.json").read_text())

# Terminal glyph (24x24): a window with a prompt.
TERMINAL = "M3 4h18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v12h18V6H3zm2.3 2.7 1.4-1.4L10.4 11l-3.7 3.7-1.4-1.4 2.3-2.3-2.3-2.3zM11 13h6v2h-6v-2z"

# Simple glyphs drawn here (24x24, white), for platforms Simple Icons doesn't cover.
RAW = {
    "android": '<path d="M5 10.5a7 7 0 0 1 14 0z"/><rect x="5" y="11.5" width="14" height="8" rx="2"/><rect x="1.5" y="11.5" width="2.5" height="7" rx="1.25"/><rect x="20" y="11.5" width="2.5" height="7" rx="1.25"/><rect x="8" y="19" width="2.5" height="4" rx="1.25"/><rect x="13.5" y="19" width="2.5" height="4" rx="1.25"/>',
    "box": '<path d="M12 1 22 6v12l-10 5-10-5V6zm0 2.2L5 6.7l7 3.5 7-3.5zM4 8.3v8.5l7 3.5v-8.5zm16 0-7 3.5v8.5l7-3.5z"/>',
    "container": '<path d="M2 9h20v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm3 2v8h2v-8zm4 0v8h2v-8zm4 0v8h2v-8zm4 0v8h2v-8zM5 4h4v4H5zm5 0h4v4h-4z"/>',
    "globe": '<path d="M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zm7.9 10h-3.5a17 17 0 0 0-1.5-7 9 9 0 0 1 5 7zM12 3.2c1 1.3 2.2 3.9 2.4 7.8H9.6c.2-3.9 1.4-6.5 2.4-7.8zM9.1 4a17 17 0 0 0-1.5 7H4.1a9 9 0 0 1 5-7zM4.1 13h3.5a17 17 0 0 0 1.5 7 9 9 0 0 1-5-7zm7.9 7.8c-1-1.3-2.2-3.9-2.4-7.8h4.8c-.2 3.9-1.4 6.5-2.4 7.8zm2.9-.8a17 17 0 0 0 1.5-7h3.5a9 9 0 0 1-5 7z"/>',
    "hammer": '<path d="M14 2 9 7l2 2-8.5 8.5a2.1 2.1 0 0 0 3 3L14 12l2 2 6-6-4-4-2 0z"/>',
    "tag": '<path fill-rule="evenodd" d="M2 4a2 2 0 0 1 2-2h7.6a2 2 0 0 1 1.4.6l8.4 8.4a2 2 0 0 1 0 2.8l-7.6 7.6a2 2 0 0 1-2.8 0L2.6 13A2 2 0 0 1 2 11.6zm5 5.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z"/>',
    "plane": '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>',
}

# id: (icon, tile colour, caption, label, coming soon?)
BUTTONS = {
    # Platform buttons for the top of the README; each links to its install section.
    "get-windows": ("windows", "#0078D4", "Get it for", "Windows", False),
    "get-macos": ("apple", "#1d1d1f", "Get it for", "macOS", False),
    "get-linux": ("linux", "#333333", "Get it for", "Linux", False),
    "get-android": ("raw:android", "#34A853", "Get it for", "Android", False),
    "get-ios": ("apple", "#147EFB", "Get it for", "iPhone & iPad", False),
    "get-web": ("raw:globe", "#5E5CE6", "Open it as a", "Web app", False),
    "get-docker": ("raw:container", "#1D63ED", "Run it in", "Docker", False),
    "get-releases": ("raw:tag", "#D97706", "All versions", "Releases", False),
    # Download buttons for each install section.
    "exe": ("windows", "#0078D4", "Windows 10 · 11", ".exe installer", False),
    "msi": ("windows", "#0078D4", "Windows · GPO · Intune", ".msi package", False),
    "dmg": ("apple", "#1d1d1f", "Apple silicon · Intel", ".dmg disk image", False),
    "deb": ("debian", "#A81D33", "Debian · Ubuntu · Mint", ".deb package", False),
    "rpm": ("fedora", "#294172", "Fedora · RHEL · openSUSE", ".rpm package", False),
    "arch": ("archlinux", "#1793D1", "Arch · Manjaro", ".pkg.tar.zst", False),
    "appimage": ("linux", "#333333", "Any Linux", "AppImage", False),
    "flatpak": ("flatpak", "#4A90D9", "Any Flatpak Linux", ".flatpak bundle", False),
    "snap": ("snapcraft", "#4C8B6F", "Ubuntu · Snap", ".snap package", False),
    "terminal": (None, "#24292F", "Install with", "One command", False),
    "homebrew": ("homebrew", "#B5791B", "Install with", "Homebrew", False),
    "flathub": ("flathub", "#4A86CF", "Coming soon to", "Flathub", True),
    "snapstore": ("snapcraft", "#4C8B6F", "Coming soon to", "Snap Store", True),
    "aur": ("archlinux", "#1793D1", "Coming soon to", "AUR", True),
    "apt": ("ubuntu", "#E95420", "Install with", "APT repository", False),
    "dnf": ("fedora", "#294172", "Install with", "DNF or Zypper", False),
    "apk": ("raw:android", "#34A853", "Android 8+", ".apk download", False),
    "obtainium": ("raw:box", "#5C6BC0", "Auto-updates with", "Obtainium", False),
    "fdroid": ("raw:android", "#1976D2", "Coming soon to", "F-Droid", True),
    "ipa": ("apple", "#1d1d1f", "iPhone · iPad", ".ipa download", False),
    "altstore": ("raw:box", "#13A89E", "AltStore · SideStore", "Add the source", False),
    "xcode": ("raw:hammer", "#147EFB", "Build it yourself", "with Xcode", False),
    "testflight": ("raw:plane", "#0D96F6", "Coming soon to", "TestFlight", True),
    "appstore": ("apple", "#0D96F6", "Coming soon to", "App Store", True),
    "docker": ("raw:container", "#1D63ED", "amd64 · arm64", "Docker image", False),
    "web": ("raw:globe", "#5E5CE6", "Any browser", "Web app (PWA)", False),
}

THEMES = {
    "light": dict(bg="#ffffff", border="#d0d7de", caption="#57606a", label="#1f2328"),
    "dark": dict(bg="#161b22", border="#3d444d", caption="#9198a1", label="#f0f6fc"),
}

W, H = 248, 64
FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"


def button(theme: dict, icon: "str | None", tile: str, caption: str, label: str, soon: bool) -> str:
    if icon and icon.startswith("raw:"):
        shape = RAW[icon[4:]]
    else:
        shape = f'<path d="{TERMINAL if icon is None else ICONS[icon]}"/>'

    dash = ' stroke-dasharray="6 4"' if soon else ""
    opacity = ' opacity="0.8"' if soon else ""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-label="{escape(caption)} {escape(label)}">
  <rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="12" fill="{theme['bg']}" stroke="{theme['border']}" stroke-width="1.5"{dash}/>
  <g{opacity}>
    <rect x="14" y="13" width="38" height="38" rx="9" fill="{tile}"/>
    <g transform="translate(22 21) scale(0.9167)" fill="#ffffff">{shape}</g>
  </g>
  <text x="66" y="27" font-family="{FONT}" font-size="10.5" font-weight="600" letter-spacing="0.6" fill="{theme['caption']}">{escape(caption.upper())}</text>
  <text x="66" y="48" font-family="{FONT}" font-size="19" font-weight="700" fill="{theme['label']}">{escape(label)}</text>
</svg>
"""


for name, theme in THEMES.items():
    out = HERE / name
    out.mkdir(exist_ok=True)
    for key, spec in BUTTONS.items():
        (out / f"{key}.svg").write_text(button(theme, *spec))
print(f"wrote {len(BUTTONS)} buttons x {len(THEMES)} themes to {HERE}")
