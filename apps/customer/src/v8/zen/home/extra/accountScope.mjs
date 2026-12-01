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
import { REQUEST_GATE, boundaryOf } from "../../../connect/connect-request-gate.mjs";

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

function settleWhen(isLive, target) {
  if (!isLive()) return hold();
  const promise = typeof target === "function"
    ? Promise.resolve().then(() => (isLive() ? target() : hold()))
    : target;
  return promise.then(
    (value) => (isLive() ? value : hold()),
    (error) => (isLive() ? Promise.reject(error) : hold()),
  );
}

// Settles exactly like `promise` (or deferred `() => promise`) while the issuing context is live; otherwise never settles.
export function accountSettle(ctx, target, stillLive) {
  return settleWhen(() => accountLive(ctx) && (!stillLive || stillLive() === true), target);
}

// One screen's own reads (EVT001 discovery by code): the account fence above settles a response across accounts, but two
// reads in the SAME account still arrive in whatever order the network returns them. A screen takes one of these per read
// slot, asks for the newest token before each read and writes only what the newest token still owns, so a slow lookup or a
// late rejection from an earlier read can never replace the event the screen is showing now.
export function requestSeq() {
  let issued = 0;
  return Object.freeze({
    next: () => (issued += 1),
    current: (token) => token === issued,
  });
}

// Organisation screens (ORG006-ORG007, HRM009, HRM011, EMP002-EMP005): one account may open several organisations, so
// private rows, drafts and messages are keyed by the account boundary AND the organisation selected in the picker. A
// same-account switch from Organisation A to B is therefore a scope change, not just a prop change.
const ORG_CODE = /^[\x21-\x7e]{1,128}$/; // printable, no spaces: a code the server handed us, never a guess

export function orgCodeOf(value) {
  if (typeof value !== "string") return null;
  const code = value.trim();
  return ORG_CODE.test(code) ? code : null;
}

export function orgScopeOf(ctx, org) {
  const base = accountScopeOf(ctx);
  const code = orgCodeOf(org);
  return base && code ? `${base}::org:${code}` : null;
}

// Live means: same mounted instance, same account boundary, same organisation still selected.
export function orgLive(ctx, org, currentOrgOf) {
  if (!accountLive(ctx)) return false;
  const want = orgCodeOf(org);
  if (!want) return false;
  try {
    return orgCodeOf(currentOrgOf?.()) === want;
  } catch {
    return false;
  }
}

// Settles only while the account and the selected organisation are both unchanged since the request was issued.
export function orgSettle(ctx, org, currentOrgOf, target, stillLive) {
  return settleWhen(() => orgLive(ctx, org, currentOrgOf) && (!stillLive || stillLive() === true), target);
}

export function orgChangedError() {
  const error = new Error("This screen changed before it could be saved. Open the organisation again.");
  error.status = 409;
  error.code = REQUEST_GATE.STALE;
  return error;
}

// Before a write leaves the device: still mounted, same account, same organisation, and a scope to write it under.
export function orgGuard(ctx, org, currentOrgOf) {
  if (!orgScopeOf(ctx, org) || !orgLive(ctx, org, currentOrgOf)) throw orgChangedError();
}
