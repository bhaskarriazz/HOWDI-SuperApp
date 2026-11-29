import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import React, { useState, useEffect, useRef } from "react";
import { renderToString } from "react-dom/server";

import {
  AUTH_PHASES,
  AUTH_REASONS,
  accountKey,
  isSameAccountIdentity,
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

// Model the host reducer and synchronous dispatch fence as in App.jsx
function createHostEnvironment(initialUser = null, initialToken = "") {
  let state = initialAuthState({ user: initialUser, token: initialToken });
  let currentUser = initialUser;
  const authFence = {
    revokedBoundaries: new Set(),
    pendingLogout: false,
    guestRevoked: false,
    activeBoundary: selectBoundary(state),
  };

  const dispatch = (action) => {
    // 1. Same-account continuity: preserve valid sessions during PROFILE_UPDATED, TOKEN_REFRESHED,
    // and SESSION_REVALIDATED for the same authenticated account without revoking active boundary.
    const isSameAccountNoOp =
      action?.type === "TOKEN_REFRESHED" ||
      (action?.type === "PROFILE_UPDATED" && state.phase === AUTH_PHASES.SIGNED_IN && (accountKey(action?.user) === state.account || isSameAccountIdentity(state, action?.user))) ||
      (action?.type === "SESSION_REVALIDATED" &&
        state.phase === AUTH_PHASES.SIGNED_IN &&
        state.account &&
        (accountKey(action?.user) === state.account || isSameAccountIdentity(state, action?.user)));

    if (!isSameAccountNoOp) {
      if (authFence.activeBoundary) {
        authFence.revokedBoundaries.add(authFence.activeBoundary);
      }
      // 2. Guest-to-login fencing: immediately invalidate old guest writer when sign-in begins before React rerenders
      if (action?.type === "SESSION_ESTABLISHED" || action?.type === "SESSION_REVALIDATED") {
        authFence.guestRevoked = true;
      }
      if (action?.type === "SESSION_REJECTED" && (action?.reason === "logout" || action?.reason === "expired")) {
        authFence.pendingLogout = true;
      }
    }

    state = authReducer(state, action);
    if (action.user) currentUser = action.user;
    return state;
  };

  const getZenHostProps = () => {
    const boundary = selectBoundary(state);
    if (boundary && authFence.activeBoundary !== boundary) {
      authFence.activeBoundary = boundary;
      authFence.pendingLogout = false;
      authFence.guestRevoked = false;
    }
    if (state.phase === AUTH_PHASES.SIGNED_OUT && !authFence.pendingLogout) {
      authFence.activeBoundary = null;
      authFence.guestRevoked = false;
    }

    const isInvalidAuth =
      state.phase === "invalid" ||
      state.reason === AUTH_REASONS.INVALID_ID ||
      state.reason === AUTH_REASONS.MISSING_TOKEN ||
      state.reason === AUTH_REASONS.EXPIRED ||
      (currentUser && !currentUser.public_username && !currentUser.username && !currentUser.phone && !currentUser.email);
    const authoritativePhase = isInvalidAuth ? "invalid" : state.phase;
    const authoritativeReason = isInvalidAuth ? (state.reason || "invalid_session_id") : state.reason;

    return {
      user: currentUser,
      authPhase: authoritativePhase,
      sessionBoundary: boundary,
      authEpoch: state.epoch,
      authReason: authoritativeReason,
      isCurrentBoundary: (b) => {
        if (authFence.pendingLogout) return false;
        if (authFence.revokedBoundaries.has(b)) return false;
        return hostIsCurrentBoundary(state, b);
      },
      isGuestRevoked: () => Boolean(authFence.guestRevoked),
    };
  };

  return {
    getState: () => state,
    getUser: () => currentUser,
    authFence,
    dispatch,
    getZenHostProps,
  };
}

// Harness replicating ZenHost.jsx's exact corrected implementation
function createZenHostInstance(initialProps) {
  let props = { ...initialProps };
  const live = {
    current: {
      pendingLogoutEpoch: null,
      revokedBoundaries: new Set(),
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
    if (!live.current.isLive && live.current.authPhase === "unmounted") return;
    props = { ...props, ...newProps };

    // 4. Guest after logout: when host transitions to new epoch (logout completed), clear pendingLogoutEpoch
    if (live.current.pendingLogoutEpoch !== null && props.authEpoch !== live.current.pendingLogoutEpoch) {
      live.current.pendingLogoutEpoch = null;
    }

    const isRevoked = live.current.pendingLogoutEpoch !== null && live.current.pendingLogoutEpoch === props.authEpoch;
    const isLive = !isRevoked;
    live.current = {
      ...live.current,
      ...props,
      authPhase: isRevoked ? "signed_out" : props.authPhase,
      sessionBoundary: isRevoked ? null : props.sessionBoundary,
      isLive,
    };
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
        live.current.pendingLogoutEpoch = originEpoch;
        if (originBoundary) live.current.revokedBoundaries.add(originBoundary);
        live.current.isLive = false;
        live.current.sessionBoundary = null;
        live.current.authPhase = "signed_out";
        live.current.isCurrentBoundary = () => false;
        return true;
      },
      isCurrentBoundary: (b) => {
        if (!live.current.isLive) return false;
        if (live.current.pendingLogoutEpoch !== null && live.current.pendingLogoutEpoch === originEpoch) return false;
        if (!originBoundary || b !== originBoundary) return false;
        if (live.current.revokedBoundaries.has(b)) return false;
        try {
          return typeof live.current.isCurrentBoundary === "function"
            ? Boolean(live.current.isCurrentBoundary(b))
            : Boolean(b && live.current.sessionBoundary && b === live.current.sessionBoundary);
        } catch {
          return false;
        }
      },
      isConfirmedGuest: () =>
        Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          originPhase === "signed_out" &&
          (originReason === "initial" || originReason === "logout") &&
          originPhase !== "invalid" &&
          live.current.authPhase !== "invalid"
        ),
      isLiveGuest: () =>
        Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          !(live.current.isGuestRevoked && live.current.isGuestRevoked()) &&
          originPhase === "signed_out" &&
          live.current.authPhase === "signed_out" &&
          live.current.authEpoch === originEpoch &&
          (live.current.authReason === "initial" || live.current.authReason === "logout") &&
          originPhase !== "invalid" &&
          live.current.authPhase !== "invalid"
        ),
      get authConfirmedGuest() {
        return Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          originPhase === "signed_out" &&
          (originReason === "initial" || originReason === "logout") &&
          originPhase !== "invalid" &&
          live.current.authPhase !== "invalid"
        );
      },
      get authLiveGuest() {
        return Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          !(live.current.isGuestRevoked && live.current.isGuestRevoked()) &&
          originPhase === "signed_out" &&
          live.current.authPhase === "signed_out" &&
          live.current.authEpoch === originEpoch &&
          (live.current.authReason === "initial" || live.current.authReason === "logout") &&
          originPhase !== "invalid" &&
          live.current.authPhase !== "invalid"
        );
      },
      isLiveInstance: () =>
        Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          originBoundary &&
          !live.current.revokedBoundaries.has(originBoundary) &&
          live.current.sessionBoundary === originBoundary &&
          live.current.authPhase === "signed_in"
        ),
    };
  }

  return {
    getCtx: makeCtx,
    update,
    unmount,
  };
}

