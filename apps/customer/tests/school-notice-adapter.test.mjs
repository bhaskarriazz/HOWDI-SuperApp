import test from "node:test";
import assert from "node:assert/strict";
import { SCHOOL_NOTICE_AUDIENCES, schoolNoticePayload, submitSchoolNotice } from "../src/v8/zen/learn/schoolNoticeAdapter.mjs";

test("notice payload supports every documented audience and draft/publish state", () => {
  assert.deepEqual(SCHOOL_NOTICE_AUDIENCES, ["school", "section", "staff", "guardians"]);
  assert.deepEqual(schoolNoticePayload({ title: "Holiday", audience: "school" }, false), {
    audience: "school", title: "Holiday", body: "", publish: false,
  });
  assert.deepEqual(schoolNoticePayload({
    title: "PTM", body: "Saturday", audience: "section", class: "Class 8", section: "A",
  }), {
    audience: "section", title: "PTM", body: "Saturday", publish: true, class: "Class 8", section: "A",
  });
});

test("notice payload rejects unsupported or incomplete contract values", () => {
  assert.throws(() => schoolNoticePayload({ title: "Hi", audience: "everyone" }), { code: "INVALID_INPUT" });
  assert.throws(() => schoolNoticePayload({ title: "PTM", audience: "section", class: "Class 8" }), { code: "INVALID_INPUT" });
  assert.throws(() => schoolNoticePayload({ title: "x" }), { code: "INVALID_INPUT" });
  assert.throws(() => schoolNoticePayload({ title: "Valid", body: "x".repeat(4001) }), { code: "INVALID_INPUT" });
});

test("submit delegates the verified payload to the tenant-bound client and preserves server errors", async () => {
  const serverError = Object.assign(new Error("Your role cannot publish notices."), { code: "NOT_ALLOWED", status: 403 });
  let submitted;
  const api = { createNotice: async (payload) => { submitted = payload; throw serverError; } };
  await assert.rejects(submitSchoolNotice(api, { title: "Holiday", audience: "guardians" }), (error) => error === serverError);
  assert.deepEqual(submitted, { audience: "guardians", title: "Holiday", body: "", publish: true });
  assert.throws(() => submitSchoolNotice({}, { title: "Holiday" }), TypeError);
});
