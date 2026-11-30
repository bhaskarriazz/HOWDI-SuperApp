import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ROLE_ATLAS } from "../src/role-studio/roleAtlas.mjs";
import { JOURNEYS } from "../src/role-studio/journeys.mjs";

const customerRoot = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = path.join(customerRoot, "evidence/role-studio");
const playwrightPath = process.env.PLAYWRIGHT_MODULE || process.env.PLAYWRIGHT || "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const playwright = await import(playwrightPath.startsWith("/") ? pathToFileURL(playwrightPath).href : playwrightPath);
const { chromium } = playwright;
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:5173";
const route = `${baseUrl}/founder-role-studio.html`;
const widths = [390, 768, 1024, 1280, 1440, 1920];
const failures = [];
const apiRequests = [];
const atlasResponsive = [];
const roleResults = [];
const galleryFiles = [];
const reusedSchoolCaptures = ["role-guardian-1440-light.png", "role-school-admin-1440-light.png", "role-school-teacher-1440-light.png", "role-student-1440-light.png", "role-student-390-light.png", "role-student-390-dark.png"];
const schoolViews = new Set(["guardian", "school-admin", "school-teacher", "student"]);

fs.mkdirSync(evidenceDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
page.on("pageerror", (error) => failures.push({ type: "pageerror", message: error.message }));
page.on("console", (message) => { if (message.type() === "error") failures.push({ type: "console", message: message.text() }); });
page.on("response", (response) => {
  if (response.status() >= 400) failures.push({ type: "http", status: response.status(), url: response.url() });
});
page.on("request", (request) => { if (/\/api\//.test(request.url())) apiRequests.push({ method: request.method(), url: request.url() }); });

async function theme(name) {
  const current = await page.locator(".ars-root").getAttribute("class");
  if ((current.includes(" dark")) !== (name === "dark")) await page.locator(".fhv-theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), name, `theme ${name}`);
}

async function screenshot(name, fullPage = false) {
  const target = path.join(evidenceDir, name);
  await page.screenshot({ path: target, fullPage, animations: "disabled" });
  galleryFiles.push(name);
}

try {
  await page.goto(route, { waitUntil: "networkidle" });
  assert.equal(await page.title(), "HOWDI · All-Role Experience Studio");
  const expectedDock = ["Connect", "Shop", "Spark", "Move", "Work", "Learn"];
  assert.deepEqual(await page.locator(".fhv-dock button").allTextContents().then((values) => values.map((v) => v.trim())), expectedDock);

  // Responsive atlas captures and no-horizontal-overflow assertions in both themes.
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 700 ? 900 : 1000 });
    for (const mode of ["light", "dark"]) {
      await theme(mode);
      const metrics = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
      const pass = metrics.document <= metrics.viewport && metrics.body <= metrics.viewport;
      atlasResponsive.push({ kind: "atlas-overflow", width, theme: mode, ...metrics, pass });
      assert.ok(pass, `atlas overflow at ${width}px ${mode}: document=${metrics.document}, body=${metrics.body}`);
      await screenshot(`atlas-${width}-${mode}.png`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await theme("light");
  await screenshot("atlas-1440-light-full.png", true);

  // Search/filter are real client interactions; keyboard Enter opens the focused role.
  await page.setViewportSize({ width: 390, height: 900 });
  await theme("light");
  const search = page.getByRole("searchbox", { name: "Search role atlas" });
  await search.fill("grocery store");
  assert.equal(await page.locator("[data-role-id]").count(), 1);
  await search.fill("");
  const group = page.getByLabel("Filter by role group");
  await group.selectOption("Learn");
  assert.ok((await page.locator("[data-role-id]").count()) > 0);
  await group.selectOption("All");
  const firstRole = page.locator('[data-role-id="personal"]');
  await firstRole.focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".zen-host").getAttribute("data-zen-screen"), "G01");
  assert.equal(await page.locator(".fhv-dock button").count(), 6);
  await page.locator(".ars-mounted-toolbar button").first().click();

  // Mount each source-backed role view and retain explicit source-only/blocked gates.
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const role of ROLE_ATLAS) {
    console.log(`checking role: ${role.studioId}`);
    await page.locator(`[data-role-id="${role.studioId}"]`).click();
    await page.waitForTimeout(80);
    const sourceOnly = (await page.locator(".ars-source-only").count()) > 0;
    const errorBoundary = (await page.locator(".ars-blocked").count()) > 0;
    const zenScreen = await page.locator(".zen-host").getAttribute("data-zen-screen").catch(() => null);
    const headings = await page.locator(".ars-mounted h1, .ars-mounted h2, .ars-source-only h1").allTextContents();
    const mounted = !sourceOnly && !errorBoundary;
    assert.equal(errorBoundary, false, `${role.studioId} screen render error`);
    assert.equal(sourceOnly, role.mount !== "mounted", `${role.studioId} mount classification`);
    assert.equal(await page.locator(".fhv-dock button").count(), 6, `${role.studioId} dock count`);
    const metrics = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    assert.ok(metrics.document <= metrics.viewport && metrics.body <= metrics.viewport, `${role.studioId} overflow`);
    roleResults.push({ id: role.studioId, mounted, sourceOnly, zenScreen, heading: headings.find(Boolean) || "", status: mounted ? "SYNTHETIC-MOUNTED" : role.mount === "blocked" ? "PROTECTED-BLOCKED" : "SOURCE-ONLY", pass: true });
    if (schoolViews.has(role.studioId)) roleResults.at(-1).screenshot = `reused:${reusedSchoolCaptures.find((name) => name.includes(`-${role.studioId}-`)) || `role-${role.studioId}-1440-light.png`}`;
    else await screenshot(`role-${role.studioId}-1440-light.png`, false);
    if (role.studioId === "student" && mounted) {
      await page.locator(".fhv-brand").click();
      assert.equal(await page.locator(".zen-host").getAttribute("data-zen-screen"), "G01", "HOWDI logo must open Home");
    }
    await page.locator(sourceOnly ? ".ars-source-only button" : ".ars-mounted-toolbar button").first().click();
  }

  // Additional mobile light/dark examples from both Shop and Learn.
  for (const id of ["seller", "student"]) {
    for (const mode of ["light", "dark"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await theme(mode);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator(`[data-role-id="${id}"]`).click();
      await page.waitForTimeout(80);
      await screenshot(`role-${id}-390-${mode}.png`);
    }
  }

  // Walk the non-financial COD simulation to completion and back to its initial state.
  await page.goto(route, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Journey Lab" }).click();
  const journeyPicker = page.getByLabel("Journey");
  for (const journey of JOURNEYS) {
    await journeyPicker.selectOption(journey.id);
    let count = journey.steps.length - 1;
    while (count-- > 0) await page.getByRole("button", { name: "Advance demo state" }).click();
    assert.equal(await page.locator(".ars-journey-state b").innerText(), journey.steps.at(-1).state, `${journey.id} final state`);
    if (journey.id === "shop-cod") {
      assert.match(await page.locator(".ars-money-gate").innerText(), /NON-FINANCIAL DEMO/);
      await screenshot("journey-shop-complete-1440-light.png");
      await page.getByRole("button", { name: "Reset journey" }).click();
      assert.equal(await page.locator(".ars-journey-state b").innerText(), journey.steps[0].state);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot("journey-390-light.png");
  await page.getByRole("tab", { name: "Status matrix" }).click();
  assert.equal(await page.locator(".ars-matrix-rows article").count(), ROLE_ATLAS.length);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await screenshot("status-matrix-1440-light.png");

  const report = {
    route: "/founder-role-studio.html",
    browser: "Chromium via Playwright",
    evidenceClass: "synthetic source-rendered browser verification; not authenticated backend acceptance",
    base: "5919017c358358fe5d5b4d75299c09b2b89c1d53",
    dock: expectedDock,
    atlasResponsive,
    roleViews: roleResults.length,
    roleResults,
    reusedSchoolCaptures,
    journeysAdvanced: JOURNEYS.length,
    shopCodLocalDemoResetVerified: true,
    searchFilterKeyboard: "PASS",
    apiRequests,
    failures,
    screenshotCount: galleryFiles.length,
    screenshots: galleryFiles,
    outcome: failures.length === 0 && atlasResponsive.every((x) => x.pass) && roleResults.every((x) => x.pass) && apiRequests.length === 0 ? "PASS — local synthetic/browser scope only" : "FAIL",
  };
  fs.writeFileSync(path.join(evidenceDir, "browser-verification.json"), `${JSON.stringify(report, null, 2)}\n`);
  assert.equal(failures.length, 0, JSON.stringify(failures));
  assert.deepEqual(apiRequests, []);
  console.log(JSON.stringify({ outcome: report.outcome, roleViews: roleResults.length, atlasResponsive: atlasResponsive.length, journeysAdvanced: JOURNEYS.length, apiRequests: apiRequests.length, failures, screenshotCount: galleryFiles.length }, null, 2));
} finally {
  await browser.close();
}
