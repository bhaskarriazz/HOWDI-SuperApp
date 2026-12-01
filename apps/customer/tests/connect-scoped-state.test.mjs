// R4 P1-01: account-private Connect state is visible only under the scope that wrote it, decided at render time.
import test from "node:test";
import assert from "node:assert/strict";
import { ANON_SCOPE, scopeOf, visibleScoped, nextScoped } from "../src/v8/connect/connect-scoped-state.mjs";
import { accountScopeOf, accountLive, accountSettle, orgGuard, orgLive, orgScopeOf, orgSettle } from "../src/v8/zen/home/extra/accountScope.mjs";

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

// ORG006/ORG007/HRM009/HRM011/EMP002-005: one account may open several organisations, so private rows, drafts and
// action messages are keyed by the account boundary AND the selected organisation.
const OA = "org-alpha";
const OB = "org-beta";
const ORG_ROWS0 = [];
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

test("orgScopeOf: account boundary plus selected organisation, and nothing when either is missing", () => {
  const { ctx } = hostCtx();
  assert.equal(orgScopeOf(ctx, OA), `${A}::org:${OA}`);
  assert.equal(orgScopeOf(ctx, OA), orgScopeOf(hostCtx().ctx, OA), "same account and organisation is the same key");
  assert.notEqual(orgScopeOf(ctx, OA), orgScopeOf(ctx, OB), "organisation A is not organisation B");
  for (const bad of [null, undefined, "", "   ", "org alpha", 42, {}]) assert.equal(orgScopeOf(ctx, bad), null, `organisation ${String(bad)}`);
  assert.equal(orgScopeOf({ ...ctx, user: null }, OA), null, "no account: no organisation scope");
  assert.equal(orgScopeOf({ ...ctx, sessionBoundary: null }, OA), null, "no boundary: no organisation scope");
});

test("rows, drafts and messages written in Organisation A never appear in B of the same account", () => {
  const ctx = hostCtx().ctx;
  const a = orgScopeOf(ctx, OA);
  const b = orgScopeOf(ctx, OB);
  const rows = nextScoped(null, a, ["A-MEMBER"], ORG_ROWS0);
  assert.deepEqual(visibleScoped(rows, a, ORG_ROWS0), ["A-MEMBER"]);
  assert.deepEqual(visibleScoped(rows, b, ORG_ROWS0), ORG_ROWS0, "first render in B shows nothing of A");
  const draft = nextScoped(null, a, "invite @a-private", "");
  assert.equal(visibleScoped(draft, b, ""), "", "A's unsent draft is not in B's form");
  const message = nextScoped(null, a, { ok: true, t: "Approved." }, null);
  assert.equal(visibleScoped(message, b, null), null, "A's action message is not shown in B");
  const other = nextScoped(null, orgScopeOf(hostCtx({ boundary: B }).ctx, OA), ["B-ACCOUNT"], ORG_ROWS0);
  assert.deepEqual(visibleScoped(other, a, ORG_ROWS0), ORG_ROWS0, "another account's organisation with the same code");
});

test("orgLive: only the same mounted screen, account and organisation", () => {
  const { ctx, state } = hostCtx();
  const sel = { org: OA };
  assert.equal(orgLive(ctx, OA, () => sel.org), true);
  assert.equal(orgLive(ctx, OB, () => sel.org), false, "B is not selected");
  sel.org = OB;
  assert.equal(orgLive(ctx, OA, () => sel.org), false, "organisation switched A to B");
  assert.equal(orgLive(ctx, OB, () => sel.org), true, "B is now the selected organisation");
  sel.org = null;
  assert.equal(orgLive(ctx, OB, () => sel.org), false, "no organisation selected");
  state.host = B;
  sel.org = OA;
  assert.equal(orgLive(ctx, OA, () => sel.org), false, "account switched, same organisation code");
  state.live = false;
  assert.equal(orgLive(ctx, OA, () => sel.org), false, "unmounted");
  assert.equal(orgLive(hostCtx().ctx, OA, () => { throw new Error("picker gone"); }), false, "failing getter fails closed");
});

test("a lookup issued in Organisation A never settles after a switch, same account or not", async () => {
  const { ctx, state } = hostCtx();
  const sel = { org: OA };
  let settled = false;
  orgSettle(ctx, OA, () => sel.org, delay(10).then(() => "A-ROWS")).then(() => { settled = true; }, () => { settled = true; });
  sel.org = OB;
  await delay(40);
  assert.equal(settled, false, "A to B in the same account must not write");
  assert.equal(await orgSettle(ctx, OB, () => sel.org, Promise.resolve("B-ROWS")), "B-ROWS", "the live organisation still settles");
  state.host = A;
  let account = false;
  orgSettle(ctx, OB, () => sel.org, delay(10).then(() => "B-ROWS")).then(() => { account = true; }, () => { account = true; });
  state.host = B;
  await delay(40);
  assert.equal(account, false, "an account switch also drops the result");
});

