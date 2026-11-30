// Focused WEB-003/WEB-008 synthetic acceptance. Generates the review screenshots
// and verifies the one-draft-per-account replacement and unsaved-change guards.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = process.env.SITE_STUDIO_SHOTS || path.resolve(ROOT, "../../work/evidence/issue-174-unified-studio");
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
await fs.mkdir(OUT, { recursive: true });
const vite = await createServer({ root: ROOT, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 0 }, clearScreen: false });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];
const errors = [];
const apiWrites = [];
const record = (name) => results.push({ name, status: "PASS" });
const failOnBrowserError = (page) => {
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", response => {
    if (new URL(response.url()).pathname.startsWith("/api/") && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/") && request.method() !== "GET") apiWrites.push(`${request.method()} ${request.url()}`);
  });
};
const installFixtureApi = async (page) => page.route("**/api/**", async route => {
  const request = route.request();
  const pathName = new URL(request.url()).pathname;
  let response = { status: "success" };
  if (pathName === "/api/vendor/me") response.vendor = { businessName: "Synthetic Store A", status: "active" };
  else if (pathName === "/api/vendor/products") response.products = [];
  else if (pathName === "/api/vendor/orders") response.orders = [];
  else if (pathName === "/api/vendor/reports/orders") response.report = {
    status: "success", version: "C29-B1-REPORT-1", period: "day",
    orders: { total: 0, cancelled: 0, exceptions: 0, providerConfirmed: 0, fulfilmentCounts: {} },
    inventory: { publishedProducts: 0, lowStockProducts: 0, outOfStockProducts: 0 },
    sales: { currency: "INR", units: 0, placedLineTotal: 0, recordedPlatformCommission: 0,
      expectedVendorNetBeforeProviderFeesTaxRefunds: null, settlementStatus: "NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION" },
    sandbox: { moneyOperations: "disabled", realPayments: false },
  };
  else if (pathName === "/api/v1/vibes/storefront/settings") response.settings = {
    enabled: false, headline: "Synthetic profile", bio: "Fixture only", cover_url: "", featured_vibe_id: null,
    show_seen_in_vibes: true, show_best_sellers: true, show_recent_vibes: true,
    show_learning: true, show_services: true, product_limit: 24,
  };
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(response) });
});
const openMyStore = async (page) => {
  await page.locator("[data-testid='BZ02']").waitFor();
  const storeEntry = page.getByText("My Store", { exact: true });
  try { await storeEntry.waitFor({ timeout: 5000 }); }
  catch (error) {
    console.error("Business OS fixture state before My Store:", (await page.locator("body").innerText()).slice(0, 2400));
    throw error;
  }
  await storeEntry.click();
  await page.locator("[data-testid='BZ06']").waitFor();
};
const capture = async (page, label, file) => {
  await page.screenshot({ path: path.join(OUT, file), fullPage: true });
  record(`${label} screenshot captured from the production React screens under the labeled synthetic fixture`);
};

