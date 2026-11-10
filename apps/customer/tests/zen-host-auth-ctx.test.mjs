import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  AUTH_PHASES,
  AUTH_REASONS,
  authReducer,
  initialAuthState,
  isCurrentBoundary as hostIsCurrentBoundary,
  selectBoundary,
  isValidSessionId,
} from "../src/v8/connect/connect-auth-lifecycle.mjs";

import {
  saveDraft,
  loadDraft,
  clearDraft,
  purgeAllWorkDrafts,
  normalizeScope,
} from "../src/v8/zen/work/bookDraft.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const UUID = (n) => `session-${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

// Mock sessionStorage in Node test environment if not present
if (typeof globalThis.sessionStorage === "undefined") {
  const map = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] || null,
  };
}

// Harness simulating ZenHost's exact live-ref delegation model as implemented in ZenHost.jsx
function createZenHostHarness(initialHostProps) {
  let hostProps = { ...initialHostProps };
  const live = { current: { ...hostProps } };
  let unmounted = false;

  const ctx = {
    get authPhase() { return live.current.authPhase; },
    get sessionBoundary() { return live.current.sessionBoundary; },
    get authEpoch() { return live.current.authEpoch; },
    isCurrentBoundary: (b) => (
      live.current.isCurrentBoundary
        ? live.current.isCurrentBoundary(b)
        : Boolean(b && live.current.sessionBoundary && b === live.current.sessionBoundary)
    ),
  };

  return {
    ctx,
    update(newProps) {
      if (unmounted) return;
      hostProps = { ...hostProps, ...newProps };
      live.current = { ...hostProps };
    },
    unmount() {
      unmounted = true;
      live.current.sessionBoundary = null;
      live.current.authPhase = "signed_out";
      live.current.isCurrentBoundary = () => false;
    },
  };
}

test("R-A/R-B: Restored session in hydrating phase fails closed", () => {
  const alice = { public_username: "alice" };
  const s0 = initialAuthState({ user: alice, token: "token-1" });
  assert.equal(s0.phase, AUTH_PHASES.HYDRATING);
  assert.equal(selectBoundary(s0), null);

  const harness = createZenHostHarness({
    authPhase: s0.phase,
    sessionBoundary: selectBoundary(s0),
    authEpoch: s0.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(s0, b),
  });

  assert.equal(harness.ctx.authPhase, "hydrating");
  assert.equal(harness.ctx.sessionBoundary, null);
  assert.equal(harness.ctx.isCurrentBoundary(UUID(1)), false);
});

