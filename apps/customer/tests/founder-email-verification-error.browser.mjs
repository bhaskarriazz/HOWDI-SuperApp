// Focused Founder email verification failure/retry fixture; no live auth service is used.
//   NODE_PATH=/path/to/repo/node_modules PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
//     AUTH_P0_EVIDENCE_DIR=/path/to/evidence node apps/customer/tests/founder-email-verification-error.browser.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer as createNetServer } from "node:net";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const repo = fileURLToPath(new URL("../../../", import.meta.url)).replaceAll("\\", "/");
const evidenceDir = process.env.AUTH_P0_EVIDENCE_DIR || "/workspace/work/howdi-p0-evidence-5300cf75";
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-email-auth-fixture-"));
await mkdir(evidenceDir, { recursive: true });
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

async function freePort() {
  const server = createNetServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => error ? reject(error) : resolve()));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Founder auth synthetic fixture</title></head><body><div id="fixture-label">SYNTHETIC AUTH API FIXTURE</div><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import FounderOnboardingHome from '${repo}/apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx';
import '${repo}/apps/customer/src/v8/founder-flow/FounderOnboardingHome.css';
import '${repo}/apps/customer/src/v8/founder-flow/founder-auth-screen.css';
import '${repo}/apps/customer/src/v8/founder-flow/founder-onboarding-steps.css';
const label=document.getElementById('fixture-label');
Object.assign(label.style,{position:'fixed',top:'3px',left:'50%',transform:'translateX(-50%)',boxSizing:'border-box',width:'max-content',maxWidth:'calc(100vw - 12px)',zIndex:'99999',padding:'3px 7px',borderRadius:'5px',background:'#5b21b6',color:'#fff',font:'10px/1.2 sans-serif',textAlign:'center',pointerEvents:'none',whiteSpace:'normal',overflowWrap:'anywhere'});
window.history.replaceState({},'', '/auth/login');
createRoot(document.getElementById('root')).render(<FounderOnboardingHome onOpenNative={(name)=>{window.syntheticNavigation=name;}}/>);
`);

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const server = await createServer({
  configFile: false,
  root: tmp,
  plugins: [react()],
  define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify(origin) },
  resolve: { alias: { react: reactDir, "react-dom": reactDomDir } },
  server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [repo, tmp, reactDir, reactDomDir] } },
  logLevel: "error",
});
let browser;
const results = [];
const browserErrors = [];
const pageErrors = [];

async function open(width, name) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push({ name, text: message.text() }); });
  page.on("pageerror", (error) => pageErrors.push({ name, text: error.message }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.goto(origin, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Welcome back to HOWDI", exact: true }).waitFor();
  return { context, page };
}

async function label(page, text) { await page.evaluate((value) => { document.getElementById("fixture-label").textContent = value; }, text); }
async function layout(page, width) {
  const result = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  assert.equal(result.viewport, width);
  assert.ok(result.document <= width && result.body <= width, `Customer auth horizontal overflow at ${width}px: ${JSON.stringify(result)}`);
  return result;
}
async function capture(page, name, width) {
  const metrics = await layout(page, width);
  const file = path.join(evidenceDir, `${name}-${width}-synthetic.png`);
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  results.push({ file, width, metrics });
  return file;
}
function jsonResponse(route, body, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] });
  for (const width of [390, 768, 1280, 1440]) {
    // Initial email-code request fails with the exact durable-store 503. Capture loading and recovery.
    {
      const name = `customer-email-storage-unavailable-${width}`;
      const { context, page } = await open(width, name);
      const calls = [];
      let releaseFirst;
      let startedFirst;
      const firstStarted = new Promise((resolve) => { startedFirst = resolve; });
      const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
      await page.route("**/api/auth/email/verify-request", async (route) => {
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type" } });
        calls.push({ method: route.request().method(), body: route.request().postDataJSON() });
        if (calls.length === 1) { startedFirst(); await firstGate; }
        return jsonResponse(route, { status: "error", code: "STORAGE_UNAVAILABLE", message: "Durable verification token storage is not initialized. Please try again later." }, 503);
      });
      await label(page, "SYNTHETIC RESPONSE · POST /api/auth/email/verify-request → 503 STORAGE_UNAVAILABLE");
      await page.getByLabel("Email address").fill("founder@example.invalid");
      const send = page.getByRole("button", { name: "Send email code", exact: true });
      await send.click();
      await firstStarted;
      await page.waitForFunction(() => document.querySelector(".hfa-primary")?.disabled && document.querySelector(".hfa-primary")?.textContent.includes("Sending code"));
      assert.equal(calls.length, 1, "one request is active while loading");
      await capture(page, "customer-email-request-loading", width);
      releaseFirst();
      await page.getByRole("alert").getByText("Durable verification token storage is not initialized. Please try again later.", { exact: true }).waitFor();
      assert.equal(await page.getByRole("group", { name: "Four-digit email code" }).count(), 0, "a 503 does not show the code-entry challenge");
      assert.equal(await page.evaluate(() => localStorage.getItem("howdiSessionToken")), null, "no false session is saved");
      assert.equal(await page.evaluate(() => localStorage.getItem("howdiUser")), null, "no false user is saved");
      await label(page, "SYNTHETIC RESPONSE · HTTP 503 STORAGE_UNAVAILABLE (no OTP issued)");
      await capture(page, "customer-email-storage-503", width);
      await page.waitForTimeout(250);
      assert.equal(calls.length, 1, "the failed request is not retried automatically");
      assert.equal(await send.isEnabled(), true, "manual retry is available after loading ends");
      await send.click();
      await page.getByRole("alert").getByText("Durable verification token storage is not initialized. Please try again later.", { exact: true }).waitFor();
      assert.equal(calls.length, 2, "one explicit retry produces exactly one additional OTP request");
      assert.equal(await page.getByRole("group", { name: "Four-digit email code" }).count(), 0);
      results.push({ scenario: "initial 503 and explicit retry", width, calls: calls.length, status: 503, code: "STORAGE_UNAVAILABLE", falseSuccess: false });
      await context.close();
    }

    // Existing challenge survives a failed resend; retry remains manual and begins a new cooldown only on success.
    {
      const name = `customer-email-resend-${width}`;
      const { context, page } = await open(width, name);
      const calls = [];
      await page.route("**/api/auth/email/verify-request", async (route) => {
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type" } });
        calls.push({ method: route.request().method(), body: route.request().postDataJSON() });
        if (calls.length === 1) return jsonResponse(route, { status: "success", code_length: 4, resend_after_seconds: 1 });
        if (calls.length === 2) return jsonResponse(route, { status: "error", code: "STORAGE_UNAVAILABLE", message: "Durable verification token storage is not initialized. Please try again later." }, 503);
        return jsonResponse(route, { status: "success", code_length: 4, resend_after_seconds: 30 });
      });
      await page.getByLabel("Email address").fill("founder@example.invalid");
      await page.getByRole("button", { name: "Send email code", exact: true }).click();
      await page.getByRole("group", { name: "Four-digit email code" }).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "Resend code" && !button.disabled));
      const resend = page.getByRole("button", { name: "Resend code", exact: true });
      await resend.click();
      await page.getByRole("alert").getByText("Durable verification token storage is not initialized. Please try again later.", { exact: true }).waitFor();
      assert.equal(await page.getByRole("group", { name: "Four-digit email code" }).count(), 1, "the existing challenge remains visible after a failed resend");
      assert.equal(calls.length, 2, "resend failure made exactly one request");
      await label(page, "SYNTHETIC RESPONSE · RESEND → 503 STORAGE_UNAVAILABLE (challenge retained)");
      await capture(page, "customer-email-resend-storage-503", width);
      await page.waitForTimeout(250);
      assert.equal(calls.length, 2, "a failed resend is not automatically repeated");
      assert.equal(await resend.isEnabled(), true, "manual resend retry remains available");
      await resend.click();
      const coolingResend = page.getByRole("button", { name: "Resend in 30s", exact: false });
      await coolingResend.waitFor();
      assert.equal(calls.length, 3, "one explicit resend retry made one request");
      assert.equal(await coolingResend.isDisabled(), true, "a successful resend starts the server-provided cooldown");
      assert.equal((await page.getByRole("group", { name: "Four-digit email code" }).count()), 1);
      results.push({ scenario: "resend 503 and explicit retry", width, calls: calls.length, statuses: [200, 503, 200], falseSuccess: false });
      await context.close();
    }
  }
  assert.deepEqual(pageErrors, [], "customer browser has no uncaught page exceptions");
  const expected503ConsoleEvents = browserErrors.filter((entry) => /Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)/.test(entry.text));
  const unexpectedConsoleErrors = browserErrors.filter((entry) => !expected503ConsoleEvents.includes(entry));
  assert.equal(expected503ConsoleEvents.length, 12, "only the 12 deliberately returned synthetic 503s log resource failures");
  assert.deepEqual(unexpectedConsoleErrors, [], "no unexpected browser console errors");
  await writeFile(path.join(evidenceDir, "customer-auth-p0-results.json"), JSON.stringify({ label: "synthetic frontend fixture only", baseSha: "5300cf75a7a7633fc4606bdbc1039577d7806668", browserConsoleErrors: browserErrors, expectedSynthetic503ConsoleEvents: expected503ConsoleEvents.length, unexpectedConsoleErrors, pageErrors, results }, null, 2));
  const screenshotCount = results.filter((result) => result.file).length;
  const scenarioCount = results.length - screenshotCount;
  console.log(`PASS Customer email verification failure/retry/resend at 390/768/1280/1440px; ${screenshotCount} screenshots; ${scenarioCount} scenario assertions; ${expected503ConsoleEvents.length} expected synthetic-503 console events; ${unexpectedConsoleErrors.length} unexpected console errors; ${pageErrors.length} page exceptions.`);
} finally {
  await browser?.close();
  await server.close();
}
