// Host-owned Connect auth lifecycle. Pure reducer: every session ID is supplied by the caller in the action,
// so the reducer itself never mints, reads the clock, or touches storage. Safe under StrictMode re-invocation.
//
// Phases:
//   hydrating  — a saved user+token exists but has not been validated by the server. No usable boundary.
//   signed_out — no session. No boundary.
//   signed_in  — validated or freshly established session. Boundary is usable.
//
// Boundary rules:
//   - SESSION_ESTABLISHED (sign-in, register, OTP) always mints a new boundary and bumps the epoch, even for the same
//     public username (same-username reauthentication).
//   - SESSION_REVALIDATED (restored session validated, or same-session profile refresh) never rotates for the same account.
//     The first validation of a restored session mints the initial boundary without a new epoch.
//   - Account switch (different account on a validated or profile update) rotates.
//   - SESSION_REJECTED (logout, expiry, missing token) invalidates the boundary immediately.
//   - PROFILE_UPDATED and TOKEN_REFRESHED never rotate.
//   - Stale results: a validation that arrives after sign-out is ignored, so it cannot revive a session.

export const AUTH_PHASES = Object.freeze({ HYDRATING: "hydrating", SIGNED_OUT: "signed_out", SIGNED_IN: "signed_in" });
export const AUTH_REASONS = Object.freeze({
  SIGN_IN: "sign_in", REGISTER: "register", OTP: "otp",
  LOGOUT: "logout", EXPIRED: "expired", MISSING_TOKEN: "missing_token",
  HYDRATE: "hydrate", ACCOUNT_SWITCH: "account_switch", PROFILE: "profile_update",
  TOKEN_REFRESH: "token_refresh", INVALID_ID: "invalid_session_id",
});

const SESSION_ID_RE = /^session-[a-f0-9-]{32,36}$/;

export function isValidSessionId(id) {
  return typeof id === "string" && SESSION_ID_RE.test(id);
}

export function accountKey(user) {
  if (typeof user?.public_username === "string" && user.public_username.trim()) {
    return user.public_username.trim().toLowerCase();
  }
  if (typeof user?.username === "string" && user.username.trim()) {
    return user.username.trim().toLowerCase();
  }
  if (user?.phone) {
    return String(user.phone).trim();
  }
  if (typeof user?.email === "string" && user.email.trim()) {
    return user.email.trim().toLowerCase();
  }
  return "";
}

// Same-account identity verification: determines whether a next user state represents the same
// underlying account (e.g. during onboarding handle selection or profile refresh) versus a
// cross-account identity switch.
export function isSameAccountIdentity(state, nextUser) {
  if (!state?.user || !nextUser) return false;
  const prevHandle = (state.user.public_username || state.user.username || "").trim().toLowerCase();
  const nextHandle = (nextUser.public_username || nextUser.username || "").trim().toLowerCase();
  if (prevHandle && nextHandle) {
    // Both have handles: handles must match identically. Cross-account handles never match.
    return prevHandle === nextHandle;
  }
  // Transitioning to or from handle (e.g. onboarding handle claim): verify verified phone or email matches.
  const prevPhone = String(state.user.phone || "").replace(/\D/g, "").slice(-10);
  const nextPhone = String(nextUser.phone || "").replace(/\D/g, "").slice(-10);
  if (prevPhone && nextPhone && prevPhone === nextPhone) return true;
  const prevEmail = String(state.user.email || "").trim().toLowerCase();
  const nextEmail = String(nextUser.email || "").trim().toLowerCase();
  if (prevEmail && nextEmail && prevEmail === nextEmail) return true;
  return false;
}

// Opaque, random, session-scoped ID. Called by the host at dispatch time (never inside the reducer).
export function createOpaqueSessionId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return `session-${cryptoApi.randomUUID()}`;
  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    return `session-${Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("")}`;
  }
  return null;
}

export function initialAuthState({ user = null, token = "" } = {}) {
  const account = accountKey(user);
  if (user && token && account) {
    return { phase: AUTH_PHASES.HYDRATING, account, user, boundary: null, epoch: 0, reason: AUTH_REASONS.HYDRATE };
  }
  if (user || token) {
    return { phase: AUTH_PHASES.SIGNED_OUT, account: "", user: null, boundary: null, epoch: 0, reason: AUTH_REASONS.INVALID_ID };
  }
  return { phase: AUTH_PHASES.SIGNED_OUT, account: "", user: null, boundary: null, epoch: 0, reason: "initial" };
}

// The only value consumers may use. Null unless signed in with a valid boundary.
export function selectBoundary(state) {
  return state?.phase === AUTH_PHASES.SIGNED_IN && isValidSessionId(state.boundary) ? state.boundary : null;
}

// Stale-response rejection: a response tagged with a boundary is current only while that exact boundary is live.
export function isCurrentBoundary(state, boundary) {
  const live = selectBoundary(state);
  return live !== null && boundary === live;
}

function signedOut(state, reason) {
  if (state.phase === AUTH_PHASES.SIGNED_OUT && state.reason === reason) return state;
  return { phase: AUTH_PHASES.SIGNED_OUT, account: "", user: null, boundary: null, epoch: state.epoch + 1, reason };
}

function establish(state, user, sessionId, reason) {
  const account = accountKey(user);
  if (!account) return signedOut(state, AUTH_REASONS.INVALID_ID);
  // Fail closed: a session without a valid boundary is signed in but unusable.
  const boundary = isValidSessionId(sessionId) ? sessionId : null;
  return { phase: AUTH_PHASES.SIGNED_IN, account, user, boundary, epoch: state.epoch + 1, reason };
}

export function authReducer(state, action) {
  switch (action?.type) {
    case "SESSION_ESTABLISHED":
      // Fresh credentials always start a new session and rotate the boundary, including same-username reauth.
      return establish(state, action.user, action.sessionId, action.reason || AUTH_REASONS.SIGN_IN);

    case "SESSION_REVALIDATED": {
      const account = accountKey(action.user);
      // A late validation after sign-out must not revive the session.
      if (state.phase === AUTH_PHASES.SIGNED_OUT) return state;
      if (!account) return signedOut(state, AUTH_REASONS.INVALID_ID);
      const isSame = account === state.account || isSameAccountIdentity(state, action.user);
      if (state.phase === AUTH_PHASES.HYDRATING && isSame) {
        // Ordinary hydration: first validation mints the initial boundary, with no epoch change and no rotation.
        const boundary = isValidSessionId(action.sessionId) ? action.sessionId : null;
        return { ...state, phase: AUTH_PHASES.SIGNED_IN, account, user: action.user, boundary, reason: AUTH_REASONS.HYDRATE };
      }
      if (!isSame) {
        // Restored or live session belongs to a different account: account switch rotates.
        return establish(state, action.user, action.sessionId, AUTH_REASONS.ACCOUNT_SWITCH);
      }
      // Same account, already signed in: idempotent, no rotation.
      return state.user === action.user && state.account === account ? state : { ...state, account, user: action.user };
    }

    case "PROFILE_UPDATED": {
      if (state.phase !== AUTH_PHASES.SIGNED_IN) return state;
      const account = accountKey(action.user);
      const isSame = account === state.account || isSameAccountIdentity(state, action.user);
      if (!isSame) return signedOut(state, AUTH_REASONS.INVALID_ID);
      return { ...state, account, user: action.user, reason: AUTH_REASONS.PROFILE };
    }

    case "TOKEN_REFRESHED":
      return state;

    case "SESSION_REJECTED":
      return signedOut(state, action.reason || AUTH_REASONS.EXPIRED);

    default:
      return state;
  }
}
