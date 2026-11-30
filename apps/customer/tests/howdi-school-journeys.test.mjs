// HOWDI Zen V2 — School OS journeys, student/teacher/guardian states, and account/space boundaries.
//   node --test apps/customer/tests/howdi-school-journeys.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readSpace, writeSpace } from "../src/v8/zen/learn/schoolApi.js";
import { ATTENDANCE_OPTIONS, attendanceMarksPayload, parseAttendanceReceipt } from "../src/v8/zen/learn/schoolAttendance.mjs";
import { loadModule } from "./lib/load-jsx.mjs";

const { reason } = await loadModule("./src/v8/zen/learn/SchoolShared.jsx");

// Mock localStorage for headless Node environment
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) || null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

test("School Space isolation: Account A and Account B have independent saved school spaces", () => {
  store.clear();
  writeSpace("SCH-ALPHA", "user_101");
  writeSpace("SCH-BETA", "user_202");

  assert.equal(readSpace("user_101"), "SCH-ALPHA", "User 101 reads own saved school space");
  assert.equal(readSpace("user_202"), "SCH-BETA", "User 202 reads own saved school space");
  assert.notEqual(readSpace("user_101"), readSpace("user_202"), "Accounts never share space selection");

  // Sign out / clearing for user 101 does not clear user 202
  writeSpace(null, "user_101");
  assert.equal(readSpace("user_101"), null, "User 101 cleared");
  assert.equal(readSpace("user_202"), "SCH-BETA", "User 202 remains intact");
});

test("School Space isolation: guest space never leaks to an authenticated account", () => {
  store.clear();
  writeSpace("SCH-PUBLIC", null);
  assert.equal(readSpace(null), "SCH-PUBLIC", "Unauthenticated guest reads legacy/unscoped space");
  assert.equal(readSpace("user_new"), null, "New authenticated user with no saved space does not inherit guest space");
});

test("School OS error classification: reason() maps domain error codes to honest human copy", () => {
  assert.match(reason({ code: "NOT_ALLOWED" }), /role in this school doesn’t include this/i);
  assert.match(reason({ code: "NOT_YOUR_CLASS" }), /not the teacher for this class/i);
  assert.match(reason({ code: "SECOND_PERSON_REQUIRED" }), /always take two people/i);
  assert.match(reason({ code: "GUARDIAN_REQUIRED" }), /parent or guardian has to confirm/i);
  assert.match(reason({ code: "NOT_A_MEMBER" }), /not a member of this school/i);
  assert.match(reason({ code: "SPACE_REQUIRED" }), /choose a school first/i);
  assert.match(reason({ status: 503 }), /school features aren’t switched on/i);
  assert.match(reason({ message: "Network timeout" }), /Network timeout/i);
  assert.match(reason(null), /Something went wrong/i);
});

