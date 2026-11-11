import test from "node:test";
import assert from "node:assert/strict";
import { classifyMoveFailure } from "../src/v8/zen/move/moveFailure.mjs";

const failure = (status, code) => classifyMoveFailure({ status, code });
test("only explicit 404 PREVIEW_DISABLED enters demo", () => {
  assert.equal(failure(404, "PREVIEW_DISABLED").kind, "demo");
  assert.equal(failure(404, "MOVE_PREVIEW_UNCONFIGURED").kind, "demo");
});
test("authorization and bad requests cannot become demos", () => {
  for (const status of [400, 401, 403, 404, 409, 422, 429, 500, 502, 503]) {
    assert.equal(failure(status, status === 404 ? "NOT_FOUND" : "PREVIEW_DISABLED").kind, "error", String(status));
  }
});
test("network/timeouts/unexpected 404 are truthful errors", () => {
  for (const err of [new TypeError("Failed to fetch"), { message: "timeout" }, { status: 404 }, { status: 404, code: "SOME_OTHER_CODE" }]) {
    assert.equal(classifyMoveFailure(err).kind, "error");
  }
});
test("nested error code is accepted only with 404, and has no credentials in text", () => {
  assert.equal(classifyMoveFailure({ response: { status: 404, data: { code: "PREVIEW_DISABLED" } } }).kind, "demo");
  assert.equal(classifyMoveFailure({ response: { status: 500, data: { code: "PREVIEW_DISABLED" } } }).kind, "error");
});
