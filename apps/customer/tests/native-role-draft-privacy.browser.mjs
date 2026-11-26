// Run against a built Customer app with no live API calls:
// PLAYWRIGHT=/path/to/playwright/index.mjs CHROMIUM=/usr/bin/chromium \
//   SHOTS=/tmp/howdi-role-draft node apps/customer/tests/native-role-draft-privacy.browser.mjs
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

const server = !process.env.BASE_URL && await preview({
  root: fileURLToPath(new URL("..", import.meta.url)),
  ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}),
  preview: { host: "127.0.0.1", port: 0 },
});
const base = (process.env.BASE_URL || server.resolvedUrls.local[0]).replace(/\/$/, "");
const nativeRole = `${base}/?howdiTo=connect&auth=onboarding&step=role`;
const scopeKey = "howdi.onboarding.role-draft.v2";
const oldKey = "howdiOnboardingRole";
const founderIdentityHeading = "Your HOWDI Identity is Ready";
const people = {
  A: { id: 101, name: "Sample A", email: "sample-a@example.invalid", public_username: "sample.a", created_at: "2026-11-26T00:00:00Z" },
  B: { id: 202, name: "Sample B", email: "sample-b@example.invalid", public_username: "sample.b", created_at: "2026-11-26T00:00:00Z" },
};
const viewportHeights = { 390: 844, 768: 1024, 1280: 800, 1440: 900 };
const widths = (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number);

const role = page => page.locator('[data-howdi-onboarding="role"]');
const radio = (page, name) => role(page).getByRole("radio", { name, exact: true });
const details = page => role(page).getByRole("textbox");
const school = page => role(page).getByLabel("School, College or Institution", { exact: true });
const grade = page => role(page).getByLabel("Class, Grade or Field of Study", { exact: true });
const nextRole = page => role(page).getByRole("button", { name: "Continue", exact: true });

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function installApi(context) {
  const sessions = new Map();
  const logout = [];
  const writes = [];
  const kisanWrites = [];
  const personas = new Map();
  let issued = 0;
  let deferredWrite;
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return url.origin === base ? route.continue() : route.abort();
    const headers = {
      "access-control-allow-origin": base,
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
    const respond = (json, status = 200) => route.fulfill({ headers, status, json });
    const token = (request.headers().authorization || "").replace(/^Bearer /i, "");
    const person = sessions.get(token);
    switch (url.pathname) {
      case "/api/auth/email/verify-request":
        return respond({ status: "success", code_length: 4 });
      case "/api/auth/email/verify": {
        const { email, code, name } = request.postDataJSON();
        const account = Object.keys(people).find(key => people[key].email === email);
        if (!account || code !== "1234") return respond({ status: "error" }, 400);
        const nextToken = `fixture-${account}-${++issued}`;
        sessions.set(nextToken, account);
        return respond({ status: "success", token: nextToken, user: people[account], is_new_user: Boolean(name) });
      }
      case "/api/auth/logout":
        logout.push(person);
        sessions.delete(token);
        return respond({ status: "success" });
      case "/api/profile/me": {
        if (!person) return respond({ status: "error" }, 401);
        const { id, ...profile } = people[person];
        return respond({ status: "success", user: profile });
      }
      case "/api/customer/home-preferences":
        return respond({ status: "success", preferences: {} });
      case "/api/onboarding/state":
        return respond({ status: "success", state: { primary_persona: personas.get(person) || null, onboarding_state: "IN_PROGRESS" } });
      case "/api/kisan/profile":
        if (!person) return respond({ status: "error" }, 401);
        if (request.method() === "PUT") kisanWrites.push({ person, body: request.postDataJSON() });
        return respond({ status: "success", profile: {} });
      case "/api/onboarding/persona": {
        const body = request.postDataJSON();
        writes.push({ person, body });
        if (person) personas.set(person, body.persona);
        if (deferredWrite) {
          const pending = deferredWrite;
          deferredWrite = null;
          pending.started.resolve();
          await pending.release.promise;
          try {
            await respond({ status: "success", state: { primary_persona: body.persona } });
            pending.finished.resolve("response released");
          } catch {
            pending.finished.resolve("request canceled before response");
          }
          return;
        }
        return respond({ status: "success", state: { primary_persona: body.persona } });
      }
      default:
        return respond({ status: "error", code: "FIXTURE_ENDPOINT_UNAVAILABLE" }, 503);
    }
  });
  return {
    logout, writes, kisanWrites,
    delayNextPersona() {
      deferredWrite = { started: deferred(), release: deferred(), finished: deferred() };
      return deferredWrite;
    },
  };
}

async function emailAuth(page, key, { signup = false } = {}) {
  await page.goto(`${base}/auth/${signup ? "signup" : "login"}`);
  if (signup) await page.getByLabel("Full name").fill(people[key].name);
  await page.getByLabel("Email address").fill(people[key].email);
  await page.getByRole("button", { name: "Send email code" }).click();
  for (const [index, digit] of [..."1234"].entries()) {
    await page.getByRole("textbox", { name: `Digit ${index + 1}` }).fill(digit);
  }
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await page.waitForURL(signup ? "**/onboarding/pillars" : "**/home");
}

