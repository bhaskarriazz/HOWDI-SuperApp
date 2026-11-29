// Mounted CA08 → STU002 interaction checks with synthetic School API responses only.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || "/workspace/work/runtime/node_modules/playwright/index.mjs"));
const base = process.env.SCHOOL_HOMEWORK_FIXTURE_URL || "http://127.0.0.1:5444/apps/customer/tests/fixtures/cw2-school-homework.html";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];

function studentToday(submission = null) {
  return {
    student: { admission_no: "ADM-TEST-1", name: "Synthetic Student", class: "Class 8", section: "A" },
    attendance: { today: [], month: { marked: 0, present: 0, percent: null } },
    timetable: { weekday: 1, periods: [] },
    subjects: [{ code: "MATH", name: "Mathematics" }],
    homework: [{ code: "HW-ABC123", title: "Fractions", details: "Practice exercise", subject: "MATH", subject_name: "Mathematics", due_on: "2026-12-02", submission }],
    results: [], notes: [], notices: [],
  };
}

async function scenario(name, postAction, check) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const pageErrors = [];
  const state = { todayCalls: { A: 0, B: 0 }, posts: [], submission: null, releasePost: null, bHasSchool: false };
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const account = request.headers()["x-test-account"] || "A";
    if (url.pathname === "/api/v8/org/spaces") {
      const spaces = account === "B" && !state.bHasSchool ? [] : [{ code: account === "B" ? "SCH-B" : "SCH-SYNTHETIC", name: account === "B" ? "Synthetic School B" : "Synthetic School", kind: "school" }];
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ spaces }) });
      return;
    }
    if (url.pathname === "/api/v8/school/me/today" && request.method() === "GET") {
      state.todayCalls[account] += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(studentToday(account === "A" ? state.submission : null)) });
      return;
    }
    if (url.pathname === "/api/v8/school/homework/HW-ABC123/submit" && request.method() === "POST") {
      state.posts.push({ account, body: request.postDataJSON() });
      await postAction(route, state, account);
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "NOT_FOUND", message: "Not found" }) });
  });
  try {
    await page.goto(base);
    await page.getByRole("button", { name: "Submit", exact: true }).waitFor();
    await check(page, state);
    assert.deepEqual(pageErrors, []);
    results.push({ name, status: "PASS", posts: state.posts.length, todayCalls: state.todayCalls });
  } finally {
    await page.close();
  }
}

async function openAssignment(page) {
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByTestId("school-homework-submit-form").waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Homework code (HW-XXXXXX)" }).inputValue(), "HW-ABC123");
  await page.getByRole("textbox", { name: "Your answer or submission notes" }).fill("A fraction is part of a whole.");
}

const okResult = { homework: "HW-ABC123", status: "submitted", late: false, resubmitted: false };

