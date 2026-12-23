#!/usr/bin/env node
// Screenshot test for the app icon: checks that every exported picture has the
// size it claims, shows the icon at its real sizes on light, dark and colored
// backgrounds, then opens Settings > Appearance > App icon in a demo server and
// tries every version.
//
//   opendirectory-server --demo --insecure-http --listen 127.0.0.1:18141 --data-dir /tmp/od-demo --web-ui apps/admin-center/dist
//   node scripts/icon-screenshots.mjs [http://127.0.0.1:18141/]
//
// Needs Chrome or Chromium (set CHROME=/path/to/chrome if it isn't found).
// Screenshots go to target/icon-screenshots/.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { VARIANTS } from "../design/icons/compose.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(root, "apps/admin-center/package.json"))("playwright-core");
const base = process.argv[2] ?? "http://127.0.0.1:18141/";
const out = join(root, "target/icon-screenshots");
mkdirSync(out, { recursive: true });
const chrome = process.env.CHROME ?? ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find(existsSync);
const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const failures = [];
page.on("pageerror", (e) => failures.push(`page error: ${e}`));

// ---- real sizes
const T = "apps/admin-center/src-tauri/icons", R = "apps/android-mobile/app/src/main/res", X = "apps/ios/OpenDirectory/Assets.xcassets", P = "apps/admin-center/public";
const img = (p, size) => `<img data-file="${p}" src="data:image/png;base64,${readFileSync(join(root, p)).toString("base64")}" ${size ? `width="${size}" height="${size}"` : ""}>`;
const row = (bg, html) => `<div style="background:${bg};padding:16px;display:flex;gap:18px;align-items:end;flex-wrap:wrap">${html}</div>`;
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const sizes = SIZES.map((s) => img(`${T}/${s}x${s}.png`)).join("");
const others = [...VARIANTS.slice(1).map(([v]) => img(`${T}/alt/${v}.png`)), img(`${T}/Square150x150Logo.png`), img(`${P}/icon-192.png`), img(`${P}/apple-touch-icon.png`)].join("");
const round = (p) => `<span style="border-radius:50%;overflow:hidden;width:180px;height:180px;display:block">${img(p, 180)}</span>`;
await page.setContent(`<style>*{margin:0}img{display:block}</style>${row("#f5f5f7", sizes)}${row("#1c1c1f", sizes)}${row("linear-gradient(120deg,#3f7bd9,#a64fc4 60%,#f0885a)", sizes)}${row("#e3e6ee", others)}
  ${row("#cfd8ea", round(`${P}/icon-maskable-512.png`) + ["", "-dark", "-tinted"].map((x) => img(`${X}/AppIcon.appiconset/icon-1024${x}.png`, 180)).join("") + img(`${R}/drawable-xhdpi/tv_banner.png`))}`);
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
const found = await page.evaluate(() => [...document.images].map((i) => [i.dataset.file, i.naturalWidth, i.naturalHeight]));
for (const [file, w, h] of found) {
  const want = /tv_banner/.test(file) ? [320, 180] : /apple-touch/.test(file) ? [180, 180] : /\/alt\//.test(file) ? [128, 128] : Array(2).fill(+file.match(/(\d+)(?:x\d+Logo|x\d+|-dark|-tinted)?\.png$/)[1]);
  if (w !== want[0] || h !== want[1]) failures.push(`${file} is ${w}x${h}, expected ${want.join("x")}`);
}
await page.screenshot({ path: join(out, "sizes.png"), fullPage: true });

// ---- the setting
await page.goto(base);
await page.locator("input[autocomplete=username], input[name=username], input[type=text]").first().fill("avery.chen");
await page.locator("input[type=password]").first().fill("Harborline-Demo-2026!");
await page.keyboard.press("Enter");
await page.waitForSelector("main", { timeout: 15000 });
await page.goto(base + "#/settings");
const group = page.getByRole("group", { name: "App icon" });
await group.waitFor();
const buttons = group.getByRole("button");
if ((await buttons.count()) !== VARIANTS.length) failures.push(`the picker shows ${await buttons.count()} icons, expected ${VARIANTS.length}`);
for (const [v, name] of [...VARIANTS.slice(1), VARIANTS[0]]) {
  const b = group.getByRole("button", { name, exact: true });
  await b.click();
  if ((await b.getAttribute("aria-pressed")) !== "true") failures.push(`${name} isn't marked as chosen`);
  const s = await page.evaluate(async () => { await Promise.allSettled([...document.querySelectorAll("[aria-labelledby=app-icon-label] img")].map((i) => i.decode())); const l = document.querySelector("link#app-icon").getAttribute("href"); return { l, ok: (await fetch(l)).headers.get("content-type") ?? "", pics: [...document.querySelectorAll("[aria-labelledby=app-icon-label] img")].every((i) => i.naturalWidth > 0) }; });
  if (s.l !== `/app-icons/${v}-small.svg` || !s.ok.includes("svg")) failures.push(`${name}: the tab icon is ${s.l} (${s.ok})`);
  if (!s.pics) failures.push("a picture in the picker didn't load");
}
await group.getByRole("button", { name: "Sunset", exact: true }).click();
await page.reload();
await group.waitFor();
if ((await group.getByRole("button", { name: "Sunset", exact: true }).getAttribute("aria-pressed")) !== "true") failures.push("the choice was lost after a reload");
for (const [shape, w, h] of [["wide", 1280, 900], ["narrow", 390, 844]]) {
  await page.setViewportSize({ width: w, height: h });
  await group.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `picker-${shape}.png`) });
}

await browser.close();
if (failures.length) { console.error("App icon problems:\n  " + failures.join("\n  ")); process.exit(1); }
console.log(`app icon: ${found.length} pictures and ${VARIANTS.length} versions look right; screenshots in target/icon-screenshots/`);
