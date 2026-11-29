// R4 P1-01: account-private Connect state is visible only under the scope that wrote it, decided at render time.
import test from "node:test";
import assert from "node:assert/strict";
import { ANON_SCOPE, scopeOf, visibleScoped, nextScoped } from "../src/v8/connect/connect-scoped-state.mjs";
import { accountScopeOf, accountLive, accountSettle } from "../src/v8/zen/home/extra/accountScope.mjs";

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

// EVT001-003 / CIV006-007: Events and Community screens take their scope from the host session boundary and drop a
// response issued under the account that has since gone away.
function hostCtx({ live = true, boundary = A, host = A } = {}) {
  const state = { live, host };
  return {
    state,
    ctx: { user, sessionBoundary: boundary, isLiveInstance: () => state.live, isCurrentBoundary: (b) => b === state.host },
  };
}

test("accountScopeOf is the host boundary for the signed-in account and null when either side is missing", () => {
  assert.equal(accountScopeOf({ user, sessionBoundary: A }), A);
  assert.equal(accountScopeOf({ user, sessionBoundary: B }), B);
  assert.equal(accountScopeOf({ user }), null, "no boundary");
  assert.equal(accountScopeOf({ sessionBoundary: A }), null, "no user");
  assert.equal(accountScopeOf({}), null);
});

test("accountLive fails closed on unmount, a switched boundary, or missing and throwing host callbacks", () => {
  const { ctx, state } = hostCtx();
  assert.equal(accountLive(ctx), true);
  state.live = false;
  assert.equal(accountLive(ctx), false, "unmounted");
  state.live = true;
  state.host = B;
  assert.equal(accountLive(ctx), false, "boundary switched to B");
  assert.equal(accountLive({}), false, "no host callbacks");
  assert.equal(accountLive({ isLiveInstance: () => { throw new Error("boom"); } }), false, "throwing callback");
});

test("a lookup or registration resolved under A never settles after the switch to B", async () => {
  const { ctx, state } = hostCtx();
  let settled = false;
  accountSettle(ctx, new Promise((r) => setTimeout(() => r("A-EVENT"), 10))).then(() => { settled = true; });
  state.host = B;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(settled, false);
});

test("a failure raised under A never surfaces under B, and a dead context holds instead of settling", async () => {
  const { ctx, state } = hostCtx();
  let rejected = false;
  accountSettle(ctx, Promise.reject(new Error("A-ERROR"))).catch(() => { rejected = true; });
  state.host = B;
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(rejected, false);

  const dead = hostCtx({ live: false });
  let deadSettled = false;
  accountSettle(dead.ctx, Promise.resolve(1)).then(() => { deadSettled = true; });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(deadSettled, false);
});

test("a live context settles with its own value or error", async () => {
  const { ctx } = hostCtx();
  assert.equal(await accountSettle(ctx, Promise.resolve(42)), 42);
  await assert.rejects(accountSettle(ctx, Promise.reject(new Error("boom"))), /boom/);
});
