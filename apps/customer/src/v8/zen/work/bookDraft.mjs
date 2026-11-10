// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Founder policy (2026-11-08): a draft keeps ONLY the selected service, the booking time and the general area. It never keeps the
// exact private address, landmark, postcode, coordinates, accuracy or the free-text problem description. After a restore the
// customer must re-enter the private address and the problem description before the request can be sent.
// 30-minute expiry, cleared on a successful send, on explicit cancel, and when read under a different/revoked owner.
// The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
// v2 key: drafts written by the earlier build (v1) may hold a private address, so v1 is removed whenever storage is touched.
//
// WRK-DRAFT-003 + corrections (CW2 Issue #72 6765460166, founder Issue #63 6765610860) — credential-free, stale-caller-safe adapter:
// Ownership is bound to the host-owned Auth V2 lifecycle, NOT to any bearer credential, AND to an IMMUTABLE caller-origin captured
// once when the draft session opens. The earlier version derived identity live from whatever ctx reference the caller still held
// (draftAuthFromCtx(ctx) read live getters), so a retained Account-A caller could adopt Account B (H1) or become a guest writer after
// logout/unmount (H2). The corrected model:
//   openDraftSession(ctx) captures the caller ORIGIN exactly once (kind + boundary + epoch), and keeps a live reader over the SAME ctx.
//   Every save/load/claim runs bindOp(): the operation is permitted only when the live host still reports the SAME confirmed identity
//   as the origin AND the live host-owned isCurrentBoundary() fence affirms the origin boundary. A caller whose live host identity has
//   moved to another account, to guest, to hydrating, or to unmounted/absent is REVOKED — it is denied and never reclassified.
// H4: the lifecycle collapses a missing-handle / invalid-identity establish into phase "signed_out", which the four-field contract
// cannot tell apart from an authoritative logged-out guest. So a bare signed_out is treated as AMBIGUOUS -> fail closed. A confirmed
// guest (and the guest->login claim) is enabled only when the host additionally asserts ctx.authConfirmedGuest === true (the required
// host addition, see REQUIRED-HOST-ADDITION below); under today's four-field host that flag is absent, so guest drafting stays dormant.
// The BLOB stores only ref/ts + service/slot/area — never a token, identity, boundary, epoch or PII. Ownership lives in a separate,
// versioned guard key (opaque boundary+epoch, or an explicit guest marker). There is NO raw-credential copy anywhere in this module.
//
// REQUIRED-HOST-ADDITION (documented for Gemini R-A/R-B; NOT a protected edit here): to re-enable confirmed-guest and guest->login
// claiming, the host must expose an authoritative confirmed-guest signal on ctx — `authConfirmedGuest: boolean`, true ONLY for an
// authoritative logged-out/never-authenticated state and false for a failed/handle-less establish. Until then this adapter fails closed
// for every signed_out state. An opaque session id is a session/instance epoch, not an immutable account id.
export const DRAFT_KEY = "howdi.work.bookdraft.v2";
const LEGACY_DRAFT_KEY = "howdi.work.bookdraft.v1";
const OWNER_KEY = "howdi.work.bookdraft.owner"; // sessionStorage guard; never holds a bearer credential
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written to the blob

const GUEST_GUARD = "bd2:guest";
const ACCT_PREFIX = "bd2:acct:";
// Mirrors the host contract's session-id shape (connect-auth-lifecycle.mjs SESSION_ID_RE). Defensive only; the authority is isCurrent().
const BOUNDARY_RE = /^session-[a-f0-9-]{32,36}$/;

const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
function purgeLegacy(s) { try { s.removeItem(LEGACY_DRAFT_KEY); } catch { /* storage blocked */ } }
function isValidBoundary(b) { return typeof b === "string" && BOUNDARY_RE.test(b); }

