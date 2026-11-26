// Synthetic mounted-React permission/settings checks. Requires Vite dev server
// from apps/customer and Chromium; this does not contact Firebase or HOWDI auth.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const playwrightPath = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(path.isAbsolute(playwrightPath) ? pathToFileURL(playwrightPath).href : playwrightPath);
const base = process.env.HOWDI_TEST_BASE_URL || "http://127.0.0.1:5173";
const out = process.env.HOWDI_EVIDENCE_DIR || "/workspace/work/howdi-firebase-auth-fcm-20261126/evidence/browser";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] });
const results = [];
try {
  for (const width of [390, 768, 1440]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 960 }, colorScheme: theme, serviceWorkers: "allow" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${base}/?howdiTo=home&zen-more=1#zen=XA01`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "Notifications" }).waitFor({ timeout: 15000 });
      await page.getByText("Push notifications", { exact: true }).waitFor();
      const switchControl = page.getByRole("switch", { name: "Push notifications" });
      assert.equal(await switchControl.count(), 1, `one push setting at ${width}px ${theme}`);
      const permission = await page.evaluate(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission);
      const switchDisabled = await switchControl.isDisabled();
      if (permission === "denied" || permission === "unsupported") assert.equal(switchDisabled, true, `push is disabled for ${permission} permission`);
      const tokenStored = await page.evaluate(() => Boolean(localStorage.getItem("howdiFcmToken")));
      assert.equal(tokenStored, false, "synthetic browser did not persist an FCM token");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(overflow, false, `no horizontal overflow at ${width}px ${theme}`);
      assert.deepEqual(errors, [], `no React runtime errors at ${width}px ${theme}`);
      await page.screenshot({ path: path.join(out, `xa01-${width}-${theme}.png`), fullPage: true });
      results.push({ width, theme, permission, switchCount: 1, switchDisabled, tokenStored, overflow, pageErrors: errors.length, serviceWorkers: await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((registration) => registration.active?.scriptURL || "")) });
      await context.close();
    }
  }
  const workerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "allow" });
  const workerPage = await workerContext.newPage();
  await workerPage.goto(`${base}/?howdiTo=home&zen-more=1#zen=XA01`, { waitUntil: "networkidle" });
  const workerState = await workerPage.evaluate(async () => {
    const reg = await navigator.serviceWorker.register("/howdi-fcm-sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const target = reg.active || reg.waiting || reg.installing;
    const send = (enabled, accountScope) => new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => reject(new Error("worker state ack timeout")), 3000);
      channel.port1.onmessage = (event) => { clearTimeout(timer); resolve(event.data); };
      target.postMessage({ type: "HOWDI_PUSH_STATE", enabled, accountScope }, [channel.port2]);
    });
    const read = async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open("howdi-web-push", 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const value = await new Promise((resolve, reject) => { const request = db.transaction("state", "readonly").objectStore("state").get("active"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      db.close(); return value;
    };
    const enabledAck = await send(true, "synthetic-account-A"); const enabledState = await read();
    const offAck = await send(false, ""); const offState = await read();
    await reg.unregister();
    return { worker: reg.active?.scriptURL || "/howdi-fcm-sw.js", enabledAck, enabledState, offAck, offState };
  });
  assert.equal(workerState.enabledAck.ok, true);
  assert.deepEqual(workerState.enabledState, { enabled: true, accountScope: "synthetic-account-A" });
  assert.equal(workerState.offAck.ok, true);
  assert.deepEqual(workerState.offState, { enabled: false, accountScope: "" });
  results.push({ serviceWorkerStateHandshake: "pass", notificationsSent: false, workerState });
  await workerContext.close();

  const grantedContext = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["notifications"] });
  const grantedPage = await grantedContext.newPage();
  await grantedPage.goto(`${base}/?howdiTo=home&zen-more=1#zen=X10`, { waitUntil: "networkidle" });
  await grantedPage.getByRole("heading", { name: "Permissions" }).waitFor();
  assert.equal(await grantedPage.evaluate(() => Notification.permission), "granted");
  await grantedPage.getByRole("button", { name: "Enable notifications" }).click();
  await grantedPage.getByText("Firebase Web Push is not configured for this build.", { exact: false }).waitFor();
  const retryButton = grantedPage.getByRole("button", { name: "Retry setup" });
  assert.equal(await retryButton.isEnabled(), true, "granted permission can retry setup after configuration is added");
  await retryButton.click();
  await grantedPage.getByText("Firebase Web Push is not configured for this build.", { exact: false }).waitFor();
  assert.equal(await grantedPage.evaluate(() => Boolean(localStorage.getItem("howdiFcmToken"))), false);
  await grantedPage.screenshot({ path: path.join(out, "x10-390-granted-unconfigured.png"), fullPage: true });
  results.push({ permissionGranted: true, firebaseConfigured: false, errorIsHonest: true, retryEnabled: await retryButton.isEnabled(), tokenStored: false });
  await grantedContext.close();
} finally { await browser.close(); }
await fs.writeFile(path.join(out, "verification.json"), `${JSON.stringify({ mode: "synthetic-mounted-react", realFirebase: false, realAuthenticatedBackend: false, results }, null, 2)}\n`);
console.log(JSON.stringify({ pass: results.length, fail: 0, evidence: out }, null, 2));