let base = "";
try {
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;

  // Visual evidence: actual BZ06, WEB-003, and WEB-008 screens at mobile and desktop widths,
  // with the production HOWDI root theme token switched to light and dark.
  for (const [layout, width] of [["mobile", 390], ["desktop", 1280]]) {
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      page.setDefaultTimeout(15000);
      failOnBrowserError(page);
      await installFixtureApi(page);
      await page.goto(`${base}/tests/browser/site-studio/`, { waitUntil: "domcontentloaded" });
      await page.addStyleTag({ content: `body::after{content:"SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE";position:fixed;z-index:99999;right:8px;bottom:8px;background:#101827;color:#fff;padding:6px 9px;border-radius:6px;font:700 10px/1.2 system-ui;letter-spacing:.02em;pointer-events:none}` });
      await page.waitForFunction(() => Boolean(window.fixture));
      await page.evaluate(mode => document.documentElement.setAttribute("data-theme", mode), theme);
      await openMyStore(page);
      await capture(page, `BZ06 My Store ${layout} ${theme}`, `bz06-${layout}-${theme}.png`);

      await page.getByRole("button", { name: "Choose a website template", exact: true }).click();
      await page.locator("[data-testid='WEB003']").first().waitFor();
      assert.equal(await page.getByRole("button", { name: "Use template", exact: true }).count(), 15);
      assert.match(await page.locator("[data-testid='WEB003']").first().innerText(), /on this device/i);
      await capture(page, `WEB003 fifteen-template gallery ${layout} ${theme}`, `web003-${layout}-${theme}.png`);

      await page.locator(".site-studio-template-card").filter({ hasText: "Local Shop" }).first().getByRole("button", { name: "Use template", exact: true }).click();
      await page.locator("[data-testid='WEB008']").first().waitFor();
      const lookChoice = page.locator(".site-studio-workflow [role='radiogroup'] button").nth(theme === "dark" ? 1 : 0);
      await lookChoice.click();
      assert.equal(await lookChoice.getAttribute("aria-checked"), "true");
      assert.match(await page.locator("[data-testid='WEB008']").first().innerText(), /on this device/i);
      assert.match(await page.locator("[data-testid='WEB008']").first().innerText(), /Nothing here publishes|not a published site/i);
      assert.match(await page.locator("[data-testid='WEB008']").first().innerText(), /domain|checkout/i);
      await page.getByRole("heading", { name: "Website canvas · visible sections only" }).waitFor();
      await capture(page, `WEB008 editor and preview ${layout} ${theme}`, `web008-${layout}-${theme}.png`);
      await page.locator(".site-studio-generic-preview").scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `web008-preview-${layout}-${theme}.png`) });
      record(`WEB008 rendered storefront preview ${layout} ${theme} captured after scrolling within the production screen`);
      await page.close();
    }
  }

  // A seller can keep the existing account draft or explicitly replace it with a new template.
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  page.setDefaultTimeout(15000);
  failOnBrowserError(page);
  await installFixtureApi(page);
  await page.goto(`${base}/tests/browser/site-studio/`, { waitUntil: "domcontentloaded" });
  await page.addStyleTag({ content: `body::after{content:"SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE";position:fixed;z-index:99999;right:8px;bottom:8px;background:#101827;color:#fff;padding:6px 9px;border-radius:6px;font:700 10px/1.2 system-ui;letter-spacing:.02em;pointer-events:none}` });
  await page.waitForFunction(() => Boolean(window.fixture));
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await openMyStore(page);
  await page.getByRole("button", { name: "Choose a website template", exact: true }).click();
  await page.locator(".site-studio-template-card").filter({ hasText: "Local Shop" }).first().getByRole("button", { name: "Use template", exact: true }).click();
  await page.getByLabel("Page title").fill("Account A existing draft");
  await page.getByRole("button", { name: "Save draft on this device", exact: true }).click();
  await page.getByText("Draft saved on this device under your signed-in account. It is not synced or public.", { exact: true }).waitFor();
  const readDraft = () => page.evaluate(() => JSON.parse(localStorage.getItem("howdi.siteStudio.draft.v1.account-synthetic-account-001") || "null"));
  assert.equal((await readDraft())?.title, "Account A existing draft");

  await page.getByRole("button", { name: "Choose another template", exact: true }).click();
  await page.locator(".site-studio-template-card").filter({ hasText: "Handmade Boutique" }).first().getByRole("button", { name: "Use template", exact: true }).click();
  await page.getByLabel("Page title").fill("Account A new template draft");
  await page.getByRole("button", { name: "Save draft on this device", exact: true }).click();
  await page.getByRole("dialog", { name: "Replace saved website draft?" }).waitFor();
  await page.screenshot({ path: path.join(OUT, "overwrite-warning-mobile-light.png") });
  assert.equal((await readDraft())?.title, "Account A existing draft", "saved data must remain unchanged until seller confirms replacement");
  assert.equal(await page.getByText("You have unsaved changes.", { exact: true }).count(), 1);
  await page.getByRole("button", { name: "Keep saved draft", exact: true }).click();
  assert.equal((await readDraft())?.title, "Account A existing draft", "cancel must preserve the previous saved draft");
  assert.equal(await page.getByRole("dialog", { name: "Replace saved website draft?" }).count(), 0);
  await page.getByRole("button", { name: "Save draft on this device", exact: true }).click();
  await page.getByRole("dialog", { name: "Replace saved website draft?" }).waitFor();
  await page.getByRole("button", { name: "Replace saved draft", exact: true }).click();
  await page.getByText("Draft saved on this device under your signed-in account. It is not synced or public.", { exact: true }).waitFor();
  assert.equal((await readDraft())?.title, "Account A new template draft");
  const accountDraftKeys = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("howdi.siteStudio.draft.v1.account-")));
  assert.deepEqual(accountDraftKeys, [
    "howdi.siteStudio.draft.v1.account-synthetic-account-001",
  ], "saving a replacement leaves one saved draft for the account");
  record("one-draft-per-account overwrite is warned, cancellable, and requires explicit confirmation");

  await page.getByLabel("Page title").fill("Unsaved edits remain protected");
  await page.getByRole("button", { name: "Choose another template", exact: true }).click();
  await page.getByRole("dialog", { name: "Discard changes?" }).waitFor();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  assert.equal(await page.getByLabel("Page title").inputValue(), "Unsaved edits remain protected");
  assert.equal((await readDraft())?.title, "Account A new template draft", "unsaved edit must not overwrite the saved draft");
  await page.getByRole("button", { name: "Choose another template", exact: true }).click();
  await page.getByRole("button", { name: "Discard changes", exact: true }).click();
  await page.locator("[data-testid='WEB003']").first().waitFor();
  assert.equal((await readDraft())?.title, "Account A new template draft");
  record("unsaved editor changes retain the existing keep-editing/discard guard on navigation");

  assert.deepEqual(apiWrites, [], "the website draft workflow must make no Shop, publish, domain, or checkout API writes");
  assert.deepEqual(errors, [], `synthetic browser/API errors: ${errors.join(" | ")}`);
  record("synthetic API fixture has no writes or browser/API errors");
  await page.close();
} finally {
  await browser.close();
  await vite.close();
  await fs.writeFile(path.join(OUT, "results.json"), JSON.stringify({ results, apiWrites, errors }, null, 2));
}

console.log(JSON.stringify({ passed: results.length, failed: 0, results, screenshots: OUT }, null, 2));
