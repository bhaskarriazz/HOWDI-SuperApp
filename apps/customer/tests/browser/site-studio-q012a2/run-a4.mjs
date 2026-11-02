// Q-012-A4 browser check: WEB-007 theme customiser, WBD-002 theme store, WBD-001 desktop editor, EXT-0019..0044 proposals.
// Same contract double as run.mjs. Checks saved vs preview-only values, synthetic labelling, zero backend calls on EXT screens,
// and no horizontal scroll at 390/768/1280/1440 px for every screen in this set.
//   PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/site-studio-q012a2/run-a4.mjs
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-studio-a4-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });
const srv = http.createServer((req, res) => {
  let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "index.html");
  res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : "playwright");
const results = []; const ok = (n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`);
const EXT_IDS = Array.from({ length: 26 }, (_, i) => `EXT-00${19 + i}`);
const SYNTHETIC = ["EXT-0020", "EXT-0021", "EXT-0022", "EXT-0027", "EXT-0028", "EXT-0030", "EXT-0031", "EXT-0032", "EXT-0034", "EXT-0037", "EXT-0038"];
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(base, { waitUntil: "load" });
await page.getByRole("button", { name: "Use", exact: true }).first().waitFor({ timeout: 8000 });
await page.getByRole("button", { name: "Use", exact: true }).first().click();
await page.getByLabel("Page title").waitFor({ timeout: 8000 });
const code = await page.evaluate(() => Object.keys(window.__studioDb.drafts)[0]);
ok("setup: a draft exists on the account", !!code, code);

// ---- WEB-007 theme customiser
await page.evaluate((c) => window.__go("WEB007", { code: c, space: "S-A" }), code);
await page.getByRole("heading", { name: "Theme customiser" }).waitFor({ timeout: 8000 });
ok("WEB-007 offers exactly the two saved tokens", (await page.getByRole("button", { name: /\(Zen blue\)/ }).count()) === 2);
await page.getByRole("button", { name: /Dark \(Zen blue\)/ }).click();
await page.getByRole("button", { name: "Save look", exact: true }).click();
await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
ok("WEB-007 saves the dark token to the server", await page.evaluate((c) => window.__studioDb.drafts[c].draft.theme === "zen-blue-dark", code));
await page.getByRole("combobox", { name: "Font" }).selectOption("serif");
const fam = await page.getByLabel("Preview of your site").evaluate((el) => getComputedStyle(el).fontFamily);
ok("WEB-007 preview-only font changes the preview", /Georgia/.test(fam), fam);
ok("WEB-007 preview-only font is not saved (draft keys unchanged)", await page.evaluate((c) => JSON.stringify(Object.keys(window.__studioDb.drafts[c].draft).sort()) === JSON.stringify(["nextSectionId", "schemaVersion", "sections", "templateId", "theme", "title"]), code));
ok("WEB-007 labels the non-saved options as preview-only", (await page.getByText(/Preview only/).count()) >= 1);

if (process.env.A4_SHOTS) { await page.setViewportSize({ width: 390, height: 900 }); await page.evaluate((c) => window.__go("WEB007", { code: c, space: "S-A" }), code); await page.waitForTimeout(200); await page.screenshot({ path: process.env.A4_SHOTS + "/web-007-390.png", fullPage: true }); await page.setViewportSize({ width: 1280, height: 900 }); }
// ---- WBD-002 theme store
await page.evaluate(() => window.__go("WBD002", { space: "S-A" }));
await page.getByRole("heading", { name: "Theme store" }).waitFor({ timeout: 8000 });
ok("WBD-002 lists the two free looks", (await page.getByText("Light (Zen blue)").count()) >= 1 && (await page.getByText("Dark (Zen blue)").count()) >= 1);
ok("WBD-002 says premium is not available and nothing is bought", (await page.getByText(/Premium themes are not available yet/).count()) === 1);
ok("WBD-002 has no enabled purchase button", (await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => /Buy/.test(b.textContent) && !b.disabled).length)) === 0);

// ---- WBD-001 desktop editor
await page.evaluate((c) => window.__go("WBD001", { code: c, space: "S-A" }), code);
await page.getByRole("region", { name: "Sections pane" }).waitFor({ timeout: 8000 });
ok("WBD-001 shows the sections, canvas and inspector panes", (await page.getByRole("region", { name: "Canvas" }).count()) === 1 && (await page.getByRole("region", { name: "Inspector" }).count()) === 1);
await page.getByRole("region", { name: "Canvas" }).getByRole("button").nth(1).click();
const head = page.getByLabel(/^Heading,/);
await head.fill("Desktop heading"); await head.press("Enter");
await page.getByRole("button", { name: "Save draft", exact: true }).click();
await page.getByText("Saved to your account.").waitFor({ timeout: 5000 });
if (process.env.A4_SHOTS) await page.screenshot({ path: process.env.A4_SHOTS + "/wbd-001-1280.png", fullPage: true });
ok("WBD-001 saves a section heading through the same contract", await page.evaluate((c) => window.__studioDb.drafts[c].draft.sections.some((s) => s.heading === "Desktop heading"), code));

// ---- EXT-0019..0044 proposals: no backend calls, proposal banner, synthetic labels
const before = await page.evaluate(() => window.__apiCalls || 0);
const missingBanner = [], missingSynthetic = [];
for (const id of EXT_IDS) {
  await page.evaluate((x) => window.__go(x, {}), id);
  await page.locator(`[data-testid="${id}"]`).waitFor({ state: "attached", timeout: 5000 });
  await page.waitForTimeout(150);
  if (process.env.A4_SHOTS && id === "EXT-0019") await page.screenshot({ path: process.env.A4_SHOTS + "/ext-0019-1280.png", fullPage: true });
  if ((await page.locator(`[data-testid="${id}"]`).getByText("pending visual review").count()) !== 1) missingBanner.push(id);
  if (SYNTHETIC.includes(id) && (await page.locator(`[data-testid="${id}"]`).getByText("Synthetic example data").count()) !== 1) missingSynthetic.push(id);
}
ok("all 26 EXT screens render with the pending-visual-review banner", missingBanner.length === 0, missingBanner.join(","));
ok("every synthetic-data screen says so", missingSynthetic.length === 0, missingSynthetic.join(","));
ok("EXT screens make zero backend calls", (await page.evaluate(() => window.__apiCalls || 0)) === before);

// ---- EXT behaviour
await page.evaluate(() => window.__go("EXT-0023", {}));
const decl = page.getByRole("button", { name: "Prepare declaration" });
ok("EXT-0023 declaration button is disabled until all three are ticked", await decl.isDisabled());
const boxes = page.getByRole("checkbox");
for (let i = 0; i < 3; i += 1) await boxes.nth(i).check();
await decl.click();
ok("EXT-0023 declaration button responds and says nothing was recorded", (await page.getByText(/Declaration prepared on this screen/).count()) === 1);
await page.evaluate(() => window.__go("EXT-0029", {}));
if (process.env.A4_SHOTS) await page.setViewportSize({ width: 390, height: 900 });
if (process.env.A4_SHOTS) await page.screenshot({ path: process.env.A4_SHOTS + "/ext-0029-390.png", fullPage: true });
await page.setViewportSize({ width: 1280, height: 900 });
await page.getByRole("button", { name: "Check and prepare request" }).click();
ok("EXT-0029 refuses an empty request with plain messages", (await page.getByText("Name the project in 3 to 80 plain characters.").count()) === 1);
await page.evaluate(() => window.__go("EXT-0031", {}));
await page.getByRole("button", { name: "Select" }).nth(1).click();
ok("EXT-0031 selection is labelled as screen-only", (await page.getByText(/Selection shown on this screen only/).count()) === 1);
await page.evaluate(() => window.__go("EXT-0019", {}));
await page.getByRole("button", { name: "Check and prepare registration" }).click();
await page.getByLabel("Display name").fill("Asha");
await page.getByLabel("Portfolio link (optional)").fill("http://example.com");
await page.getByRole("button", { name: "Check and prepare registration" }).click();
ok("EXT-0019 refuses http:// links", (await page.getByText("Only https:// links are accepted.").count()) === 1);

// ---- responsive: no horizontal scroll on every screen in this set
const SCREENS = ["WEB007", "WBD002", "WBD001", ...EXT_IDS];
for (const width of [390, 768, 1280, 1440]) {
  await page.setViewportSize({ width, height: 900 });
  const bad = [];
  for (const id of SCREENS) {
    const params = id === "WEB007" || id === "WBD001" ? { code, space: "S-A" } : id === "WBD002" ? { space: "S-A" } : {};
    await page.evaluate(([x, p]) => window.__go(x, p), [id, params]);
    await page.waitForTimeout(120);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (o > 0) bad.push(`${id}:${o}`);
  }
  ok(`no horizontal scroll on ${SCREENS.length} screens at ${width}px`, bad.length === 0, bad.join(" "));
}
ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 200));

console.log(results.join("\n"));
await browser.close(); srv.close(); fs.rmSync(out, { recursive: true, force: true });
const pass = results.filter((r) => r.startsWith("PASS")).length;
console.log(`RESULT: ${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