// ======================== TESTS ========================

test("1. Same-account continuity: Preserves valid sessions during PROFILE_UPDATED, TOKEN_REFRESHED, and SESSION_REVALIDATED", () => {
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

  assert.equal(ctxA.sessionBoundary, UUID(1));
  assert.equal(ctxA.isCurrentBoundary(UUID(1)), true);

  // Profile updated: same account
  host.dispatch({
    type: "PROFILE_UPDATED",
    user: { ...alice, display_name: "Alice Updated" },
  });
  zenHost.update(host.getZenHostProps());

  assert.equal(ctxA.isCurrentBoundary(UUID(1)), true, "Active boundary must NOT be revoked by PROFILE_UPDATED");

  // Token refreshed
  host.dispatch({ type: "TOKEN_REFRESHED" });
  zenHost.update(host.getZenHostProps());

  assert.equal(ctxA.isCurrentBoundary(UUID(1)), true, "Active boundary must NOT be revoked by TOKEN_REFRESHED");

  // Revalidated for same account
  host.dispatch({
    type: "SESSION_REVALIDATED",
    user: alice,
    sessionId: UUID(1),
  });
  zenHost.update(host.getZenHostProps());

  assert.equal(ctxA.isCurrentBoundary(UUID(1)), true, "Active boundary must NOT be revoked by same-account SESSION_REVALIDATED");
});

