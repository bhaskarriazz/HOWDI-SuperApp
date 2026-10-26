// EDU006 teacher assignment — request rules and wording (eduAssign.js). Pure: no network, no DOM.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { HANDLE_RE, NOT_ASSIGNED, assignErrorText, checkAssign, classTeacherBody, classTeacherText, groupAssignments, normHandle, subjectTeacherBody } from "../src/v8/zen/learn/eduAssign.js";

const CLASSES = [{ label: "Class 8", sections: [{ name: "A", students: 32, class_teacher: "@kavitha" }, { name: "B", students: 30, class_teacher: null }] }];
const SUBJECTS = [{ code: "MATH", name: "Mathematics" }, { code: "SCI", name: "Science" }];
const fallback = (e) => `fallback:${e.code}`;

test("handles: normalised to @lowercase; format mirrors the server", () => {
  assert.equal(normHandle(" Kavitha "), "@kavitha");
  assert.equal(normHandle("@Meena.T"), "@meena.t");
  assert.equal(normHandle(""), "");
  assert.ok(HANDLE_RE.test("@ravi_t-2") && !HANDLE_RE.test("@a") && !HANDLE_RE.test("@has space") && !HANDLE_RE.test("@" + "x".repeat(41)));
});

test("validation against the server's own class, section and subject lists", () => {
  assert.deepEqual(checkAssign({ class: "class 8", section: "b", teacher: "@meena" }, { classes: CLASSES }), {}, "case-insensitive match");
  const e = checkAssign({ class: "Class 9", section: "A", teacher: "" }, { classes: CLASSES });
  assert.ok(e.class && e.teacher && !e.section, "unknown class; section not judged without a class");
  assert.match(checkAssign({ class: "Class 8", section: "C", teacher: "@x1" }, { classes: CLASSES }).section, /has no section C/);
  assert.ok(checkAssign({ class: "Class 8", section: "A", subject: "ART", teacher: "@meena" }, { classes: CLASSES, subjects: SUBJECTS }).subject);
  assert.deepEqual(checkAssign({ class: "Class 8", section: "A", subject: "math", teacher: "@meena" }, { classes: CLASSES, subjects: SUBJECTS }), {});
  assert.ok(checkAssign({ class: "Class 8", section: "A", teacher: "bad handle" }, { classes: CLASSES }).teacher);
});

test("assign / replace bodies match the contract; remove omits teacher", () => {
  assert.deepEqual(classTeacherBody({ class: " Class 8 ", section: "b", teacher: "Meena" }), { class: "Class 8", section: "B", teacher: "@meena" });
  assert.deepEqual(classTeacherBody({ class: "Class 8", section: "A", teacher: "@kavitha" }, { remove: true }), { class: "Class 8", section: "A" });
  assert.deepEqual(subjectTeacherBody({ class: "Class 8", section: "a", subject: "math", teacher: "@Kavitha" }), { class: "Class 8", section: "A", subject: "MATH", teacher: "@kavitha" });
  assert.deepEqual(subjectTeacherBody({ class: "Class 8", section: "A", subject: "MATH", teacher: "@kavitha" }, { remove: true }), { class: "Class 8", section: "A", subject: "MATH" });
});

test("subject assignments grouped by class and section, with names and 'Not assigned' (never 'Open')", () => {
  const g = groupAssignments([
    { class: "Class 8", section: "A", subject: "MATH", teacher: "@kavitha" }, { class: "Class 8", section: "A", subject: "SCI", teacher: null },
    { class: "Class 9", section: "A", subject: "MATH", teacher: "@ravi" }], SUBJECTS);
  assert.deepEqual(g.map((x) => x.key), ["Class 8 · Section A", "Class 9 · Section A"]);
  assert.equal(g[0].rows[0].name, "Mathematics");
  assert.equal(g[0].rows[1].teacher, null);
  assert.equal(NOT_ASSIGNED, "Not assigned");
  assert.equal(classTeacherText("@kavitha"), "Class teacher @kavitha");
  assert.equal(classTeacherText(null), "No class teacher yet");
  const src = fs.readFileSync(new URL("../src/v8/zen/learn/SchoolMore.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(src.slice(src.indexOf("function SubjectTeachers")), /<ZPill>Open<\/ZPill>/, "the ambiguous Open pill is gone");
});

test("NOT_A_MEMBER for the SELECTED teacher (404) vs the CURRENT user (403) stay distinct", () => {
  assert.equal(assignErrorText({ status: 404, code: "NOT_A_MEMBER" }, fallback), "That person isn't an active member of this school.");
  assert.equal(assignErrorText({ status: 403, code: "NOT_A_MEMBER" }, fallback), "fallback:NOT_A_MEMBER");
  assert.equal(assignErrorText({ status: 403, code: "NOT_ALLOWED" }, fallback), "fallback:NOT_ALLOWED");
});

test("client methods use the verified e9fdb6a routes", () => {
  const api = fs.readFileSync(new URL("../src/v8/zen/learn/schoolApi.js", import.meta.url), "utf8");
  assert.match(api, /subjectTeachers: \(year\) => call\(`\/subjects\/teachers\$\{q\(\{ year \}\)\}`\)/);
  assert.match(api, /setClassTeacher: \(body\) => call\("\/sections\/class-teacher", \{ method: "POST", body \}\)/);
  assert.match(api, /assignSubject: \(body\) => call\("\/subjects\/teacher", \{ method: "POST", body \}\)/);
  const src = fs.readFileSync(new URL("../src/v8/zen/learn/SchoolMore.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /_user_id/, "no internal account identifiers in the screen");
});