// Build the auth VIEW from a ctx (live getters). Internal: callers must never derive identity per-operation from a retained ctx —
// they go through openDraftSession()/bindOp(), which pin the origin. Exported only for host-contract tests.
export function draftAuthFromCtx(ctx) {
  if (!ctx || typeof ctx !== "object") return null;
  const isCurrent = typeof ctx.isCurrentBoundary === "function"
    ? (b) => { try { return ctx.isCurrentBoundary(b) === true; } catch { return false; } }
    : () => false;
  return {
    phase: typeof ctx.authPhase === "string" ? ctx.authPhase : undefined,
    boundary: typeof ctx.sessionBoundary === "string" ? ctx.sessionBoundary : null,
    epoch: Number.isFinite(ctx.authEpoch) ? ctx.authEpoch : 0,
    confirmedGuest: ctx.authConfirmedGuest === true, // REQUIRED-HOST-ADDITION; absent under the current four-field host
    isCurrent,
  };
}

// Readiness from a view: the authoritative classification used both to snapshot the origin and to read the live state.
//   { kind:"auth", boundary, epoch } | { kind:"guest" } | { kind:"ambiguous" } | { kind:"unknown" }
function readiness(view) {
  if (!view || typeof view.isCurrent !== "function") return { kind: "unknown" };
  if (view.phase === "signed_in" && isValidBoundary(view.boundary) && view.isCurrent(view.boundary) === true) {
    return { kind: "auth", boundary: view.boundary, epoch: String(Number(view.epoch) || 0) };
  }
  if (view.phase === "signed_out") return view.confirmedGuest ? { kind: "guest" } : { kind: "ambiguous" }; // H4: bare signed_out is ambiguous
  return { kind: "unknown" }; // hydrating, malformed, or no live boundary
}

// Open a draft session for a mounted caller. Capture the ORIGIN exactly once; keep a live reader over the SAME ctx reference.
export function openDraftSession(ctx) {
  const read = () => draftAuthFromCtx(ctx);
  const r0 = readiness(read());
  let origin;
  if (r0.kind === "auth") origin = { kind: "auth", boundary: r0.boundary, epoch: r0.epoch };
  else if (r0.kind === "guest") origin = { kind: "guest" };
  else origin = { kind: "blocked" }; // ambiguous (H4) or unknown -> fail closed for the life of this caller
  return { origin, read };
}

function liveFence(session, boundary) {
  const view = session.read();
  return !!view && typeof view.isCurrent === "function" && view.isCurrent(boundary) === true;
}

// Decide what this caller may do RIGHT NOW: it must still match its immutable origin and pass the live host fence.
//   { kind:"auth", boundary, epoch } | { kind:"claim", boundary, epoch } | { kind:"guest" } | { kind:"deny" }
function bindOp(session) {
  if (!session || !session.origin || typeof session.read !== "function") return { kind: "deny" };
  const o = session.origin;
  if (o.kind === "blocked") return { kind: "deny" }; // ambiguous/unknown origin never acts (H4)
  const v = readiness(session.read()); // live
  if (o.kind === "auth") {
    // H1/H2: the caller may act only while the live host still reports its ORIGIN account and the live fence affirms it. A move to
    // account B, to guest (logout), to hydrating, or to unmounted/absent all fail this and are denied — the caller is never rebound.
    if (v.kind === "auth" && v.boundary === o.boundary && v.epoch === o.epoch && liveFence(session, o.boundary)) {
      return { kind: "auth", boundary: o.boundary, epoch: o.epoch };
    }
    return { kind: "deny" };
  }
  // o.kind === "guest": a confirmed-guest caller. If it is still a confirmed guest, it acts as guest; if the SAME instance has since
  // signed in (live auth), that is the legitimate guest->login claim; anything else (ambiguous/unknown) is denied.
  if (v.kind === "guest") return { kind: "guest" };
  if (v.kind === "auth" && liveFence(session, v.boundary)) return { kind: "claim", boundary: v.boundary, epoch: v.epoch };
  return { kind: "deny" };
}