test("a write is refused before it is sent once the organisation or the account changed", () => {
  const { ctx, state } = hostCtx();
  const sel = { org: OA };
  assert.doesNotThrow(() => orgGuard(ctx, OA, () => sel.org));
  assert.throws(() => orgGuard(ctx, OB, () => sel.org), (e) => e.status === 409 && e.code === "STALE_SESSION", "organisation A to B");
  sel.org = null;
  assert.throws(() => orgGuard(ctx, OA, () => sel.org), (e) => e.code === "STALE_SESSION", "no organisation selected");
  sel.org = OA;
  state.host = B;
  assert.throws(() => orgGuard(ctx, OA, () => sel.org), (e) => e.code === "STALE_SESSION", "account A to B");
  state.host = A;
  state.live = false;
  assert.throws(() => orgGuard(ctx, OA, () => sel.org), (e) => e.code === "STALE_SESSION", "unmounted screen");
});

// A submit that is still in flight in Organisation A must not disable B's form: `busy` is per-scope state too.
// Mounted through the real screen (mini-dom): Frame's own organisation picker switches A to B under a pending submit.
test("mounted: a submit pending in Organisation A never leaves Organisation B's form disabled", async () => {
  const { installDom, find, dispatch } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const { frame, Make } = await loadModule("./src/v8/zen/home/extra/orgWork.jsx");
  const { act, createElement: h } = React;

  const SPACES = [{ code: "ORG-A", name: "Alpha" }, { code: "ORG-B", name: "Beta" }];
  let issued = 0;
  const api = (path) => (path === "/api/v8/org/spaces"
    ? Promise.resolve({ spaces: SPACES })
    : (issued += 1, new Promise(() => {}))); // the branch POST stays in flight for the whole test
  const ctx = { user, sessionBoundary: A, api, requireLogin: () => {}, isLiveInstance: () => true, isCurrentBoundary: (b) => b === A };
  const Body = () => h(Make, {
    title: "Add a branch", ok: "Branch added.", done() {},
    run: (v) => ctx.api("/api/v8/org/branches", v),
    fields: [{ k: "kind", label: "Kind", options: [["main", "Main"]] }],
  });
  const Screen = frame("ORG006", "Branch setup", Body);

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); });
  const chip = (name) => find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === name);
  const form = () => find(container, (n) => n.nodeType === 1 && n.tagName === "FORM");
  const save = () => find(form(), (n) => n.nodeType === 1 && n.tagName === "BUTTON");
  const saveText = () => save().textContent.trim();
  const saveDisabled = () => save().disabled === true || save().hasAttribute("disabled");

  await act(async () => { root.render(h(Screen, { ctx, params: {}, back() {}, go() {} })); });
  await flush();
  assert.ok(chip("Alpha") && chip("Beta"), "both organisations are offered by Frame's picker");
  await act(async () => { dispatch(container, chip("Alpha"), "click"); });
  await flush();
  assert.equal(saveText(), "Save", "A's form starts usable");

  await act(async () => { dispatch(container, form(), "submit"); });
  assert.equal(issued, 1, "the submit was sent once, under Organisation A");
  assert.equal(saveText(), "Saving…", "A's form reports its own request in flight");
  assert.equal(saveDisabled(), true);

  await act(async () => { dispatch(container, chip("Beta"), "click"); });
  await flush();
  assert.equal(saveText(), "Save", "B's form is not stuck on A's pending submit");
  assert.equal(saveDisabled(), false, "B's form can be used while A's request is still pending");

  await act(async () => { dispatch(container, chip("Alpha"), "click"); });
  await flush();
  assert.equal(saveText(), "Save", "returning to A does not restore a submit that can never settle");

  await act(async () => { root.unmount(); document.body.removeChild(container); });
});

test("deferred accountSettle and orgSettle never invoke the request callback once account, organisation or effect liveness changes", async () => {
  const { ctx, state } = hostCtx();
  let calls = 0;
  let settled = false;
  accountSettle(ctx, () => { calls += 1; return Promise.resolve("A"); }).then(() => { settled = true; });
  state.host = B;
  await delay(20);
  assert.equal(calls, 0, "account A->B before microtask dispatches zero requests");
  assert.equal(settled, false);

  state.host = A;
  let effectLive = true;
  accountSettle(ctx, () => { calls += 1; return Promise.resolve("A"); }, () => effectLive).then(() => { settled = true; });
  effectLive = false;
  await delay(20);
  assert.equal(calls, 0, "effect cleanup before microtask dispatches zero requests");
  assert.equal(settled, false);

  const sel = { org: OA };
  orgSettle(ctx, OA, () => sel.org, () => { calls += 1; return Promise.resolve("OA"); }).then(() => { settled = true; });
  sel.org = OB;
  await delay(20);
  assert.equal(calls, 0, "organisation A->B before microtask dispatches zero requests");
  assert.equal(settled, false);

  assert.equal(await orgSettle(ctx, OB, () => sel.org, () => { calls += 1; return Promise.resolve("OB"); }), "OB");
  assert.equal(calls, 1, "live organisation dispatches once and settles");
});