async function openNativeRole(page) {
  await page.goto(nativeRole);
  await role(page).waitFor();
  await role(page).locator('[role="radio"]:not([disabled])').first().waitFor();
  assert.equal(await role(page).getByRole("radiogroup", { name: "How will you use HOWDI?" }).getByRole("radio").count(), 6);
}

async function chooseStudent(page) {
  await radio(page, "Teacher / Student").click();
  await radio(page, "Student").click();
}

async function assertFreshRole(page) {
  assert.equal(await role(page).locator('[role="radio"][aria-checked="true"]').count(), 0);
  assert.equal(await nextRole(page).isDisabled(), true);
  assert.equal(await details(page).count(), 0);
}

async function saveLocalText(page, field, value) {
  const previous = await page.evaluate(key => sessionStorage.getItem(key), scopeKey);
  await field.fill(value);
  await page.waitForFunction(({ key, previous }) => {
    const current = sessionStorage.getItem(key);
    return current && current !== previous;
  }, { key: scopeKey, previous });
}

async function fit(page) {
  const widths = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    role: document.querySelector('[data-howdi-onboarding="role"]')?.scrollWidth || 0,
  }));
  assert.ok(widths.document <= widths.viewport + 1, "document has no horizontal overflow");
  assert.ok(widths.role <= widths.viewport + 1, "role form has no horizontal overflow");
  return widths;
}

