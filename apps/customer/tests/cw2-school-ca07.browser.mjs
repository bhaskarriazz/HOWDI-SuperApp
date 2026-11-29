// Mounted CA07 Guardian interaction checks. Synthetic fixture responses only; no authenticated database acceptance.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || "/workspace/work/runtime/node_modules/playwright/index.mjs"));
const base = process.env.SCHOOL_CA07_FIXTURE_URL || "http://127.0.0.1:5445/apps/customer/tests/fixtures/cw2-school-ca07.html";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];

function children(account, includeMira = true) {
  const rows = account === "B"
    ? [{ link: "LNK-BEN", relation: "parent", admission_no: "ADM-B", name: "Bea Synthetic", class: "Class 6", section: "B", status: "active", consent: { attendance: true, homework: true, marks: true, fees: true } }]
    : [{ link: "LNK-ASHA", relation: "parent", admission_no: "ADM-A", name: "Asha Synthetic", class: "Class 8", section: "A", status: "active", consent: { attendance: true, homework: true, marks: true, fees: true } },
      ...(includeMira ? [{ link: "LNK-MIRA", relation: "parent", admission_no: "ADM-M", name: "Mira Synthetic", class: "Class 5", section: "C", status: "active", consent: { attendance: true, homework: true, marks: true, fees: true } }] : [])];
  return { children: rows, consent_text_version: "fixture-v1", scopes: ["attendance", "homework", "marks", "fees", "messaging"] };
}

function childRecord(link) {
  const name = link === "LNK-ASHA" ? "Asha" : link === "LNK-MIRA" ? "Mira" : "Bea";
  const subject = link === "LNK-ASHA" ? "Mathematics" : link === "LNK-MIRA" ? "Science" : "English";
  return {
    child: { name: `${name} Synthetic`, class: "Class 8", section: "A" },
    date: "2026-11-29",
    withheld: [],
    attendance: { today: [{ period: 1, status: "present" }], month: { marked: 20, present: 19, percent: 95 } },
    homework: [{ code: `HW-${name.toUpperCase()}`, title: `${name} private assignment`, details: "Read and prepare the assigned work.", subject, subject_name: subject, due_on: "2026-12-03", submission: "submitted" }],
    results: [{ subject, name: `${name} private result`, score: 18, max_marks: 20, published_at: "2026-11-25T08:00:00.000Z" }],
    notices: [{ title: `${name} private notice`, body: "A note shared with this guardian." }],
    fees: { items: [{ code: `FEE-${name}`, term: "Term 2", amount: 1000, status: "issued", due_on: "2026-12-10" }] },
    timetable: { weekday: 1, periods: [{ period: 1, starts_at: "09:00", ends_at: "09:45", subject, subject_name: subject, room: "Room 2" }] },
    notes: [{ code: `NOTE-${name}`, title: `${name} study note`, body: `${name} study note body`, kind: "class", subject, subject_name: subject }],
  };
}

