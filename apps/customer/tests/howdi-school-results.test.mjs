// SC03 School Results request/response contracts.
//   node --test apps/customer/tests/howdi-school-results.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  assessmentYearMatches, changedMarksPayload, marksSnapshotMatches, parseAssessments, parseAssessmentCreateReceipt,
  parseEnteredMarksReceipt, parseMarksSnapshot, parseResultsTransitionReceipt,
} from "../src/v8/zen/learn/schoolResults.mjs";

const expected = { year: "2026-27", class: "Class 8", section: "A", subject: "MATH", name: "Unit test 1", max_marks: 100 };

test("SC03 creation receipt binds the code and exact active-year assessment details", () => {
  const created = { code: "ASM-ABC234", ...expected, state: "draft" };
  assert.deepEqual(parseAssessmentCreateReceipt(created, expected), created);
  for (const broken of [
    { ...created, code: "ASM-INVALID0" }, { ...created, year: "2025-26" },
    { ...created, subject: "SCI" }, { ...created, max_marks: "100" }, { ...created, state: "submitted" },
  ]) assert.throws(() => parseAssessmentCreateReceipt(broken, expected), /response was incomplete/i);
});

test("SC03 assessment list preserves authoritative current and historical years", () => {
  const current = { code: "ASM-ABC234", year: "2026-27", class: "Class 8", section: "A", subject: "MATH", name: "Unit test 1", max_marks: 100, state: "draft", published_at: null };
  const historical = { ...current, code: "ASM-DEF234", year: "2024-25", state: "published", published_at: "2025-03-01T00:00:00.000Z" };
  assert.deepEqual(parseAssessments({ assessments: [current, historical], next_cursor: null }), { assessments: [current, historical], next_cursor: null });
  const yearless = parseAssessments({ assessments: [{ ...current, year: undefined }], next_cursor: null });
  assert.equal(yearless.assessments[0].year, null, "a missing year does not fabricate a year or suppress review metadata");
  assert.throws(() => parseAssessments({ assessments: [{ ...current, max_marks: "100" }], next_cursor: null }), /response was incomplete/i);
});

test("SC03 mark writes include only changed scores and explicit absences", () => {
  const roster = [
    { admission_no: "ADM-101", name: "Student One" },
    { admission_no: "ADM-102", name: "Student Two" },
    { admission_no: "ADM-103", name: "Student Three" },
  ];
  const saved = { "ADM-101": { score: 8 }, "ADM-102": { score: null } };
  const edited = {
    "ADM-101": { mode: "score", value: "9.5" },
    "ADM-102": { mode: "absent", value: "" },
    "ADM-103": { mode: "absent", value: "" },
  };
  const payload = changedMarksPayload(roster, edited, saved, 100);
  assert.deepEqual(payload, [{ student: "ADM-101", score: 9.5 }, { student: "ADM-103", score: null }]);
  assert.throws(() => changedMarksPayload(roster, { ...edited, "ADM-101": { mode: "blank", value: "" } }, saved, 100), /cannot be cleared/i);
  assert.throws(() => changedMarksPayload(roster, { ...edited, "ADM-101": { mode: "score", value: "100.01" } }, saved, 100), /Enter a score/);
  assert.throws(() => changedMarksPayload(roster, { ...edited, "ADM-101": { mode: "score", value: "9.555" } }, saved, 100), /Enter a score/);
  assert.throws(() => changedMarksPayload(roster, {
    "ADM-101": { mode: "score", value: "8" }, "ADM-102": { mode: "absent", value: "" },
  }, saved, 100), /Change at least one mark/);
});

