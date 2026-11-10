// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Founder policy (2026-11-08): a draft keeps ONLY the selected service, the booking time and the general area. It never keeps the
// exact private address, landmark, postcode, coordinates, accuracy or the free-text problem description. After a restore the
// customer must re-enter the private address and the problem description before the request can be sent.
// 30-minute expiry, cleared on a successful send, on explicit cancel, and when read under a different/revoked owner.
// The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
// v2 key: drafts written by the earlier build (v1) may hold a private address, so v1 is removed whenever storage is touched.
//
// WRK-DRAFT-003 integration (CW2 Issue #72 6765460166, founder Issue #63 6765610860 + master #78) — reconciled to the ACTUAL Auth V2
// host contract shipped by Gemini on gemini/auth-v2-boundary-20261110 @ 0017de0e. The host now gives each Zen ctx an IMMUTABLE
// caller-origin and live, instance-bound methods; the adapter consumes the CURRENT ctx on every operation and trusts the host's own
// origin + live fences (the host re-creates ctx on any identity change, so the current ctx always reflects the live caller):
//   ctx.callerOrigin      — frozen { phase, boundary, epoch, reason } captured once by the host for THIS ctx (immutable)
//   ctx.isCurrentBoundary(b) — live: true only while b is this instance's origin boundary AND still the live host boundary
//   ctx.isLiveInstance()  — live: true only while this instance's origin boundary is still the live host boundary
//   ctx.isConfirmedGuest()— live-ish: true for a live instance whose FROZEN origin is signed_out with reason "initial" | "logout".
//                           Per CW2 6767275609 this is stale-UNSAFE (stays true on a retained guest ctx after sign-in) and also true
//                           for a null-currentUser invalid establish that collapses to signed_out/"initial" — so it is necessary, not
//                           sufficient, and NOT safe to alias on its own.
//   ctx.isLiveGuest()     — REQUIRED-HOST-ADDITION: stale-safe live guest fence, true only while the host is live AND currently
//                           signed_out AND the live epoch still equals this caller's origin epoch (false after any transition).
// Readiness (authoritative; never token presence, never a cache marker, never a raw boolean field):
//   confirmed authenticated → isLiveInstance() AND isCurrentBoundary(origin.boundary) ; owner = origin.boundary+epoch
//   confirmed guest         → isConfirmedGuest() AND isLiveGuest()  (both; the live fence makes it stale-safe and excludes invalid auth)
//   unknown → fail closed   — hydrating, invalid, expired, unmounted, account-switched, any stale retained ctx, OR a guest with no live
//                             fence yet (current host) — so guest writes stay fail-closed until isLiveGuest() ships (H1/H2/H4)
// H1/H2: a retained Account-A ctx after a switch/logout/unmount fails isCurrentBoundary/isLiveInstance (host sets isLive=false on
// unmount and the live boundary moves on a switch), so it can neither read/write as A nor fall back to guest.
// The one-time guest->login claim is driven by the host RE-CREATING ctx with an authenticated origin after sign-in: a guest-guard
// draft read under an authenticated current ctx is claimed exactly once to that account (W1-safe write+readback).
// The BLOB stores only ref/ts + service/slot/area — never a token, identity, boundary, epoch or PII. Ownership lives in a separate,
// versioned guard key (opaque boundary+epoch, or an explicit guest marker). There is NO raw-credential copy anywhere in this module.
export const DRAFT_KEY = "howdi.work.bookdraft.v2";
const LEGACY_DRAFT_KEY = "howdi.work.bookdraft.v1";
const OWNER_KEY = "howdi.work.bookdraft.owner"; // sessionStorage guard; never holds a bearer credential
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written to the blob

const GUEST_GUARD = "bd2:guest";
const ACCT_PREFIX = "bd2:acct:";
// Mirrors the host contract's session-id shape (connect-auth-lifecycle.mjs SESSION_ID_RE). Defensive only; the authority is the host fences.
const BOUNDARY_RE = /^session-[a-f0-9-]{32,36}$/;

const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
function purgeLegacy(s) { try { s.removeItem(LEGACY_DRAFT_KEY); } catch { /* storage blocked */ } }
function isValidBoundary(b) { return typeof b === "string" && BOUNDARY_RE.test(b); }
function callBool(fn) { try { return fn() === true; } catch { return false; } } // host methods are untrusted at the boundary: never throw out

// Readiness derived from the host ctx's own immutable origin + live methods (current ctx, evaluated per operation).
//   { kind:"auth", boundary, epoch } | { kind:"guest" } | { kind:"unknown" }
export function draftReadiness(ctx) {
  if (!ctx || typeof ctx !== "object") return { kind: "unknown" };
  const origin = ctx.callerOrigin && typeof ctx.callerOrigin === "object" ? ctx.callerOrigin : null;
  const liveInstance = typeof ctx.isLiveInstance === "function" && callBool(() => ctx.isLiveInstance());
  const fence = (b) => typeof ctx.isCurrentBoundary === "function" && callBool(() => ctx.isCurrentBoundary(b));
  if (origin && isValidBoundary(origin.boundary) && liveInstance && fence(origin.boundary)) {
    return { kind: "auth", boundary: origin.boundary, epoch: String(Number(origin.epoch) || 0) };
  }
  // H4 (CW2 Issue #72 6767275609): isConfirmedGuest() is NECESSARY-BUT-NOT-SUFFICIENT. On the published host it is stale-true on a
  // retained guest ctx after sign-in (it tests the frozen origin reason + isLive, not the live phase/epoch), and a null-currentUser
  // invalid establish collapses to signed_out/"initial" and so also reports true. A guest is therefore granted ONLY when it is also
  // affirmed by the stale-safe LIVE guest fence isLiveGuest()/authLiveGuest (REQUIRED-HOST-ADDITION), which is false after any epoch
  // transition. Absent that fence — the current host — every signed_out state is unknown, so guest writes fail closed (no unsafe alias).
  const confirmedGuest = typeof ctx.isConfirmedGuest === "function" && callBool(() => ctx.isConfirmedGuest());
  const liveGuest = typeof ctx.isLiveGuest === "function" ? callBool(() => ctx.isLiveGuest()) : ctx.authLiveGuest === true;
  if (confirmedGuest && liveGuest) return { kind: "guest" };
  return { kind: "unknown" }; // hydrating / invalid / expired / unmounted / switched / stale / fenceless-guest -> fail closed
}

