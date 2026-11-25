// R4.8 SchoolMore on the Customer app and real HTTP/PG, with disposable fixtures.
// Run against the Vite app and backend/server.js, bound to loopback preview URLs.
// Requires DATABASE_URL, HOWDI_ORG_DATABASE_URL, HOWDI_ORG_ACTIVE_KINDS=school,
// MONEY_DISABLED=true, and SCHOOL_BROWSER_DB=howdi_r48_school_disposable_preview.
// Report paths and Playwright executable may be selected with SHOTS/PLAYWRIGHT/CHROMIUM.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const api = new URL(process.env.SCHOOL_API_URL || "http://127.0.0.1:48876");
const app = new URL(process.env.SCHOOL_APP_URL || "http://127.0.0.1:48877");
const organizer = new URL(process.env.HOWDI_ORG_DATABASE_URL);
const main = new URL(process.env.DATABASE_URL);
const dbName = "howdi_r48_school_disposable_preview";
for (const endpoint of [app, api, organizer, main]) assert.equal(endpoint.hostname, "127.0.0.1");
for (const endpoint of [organizer, main]) assert.equal(endpoint.pathname, "/" + dbName);
assert.equal(process.env.SCHOOL_BROWSER_DB, dbName);
assert.equal(process.env.HOWDI_ORG_ACTIVE_KINDS, "school");
assert.equal(process.env.MONEY_DISABLED, "true");
assert.notEqual(process.env.NODE_ENV, "production");

const backend = new URL("../../../backend/", import.meta.url);
const requireBackend = createRequire(new URL("server.js", backend));
const { Pool } = requireBackend("pg");
const { provisionSchool } = requireBackend("./scripts/school-provision.cjs");
const { createOrgDb } = requireBackend("./org/org-db.cjs");
const { addMembership, resolveSpace, setMembershipStatus } = requireBackend("./org/org-tenants.cjs");
const mainPool = new Pool({ connectionString: main.href, max: 2 });
const orgPool = new Pool({ connectionString: organizer.href, max: 2 });

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const features = [];
const onlyFeatures = process.env.ONLY ? new Set(process.env.ONLY.split(",").map((x) => x.trim())) : null;
const runFeature = (id) => !onlyFeatures || onlyFeatures.has(id);
const shots = process.env.SHOTS;
const pageErrors = [];
const suffix = randomBytes(4).toString("hex");
let school;
let browser;

async function call(method, route, { token, body, space, expect, expectedCode } = {}) {
  const headers = {};
  if (token) headers.authorization = "Bearer " + token;
  if (space) headers["x-howdi-space"] = space;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(new URL(route, api), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json();
  if (expect !== undefined) assert.equal(response.status, expect, method + " " + route + " " + (data?.code ?? data?.status));
  else assert.ok(response.ok, method + " " + route + " returned " + response.status + " " + (data?.code ?? data?.status));
  if (expectedCode) assert.equal(data.code, expectedCode);
  return data;
}

async function register(kind) {
  const email = `r48.${kind}.${suffix}@example.test`;
  const auth = await call("POST", "/api/auth/register", {
    body: { full_name: "R4.8 Browser " + kind, email, password: randomBytes(20).toString("base64url") + "!U1a", role: "customer" },
    expect: 201,
  });
  const handle = `r48.${kind}.${suffix}`;
  await call("PUT", "/api/profile/me", { token: auth.token, body: { public_username: handle } });
  const profile = await call("GET", "/api/profile/me", { token: auth.token });
  const { rows } = await mainPool.query("SELECT id FROM users WHERE email = $1", [email]);
  assert.equal(rows.length, 1);
  return { token: auth.token, user: profile.user || profile.profile || { ...auth.user, public_username: handle }, handle, ownerUserId: String(rows[0].id) };
}

function schoolCall(viewer, method, pathname, body) {
  return call(method, "/api/v8/school" + pathname, { token: viewer.token, body, space: school.code });
}

async function openAs(viewer) {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: "reduce" });
  await context.addInitScript(({ user, token }) => {
    localStorage.setItem("howdiUser", JSON.stringify(user));
    localStorage.setItem("howdiSessionToken", token);
    localStorage.setItem("howdiWelcomeSeen", "1");
    localStorage.setItem("howdiIntroSeen", "1");
    localStorage.setItem("howdiFounderWelcomeSeen", "1");
  }, { user: viewer.user, token: viewer.token });
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === app.origin || origin === api.origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.setDefaultTimeout(12000);
  return page;
}