test("SC03 incomplete, unknown or duplicate mark receipt outcomes are rejected", () => {
  const submitted = [{ student: "ADM-101", score: 9.5 }, { student: "ADM-103", score: null }];
  const good = { code: "ASM-ABC234", saved: 2, unknown: [], state: "draft" };
  assert.deepEqual(parseEnteredMarksReceipt(good, "ASM-ABC234", submitted, "draft", 100), good);
  for (const broken of [
    { ...good, saved: 1 }, { ...good, saved: 1, unknown: ["ADM-999"] },
    { ...good, saved: 1, unknown: ["ADM-103", "ADM-103"] }, { ...good, unknown: undefined },
    { ...good, state: "returned" }, { ...good, code: "ASM-OTHER1" },
  ]) assert.throws(() => parseEnteredMarksReceipt(broken, "ASM-ABC234", submitted, "draft", 100), /response was incomplete/i);
  assert.throws(() => parseEnteredMarksReceipt({ ...good, saved: 2 }, "ASM-ABC234", [{ student: "", score: 1 }], "draft", 100), /response was incomplete/i);
  assert.throws(() => parseEnteredMarksReceipt({ ...good, saved: 0 }, "ASM-ABC234", [], "draft", 100), /response was incomplete/i);
  assert.throws(() => parseEnteredMarksReceipt(good, "ASM-ABC234", [{ student: "ADM-101", score: 101 }], "draft", 100), /response was incomplete/i);
});

test("SC03 marks detail preserves the server year and validates every outcome", () => {
  const raw = { code: "ASM-ABC234", year: "2026-27", name: "Unit test 1", max_marks: 100, state: "draft", marks: [
    { admission_no: "ADM-101", name: "Student One", score: 9.5, version: 2 },
    { admission_no: "ADM-103", name: "Student Three", score: null, version: 1 },
  ] };
  const snapshot = parseMarksSnapshot(raw, { code: raw.code, name: raw.name, max_marks: 100 });
  assert.equal(snapshot.year, "2026-27");
  assert.equal(marksSnapshotMatches(snapshot, [{ student: "ADM-101", score: 9.5 }, { student: "ADM-103", score: null }], "draft"), true);
  assert.equal(marksSnapshotMatches(snapshot, [{ student: "ADM-101", score: 9.5 }], "submitted"), false);
  assert.throws(() => parseMarksSnapshot({ ...raw, marks: [...raw.marks, raw.marks[0]] }, { code: raw.code, name: raw.name, max_marks: 100 }), /response was incomplete/i);
  assert.throws(() => parseMarksSnapshot({ ...raw, marks: [{ ...raw.marks[0], score: "9.5" }] }, { code: raw.code, name: raw.name, max_marks: 100 }), /response was incomplete/i);
  assert.equal(parseMarksSnapshot({ ...raw, year: null }, { code: raw.code, name: raw.name, max_marks: 100 }).year, null);
  assert.equal(assessmentYearMatches({ year: "2026-27" }, snapshot), true);
  assert.equal(assessmentYearMatches({ year: "2024-25" }, snapshot), false);
  assert.equal(assessmentYearMatches({ year: null }, snapshot), false);
  assert.deepEqual(parseResultsTransitionReceipt({ code: raw.code, state: "submitted" }, raw.code, "submitted"), { code: raw.code, state: "submitted" });
  assert.throws(() => parseResultsTransitionReceipt({ code: raw.code, state: "draft" }, raw.code, "submitted"), /response was incomplete/i);
});

test("SC03 UI uses list/detail years for editing while preserving approval actions", async () => {
  const ui = await readFile(new URL("../src/v8/zen/learn/SchoolTools.jsx", import.meta.url), "utf8");
  assert.match(ui, /effective_capabilities\s*\|\|\s*\[\]/);
  assert.match(ui, /parseAssessments\(await api\.assessments/);
  assert.match(ui, /assessmentYearMatches\(a, sheet\.data\)/);
  assert.match(ui, /const snapshot = parseMarksSnapshot\(await api\.marks\(a\.code\)/);
  assert.ok(ui.indexOf("const snapshot = parseMarksSnapshot(await api.marks(a.code)") < ui.indexOf("const page = await api.students({ year, class: a.class, section: a.section, cursor })"),
    "assessment detail year is checked before reading a roster");
  assert.doesNotMatch(ui, /knownYears\[open\.code\]/);
  assert.doesNotMatch(ui, /year is not included in the results API/i);
  assert.match(ui, /state === "submitted" && capabilities\.has\("marks\.review"\)/);
  assert.match(ui, /state === "hod_approved" && capabilities\.has\("marks\.approve"\)/);
});
