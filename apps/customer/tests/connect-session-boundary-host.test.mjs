// Host-to-consumer boundary contract. The host (App.jsx via connect-auth-lifecycle) is the sole generator of session boundaries;
// the Connect consumer accepts only a valid opaque id (boundaryOf) and treats anything else as no scope.
import test from "node:test";
import assert from "node:assert/strict";
import { boundaryOf } from "../src/v8/connect/connect-request-gate.mjs";
import { createOpaqueSessionId, isValidSessionId } from "../src/v8/connect/connect-auth-lifecycle.mjs";

test("host-generated boundaries are valid and accepted unchanged by the consumer", () => {
  const id = createOpaqueSessionId();
  assert.equal(isValidSessionId(id), true);
  assert.equal(boundaryOf(id), id);
});

test("consecutive host boundaries are distinct", () => {
  assert.notEqual(createOpaqueSessionId(), createOpaqueSessionId());
});

test("the consumer never derives a scope from a username or other non-session value", () => {
  for (const v of ["alice", "Alice", "@alice", "me", "", null, undefined]) assert.equal(boundaryOf(v), null);
  assert.equal(boundaryOf(`${createOpaqueSessionId()}alice`), null, "a username suffix invalidates an otherwise valid id");
});
