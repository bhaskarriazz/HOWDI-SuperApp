// Host auth lifecycle reducer: transition rules required by CW2 (atomic epoch, explicit reasons, rotation on new
// sessions, immediate invalidation, no rotation on hydration/profile/refresh, hydration idempotence, no boundary while
// unvalidated, stale-response rejection).
import test from "node:test";
import assert from "node:assert/strict";
import {
  AUTH_PHASES, AUTH_REASONS, authReducer, initialAuthState, isCurrentBoundary, selectBoundary, isValidSessionId,
} from "../src/v8/connect/connect-auth-lifecycle.mjs";

const UUID = (n) => `session-${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const alice = { public_username: "Alice", headline: "a" };
const aliceUpdated = { public_username: "alice", headline: "b" };
const bob = { public_username: "bob" };
const run = (state, ...actions) => actions.reduce(authReducer, state);

test("restored session is hydrating with no usable boundary", () => {
  const s = initialAuthState({ user: alice, token: "t" });
  assert.equal(s.phase, AUTH_PHASES.HYDRATING);
  assert.equal(selectBoundary(s), null);
});

test("no saved token means signed out with no boundary", () => {
  const s = initialAuthState({ user: alice, token: "" });
  assert.equal(s.phase, AUTH_PHASES.SIGNED_OUT);
  assert.equal(selectBoundary(s), null);
});

test("first validation of a restored session mints a boundary without bumping the epoch", () => {
  const s0 = initialAuthState({ user: alice, token: "t" });
  const s1 = run(s0, { type: "SESSION_REVALIDATED", user: alice, sessionId: UUID(1) });
  assert.equal(s1.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(selectBoundary(s1), UUID(1));
  assert.equal(s1.epoch, s0.epoch);
});

test("hydration is idempotent: repeated validation of the same user keeps boundary and epoch", () => {
  const s0 = initialAuthState({ user: alice, token: "t" });
  const s1 = run(s0, { type: "SESSION_REVALIDATED", user: alice, sessionId: UUID(1) });
  const s2 = authReducer(s1, { type: "SESSION_REVALIDATED", user: alice, sessionId: UUID(2) });
  assert.equal(selectBoundary(s2), UUID(1));
  assert.equal(s2.epoch, s1.epoch);
});

test("fresh sign-in mints a new boundary and bumps the epoch", () => {
  const s0 = initialAuthState();
  const s1 = run(s0, { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  assert.equal(selectBoundary(s1), UUID(1));
  assert.equal(s1.epoch, 1);
  assert.equal(s1.reason, AUTH_REASONS.SIGN_IN);
});

test("same-username reauthentication rotates the boundary", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "SESSION_ESTABLISHED", user: aliceUpdated, sessionId: UUID(2), reason: AUTH_REASONS.SIGN_IN });
  assert.notEqual(selectBoundary(s2), selectBoundary(s1));
  assert.equal(s2.epoch, s1.epoch + 1);
});

test("register and OTP also establish a new session with explicit reasons", () => {
  const r = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.REGISTER });
  const o = run(r, { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(2), reason: AUTH_REASONS.OTP });
  assert.equal(r.reason, AUTH_REASONS.REGISTER);
  assert.equal(o.reason, AUTH_REASONS.OTP);
  assert.notEqual(selectBoundary(o), selectBoundary(r));
});

test("logout invalidates the boundary immediately", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "SESSION_REJECTED", reason: AUTH_REASONS.LOGOUT });
  assert.equal(s2.phase, AUTH_PHASES.SIGNED_OUT);
  assert.equal(selectBoundary(s2), null);
  assert.equal(isCurrentBoundary(s2, UUID(1)), false);
});

test("expiry invalidates the boundary immediately", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "SESSION_REJECTED", reason: AUTH_REASONS.EXPIRED });
  assert.equal(selectBoundary(s2), null);
  assert.equal(s2.reason, AUTH_REASONS.EXPIRED);
});

test("account switch rotates the boundary", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "SESSION_ESTABLISHED", user: bob, sessionId: UUID(2), reason: AUTH_REASONS.SIGN_IN });
  assert.equal(selectBoundary(s2), UUID(2));
});

test("profile updates never rotate", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "PROFILE_UPDATED", user: aliceUpdated });
  assert.equal(selectBoundary(s2), UUID(1));
  assert.equal(s2.epoch, s1.epoch);
  assert.equal(s2.user, aliceUpdated);
});

test("same-session token refresh never rotates", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "TOKEN_REFRESHED" });
  assert.equal(s2, s1);
});

test("a late validation after sign-out cannot revive the session", () => {
  const s1 = run(initialAuthState({ user: alice, token: "t" }), { type: "SESSION_REJECTED", reason: AUTH_REASONS.MISSING_TOKEN });
  const s2 = authReducer(s1, { type: "SESSION_REVALIDATED", user: alice, sessionId: UUID(9) });
  assert.equal(s2.phase, AUTH_PHASES.SIGNED_OUT);
  assert.equal(selectBoundary(s2), null);
});

test("no usable boundary while hydrating, even after an earlier boundary existed", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  assert.equal(isCurrentBoundary(s1, UUID(1)), true);
  assert.equal(selectBoundary(initialAuthState({ user: alice, token: "t" })), null);
});

test("stale-response rejection: an old boundary is not current after rotation", () => {
  const s1 = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(1), reason: AUTH_REASONS.SIGN_IN });
  const s2 = run(s1, { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(2), reason: AUTH_REASONS.SIGN_IN });
  assert.equal(isCurrentBoundary(s2, UUID(1)), false);
  assert.equal(isCurrentBoundary(s2, UUID(2)), true);
});

test("failed boundary generation fails closed: signed in but no usable boundary", () => {
  const s = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: null, reason: AUTH_REASONS.SIGN_IN });
  assert.equal(s.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(selectBoundary(s), null);
});

test("malformed session IDs are never accepted as boundaries", () => {
  assert.equal(isValidSessionId("session-abc"), false);
  assert.equal(isValidSessionId(UUID(1)), true);
  const s = run(initialAuthState(), { type: "SESSION_ESTABLISHED", user: alice, sessionId: "not-a-session", reason: AUTH_REASONS.SIGN_IN });
  assert.equal(selectBoundary(s), null);
});

test("the reducer is pure: identical inputs give identical outputs", () => {
  const a = initialAuthState({ user: alice, token: "t" });
  const action = { type: "SESSION_REVALIDATED", user: alice, sessionId: UUID(1) };
  assert.deepEqual(authReducer(a, action), authReducer(a, action));
});

// Regression: one logical establishment per credential exchange. A duplicate dispatch would bump the epoch twice
// and rotate the boundary twice for a single sign-in or registration.
test("one sign-in is exactly one establishment: epoch +1 and reason sign_in", () => {
  const s0 = initialAuthState();
  const s1 = authReducer(s0, { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(10), reason: AUTH_REASONS.SIGN_IN });
  assert.equal(s1.epoch, s0.epoch + 1);
  assert.equal(s1.reason, AUTH_REASONS.SIGN_IN);
  assert.equal(selectBoundary(s1), UUID(10));
});

test("one registration is exactly one establishment: epoch +1 and reason register", () => {
  const s0 = initialAuthState();
  const s1 = authReducer(s0, { type: "SESSION_ESTABLISHED", user: alice, sessionId: UUID(11), reason: AUTH_REASONS.REGISTER });
  assert.equal(s1.epoch, s0.epoch + 1);
  assert.equal(s1.reason, AUTH_REASONS.REGISTER);
  assert.notEqual(selectBoundary(s1), selectBoundary(s0));
});

test("App.jsx: login dispatches one sign_in transition and registration dispatches one register transition", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const { dirname, join } = await import("node:path");
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "..", "src", "App.jsx"), "utf8");
  const block = (start, end) => {
    const a = src.indexOf(start);
    const b = src.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a, `block not found: ${start}`);
    return src.slice(a, b);
  };
  const count = (text, re) => (text.match(re) || []).length;
  const login = block("const handleLogin = async", "const handleRegister = async");
  const register = block("const handleRegister = async", "const handleOtpSuccess = ");
  const est = /type: "SESSION_ESTABLISHED"/g;
  assert.equal(count(login, est), 1, "login must establish exactly once");
  assert.equal(count(login, /reason: "sign_in"/g), 1);
  assert.equal(count(login, /reason: "register"/g), 0, "login must not carry the register reason");
  assert.equal(count(register, est), 1, "registration must establish exactly once");
  assert.equal(count(register, /reason: "register"/g), 1);
});

test("registration with phone-only fallback establishes session, onboarding handle claim preserves boundary", () => {
  const newUser = { full_name: "Kisan User", phone: "9876543210", public_username: null };
  const s0 = initialAuthState();
  const s1 = authReducer(s0, { type: "SESSION_ESTABLISHED", user: newUser, sessionId: UUID(20), reason: AUTH_REASONS.REGISTER });
  assert.equal(s1.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(s1.account, "9876543210");
  assert.equal(selectBoundary(s1), UUID(20));

  // Onboarding Step 1: user claims @kisan handle with matching phone
  const withHandle = { ...newUser, public_username: "@kisan" };
  const s2 = authReducer(s1, { type: "PROFILE_UPDATED", user: withHandle });
  assert.equal(s2.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(s2.account, "@kisan");
  assert.equal(selectBoundary(s2), UUID(20), "boundary must not rotate on onboarding handle claim");
  assert.equal(s2.epoch, s1.epoch, "epoch must not change on onboarding handle claim");
});

test("cross-account isolation: profile update with a different account signs out immediately", () => {
  const aliceAcc = { phone: "9876543210", public_username: "@alice" };
  const bobAcc = { phone: "9123456789", public_username: "@bob" };
  const s1 = authReducer(initialAuthState(), { type: "SESSION_ESTABLISHED", user: aliceAcc, sessionId: UUID(25), reason: AUTH_REASONS.SIGN_IN });
  assert.equal(s1.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(selectBoundary(s1), UUID(25));

  // Attacker attempts to inject bob's identity into alice's session
  const s2 = authReducer(s1, { type: "PROFILE_UPDATED", user: bobAcc });
  assert.equal(s2.phase, AUTH_PHASES.SIGNED_OUT);
  assert.equal(selectBoundary(s2), null, "boundary must be revoked immediately");
  assert.equal(s2.reason, AUTH_REASONS.INVALID_ID);
});

test("cross-account tampering: handle mismatch with spoofed phone is rejected", () => {
  const aliceAcc = { phone: "9876543210", public_username: "@alice" };
  const spoofedBob = { phone: "9876543210", public_username: "@bob" };
  const s1 = authReducer(initialAuthState(), { type: "SESSION_ESTABLISHED", user: aliceAcc, sessionId: UUID(30), reason: AUTH_REASONS.SIGN_IN });

  const s2 = authReducer(s1, { type: "PROFILE_UPDATED", user: spoofedBob });
  assert.equal(s2.phase, AUTH_PHASES.SIGNED_OUT);
  assert.equal(selectBoundary(s2), null);
  assert.equal(s2.reason, AUTH_REASONS.INVALID_ID);
});

test("rehydration with phone fallback revalidates into canonical handle without boundary disruption", () => {
  const phoneOnly = { phone: "9876543210", public_username: null };
  const s0 = initialAuthState({ user: phoneOnly, token: "saved_token" });
  assert.equal(s0.phase, AUTH_PHASES.HYDRATING);
  assert.equal(s0.account, "9876543210");

  const validatedWithHandle = { phone: "9876543210", public_username: "@kisan" };
  const s1 = authReducer(s0, { type: "SESSION_REVALIDATED", user: validatedWithHandle, sessionId: UUID(40) });
  assert.equal(s1.phase, AUTH_PHASES.SIGNED_IN);
  assert.equal(s1.account, "@kisan");
  assert.equal(selectBoundary(s1), UUID(40));
  assert.equal(s1.epoch, s0.epoch);
});