function acctGuard(b) { return `${ACCT_PREFIX}${b.epoch}:${b.boundary}`; }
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

// Write blob + guard and read BOTH back inside ONE try/catch (W1: no readback getItem outside the catch). Returns true only on a
// coherent committed+verified write; on any throw or mismatch it removes both keys and returns false.
function commitDraft(s, blob, guard) {
  try {
    s.setItem(DRAFT_KEY, blob);
    s.setItem(OWNER_KEY, guard);
    if (String(s.getItem(DRAFT_KEY) || "") !== blob || String(s.getItem(OWNER_KEY) || "") !== guard) {
      try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ }
      return false;
    }
    return true;
  } catch { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ } return false; }
}

// Re-stamp ownership during a guest->login claim: write the guard and read it back, the ENTIRE set+getItem sequence inside ONE
// try/catch (W1). On any throw or mismatch, deny and clean up both keys; never leave a partial claim behind.
function reguardClaim(s, guard) {
  try {
    s.setItem(OWNER_KEY, guard);
    if (String(s.getItem(OWNER_KEY) || "") !== guard) { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* blocked */ } return false; }
    return true;
  } catch { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* blocked */ } return false; }
}

// saveDraft(ref, data, session, { now }). Only a caller that still matches its immutable origin under the live host fence may write;
// everything else fails closed and clears any existing draft. The blob never contains a token, boundary, epoch or identity.
export function saveDraft(ref, data, session, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s || !ref) return false;
  purgeLegacy(s);
  const b = bindOp(session);
  if (b.kind === "deny") { clearDraft(); return false; } // revoked/stale/ambiguous -> never persist (H1/H2/H4)
  const guard = b.kind === "guest" ? GUEST_GUARD : acctGuard(b); // "auth" and "claim" both own as the live account
  const d = { ref: String(ref), ts: now }; for (const k of DRAFT_FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  return commitDraft(s, JSON.stringify(d), guard);
}

// loadDraft(ref, session, { now }). Returns only allow-listed fields, and only to a caller that proves a live, same-origin right to the
// draft. A draft owned by an account is readable only by that same live account caller; a guest draft is readable only by a confirmed
// guest, or claimed once by the SAME instance that has since signed in. Anything else fails closed and clears the owned data.
export function loadDraft(ref, session, opts = {}) {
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
  const b = bindOp(session);
  const owned = parseAcct(guard);

  if (owned) {
    // Owned draft: readable only by the same live, same-origin account caller (same boundary AND epoch). A switch to B, a logout to
    // guest, an unmounted/revoked caller, or any denial clears it and returns nothing (H1/H2).
    if (!(b.kind === "auth" && owned.boundary === b.boundary && owned.epoch === b.epoch)) { clearDraft(); return null; }
  } else if (guard === GUEST_GUARD) {
    if (b.kind === "claim") {
      // guest->login: the same instance signed in; claim once, with the whole guard write+readback exception-guarded (W1).
      if (!reguardClaim(s, acctGuard(b))) { return null; } // reguardClaim already cleaned up on failure
    } else if (b.kind !== "guest") {
      // ambiguous/unknown/auth-origin reader of a guest draft -> fail closed (H4; also blocks stale-caller guest adoption, H2).
      clearDraft(); return null;
    }
    // b.kind === "guest": a confirmed guest reads its own guest draft (only possible once the host asserts authConfirmedGuest).
  } else {
    clearDraft(); return null; // present blob with a missing/garbage guard is AMBIGUOUS, never a verified guest draft
  }

  if (ref && String(ref) !== String(raw.ref)) return null; // a different worker's draft: not surfaced, not removed
  const d = { ref: String(raw.ref), ts: Number(raw.ts) || 0 };
  for (const k of DRAFT_FIELDS) d[k] = String(raw[k] ?? "").slice(0, 600);
  return d;
}
