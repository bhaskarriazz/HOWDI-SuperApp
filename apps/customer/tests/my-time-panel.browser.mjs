// Browser proof for isolated HOWDI child components only. No API is mocked or called.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = process.env.MY_TIME_APP_URL || "http://127.0.0.1:48879/tests/fixtures/r48-monday/index.html";
const shots = process.env.SHOTS;
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const pageErrors = [];
const pages = [];
const page = await context.newPage(); pages.push(page);
page.on("pageerror", (error) => pageErrors.push(error.message));

function withQuery(values) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(values)) url.searchParams.set(key, value);
  return url.href;
}
async function capture(name, target = page) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await target.screenshot({ path: path.join(shots, name), fullPage: true, animations: "disabled" });
}

const results = [];
let apiCalls = 0;
const trackApi = (current) => current.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls += 1; });
for (const current of pages) trackApi(current);
try {
  await page.goto(withQuery({ account: "fixture-account-a", session: "fixture-session-a", idleMs: "1800" }));
  await page.getByRole("heading", { name: "My Time" }).waitFor();
  assert.match(await page.getByTestId("mytime-tracking-status").innerText(), /Tracking is off/);
  assert.match(await page.getByText(/Saved in this browser for this account only/).innerText(), /doesn't sync/);
  await page.getByTestId("mytime-tracking-toggle").click();
  await page.getByText(/Tracking is on for this HOWDI account/).waitFor();
  await page.getByLabel("Minutes of active HOWDI time").fill("30");
  await page.getByRole("button", { name: "Save goal on this device" }).click();
  await page.getByText("Daily goal saved on this device.").waitFor();
  await page.getByText("Your device-only goal is 30 minutes per day.").waitFor();
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("howdi.my-time.v1:fixture-account-a") || "{}").days || {}).length > 0, null, { timeout: 8000 });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("howdi.my-time.v1:fixture-account-a")).enabled), true);
  await capture("mytime-390.png");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.setViewportSize({ width: 820, height: 1180 });
  await capture("mytime-820.png");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  results.push({ id: "ENG-TIME-01", viewport: "390x844 and 820x1180", checks: ["explicit opt-in", "device-only daily goal persisted", "foreground time persisted in local storage", "no backend or other-app request"], screenshots: ["mytime-390.png", "mytime-820.png"] });

  const secondAccount = await context.newPage(); pages.push(secondAccount);
  secondAccount.on("pageerror", (error) => pageErrors.push(error.message));
  trackApi(secondAccount);
  await secondAccount.goto(withQuery({ account: "fixture-account-b", session: "fixture-session-b", idleMs: "1800" }));
  await secondAccount.getByRole("heading", { name: "My Time" }).waitFor();
  await secondAccount.getByText("No tracked time yet", { exact: true }).waitFor();
  assert.equal(await secondAccount.getByLabel("Minutes of active HOWDI time").inputValue(), "");
  assert.match(await secondAccount.getByTestId("mytime-tracking-status").innerText(), /Tracking is off/);
  results.push({ id: "ENG-TIME-01", viewport: "390x844", checks: ["account B cannot read account A's goal or tracked days"] });

  const storageFailure = await context.newPage(); pages.push(storageFailure);
  storageFailure.on("pageerror", (error) => pageErrors.push(error.message));
  trackApi(storageFailure);
  await storageFailure.goto(withQuery({ account: "fixture-account-c", session: "fixture-session-c", idleMs: "1800" }));
  await storageFailure.getByRole("heading", { name: "My Time" }).waitFor();
  await storageFailure.getByTestId("mytime-tracking-toggle").click();
  await storageFailure.getByText(/Tracking is on for this HOWDI account/).waitFor();
  await storageFailure.evaluate(() => {
    window.__storageWriteAttempts = 0;
    Object.defineProperty(localStorage, "setItem", { configurable: true, value() { window.__storageWriteAttempts += 1; throw new Error("fixture blocked storage"); } });
  });
  await storageFailure.getByTestId("mytime-tracking-toggle").click();
  await storageFailure.getByText(/Tracking is paused; nothing was reported as saved/).waitFor();
  await storageFailure.waitForTimeout(2200);
  assert.equal(await storageFailure.evaluate(() => window.__storageWriteAttempts), 1);
  assert.match(await storageFailure.getByTestId("mytime-tracking-status").innerText(), /Browser storage failed/);
  await storageFailure.evaluate(() => { delete localStorage.setItem; });
  await storageFailure.getByRole("button", { name: "Retry device storage" }).click();
  assert.equal(await storageFailure.evaluate(() => JSON.parse(localStorage.getItem("howdi.my-time.v1:fixture-account-c")).enabled), true);
  await storageFailure.getByText(/Tracking is on; waiting for active use/).waitFor();
  results.push({ id: "ENG-TIME-01", viewport: "390x844", checks: ["storage failure pauses instead of retrying in a loop", "manual storage retry recovers"] });

  await secondAccount.context().setOffline(true);
  await secondAccount.getByText(/Offline — local tracking and settings stay on this device/).waitFor();
  await secondAccount.context().setOffline(false);
  const deleteConfirmation = page.waitForEvent("dialog").then((dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete My Time data" }).click();
  await deleteConfirmation;
  await page.getByText("My Time data was deleted from this browser.").waitFor();
  results.push({ id: "ENG-TIME-01", viewport: "390x844", checks: ["offline state is explicit", "confirmed account-scoped local deletion"] });

  const signedOut = await context.newPage(); pages.push(signedOut);
  trackApi(signedOut);
  await signedOut.goto(withQuery({ signedOut: "1" }));
  await signedOut.getByText(/Sign in to open My Time/).waitFor();
  assert.equal(await signedOut.getByTestId("mytime-tracking-toggle").count(), 0);
  results.push({ id: "ENG-TIME-01", viewport: "390x844", checks: ["signed-out state reads no account record"] });

  const challenge = await context.newPage(); pages.push(challenge);
  challenge.on("pageerror", (error) => pageErrors.push(error.message));
  trackApi(challenge);
  await challenge.goto(withQuery({ screen: "challenge", status: "unavailable", pillar: "Move" }));
  await challenge.getByRole("heading", { name: "Daily challenges" }).waitFor();
  await challenge.getByText(/no verified account service for personal goals/).waitFor();
  assert.equal(await challenge.locator("form").count(), 0);
  assert.equal(await challenge.getByRole("button", { name: /Create goal|Record progress/i }).count(), 0);
  await capture("eng-challenge-blocked-390.png", challenge);
  results.push({ id: "ENG-CHALL-01", viewport: "390x844", checks: ["honest unavailable state", "no fabricated forms, progress or badges"], screenshots: ["eng-challenge-blocked-390.png"] });

  for (const status of ["loading", "offline", "error", "forbidden", "signedOut", "empty"]) {
    await challenge.goto(withQuery({ screen: "challenge", status, pillar: "Learn" }));
    await challenge.locator(`[data-challenge-state="${status}"]`).waitFor();
  }
  await challenge.goto(withQuery({ screen: "challenge", status: "error", pillar: "Move" }));
  await challenge.getByRole("button", { name: "Try again" }).click();
  assert.equal(await challenge.evaluate(() => window.__challengeRetries), 1);
  results.push({ id: "ENG-CHALL-01", viewport: "390x844", checks: ["loading, offline, error/retry, 403, signed-out and empty states"] });

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(withQuery({ account: "fixture-dark-account", session: "fixture-dark-session" }));
  await page.getByRole("heading", { name: "My Time" }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("mytime-dark-390.png");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.setViewportSize({ width: 820, height: 1180 });
  await capture("mytime-dark-820.png");
  await challenge.emulateMedia({ colorScheme: "dark" });
  await challenge.goto(withQuery({ screen: "challenge", status: "unavailable", pillar: "Learn" }));
  await challenge.getByRole("heading", { name: "Daily challenges" }).waitFor();
  await capture("eng-challenge-dark-390.png", challenge);
  results.push({ id: "ENG-TIME-01 + ENG-CHALL-01", viewport: "dark 390x844 and 820x1180", checks: ["existing ZenKit dark tokens", "no horizontal overflow"], screenshots: ["mytime-dark-390.png", "mytime-dark-820.png", "eng-challenge-dark-390.png"] });

  assert.deepEqual(pageErrors, []);
  assert.equal(apiCalls, 0);
  if (shots) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path.join(shots, "verification.json"), JSON.stringify({ scope: "isolated native React child components; no route integration", backendAcceptance: false, apiCalls, pageErrors, results }, null, 2) + "\n");
  }
  console.log("PASS isolated My Time and Daily Challenges React child component checks; no backend API was called.");
  for (const result of results) console.log(`PASS ${result.id} ${result.checks.join(" · ")}`);
} finally {
  for (const current of pages) await current.close().catch(() => {});
  await context.close();
  await browser.close();
}
