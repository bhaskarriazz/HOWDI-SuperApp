// SC01/EDU016/STU002 homework contract regression coverage.
//   node --test apps/customer/tests/howdi-school-homework.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isHomeworkCode, parseHomeworkCreateReceipt, parseHomeworkReviewReceipt,
  parseHomeworkSubmissions, parseHomeworkSubmitReceipt } from "../src/v8/zen/learn/schoolHomework.mjs";

const created = { code: "HW-ABC234", year: "2026-27", class: "Class 8", section: "A", subject: "MATH", title: "Worksheet 1", due_on: "2026-12-01" };
const expected = { year: created.year, class: created.class, section: created.section, subject: created.subject, title: created.title, due_on: created.due_on };

test("Homework create accepts only the exact server-confirmed assignment receipt", () => {
  assert.equal(isHomeworkCode(created.code), true);
  assert.deepEqual(parseHomeworkCreateReceipt(created, expected), created);
  for (const broken of [{ ...created, code: "HW-INVALID0" }, { ...created, year: "2025-26" }, { ...created, subject: "SCI" }, { ...created, title: "Different" }]) {
    assert.throws(() => parseHomeworkCreateReceipt(broken, expected), /response was incomplete/i);
  }
});

test("Homework submission list exposes student work and teacher feedback with strict row totals", () => {
  const raw = { homework: created.code, title: created.title, due_on: created.due_on, submitted: 2, students: 3, submissions: [
    { admission_no: "ADM-101", name: "Student One", status: "returned", late: false, body: "2x = 10", feedback: "Show each step", submitted_at: "2026-11-30T10:00:00.000Z" },
    { admission_no: "ADM-102", name: "Student Two", status: "submitted", late: true, body: "5 * 6 = 30", feedback: "", submitted_at: "2026-11-30T11:00:00.000Z" },
    { admission_no: "ADM-103", name: "Student Three", status: "not_submitted", late: false, body: null, feedback: "", submitted_at: null },
  ] };
  assert.deepEqual(parseHomeworkSubmissions(raw, created.code), raw);
  for (const broken of [
    { ...raw, homework: "HW-DEF234" }, { ...raw, submitted: 1 },
    { ...raw, due_on: "2026-02-30" },
    { ...raw, submissions: [...raw.submissions, raw.submissions[0]] },
    { ...raw, submissions: raw.submissions.map((row, i) => i ? row : { ...row, body: "x".repeat(2001) }) },
  ]) assert.throws(() => parseHomeworkSubmissions(broken, created.code), /response was incomplete/i);
});

test("Homework review and student submit require matching receipts", () => {
  assert.deepEqual(parseHomeworkReviewReceipt({ homework: created.code, student: "ADM-101", status: "returned" }, created.code, "ADM-101", "returned"),
    { homework: created.code, student: "ADM-101", status: "returned" });
  assert.throws(() => parseHomeworkReviewReceipt({ homework: created.code, student: "ADM-102", status: "returned" }, created.code, "ADM-101", "returned"), /response was incomplete/i);
  assert.deepEqual(parseHomeworkSubmitReceipt({ homework: created.code, status: "submitted", late: false, resubmitted: true }, created.code),
    { homework: created.code, status: "submitted", late: false, resubmitted: true });
  assert.throws(() => parseHomeworkSubmitReceipt({ homework: created.code, status: "returned", late: false, resubmitted: false }, created.code), /response was incomplete/i);
});

test("EDU016 uses the teacher-owned class fallback and surfaces submitted work before review", async () => {
  const ui = await readFile(new URL("../src/v8/zen/learn/SchoolMore.jsx", import.meta.url), "utf8");
  const backend = await readFile(new URL("../../../backend/school/school-academics.cjs", import.meta.url), "utf8");
  assert.match(ui, /api\.classes\(\)[\s\S]*api\.myClasses\(\)/);
  assert.match(ui, /Student work:/);
  assert.match(ui, /Teacher feedback:/);
  assert.match(ui, /parseHomeworkReviewReceipt/);
  assert.doesNotMatch(ui, /window\.prompt\("What should the student fix\?"\)/);
  assert.match(backend, /C\.need\(ctx, 'homework\.view'\)/);
  assert.match(backend, /C\.need\(ctx, 'homework\.manage'\)/);
});
