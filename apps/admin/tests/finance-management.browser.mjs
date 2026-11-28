// Actual React/Vite screen capture with a synthetic, explicitly granted staff session.
// No finance API is stubbed because these screens must make no finance requests.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));
let playwright;
if (process.env.PLAYWRIGHT_MODULE) playwright = await import(process.env.PLAYWRIGHT_MODULE);
else {
  try { playwright = await import("playwright"); }
  catch { playwright = await import(pathToFileURL("/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs").href); }
}
const { chromium } = playwright;
const evidence = process.env.EVIDENCE_DIR || "/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128";
await fs.mkdir(evidence, { recursive: true });
const { createServer } = await import("vite");
const vite = await createServer({ root: path.resolve(dirname, ".."), server: { host: "127.0.0.1", port: 0 } });
await vite.listen();
const address = vite.httpServer.address();
const base = `http://127.0.0.1:${address.port}`;
const grants = [
  "finance.pricing.read", "finance.pricing.draft", "finance.pricing.review", "finance.pricing.approve",
  "finance.coupon.read", "finance.coupon.create", "finance.coupon.edit", "finance.coupon.review", "finance.coupon.approve", "finance.coupon.pause",
].map((action) => ({ action, scope: "global" }));
const calls = [];
const pageErrors = [];
const receipts = [];
let browser;

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
  for (const width of [390, 768, 1280, 1440]) {
    for (const theme of ["light", "dark"]) {
      for (const screen of ["F07", "F08"]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(7000);
      page.on("pageerror", (error) => pageErrors.push(`${width}/${theme}: ${error.message}`));
      await page.addInitScript(() => sessionStorage.setItem("howdi-admin-session-v1", "synthetic-fin-ctrl-02-session"));
      await page.route("**/api/**", async (route) => {
        const request = route.request(); const url = new URL(request.url()); calls.push({ method: request.method(), path: url.pathname });
        if (request.headers()["x-howdi-admin-token"] !== "synthetic-fin-ctrl-02-session") return route.fulfill({ status: 401, json: { code: "STAFF_SESSION_REQUIRED" } });
        if (url.pathname === "/api/admin/staff/me") return route.fulfill({ status: 200, json: { identity: { type: "staff", role: "fixture", display_name: "Synthetic Finance Reviewer", staff_code: "STF-SYNTHETIC" } } });
        if (url.pathname === "/api/admin/authz/whoami") return route.fulfill({ status: 200, json: { grants, money_enabled: false } });
        return route.fulfill({ status: 404, json: { code: "NO_FINANCE_API_FIXTURE" } });
      });
      await page.goto(`${base}/#/finance-pricing?theme=${theme}`);
      await page.getByTestId("finance-control-studio").waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      const navLabel = screen === "F07" ? "Coupon & promotion manager" : "Charges & fee configuration";
      await page.getByRole("navigation", { name: "Finance management screens" }).getByRole("button", { name: new RegExp(navLabel) }).click();
      await page.getByTestId(screen === "F07" ? "finance-coupon-manager" : "finance-charge-manager").waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `horizontal overflow at ${width}px ${theme} ${screen}`);
      assert.equal(await page.getByText("SESSION-ONLY WORKBENCH · NOT PERSISTED", { exact: true }).count(), 1);
      if (screen === "F07") assert.equal(await page.getByText("Domain choices map to the backend's canonical coupon verticals: SHOP, WORK, MOVE, LEARN, ORGANISATION, CONNECT, SPARK, STUDIO, and BOOST. Product, service, category, and partner references narrow eligibility further. No Finance API is mounted.", { exact: true }).count(), 1);
      if (screen === "F07" && width === 390 && theme === "light") {
        await page.getByRole("button", { name: "Add session draft", exact: true }).click();
        await page.getByRole("alert").getByText("Check these fields before adding the local draft", { exact: true }).waitFor();
        await page.locator("#fm-code").fill("WELCOME10");
        await page.locator("#fm-name").fill("Synthetic Welcome promotion");
        await page.locator("#fm-discountType").selectOption("PERCENT");
        await page.locator("#fm-discountValue").fill("10");
        await page.locator("#fm-maxDiscountMinor").fill("5000");
        await page.locator("#fm-currency").selectOption("INR");
        await page.locator("#fm-minimumOrderMinor").fill("10000");
        await page.locator("#fm-campaignBudgetMinor").fill("100000");
        await page.locator("#fm-startAt").fill("2027-01-01T09:00");
        await page.locator("#fm-endAt").fill("2027-01-02T18:00");
        await page.getByLabel("SHOP_VENDOR", { exact: true }).check();
        await page.getByRole("button", { name: "Add session draft", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Local coupon draft added to this session" }).waitFor();
        await page.getByRole("button", { name: "Local review", exact: true }).click();
        await page.getByRole("heading", { name: "WELCOME10", exact: true }).waitFor();
        await page.getByText("Codex contract-shaped coupon proposal · not sent", { exact: true }).click();
        await page.locator(".fm-dto-preview pre").waitFor();
        assert.match(await page.locator(".fm-dto-preview pre").innerText(), /PERCENTAGE/);
        assert.equal(await page.getByRole("button", { name: /Submit for review · unavailable/ }).isDisabled(), true);
        await page.getByRole("button", { name: "Compare with stored policy", exact: true }).click();
        await page.getByText("Unavailable · no protected coupon read/version API is available.", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Edit local draft", exact: true }).click();
        await page.locator("#fm-discountValue").fill("12");
        await page.getByRole("button", { name: "Update session draft", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Local coupon draft updated in this session" }).waitFor();
        await page.getByRole("button", { name: "Local review", exact: true }).click();
        await page.getByText("LOCAL v2 · current mounted staff session (not server-attributed)", { exact: true }).waitFor();
        const reviewShot = "finance-f07-edit-review-390-light.png";
        await page.screenshot({ path: path.join(evidence, reviewShot), fullPage: true, animations: "disabled" });
        receipts.push({ check: "coupon edit/review state screenshot", screenshot: reviewShot, pass: true });
        await page.getByRole("button", { name: "Back to builder", exact: true }).click();
        await page.locator("#fm-batchCount").fill("2");
        await page.getByRole("button", { name: "Add batch", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "2 non-redeemable local code drafts added" }).waitFor();
        await page.locator(".fm-filter-row input[type=search]").fill("WELCOME10");
        assert.equal(await page.locator(".fm-record-list > li").count(), 1);
        await page.locator(".fm-filter-row select").selectOption("INCOMPLETE");
        assert.equal(await page.locator(".fm-record-list > li").count(), 0, "valid coupon is not included in the incomplete filter");
        receipts.push({ check: "coupon validation, local create/edit/version, compare, batch generation, search/filter and blocked protected actions", pass: true });
      }
      if (screen === "F08" && width === 768 && theme === "dark") {
        await page.getByRole("button", { name: "Add session proposal", exact: true }).click();
        await page.getByRole("alert").getByText("Check these fields before adding the local draft", { exact: true }).waitFor();
        await page.locator("#fm-name").fill("Service fee proposal");
        await page.locator("#fm-code").fill("SERVICE-FEE-1");
        await page.locator("#fm-fixedAmountMinor").fill("250");
        await page.locator("#fm-currency").selectOption("INR");
        await page.locator("#fm-calculationBasis").selectOption("SERVICE_SUBTOTAL");
        await page.locator("#fm-businessDomain").selectOption("WORK");
        await page.locator("#fm-country").fill("IN");
        await page.locator("#fm-state").fill("STATE-TS");
        await page.locator("#fm-city").fill("CITY-KHM");
        await page.locator("#fm-responsibleParty").selectOption("CUSTOMER");
        await page.locator("#fm-effectiveStart").fill("2027-01-01T00:00");
        await page.locator("#fm-effectiveEnd").fill("2027-02-01T00:00");
        await page.getByRole("button", { name: "Add session proposal", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Local charge proposal added to this session only" }).waitFor();
        await page.getByRole("button", { name: "Local review", exact: true }).click();
        await page.getByRole("heading", { name: "Service fee proposal", exact: true }).waitFor();
        await page.getByText("Codex contract-shaped charge proposal · not sent", { exact: true }).click();
        await page.locator(".fm-dto-preview pre").waitFor();
        assert.match(await page.locator(".fm-dto-preview pre").innerText(), /SERVICE_SUBTOTAL/);
        assert.equal(await page.getByRole("button", { name: /Submit for review · unavailable/ }).isDisabled(), true);
        await page.getByRole("button", { name: "Compare to active version", exact: true }).click();
        await page.getByText("Unavailable · no protected policy read/version API is mounted.", { exact: true }).waitFor();
        const reviewShot = "finance-f08-edit-review-768-dark.png";
        await page.screenshot({ path: path.join(evidence, reviewShot), fullPage: true, animations: "disabled" });
        receipts.push({ check: "charge edit/review state screenshot", screenshot: reviewShot, pass: true });
        await page.getByRole("button", { name: "Edit proposal", exact: true }).click();
        await page.locator("#fm-fixedAmountMinor").fill("300");
        await page.getByRole("button", { name: "Update session proposal", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Local charge proposal updated in this session" }).waitFor();
        await page.getByRole("button", { name: "Local review", exact: true }).click();
        await page.getByText("LOCAL v2 · current mounted staff session (not server-attributed)", { exact: true }).waitFor();
        receipts.push({ check: "charge validation, local create/edit/version, compare and blocked protected actions", pass: true });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      const filename = `finance-${screen.toLowerCase()}-${width}-${theme}.png`;
      await page.screenshot({ path: path.join(evidence, filename), fullPage: true, animations: "disabled" });
      receipts.push({ check: `${screen} React render ${width}px ${theme}`, screenshot: filename, pass: true });
      await context.close();
      }
    }
  }
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(() => sessionStorage.setItem("howdi-admin-session-v1", "synthetic-pricing-only-session"));
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/admin/staff/me") return route.fulfill({ status: 200, json: { identity: { type: "staff", role: "finance", display_name: "Synthetic pricing staff" } } });
      if (url.pathname === "/api/admin/authz/whoami") return route.fulfill({ status: 200, json: { grants: [{ action: "finance.pricing.read", scope: "global" }] } });
      return route.fulfill({ status: 404, json: { code: "NO_FIXTURE" } });
    });
    await page.goto(`${base}/#/finance-pricing`);
    await page.getByRole("navigation", { name: "Finance management screens" }).getByRole("button", { name: /Coupon & promotion manager/ }).click();
    await page.getByText("Coupon access not granted", { exact: true }).waitFor();
    assert.equal(await page.getByRole("form", { name: "Local coupon draft editor" }).count(), 0);
    receipts.push({ check: "missing coupon.read grant denies coupon editor in mounted app", pass: true });
    await context.close();
  }
  assert.deepEqual(pageErrors, [], `browser errors: ${JSON.stringify(pageErrors)}`);
  assert.deepEqual(calls.filter(({ path: requestPath }) => !["/api/admin/staff/me", "/api/admin/authz/whoami"].includes(requestPath)), [], "management screen must not call coupon/pricing APIs");
  await fs.writeFile(path.join(evidence, "verification.json"), JSON.stringify({ kind: "synthetic visual/component verification; not authenticated Finance acceptance", receipts, apiCalls: calls, pageErrors }, null, 2));
  console.log(JSON.stringify({ evidence, screenshots: receipts.filter((item) => item.screenshot).length, checks: receipts.length, pageErrors: pageErrors.length, apiCalls: calls.length }, null, 2));
} finally {
  if (browser) await browser.close();
  await vite.close();
}