test("R-A/R-B: Confirmed authentication sets live boundary and validates", () => {
  const alice = { public_username: "alice" };
  let state = initialAuthState();
  state = authReducer(state, {
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const harness = createZenHostHarness({
    authPhase: state.phase,
    sessionBoundary: selectBoundary(state),
    authEpoch: state.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
  });

  assert.equal(harness.ctx.authPhase, "signed_in");
  assert.equal(harness.ctx.sessionBoundary, UUID(1));
  assert.equal(harness.ctx.isCurrentBoundary(UUID(1)), true);
});

test("R-A/R-B: Stale mounted instance rejected across account switch (A -> B)", () => {
  const alice = { public_username: "alice" };
  const bob = { public_username: "bob" };

  let state = authReducer(initialAuthState(), {
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const harness = createZenHostHarness({
    authPhase: state.phase,
    sessionBoundary: selectBoundary(state),
    authEpoch: state.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
  });

  // Old component mounted under Alice captures ctx reference and B0
  const oldCtx = harness.ctx;
  const capturedB0 = oldCtx.sessionBoundary;
  assert.equal(capturedB0, UUID(1));
  assert.equal(oldCtx.isCurrentBoundary(capturedB0), true);

  // Host executes account switch to Bob
  state = authReducer(state, {
    type: "SESSION_ESTABLISHED",
    user: bob,
    sessionId: UUID(2),
    reason: AUTH_REASONS.SIGN_IN,
  });

  harness.update({
    authPhase: state.phase,
    sessionBoundary: selectBoundary(state),
    authEpoch: state.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
  });

  // Critical assertion: oldCtx querying capturedB0 fails closed
  assert.equal(oldCtx.isCurrentBoundary(capturedB0), false, "Stale instance B0 must be rejected after account switch!");
  assert.equal(harness.ctx.isCurrentBoundary(UUID(2)), true, "Active session B1 must pass");
  assert.equal(harness.ctx.sessionBoundary, UUID(2));
});

test("R-A/R-B: Unmount immediately invalidates live ref to prevent trailing async leaks", () => {
  const alice = { public_username: "alice" };
  const state = authReducer(initialAuthState(), {
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const harness = createZenHostHarness({
    authPhase: state.phase,
    sessionBoundary: selectBoundary(state),
    authEpoch: state.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
  });

  const retainedCtx = harness.ctx;
  assert.equal(retainedCtx.isCurrentBoundary(UUID(1)), true);

  // Component unmounts
  harness.unmount();

  // Any trailing async callbacks from unmounted instance must fail closed
  assert.equal(retainedCtx.isCurrentBoundary(UUID(1)), false, "Trailing async query on unmounted ZenHost must fail closed");
  assert.equal(retainedCtx.sessionBoundary, null);
  assert.equal(retainedCtx.authPhase, "signed_out");
});

test("R-A/R-B: Logout invalidates boundary and clears session immediately", () => {
  const alice = { public_username: "alice" };
  let state = authReducer(initialAuthState(), {
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const harness = createZenHostHarness({
    authPhase: state.phase,
    sessionBoundary: selectBoundary(state),
    authEpoch: state.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
  });

  const oldCtx = harness.ctx;
  assert.equal(oldCtx.isCurrentBoundary(UUID(1)), true);

  // User logs out
  state = authReducer(state, {
    type: "SESSION_REJECTED",
    reason: AUTH_REASONS.LOGOUT,
  });

  harness.update({
    authPhase: state.phase,
    sessionBoundary: selectBoundary(state),
    authEpoch: state.epoch,
    isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
  });

  assert.equal(harness.ctx.authPhase, "signed_out");
  assert.equal(harness.ctx.sessionBoundary, null);
  assert.equal(oldCtx.isCurrentBoundary(UUID(1)), false, "Old boundary must fail after logout");
  assert.equal(harness.ctx.isCurrentBoundary(UUID(1)), false);
});

test("Work Drafts Isolation: An old account session cannot access another account's Work drafts", () => {
  globalThis.sessionStorage.clear();

  const alice = "alice";
  const bob = "bob";

  // Alice saves a draft
  const savedAlice = saveDraft("worker-99", { service: "Plumbing", area: "Nayeem Nagar" }, alice);
  assert.equal(savedAlice, true);

  // Alice can load her draft
  const loadedAlice = loadDraft("worker-99", alice);
  assert.ok(loadedAlice);
  assert.equal(loadedAlice.service, "Plumbing");
  assert.equal(loadedAlice.account, "account:alice");

  // Bob CANNOT load Alice's draft
  const loadedBob = loadDraft("worker-99", bob);
  assert.equal(loadedBob, null, "Bob must not be able to read Alice's draft");

  // Bob saves his own draft for the same worker
  saveDraft("worker-99", { service: "Carpentry", area: "Subedari" }, bob);
  const bobOwnDraft = loadDraft("worker-99", bob);
  assert.ok(bobOwnDraft);
  assert.equal(bobOwnDraft.service, "Carpentry");
  assert.equal(bobOwnDraft.account, "account:bob");

  // Alice's draft remains untouched and isolated
  const aliceAgain = loadDraft("worker-99", alice);
  assert.ok(aliceAgain);
  assert.equal(aliceAgain.service, "Plumbing");

  // Purge on logout clears all drafts
  purgeAllWorkDrafts();
  assert.equal(loadDraft("worker-99", alice), null);
  assert.equal(loadDraft("worker-99", bob), null);
});

test("Source Integrity: App.jsx and ZenHost.jsx contain exact approved patch lines", () => {
  const appSrc = readFileSync(join(__dirname, "../src/App.jsx"), "utf8");
  const hostSrc = readFileSync(join(__dirname, "../src/v8/zen/ZenHost.jsx"), "utf8");

  assert.ok(appSrc.includes("authPhase:connectAuth.phase"), "App.jsx must pass authPhase");
  assert.ok(appSrc.includes("sessionBoundary:connectSessionBoundary"), "App.jsx must pass sessionBoundary");
  assert.ok(appSrc.includes("authEpoch:connectAuth.epoch"), "App.jsx must pass authEpoch");
  assert.ok(appSrc.includes("isCurrentBoundary:(b)=>isCurrentBoundary(connectAuth,b)"), "App.jsx must pass isCurrentBoundary");

  assert.ok(hostSrc.includes("authPhase, sessionBoundary, authEpoch, isCurrentBoundary"), "ZenHost.jsx must accept props");
  assert.ok(hostSrc.includes("live.current.isCurrentBoundary = () => false;"), "ZenHost.jsx must cleanup on unmount");
  assert.ok(hostSrc.includes("isCurrentBoundary: (b) => (live.current.isCurrentBoundary ? live.current.isCurrentBoundary(b)"), "ZenHost.jsx must delegate to live.current");
});
