// Focused Aurora visual/interaction verification; actual Customer app and real ZenHost/ZenSpark fixture.
// Optional runner dependencies: vite, @vitejs/plugin-react, playwright (see handoff).
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.SPARK_EVIDENCE_DIR || path.join(os.tmpdir(), "howdi-spark-aurora");
await fs.mkdir(out, { recursive: true });
const server = await createServer({ root, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 5291, strictPort: true }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const rows = [], pageErrors = [], mutations = [];
async function check(name, fn) { if (process.env.SPARK_CHECKS && !process.env.SPARK_CHECKS.split("|").includes(name)) return; try { const data = await fn(); rows.push({ name, pass: true, ...data }); } catch (e) { rows.push({ name, pass: false, error: String(e.stack || e) }); } console.log(name, rows.at(-1).pass ? "PASS" : rows.at(-1).error); }
async function setup(page) {
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("**/api/**", async (r) => {
    const request = r.request(); if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) mutations.push({ method: request.method(), url: request.url() });
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", success: true, products: [], items: [], posts: [], notifications: [], teachers: [], services: [], courses: [], available: false, features: {} }) });
  });
}
try {
  for (const width of [390, 768, 1280, 1440]) for (const theme of ["dark", "light"]) await check(`Customer app ${width}px ${theme}`, async () => {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 1000 : 1250 }, colorScheme: theme, reducedMotion: "reduce" }); await setup(page);
    try {
      await page.addInitScript(({ theme }) => { localStorage.setItem("howdiIntroSeen", "1"); localStorage.setItem("howdiWelcomeSeen", "1"); localStorage.setItem("howdi.v8.prefs", JSON.stringify({ theme })); }, { theme });
      await page.goto("http://127.0.0.1:5291/", { waitUntil: "domcontentloaded" });
      // Use the dock's existing public navigation handshake; this programme does not retest its pointer mechanics.
      await page.getByRole("button", { name: "Open Spark", exact: true }).waitFor();
      assert(await page.evaluate(() => { const detail = { destination: "search", handled: false }; window.dispatchEvent(new CustomEvent("howdi:navigate", { detail })); return detail.handled; }));
      const spark = page.locator(".zsp-aurora"); await spark.locator(".concierge").waitFor(); await page.waitForFunction((theme) => document.documentElement.dataset.theme === theme, theme);
      await page.waitForLoadState("networkidle");
      const layout = await spark.evaluate((el) => { const visible = [...el.querySelectorAll(".action-tile")].filter((e) => e.getClientRects().length); return { width: innerWidth, documentWidth: document.documentElement.scrollWidth, pageWidth: el.clientWidth, scrollWidth: el.scrollWidth, cards: visible.map((e) => { const r = e.getBoundingClientRect(); const t = e.querySelector("strong").getBoundingClientRect(); return { label: e.querySelector("strong").textContent, x: r.x, right: r.right, width: r.width, textFits: t.right <= r.right && t.left >= r.left }; }), reducedMotion: getComputedStyle(el.querySelector(".spark-hologram")).animationName }; });
      assert.equal(layout.documentWidth, width); assert.equal(layout.scrollWidth, layout.pageWidth); assert.equal(layout.cards.length, 4); assert(layout.cards.every((c) => c.x >= 0 && c.right <= width && c.textFits)); assert.equal(layout.reducedMotion, "none");
      const dock = page.locator(".howdi-dock-v2"); const dockText = await dock.innerText(); for (const label of ["Connect", "Shop", "Spark", "Move", "Work", "Learn"]) assert(dockText.includes(label));
      assert.equal(await spark.locator("h2").first().innerText(), "Ask, discover, prepare.");
      await page.screenshot({ path: path.join(out, `spark-${width}-${theme}.png`) });
      const card = spark.locator(".action-tile:visible").filter({ hasText: "Find a product" }); await card.click();
      const dialog = page.getByRole("dialog", { name: "Find a product" }); await dialog.waitFor();
      await page.screenshot({ path: path.join(out, `preview-${width}-${theme}.png`) });
      const dimensions = await dialog.locator(".dialog").boundingBox(); assert(dimensions.x >= 0 && dimensions.x + dimensions.width <= width); assert(dimensions.y >= 0);
      assert(await dialog.getByRole("button", { name: "Close action preview" }).evaluate((e) => e === document.activeElement));
      await page.evaluate(() => document.querySelector(".concierge button").focus());
      assert(await dialog.evaluate((el) => el.contains(document.activeElement)), "Native modal must reject programmatic focus into the inert background");
      await page.keyboard.press("Shift+Tab"); assert(await dialog.getByRole("button", { name: "Continue to HOWDI Shop" }).evaluate((e) => e === document.activeElement));
      await page.keyboard.press("Tab"); assert(await dialog.getByRole("button", { name: "Close action preview" }).evaluate((e) => e === document.activeElement));
      await page.keyboard.press("Escape"); assert.equal(await dialog.count(), 0); assert(await card.evaluate((e) => e === document.activeElement));
      await card.click(); await page.getByRole("button", { name: "Continue to HOWDI Shop" }).click(); await page.locator('[data-testid="SH02"] .zk-page').waitFor();
      return { layout, dialog: dimensions, guestShopNavigation: "SH02", screenshot: `spark-${width}-${theme}.png` };
    } finally { await page.close(); }
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }); await setup(page);
  let fixtureNumber = 0;
  const fresh = async () => { await page.goto(`http://127.0.0.1:5291/tests/fixtures/spark-aurora.html?case=${++fixtureNumber}#zen=SP01`, { waitUntil: "domcontentloaded" }); await page.locator(".concierge").waitFor(); };
  await check("Work and Learn owning-pillar routes; no mutation", async () => { for (const [title, area, screen] of [["Find a service", "work", "W01"], ["Find a class", "learn", "L01"]]) { await fresh(); await page.getByRole("button", { name: new RegExp(title), exact: false }).filter({ visible: true }).click(); await page.getByRole("button", { name: `Continue to HOWDI ${area === "work" ? "Work" : "Learn"}` }).click(); assert.deepEqual(await page.evaluate(() => auroraTest.calls), [[area, screen, {}]]); } });
  await check("Guest is allowed; hydrating is not treated as guest", async () => { await fresh(); await page.evaluate(() => auroraTest.switch("hydrating")); await page.locator(".action-tile:visible").first().click(); assert.equal(await page.getByRole("dialog").count(), 0); assert.match(await page.getByRole("alert").innerText(), /sign-in/); await page.evaluate(() => auroraTest.switch("guest")); await page.locator(".action-tile:visible").first().click(); await page.getByRole("dialog").waitFor(); });
  await check("Account switch clears prompt, draft and open review", async () => { await fresh(); await page.getByRole("textbox", { name: "Ask Spark or search HOWDI" }).filter({ visible: true }).fill("PRIVATE_A_QUERY"); await page.locator(".action-tile:visible").first().click(); await page.getByRole("dialog").waitFor(); await page.evaluate(() => auroraTest.switch("B")); assert.equal(await page.getByRole("dialog").count(), 0); assert.equal(await page.locator(".mobile-form input").inputValue(), ""); assert(!(await page.locator(".spark-view").innerText()).includes("PRIVATE_A_QUERY")); });
  await check("Pre-render revocation rejects prepared Continue", async () => { await fresh(); await page.locator(".action-tile:visible").filter({ hasText: "Find a product" }).click(); await page.evaluate(() => auroraTest.revoke()); await page.getByRole("button", { name: "Continue to HOWDI Shop" }).click(); assert.deepEqual(await page.evaluate(() => auroraTest.calls), []); assert.match(await page.getByRole("alert").innerText(), /session changed/i); });
  await check("Same-boundary refresh preserves draft and review", async () => { await fresh(); await page.locator(".mobile-form input").fill("SAME_SESSION_REQUEST"); await page.locator(".action-tile:visible").filter({ hasText: "Find a product" }).click(); await page.evaluate(() => auroraTest.refresh()); assert.equal(await page.getByRole("dialog").count(), 1); assert((await page.getByRole("dialog").innerText()).includes("SAME_SESSION_REQUEST")); await page.getByRole("button", { name: "Continue to HOWDI Shop" }).click(); assert.deepEqual(await page.evaluate(() => auroraTest.calls), [["shop", "SH02", { q: "SAME_SESSION_REQUEST" }]]); });
  await check("Navigation error remains truthful and retryable", async () => { await fresh(); await page.evaluate(() => auroraTest.failNavigation = true); await page.locator(".action-tile:visible").filter({ hasText: "Find a product" }).click(); await page.getByRole("button", { name: "Continue to HOWDI Shop" }).click(); assert.match(await page.getByRole("alert").innerText(), /unavailable/); await page.evaluate(() => auroraTest.failNavigation = false); await page.getByRole("button", { name: "Continue to HOWDI Shop" }).click(); assert.equal((await page.evaluate(() => auroraTest.calls)).length, 1); });
  await check("Voice, Snap, Plan, Privacy and chat entry survive", async () => { for (const [label, screen] of [["Open Spark voice", "SP03"], ["Snap preview", "SP04"], ["Sample plan", "SP05"], ["What Spark uses", "SP06"]]) { await fresh(); await page.getByRole("button", { name: label, exact: true }).filter({ visible: true }).click(); await page.locator(`[data-testid="${screen}"] .zk-page`).waitFor(); } await fresh(); await page.evaluate(() => auroraTest.switch("guest")); await page.getByRole("textbox", { name: "Ask Spark or search HOWDI" }).filter({ visible: true }).fill("SYNTHETIC_QUESTION"); await page.getByRole("button", { name: "Prepare question" }).filter({ visible: true }).click(); assert.equal(await page.locator('[data-testid="SP02"]').count(), 0); await page.getByRole("button", { name: "Continue to Spark chat" }).click(); await page.locator('[data-testid="SP02"] .zk-page').waitFor(); });
  await page.close();
  assert.equal(mutations.length, 0, "Aurora navigation must not issue mutations in this fixture programme");
} finally { await browser.close(); await server.close(); await fs.writeFile(path.join(out, "browser-results.json"), JSON.stringify({ rows, pageErrors, mutations }, null, 2)); }
console.log(JSON.stringify({ pass: rows.filter((r) => r.pass).length, fail: rows.filter((r) => !r.pass), pageErrors, mutations }, null, 2));
if (rows.some((r) => !r.pass) || pageErrors.length || mutations.length) process.exitCode = 1;
