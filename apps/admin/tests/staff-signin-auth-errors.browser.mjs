// Focused Admin login/MFA response mapping fixture; all identities and responses are synthetic.
//   NODE_PATH=/path/to/repo/node_modules PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
//     AUTH_P0_EVIDENCE_DIR=/path/to/evidence node apps/admin/tests/staff-signin-auth-errors.browser.mjs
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
const tmp = await mkdtemp(path.join(tmpdir(), "howdi-admin-auth-fixture-"));
await mkdir(evidenceDir, { recursive: true });
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const { default: react } = await import(pathToFileURL(require.resolve("@vitejs/plugin-react")).href);
let playwright = process.env.PLAYWRIGHT_MODULE || "playwright";
if (path.isAbsolute(playwright)) playwright = pathToFileURL(playwright).href;
const { chromium } = await import(playwright);
const reactDir = path.dirname(require.resolve("react/package.json"));
const reactDomDir = path.dirname(require.resolve("react-dom/package.json"));

await writeFile(path.join(tmp, "index.html"), `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin auth synthetic fixture</title></head><body><div id="fixture-label">SYNTHETIC ADMIN AUTH FIXTURE</div><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
await writeFile(path.join(tmp, "fixture.jsx"), `
import React from 'react';
import {createRoot} from 'react-dom/client';
import SignIn from '${repo}/apps/admin/src/SignIn.jsx';
import '${repo}/apps/admin/src/styles.css';
const label=document.getElementById('fixture-label');
Object.assign(label.style,{position:'fixed',top:'3px',left:'50%',transform:'translateX(-50%)',boxSizing:'border-box',width:'max-content',maxWidth:'calc(100vw - 12px)',zIndex:'99999',padding:'3px 7px',borderRadius:'5px',background:'#5b21b6',color:'#fff',font:'10px/1.2 sans-serif',textAlign:'center',pointerEvents:'none',whiteSpace:'normal',overflowWrap:'anywhere'});
window.syntheticSignedIns=[];
const expired=new URLSearchParams(window.location.search).get('expired')==='true';
createRoot(document.getElementById('root')).render(<SignIn route={{path:'',params:{}}} expired={expired} onSignedIn={(token)=>window.syntheticSignedIns.push(token)}/>);
`);

const server = await createServer({ configFile: false, root: tmp, plugins: [react()], resolve: { alias: { react: reactDir, "react-dom": reactDomDir } }, server: { host: "127.0.0.1", port: 0, fs: { allow: [repo, tmp, reactDir, reactDomDir] } }, logLevel: "error" });
let browser;
const calls = [];
const allCalls = [];
const results = [];
const browserErrors = [];
const pageErrors = [];
const loginQueue = [];
const verifyQueue = [];
const confirmQueue = [];
let enrollCalls = [];
let confirmCalls = [];

function response(status, body = {}, label = `HTTP ${status}`) { return { status, body, label }; }
async function fulfill(route, queue, endpoint) {
  const spec = queue.shift() || response(500, { code: "UNEXPECTED_SYNTHETIC_REQUEST" }, "unexpected fixture request");
  const request = route.request();
  calls.push({ path: new URL(request.url()).pathname, method: request.method(), body: request.postDataJSON(), status: spec.network ? 0 : spec.status, label: spec.label });
  if (spec.network) return route.abort("failed");
  return route.fulfill({ status: spec.status, contentType: "application/json", body: JSON.stringify(spec.body) });
}
async function open(width, name, expired = false) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push({ name, text: message.text() }); });
  page.on("pageerror", (error) => pageErrors.push({ name, text: error.message }));
  page.setDefaultTimeout(5000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.route("**/api/admin/staff/login", (route) => fulfill(route, loginQueue, "login"));
  await page.route("**/api/admin/staff/mfa/verify", (route) => fulfill(route, verifyQueue, "verify"));
  await page.route("**/api/admin/staff/mfa/confirm", async (route) => {
    const spec = confirmQueue.shift() || response(500, { code: "UNEXPECTED_SYNTHETIC_REQUEST" }, "unexpected fixture request");
    const request = route.request();
    confirmCalls.push({ path: new URL(request.url()).pathname, method: request.method(), body: request.postDataJSON(), status: spec.status, label: spec.label });
    calls.push(confirmCalls.at(-1));
    return route.fulfill({ status: spec.status, contentType: "application/json", body: JSON.stringify(spec.body) });
  });
  await page.route("**/api/admin/staff/mfa/enroll", async (route) => {
    const body = route.request().postDataJSON();
    enrollCalls.push({ path: new URL(route.request().url()).pathname, body });
    calls.push({ path: new URL(route.request().url()).pathname, method: route.request().method(), body, status: 200, label: "synthetic MFA enrollment success" });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", secret_base32: "SYNTHETIC-ONLY-BASE32-SECRET", otpauth_uri: "otpauth://totp/Synthetic?secret=SYNTHETIC-ONLY-BASE32-SECRET" }) });
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${expired ? "?expired=true" : ""}`, { waitUntil: "networkidle" });
  await page.getByRole("form", { name: "STAFF SIGN-IN" }).waitFor();
  return { context, page };
}
async function setLabel(page, text) { await page.evaluate((value) => { document.getElementById("fixture-label").textContent = value; }, text); }
async function layout(page, width) {
  const result = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  assert.equal(result.viewport, width);
  assert.ok(result.document <= width && result.body <= width, `Admin auth horizontal overflow at ${width}px: ${JSON.stringify(result)}`);
  return result;
}
async function capture(page, name, width) {
  const metrics = await layout(page, width);
  const file = path.join(evidenceDir, `${name}-${width}-synthetic.png`);
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  results.push({ file, width, metrics });
  return file;
}
async function loginAttempt(page, spec, expected, width, shot, keyboardSubmit = false) {
  const prior = calls.length;
  loginQueue.push(spec);
  await page.getByLabel("Work email").fill("qa-staff@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("synthetic-only-password");
  const submit = page.getByRole("button", { name: "Continue", exact: true });
  if (keyboardSubmit) {
    await page.getByLabel("Work email").focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "si-p", "Tab moves from work email to password");
    await page.keyboard.press("Tab");
    assert.equal(await submit.evaluate((button) => button.matches(":focus-visible")), true, "keyboard focus on Continue is visible");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "si-p", "Shift+Tab returns focus to password");
    await page.keyboard.press("Enter");
  } else await submit.click();
  await page.getByRole("alert").getByText(expected, { exact: true }).waitFor();
  assert.equal(calls.length, prior + 1, "each Admin submit sends one request");
  assert.equal(await page.getByRole("form", { name: "STAFF SIGN-IN" }).count(), 1, "the failed request keeps the sign-in form visible");
  assert.equal(await page.getByRole("form", { name: "TWO-STEP VERIFICATION" }).count(), 0, "a failed login cannot impersonate an MFA success");
  assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "no failed response creates an Admin session");
  if (keyboardSubmit) assert.equal(await page.evaluate(() => document.activeElement.id), "si-p", "focus remains on the password field after keyboard submission and error");
  if (shot) {
    await setLabel(page, `SYNTHETIC RESPONSE · POST /api/admin/staff/login → ${spec.label}`);
    await capture(page, shot, width);
  }
  await page.waitForTimeout(150);
  assert.equal(calls.length, prior + 1, "Admin does not automatically repeat a failed request");
  results.push({ scenario: spec.label, width, requestCount: 1, displayed: expected, falseSuccess: false });
}
async function verifyAttempt(page, spec, expected, width, shot, keyboardSubmit = false) {
  const prior = calls.length;
  verifyQueue.push(spec);
  await page.getByLabel("6-digit code from your authenticator").fill("123456");
  const submit = page.getByRole("button", { name: "Verify", exact: true });
  if (keyboardSubmit) await page.keyboard.press("Enter");
  else await submit.click();
  await page.getByRole("alert").getByText(expected, { exact: true }).waitFor();
  assert.equal(calls.length, prior + 1, "each MFA submit sends one request");
  assert.equal(await page.getByRole("form", { name: "TWO-STEP VERIFICATION" }).count(), 1, "MFA failure leaves the required verification step visible");
  assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "MFA failure cannot create an Admin session");
  if (keyboardSubmit) assert.equal(await page.evaluate(() => document.activeElement.id), "mf-c", "focus remains on the authenticator field after keyboard submission and error");
  if (shot) {
    await setLabel(page, `SYNTHETIC RESPONSE · POST /api/admin/staff/mfa/verify → ${spec.label}`);
    await capture(page, shot, width);
  }
  await page.waitForTimeout(150);
  assert.equal(calls.length, prior + 1, "Admin does not automatically repeat a failed MFA request");
  results.push({ scenario: spec.label, width, requestCount: 1, displayed: expected, falseSuccess: false });
}

