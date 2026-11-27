import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.env.FIXTURE_BASE || "http://127.0.0.1:48886";
const proofDir = process.env.PROOF_DIR;
if (proofDir) await mkdir(proofDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", headless: true });
let checks = 0;
const check = (name, value) => { assert.ok(value, name); checks += 1; console.log(`PASS ${name}`); };
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/tests/browser/worker-application-session/?theme=light`);
  await page.getByTestId("W09").waitFor();
  await page.evaluate(() => window.switchWorkerFixture("B"));
  await page.getByText("B City", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.locator('input[value="Account B Name"]').waitFor();
  await page.evaluate(() => window.releaseAccountA());
  await page.waitForTimeout(60);
  check("late Account A application response cannot replace Account B form/status", await page.locator('input[value="Account B Name"]').count() === 1 && !(await page.getByText("verified HOWDI worker").count()));
  const writes = await page.evaluate(() => window.workerFixture.calls.filter((call) => call.method !== "GET").map((call) => call.account));
  check("Account B profile remains mounted and only its current session performs writes", await page.locator('input[value="Account B Name"]').count() === 1 && writes.length === 1 && writes[0] === "B");

  await page.evaluate(() => window.switchWorkerFixture("expired"));
  await page.getByText("Your worker application is hidden until HOWDI confirms your current session.").waitFor();
  const beforeSignIn = await page.evaluate(() => window.workerFixture.calls.length);
  await page.getByRole("button", { name: "Sign in again" }).click();
  check("expired session hides application and offers reauthentication without another API request", beforeSignIn === await page.evaluate(() => window.workerFixture.calls.length) && await page.evaluate(() => window.workerFixture.loginRequests) === 1);

  await page.evaluate(() => window.switchWorkerFixture("C"));
  await page.getByRole("button", { name: "Try again" }).waitFor();
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText(/Your application is with HOWDI/).waitFor();
  check("server error exposes retry; submitted application remains pending and is not treated as approved", await page.getByRole("button", { name: /Continue/ }).isDisabled() && !(await page.getByRole("button", { name: "Open worker desk" }).count()));

  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    const metrics = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    check(`W09 has no horizontal overflow at ${width}px`, metrics.scroll <= metrics.client + 1);
    if (proofDir) await page.locator("[data-testid=W09]").screenshot({ path: path.join(proofDir, `worker-w09-${width}-light.png`) });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    const metrics = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    check(`W09 dark mode has no horizontal overflow at ${width}px`, metrics.scroll <= metrics.client + 1);
    if (proofDir) await page.locator("[data-testid=W09]").screenshot({ path: path.join(proofDir, `worker-w09-${width}-dark.png`) });
  }
  check("no uncaught browser errors", errors.length === 0);
  await page.close();
  console.log(`Worker application browser checks: ${checks} passed, 0 failed.`);
} finally { await browser.close(); }
