import assert from "node:assert/strict";
import test from "node:test";
import { courseResume } from "../src/v8/zen/learn/courseResume.mjs";

const key = (index) => `LSN-${String(index).padStart(12, "0")}`;
const course = { enrolled: true, lessons: 3, done_count: 2, next_lesson: key(2) };

test("resume uses the server key and its actual position after out-of-order completion", () => {
  const lessons = [1, 2, 3].map((index) => ({ public_key: key(index), done: index !== 2 }));
  assert.deepEqual(courseResume(course, lessons), { kind: "lesson", key: key(2), label: "Continue lesson 2" });
  assert.deepEqual(courseResume({ ...course, done_count: 0, next_lesson: key(1) }, [{ public_key: key(1) }]),
    { kind: "lesson", key: key(1), label: "Start first lesson" });
});

test("locked, missing, already-completed and unentitled lesson targets are unavailable", () => {
  const lesson = { public_key: key(2) };
  assert.equal(courseResume(course, [{ ...lesson, locked: true }]), null);
  assert.equal(courseResume(course, [{ ...lesson, done: true }]), null);
  assert.equal(courseResume(course, [{ public_key: key(1) }]), null);
  assert.equal(courseResume({ ...course, enrolled: false }, [lesson]), null);
  assert.equal(courseResume({ ...course, next_lesson: 2 }, [lesson]), null);
});

test("finished enrollment can reach completion even without a certificate", () => {
  assert.deepEqual(courseResume({ ...course, done_count: 3, next_lesson: null }, []), { kind: "completion" });
  assert.equal(courseResume({ ...course, next_lesson: null }, []), null);
  assert.equal(courseResume({ ...course, lessons: 0, done_count: 0, next_lesson: null }, []), null);
});
