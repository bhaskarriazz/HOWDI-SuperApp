import test from "node:test";
import assert from "node:assert/strict";
import { createSessionBoundary } from "../src/v8/connect/message-list-state.mjs";

const UUID = (n) => `session-${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const seq = () => { let n = 0; return () => UUID(++n); };
const alice = { public_username: "Alice" };
const bob = { public_username: "bob" };

test("same boundary for the same account and epoch", () => {
  const b = createSessionBoundary(seq());
  assert.equal(b(alice, 1), b(alice, 1));
});
test("account switch rotates", () => {
  const b = createSessionBoundary(seq());
  const a = b(alice, 1); const c = b(bob, 1);
  assert.notEqual(a, c);
});
test("sign-out returns null and fresh sign-in issues a new boundary", () => {
  const b = createSessionBoundary(seq());
  const first = b(alice, 1);
  assert.equal(b(null, 2), null);
  assert.notEqual(b(alice, 3), first);
});
test("same username, new authentication (epoch change) rotates", () => {
  const b = createSessionBoundary(seq());
  const first = b(alice, 1);
  const second = b(alice, 2);
  assert.notEqual(first, second);
});
test("public username is never the scope value", () => {
  const b = createSessionBoundary(seq());
  const id = b(alice, 1);
  assert.doesNotMatch(id, /alice/i);
});
test("a failed generator yields null, never a reused or username-derived id", () => {
  const b = createSessionBoundary(() => { throw new Error("no crypto"); });
  assert.equal(b(alice, 1), null);
});
test("stale-response guard: a value captured before rotation no longer matches", () => {
  const b = createSessionBoundary(seq());
  const captured = b(alice, 1);
  const current = b(alice, 2);
  assert.notEqual(captured, current, "responses tagged with captured must be discarded");
});
