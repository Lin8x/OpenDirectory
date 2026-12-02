import math, os, sys
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")

def squircle(x, y, s, n=5.0, steps=256):
    """Superellipse (Apple-like continuous corners) filling an s*s box at x,y."""
    cx, cy, r = x + s/2, y + s/2, s/2
    pts = []
    for i in range(steps):
        t = 2*math.pi*i/steps
        c, si = math.cos(t), math.sin(t)
        px = cx + r*math.copysign(abs(c)**(2/n), c)
        py = cy + r*math.copysign(abs(si)**(2/n), si)
        pts.append(f"{px:.2f},{py:.2f}")
    return "M" + " L".join(pts) + " Z"

# Glyph on a 100x100 grid: an open ring (the "O" of Open) as the root,
# two child nodes, joined by soft curved branches.
def glyph(fill="#fff", ring_hole=True):
    # Directory tree: an open ring (the "O" of Open) as the root, a trunk,
    # and two entries branching off it. Drawn on a 100x100 grid.
    return (
        f'<g transform="translate(-1 -2)" fill="{fill}" stroke="{fill}" stroke-linecap="round" stroke-linejoin="round">'
        f'<circle cx="31" cy="27" r="11" fill="none" stroke-width="7.5"/>'
        f'<path d="M31 42 V52 Q31 59 38 59 H46 M31 52 V73 Q31 80 38 80 H46" fill="none" stroke-width="7"/>'
        f'<rect x="51" y="51" width="31" height="16" rx="8" stroke="none"/>'
        f'<rect x="51" y="72" width="31" height="16" rx="8" stroke="none"/>'
        '</g>')

GRAD = ('<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#5CB8FF"/><stop offset="1" stop-color="#0A6CF0"/></linearGradient>'
        '<radialGradient id="hi" cx="0.5" cy="0" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity=".22"/>'
        '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
        '<filter id="gs" x="-20%" y="-20%" width="140%" height="140%">'
        '<feDropShadow dx="0" dy="1.2" stdDeviation="1.4" flood-color="#003A8C" flood-opacity=".28"/></filter>')

def icon(size=1024, inset=0.0, shape="squircle", shadow=False, glyph_scale=0.80, dark=False, tinted=False):
    """Full icon SVG. inset: fraction of canvas left empty on each side (macOS grid uses ~0.098)."""
    s = size*(1-2*inset); o = size*inset
    if shape == "squircle": bgshape = f'<path d="{squircle(o, o, s)}" fill="{{F}}"/>'
    else: bgshape = f'<rect x="{o}" y="{o}" width="{s}" height="{s}" fill="{{F}}"/>'
    defs = GRAD + (f'<filter id="ds" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="{size*0.01:g}" stdDeviation="{size*0.012:g}" flood-color="#000" flood-opacity=".3"/></filter>' if shadow else '')
    g = s*glyph_scale; go = o + (s-g)/2
    if dark:
        bg = bgshape.replace("{F}", "#1C1C1E")
        gl = glyph('url(#bgd)')
        defs += ('<linearGradient id="bgd" x1="0" y1="0" x2="0" y2="1" gradientUnits="userSpaceOnUse" x1_="0">'
                 '<stop offset="0" stop-color="#6CB8FF"/><stop offset="1" stop-color="#3F6BF5"/></linearGradient>')
        gl = glyph("#4DA6FF")
        body = ""  # Apple recommends a transparent background for dark icons
    elif tinted:
        body = bgshape.replace("{F}", "#000")
        gl = glyph("#fff")
    else:
        body = bgshape.replace("{F}", "url(#bg)") + bgshape.replace("{F}", "url(#hi)")
        gl = f'<g filter="url(#gs)">{glyph()}</g>'
    wrap = f'<g filter="url(#ds)">{body}</g>' if shadow else body
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}">'
            f'<defs>{defs}</defs>{wrap}'
            f'<g transform="translate({go:.2f} {go:.2f}) scale({g/100:.4f})">{gl}</g></svg>')

def write(name, svg):
    open(os.path.join(OUT, name), "w").write(svg)

if __name__ == "__main__":
    write("app-squircle.svg", icon(1024, inset=0.0))            # Linux/Windows/web logo
    write("macos.svg", icon(1024, inset=100/1024, shadow=True))   # macOS grid: 824 body
    write("ios.svg", icon(1024, shape="square"))                  # iOS: system masks corners
    write("ios-dark.svg", icon(1024, shape="square", dark=True))
    write("ios-tinted.svg", icon(1024, shape="square", tinted=True))
    write("maskable.svg", icon(1024, shape="square", glyph_scale=0.66))  # PWA maskable safe zone
    write("glyph.svg", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{glyph()}</svg>')
    # web logo at 64 viewBox, small file
    write("logo.svg", icon(64, inset=0.0).replace('width="64" height="64" ', ''))