async function open(page, id) {
  const titles = {
    EDU004: "Academic year setup", EDU005: "Course catalog", EDU006: "Class and section setup",
    INS003: "Timetable builder", STU007: "Library / resources", INS008: "Reports",
  };
  await page.goto(app.href);
  try {
    const learnDock = page.locator(".howdi-dock-v2 [data-destination=learn]");
    await learnDock.focus();
    await learnDock.press("Enter");
    await page.locator(".zk-row:visible").filter({ hasText: "Campus & school" }).click({ noWaitAfter: true });
    await page.getByTestId("CAHUB").getByRole("button", { name: /New proposals/ }).click({ noWaitAfter: true });
    await page.getByTestId("SCX00").getByRole("button", { name: new RegExp(titles[id], "i") }).click({ noWaitAfter: true });
    const screen = page.getByTestId(id).locator(".zk-page");
    await screen.waitFor({ state: "visible" });
    return screen;
  } catch (error) {
    console.error("Live navigation error", id, pageErrors.join(" | "), (await page.locator("body").innerText()).slice(0, 500));
    throw error;
  }
}

function observe(page, method, route) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === api.origin && url.pathname === "/api/v8/school" + route && response.request().method() === method;
  });
}

async function completed(id, screen, checks) {
  const file = id.toLowerCase() + "-390.png";
  if (shots) {
    await mkdir(shots, { recursive: true });
    await screen.screenshot({ path: path.join(shots, file), animations: "disabled" });
  }
  features.push({ id, checks, screenshot: shots ? file : null });
  console.log("PASS " + id + " " + checks.join(" · "));
}