test("Teacher attendance accepts only backend statuses and validates complete mutation receipts", async () => {
  const backend = await readFile(new URL("../../../backend/school/school-academics.cjs", import.meta.url), "utf8");
  const contract = backend.match(/const MARK_STATUS = \[([^\]]+)\];/);
  assert.ok(contract, "backend attendance status contract is present");
  const backendStatuses = [...contract[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(ATTENDANCE_OPTIONS.map(({ value }) => value), backendStatuses);

  const submitted = attendanceMarksPayload({
    "ADM-101": "present",
    "ADM-102": "absent",
    "ADM-103": "late",
    "ADM-104": "excused",
  });
  assert.deepEqual(submitted, [
    { student: "ADM-101", status: "present" },
    { student: "ADM-102", status: "absent" },
    { student: "ADM-103", status: "late" },
    { student: "ADM-104", status: "excused" },
  ]);
  assert.deepEqual(parseAttendanceReceipt({ saved: 3, unknown: ["ADM-104"] }, submitted), { saved: 3, unknown: ["ADM-104"] });
  assert.deepEqual(parseAttendanceReceipt({ saved: 4, unknown: [] }, submitted), { saved: 4, unknown: [] });

  assert.throws(() => attendanceMarksPayload({ "ADM-101": "holiday" }), /Attendance response is incomplete/);
  assert.throws(() => attendanceMarksPayload({ "": "present" }), /Attendance response is incomplete/);
  assert.throws(() => attendanceMarksPayload({}), /Attendance response is incomplete/);
  assert.throws(() => parseAttendanceReceipt({ saved: 2, unknown: [] }, submitted), /Attendance response is incomplete/);
  assert.throws(() => parseAttendanceReceipt({ saved: 3, unknown: ["ADM-999"] }, submitted), /Attendance response is incomplete/);
  assert.throws(() => parseAttendanceReceipt({ saved: 2, unknown: ["ADM-104", "ADM-104"] }, submitted), /Attendance response is incomplete/);
  assert.throws(() => parseAttendanceReceipt({ saved: 4 }, submitted), /Attendance response is incomplete/);
});

test("School OS client: school() adapter binds X-HOWDI-Space header and constructs canonical routes", async () => {
  const { school } = await import("../src/v8/zen/learn/schoolApi.js");
  const calls = [];
  const fakeCtx = {
    api: async (url, opts = {}) => {
      calls.push({ url, opts });
      return { ok: true };
    },
  };

  const client = school(fakeCtx, "SCH-WARANGAL-01");
  assert.equal(client.space, "SCH-WARANGAL-01");

  await client.overview("2026-11-10");
  assert.equal(calls[0].url, "/api/v8/school/overview?date=2026-11-10");
  assert.equal(calls[0].opts.headers["X-HOWDI-Space"], "SCH-WARANGAL-01");

  await client.submitHomework("HW-ENG101", { body: "Chapter 4 grammar exercises completed." });
  assert.equal(calls[1].url, "/api/v8/school/homework/HW-ENG101/submit");
  assert.equal(calls[1].opts.method, "POST");
  assert.equal(calls[1].opts.body.body, "Chapter 4 grammar exercises completed.");
  assert.equal(calls[1].opts.headers["X-HOWDI-Space"], "SCH-WARANGAL-01");

  await client.reviewHomework("HW-ENG101", { student: "ADM-9988", decision: "reviewed", feedback: "Well done" });
  assert.equal(calls[2].url, "/api/v8/school/homework/HW-ENG101/review");
  assert.equal(calls[2].opts.method, "POST");
  assert.equal(calls[2].opts.headers["X-HOWDI-Space"], "SCH-WARANGAL-01");
});

test("Privacy invariant: school client methods never pass numeric internal user IDs in public queries", async () => {
  const { school } = await import("../src/v8/zen/learn/schoolApi.js");
  const calls = [];
  const fakeCtx = {
    api: async (url, opts = {}) => {
      calls.push({ url, opts });
      return {};
    },
  };
  const client = school(fakeCtx, "SCH-TEST");
  await client.student("ADM-1234");
  await client.child("LNK-5678", "2026-11-10");

  for (const c of calls) {
    assert.doesNotMatch(c.url, /user_id=\d+|master_id=\d+/, "URL contains no internal database ID");
  }
});

test("Teacher Attendance client: myClasses, attendance query, and markAttendance payload integrity", async () => {
  const { school } = await import("../src/v8/zen/learn/schoolApi.js");
  const calls = [];
  const fakeCtx = {
    api: async (url, opts = {}) => {
      calls.push({ url, opts });
      if (url === "/api/v8/school/me/classes") {
        return {
          classes: [{ class: "Class 8", section: "A", year: "2026-27", is_class_teacher: true, students: 25 }],
          subjects: [{ class: "Class 8", section: "A", subject: "MATH" }]
        };
      }
      if (url.startsWith("/api/v8/school/attendance?")) {
        return {
          year: "2026-27", class: "Class 8", section: "A", date: "2026-11-10", period: 0,
          summary: { students: 1, marked: 1, present: 1, percent: 100 },
          students: [{ admission_no: "ADM-101", name: "Asha Rao", status: "present" }]
        };
      }
      if (url === "/api/v8/school/attendance" && opts.method === "POST") {
        return { year: "2026-27", class: "Class 8", section: "A", date: "2026-11-10", period: 0, saved: 3, unknown: ["ADM-104"] };
      }
      return {};
    },
  };

  const client = school(fakeCtx, "SCH-WARANGAL-01");

  // 1. myClasses call
  const myClasses = await client.myClasses();
  assert.equal(calls[0].url, "/api/v8/school/me/classes");
  assert.equal(calls[0].opts.headers["X-HOWDI-Space"], "SCH-WARANGAL-01");
  assert.equal(myClasses.classes[0].class, "Class 8");

  // 2. Attendance query call
  const roll = await client.attendance({ class: "Class 8", section: "A", date: "2026-11-10" });
  assert.equal(calls[1].url, "/api/v8/school/attendance?class=Class+8&section=A&date=2026-11-10");
  assert.equal(calls[1].opts.headers["X-HOWDI-Space"], "SCH-WARANGAL-01");
  assert.equal(roll.summary.present, 1);

  // 3. Mark attendance mutation
  const markRes = await client.markAttendance({
    class: "Class 8",
    section: "A",
    date: "2026-11-10",
    marks: [
      { student: "ADM-101", status: "present" },
      { student: "ADM-102", status: "absent" },
      { student: "ADM-103", status: "late" },
      { student: "ADM-104", status: "excused" },
    ]
  });
  assert.equal(calls[2].url, "/api/v8/school/attendance");
  assert.equal(calls[2].opts.method, "POST");
  assert.equal(calls[2].opts.headers["X-HOWDI-Space"], "SCH-WARANGAL-01");
  assert.equal(markRes.saved, 3);
  assert.deepEqual(markRes.unknown, ["ADM-104"]);

  // Privacy check on mark payload: marks array MUST use admission numbers, never database user IDs
  const sentMarks = calls[2].opts.body.marks;
  assert.deepEqual(sentMarks, [
    { student: "ADM-101", status: "present" },
    { student: "ADM-102", status: "absent" },
    { student: "ADM-103", status: "late" },
    { student: "ADM-104", status: "excused" },
  ]);
  assert.doesNotMatch(JSON.stringify(calls[2].opts.body), /user_id|master_id/, "Mark payload has no internal IDs");
});

test("Teacher Gradebook & Assessments: URL path parameter encoding and space binding", async () => {
  const { school } = await import("../src/v8/zen/learn/schoolApi.js");
  const calls = [];
  const fakeCtx = {
    api: async (url, opts = {}) => {
      calls.push({ url, opts });
      return { ok: true };
    },
  };

  const client = school(fakeCtx, "SCH-SPACE-99");
  await client.marks("ASM/2026/01#MATH");
  assert.equal(calls[0].url, "/api/v8/school/assessments/ASM%2F2026%2F01%23MATH/marks");
  assert.equal(calls[0].opts.headers["X-HOWDI-Space"], "SCH-SPACE-99");

  await client.submitMarks("ASM/2026/01#MATH");
  assert.equal(calls[1].url, "/api/v8/school/assessments/ASM%2F2026%2F01%23MATH/submit");
  assert.equal(calls[1].opts.method, "POST");
  assert.equal(calls[1].opts.headers["X-HOWDI-Space"], "SCH-SPACE-99");

  await client.reviewMarks("ASM/2026/01#MATH", "approve");
  assert.equal(calls[2].url, "/api/v8/school/assessments/ASM%2F2026%2F01%23MATH/review");
  assert.equal(calls[2].opts.method, "POST");
  assert.deepEqual(calls[2].opts.body, { decision: "approve" });
});
