// The versions of the app icon, and how one is put together from the layers
// of a source SVG. Used by build.mjs and, copied into icons.js, by the mockup.

// id, name, and the background's top and bottom color. No colors: the icon's
// own (default) or its accent, flat (minimal).
export const VARIANTS = [
  ["default", "Default"], ["dark", "Dark", "#4a4e5a", "#131418"], ["light", "Light", "#ffffff", "#dde4ef"], ["minimal", "Minimal"],
  ["teal", "Teal", "#5fe3d3", "#067886"], ["forest", "Forest", "#7fe08f", "#0c7a45"], ["sunset", "Sunset", "#ffb45c", "#e8344e"], ["grape", "Grape", "#c79bff", "#5b21c9"],
];

// v      version id from VARIANTS
// small  the simpler drawing, for 32 px and below
// full   square to the edges, for platforms that cut the shape themselves
// mono   one color on no background
// layer  "all", "background" or "object" (Android wants them apart)
// scale  size of the object, for platforms that crop more
// view   the viewBox; the shape fills 100 to 924 of the 1024 canvas
// extra  attributes for the <svg> tag; shadow: a soft shadow under the shape (macOS)
export function compose(I, shape, variants, { v = "default", small = false, full = false, mono = "", layer = "all", scale = 1, view = "100 100 824 824", extra = "", shadow = false, gray = false } = {}) {
  const [, , a, b] = variants.find(([k]) => k === v) || variants[0];
  const flat = v === "minimal", tone = v === "dark" || v === "light" ? v : a ? "color" : "";
  let defs = I.defs;
  const stops = (tag, x, y) => tag.replace(/(<stop offset="0" stop-color=")[^"]*/, "$1" + x).replace(/(<stop offset="1" stop-color=")[^"]*/, "$1" + y);
  if (a) defs = defs.replace(/<linearGradient id="bg"[\s\S]*?<\/linearGradient>/, (m) => stops(m, a, b));
  if (tone) defs = defs.replace(/<linearGradient [^>]*>[\s\S]*?<\/linearGradient>/g, (m) => { const t = m.match(new RegExp(`data-${tone}="(\\S+) ([^"]+)"`)); return t ? stops(m, t[1], t[2]) : m; });
  if (shadow) defs += `<filter id="ground" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity=".3"/></filter>`;
  if (gray) defs += `<filter id="gray" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter>`;
  const sq = full ? `<rect width="1024" height="1024" fill="F"/>` : `<path d="${shape}" fill="F"/>`;
  let bg = "";
  if (!mono && layer !== "object") bg = gray ? sq.replace('"F"', '"#000"') : flat ? sq.replace('"F"', `"${I.accent}"`) : sq.replace('"F"', '"url(#bg)"') + sq.replace('"F"', '"url(#light)"') + (full ? "" : `<path d="${shape}" fill="none" stroke="url(#rim)" stroke-width="10" clip-path="url(#shape)"/>`);
  if (shadow) bg = `<g filter="url(#ground)">${bg}</g>`;
  let art = layer === "background" ? "" : mono ? I.mono.replaceAll("#fff", mono) : flat ? I.mono : small ? I.small : I.object;
  if (scale !== 1) art = `<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">${art}</g>`;
  if (gray) art = `<g filter="url(#gray)">${art}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}"${extra}><defs>${defs}</defs>${bg}<g${full || layer === "object" ? "" : ` clip-path="url(#shape)"`}>${art}</g></svg>`;
}
