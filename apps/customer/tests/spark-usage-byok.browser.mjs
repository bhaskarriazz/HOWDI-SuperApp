// Focused Spark Usage / Connected AI browser fixtures.
// Every response and account in this suite is synthetic; this is not authenticated acceptance.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.SPARK_USAGE_EVIDENCE_DIR || path.resolve(root, "../../docs/evidence/spark-usage-byok-20261201");
await fs.mkdir(out, { recursive: true });
const server = await createServer({ root, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 5292, strictPort: true }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const results = [];
const pageErrors = [];
const consoleErrors = [];
const expectedSyntheticHttpErrors = [];
const mutationRequests = [];
const apiPaths = [];

function statusFor(account, mode = "normal") {
  if (mode === "unavailable") return { status: "success", provider: "unavailable", available: false, real_ai: false, mock: true, reason: "synthetic provider unavailable", quota: { daily_limit: 30, used: 3, remaining: 27, resets_at: "2026-12-01T18:30:00.000Z" }, features: {} };
  const used = account === "B" ? 11 : mode === "quota-zero" ? 30 : 7;
  return { status: "success", provider: "mock", available: true, real_ai: false, mock: true,
    quota: { daily_limit: 30, used, remaining: Math.max(0, 30 - used), resets_at: "2026-12-01T18:30:00.000Z" },
    features: { streaming: true, cancel: true, history: true } };
}

async function mountPage({ width = 390, theme = "light", hash = "SP06", mode = "normal", holdA = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 900 : 1100 }, colorScheme: theme, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => pageErrors.push({ message: e.message, stack: e.stack }));
  page.on("console", (e) => {
    if (e.type() !== "error") return;
    if (/status of 503|status of 429/.test(e.text())) expectedSyntheticHttpErrors.push(e.text());
    else consoleErrors.push(e.text());
  });
  page.on("request", (request) => {
    if (request.url().includes("/synthetic-api/api/")) apiPaths.push({ method: request.method(), url: request.url(), authorization: request.headers()["authorization"] || "" });
  });
  const requests = [];
  let requestMode = mode;
  let shouldHoldA = holdA;
  let releaseHeldA = null;
  await page.route("**/synthetic-api/api/v8/spark/status", async (route) => {
    const request = route.request();
    const auth = request.headers()["authorization"] || "";
    const account = auth.endsWith("synthetic-B") ? "B" : auth.endsWith("synthetic-A") ? "A" : "guest";
    requests.push({ method: request.method(), account, authorization: auth, url: request.url() });
    if (shouldHoldA && account === "A") {
      await new Promise((resolve) => { releaseHeldA = resolve; });
      try { await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(statusFor("A")) }); } catch {}
      return;
    }
    if (requestMode === "fail-once" && requests.filter((x) => x.method === "GET").length === 1) {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ status: "error", code: "SYNTHETIC_UNAVAILABLE", message: "Synthetic outage" }) });
      return;
    }
    const chosen = requestMode === "unavailable" ? "unavailable" : requestMode === "quota-zero" ? "quota-zero" : "normal";
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(statusFor(account, chosen)) });
  });
  await page.route("**/synthetic-api/api/v8/spark/**", async (route) => {
    const request = route.request();
    if (request.url().endsWith("/status")) { await route.fallback(); return; }
    if (request.method() !== "GET" && request.method() !== "HEAD") mutationRequests.push({ method: request.method(), url: request.url() });
    if (request.url().includes("/messages")) {
      await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ status: "error", code: "QUOTA_EXHAUSTED", message: "Synthetic quota exhausted", quota: { daily_limit: 30, used: 30, remaining: 0, resets_at: "2026-12-01T18:30:00.000Z" } }) });
      return;
    }
    if (request.url().endsWith("/conversations") && request.method() === "POST") {
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ status: "success", conversation: { code: "SPC-0123456789ABCDEF", title: "New chat", assistant: "general" } }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", conversations: [] }) });
  });
  await page.addInitScript((selectedTheme) => {
    document.addEventListener("DOMContentLoaded", () => { if (document.documentElement) document.documentElement.dataset.theme = selectedTheme; }, { once: true });
  }, theme);
  await page.goto(`http://127.0.0.1:5292/tests/fixtures/spark-usage.html#zen=${hash}`, { waitUntil: "domcontentloaded" });
  return { page, context, requests, setMode: (next) => { requestMode = next; }, releaseA: () => { shouldHoldA = false; releaseHeldA?.(); } };
}

