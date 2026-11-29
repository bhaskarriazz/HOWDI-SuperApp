// Zen Connect account scope for events and community screens (EVT001-003, CIV006-007).
// One place decides which account a screen's private state belongs to and whether a response may still be written.
// Pure: no React, no storage, no clock.
//
// Rules:
//   - A screen's scope is the host session boundary for the signed-in account. No user, no validated boundary or a
//     malformed boundary means "no scope", never a local fallback.
//   - A response is delivered only while the screen instance that issued it is still mounted and its own boundary is
//     still the live one. A stale response never settles, so an event looked up, a registration made or a vote cast
//     under one account can never appear under the next account on a shared device.
import { scopeOf } from "../../../connect/connect-scoped-state.mjs";
import { boundaryOf } from "../../../connect/connect-request-gate.mjs";

export function accountScopeOf(ctx) {
  if (!ctx?.user) return null;
  return scopeOf(boundaryOf(ctx.sessionBoundary), ctx.user);
}

export function accountLive(ctx) {
  try {
    return ctx?.isLiveInstance?.() === true && ctx?.isCurrentBoundary?.(ctx.sessionBoundary) === true;
  } catch {
    return false;
  }
}

const hold = () => new Promise(() => {});

// Settles exactly like `promise` while the issuing context is live; otherwise the promise never settles.
export function accountSettle(ctx, promise) {
  const current = () => accountLive(ctx);
  if (!current()) return hold();
  return promise.then(
    (value) => (current() ? value : hold()),
    (error) => (current() ? Promise.reject(error) : hold()),
  );
}
