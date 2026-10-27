// Connect request gate: the one place that decides whether a Connect consumer may start a request and whether
// a response may reach component state. Pure: no React, no storage, no clock.
//
// Rules (CW2 REV3 contract):
//   - The host boundary (App.jsx `selectBoundary`) is the only scope. A missing, malformed or null boundary is
//     "no scope", never a local fallback.
//   - A signed-in account may start a request only with a valid boundary (unvalidated sessions fail closed).
//   - Signed-out browsing starts public requests only; they carry no account data.
//   - A response is delivered only if the boundary it was issued under is still current. A stale response never
//     settles, so no caller's then/catch can write state for an account or session that is gone.
import { isValidSessionId } from "./connect-auth-lifecycle.mjs";

export const REQUEST_GATE = Object.freeze({ NO_SESSION: "NO_SESSION", STALE: "STALE_SESSION" });

// Normalises a host boundary prop: a valid opaque session id, or null. Anything else is no scope.
export function boundaryOf(value) {
  return isValidSessionId(value) ? value : null;
}

export function mayStartRequest({ signedIn, boundary }) {
  return signedIn ? boundaryOf(boundary) !== null : true;
}

// Returns a promise that settles exactly like `promise` while the issuing boundary is still current.
// `currentOf` is read when the response arrives (not when the request starts), so a boundary that changed in
// between is detected. Once it has changed, the result (value or error) is dropped and the promise never settles.
export function settleIfCurrent(scope, currentOf, promise) {
  const hold = () => new Promise(() => {});
  return promise.then(
    (value) => (scope === currentOf() ? value : hold()),
    (error) => (scope === currentOf() ? Promise.reject(error) : hold()),
  );
}

// Builds the rejection a consumer gets when it may not start a request at all.
export function gateError(code) {
  const error = new Error(code === REQUEST_GATE.NO_SESSION ? "Sign in again to load this." : "This session has changed.");
  error.status = code === REQUEST_GATE.NO_SESSION ? 401 : 409;
  error.code = code;
  return error;
}
