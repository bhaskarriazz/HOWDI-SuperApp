import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const customerRoot = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = path.join(customerRoot, "evidence/role-studio");
const playwrightPath = process.env.PLAYWRIGHT_MODULE || process.env.PLAYWRIGHT || "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const { chromium } = await import(playwrightPath.startsWith("/") ? pathToFileURL(playwrightPath).href : playwrightPath);
const route = `${process.env.BASE_URL || "http://127.0.0.1:5173"}/founder-role-studio.html`;
const failures = [];
const apiRequests = [];
const screenshots = [];
const responsive = [];
fs.mkdirSync(evidenceDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
page.on("pageerror", error => failures.push({ type: "pageerror", message: error.message }));
page.on("console", message => { if (message.type() === "error") failures.push({ type: "console", message: message.text() }); });
page.on("response", response => { if (response.status() >= 400) failures.push({ type: "http", status: response.status(), url: response.url() }); });
page.on("request", request => { if (/\/api\//.test(request.url())) apiRequests.push({ method: request.method(), url: request.url() }); });
async function setTheme(name) {
  const current = (await page.locator(".ars-root").getAttribute("class")).includes(" dark") ? "dark" : "light";
  if (current !== name) await page.locator(".fhv-theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), name);
}
async function capture(name) {
  await page.screenshot({ path: path.join(evidenceDir, name), animations: "disabled" });
  screenshots.push(name);
}
async function overflow(width, theme) {
  const metrics = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  const pass = metrics.document <= metrics.viewport && metrics.body <= metrics.viewport;
  responsive.push({ width, theme, ...metrics, pass });
  assert.ok(pass, `horizontal overflow ${width}px ${theme}: ${JSON.stringify(metrics)}`);
}

try {
  await page.goto(route, { waitUntil: "networkidle" });
  assert.equal(await page.title(), "HOWDI · All-Role Experience Studio");
  await page.getByRole("tab", { name: "Shop & Business OS" }).click();
  assert.equal(await page.locator("[data-testid='f1-commerce']").count(), 1);
  assert.deepEqual(await page.locator(".fhv-dock button").allTextContents().then(values => values.map(value => value.trim())), ["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);

  for (const width of [390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const theme of ["light", "dark"]) {
      await setTheme(theme); await overflow(width, theme);
      await capture(`f1-commerce-${width}-${theme}.png`);
    }
  }

  await page.setViewportSize({ width: 1440, height: 1000 }); await setTheme("light");
  await page.getByRole("tab", { name: "Vendor" }).click();
  assert.equal(await page.locator(".f1-period-grid .f1-metric").count(), 3, "vendor period dashboard renders today, week, and month totals");
  await capture("f1-vendor-dashboard-1440-light.png");
  await page.getByRole("tab", { name: "Customer" }).click();
  await page.getByRole("searchbox", { name: "Search fictional products" }).fill("craft kit");
  assert.equal(await page.locator(".f1-product").count(), 1, "fictional catalog search filters results");
  await page.getByRole("button", { name: "View details" }).click();
  await page.getByLabel("Product quantity").fill("2");
  await page.getByRole("button", { name: "Add to temporary cart" }).click();
  await page.getByRole("button", { name: "Continue to fictional address" }).click();
  await page.getByLabel("Postal code").fill("123");
  assert.equal(await page.getByRole("button", { name: "Review TEST-MODE quote" }).isDisabled(), true, "invalid postal code blocks quote review");
  await page.getByLabel("Postal code").fill("500001");
  await page.getByRole("button", { name: "Review TEST-MODE quote" }).click();
  assert.match(await page.locator(".f1-quote").innerText(), /NOT CONFIGURED/);
  assert.match(await page.locator(".f1-quote").innerText(), /Indicative subtotal before unconfigured tax \/ fees[\s\S]*₹505/);
  await capture("f1-customer-quote-1440-light.png");

  await page.getByRole("button", { name: "Run local TEST scenario" }).click();
  assert.match(await page.locator(".f1-order-summary").innerText(), /PLACED TEST/);
  await page.getByRole("button", { name: "Cancel demo before acceptance" }).click();
  assert.match(await page.locator(".f1-order-summary").innerText(), /CANCELLED TEST/);
  await page.getByRole("button", { name: "Reorder this fixture" }).click();
  await page.getByRole("button", { name: "Continue to fictional address" }).click();
  await page.getByRole("button", { name: "Review TEST-MODE quote" }).click();

  await page.getByRole("radio", { name: /Test wallet scenario/ }).check();
  await page.getByLabel("Simulated test payment outcome").selectOption("decline");
  await page.getByRole("button", { name: "Run local TEST scenario" }).click();
  assert.match(await page.locator(".f1-toast").innerText(), /simulated test wallet declined/i);
  await page.getByLabel("Simulated test payment outcome").selectOption("success");
  await page.getByRole("button", { name: "Run local TEST scenario" }).click();
  assert.match(await page.locator(".f1-order-summary").innerText(), /PLACED TEST/);
  assert.match(await page.locator(".f1-main-panel .f1-panel-heading .f1-pill.local").innerText(), /TEST PAYMENT/);
  await capture("f1-customer-test-order-1440-light.png");

  await page.getByRole("tab", { name: "Vendor" }).click();
  const vendorStatusLabels = await page.locator(".f1-status-grid .f1-metric small").allTextContents();
  for (const label of ["received", "pending", "accepted", "preparing", "packed", "shipped", "Out for delivery", "delivered", "cancelled"]) assert.ok(vendorStatusLabels.includes(label), `vendor status summary includes ${label}`);
  const stockLabels = await page.locator(".f1-stock-grid .f1-metric small").allTextContents();
  assert.deepEqual(stockLabels, ["Units in hand", "Low-stock products", "Out-of-stock products"]);
  await page.getByRole("button", { name: "Accept · local" }).click();
  await page.getByRole("button", { name: "Start preparing · local" }).click();
  await page.getByRole("button", { name: "Mark packed · local" }).click();
  assert.match(await page.locator(".f1-order-summary").innerText(), /PACKED TEST/);
  await capture("f1-vendor-fulfillment-1440-light.png");

  await page.getByRole("tab", { name: "Delivery partner" }).click();
  await page.getByRole("button", { name: "Add local out-for-delivery scan" }).click();
  await page.getByRole("button", { name: "Add local delivered scan" }).click();
  await page.getByRole("tab", { name: "Customer" }).click();
  await page.getByRole("button", { name: "Confirm received · local" }).click();
  await page.getByRole("button", { name: "Request return · local" }).click();
  assert.match(await page.locator(".f1-order-summary").innerText(), /RETURN REQUESTED TEST/);
  await page.getByRole("tab", { name: "Vendor" }).click();
  await page.getByRole("button", { name: "Accept return · local" }).click();
  assert.match(await page.locator(".f1-order-summary").innerText(), /RETURN ACCEPTED TEST/);
  await page.getByRole("tab", { name: "Customer" }).click();
  await page.getByRole("button", { name: "Reorder this fixture" }).click();
  assert.equal(await page.getByRole("heading", { name: "Temporary cart" }).count(), 1, "reorder copies fixture lines to memory only");

  await page.getByRole("tab", { name: "Vendor" }).click();
  await page.getByRole("button", { name: "Edit · local" }).first().click();
  await page.getByLabel("Local product name").fill("Edited fictional tote");
  await page.getByLabel("Local product price in rupees").fill("460.00");
  await page.getByRole("button", { name: "Save edits · local" }).click();
  assert.match(await page.locator(".f1-inventory").innerText(), /Edited fictional tote/);
  await page.getByLabel("Stock for Fictional craft kit").fill("2");
  await page.getByRole("button", { name: "Add local draft" }).click();
  await page.getByLabel("Local product name").fill("Fictional tea tin");
  await page.getByLabel("Local product category").fill("Kitchen");
  await page.getByRole("button", { name: "Save edits · local" }).click();
  assert.match(await page.locator(".f1-inventory").innerText(), /Fictional tea tin/);
  await page.getByRole("button", { name: /Publish · local/ }).last().click();
  assert.equal(apiRequests.length, 0, "no commerce API request or persistence occurred");
  await capture("f1-vendor-local-inventory-1440-light.png");

  await page.getByRole("button", { name: "Open mounted Business OS · BZ02" }).click();
  await page.waitForTimeout(120);
  assert.equal(await page.locator(".zen-host").getAttribute("data-zen-screen"), "BZ02", "the existing Business OS React source is mounted");
  assert.match(await page.locator(".ars-mounted").innerText(), /Fictional HOWDI Test Store/);
  await capture("f1-native-business-os-bz02-1440-light.png");

  const report = {
    route: "/founder-role-studio.html",
    scope: "Issue #145 continuation / Issue #148 F1 only",
    evidenceClass: "Source-rendered Chromium UI with synthetic deterministic fixtures; not authenticated backend or hosted acceptance",
    sourceBase: "5919017c358358fe5d5b4d75299c09b2b89c1d53",
    dock: ["Connect", "Shop", "Spark", "Move", "Work", "Learn"],
    responsive,
    interactions: {
      customerCatalogSearch: "PASS — local fictional fixtures",
      detailsCartAddressQuote: "PASS — React component state only",
      simulatedWalletDeclineAndSuccess: "PASS — local-only status; no API or ledger",
      vendorAcceptPreparePack: "PASS — local-only lifecycle state",
      carrierTrackingAndCustomerConfirmation: "PASS — local scans only; no carrier dispatch",
      cancelReturnReorderControls: "PASS — local-only UI state; no backend order/refund",
      inventoryDraftStockAndPublish: "PASS — in-memory only; no API write",
      mountedNativeBusinessOS: "PASS — existing BZ02 mounted against fictional read fixtures",
    },
    apiRequests,
    failures,
    reusedSchoolEvidence: "No School screenshots were recaptured in this focused run.",
    screenshots,
    outcome: failures.length === 0 && responsive.every(item => item.pass) && apiRequests.length === 0 ? "PASS — synthetic frontend scope only" : "FAIL",
  };
  fs.writeFileSync(path.join(evidenceDir, "f1-browser-verification.json"), `${JSON.stringify(report, null, 2)}\n`);
  assert.equal(failures.length, 0, JSON.stringify(failures));
  assert.deepEqual(apiRequests, []);
  console.log(JSON.stringify({ outcome: report.outcome, responsive: responsive.length, interactions: Object.keys(report.interactions).length, apiRequests: apiRequests.length, screenshotCount: screenshots.length }, null, 2));
} finally {
  await browser.close();
}