async function scenario(name, check, { account = "A", initialChildStatus = 200, viewport = { width: 390, height: 844 }, recordOverride = null, delayA = false, screen = "CA07", overviewStatus = "", schoolRole = "admin", activeYear = "", structureReadStatus = "" } = {}) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  const state = { childCalls: [], childrenCalls: { A: 0, B: 0 }, releaseMira: null, releaseA: null, removeMira: false, recordOverride, delayA, createdYear: null, activeYear: "", yearPosts: [], yearActivations: [] };
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const actor = request.headers()["x-test-account"] || account;
    if (url.pathname === "/api/v8/org/spaces") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ spaces: [{ code: "SCH-SYNTHETIC", name: "Synthetic School", kind: "school" }] }) });
      return;
    }
    if (url.pathname === "/api/v8/school/overview" && request.method() === "GET") {
      const status = Number(request.headers()["x-test-overview-status"] || 0);
      if (status) {
        const code = status === 401 ? "SESSION_EXPIRED" : status === 403 ? "NOT_ALLOWED" : status === 404 ? "NOT_FOUND" : "TEMPORARY_FAILURE";
        await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ code, message: "School overview unavailable" }) });
      } else {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ year: null, attendance_today: {}, fees: { open: 0, open_amount: 0, recorded_amount: 0 }, students: 0, students_active: 0, sections: 0 }) });
      }
      return;
    }
    if (url.pathname === "/api/v8/org/roles" && request.method() === "GET") {
      const roles = request.headers()["x-test-school-role"] === "member"
        ? [{ code: "guardian", capabilities: ["members.view"] }]
        : request.headers()["x-test-school-role"] === "teacher"
          ? [{ code: "teacher", capabilities: ["members.view", "attendance.mark", "homework.view", "homework.manage"] }]
          : [{ code: "school_admin", capabilities: ["members.view", "school.structure", "attendance.mark", "homework.view", "homework.manage"] }];
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ roles, you: [roles[0].code] }) });
      return;
    }
    if (url.pathname === "/api/v8/org/members" && request.method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ members: [] }) });
      return;
    }
    if (url.pathname === "/api/v8/school/subjects" && request.method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ subjects: [] }) });
      return;
    }
    if (url.pathname === "/api/v8/school/years" && request.method() === "POST") {
      state.yearPosts.push(request.postDataJSON());
      state.createdYear = request.postDataJSON();
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ name: state.createdYear.name, starts_on: state.createdYear.starts_on, ends_on: state.createdYear.ends_on, status: "draft" }) });
      return;
    }
    const activation = url.pathname.match(/^\/api\/v8\/school\/years\/([^/]+)\/activate$/);
    if (activation && request.method() === "POST") {
      state.yearActivations.push(decodeURIComponent(activation[1]));
      state.activeYear = decodeURIComponent(activation[1]);
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ name: state.activeYear, status: "active", changed: true }) });
      return;
    }
    if ((url.pathname === "/api/v8/school/years" || url.pathname === "/api/v8/school/classes") && request.method() === "GET") {
      const status = Number(request.headers()["x-test-structure-read-status"] || 0);
      if (status) {
        await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ code: status === 403 ? "NOT_ALLOWED" : "TEMPORARY_FAILURE", message: "Structure unavailable" }) });
      } else if (url.pathname.endsWith("/years")) {
        const year = state.activeYear || request.headers()["x-test-active-year"];
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ years: year ? [{ name: year, starts_on: "2026-06-01", ends_on: "2027-03-31", status: "active" }] : [] }) });
      } else {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ year: state.activeYear || request.headers()["x-test-active-year"] || null, classes: [] }) });
      }
      return;
    }
    if (url.pathname === "/api/v8/school/me/children" && request.method() === "GET") {
      state.childrenCalls[actor] += 1;
      const data = children(actor, actor !== "A" || !state.removeMira);
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
      return;
    }
    const match = url.pathname.match(/^\/api\/v8\/school\/me\/children\/([^/]+)$/);
    if (match && request.method() === "GET") {
      const link = decodeURIComponent(match[1]);
      state.childCalls.push({ actor, link });
      if (actor === "A" && state.removeMira && link === "LNK-MIRA") {
        await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "NOT_FOUND", message: "Guardian link unavailable" }) });
        return;
      }
      if (actor === "A" && link === "LNK-ASHA" && state.delayA) await new Promise((resolve) => { state.releaseA = resolve; });
      const status = state.childCalls.length === 1 ? initialChildStatus : 200;
      if (status !== 200) {
        const code = status === 401 ? "SESSION_EXPIRED" : status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" : "TEMPORARY_FAILURE";
        await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ code, message: "School record unavailable" }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state.recordOverride || childRecord(link)) });
      return;
    }
    if (url.pathname.endsWith("/consent") && request.method() === "POST") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "NOT_FOUND" }) });
  });
  try {
    const query = new URLSearchParams({ account, screen, schoolRole });
    if (overviewStatus) query.set("overviewStatus", overviewStatus);
    if (activeYear) query.set("activeYear", activeYear);
    if (structureReadStatus) query.set("structureReadStatus", structureReadStatus);
    await page.goto(`${base}?${query.toString()}`);
    await check(page, state);
    assert.deepEqual(pageErrors, []);
    results.push({ name, status: "PASS", childReads: state.childCalls.length, childrenReads: state.childrenCalls });
  } finally {
    if (state.releaseMira) state.releaseMira();
    if (state.releaseA) state.releaseA();
    await page.close();
  }
}

