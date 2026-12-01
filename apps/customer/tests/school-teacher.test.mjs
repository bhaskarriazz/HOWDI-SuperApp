// CA03 teacher landing assignments: exact existing /me/classes response only.
import test from "node:test";
import assert from "node:assert/strict";
import { parseTeachingAssignments } from "../src/v8/zen/learn/schoolTeacher.mjs";

test("CA03 keeps assigned sections distinct by academic year and validates server fields", () => {
  const response = {
    classes: [
      { year: "2026-27", class: "Class 8", section: "A", is_class_teacher: true, students: 42 },
      { year: "2025-26", class: "Class 8", section: "A", is_class_teacher: false, students: 38 },
    ],
    subjects: [{ class: "Class 8", section: "A", subject: "MATH" }],
  };
  assert.deepEqual(parseTeachingAssignments(response), response);
  for (const broken of [
    null,
    { classes: response.classes },
    { classes: [{ ...response.classes[0], year: "" }], subjects: [] },
    { classes: [{ ...response.classes[0], is_class_teacher: "true" }], subjects: [] },
    { classes: [{ ...response.classes[0], students: -1 }], subjects: [] },
    { classes: [response.classes[0], response.classes[0]], subjects: [] },
    { classes: [], subjects: [{ class: "Class 8", section: "A" }] },
  ]) assert.throws(() => parseTeachingAssignments(broken), { code: "INVALID_RESPONSE" });
});

test("CA03 keeps subject assignments separate because the endpoint does not include their academic year", () => {
  const response = {
    classes: [],
    subjects: [
      { class: "Class 8", section: "A", subject: "MATH" },
      { class: "Class 8", section: "A", subject: "MATH" },
      { class: "Class 8", section: "A", subject: "SCI" },
    ],
  };
  assert.deepEqual(parseTeachingAssignments(response), {
    classes: [],
    subjects: [
      { class: "Class 8", section: "A", subject: "MATH" },
      { class: "Class 8", section: "A", subject: "SCI" },
    ],
  });
});