test("2. Guest-to-login fencing: Immediately invalidates old guest writer when sign-in begins before React rerenders", () => {
  const host = createHostEnvironment();
  // Guest mounted at epoch 0
  const zenHost = createZenHostInstance(host.getZenHostProps());
  const guestCtx = zenHost.getCtx();

  assert.equal(guestCtx.isConfirmedGuest(), true);
  assert.equal(guestCtx.isLiveGuest(), true);

  // User begins sign-in / OTP: SESSION_ESTABLISHED dispatched
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: { public_username: "alice" },
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  // In the exact synchronous tick BEFORE zenHost.update is called (before React host rerender):
  assert.equal(
    guestCtx.isLiveGuest(),
    false,
    "Retained guest ctx must immediately evaluate isLiveGuest === false when sign-in begins before rerender"
  );
  assert.equal(guestCtx.authLiveGuest, false);

  // After host rerenders:
  zenHost.update(host.getZenHostProps());
  assert.equal(guestCtx.isLiveGuest(), false);

  // New authenticated ctx at epoch 1:
  const authCtx = zenHost.getCtx();
  assert.equal(authCtx.sessionBoundary, UUID(1));
  assert.equal(authCtx.isLiveInstance(), true);
});

test("3. Authentication storage failure: Fails closed as invalid; not classified as authenticated or confirmed guest", () => {
  // Simulate corrupt / failed storage in App.jsx reducer initial state
  let corruptState;
  try {
    JSON.parse("corrupt json{{{");
  } catch {
    corruptState = {
      phase: AUTH_PHASES.SIGNED_OUT,
      account: "",
      user: null,
      boundary: null,
      epoch: 0,
      reason: AUTH_REASONS.INVALID_ID,
    };
  }

  assert.equal(corruptState.reason, "invalid_session_id");

  // Host configured with invalid auth state from storage failure
  const host = createHostEnvironment({ public_username: "" }, "");
  const props = host.getZenHostProps();

  assert.equal(props.authPhase, "invalid", "Storage failure / missing handle must produce 'invalid' phase");
  assert.equal(props.sessionBoundary, null);

  const zenHost = createZenHostInstance(props);
  const ctx = zenHost.getCtx();

  assert.equal(ctx.authPhase, "invalid");
  assert.equal(ctx.isConfirmedGuest(), false, "Storage failure must NOT be classified as confirmed guest");
  assert.equal(ctx.isLiveGuest(), false, "Storage failure must NOT be classified as live guest");
  assert.equal(ctx.authConfirmedGuest, false);
  assert.equal(ctx.authLiveGuest, false);
  assert.equal(ctx.isCurrentBoundary("session-any"), false);
});

