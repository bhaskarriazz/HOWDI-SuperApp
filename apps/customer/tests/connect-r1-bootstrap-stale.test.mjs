// R1 bootstrap regression: a late /api/connect/bootstrap response must never commit into a different session boundary,
// and account-scoped bootstrap state is cleared on boundary change or rejection. Behavioural gate checks plus
// source-contract checks on the protected App.jsx wiring.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { settleIfCurrent, mayStartRequest } from "../src/v8/connect/connect-request-gate.mjs";
import { authReducer, initialAuthState, selectBoundary } from "../src/v8/connect/connect-auth-lifecycle.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "..", "src", "App.jsx"), "utf8");
const A = "session-" + "a".repeat(32);
const B = "session-" + "b".repeat(32);

test("late bootstrap from boundary A never settles after rotation to B", async () => {
  let s = authReducer(initialAuthState(), { type: "SESSION_ESTABLISHED", user: { public_username: "alice" }, sessionId: A, reason: "otp" });
  const ref = { current: selectBoundary(s) };
  let late; const pending = new Promise((r) => { late = r; });
  let committed = null;
  const settled = settleIfCurrent(ref.current, () => ref.current, pending).then((v) => { committed = v; });
  // rotation: signup completion establishes B
  s = authReducer(s, { type: "SESSION_ESTABLISHED", user: { public_username: "bob" }, sessionId: B, reason: "register" });
  ref.current = selectBoundary(s);
  late({ profile: { public_username: "alice" } });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(committed, null, "stale response must not settle");
});

test("bootstrap for the current boundary still settles", async () => {
  const ref = { current: A };
  const v = await settleIfCurrent(A, () => ref.current, Promise.resolve({ ok: 1 }));
  assert.deepEqual(v, { ok: 1 });
});

test("bootstrap for a rejected (null) boundary does not settle", async () => {
  let s = authReducer(initialAuthState(), { type: "SESSION_ESTABLISHED", user: { public_username: "alice" }, sessionId: A, reason: "otp" });
  const ref = { current: A };
  let committed = null;
  const p = settleIfCurrent(A, () => ref.current, Promise.resolve({ profile: {} })).then((v) => { committed = v; });
  s = authReducer(s, { type: "SESSION_REJECTED", reason: "expired" });
  ref.current = selectBoundary(s);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(committed, null);
});

test("signed-in request with no valid boundary is not started", () => {
  assert.equal(mayStartRequest({ signedIn: true, boundary: null }), false);
  assert.equal(mayStartRequest({ signedIn: true, boundary: "token-looking-value" }), false);
  assert.equal(mayStartRequest({ signedIn: true, boundary: A }), true);
});

test("App.jsx loadConnectBootstrap is boundary-gated and uses settleIfCurrent", () => {
  const start = app.indexOf("const loadConnectBootstrap=async()=>{");
  const body = app.slice(start, app.indexOf("\n  };", start));
  assert.match(body, /const scope=connectBoundaryRef\.current;/);
  assert.match(body, /mayStartRequest\(\{signedIn:Boolean\(currentUser\),boundary:scope\}\)/);
  assert.match(body, /settleIfCurrent\(scope,\(\)=>connectBoundaryRef\.current,connectApi\(`\/api\/connect\/bootstrap`\)\)/);
});

test("App.jsx clears account-scoped bootstrap state on boundary change", () => {
  assert.match(app, /useEffect\(\(\)=>\{\s*setConnectBootstrap\(\{people:\[\],communities:\[\],profile:null,membership:null,unread_notifications:0\}\);\s*setConnectSavedPosts\(\{\}\);\s*setConnectFollowing\(\{\}\);\s*\},\[connectSessionBoundary\]\);/);
});

test("no token is placed in the auth boundary state or its dispatch", () => {
  const dispatches = app.match(/dispatchConnectAuth\(\{[^}]*\}\)/g) || [];
  assert.ok(dispatches.length >= 5);
  for (const d of dispatches) assert.doesNotMatch(d, /\btoken\s*:|\.token\b|sessionToken/, d);
});
