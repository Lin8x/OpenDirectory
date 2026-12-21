#!/usr/bin/env node
// Checks that every app still uses the shared window-size breakpoints in
// apps/window-shapes.json (see docs/adaptive-layout.md), and that the shape
// rule gives the expected layout for the sizes we test with.
// Run by `./scripts/test.sh`; also runnable on its own: node scripts/window-shapes-check.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const spec = JSON.parse(read("apps/window-shapes.json"));
const problems = [];

const expect = {
  WIDTH_COMPACT: spec.width.compact, WIDTH_EXPANDED: spec.width.expanded, WIDTH_LARGE: spec.width.large, WIDTH_EXTRA_LARGE: spec.width.extraLarge,
  HEIGHT_VERY_SHORT: spec.height.veryShort, HEIGHT_SHORT: spec.height.short,
  TALL_MAX_ASPECT: spec.tall.maxAspect, TALL_MAX_WIDTH: spec.tall.maxWidth,
  READABLE_WIDTH: spec.readableWidth.regular, READABLE_WIDTH_VERY_WIDE: spec.readableWidth.veryWide,
};
const camel = (k) => k.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());

// Android (Kotlin): const val WIDTH_COMPACT = 600
const kt = read("apps/android-shared/java/dev/opendirectory/shared/WindowShape.kt");
for (const [k, v] of Object.entries(expect)) {
  const m = kt.match(new RegExp(`const val ${k} = ([0-9.]+)`));
  if (!m || Number(m[1]) !== v) problems.push(`Android WindowShape.kt: ${k} is ${m?.[1] ?? "missing"}, window-shapes.json says ${v}`);
}
// iOS (Swift): static let widthCompact: CGFloat = 600
const swift = read("apps/ios/OpenDirectory/WindowShape.swift");
for (const [k, v] of Object.entries(expect)) {
  const m = swift.match(new RegExp(`static let ${camel(k)}: CGFloat = ([0-9.]+)`));
  if (!m || Number(m[1]) !== v) problems.push(`iOS WindowShape.swift: ${camel(k)} is ${m?.[1] ?? "missing"}, window-shapes.json says ${v}`);
}
// Admin Center: Tailwind sm/md/lg/xl breakpoints (the frame itself imports the JSON).
const css = read("apps/admin-center/src/index.css");
for (const [bp, v] of [["sm", spec.width.compact], ["md", spec.width.expanded], ["lg", spec.width.large], ["xl", spec.width.extraLarge]]) {
  const m = css.match(new RegExp(`--breakpoint-${bp}: ([0-9]+)px`));
  if (!m || Number(m[1]) !== v) problems.push(`Admin Center index.css: --breakpoint-${bp} is ${m?.[1] ?? "missing"}, window-shapes.json says ${v}px`);
}
if (!read("apps/admin-center/src/lib/windowShape.ts").includes("window-shapes.json")) problems.push("Admin Center windowShape.ts no longer reads apps/window-shapes.json");
// Mockup: the screen-size switch uses the same sizes.
const mock = read("mockups/admin-center/app.js");
if (!/WINDOW_SHAPES/.test(mock)) problems.push("mockups/admin-center/app.js has no WINDOW_SHAPES screen-size switch");

// The rule, as every app implements it.
function shapeOf(w, h) {
  if (h < spec.height.veryShort) return "very-short";
  if (h < spec.height.short) return "short-wide";
  if (w < spec.width.compact || (w / h <= spec.tall.maxAspect && w < spec.tall.maxWidth)) return "narrow";
  if (w < spec.width.expanded) return "medium";
  if (w < spec.width.extraLarge) return "wide";
  return "very-wide";
}
const cases = [
  [390, 844, "narrow"], [412, 915, "narrow"], [580, 1000, "narrow"], [700, 1200, "narrow"], [673, 841, "medium"],
  [720, 1000, "medium"], [834, 1112, "medium"], [1024, 768, "wide"], [1280, 800, "wide"], [1920, 1080, "very-wide"],
  [3440, 1440, "very-wide"], [844, 390, "short-wide"], [1280, 420, "short-wide"], [1200, 330, "very-short"], [2000, 300, "very-short"],
];
for (const [w, h, want] of cases) {
  const got = shapeOf(w, h);
  if (got !== want) problems.push(`${w}x${h} should be ${want}, the rule gives ${got}`);
}
const ids = spec.shapes.map((s) => s.id).sort().join(",");
if (ids !== "medium,narrow,short-wide,very-short,very-wide,wide") problems.push(`window-shapes.json shapes are ${ids}`);

if (problems.length) {
  console.error("Window-size breakpoints are out of sync:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(`window shapes: ${cases.length} sizes and 3 platforms match apps/window-shapes.json`);
