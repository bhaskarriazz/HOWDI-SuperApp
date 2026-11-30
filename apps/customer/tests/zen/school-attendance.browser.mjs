// Synthetic browser journey for School attendance. API responses are fixtures, not a backend acceptance test.
//   CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium PLAYWRIGHT=<playwright/index.mjs> BUILD_DIR=apps/customer/dist node apps/customer/tests/zen/school-attendance.browser.mjs
import assert from "node:assert/strict";
import { serve, launch, openApp, shot, zenOnScreen } from "./zlib.mjs";

const OUT = process.env.BUILD_DIR || "dist";
const SHOTS = process.env.SHOTS || "work/school-attendance-browser";
const WIDTHS = (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number);
const SPACE = "ORG-SRIVID";
let attendancePosts = [];
let attendanceRows = [];

const api = ({ path, method, query, body }) => {
  if (path === "/api/v8/org/spaces") return { json: { status: "success", spaces: [
    { code: SPACE, kind: "school", name: "Sri Vidya Model School (example)", role: "teacher" },
  ] } };
  if (path === "/api/v8/school/me/classes") return { json: { status: "success", classes: [
    { class: "Class 8", section: "A", year: "2027-28", is_class_teacher: true, students: 2 },
  ], subjects: [] } };
  if (path === "/api/v8/school/attendance" && method === "GET") {
    const marked = attendanceRows.filter((student) => student.status !== null);
    const present = marked.filter((student) => student.status === "present" || student.status === "late").length;
    return { json: { status: "success", year: "2027-28", class: "Class 8", section: "A", date: query.get("date"), period: 0,
      summary: { students: attendanceRows.length, marked: marked.length, present, percent: marked.length ? Math.round((present / marked.length) * 100) : null },
      students: attendanceRows } };
  }
  if (path === "/api/v8/school/attendance" && method === "POST") {
    attendancePosts.push(body);
    const unknown = [];
    let saved = 0;
    for (const mark of body.marks) {
      const student = attendanceRows.find((row) => row.admission_no === mark.student);
      if (!student) { unknown.push(mark.student); continue; }
      student.status = mark.status;
      saved += 1;
    }
    return { json: { status: "success", year: "2027-28", class: "Class 8", section: "A", date: body.date,
      period: 0, saved, unknown } };
  }
  return undefined;
};

const main = async () => {
  const server = await serve(OUT, 0);
  const browser = await launch();
  try {
    for (const width of WIDTHS) {
      attendancePosts = [];
      attendanceRows = [
        { admission_no: "A-101", name: "Student One (example)", status: "present" },
        { admission_no: "A-102", name: "Student Two (example)", status: null },
      ];
      const { page, errs, writes, ctx } = await openApp(browser, server.url, { width, api, ready: "root" });
      try {
        await page.locator('.howdi-dock-v2-item[data-destination="learn"]').evaluate((button) => button.click());
        await page.locator('.zen-host[data-zen-area="learn"][data-zen-screen="L01"]').waitFor({ state: "attached", timeout: 15000 });
        await page.getByText("Campus & school", { exact: true }).click();
        await page.locator('.zen-host[data-zen-area="learn"][data-zen-screen="CAHUB"]').waitFor({ state: "attached", timeout: 10000 });
        await page.getByText("Teaching tools", { exact: true }).click();
        await page.locator('.zen-host[data-zen-area="learn"][data-zen-screen="CA03"]').waitFor({ state: "attached", timeout: 10000 });
        await page.getByText("Mark attendance", { exact: true }).click();
        await page.locator('.zen-host[data-zen-area="learn"][data-zen-screen="SC02"]').waitFor({ state: "attached", timeout: 10000 });
        assert.ok((await zenOnScreen(page)).includes("learn:SC02"), `SC02 should render at ${width}px`);
        const rows = page.locator(".zl-rrow");
        await rows.nth(1).waitFor({ timeout: 10000 });
        await rows.nth(0).getByRole("button", { name: "Late" }).click();
        await rows.nth(1).getByRole("button", { name: "Excused" }).click();
        assert.equal(await rows.nth(0).getByRole("button", { name: "Late" }).getAttribute("aria-pressed"), "true");
        assert.equal(await rows.nth(1).getByRole("button", { name: "Excused" }).getAttribute("aria-pressed"), "true");

        await page.getByRole("button", { name: "Save the roll" }).click();
        await page.getByText(/Saved for 2 students\./).waitFor({ timeout: 5000 });
        assert.equal(attendancePosts.length, 1, "one user action sends exactly one mutation");
        assert.deepEqual(attendancePosts[0].marks, [
          { student: "A-101", status: "late" },
          { student: "A-102", status: "excused" },
        ]);
        assert.equal(await page.getByRole("button", { name: "Save the roll" }).isDisabled(), true,
          "successful save clears pending marks rather than resubmitting them");
        await page.waitForFunction(() => {
          const rows = [...document.querySelectorAll(".zl-rrow")];
          const selected = (row) => row?.querySelector('button[aria-pressed="true"]')?.textContent.trim();
          return selected(rows[0]) === "Late" && selected(rows[1]) === "Excused";
        }, undefined, { timeout: 5000 });
        assert.match(await page.locator(".zl-rrow").first().innerText(), /Late/);
        assert.match(await page.getByText(/1 of 2 present/).innerText(), /1 of 2 present/);
        assert.equal(errs.length, 0, errs.join(" | "));
        const appWrites = writes.filter((w) => !/\/api\/connect\/presence|\/api\/profile\/me\/settings|\/api\/v8\/me\/active-day/.test(w));
        assert.deepEqual(appWrites, ["POST /api/v8/school/attendance"]);
        await shot(page, `${SHOTS}/SC02-attendance-${width}.png`);
        console.log(`PASS synthetic attendance journey at ${width}px`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
};

main().catch((error) => { console.error(error); process.exitCode = 1; });