async function check(name, fn) {
  try { const data = await fn(); results.push({ name, pass: true, ...data }); console.log(`${name}: PASS`); }
  catch (e) { results.push({ name, pass: false, error: String(e.stack || e) }); console.log(`${name}: FAIL ${e.message}`); }
}

try {
  for (const width of [390, 768, 1280, 1440]) for (const theme of ["light", "dark"]) await check(`responsive ${width}px ${theme} screenshots`, async () => {
    const { page, context, requests } = await mountPage({ width, theme });
    try {
      const panel = page.getByTestId("spark-usage-panel");
      await panel.waitFor();
      await page.waitForFunction(() => document.querySelector('[data-testid="spark-usage-panel"]')?.dataset.loadState === "ready");
      assert.equal(await page.getByTestId("spark-engine-mode").innerText(), "HOWDI Built-In · Mock provider (test output)");
      assert(await panel.getByText("30 messages", { exact: false }).count());
      assert(await panel.getByText("23", { exact: true }).count());
      assert.match(await panel.innerText(), /resets at .*IST/i);
      const panelPath = path.join(out, `spark-usage-${width}-${theme}.png`);
      await page.screenshot({ path: panelPath, fullPage: true });
      await page.getByRole("button", { name: "Open Connected AI" }).click();
      const drawer = page.getByRole("dialog", { name: "Connected AI" });
      await drawer.waitFor();
      await drawer.getByRole("button", { name: "Close" }).focus();
      await page.keyboard.press("Shift+Tab");
      assert.equal(await drawer.evaluate((e) => e.contains(document.activeElement)), true);
      await page.keyboard.press("Tab");
      assert.equal(await drawer.getByRole("button", { name: "Close" }).evaluate((e) => e === document.activeElement), true);
      assert(await drawer.getByText("Backend capability unavailable", { exact: true }).count());
      assert(await drawer.getByText("Usage unavailable", { exact: false }).count());
      assert.equal(await drawer.locator('input[type="password"]').count(), 0);
      assert.equal(await drawer.locator('input[aria-label*="API key" i]').count(), 0);
      assert.equal(await drawer.getByRole("button", { name: "Connect provider" }).isDisabled(), true);
      const rect = await drawer.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, right: r.right, width: r.width, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth }; });
      assert(rect.x >= 0 && rect.right <= width + 1, JSON.stringify(rect));
      assert.equal(rect.scrollWidth, rect.clientWidth);
      const drawerPath = path.join(out, `spark-connected-ai-${width}-${theme}.png`);
      await page.screenshot({ path: drawerPath, fullPage: false });
      await drawer.getByRole("heading", { name: "Monthly warning threshold" }).scrollIntoViewIfNeeded();
      const meterPath = path.join(out, `spark-connected-ai-meter-${width}-${theme}.png`);
      await page.screenshot({ path: meterPath, fullPage: false });
      assert(await drawer.getByRole("spinbutton", { name: "Token warning threshold" }).count());
      await page.keyboard.press("Escape");
      assert.equal(await page.getByRole("dialog", { name: "Connected AI" }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Open Connected AI" }).evaluate((e) => e === document.activeElement), true);
      assert.equal(await panel.getByRole("progressbar").getAttribute("aria-valuemax"), "30");
      assert.equal(await panel.getByRole("progressbar").getAttribute("aria-valuenow"), "7");
      const reducedMotion = await panel.locator(".spark-quota-progress i").evaluate((e) => getComputedStyle(e).transitionDuration);
      assert.equal(reducedMotion, "0s");
      assert.equal(requests.length, 1);
      assert.equal(apiPaths.some((x) => /\/byok\b/i.test(x.url)), false);
      return { statusCalls: requests.length, panelScreenshot: path.basename(panelPath), drawerScreenshot: path.basename(drawerPath), meterScreenshot: path.basename(meterPath), dialog: rect, reducedMotion, focusRestored: true };
    } finally { await context.close(); }
  });

  await check("status request is account-scoped, manually retryable, and not repeated automatically", async () => {
    const { page, context, requests } = await mountPage({ width: 768, theme: "light", mode: "fail-once" });
    try {
      await page.getByText("Spark usage is unavailable right now.").waitFor();
      await page.waitForTimeout(500);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].authorization, "Bearer synthetic-A");
      await page.getByRole("button", { name: "Try again" }).click();
      await page.waitForFunction(() => document.querySelector('[data-testid="spark-usage-panel"]')?.dataset.loadState === "ready");
      assert.equal(requests.length, 2);
      assert.equal(requests[1].authorization, "Bearer synthetic-A");
      return { firstFailure: "503 synthetic", retryCalls: requests.length };
    } finally { await context.close(); }
  });

  await check("account A to B and logout clear usage without stale response flash", async () => {
    const { page, context, requests, releaseA } = await mountPage({ width: 390, theme: "dark", holdA: true });
    try {
      await page.getByTestId("spark-usage-panel").waitFor();
      await page.waitForFunction(() => window.sparkUsageTest?.account() === "A");
      await page.evaluate(() => window.sparkUsageTest.switch("B"));
      await page.waitForFunction(() => document.querySelector('[data-testid="spark-usage-panel"]')?.dataset.loadState === "ready");
      assert.equal(await page.locator('[data-testid="spark-usage-panel"] .spark-usage-metric').nth(1).innerText(), "Used today\n11");
      assert.equal(requests.length, 2);
      assert.deepEqual(requests.map((r) => r.authorization), ["Bearer synthetic-A", "Bearer synthetic-B"]);
      releaseA();
      await page.waitForTimeout(150);
      assert.equal(await page.locator('[data-testid="spark-usage-panel"] .spark-usage-metric').nth(1).innerText(), "Used today\n11");
      await page.evaluate(() => window.sparkUsageTest.switch(null));
      await page.getByText("Sign in to view account-scoped Spark usage.").waitFor();
      assert.equal(await page.getByText("Used today", { exact: true }).count(), 0);
      assert.equal(await page.getByText("11", { exact: true }).count(), 0);
      return { authHeaders: requests.map((r) => r.authorization), logoutCleared: true, staleARejected: true };
    } finally { releaseA(); await context.close(); }
  });

  await check("provider unavailable is distinct and no fallback request is made", async () => {
    const { page, context, requests } = await mountPage({ width: 1280, theme: "light", mode: "unavailable" });
    try {
      await page.getByText("Spark provider unavailable", { exact: true }).waitFor();
      assert(await page.getByText("No alternative provider is used.", { exact: false }).count());
      await page.waitForTimeout(300);
      assert.equal(requests.length, 1);
      return { engine: "unavailable", calls: requests.length };
    } finally { await context.close(); }
  });

  await check("quota exhaustion blocks repeated chat message operations", async () => {
    mutationRequests.length = 0;
    const { page, context } = await mountPage({ width: 390, theme: "light", hash: "SP02", mode: "normal" });
    try {
      await page.locator('[data-testid="SP02"] .zk-page').waitFor();
      await page.locator('[data-testid="SP02"] input[aria-label="Ask a follow-up"]').fill("SYNTHETIC_QUOTA_TEST");
      await page.locator('[data-testid="SP02"] button[aria-label="Send"]').click();
      await page.getByText("You’ve used today’s Spark messages. Try again tomorrow.").waitFor();
      const messagePosts = () => mutationRequests.filter((r) => r.url.includes("/messages")).length;
      assert.equal(messagePosts(), 1);
      await page.waitForTimeout(200);
      assert.equal(await page.locator('[data-testid="SP02"] button[aria-label="Send"]').isDisabled(), true);
      assert.equal(messagePosts(), 1);
      return { conversationCreation: mutationRequests.some((r) => r.url.endsWith("/conversations")), quotaConsumingPosts: messagePosts() };
    } finally { await context.close(); }
  });

  await fs.writeFile(path.join(out, "browser-results.json"), JSON.stringify({
    label: "SYNTHETIC FIXTURE EVIDENCE — NOT AUTHENTICATED ACCEPTANCE",
    viewports: [390, 768, 1280, 1440], themes: ["light", "dark"],
    results, pageErrors, consoleErrors, expectedSyntheticHttpErrors, mutationRequests, apiPaths,
  }, null, 2));
} finally {
  await browser.close();
  await server.close();
}

if (results.some((r) => !r.pass) || pageErrors.length || consoleErrors.length) process.exitCode = 1;
console.log(JSON.stringify({ pass: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass), pageErrors, consoleErrors, expectedSyntheticHttpErrors, mutations: mutationRequests, apiPaths }, null, 2));
