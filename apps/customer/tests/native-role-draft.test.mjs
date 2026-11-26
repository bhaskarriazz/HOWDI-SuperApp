import assert from "node:assert/strict";
import test from "node:test";
import {
  discardRoleDraft,
  emptyRoleDraft,
  NATIVE_ROLE_DRAFT_KEY,
  readRoleDraft,
  saveRoleDraft,
  selectDraftRole,
  selectDraftSubrole,
} from "../src/components/nativeRoleDraft.mjs";

const fixtureSession = "synthetic-role-session-a";
const otherSession = "synthetic-role-session-b";
const current = () => true;
const student = { role: "teacher", sub: "LEARNER", detail1: "Synthetic school", detail2: "Synthetic class" };
const memoryStorage = () => {
  const entries = new Map();
  return { setItem: (k, v) => entries.set(k, v), getItem: (k) => entries.get(k), removeItem: (k) => entries.delete(k) };
};

test("changing the parent or subtype clears incompatible selections and text", () => {
  assert.equal(selectDraftRole(student, "teacher"), student);
  assert.deepEqual(selectDraftSubrole(student, "TEACHER"), emptyRoleDraft("teacher", "TEACHER"));
  const seller = selectDraftRole(student, "business");
  assert.deepEqual(seller, emptyRoleDraft("business"));
  assert.deepEqual(selectDraftRole(seller, "teacher"), emptyRoleDraft("teacher"));
});

test("refresh restores a valid draft only for the original session", async () => {
  const storage = memoryStorage();
  assert.equal(await saveRoleDraft(storage, fixtureSession, student, current), true);
  const payload = storage.getItem(NATIVE_ROLE_DRAFT_KEY);
  assert.equal(payload.includes(fixtureSession), false);
  assert.equal(payload.includes(student.detail1), false);
  assert.deepEqual(await readRoleDraft(storage, fixtureSession, current), student);
  assert.equal(await readRoleDraft(storage, otherSession, current), null);
  assert.equal(await readRoleDraft(storage, "", current), null);
  discardRoleDraft(storage);
  assert.equal(await readRoleDraft(storage, fixtureSession, current), null);
});

test("unowned legacy entries and malformed replacement records are never restored", async () => {
  const storage = memoryStorage();
  storage.setItem("howdiOnboardingRole", JSON.stringify(student));
  assert.equal(await readRoleDraft(storage, fixtureSession, current), null);
  storage.setItem(NATIVE_ROLE_DRAFT_KEY, JSON.stringify(student));
  assert.equal(await readRoleDraft(storage, fixtureSession, current), null);
  assert.equal(await saveRoleDraft(storage, fixtureSession, { ...student, role: "business" }, current), false);
});

test("stale async reads and writes cannot expose or replace a current draft", async () => {
  const storage = memoryStorage();
  assert.equal(await saveRoleDraft(storage, fixtureSession, student, current), true);
  let live = true;
  const oldRead = readRoleDraft(storage, fixtureSession, () => live);
  const oldWrite = saveRoleDraft(storage, fixtureSession, { ...student, detail1: "Stale" }, () => live);
  live = false;
  const seller = emptyRoleDraft("business");
  assert.equal(await saveRoleDraft(storage, otherSession, seller, current), true);
  assert.equal(await oldRead, null);
  assert.equal(await oldWrite, false);
  assert.deepEqual(await readRoleDraft(storage, otherSession, current), seller);
});

test("unavailable storage is optional", async () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(await readRoleDraft(blocked, fixtureSession, current), null);
  assert.equal(await saveRoleDraft(blocked, fixtureSession, student, current), false);
  assert.doesNotThrow(() => discardRoleDraft(blocked));
});
