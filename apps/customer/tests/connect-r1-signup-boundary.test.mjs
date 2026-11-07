// R1 session-boundary regression: a phone-signup completion must establish a fresh, valid Connect session boundary.
// Reducer contract (pure) plus a source-contract check that handleSignupComplete dispatches it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  authReducer, initialAuthState, selectBoundary, isCurrentBoundary, isValidSessionId, AUTH_PHASES,
} from "../src/v8/connect/connect-auth-lifecycle.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const app = readFileSync(join(root, "src", "App.jsx"), "utf8");

const OLD = "session-" + "a".repeat(32);
const NEW = "session-" + "b".repeat(32);
const user = { public_username: "newuser" };

test("signup completion dispatch mints a new boundary and rotates the epoch", () => {
  let s = initialAuthState();
  s = authReducer(s, { type: "SESSION_ESTABLISHED", user: { public_username: "old" }, sessionId: OLD, reason: "otp" });
  const before = s.epoch;
  s = authReducer(s, { type: "SESSION_ESTABLISHED", user, sessionId: NEW, reason: "register" });
  assert.equal(s.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(selectBoundary(s), NEW);
  assert.ok(s.epoch > before, "epoch must advance");
  assert.equal(isCurrentBoundary(s, OLD), false, "old boundary must not be current");
});

test("signup completion without a valid session id fails closed", () => {
  const s = authReducer(initialAuthState(), { type: "SESSION_ESTABLISHED", user, sessionId: "not-a-session", reason: "register" });
  assert.equal(selectBoundary(s), null);
  assert.equal(isValidSessionId("not-a-session"), false);
});

test("App.jsx handleSignupComplete dispatches SESSION_ESTABLISHED with a fresh opaque id", () => {
  const start = app.indexOf("const handleSignupComplete = (data) => {");
  assert.ok(start >= 0, "handleSignupComplete present");
  const body = app.slice(start, app.indexOf("\n  };", start));
  assert.match(body, /dispatchConnectAuth\(\{\s*type: "SESSION_ESTABLISHED"/);
  assert.match(body, /sessionId: createOpaqueSessionId\(\)/);
  assert.match(body, /reason: "register"/);
  assert.doesNotMatch(body, /sessionToken|token:\s*data\.token\s*\}/, "no token exposure in dispatch");
});
