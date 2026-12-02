"""Builds every OpenDirectory icon asset from gen.py into the repo.

Usage: python3 docs/brand/build.py   (needs Pillow and google-chrome for SVG rendering)
The Android launcher and notification icons are hand-written vectors in
apps/android-*/app/src/main/res/drawable and use the same glyph geometry.
"""
import os, subprocess, sys, json, shutil
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import gen
import tempfile
H = os.path.dirname(os.path.abspath(__file__)); W = tempfile.mkdtemp(prefix="od-logo-")
R = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(H, "..", ".."))
def svg(name, content): p = f"{W}/{name}.svg"; open(p, "w").write(content); return p
def png(svgpath, size, out=None):
    out = out or svgpath.replace(".svg", f"-{size}.png")
    subprocess.run([H + "/shot.sh", svgpath, out, str(size)], check=True)
    return Image.open(out).convert("RGBA")

master = svg("desktop", gen.icon(1024, inset=0.05))       # Linux / Windows
mac = svg("macos", gen.icon(1024, inset=100/1024, shadow=True))
ios = svg("ios", gen.icon(1024, shape="square"))
iosd = svg("ios-dark", gen.icon(1024, shape="square", dark=True))
iost = svg("ios-tinted", gen.icon(1024, shape="square", tinted=True))
mask = svg("maskable", gen.icon(1024, shape="square", glyph_scale=0.66))
web = svg("web", gen.icon(1024, inset=0.0))

def from_master(src, size):
    # render at the exact size so thin strokes stay crisp
    return png(src, size, f"{W}/{os.path.basename(src)[:-4]}-{size}.png")

T = f"{R}/apps/admin-center/src-tauri/icons"
for name, sz in [("32x32.png",32),("64x64.png",64),("128x128.png",128),("128x128@2x.png",256),("icon.png",512),
                 ("Square30x30Logo.png",30),("Square44x44Logo.png",44),("Square71x71Logo.png",71),("Square89x89Logo.png",89),
                 ("Square107x107Logo.png",107),("Square142x142Logo.png",142),("Square150x150Logo.png",150),
                 ("Square284x284Logo.png",284),("Square310x310Logo.png",310),("StoreLogo.png",50)]:
    from_master(master, sz).save(f"{T}/{name}")
big = from_master(master, 256)
ico_imgs = [from_master(master, s) for s in (16,24,32,48,64)]
big.save(f"{T}/icon.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(256,256)], append_images=ico_imgs)
from_master(mac, 1024).save(f"{W}/mac-1024.png")
Image.open(f"{W}/mac-1024.png").save(f"{T}/icon.icns")

P = f"{R}/apps/admin-center/public"
from_master(web, 192).save(f"{P}/icon-192.png")
from_master(web, 512).save(f"{P}/icon-512.png")
from_master(mask, 512).save(f"{P}/icon-maskable-512.png")
from_master(ios, 180).convert("RGB").save(f"{P}/apple-touch-icon.png")
open(f"{P}/logo.svg", "w").write(gen.icon(64, inset=0.0).replace('width="64" height="64" ', ''))

I = f"{R}/apps/ios/OpenDirectory/Assets.xcassets/AppIcon.appiconset"
from_master(ios, 1024).convert("RGB").save(f"{I}/icon-1024.png")
from_master(iosd, 1024).save(f"{I}/icon-1024-dark.png")
from_master(iost, 1024).convert("RGB").save(f"{I}/icon-1024-tinted.png")
def entry(f, app=None):
    e = {"filename": f, "idiom": "universal", "platform": "ios", "size": "1024x1024"}
    if app: e = {"appearances": [{"appearance": "luminosity", "value": app}], **e}
    return e
json.dump({"images": [entry("icon-1024.png"), entry("icon-1024-dark.png", "dark"), entry("icon-1024-tinted.png", "tinted")],
           "info": {"author": "xcode", "version": 1}}, open(f"{I}/Contents.json", "w"), indent=2)
print("ok")
