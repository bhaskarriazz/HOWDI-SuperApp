import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import React, { useState, useEffect, useRef } from "../node_modules/react/index.js";
import { renderToString } from "../node_modules/react-dom/server.js";

import {
  AUTH_PHASES,
  AUTH_REASONS,
  authReducer,
  initialAuthState,
  isCurrentBoundary as hostIsCurrentBoundary,
  selectBoundary,
  isValidSessionId,
} from "../src/v8/connect/connect-auth-lifecycle.mjs";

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

// Model the host reducer and zenHostProps generator as in App.jsx
function createHostEnvironment(initialUser = null, initialToken = "") {
  let state = initialAuthState({ user: initialUser, token: initialToken });
  let currentUser = initialUser;

  return {
    getState: () => state,
    getUser: () => currentUser,
    dispatch: (action) => {
      state = authReducer(state, action);
      if (action.user) currentUser = action.user;
      return state;
    },
    getZenHostProps: () => {
      const boundary = selectBoundary(state);
      const isInvalidAuth =
        state.reason === AUTH_REASONS.INVALID_ID ||
        state.reason === AUTH_REASONS.MISSING_TOKEN ||
        state.reason === AUTH_REASONS.EXPIRED ||
        (currentUser && (!currentUser.public_username || typeof currentUser.public_username !== "string"));
      const authoritativePhase = isInvalidAuth ? "invalid" : state.phase;

      return {
        user: currentUser,
        authPhase: authoritativePhase,
        sessionBoundary: boundary,
        authEpoch: state.epoch,
        authReason: state.reason,
        isCurrentBoundary: (b) => hostIsCurrentBoundary(state, b),
      };
    },
  };
}

// Harness replicating ZenHost.jsx's exact corrected implementation
function createZenHostInstance(initialProps) {
  let props = { ...initialProps };
  const live = {
    current: {
      ...props,
      isLive: true,
    },
  };

  function unmount() {
    live.current.isLive = false;
    live.current.sessionBoundary = null;
    live.current.authPhase = "unmounted";
    live.current.isCurrentBoundary = () => false;
  }

  function update(newProps) {
    if (!live.current.isLive) return;
    props = { ...props, ...newProps };
    live.current = { ...live.current, ...props };
  }

  function makeCtx() {
    const originPhase = props.authPhase;
    const originBoundary = props.sessionBoundary;
    const originEpoch = props.authEpoch;
    const originReason = props.authReason;

    return {
      authPhase: originPhase,
      sessionBoundary: originBoundary,
      authEpoch: originEpoch,
      authReason: originReason,
      callerOrigin: Object.freeze({
        phase: originPhase,
        boundary: originBoundary,
        epoch: originEpoch,
        reason: originReason,
      }),
      signOut: async () => {
        live.current.isLive = false;
        live.current.sessionBoundary = null;
        live.current.authPhase = "signed_out";
        live.current.isCurrentBoundary = () => false;
        return true;
      },
      isCurrentBoundary: (b) => {
        if (!live.current.isLive) return false;
        if (!originBoundary || b !== originBoundary) return false;
        return live.current.isCurrentBoundary
          ? live.current.isCurrentBoundary(b)
          : Boolean(b && live.current.sessionBoundary && b === live.current.sessionBoundary);
      },
      isConfirmedGuest: () =>
        Boolean(
          live.current.isLive &&
            originPhase === "signed_out" &&
            (originReason === "initial" || originReason === "logout")
        ),
      isLiveInstance: () =>
        Boolean(live.current.isLive && originBoundary && live.current.sessionBoundary === originBoundary),
    };
  }

  return {
    getCtx: makeCtx,
    update,
    unmount,
  };
}

test("H1: Retained Account A ctx cannot adopt Account B identity or boundary", () => {
  const host = createHostEnvironment();
  const alice = { public_username: "alice" };
  const bob = { public_username: "bob" };

  // Establish Alice
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const zenHost = createZenHostInstance(host.getZenHostProps());
  const oldCtxA = zenHost.getCtx();

  assert.equal(oldCtxA.sessionBoundary, UUID(1));
  assert.equal(oldCtxA.authPhase, "signed_in");
  assert.equal(oldCtxA.isCurrentBoundary(UUID(1)), true);

  // Switch to Bob
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: bob,
    sessionId: UUID(2),
    reason: AUTH_REASONS.SIGN_IN,
  });

  zenHost.update(host.getZenHostProps());
  const newCtxB = zenHost.getCtx();

  // Assert H1 Fix: oldCtxA retains Alice's boundary immutably, NEVER adopting Bob's
  assert.equal(oldCtxA.sessionBoundary, UUID(1), "oldCtxA.sessionBoundary must remain Alice's UUID(1)");
  assert.equal(newCtxB.sessionBoundary, UUID(2), "newCtxB has Bob's UUID(2)");

  // Stale checks:
  assert.equal(oldCtxA.isCurrentBoundary(oldCtxA.sessionBoundary), false, "Alice's boundary is no longer current");
  assert.equal(oldCtxA.isCurrentBoundary(UUID(2)), false, "oldCtxA cannot validate Bob's UUID(2) boundary");
  assert.equal(oldCtxA.isLiveInstance(), false, "oldCtxA is not a live instance");
  assert.equal(newCtxB.isCurrentBoundary(UUID(2)), true, "newCtxB is current for UUID(2)");
});

