// Focused WEB-003/WEB-008 visual regression for the Site Studio visual delta.
// Captures production React screens against synthetic vendor APIs only.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = process.env.SITE_STUDIO_SHOTS || path.resolve(ROOT, "../../work/site-studio-visual-after");
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
await fs.mkdir(OUT, { recursive: true });
const vite = await createServer({ root: ROOT, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 0 }, clearScreen: false });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];
const browserErrors = [];
const apiWrites = [];
const record = (name) => results.push({ name, status: "PASS" });

const attachErrorChecks = (page) => {
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") browserErrors.push(message.text()); });
  page.on("response", response => {
    if (new URL(response.url()).pathname.startsWith("/api/") && response.status() >= 400) browserErrors.push(`${response.status()} ${response.url()}`);
  });
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/") && request.method() !== "GET") apiWrites.push(`${request.method()} ${request.url()}`);
  });
};

const installSyntheticApi = (page) => page.route("**/api/**", async route => {
  const pathname = new URL(route.request().url()).pathname;
  let response = { status: "success" };
  if (pathname === "/api/vendor/me") response.vendor = { businessName: "Synthetic Store A", status: "active" };
  else if (pathname === "/api/vendor/products") response.products = [];
  else if (pathname === "/api/vendor/orders") response.orders = [];
  else if (pathname === "/api/vendor/reports/orders") response.report = {
    status: "success", version: "C29-B1-REPORT-1", period: "day",
    orders: { total: 0, cancelled: 0, exceptions: 0, providerConfirmed: 0, fulfilmentCounts: {} },
    inventory: { publishedProducts: 0, lowStockProducts: 0, outOfStockProducts: 0 },
    sales: { currency: "INR", units: 0, placedLineTotal: 0, recordedPlatformCommission: 0,
      expectedVendorNetBeforeProviderFeesTaxRefunds: null, settlementStatus: "NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION" },
    sandbox: { moneyOperations: "disabled", realPayments: false },
  };
  else if (pathname === "/api/v1/vibes/storefront/settings") response.settings = {
    enabled: false, headline: "Synthetic profile", bio: "Fixture only", cover_url: "", featured_vibe_id: null,
    show_seen_in_vibes: true, show_best_sellers: true, show_recent_vibes: true,
    show_learning: true, show_services: true, product_limit: 24,
  };
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(response) });
});

const capture = async (page, file) => page.screenshot({ path: path.join(OUT, file), fullPage: true });