async function runViewport(browser, width) {
  const height = viewportHeights[width] || 900;
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
  const api = await installApi(context);
  const pageErrors = [];
  const watch = page => {
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => pageErrors.push(error.message));
  };
  const page = await context.newPage();
  watch(page);
  const result = { width, height, checks: [] };
  const ok = name => result.checks.push(name);
  const snap = async name => {
    if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}.png`), animations: "disabled" });
  };
  let pending;
  try {
    await emailAuth(page, "A", { signup: true });
    await page.getByRole("heading", { name: "What brings you to HOWDI?" }).waitFor();
    assert.equal(await role(page).count(), 0);
    const pillar = page.locator(".hos-pillar-grid button").filter({ hasText: "Learn" });
    await pillar.click();
    assert.equal(await pillar.getAttribute("aria-pressed"), "true");
    await page.getByLabel("Public @username").fill(people.A.public_username);
    await page.getByRole("button", { name: /Continue to Ask HOWDI/ }).click();
    await page.waitForURL("**/onboarding/companion");
    await page.getByLabel("Your assistant name").fill("Sample companion");
    await page.getByRole("button", { name: /Create My HOWDI Identity/ }).click();
    await page.getByRole("heading", { name: founderIdentityHeading }).waitFor();
    assert.equal(await role(page).count(), 0);
    await snap("founder-identity");
    await page.getByRole("button", { name: /Open My HOWDI Home/ }).click();
    await page.waitForURL("**/home");
    assert.equal(api.writes.length, 0);
    ok("Founder signup, preferences, companion, Identity and Home");

    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ id: "business", detail1: "Owner unknown" })), oldKey);
    await openNativeRole(page);
    await assertFreshRole(page);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), oldKey), null);
    ok("unknown-owner legacy draft discarded");

    await radio(page, "Personal").focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await radio(page, "Business / Seller").getAttribute("aria-checked"), "true");
    assert.equal(await radio(page, "Business / Seller").evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("End");
    assert.equal(await radio(page, "Organisation").getAttribute("aria-checked"), "true");
    await page.keyboard.press("Home");
    assert.equal(await radio(page, "Personal").getAttribute("aria-checked"), "true");
    await radio(page, "Teacher / Student").click();
    assert.equal(await nextRole(page).isDisabled(), true);
    await radio(page, "Teacher").focus();
    await page.keyboard.press("Space");
    await role(page).getByLabel("Subject or Domain").fill("Teacher fixture");
    await radio(page, "Teacher").focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await radio(page, "Student").getAttribute("aria-checked"), "true");
    assert.equal(await grade(page).inputValue(), "");
    await role(page).getByText("School, College or Institution", { exact: true }).click();
    assert.equal(await school(page).evaluate(el => el === document.activeElement), true);
    ok("radio keyboard and associated text labels");

    await school(page).fill("Student fixture");
    await grade(page).fill("Student grade fixture");
    await radio(page, "Business / Seller").click();
    const sellerName = role(page).getByLabel("Store or Business Name", { exact: true });
    assert.equal(await sellerName.inputValue(), "");
    await sellerName.fill("Seller fixture");
    await radio(page, "Teacher / Student").click();
    assert.equal(await radio(page, "Student").getAttribute("aria-checked"), "false");
    assert.equal(await nextRole(page).isDisabled(), true);
    await radio(page, "Student").click();
    assert.equal(await school(page).inputValue(), "");
    assert.equal(await grade(page).inputValue(), "");
    ok("Student to Seller to Student clears incompatible fields and subrole");

    await saveLocalText(page, school(page), "Account A refresh sample");
    await saveLocalText(page, grade(page), "Account A grade sample");
    const saved = await page.evaluate(key => sessionStorage.getItem(key), scopeKey);
    assert.ok(!saved.includes("Account A"), "private text is not stored in plaintext");
    await page.reload();
    await school(page).waitFor();
    assert.equal(await radio(page, "Student").getAttribute("aria-checked"), "true");
    assert.equal(await school(page).inputValue(), "Account A refresh sample");
    assert.equal(await grade(page).inputValue(), "Account A grade sample");
    result.fit = await fit(page);
    await snap("same-session-restored");
    ok("same-session page refresh restores own draft");

    pending = api.delayNextPersona();
    await Promise.all([
      page.waitForRequest(request => request.url().endsWith("/api/onboarding/persona") && request.method() === "PUT"),
      nextRole(page).click(),
    ]);
    await pending.started.promise;
    assert.deepEqual(api.writes, [{ person: "A", body: { persona: "STUDENT", primary: true } }]);
    await page.evaluate(() => { window.__howdiRoleDraftFixtureDocument = true; });
    const secondTab = await context.newPage();
    watch(secondTab);
    await emailAuth(secondTab, "B");
    await role(page).waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.__howdiRoleDraftFixtureDocument), true);
    pending.release.resolve();
    result.delayedPersona = await pending.finished.promise;
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await role(page).count(), 0);
    assert.equal(await page.locator('[data-howdi-onboarding="area"]').count(), 0);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), scopeKey), null);
    assert.equal(api.writes.length, 1);
    await secondTab.close();
    await openNativeRole(page);
    await assertFreshRole(page);
    ok("another tab signs into B while A document remains mounted and late A response cannot advance or restore draft");

    await emailAuth(page, "A");
    await openNativeRole(page);
    await assertFreshRole(page);
    await chooseStudent(page);
    await saveLocalText(page, school(page), "Account A sign-out sample");
    await page.goto(`${base}/home`);
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith("/api/auth/logout")),
      page.getByRole("button", { name: "Sign out", exact: true }).click(),
    ]);
    await page.waitForURL("**/auth/login");
    assert.deepEqual(api.logout, ["A"]);
    await emailAuth(page, "B");
    await openNativeRole(page);
    await assertFreshRole(page);
    await chooseStudent(page);
    assert.equal(await school(page).inputValue(), "");
    assert.equal(await grade(page).inputValue(), "");
    await snap("after-account-change");
    await nextRole(page).click();
    await page.locator('[data-howdi-onboarding="area"]').waitFor();
    assert.deepEqual(api.writes.at(-1), { person: "B", body: { persona: "STUDENT", primary: true } });
    ok("A logs out, B signs in with empty draft and can submit their own selection");

    await openNativeRole(page);
    await radio(page, "Kisan / Farmer").click();
    await nextRole(page).click();
    const languages = page.locator('[data-howdi-onboarding="kisan-language"]');
    await languages.getByRole("radio", { name: "Telugu", exact: true }).check();
    await languages.getByRole("button", { name: "Continue", exact: true }).click();
    const area = page.locator('[data-howdi-onboarding="area"]');
    await area.waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("howdiOnboardingStep") || "null")?.step === "kisan-area");
    // The pre-correction client saved a generic 'area' step under this account.
    await page.evaluate(() => {
      const key = "howdiOnboardingStep";
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), step: "area" }));
    });
    await page.reload();
    await area.getByLabel("Your area (optional)").fill("Sample locality");
    await area.getByRole("button", { name: "Finish and continue" }).click();
    await area.waitFor({ state: "detached" });
    assert.deepEqual(api.kisanWrites, [
      { person: "B", body: { language_code: "te" } },
      { person: "B", body: { location_text: "Sample locality" } },
    ]);
    assert.equal(await page.getByTestId("native-role-workspace-ready").count(), 0, "Kisan must complete its existing language/location path without the generic ready layer");
    ok("Kisan resumes the previously owned Area step from the current server persona");

    await openNativeRole(page);
    await radio(page, "Organisation").click();
    await nextRole(page).click();
    await page.getByText("Organization discovery", { exact: true }).first().waitFor();
    assert.deepEqual(api.writes.at(-1), { person: "B", body: { persona: "ORGANISATION", primary: true } });
    assert.equal(await page.getByTestId("native-role-workspace-ready").count(), 0, "Organisation must continue to its existing registration/verification workflow");
    ok("Organisation reaches its existing registration destination");

    assert.deepEqual(pageErrors, []);
    return result;
  } finally {
    pending?.release.resolve();
    await context.close();
  }
}

let browser;
const results = [];
try {
  browser = await chromium.launch({
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
    args: ["--no-sandbox"],
  });
  for (const width of widths) {
    const result = await runViewport(browser, width);
    results.push(result);
    console.log(`PASS ${width}×${result.height}: ${result.checks.length} checks, ${result.delayedPersona}`);
  }
} finally {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  if (shots) await writeFile(path.join(shots, "browser-results.json"), `${JSON.stringify({ mode: "Mounted React with intercepted synthetic HTTP fixtures", results }, null, 2)}\n`);
}
