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

// Zen Connect events/community (EVT001-003, CIV006-007): account scope and late-response fencing for the screens that
// look events up by code, register, vote and sign up for volunteering.
import { accountScopeOf, accountLive, accountSettle } from "../src/v8/zen/home/extra/accountScope.mjs";
import { readFileSync } from "node:fs";

const src = (p) => readFileSync(new URL(`../src/v8/zen/home/extra/${p}`, import.meta.url), "utf8");
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

// A host context shaped like ZenHost: one immutable ctx per (account, boundary); a live host object behind the checks.
function host(boundary, who = user) {
  const live = { boundary, mounted: true };
  const ctx = {
    sessionBoundary: boundary,
    user: who,
    isLiveInstance: () => live.mounted && live.boundary !== null,
    isCurrentBoundary: (b) => live.boundary === b,
  };
  return { ctx, live, switchTo: (b, u = who) => { live.boundary = b; }, unmount: () => { live.mounted = false; } };
}

test("accountScopeOf: signed-in account is the host boundary; no user, no boundary or a malformed boundary fails closed", () => {
  assert.equal(accountScopeOf(host(A).ctx), A);
  assert.equal(accountScopeOf(host(A, null).ctx), null, "anonymous Zen screen has no account scope");
  assert.equal(accountScopeOf({ user }), null, "no host boundary on the context means no scope");
  assert.equal(accountScopeOf({ sessionBoundary: null, user }), null);
  assert.equal(accountScopeOf({ sessionBoundary: "not-a-session", user }), null);
  assert.equal(accountScopeOf(null), null);
});

test("accountLive: true only while the instance is mounted and its own boundary is still the live one", () => {
  const a = host(A);
  assert.equal(accountLive(a.ctx), true);
  a.switchTo(B);
  assert.equal(accountLive(a.ctx), false, "A's context is dead once the host is on B");
  const b = host(B);
  assert.equal(accountLive(b.ctx), true);
  b.unmount();
  assert.equal(accountLive(b.ctx), false, "an unmounted screen is not live");
  assert.equal(accountLive({}), false, "missing host checks fail closed");
  assert.equal(accountLive({ isLiveInstance: () => { throw new Error("x"); } }), false);
  assert.equal(accountLive({ isLiveInstance: () => true, isCurrentBoundary: () => { throw new Error("x"); } }), false);
});

test("accountSettle: a lookup or registration issued under A never settles after the account switches to B", async () => {
  const a = host(A);
  let settled = false;
  const p = accountSettle(a.ctx, tick(10).then(() => ({ item: { code: "EVT-A", title: "A private event" } })));
  p.then(() => { settled = true; }, () => { settled = true; });
  a.switchTo(B);
  await tick(40);
  assert.equal(settled, false, "B must never receive A's event lookup or message");

  const b = host(B);
  const value = await accountSettle(b.ctx, tick(5).then(() => "B-EVENT"));
  assert.equal(value, "B-EVENT", "the current account still receives its own result");

  const err = await accountSettle(b.ctx, Promise.reject(new Error("not a member"))).catch((e) => e.message);
  assert.equal(err, "not a member", "errors still reach the current account");
});

test("connectEvents: EVT001 lookup/registration state is scoped and fenced, and a refresh keeps the success message", () => {
  const events = src("connectEvents.jsx");
  assert.match(events, /useScopedState\(scope,/, "lookup, message and my-events state are per-account");
  assert.match(events, /const scope = accountScopeOf\(ctx\)/);
  assert.doesNotMatch(events, /const \[found, setFound\] = useState\(/, "found must not be raw session state");
  assert.doesNotMatch(events, /const \[msg, setMsg\] = useState\(/, "messages must not be raw session state");
  assert.match(events, /accountSettle\(ctx,/, "lookup, register and respond responses are fenced");
  assert.match(events, /look\(found\.code, \{ keepMessage: true \}\)/, "refreshing the card must not wipe the registration message");
});

test("org screens: CIV006/007 reads, actions and unsent form drafts are scoped to the account", () => {
  const org = src("org.jsx"); const work = src("orgWork.jsx");
  assert.match(org, /const scope = accountScopeOf\(ctx\)/);
  assert.match(org, /useScopedState\(scope, SP_IDLE\)/, "the organisation list and chosen organisation reset with the account");
  assert.match(org, /accountSettle\(ctx, Promise\.resolve\(\)\.then\(\(\) => ctx\.api\("\/api\/v8\/org\/spaces"\)\)\)/, "A's organisation list cannot land under B");
  assert.match(org, /useScopedState\(scope,/, "useGet rows are visible only under the current account");
  assert.match(org, /accountSettle\(ctx,/, "useGet drops a previous account's late rows");
  assert.match(org, /OrgAccountScope\.Provider/);
  assert.match(org, /useScopedState\(accountScopeOf\(ctx\), null\)/, "member action messages are per-account");
  assert.match(org, /const \[h, setH\] = useScopedState\(scope, ""\)/, "an unsent invitation handle is per-account");
  assert.match(work, /useScopedState\(accountScopeOf\(ctx\), null\)/, "useDo messages are per-account");
  assert.match(work, /accountSettle\(ctx, send\(ctx/, "a vote, sign-up or attendance result from another account is dropped");
  assert.match(work, /useScopedState\(scope,/, "unsent Make drafts and their errors are per-account");
});

test("HRM and EMP screens inherit the scoped hooks: every ORG-screen module reads through org.jsx/orgWork.jsx and defines none of its own", () => {
  const screens = ["orgOps.jsx", "orgHospitality.jsx", "orgStore.jsx", "orgBatch15.jsx", "orgBatch16.jsx", "orgSales.jsx"];
  for (const screen of screens) {
    const s = src(screen);
    assert.match(s, /import \{[^}]*useGet[^}]*\} from "\.\/org\.jsx"/, `${screen} reads through the scoped useGet`);
    assert.match(s, /import \{[^}]*useDo[^}]*\} from "\.\/orgWork\.jsx"/, `${screen} acts through the scoped useDo`);
    assert.doesNotMatch(s, /function useGet\(|function useDo\(/, `${screen} must not keep an unscoped local copy`);
  }
  const org = src("org.jsx");
  assert.match(org, /export function useGet\(path, space, deps\)/);
  assert.match(src("orgWork.jsx"), /export function useDo\(/);
});