function acctGuard(r) { return `${ACCT_PREFIX}${r.epoch}:${r.boundary}`; }
function parseAcct(guard) {
  if (typeof guard !== "string" || !guard.startsWith(ACCT_PREFIX)) return null;
  const rest = guard.slice(ACCT_PREFIX.length);
  const i = rest.indexOf(":"); if (i <= 0) return null;
  const epoch = rest.slice(0, i); const boundary = rest.slice(i + 1);
  if (!/^\d+$/.test(epoch) || !isValidBoundary(boundary)) return null;
  return { epoch, boundary };
}

export function clearDraft() {
  const s = store(); if (!s) return;
  try { s.removeItem(DRAFT_KEY); } catch { /* storage blocked */ }
  try { s.removeItem(OWNER_KEY); } catch { /* storage blocked */ }
  purgeLegacy(s);
}

// Write blob + guard and read BOTH back inside ONE try/catch (W1: no readback getItem outside the catch). True only on a coherent
// committed+verified write; any throw or mismatch removes both keys and returns false.
function commitDraft(s, blob, guard) {
  try {
    s.setItem(DRAFT_KEY, blob); s.setItem(OWNER_KEY, guard);
    if (String(s.getItem(DRAFT_KEY) || "") !== blob || String(s.getItem(OWNER_KEY) || "") !== guard) {
      try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ } return false;
    }
    return true;
  } catch { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ } return false; }
}

// Re-stamp ownership during a one-time guest->login claim: the ENTIRE guard write+readback (setItem AND getItem) is inside ONE
// try/catch (W1). On any throw or mismatch, deny and clean up both keys; never leave a partial claim behind.
function reguardClaim(s, guard) {
  try {
    s.setItem(OWNER_KEY, guard);
    if (String(s.getItem(OWNER_KEY) || "") !== guard) { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* blocked */ } return false; }
    return true;
  } catch { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* blocked */ } return false; }
}

// saveDraft(ref, data, ctx, { now }). Pass the CURRENT ctx. Only a live authenticated instance or a confirmed guest may write; every
// other state fails closed and clears any existing draft. The blob never contains a token, boundary, epoch or identity.
export function saveDraft(ref, data, ctx, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s || !ref) return false;
  purgeLegacy(s);
  const r = draftReadiness(ctx);
  if (r.kind === "unknown") { clearDraft(); return false; } // revoked / stale / invalid / hydrating -> never persist (H1/H2/H4)
  const guard = r.kind === "guest" ? GUEST_GUARD : acctGuard(r);
  const d = { ref: String(ref), ts: now }; for (const k of DRAFT_FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  return commitDraft(s, JSON.stringify(d), guard);
}

// loadDraft(ref, ctx, { now }). Pass the CURRENT ctx. Returns only allow-listed fields, and only to a caller that proves a live right to
// the draft. An account-owned draft is readable only by that same live account; a guest draft is readable by a confirmed guest, or
// claimed exactly once by the live authenticated instance the host re-created after sign-in.
export function loadDraft(ref, ctx, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s) return null;
  purgeLegacy(s);
  let raw;
  try { raw = JSON.parse(s.getItem(DRAFT_KEY) || "null"); } catch { clearDraft(); return null; }
  if (!raw || typeof raw !== "object" || !raw.ref || now - Number(raw.ts || 0) > DRAFT_TTL_MS || now < Number(raw.ts || 0) - 60000) {
    if (raw) clearDraft(); return null; // absent, malformed, expired (30-min TTL) or future-skewed
  }
  let guard;
  try { guard = String(s.getItem(OWNER_KEY) || ""); } catch { clearDraft(); return null; } // unreadable guard -> fail closed
  const r = draftReadiness(ctx);
  const owned = parseAcct(guard);

  if (owned) {
    // Owned draft: readable only by the same live account (same boundary AND epoch). A switch to B, a logout, an unmounted/revoked or
    // stale caller, or an unknown reader all clear it and return nothing (H1/H2).
    if (!(r.kind === "auth" && owned.boundary === r.boundary && owned.epoch === r.epoch)) { clearDraft(); return null; }
  } else if (guard === GUEST_GUARD) {
    if (r.kind === "auth") {
      // guest->login: the host re-created ctx with an authenticated origin after sign-in; claim once (W1-safe) then surface.
      if (!reguardClaim(s, acctGuard(r))) return null; // reguardClaim cleaned up on failure
    } else if (r.kind !== "guest") {
      clearDraft(); return null; // unknown/invalid/stale reader of a guest draft -> fail closed (H4; blocks stale-caller adoption, H2)
    }
    // r.kind === "guest": a confirmed guest reads its own guest draft.
  } else {
    clearDraft(); return null; // present blob with a missing/garbage guard is AMBIGUOUS, never a verified guest draft
  }

  if (ref && String(ref) !== String(raw.ref)) return null; // a different worker's draft: not surfaced, not removed
  const d = { ref: String(raw.ref), ts: Number(raw.ts) || 0 };
  for (const k of DRAFT_FIELDS) d[k] = String(raw[k] ?? "").slice(0, 600);
  return d;
}