let base = "";
try {
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;

  for (const [layout, width] of [["mobile", 390], ["desktop", 1280]]) {
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height: 920 } });
      page.setDefaultTimeout(15000);
      attachErrorChecks(page);
      await installSyntheticApi(page);
      await page.goto(`${base}/tests/browser/site-studio/`, { waitUntil: "domcontentloaded" });
      await page.addStyleTag({ content: `body::after{content:"SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE";position:fixed;z-index:99999;right:8px;bottom:8px;background:#101827;color:#fff;padding:6px 9px;border-radius:6px;font:700 10px/1.2 system-ui;letter-spacing:.02em;pointer-events:none}` });
      await page.waitForFunction(() => Boolean(window.fixture));
      await page.evaluate(mode => document.documentElement.setAttribute("data-theme", mode), theme);
      await page.locator("[data-testid='BZ02']").waitFor();
      await page.getByText("My Store", { exact: true }).click();
      await page.locator("[data-testid='BZ06']").waitFor();
      await page.getByRole("button", { name: "Choose a website template", exact: true }).click();
      await page.locator("[data-testid='WEB003']").first().waitFor();

      const cards = page.locator(".site-studio-template-card");
      assert.equal(await cards.count(), 15);
      assert.equal(await page.locator(".site-studio-template-card[data-preview-source='product-studio']").count(), 9);
      assert.equal(await page.locator(".site-studio-template-card[data-preview-source='canonical']").count(), 5);
      assert.equal(await page.locator(".site-studio-template-card[data-preview-source='generic']").count(), 1);
      assert.equal(await page.locator(".site-studio-template-card[data-template-id='ST-FREE-003'][data-preview-source='generic']").count(), 1);
      for (const card of await page.locator(".site-studio-template-card").all()) {
        assert((await card.boundingBox()).height < 240, "canonical previews must not inflate gallery card rows");
      }
      for (const thumbnail of await page.locator(".site-studio-canonical-thumb").all()) {
        const art = await thumbnail.boundingBox();
        const rendered = await thumbnail.locator(".site-studio-canonical-thumb__scaled").boundingBox();
        assert(Math.abs(rendered.width - art.width) <= 3, "canonical thumbnails fit their artwork frame without horizontal cropping");
      }
      await capture(page, `web003-${layout}-${theme}.png`);
      await page.setViewportSize({ width, height: layout === "mobile" ? 3000 : 2100 });
      assert(await page.locator(".site-studio-template-card").last().isVisible(), "the full gallery fits in the extended evidence viewport");
      await capture(page, `web003-all-${layout}-${theme}.png`);
      await page.setViewportSize({ width, height: 920 });
      record(`WEB003 ${layout} ${theme}: 15 distinct cards; 9 exact Product Studio mappings, 5 canonical previews, 1 labeled generic fallback`);

      await page.locator(".site-studio-template-card[data-template-id='ST-FREE-002']").getByRole("button", { name: "Use template", exact: true }).click();
      await page.locator("[data-testid='WEB008']").first().waitFor();
      const chosenTheme = theme === "dark" ? "zen-blue-dark" : "zen-blue-light";
      const lookButtons = page.locator(".site-studio-look-picker button");
      const selectedLook = lookButtons.nth(theme === "dark" ? 1 : 0);
      await selectedLook.click();
      assert.equal(await selectedLook.getAttribute("aria-checked"), "true");
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".site-studio-look-picker button[aria-checked='true']")).backgroundColor === "rgb(31, 90, 246)");
      const selectedStyle = await selectedLook.evaluate((el) => ({
        background: getComputedStyle(el).backgroundColor,
        color: getComputedStyle(el).color,
        weight: getComputedStyle(el).fontWeight,
        marker: getComputedStyle(el, "::before").content,
      }));
      assert.equal(selectedStyle.background, "rgb(31, 90, 246)");
      assert.equal(selectedStyle.color, "rgb(255, 255, 255)");
      assert.equal(selectedStyle.marker, '"✓"');
      assert.equal(await page.locator(".site-studio-generic-preview").getAttribute("data-theme"), chosenTheme);
      assert.match(await page.locator(".site-studio-generic-preview .site-studio-preview-tag").innerText(), /Generic preview · not published/i);
      assert.match(await page.locator("[data-testid='WEB008']").first().innerText(), /generic preview shows the draft structure only/i);

      const canvas = await page.locator(".site-studio-canvas-column").boundingBox();
      const controls = await page.locator(".site-studio-controls-panel").boundingBox();
      if (width >= 1024) {
        assert(canvas.x < controls.x, "desktop places the website canvas before the contextual controls");
        assert(canvas.width > controls.width, "desktop gives the canvas more width than the editing panel");
      } else {
        assert(controls.y < canvas.y, "mobile puts editing controls before the canvas");
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `horizontal overflow at ${width}px`);
      await capture(page, `web008-${layout}-${theme}.png`);
      if (width < 1024) {
        await page.locator(".site-studio-canvas-column").scrollIntoViewIfNeeded();
        await page.locator(".site-studio-generic-preview").waitFor();
        await page.screenshot({ path: path.join(OUT, `web008-canvas-${layout}-${theme}.png`) });
      }
      record(`WEB008 ${layout} ${theme}: contextual editing layout, unmistakable ${theme} selection, explicit generic-preview boundary`);

      await page.close();
    }
  }

  for (const id of ["ST-FREE-006", "ST-FREE-010", "ST-FREE-012", "ST-FREE-013", "ST-FREE-014"]) {
    const canonical = await browser.newPage({ viewport: { width: 1280, height: 920 } });
    attachErrorChecks(canonical);
    await installSyntheticApi(canonical);
    await canonical.goto(`${base}/tests/browser/site-studio/`, { waitUntil: "domcontentloaded" });
    await canonical.waitForFunction(() => Boolean(window.fixture));
    await canonical.evaluate((templateId) => window.fixture.show("shop", "WEB008", { template: templateId }), id);
    await canonical.locator(`[data-testid='${id}']`).waitFor();
    assert.equal(await canonical.locator(`.zk-canon-preview[data-testid='${id}']`).count(), 1);
    await canonical.close();
    record(`${id} canonical renderer remains active in WEB008`);
  }
  const canonical = await browser.newPage({ viewport: { width: 1280, height: 920 } });
  attachErrorChecks(canonical);
  await installSyntheticApi(canonical);
  await canonical.goto(`${base}/tests/browser/site-studio/`, { waitUntil: "domcontentloaded" });
  await canonical.waitForFunction(() => Boolean(window.fixture));
  await canonical.evaluate(() => window.fixture.show("shop", "WEB008", { template: "ST-FREE-003" }));
  await canonical.locator(".site-studio-generic-preview").waitFor();
  assert.match(await canonical.locator(".site-studio-generic-preview .site-studio-preview-tag").innerText(), /Generic preview/i);
  record("unmatched ST-FREE-003 remains clearly generic in WEB008");
  await canonical.close();

  assert.deepEqual(apiWrites, [], "visual preview workflow must not write to APIs");
  assert.deepEqual(browserErrors, [], `browser/API errors: ${browserErrors.join(" | ")}`);
  record("no API writes or browser/API errors");
} finally {
  await browser.close();
  await vite.close();
  await fs.writeFile(path.join(OUT, "results.json"), JSON.stringify({ results, apiWrites, browserErrors }, null, 2));
}

console.log(JSON.stringify({ passed: results.length, failed: 0, results, screenshots: OUT }, null, 2));