try {
  await scenario("CA07 renders actual timetable and homework, then switches child without leaking prior child records", async (page, state) => {
    await page.getByText("Asha private result", { exact: false }).waitFor();
    await page.getByText("Asha private assignment", { exact: true }).waitFor();
    await page.getByText("Mathematics", { exact: false }).first().waitFor();
    await page.getByText("Today’s timetable · Monday", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Asha study note/ }).click();
    await page.getByText("Asha study note body", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Asha study note/ }).click();
    await page.getByRole("tab", { name: "Mira" }).click();
    await page.getByText("Mira private result", { exact: false }).waitFor();
    assert.equal(await page.getByText("Asha private result", { exact: false }).count(), 0);
    assert.equal(await page.getByText("Asha private notice", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Asha private assignment", { exact: true }).count(), 0);
    assert.ok(state.childCalls.some((call) => call.link === "LNK-MIRA"));
  });

  await scenario("CA07 hides old child data during delayed child read and falls back after guardian link is removed", async (page, state) => {
    await page.getByText("Asha private result", { exact: false }).waitFor();
    let release;
    state.releaseMira = () => release?.();
    const delayed = page.route("**/api/v8/school/me/children/LNK-MIRA", async (route) => {
      await new Promise((resolve) => { release = resolve; });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(childRecord("LNK-MIRA")) });
    });
    await page.getByRole("tab", { name: "Mira" }).click();
    await page.getByText("Asha private result", { exact: false }).waitFor({ state: "detached" });
    assert.equal(await page.getByText("Asha private assignment", { exact: true }).count(), 0);
    release?.();
    await page.getByText("Mira private result", { exact: false }).waitFor();
    await page.unroute("**/api/v8/school/me/children/LNK-MIRA");
    state.removeMira = true;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByText("Asha private result", { exact: false }).waitFor();
    assert.equal(await page.getByText("Mira private result", { exact: false }).count(), 0);
    await delayed.catch(() => {});
  });

  await scenario("CA07 routes expired sessions to sign-in and does not show child records", async (page) => {
    await page.getByText("Your session has expired", { exact: true }).waitFor();
    assert.equal(await page.getByText("Asha private result", { exact: false }).count(), 0);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__signInRequests), 1);
  }, { initialChildStatus: 401 });

  await scenario("CA07 permission denial is non-retryable and does not expose results, notices or fees", async (page) => {
    await page.getByText("You can’t view these school records", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    assert.equal(await page.getByText("Asha private result", { exact: false }).count(), 0);
    assert.equal(await page.getByText("Asha private notice", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Term 2 · ₹1,000", { exact: false }).count(), 0);
  }, { initialChildStatus: 403 });

  await scenario("CA07 refresh recovers a transient server error", async (page) => {
    await page.getByRole("button", { name: "Try again", exact: true }).waitFor();
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByText("Asha private result", { exact: false }).waitFor();
  }, { initialChildStatus: 500 });

  await scenario("CA07 account switch mounts a separate guardian session and records", async (page) => {
    await page.getByText("Asha private result", { exact: false }).waitFor();
    await page.evaluate(() => window.__switchSyntheticAccount());
    await page.getByText("Bea private result", { exact: false }).waitFor();
    assert.equal(await page.getByText("Asha private result", { exact: false }).count(), 0);
    assert.equal(await page.getByRole("tab", { name: "Mira" }).count(), 0);
  });

  await scenario("CA07 ignores a delayed Account A child response after switching to Account B", async (page, state) => {
    for (let attempt = 0; attempt < 50 && typeof state.releaseA !== "function"; attempt++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(typeof state.releaseA, "function", "Account A child read is held for the boundary test");
    await page.evaluate(() => window.__switchSyntheticAccount());
    await page.getByText("Bea private result", { exact: false }).waitFor();
    state.releaseA();
    state.releaseA = null;
    await page.waitForTimeout(100);
    assert.equal(await page.getByText("Asha private result", { exact: false }).count(), 0);
    assert.equal(await page.getByText("Asha private assignment", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Bea private result", { exact: false }).count(), 1);
  }, { delayA: true });

  await scenario("CA07 remains within mobile, tablet and desktop widths and child tabs activate from keyboard", async (page) => {
    await page.getByText("Asha private result", { exact: false }).waitFor();
    for (const [width, height] of [[390, 844], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `horizontal overflow at ${width}px`);
    }
    const mira = page.getByRole("tab", { name: "Mira" });
    await mira.focus();
    await mira.press("Enter");
    await page.getByText("Mira private result", { exact: false }).waitFor();
    assert.equal(await page.getByRole("tab", { name: "Mira" }).getAttribute("aria-selected"), "true");
  });

  const emptyRecord = childRecord("LNK-ASHA");
  emptyRecord.homework = [];
  emptyRecord.results = [];
  emptyRecord.notices = [];
  emptyRecord.timetable.periods = [];
  await scenario("CA07 distinguishes genuine empty school records from permission-withheld records", async (page) => {
    await page.getByText("No homework listed", { exact: true }).waitFor();
    await page.getByText("No published results yet", { exact: true }).waitFor();
    await page.getByText("No notices yet", { exact: true }).waitFor();
    await page.getByText("No classes scheduled today", { exact: true }).waitFor();
  }, { recordOverride: emptyRecord });

  const withheldRecord = childRecord("LNK-ASHA");
  withheldRecord.withheld = ["homework", "marks"];
  delete withheldRecord.homework;
  delete withheldRecord.results;
  await scenario("CA07 labels guardian-disabled scopes instead of claiming no records exist", async (page) => {
    await page.getByText("Homework is hidden because this sharing permission is off.", { exact: true }).waitFor();
    await page.getByText("Published results are hidden because this sharing permission is off.", { exact: true }).waitFor();
    assert.equal(await page.getByText("No homework listed", { exact: true }).count(), 0);
    assert.equal(await page.getByText("No published results yet", { exact: true }).count(), 0);
  }, { recordOverride: withheldRecord });

  const malformedRecord = childRecord("LNK-ASHA");
  malformedRecord.homework[0].submission = "unknown-status";
  await scenario("CA07 does not mislabel an unknown homework status as not submitted", async (page) => {
    await page.getByText("Status unavailable", { exact: true }).waitFor();
    assert.equal(await page.getByText("Not submitted", { exact: true }).count(), 0);
  }, { recordOverride: malformedRecord });

  await scenario("CA03 teaching-tool links route to existing attendance, homework, notes and timetable screens", async (page) => {
    await page.getByText("Teaching tools", { exact: true }).waitFor();
    for (const [label, destination] of [["Attendance", "SC02"], ["Homework and assignments", "EDU016"], ["Study notes and exam prep", "STU007"], ["Timetable", "INS003"]]) {
      await page.getByRole("button", { name: new RegExp(label) }).click();
      assert.equal(await page.evaluate(() => window.__lastSchoolDestination), destination);
    }
  }, { screen: "CA03" });

  await scenario("CA03 hides classroom actions when the server grants no teaching capabilities", async (page) => {
    await page.getByText("No teaching tools are available to your current school role", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /Attendance|Homework and assignments|Study notes|Timetable/ }).count(), 0);
  }, { screen: "CA03", schoolRole: "member" });

  await scenario("CA04 missing academic year routes to existing school setup", async (page) => {
    await page.getByText("No academic year is set up yet.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Set up the school" }).click();
    assert.equal(await page.evaluate(() => window.__lastSchoolDestination), "CA09");
  }, { screen: "CA04" });

  await scenario("CA04 expired session asks for sign-in instead of offering retry", async (page) => {
    await page.getByText("Your session has expired", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__signInRequests), 1);
  }, { screen: "CA04", overviewStatus: "401" });

  await scenario("CA04 role denial is explicit and non-retryable", async (page) => {
    await page.getByText("You don’t have access to the school console", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
  }, { screen: "CA04", overviewStatus: "403" });

  await scenario("CA09 shows academic-year creation only after school.structure is confirmed", async (page) => {
    await page.getByText("requires structure access", { exact: false }).waitFor();
    assert.equal(await page.getByRole("textbox", { name: "Year" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Create and make it active" }).count(), 0);
  }, { screen: "CA09", schoolRole: "member" });

  await scenario("CA09 authorized year creation follows create then activate contracts and refreshes the active year", async (page, state) => {
    await page.getByRole("textbox", { name: "Year" }).fill("2026-27");
    await page.getByLabel("Starts").fill("2026-06-01");
    await page.getByLabel("Ends").fill("2027-03-31");
    await page.getByRole("button", { name: "Create and make it active" }).click();
    await page.getByText("Add a class and its section", { exact: true }).waitFor();
    assert.deepEqual(state.yearPosts, [{ name: "2026-27", starts_on: "2026-06-01", ends_on: "2027-03-31" }]);
    assert.deepEqual(state.yearActivations, ["2026-27"]);
  }, { screen: "CA09", schoolRole: "admin" });

  await scenario("CA09 blocks class and subject mutations for members without structure access", async (page) => {
    await page.getByText("requires structure access", { exact: false }).waitFor();
    await page.getByText("2026-27", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Add", exact: true }).count(), 0);
    assert.equal(await page.getByRole("textbox", { name: "Class" }).count(), 0);
    assert.equal(await page.getByRole("textbox", { name: "Name" }).count(), 0);
  }, { screen: "CA09", schoolRole: "member", activeYear: "2026-27" });

  await scenario("CA09 keeps structure forms hidden when the academic-year read fails and offers read retry", async (page) => {
    await page.getByText("Could not load this school’s current structure.", { exact: false }).waitFor();
    assert.equal(await page.getByRole("textbox", { name: "Year" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Create and make it active" }).count(), 0);
    await page.getByRole("button", { name: "Retry", exact: true }).waitFor();
  }, { screen: "CA09", structureReadStatus: "503" });
} finally {
  await browser.close();
}

console.log(JSON.stringify({ fixture: "mounted CA07 Guardian with synthetic School API responses", passed: results.length, failed: 0, results }, null, 2));
