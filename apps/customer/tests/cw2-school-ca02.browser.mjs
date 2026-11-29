// Mounted CA02 regressions: synthetic API responses only; no database or authenticated acceptance.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || "/workspace/work/runtime/node_modules/playwright/index.mjs"));
const base = process.env.SCHOOL_CA02_FIXTURE_URL || "http://127.0.0.1:5443/tests/fixtures/cw2-school-ca02.html";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];

async function run(name, handler, check, screen = "CA02") {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let todayCalls = 0;
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/v8/org/spaces") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ spaces: [{ code: "SCH-SYNTHETIC", name: "Synthetic School", kind: "school" }] }) });
      return;
    }
    if (pathname === "/api/v8/school/me/today") {
      todayCalls += 1;
      const response = await handler(todayCalls);
      await route.fulfill({ status: response.status, contentType: "application/json", body: JSON.stringify(response.body) });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "NOT_FOUND" }) });
  });
  try {
    const target = new URL(base);
    if (screen !== "CA02") target.searchParams.set("screen", screen);
    await page.goto(target.toString());
    await check(page, () => todayCalls);
    assert.deepEqual(errors, []);
    results.push({ name, status: "PASS", todayCalls });
  } finally {
    await page.close();
  }
}

try {
  await run("server failure shows retry and recovers to actual component content", (calls) => calls === 1
    ? { status: 500, body: { message: "Temporary service failure" } }
    : { status: 200, body: { notes: [{ code: "NOTE-1", title: "Fractions", subject_name: "Mathematics", body: "Compare two fractions." }] } },
  async (page, getCalls) => {
    await page.getByRole("button", { name: "Try again", exact: true }).waitFor();
    assert.equal(await page.getByText("This is the student view", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByText("Fractions", { exact: true }).waitFor();
    assert.equal(getCalls(), 2);
  });

  await run("role denial remains an honest student-view state", () => ({ status: 403, body: { code: "NOT_ALLOWED" } }),
  async (page, getCalls) => {
    await page.getByText("This is the student view", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(getCalls(), 1);
  });

  await run("not-found student route remains an honest student-view state", () => ({ status: 404, body: { code: "NOT_FOUND" } }),
  async (page, getCalls) => {
    await page.getByText("This is the student view", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(getCalls(), 1);
  });

  await run("expired session routes through sign-in instead of retrying an unauthorized read", () => ({ status: 401, body: { code: "SESSION_EXPIRED" } }),
  async (page, getCalls) => {
    await page.getByText("Your session has expired", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__signInRequests), 1);
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(getCalls(), 1);
  });

  await run("permission denial is distinct from network/server failure and is not retried", () => ({ status: 403, body: { code: "FORBIDDEN" } }),
  async (page, getCalls) => {
    await page.getByText("You don’t have access to exam notes", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(getCalls(), 1);
  });

  await run("CA08 expired session routes to sign-in without retry", () => ({ status: 401, body: { code: "SESSION_EXPIRED" } }),
  async (page, getCalls) => {
    await page.getByText("Your session has expired", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__signInRequests), 1);
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(getCalls(), 1);
  }, "CA08");

  await run("CA08 permission denial is not shown as data absence or retried", () => ({ status: 403, body: { code: "FORBIDDEN" } }),
  async (page, getCalls) => {
    await page.getByText("You don’t have access to the student dashboard", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(getCalls(), 1);
  }, "CA08");
} finally {
  await browser.close();
}

console.log(JSON.stringify({ fixture: "mounted CA02 with synthetic School API responses", passed: results.length, failed: 0, results }, null, 2));