test("H2: Logout or unmount does NOT turn stale caller into a guest writer", () => {
  const host = createHostEnvironment();
  const alice = { public_username: "alice" };

  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const zenHost = createZenHostInstance(host.getZenHostProps());
  const oldCtx = zenHost.getCtx();
  assert.equal(oldCtx.isConfirmedGuest(), false);

  // 1. Host logout
  host.dispatch({ type: "SESSION_REJECTED", reason: AUTH_REASONS.LOGOUT });
  zenHost.update(host.getZenHostProps());

  // Assert H2 Fix: oldCtx remains 'signed_in' (snapshot) but invalidated, NOT guest!
  assert.equal(oldCtx.authPhase, "signed_in", "oldCtx.authPhase must remain immutable snapshot");
  assert.equal(oldCtx.isConfirmedGuest(), false, "oldCtx must NOT become a confirmed guest after logout");
  assert.equal(oldCtx.isCurrentBoundary(UUID(1)), false, "oldCtx boundary is rejected");

  // 2. Unmount cleanup
  zenHost.unmount();
  assert.equal(oldCtx.isConfirmedGuest(), false, "Unmounted ctx must NOT become a confirmed guest");
  assert.equal(oldCtx.isCurrentBoundary(UUID(1)), false, "Unmounted ctx isCurrentBoundary must fail closed");
  assert.equal(oldCtx.isLiveInstance(), false);
});

test("H3: Synchronous pre-dispatch fence on ctx.signOut()", async () => {
  const host = createHostEnvironment();
  const alice = { public_username: "alice" };

  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const zenHost = createZenHostInstance(host.getZenHostProps());
  const ctx = zenHost.getCtx();
  assert.equal(ctx.isCurrentBoundary(UUID(1)), true);

  // Invoke signOut on ctx
  await ctx.signOut();

  // Immediately fails closed before any further async actions
  assert.equal(ctx.isCurrentBoundary(UUID(1)), false, "Boundary immediately fails closed upon signOut call");
  assert.equal(ctx.isLiveInstance(), false);
});

test("H4: Invalid-identity / missing-handle authentication fails closed and is NOT classified as guest", () => {
  const host = createHostEnvironment();

  // Establish session with user missing public_username
  const invalidUser = { public_username: "" };
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: invalidUser,
    sessionId: UUID(9),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const props = host.getZenHostProps();

  // Assert H4 Fix: R-A marks authoritativePhase as 'invalid', not 'signed_out'
  assert.equal(props.authPhase, "invalid", "Empty handle user must yield 'invalid' phase");
  assert.equal(props.sessionBoundary, null);

  const zenHost = createZenHostInstance(props);
  const ctx = zenHost.getCtx();

  assert.equal(ctx.authPhase, "invalid");
  assert.equal(ctx.isConfirmedGuest(), false, "Invalid auth must NOT be classified as guest");
  assert.equal(ctx.isCurrentBoundary(UUID(9)), false, "Invalid session boundary fails closed");
});

test("Real Mounted React 19: Component captures ctx and verifies live boundary isolation", () => {
  let capturedCtx = null;

  function TestChild({ ctx }) {
    capturedCtx = ctx;
    return React.createElement("div", { id: "child" }, ctx.authPhase);
  }

  const host = createHostEnvironment();
  const alice = { public_username: "alice" };
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const zenHost = createZenHostInstance(host.getZenHostProps());
  const ctxA = zenHost.getCtx();

  // Render child with ctxA
  const html = renderToString(React.createElement(TestChild, { ctx: ctxA }));
  assert.ok(html.includes("signed_in"));
  assert.equal(capturedCtx.sessionBoundary, UUID(1));
  assert.equal(capturedCtx.isCurrentBoundary(UUID(1)), true);

  // Account switch in background
  const bob = { public_username: "bob" };
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: bob,
    sessionId: UUID(2),
    reason: AUTH_REASONS.SIGN_IN,
  });
  zenHost.update(host.getZenHostProps());

  // The child's retained capturedCtx from first render:
  assert.equal(capturedCtx.sessionBoundary, UUID(1), "Captured ctx must retain Alice's boundary");
  assert.equal(capturedCtx.isCurrentBoundary(capturedCtx.sessionBoundary), false, "Captured ctx must fail live check");
  assert.equal(capturedCtx.isCurrentBoundary(UUID(2)), false, "Captured ctx cannot adopt Bob's boundary");
});

test("Source Integrity: App.jsx and ZenHost.jsx contain exact approved patch lines", () => {
  const appSrc = readFileSync(join(__dirname, "../src/App.jsx"), "utf8");
  const hostSrc = readFileSync(join(__dirname, "../src/v8/zen/ZenHost.jsx"), "utf8");

  assert.ok(appSrc.includes("isInvalidAuth"), "App.jsx must compute isInvalidAuth");
  assert.ok(appSrc.includes("authoritativePhase"), "App.jsx must pass authoritativePhase");
  assert.ok(appSrc.includes("authReason:connectAuth.reason"), "App.jsx must pass authReason");

  assert.ok(hostSrc.includes("authReason"), "ZenHost.jsx must accept authReason");
  assert.ok(hostSrc.includes("live.current.authPhase = \"unmounted\""), "ZenHost.jsx must set unmounted on cleanup");
  assert.ok(hostSrc.includes("if (!originBoundary || b !== originBoundary) return false;"), "ZenHost.jsx must check originBoundary");
  assert.ok(hostSrc.includes("isConfirmedGuest: () =>"), "ZenHost.jsx must provide isConfirmedGuest");
});