try {
  await scenario("CA08 opens STU002, submits once, and reads server status after return and refresh",
    async (route, state) => { state.submission = "submitted"; await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(okResult) }); },
    async (page, state) => {
      await openAssignment(page);
      assert.equal(await page.getByRole("textbox", { name: "Your answer or submission notes" }).getAttribute("maxlength"), "2000");
      await page.getByRole("button", { name: "Submit", exact: true }).click();
      await page.getByText("Submission saved.", { exact: true }).waitFor();
      await page.getByText("Submitted", { exact: true }).waitFor();
      assert.equal(state.posts.length, 1);
      assert.deepEqual(state.posts[0], { account: "A", body: { body: "A fraction is part of a whole." } });
      assert.equal(await page.getByRole("button", { name: "Submit", exact: true }).count(), 0, "submitted assignment is no longer offered as a new submission");
      await page.reload();
      await page.getByText("Submitted", { exact: true }).waitFor();
      assert.equal(state.todayCalls.A, 3, "readback refetches on return and hard refresh");
      assert.equal(state.posts.length, 1);
    });

  for (const failure of [
    { name: "401 routes to sign-in", status: 401, body: { code: "SESSION_EXPIRED", message: "Session expired" }, text: "Your session expired. Sign in again before submitting schoolwork.", action: "Sign in" },
    { name: "403 reports permission denial", status: 403, body: { code: "NOT_ALLOWED", message: "Forbidden" }, text: "Your current school role cannot submit this assignment.", action: "Back to My School" },
    { name: "404 reports unavailable assignment", status: 404, body: { code: "NOT_FOUND", message: "Assignment not found" }, text: "This assignment isn’t available in your current school.", action: "Back to My School" },
    { name: "409 reviewed submission is final", status: 409, body: { code: "BAD_TRANSITION", message: "Already reviewed" }, text: "Your teacher has reviewed this work; further changes are closed.", action: "Back to My School" },
  ]) {
    await scenario(failure.name,
      async (route) => { await route.fulfill({ status: failure.status, contentType: "application/json", body: JSON.stringify(failure.body) }); },
      async (page, state) => {
        await openAssignment(page);
        await page.getByRole("button", { name: "Submit", exact: true }).click();
        await page.getByText(failure.text, { exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Submit", exact: true }).isDisabled(), true, "terminal denial cannot be retried from stale form state");
        if (failure.action === "Sign in") {
          await page.getByRole("button", { name: "Sign in", exact: true }).click();
          assert.equal(await page.evaluate(() => window.__signInRequests), 1);
        }
        assert.equal(state.posts.length, 1);
      });
  }

  await scenario("network failure is ambiguous and requires status check, not automatic resubmission",
    async (route) => { await route.abort("failed"); },
    async (page, state) => {
      await openAssignment(page);
      await page.getByRole("button", { name: "Submit", exact: true }).click();
      await page.getByText("We couldn’t confirm whether the server saved this. Check My School before trying again.", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Check My School", exact: true }).click();
      await page.getByRole("button", { name: "Submit", exact: true }).waitFor();
      assert.equal(state.posts.length, 1);
      assert.equal(state.todayCalls.A, 2, "explicit status check refetches the student's current homework state");
    });

  await scenario("duplicate form submits produce one in-flight request",
    async (route, state) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      state.submission = "submitted";
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(okResult) });
    },
    async (page, state) => {
      await openAssignment(page);
      await page.locator("[data-testid=school-homework-submit-form]").evaluate((form) => {
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      await page.getByText("Submission saved.", { exact: true }).waitFor();
      assert.equal(state.posts.length, 1);
    });

  await scenario("account switch clears Account A answer and ignores its delayed completion",
    async (route, state) => {
      await new Promise((resolve) => { state.releasePost = resolve; });
      state.submission = "submitted";
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(okResult) });
    },
    async (page, state) => {
      await openAssignment(page);
      const answer = page.getByRole("textbox", { name: "Your answer or submission notes" });
      await answer.fill("Account A private answer");
      await page.locator("[data-testid=school-homework-submit-form]").evaluate((form) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
      await page.waitForFunction(() => document.querySelector("[data-testid=school-homework-submit-form] button[type=submit]")?.disabled === true);
      assert.equal(state.posts.length, 1);
      state.bHasSchool = true;
      await page.evaluate(() => window.__switchSyntheticAccount());
      await page.getByTestId("school-homework-submit-form").waitFor();
      assert.equal(await page.getByText("Account A private answer", { exact: false }).count(), 0);
      assert.equal(await page.getByRole("textbox", { name: "Homework code (HW-XXXXXX)" }).inputValue(), "", "Account A assignment code is not carried into Account B");
      assert.equal(await page.getByText("Fractions", { exact: true }).count(), 0, "Account A assignment title is not carried into Account B");
      state.releasePost();
      await page.waitForTimeout(1400);
      await page.getByTestId("school-homework-submit-form").waitFor();
      assert.equal(await page.getByRole("textbox", { name: "Your answer or submission notes" }).inputValue(), "", "late Account A completion cannot restore the previous answer");
      assert.equal(state.todayCalls.B, 0, "Account B's STU002 route does not fetch Account A's student-day data");
    });
} finally {
  await browser.close();
}

console.log(JSON.stringify({ fixture: "mounted CA08 → STU002 with synthetic API responses", passed: results.length, failed: 0, results }, null, 2));
