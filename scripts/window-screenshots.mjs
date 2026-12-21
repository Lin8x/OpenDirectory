#!/usr/bin/env node
// Screenshot test for the adaptive layout (docs/adaptive-layout.md): signs in
// to a demo Management Server, opens the main pages at each window shape in
// apps/window-shapes.json, checks the layout and saves a screenshot of each.
//
//   opendirectory-server --demo --insecure-http --listen 127.0.0.1:18141 --data-dir /tmp/od-demo --web-ui apps/admin-center/dist
//   node scripts/window-screenshots.mjs [http://127.0.0.1:18141/]
//
// Needs Chrome or Chromium (set CHROME=/path/to/chrome if it isn't found).
// Screenshots go to target/window-screenshots/.
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(root, "apps/admin-center/package.json"))("playwright-core");
const base = process.argv[2] ?? "http://127.0.0.1:18141/";
const out = join(root, "target/window-screenshots");
mkdirSync(out, { recursive: true });
const chrome = process.env.CHROME ?? ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find(existsSync);

// One size per shape, the same sizes the mockup's Window switch uses.
const SHAPES = { narrow: [390, 844], medium: [720, 1000], wide: [1280, 800], "very-wide": [2200, 1000], "short-wide": [844, 390], "very-short": [1200, 330] };
const NAV = { narrow: "bottom", medium: "rail", wide: "sidebar", "very-wide": "sidebar", "short-wide": "rail", "very-short": "rail" };
const PAGES = ["/", "/users", "/endpoints", "/gpos", "/audit", "/settings"];

const browser = await chromium.launch({ executablePath: chrome, args: ["--headless=new"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const failures = [];
page.on("pageerror", (e) => failures.push(`page error: ${e}`));
await page.goto(base);
await page.locator("input[autocomplete=username], input[name=username], input[type=text]").first().fill("avery.chen");
await page.locator("input[type=password]").first().fill("Harborline-Demo-2026!");
await page.keyboard.press("Enter");
await page.waitForSelector("main", { timeout: 15000 });

for (const route of PAGES) {
  await page.goto(base + "#" + route);
  await page.waitForTimeout(1000);
  for (const [shape, [w, h]] of Object.entries(SHAPES)) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(350);
    const got = await page.evaluate(() => {
      const d = document.documentElement.dataset;
      const visible = (sel) => [...document.querySelectorAll(sel)].some((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0);
      return {
        shape: d.shape, nav: d.nav,
        bottom: visible("nav[aria-label=Navigation]:not(aside nav)") && !!document.querySelector("main ~ nav"),
        side: visible("aside"),
        // The window itself must never scroll sideways; wide tables scroll inside their own box.
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    const name = `${route.replace(/\W/g, "") || "overview"}-${shape}`;
    if (got.shape !== shape) failures.push(`${name}: shape is ${got.shape}`);
    if (got.nav !== NAV[shape]) failures.push(`${name}: navigation is ${got.nav}, expected ${NAV[shape]}`);
    if (NAV[shape] === "bottom" ? !got.bottom || got.side : !got.side) failures.push(`${name}: the ${NAV[shape]} navigation isn't showing`);
    if (got.overflow > 1) failures.push(`${name}: the window scrolls sideways by ${got.overflow}px`);
    await page.screenshot({ path: join(out, `${name}.png`) });
  }
}

// Switching layout keeps the open screen and what's typed.
await page.setViewportSize({ width: 1280, height: 800 });
await page.goto(base + "#/users");
await page.waitForTimeout(1000);
await page.locator("main input").first().fill("chen");
for (const [w, h] of Object.values(SHAPES)) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250); }
const kept = await page.locator("main input").first().inputValue();
if (kept !== "chen") failures.push(`typed search text was lost while resizing (now "${kept}")`);
if (!(await page.evaluate(() => location.hash)).startsWith("#/users")) failures.push("the open page changed while resizing");

await browser.close();
if (failures.length) { console.error("Adaptive layout problems:\n  " + failures.join("\n  ")); process.exit(1); }
console.log(`adaptive layout: ${PAGES.length} pages x ${Object.keys(SHAPES).length} window shapes look right; screenshots in target/window-screenshots/`);