try {
  assert.equal((await fetch(new URL("/api/health", api))).status, 200);
  const owner = await register("owner");
  const teacher = await register("teacher");
  school = await provisionSchool({ pool: orgPool, name: "R4.8 Browser Evidence School", ownerUserId: owner.ownerUserId });
  const db = createOrgDb(orgPool);
  const space = await resolveSpace(db, owner.ownerUserId, school.code);
  await addMembership(db, space, { userId: teacher.ownerUserId, role: "teacher" });
  await setMembershipStatus(db, space, { userId: teacher.ownerUserId, role: "teacher", to: "active" });
  const spaces = await call("GET", "/api/v8/org/spaces", { token: owner.token });
  assert.ok(spaces.spaces.some(({ code }) => code === school.code));

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--no-sandbox"] });
  const page = await openAs(owner);
  const activeYear = "2027-28";
  const priorYear = "2026-27";
  await schoolCall(owner, "POST", "/years", { name: priorYear, starts_on: "2026-06-01", ends_on: "2027-05-31" });
  await schoolCall(owner, "POST", "/years/2026-27/activate");

  if (runFeature("EDU004")) {
    const screen = await open(page, "EDU004");
    const form = screen.locator("form").filter({ hasText: "Add an academic year" });
    await form.getByLabel("Name", { exact: true }).fill(activeYear);
    await form.getByLabel("Starts on").fill("2027-06-01");
    await form.getByLabel("Ends on").fill("2027-05-31");
    let posted = false;
    const listener = (request) => { if (request.method() === "POST" && new URL(request.url()).pathname === "/api/v8/school/years") posted = true; };
    page.on("request", listener);
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await form.getByText("The year must end after it starts.").waitFor();
    assert.equal(posted, false);
    page.off("request", listener);
    await form.getByLabel("Ends on").fill("2028-04-30");
    const created = observe(page, "POST", "/years");
    await form.getByRole("button", { name: "Save", exact: true }).click();
    assert.ok((await created).ok());
    await screen.getByText(activeYear, { exact: true }).waitFor();
    const prompt = page.waitForEvent("dialog").then(async (dialog) => {
      assert.match(dialog.message(), /permanently close 2026-27/);
      await dialog.accept();
    });
    const activated = observe(page, "POST", "/years/" + activeYear + "/activate");
    await screen.getByRole("button", { name: "Make active" }).click();
    await prompt;
    assert.ok((await activated).ok());
    await screen.getByText("closed", { exact: false }).first().waitFor();
    assert.equal((await schoolCall(owner, "GET", "/years")).years.find(({ name }) => name === activeYear).status, "active");
    await completed("EDU004", screen, ["invalid date rejected before HTTP", "confirmed year activation persisted"]);
  }
  if (!runFeature("EDU004")) {
    await schoolCall(owner, "POST", "/years", { name: activeYear, starts_on: "2027-06-01", ends_on: "2028-04-30" });
    await schoolCall(owner, "POST", "/years/2027-28/activate");
  }

  if (runFeature("EDU005")) {
    const screen = await open(page, "EDU005");
    await screen.getByText("No subjects have been set up yet.").waitFor();
    await screen.getByLabel("Code", { exact: true }).fill("math_1");
    await screen.getByLabel("Name", { exact: true }).fill("Mathematics");
    assert.equal(await screen.getByLabel("Code", { exact: true }).inputValue(), "MATH_1");
    const submitted = observe(page, "POST", "/subjects");
    await screen.getByRole("button", { name: "Save", exact: true }).click();
    const result = await submitted;
    assert.ok(result.ok());
    assert.deepEqual(result.request().postDataJSON(), { year: activeYear, code: "MATH_1", name: "Mathematics" });
    await screen.getByText("Mathematics", { exact: true }).waitFor();
    await completed("EDU005", screen, ["empty catalogue", "code normalization and year-scoped create"]);
  }
  if (!runFeature("EDU005")) await schoolCall(owner, "POST", "/subjects", { year: activeYear, code: "MATH_1", name: "Mathematics" });

  if (runFeature("EDU006")) {
    const screen = await open(page, "EDU006");
    const classForm = screen.locator("form").filter({ hasText: "Add a class" });
    const sectionForm = screen.locator("form").filter({ hasText: "Add a section" });
    await screen.getByText("No classes have been set up yet.").waitFor();
    await classForm.getByLabel("Class name", { exact: true }).fill("Class 8");
    await classForm.getByLabel("Order (optional)").fill("8");
    const created = observe(page, "POST", "/classes");
    await classForm.getByRole("button", { name: "Save", exact: true }).click();
    const classResult = await created;
    assert.ok(classResult.ok());
    assert.deepEqual(classResult.request().postDataJSON(), { year: activeYear, label: "Class 8", sort_order: 8 });
    await sectionForm.getByLabel("Class name (as listed above)").selectOption("Class 8");
    await sectionForm.getByLabel("Section", { exact: true }).fill("a");
    const saved = observe(page, "POST", "/sections");
    await sectionForm.getByRole("button", { name: "Save", exact: true }).click();
    const sectionResult = await saved;
    assert.ok(sectionResult.ok());
    assert.deepEqual(sectionResult.request().postDataJSON(), { year: activeYear, class: "Class 8", name: "A" });
    await screen.getByText("Section A", { exact: true }).waitFor();
    await completed("EDU006", screen, ["empty classes", "year-scoped class and class-picker section real writes"]);
  }
  if (!runFeature("EDU006")) {
    await schoolCall(owner, "POST", "/classes", { year: activeYear, label: "Class 8", sort_order: 8 });
    await schoolCall(owner, "POST", "/sections", { year: activeYear, class: "Class 8", name: "A" });
  }

  const section = { year: activeYear, class: "Class 8", section: "A" };
  await schoolCall(owner, "POST", "/sections/class-teacher", { ...section, teacher: teacher.handle });
  await schoolCall(owner, "POST", "/subjects/teacher", { ...section, subject: "MATH_1", teacher: teacher.handle });

  if (runFeature("INS003")) {
    const screen = await open(page, "INS003");
    await screen.getByText("No timetable has been set for this section.").waitFor();
    await screen.getByRole("button", { name: "Add period" }).click();
    await screen.getByLabel("Starts", { exact: true }).fill("09:00");
    await screen.getByLabel("Ends", { exact: true }).fill("09:45");
    await screen.locator("label").filter({ hasText: /^Subject/ }).locator("select").selectOption("MATH_1");
    await screen.getByLabel("Room (optional)").fill("Room 1");
    const scheduled = observe(page, "POST", "/timetable");
    await screen.getByRole("button", { name: "Save timetable" }).click();
    const result = await scheduled;
    assert.ok(result.ok());
    assert.deepEqual(result.request().postDataJSON(), { ...section, slots: [{ weekday: 1, period: 1, starts_at: "09:00", ends_at: "09:45", subject: "MATH_1", room: "Room 1" }] });
    await screen.getByText("Timetable saved (1 periods).").waitFor();
    await screen.getByText("1: 09:00 Mathematics", { exact: false }).waitFor();
    await completed("INS003", screen, ["empty schedule", "year-scoped write and refreshed schedule"]);
  }

  if (runFeature("STU007")) {
    const teacherPage = await openAs(teacher);
    const screen = await open(teacherPage, "STU007");
    await screen.getByText("No notes published for this section.").waitFor();
    await screen.locator("label").filter({ hasText: /^Subject/ }).locator("select").selectOption("MATH_1");
    await screen.getByLabel("Title", { exact: true }).fill("Practice set");
    await screen.getByLabel("Notes", { exact: true }).fill("Review example questions one through three.");
    const published = observe(teacherPage, "POST", "/notes");
    await screen.getByRole("button", { name: "Publish notes" }).click();
    const result = await published;
    assert.ok(result.ok());
    assert.deepEqual(result.request().postDataJSON(), { ...section, subject: "MATH_1", title: "Practice set", body: "Review example questions one through three.", kind: "notes" });
    await screen.getByText("Practice set", { exact: true }).waitFor();
    await completed("STU007", screen, ["assigned teacher's scoped empty state", "year-scoped note persisted and displayed"]);
    await teacherPage.context().close();
  }

  if (runFeature("INS008")) {
    const screen = await open(page, "INS008");
    await screen.getByText("No attendance was recorded.", { exact: true }).waitFor();
    await screen.getByLabel("From date").fill("2027-06-03");
    await screen.getByLabel("To date").fill("2027-06-01");
    await screen.getByRole("button", { name: "Apply date range" }).click();
    await screen.getByText("The end date cannot be before the start date.").waitFor();
    await screen.getByLabel("To date").fill("2027-06-05");
    const fetched = observe(page, "GET", "/reports/attendance");
    await screen.getByRole("button", { name: "Apply date range" }).click();
    const filtered = await fetched;
    assert.ok(filtered.ok());
    assert.equal(new URL(filtered.url()).searchParams.get("from"), "2027-06-03");
    assert.equal(new URL(filtered.url()).searchParams.get("to"), "2027-06-05");
    await screen.getByText("No attendance was recorded for this date range.").waitFor();
    await completed("INS008", screen, ["reversed range rejected", "real date-range query and genuine empty result"]);
  }

  assert.deepEqual(pageErrors, []);
  console.log("PASS real Customer app, real School endpoints and disposable PostgreSQL for: " + features.map(({ id }) => id).join(", ") + ".");
} finally {
  if (shots && features.length) {
    await writeFile(path.join(shots, "verification.json"), JSON.stringify({ backend: "Real local backend/server.js and isolated PostgreSQL", database: dbName, features, pageErrors }, null, 2) + "\n");
  }
  await browser?.close();
  await mainPool.end();
  await orgPool.end();
}