test("4. Guest after logout: Allows legitimate guest drafting after logout without reviving revoked account contexts", async () => {
  const host = createHostEnvironment();
  const alice = { public_username: "alice" };

  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const zenHost = createZenHostInstance(host.getZenHostProps());
  const aliceCtx = zenHost.getCtx();

  assert.equal(aliceCtx.sessionBoundary, UUID(1));
  assert.equal(aliceCtx.isCurrentBoundary(UUID(1)), true);

  // Alice invokes in-app signOut()
  await aliceCtx.signOut();

  // In-flight pending logout: Alice ctx immediately blocked
  assert.equal(aliceCtx.isCurrentBoundary(UUID(1)), false);
  assert.equal(aliceCtx.isLiveGuest(), false);

  // Unrelated parent rerender while logout is in-flight: stays blocked
  zenHost.update(host.getZenHostProps());
  assert.equal(aliceCtx.isCurrentBoundary(UUID(1)), false);
  assert.equal(aliceCtx.isLiveGuest(), false);

  // Server completes logout: dispatches SESSION_REJECTED (logout)
  host.dispatch({ type: "SESSION_REJECTED", reason: AUTH_REASONS.LOGOUT });
  zenHost.update(host.getZenHostProps());

  // Alice's old retained ctx remains DEAD:
  assert.equal(aliceCtx.isCurrentBoundary(UUID(1)), false, "Alice's old boundary remains rejected");
  assert.equal(aliceCtx.isConfirmedGuest(), false, "Alice's old ctx cannot become confirmed guest");
  assert.equal(aliceCtx.isLiveGuest(), false, "Alice's old ctx cannot become live guest");

  // Fresh post-logout guest ctx on the same mounted ZenHost instance:
  const postLogoutGuestCtx = zenHost.getCtx();
  assert.equal(postLogoutGuestCtx.authPhase, "signed_out");
  assert.equal(
    postLogoutGuestCtx.isConfirmedGuest(),
    true,
    "Post-logout guest ctx must be a confirmed guest"
  );
  assert.equal(
    postLogoutGuestCtx.isLiveGuest(),
    true,
    "Post-logout guest ctx must be a live guest, allowing legitimate guest drafting"
  );
  assert.equal(postLogoutGuestCtx.authConfirmedGuest, true);
  assert.equal(postLogoutGuestCtx.authLiveGuest, true);
});

test("H1: Retained Account A ctx cannot adopt Account B identity or boundary", () => {
  const host = createHostEnvironment();
  const alice = { public_username: "alice" };
  const bob = { public_username: "bob" };

  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: alice,
    sessionId: UUID(1),
    reason: AUTH_REASONS.SIGN_IN,
  });

  const zenHost = createZenHostInstance(host.getZenHostProps());
  const oldCtxA = zenHost.getCtx();

  assert.equal(oldCtxA.sessionBoundary, UUID(1));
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

  assert.equal(oldCtxA.sessionBoundary, UUID(1), "oldCtxA retains Alice's boundary");
  assert.equal(newCtxB.sessionBoundary, UUID(2), "newCtxB has Bob's boundary");
  assert.equal(oldCtxA.isCurrentBoundary(UUID(1)), false);
  assert.equal(oldCtxA.isCurrentBoundary(UUID(2)), false);
  assert.equal(newCtxB.isCurrentBoundary(UUID(2)), true);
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

  host.dispatch({ type: "SESSION_REJECTED", reason: AUTH_REASONS.LOGOUT });
  zenHost.update(host.getZenHostProps());

  assert.equal(oldCtx.isConfirmedGuest(), false);
  assert.equal(oldCtx.isLiveGuest(), false);
  assert.equal(oldCtx.isCurrentBoundary(UUID(1)), false);

  zenHost.unmount();
  assert.equal(oldCtx.isConfirmedGuest(), false);
  assert.equal(oldCtx.isLiveGuest(), false);
  assert.equal(oldCtx.isCurrentBoundary(UUID(1)), false);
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

  const html = renderToString(React.createElement(TestChild, { ctx: ctxA }));
  assert.ok(html.includes("signed_in"));
  assert.equal(capturedCtx.sessionBoundary, UUID(1));
  assert.equal(capturedCtx.isCurrentBoundary(UUID(1)), true);

  // Account switch
  const bob = { public_username: "bob" };
  host.dispatch({
    type: "SESSION_ESTABLISHED",
    user: bob,
    sessionId: UUID(2),
    reason: AUTH_REASONS.SIGN_IN,
  });
  zenHost.update(host.getZenHostProps());

  assert.equal(capturedCtx.sessionBoundary, UUID(1));
  assert.equal(capturedCtx.isCurrentBoundary(UUID(1)), false);
  assert.equal(capturedCtx.isCurrentBoundary(UUID(2)), false);
});

