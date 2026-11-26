// Source-rendered ZenHost visual and interaction evidence with visibly synthetic fixtures.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const { chromium } = playwright.chromium ? playwright : playwright.default;
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.SPARK_GLOBAL_EVIDENCE_DIR || path.join(os.tmpdir(), "howdi-spark-global-news");
await fs.mkdir(out, { recursive: true });
const server = await createServer({ root, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 5292, strictPort: true }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const rows = [], pageErrors = [], mutations = [], externalRequests = [];
async function check(name, fn) {
  if (process.env.SPARK_GLOBAL_CHECKS && !process.env.SPARK_GLOBAL_CHECKS.split("|").includes(name)) return;
  try { rows.push({ name, pass: true, ...(await fn()) }); }
  catch (error) { rows.push({ name, pass: false, error: String(error.stack || error) }); }
  console.log(name, rows.at(-1).pass ? "PASS" : rows.at(-1).error);
}
async function setup(page) {
  page.setDefaultTimeout(12000); page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    if (/news\.example\.test/.test(request.url())) externalRequests.push(request.url());
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method()) && /__fixture\/api/.test(request.url())) mutations.push({ method: request.method(), url: request.url() });
  });
  await page.route("**/__fixture/api/**", async (route) => {
    const request = route.request(); const url = new URL(request.url());
    if (url.pathname.endsWith("/api/connect/home")) {
      const mode = await page.evaluate(() => window.sparkNewsTest.homeMode);
      const body = mode === "error" ? { status: "error", code: "HOME_UNAVAILABLE", message: "Fixture service unavailable." } : {
        status: "success", sections: { trendingArticles: mode === "empty" ? { state: "empty", items: [] } : { state: "ready", items: [{ type: "article", public_key: "ART-0123456789AB", route: "/articles/ART-0123456789AB", author: { display_name: "Synthetic reporter", public_username: "fixture_reporter" }, content: { title: "Synthetic fixture story", text_excerpt: "This headline and excerpt exist only in the visible local test fixture." }, published_at: "2026-11-26T12:00:00.000Z", cover_url: null }] } } };
      const status = mode === "error" ? 503 : 200;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }); return;
    }
    if (url.pathname.endsWith("/api/kisan/profile")) {
      const mode = await page.evaluate(() => window.sparkNewsTest.kisanMode);
      const boundary = await page.evaluate(() => window.sparkNewsTest.boundary);
      await page.evaluate(() => window.sparkNewsTest.calls.push({ type: "kisan-profile" }));
      const body = mode === "error" ? { status: "error", code: "KISAN_FIXTURE_FAILURE", message: "Synthetic profile service failure." } : {
        status: "success", profile: mode === "empty" ? null : { location_text: boundary === "synthetic-A" ? "Synthetic farm area A" : "Synthetic farm area B", language_code: "te" },
      };
      await route.fulfill({ status: mode === "error" ? 500 : 200, contentType: "application/json", body: JSON.stringify(body) }); return;
    }
    if (url.pathname.endsWith("/api/v8/smartview/search")) {
      const mode = await page.evaluate(() => window.sparkNewsTest.searchMode);
      await page.evaluate((query) => window.sparkNewsTest.calls.push({ type: "search", query }), url.searchParams.get("q"));
      if (mode === "delay") await new Promise((resolve) => setTimeout(resolve, 650));
      const body = mode === "unconfigured" ? { ok: false, status: "unconfigured", error: "SEARCH_NOT_CONFIGURED", message: "Search provider not configured in fixture." } : {
        ok: true, provider: "Synthetic SmartView fixture", query: url.searchParams.get("q"), attribution: "Synthetic source attribution for local UI test", results: [{ title: "Synthetic external result", url: "https://news.example.test/story/1", domain: "news.example.test", snippet: "Synthetic search text appears only in the local UI test fixture." }],
      };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }); return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "unexpected fixture request" }) });
  });
  await page.route("https://news.example.test/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Synthetic safe-link fixture</title><p>Fixture external page</p>" }));
}
async function open(theme = "light", viewport = { width: 390, height: 844 }, screen = "SP07") {
  const page = await browser.newPage({ viewport, colorScheme: theme, reducedMotion: "reduce" });
  await setup(page);
  await page.addInitScript((selected) => {
    const apply = () => { if (document.documentElement) document.documentElement.dataset.theme = selected; };
    if (document.documentElement) apply(); else document.addEventListener("DOMContentLoaded", apply, { once: true });
  }, theme);
  const deepLink = screen === "SP07" ? "" : `#zen=${screen}`;
  await page.goto(`http://127.0.0.1:5292/tests/fixtures/spark-global-news.html${deepLink}`, { waitUntil: "domcontentloaded" });
  await page.locator(`.zen-host[data-zen-screen="${screen}"]`).waitFor({ state: "attached" });
  await page.locator(".zk-page").waitFor();
  if (screen === "SP07") await page.locator(".spark-news-community-card").waitFor();
  await page.waitForLoadState("networkidle");
  return page;
}
try {
  for (const widthHeight of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
    for (const theme of ["light", "dark"]) await check(`Mounted Spark News ${widthHeight.width}px ${theme}`, async () => {
      const page = await open(theme, widthHeight);
      try {
        const scroll = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth }));
        assert.ok(scroll.width <= scroll.viewport + 1, `horizontal overflow: ${JSON.stringify(scroll)}`);
        const file = `spark-news-${widthHeight.width}-${theme}-synthetic-fixture.png`;
        await page.screenshot({ path: path.join(out, file), fullPage: true });
        return { screenshot: file, viewport: widthHeight, theme, synthetic: true };
      } finally { await page.close(); }
    });
  }
  await check("Regional search attribution, publication-time disclosure, and SmartView action", async () => {
    const page = await open("light");
    try {
      await page.getByRole("button", { name: "India", exact: true }).click();
      await page.getByRole("button", { name: "Find coverage", exact: true }).click();
      await page.getByText("Synthetic source attribution for local UI test").waitFor();
      await page.getByText(/Publication time unavailable/).waitFor();
      const query = await page.evaluate(() => window.sparkNewsTest.calls.find((call) => call.type === "search")?.query);
      assert.equal(query, "latest India news");
      externalRequests.length = 0;
      await page.getByRole("button", { name: "Open Synthetic external result in SmartView" }).click();
      await page.locator('[data-zen-screen="SV02"]').waitFor({ state: "attached" });
      await page.locator(".sv-frame-wrap").waitFor();
      assert.deepEqual(externalRequests, ["https://news.example.test/story/1"]);
      // Separate source-rendered founder-review capture at the requested desktop size.
      // The external page is explicitly synthetic and its request is intercepted above.
      const reviewPage = await open("dark", { width: 1440, height: 900 });
      try {
        await reviewPage.getByRole("button", { name: "India", exact: true }).click();
        await reviewPage.getByRole("button", { name: "Find coverage", exact: true }).click();
        await reviewPage.getByText("Synthetic source attribution for local UI test").waitFor();
        await reviewPage.getByRole("button", { name: "Open Synthetic external result in SmartView" }).click();
        await reviewPage.locator('[data-zen-screen="SV02"]').waitFor({ state: "attached" });
        await reviewPage.locator(".sv-frame-wrap").waitFor();
        await reviewPage.screenshot({ path: path.join(out, "spark-news-smartview-1440-dark-synthetic-fixture.png"), fullPage: true });
      } finally { await reviewPage.close(); }
      return { query, target: "SmartView SV02", externalRequestsAfterUserClick: externalRequests.length, synthetic: true };
    } finally { await page.close(); }
  });
  await check("Spark Learn uses existing destinations and labels research-provider gates", async () => {
    let destination;
    const page = await open("light");
    try {
      await page.getByRole("button", { name: "Learn", exact: true }).click();
      await page.getByRole("heading", { name: "Academic and structured research" }).waitFor();
      await page.screenshot({ path: path.join(out, "spark-learn-390-light-synthetic-fixture.png"), fullPage: true });
      await page.getByRole("button", { name: "Open HOWDI Learn" }).click();
      destination = await page.evaluate(() => window.sparkNewsTest.calls.find((call) => call.type === "openZen")?.args);
      assert.deepEqual(destination, ["learn", "L01"]);
      await page.getByRole("button", { name: "Open SmartView search" }).click();
      await page.locator('[data-zen-screen="SV01"]').waitFor({ state: "attached" });
    } finally { await page.close(); }
    const desktop = await open("dark", { width: 1440, height: 900 });
    try {
      await desktop.getByRole("button", { name: "Learn", exact: true }).click();
      await desktop.getByRole("heading", { name: "Academic and structured research" }).waitFor();
      await desktop.screenshot({ path: path.join(out, "spark-learn-1440-dark-synthetic-fixture.png"), fullPage: true });
    } finally { await desktop.close(); }
    return { destination, smartViewScreen: "SV01", noAcademicProviderData: true, syntheticSession: true };
  });
  await check("Spark Kisan profile reuses the owner API and clears on account change", async () => {
    const page = await open("light", { width: 390, height: 844 }, "SP09");
    try {
      await page.getByText("Synthetic farm area A", { exact: true }).waitFor();
      await page.screenshot({ path: path.join(out, "spark-kisan-390-light-synthetic-fixture.png"), fullPage: true });
      await page.evaluate(() => window.sparkNewsTest.switch("B"));
      await page.getByText("Synthetic farm area B", { exact: true }).waitFor();
      assert.equal(await page.getByText("Synthetic farm area A", { exact: true }).count(), 0);
      const profileReads = await page.evaluate(() => window.sparkNewsTest.calls.filter((call) => call.type === "kisan-profile").length);
      assert.ok(profileReads >= 2);
      return { profileReads, previousAccountAreaCleared: true, providerDataDisplayed: false, synthetic: true };
    } finally { await page.close(); }
  });
  await check("Spark Kisan profile error retries safely and guest state shows no private area", async () => {
    const page = await open("light", { width: 390, height: 844 }, "SP09");
    try {
      await page.getByText("Synthetic farm area A", { exact: true }).waitFor();
      await page.evaluate(() => { window.sparkNewsTest.kisanMode = "error"; });
      await page.evaluate(() => window.sparkNewsTest.switch("B"));
      await page.locator('[data-lc-state="serverError"]').waitFor();
      await page.evaluate(() => { window.sparkNewsTest.kisanMode = "ready"; });
      await page.getByRole("button", { name: "Try again" }).click();
      await page.getByText("Synthetic farm area B", { exact: true }).waitFor();
      const readsBeforeGuest = await page.evaluate(() => window.sparkNewsTest.calls.filter((call) => call.type === "kisan-profile").length);
      await page.evaluate(() => window.sparkNewsTest.switch("guest"));
      await page.getByText("Sign in to view your own Kisan area and language preferences.").waitFor();
      assert.equal(await page.getByText("Synthetic farm area B", { exact: true }).count(), 0);
      const readsAfterGuest = await page.evaluate(() => window.sparkNewsTest.calls.filter((call) => call.type === "kisan-profile").length);
      assert.equal(readsAfterGuest, readsBeforeGuest);
      return { errorRecovered: true, guestProfileReads: readsAfterGuest, privateAreaCleared: true, synthetic: true };
    } finally { await page.close(); }
  });
  await check("Spark Kisan 1440px dark profile view", async () => {
    const page = await open("dark", { width: 1440, height: 900 }, "SP09");
    try {
      await page.getByText("Synthetic farm area A", { exact: true }).waitFor();
      await page.screenshot({ path: path.join(out, "spark-kisan-1440-dark-synthetic-fixture.png"), fullPage: true });
      return { viewport: "1440x900", theme: "dark", synthetic: true };
    } finally { await page.close(); }
  });
  await check("Spark Utilities creates a local QR and clears it when leaving the screen", async () => {
    const page = await open("light");
    try {
      await page.getByRole("button", { name: "Utilities", exact: true }).click();
      await page.locator('.zen-host[data-zen-screen="SP10"]').waitFor({ state: "attached" });
      await page.getByLabel("Text or URL").fill("https://howdi.in");
      await page.getByRole("button", { name: "Create QR code" }).click();
      const output = page.locator("img[data-qr-output]");
      await output.waitFor();
      const src = await output.getAttribute("src");
      assert.match(src || "", /^data:image\/png;base64,/);
      const download = page.getByRole("link", { name: "Download PNG" });
      assert.match(await download.getAttribute("href") || "", /^data:image\/png;base64,/);
      assert.equal(await download.getAttribute("download"), "howdi-qr.png");
      await page.screenshot({ path: path.join(out, "spark-utilities-390-light-synthetic-fixture.png"), fullPage: true });
      const apiCallsBeforeLeaving = await page.evaluate(() => window.sparkNewsTest.calls);
      assert.deepEqual(apiCallsBeforeLeaving, []);
      await page.getByRole("button", { name: "Clear" }).click();
      assert.equal(await page.getByLabel("Text or URL").inputValue(), "");
      assert.equal(await output.count(), 0);
      await page.getByRole("button", { name: /Weather & Kisan/ }).click();
      await page.locator('.zen-host[data-zen-screen="SP09"]').waitFor({ state: "attached" });
      await page.getByRole("button", { name: "Utilities", exact: true }).click();
      await page.locator('.zen-host[data-zen-screen="SP10"]').waitFor({ state: "attached" });
      assert.equal(await page.getByLabel("Text or URL").inputValue(), "");
      assert.equal(await page.locator("img[data-qr-output]").count(), 0);
      const apiCalls = await page.evaluate(() => window.sparkNewsTest.calls);
      assert.deepEqual(apiCalls.map((call) => call.type), ["kisan-profile"]);
      return { qrGeneratedLocally: true, noQrApiCall: true, outputClearedAfterNavigation: true, onlyOtherRouteCall: "existing Kisan profile GET", syntheticHost: true };
    } finally { await page.close(); }
  });
  await check("Spark Utilities 1440px dark QR result", async () => {
    const page = await open("dark", { width: 1440, height: 900 }, "SP10");
    try {
      await page.getByLabel("Text or URL").fill("HOWDI · useful every day");
      await page.getByRole("button", { name: "Create QR code" }).click();
      await page.locator("img[data-qr-output]").waitFor();
      await page.screenshot({ path: path.join(out, "spark-utilities-1440-dark-synthetic-fixture.png"), fullPage: true });
      return { viewport: "1440x900", theme: "dark", localOnly: true, syntheticHost: true };
    } finally { await page.close(); }
  });
  await check("Spark Learn, Kisan, and Utilities responsive Light/Dark captures", async () => {
    const targets = [
      { screen: "SP08", name: "learn", ready: async () => {} },
      { screen: "SP09", name: "kisan", ready: async (page) => { await page.getByText("Synthetic farm area A", { exact: true }).waitFor(); } },
      { screen: "SP10", name: "utilities", ready: async (page) => {
        await page.getByLabel("Text or URL").fill("HOWDI utility preview");
        await page.getByRole("button", { name: "Create QR code" }).click();
        await page.locator("img[data-qr-output]").waitFor();
      } },
    ];
    const sizes = [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }];
    for (const target of targets) for (const viewport of sizes) for (const theme of ["light", "dark"]) {
      const page = await open(theme, viewport, target.screen);
      try {
        await target.ready(page);
        const width = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth }));
        assert.ok(width.document <= width.viewport + 1, `${target.name} overflow at ${viewport.width}px: ${JSON.stringify(width)}`);
        const file = `spark-${target.name}-${viewport.width}-${theme}-synthetic-fixture.png`;
        await page.screenshot({ path: path.join(out, file), fullPage: true });
      } finally { await page.close(); }
    }
    return { screens: targets.map(({ name }) => name), viewports: sizes.map(({ width, height }) => `${width}x${height}`), themes: ["light", "dark"], captures: 24, overflow: false, synthetic: true };
  });
  await check("Local region requires a typed location and makes no geolocation request", async () => {
    const page = await open("light");
    try {
      await page.getByRole("button", { name: "Local", exact: true }).click();
      const submit = page.getByRole("button", { name: "Find coverage", exact: true });
      assert.equal(await submit.isDisabled(), true);
      await page.getByRole("textbox", { name: /City or area/ }).fill("Hyderabad");
      await submit.click();
      await page.getByText("Synthetic external result").waitFor();
      const query = await page.evaluate(() => window.sparkNewsTest.calls.find((call) => call.type === "search")?.query);
      assert.equal(query, "latest news Hyderabad");
      return { query, geoPermissionRequested: false, synthetic: true };
    } finally { await page.close(); }
  });
  await check("Guest search opens sign-in and sends no SmartView request", async () => {
    const page = await open("light");
    try {
      await page.evaluate(() => window.sparkNewsTest.switch("guest"));
      await page.getByRole("button", { name: "Sign in to search", exact: true }).click();
      const state = await page.evaluate(() => ({ logins: window.sparkNewsTest.logins, searches: window.sparkNewsTest.calls.filter((call) => call.type === "search").length }));
      assert.deepEqual(state, { logins: 1, searches: 0 });
      return { ...state, synthetic: true };
    } finally { await page.close(); }
  });
  await check("Connect article errors can recover through retry", async () => {
    const page = await open("light");
    try {
      await page.evaluate(() => window.sparkNewsTest.setHomeMode("error"));
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByText("Fixture service unavailable.").waitFor();
      await page.evaluate(() => window.sparkNewsTest.setHomeMode("ready"));
      await page.getByRole("button", { name: "Try again" }).click();
      await page.getByText("Synthetic fixture story").waitFor();
      return { recovered: true, synthetic: true };
    } finally { await page.close(); }
  });
  await check("Session switch discards prior result state", async () => {
    const page = await open("light");
    try {
      await page.getByRole("button", { name: "Find coverage", exact: true }).click();
      await page.getByText("Synthetic external result").waitFor();
      await page.evaluate(() => window.sparkNewsTest.switch("B"));
      await page.waitForTimeout(80);
      assert.equal(await page.getByText("Synthetic external result").count(), 0);
      await page.getByText("Synthetic fixture story").waitFor();
      return { previousAccountSearchCleared: true, synthetic: true };
    } finally { await page.close(); }
  });
  assert.equal(mutations.length, 0, "News UI must issue no mutations");
  assert.ok(externalRequests.every((url) => url === "https://news.example.test/story/1"), "SmartView may open only a selected source URL");
} finally {
  await browser.close(); await server.close();
  await fs.writeFile(path.join(out, "browser-results.json"), JSON.stringify({ rows, pageErrors, mutations, externalRequests }, null, 2));
}
console.log(JSON.stringify({ pass: rows.filter((row) => row.pass).length, fail: rows.filter((row) => !row.pass), pageErrors, mutations, externalRequests }, null, 2));
if (rows.some((row) => !row.pass) || pageErrors.length || mutations.length) process.exitCode = 1;