try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] });
  for (const width of [390, 768, 1280, 1440]) {
    calls.length = 0; enrollCalls = []; confirmCalls = [];
    const { context, page } = await open(width, `admin-auth-${width}`);
    const invalid = response(401, { status: "error", code: "STAFF_AUTH_FAILED", message: "Invalid credentials or code." }, "401 STAFF_AUTH_FAILED");
    await loginAttempt(page, invalid, "Those details didn't work.", width, "admin-login-invalid-401", true);
    await loginAttempt(page, response(403, { status: "error", code: "STAFF_ACCESS_DENIED", message: "This staff account cannot sign in." }, "403 STAFF_ACCESS_DENIED with server message"), "This staff account cannot sign in.", width);
    await loginAttempt(page, response(403, { status: "error", code: "STAFF_ACCESS_DENIED" }, "403 STAFF_ACCESS_DENIED without message"), "Admin access was denied. Contact a HOWDI administrator.", width, "admin-login-authorization-denied-403");
    await loginAttempt(page, response(429, { status: "error", code: "STAFF_RATE_LIMITED", message: "Too many sign-in attempts. Wait before trying again." }, "429 STAFF_RATE_LIMITED with server message"), "Too many sign-in attempts. Wait before trying again.", width);
    await loginAttempt(page, response(429, { status: "error", code: "STAFF_RATE_LIMITED" }, "429 STAFF_RATE_LIMITED without message"), "Too many attempts. Please wait before trying again.", width, "admin-login-rate-limited-429");
    await loginAttempt(page, { network: true, label: "network failure" }, "The server could not be reached.", width);
    await loginAttempt(page, response(503, { status: "error", code: "ADMIN_SERVICE_UNAVAILABLE" }, "503 ADMIN_SERVICE_UNAVAILABLE"), "The Admin service is temporarily unavailable. Try again shortly.", width, "admin-login-service-unavailable-503");
    await loginAttempt(page, response(503, { status: "error", code: "STAFF_KEY_MISMATCH", message: "Staff sign-in cannot read the configured authenticator. Contact the HOWDI security owner." }, "503 STAFF_KEY_MISMATCH with server message"), "Staff sign-in cannot read the configured authenticator. Contact the HOWDI security owner.", width, "admin-login-key-service-unavailable-503");
    await loginAttempt(page, response(200, { status: "success", token: "SYNTHETIC-LOGIN-BYPASS-ONLY" }, "200 unexpected token before MFA"), "Unexpected response.", width);

    const mfaResponse = response(200, { status: "mfa_required", step: "verify", pending_token: "SYNTHETIC-PENDING-ONLY" }, "200 mfa_required");
    loginQueue.push(mfaResponse);
    const beforeMfaLogin = calls.length;
    await page.getByLabel("Work email").fill("qa-staff@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-only-password");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("form", { name: "TWO-STEP VERIFICATION" }).waitFor();
    assert.equal(calls.length, beforeMfaLogin + 1, "MFA-required login made one request");
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "MFA requirement is not treated as an authenticated session");
    await setLabel(page, "SYNTHETIC RESPONSE · POST /api/admin/staff/login → 200 status=mfa_required");
    await capture(page, "admin-mfa-required", width);
    results.push({ scenario: "200 mfa_required", width, requestCount: 1, displayed: "TWO-STEP VERIFICATION", falseSuccess: false });

    const invalidMfa = response(401, { status: "error", code: "STAFF_AUTH_FAILED", message: "Invalid credentials or code." }, "401 STAFF_AUTH_FAILED on MFA");
    await verifyAttempt(page, invalidMfa, "That code didn't work.", width, "admin-mfa-invalid-401", true);
    await verifyAttempt(page, response(403, { status: "error", code: "STAFF_AUTHZ_DENIED" }, "403 STAFF_AUTHZ_DENIED without message"), "Admin access was denied. Contact a HOWDI administrator.", width, "admin-mfa-authorization-denied-403");
    await verifyAttempt(page, response(429, { status: "error", code: "STAFF_RATE_LIMITED" }, "429 STAFF_RATE_LIMITED on MFA"), "Too many attempts. Please wait before trying again.", width, "admin-mfa-rate-limited-429");
    await verifyAttempt(page, { network: true, label: "network failure on MFA" }, "The server could not be reached.", width);
    await verifyAttempt(page, response(503, { status: "error", code: "ADMIN_SERVICE_UNAVAILABLE" }, "503 ADMIN_SERVICE_UNAVAILABLE on MFA"), "The Admin service is temporarily unavailable. Try again shortly.", width, "admin-mfa-service-unavailable-503");

    await page.getByRole("button", { name: "Use a recovery code", exact: true }).click();
    await page.getByLabel("Recovery code").waitFor();
    await setLabel(page, "SYNTHETIC SCREEN · MFA recovery-code entry (no real recovery code)");
    await capture(page, "admin-mfa-recovery-code", width);
    await page.getByLabel("Recovery code").fill("SYNTHETIC-RECOVERY-CODE-ONLY");
    verifyQueue.push(response(200, { status: "mfa_required", step: "enroll", pending_token: "SYNTHETIC-REENROLL-ONLY" }, "200 recovery accepted; mfa_required enroll"));
    const beforeRecovery = calls.length;
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await page.getByText("SET UP AN AUTHENTICATOR", { exact: true }).waitFor();
    assert.equal(calls.length, beforeRecovery + 2, "recovery made exactly one verification request and one server-directed enrollment request");
    assert.deepEqual(enrollCalls, [{ path: "/api/admin/staff/mfa/enroll", body: { pending_token: "SYNTHETIC-REENROLL-ONLY" } }], "recovery follows the server's MFA re-enrollment step");
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "recovery requires authenticator enrollment before sign-in");
    await setLabel(page, "SYNTHETIC RESPONSE · recovery → 200 mfa_required step=enroll; enroll response contains synthetic secret only");
    await capture(page, "admin-mfa-reenrollment", width);
    results.push({ scenario: "recovery requires re-enrollment", width, requestCount: 2, displayed: "SET UP AN AUTHENTICATOR", falseSuccess: false });
    assert.ok(calls.filter((call) => call.path === "/api/admin/staff/login").every((call) => call.body.email === "qa-staff@example.invalid" && call.body.password === "synthetic-only-password"), "only synthetic .invalid credentials were sent");
    allCalls.push(...calls);
    await context.close();
  }

  // A verified authenticator is the only ordinary login response allowed to establish the UI session.
  {
    calls.length = 0; enrollCalls = []; confirmCalls = [];
    const { context, page } = await open(390, "admin-mfa-verified-success");
    loginQueue.push(response(200, { status: "mfa_required", step: "verify", pending_token: "SYNTHETIC-VALID-PENDING" }, "200 mfa_required before valid code"));
    await page.getByLabel("Work email").fill("qa-staff@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-only-password");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("form", { name: "TWO-STEP VERIFICATION" }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "password success alone never establishes the UI session");
    verifyQueue.push(response(200, { status: "success", token: "SYNTHETIC-VERIFIED-SESSION-ONLY" }, "200 success after MFA"));
    await page.getByLabel("6-digit code from your authenticator").fill("654321");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await page.waitForFunction(() => window.syntheticSignedIns.length === 1);
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), ["SYNTHETIC-VERIFIED-SESSION-ONLY"], "session callback occurs only after the server-confirmed MFA response");
    assert.equal(calls.filter((call) => call.path === "/api/admin/staff/mfa/verify").length, 1, "MFA success uses one request without retry");
    results.push({ scenario: "server-confirmed MFA success establishes one synthetic UI session", width: 390, requestCount: 1, falseSuccess: false });
    await context.close();
  }

  // First-time enrollment requires a server-confirmed code and explicit recovery-code acknowledgement.
  {
    calls.length = 0; enrollCalls = []; confirmCalls = [];
    const { context, page } = await open(390, "admin-mfa-first-enrollment");
    loginQueue.push(response(200, { status: "mfa_required", step: "enroll", pending_token: "SYNTHETIC-ENROLL-PENDING" }, "200 mfa_required enrollment"));
    await page.getByLabel("Work email").fill("qa-staff@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-only-password");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByText("SET UP AN AUTHENTICATOR", { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "enrollment setup alone does not create a UI session");
    await setLabel(page, "SYNTHETIC RESPONSE · POST /api/admin/staff/mfa/enroll → synthetic authenticator setup");
    await capture(page, "admin-mfa-enrollment", 390);
    confirmQueue.push(response(200, { status: "success", token: "SYNTHETIC-ENROLLED-SESSION-ONLY", recovery_codes: ["SYNTHETIC-RECOVERY-ONE", "SYNTHETIC-RECOVERY-TWO"] }, "200 success after enrollment confirmation"));
    await page.getByLabel("6-digit code").fill("654321");
    await page.getByRole("button", { name: "Confirm and sign in", exact: true }).click();
    await page.getByText("SAVE YOUR RECOVERY CODES", { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), [], "enrollment token is held until recovery-code acknowledgement");
    await setLabel(page, "SYNTHETIC RESPONSE · 200 enrollment confirmed; recovery-code acknowledgement required");
    await capture(page, "admin-mfa-save-recovery-codes", 390);
    await page.getByRole("button", { name: "I've saved them — continue", exact: true }).click();
    await page.waitForFunction(() => window.syntheticSignedIns.length === 1);
    assert.deepEqual(await page.evaluate(() => window.syntheticSignedIns), ["SYNTHETIC-ENROLLED-SESSION-ONLY"], "the verified enrollment session is returned after explicit acknowledgement");
    assert.equal(confirmCalls.length, 1, "MFA enrollment confirmation made one request");
    results.push({ scenario: "enrollment confirmation and recovery-code acknowledgement", width: 390, requestCount: 1, falseSuccess: false });
    await context.close();
  }

  // Expiry copy is distinct from invalid credentials and stays keyboard-readable.
  {
    const { context, page } = await open(390, "admin-expired-session", true);
    await page.getByRole("status").getByText("Your session ended. Sign in again.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("alert").count(), 0, "expired-session status is not presented as a bad-password alert");
    await setLabel(page, "SYNTHETIC SCREEN · expired staff session; no credentials or live session");
    await capture(page, "admin-expired-session", 390);
    results.push({ scenario: "expired session gives separate recovery status", width: 390, falseSuccess: false });
    await context.close();
  }

  assert.deepEqual(pageErrors, [], "Admin browser has no uncaught page exceptions");
  const expectedResourceFailures = browserErrors.filter((entry) => /Failed to load resource: the server responded with a status of \d+/.test(entry.text) || /Failed to load resource: net::ERR_FAILED/.test(entry.text));
  const unexpectedConsoleErrors = browserErrors.filter((entry) => !expectedResourceFailures.includes(entry));
  assert.equal(expectedResourceFailures.length, 52, "only the 52 deliberate synthetic HTTP/network failures log resource events");
  assert.deepEqual(unexpectedConsoleErrors, [], "no unexpected browser console errors");
  const requestSummary = allCalls.map(({ body, ...request }) => ({ ...request, bodyFields: Object.keys(body || {}).sort() }));
  await writeFile(path.join(evidenceDir, "admin-auth-p0-results.json"), JSON.stringify({ label: "synthetic frontend fixture only", baseSha: "5300cf75a7a7633fc4606bdbc1039577d7806668", browserConsoleErrors: browserErrors, expectedSyntheticFailureConsoleEvents: expectedResourceFailures.length, unexpectedConsoleErrors, pageErrors, requests: requestSummary, results }, null, 2));
  const screenshotCount = results.filter((result) => result.file).length;
  const scenarioCount = results.length - screenshotCount;
  console.log(`PASS Admin sign-in/MFA error mapping, recovery and no-false-success at 390/768/1280/1440px; ${screenshotCount} screenshots; ${scenarioCount} scenario assertions; ${expectedResourceFailures.length} expected synthetic HTTP/network console events; ${unexpectedConsoleErrors.length} unexpected console errors; ${pageErrors.length} page exceptions.`);
} finally {
  await browser?.close();
  await server.close();
}