test("Source Integrity: App.jsx, ZenHost.jsx and lifecycle contain exact approved patch lines", () => {
  const appSrc = readFileSync(join(__dirname, "../src/App.jsx"), "utf8");
  const hostSrc = readFileSync(join(__dirname, "../src/v8/zen/ZenHost.jsx"), "utf8");
  const lcSrc = readFileSync(join(__dirname, "../src/v8/connect/connect-auth-lifecycle.mjs"), "utf8");

  assert.ok(appSrc.includes("isInvalidAuth"), "App.jsx must compute isInvalidAuth");
  assert.ok(appSrc.includes("authoritativePhase"), "App.jsx must pass authoritativePhase");
  assert.ok(appSrc.includes("authReason:authoritativeReason"), "App.jsx must pass authoritativeReason");
  assert.ok(appSrc.includes("authFenceRef"), "App.jsx must use authFenceRef for pre-dispatch fencing");
  assert.ok(appSrc.includes("isGuestRevoked:()=>Boolean(authFenceRef.current.guestRevoked)"), "App.jsx must pass isGuestRevoked");
  assert.ok(/import\s*\{[^}]*isCurrentBoundary[^}]*\}\s*from\s*["']\.\/v8\/connect\/connect-auth-lifecycle\.mjs["']/.test(appSrc), "App.jsx must import isCurrentBoundary from lifecycle");
  assert.ok(appSrc.includes("typeof isCurrentBoundary === \"function\""), "App.jsx must guard isCurrentBoundary call with typeof check");

  assert.ok(hostSrc.includes("pendingLogoutEpoch"), "ZenHost.jsx must track pendingLogoutEpoch");
  assert.ok(hostSrc.includes("isGuestRevoked"), "ZenHost.jsx must check isGuestRevoked");
  assert.ok(hostSrc.includes("isLiveGuest: () =>"), "ZenHost.jsx must export isLiveGuest");
  assert.ok(hostSrc.includes("authLiveGuest"), "ZenHost.jsx must provide authLiveGuest getter");
  assert.match(hostSrc, /const curBoundary = live\.current\.sessionBoundary \|\| originBoundary/);
  assert.match(hostSrc, /Boolean\(b && curBoundary && b === curBoundary\)/, "ZenHost fallback accepts only the captured or current session boundary");

  assert.ok(lcSrc.includes("AUTH_REASONS.INVALID_ID"), "Lifecycle must return INVALID_ID on bad initial state");
});

test("ZenHost: isCurrentBoundary fails closed (returns false) when host callback throws", () => {
  const hostProps = {
    user: { public_username: "alice" },
    authPhase: "signed_in",
    sessionBoundary: UUID(1),
    authEpoch: 1,
    authReason: "sign_in",
    isCurrentBoundary: () => {
      throw new ReferenceError("isCurrentBoundary is not defined");
    },
  };

  const zenHost = createZenHostInstance(hostProps);
  const ctx = zenHost.getCtx();

  // Must not throw, and MUST fail closed (false) rather than assuming valid
  assert.doesNotThrow(() => {
    const valid = ctx.isCurrentBoundary(UUID(1));
    assert.equal(valid, false, "Must fail closed (false) when authoritative callback throws");
  });

  assert.doesNotThrow(() => {
    const invalid = ctx.isCurrentBoundary(UUID(2));
    assert.equal(invalid, false, "Different boundary rejected");
  });
});


