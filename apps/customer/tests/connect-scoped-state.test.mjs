// R4 P1-01: account-private Connect state is visible only under the scope that wrote it, decided at render time.
import test from "node:test";
import assert from "node:assert/strict";
import { ANON_SCOPE, scopeOf, visibleScoped, nextScoped } from "../src/v8/connect/connect-scoped-state.mjs";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const A2 = "session-aaaaaaaa-0000-4000-8000-000000000003"; // same account, fresh sign-in
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const ROWS0 = [];

test("scopeOf: boundary + user is the boundary; signed out is anonymous; every mismatch fails closed", () => {
  assert.equal(scopeOf(A, user), A);
  assert.equal(scopeOf(null, null), ANON_SCOPE);
  assert.equal(scopeOf(A, null), null, "boundary without a user");
  assert.equal(scopeOf(null, user), null, "user without a boundary");
  assert.equal(scopeOf(undefined, user), null);
});

test("rows written under A are not visible under B, A2 (same account, new sign-in), anonymous or a null scope", () => {
  const slot = { scope: A, v: [{ id: 1, content: "ACCOUNT-A-POST" }] };
  assert.equal(visibleScoped(slot, A, ROWS0).length, 1);
  for (const other of [B, A2, ANON_SCOPE, null]) assert.equal(visibleScoped(slot, other, ROWS0), ROWS0, `scope ${String(other)}`);
});

test("loading, empty and error slots written under A never carry A's information into B", () => {
  const loading = { scope: A, v: null }; const empty = { scope: A, v: [] };
  const error = { scope: A, v: "Couldn't load alice's feed" };
  assert.equal(visibleScoped(loading, B, "INITIAL"), "INITIAL");
  assert.equal(visibleScoped(empty, B, "INITIAL"), "INITIAL");
  assert.equal(visibleScoped(error, B, ""), "", "A's error text is not shown to B");
});

test("updaters only see same-scope prior values: B can never merge into A's rows", () => {
  const slot = { scope: A, v: [{ id: 1 }] };
  const merged = nextScoped(slot, B, (cur) => [...cur, { id: 9 }], ROWS0);
  assert.deepEqual(merged, { scope: B, v: [{ id: 9 }] });
  assert.equal(visibleScoped(merged, A, ROWS0), ROWS0, "and A's rows are gone, not resurrected");
});

test("rapid switching A -> B -> A2 -> B: only the writer's own scope ever reads its rows", () => {
  let slot = { scope: A, v: ["A-ROW"] };
  const reads = [];
  for (const scope of [B, A2, B, A2, B]) reads.push(visibleScoped(slot, scope, ROWS0).length);
  assert.deepEqual(reads, [0, 0, 0, 0, 0]);
  slot = nextScoped(slot, B, ["B-ROW"], ROWS0);
  assert.deepEqual(visibleScoped(slot, B, ROWS0), ["B-ROW"]);
  assert.equal(visibleScoped(slot, A, ROWS0), ROWS0);
  assert.equal(visibleScoped(slot, A2, ROWS0), ROWS0);
});

test("a write made while the scope is null is never visible to any scope", () => {
  const slot = nextScoped({ scope: A, v: ["x"] }, null, ["leak"], ROWS0);
  for (const s of [A, B, ANON_SCOPE, null]) assert.equal(visibleScoped(slot, s, ROWS0), ROWS0);
});

test("anonymous rows are not visible to a signed-in scope and vice versa", () => {
  const anon = { scope: ANON_SCOPE, v: ["PUBLIC"] };
  assert.equal(visibleScoped(anon, A, ROWS0), ROWS0);
  assert.deepEqual(visibleScoped({ scope: A, v: ["PRIVATE"] }, ANON_SCOPE, ROWS0), ROWS0);
});
