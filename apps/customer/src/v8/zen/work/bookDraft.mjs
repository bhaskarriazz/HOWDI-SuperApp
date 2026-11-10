// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Founder policy (2026-11-08): a draft keeps ONLY the selected service, the booking time and the general area. It never keeps the
// exact private address, landmark, postcode, coordinates, accuracy or the free-text problem description. After a restore the
// customer must re-enter the private address and the problem description before the request can be sent.
// 30-minute expiry, cleared on a successful send, on explicit cancel, and when read under a different owner.
// The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
// v2 key: drafts written by the earlier build (v1) may hold a private address, so v1 is removed whenever storage is touched.
//
// WRK-DRAFT-003 (credential-free adapter, approved Auth V2 contract — Issue #63 6761202229): ownership is bound to the host-owned
// Auth V2 lifecycle, NOT to any bearer credential. The caller supplies an auth view derived from ctx:
//   auth = { phase, boundary, epoch, isCurrent(b) }
//     phase    — connect-auth-lifecycle phase: "signed_out" | "hydrating" | "signed_in"
//     boundary — selectBoundary(): an opaque "session-<uuid>" when signed_in with a live boundary, else null (NOT the bearer token)
//     epoch    — monotonic auth epoch (transition counter)
//     isCurrent(b) — the LIVE host-owned isCurrentBoundary check; true only while b is the live boundary
// Readiness is derived from that view (never from token presence or a cache marker):
//   - confirmed guest        → phase "signed_out"
//   - confirmed authenticated → phase "signed_in" AND a valid boundary AND isCurrent(boundary) === true
//   - unknown (fail closed)  → "hydrating", a signed-in state without a live boundary, a STALE mounted caller whose boundary is no
//                              longer live (isCurrent false), or any missing/malformed auth view.
// The draft BLOB stores only ref/ts + service/slot/area (the allow-list) — never a token, identity, boundary or PII. Ownership lives in
// a separate, versioned guard key that records the opaque boundary+epoch that owns the draft; a guest draft carries an explicit
// versioned guest guard. There is NO raw-credential copy anywhere in this module.
export const DRAFT_KEY = "howdi.work.bookdraft.v2";
const LEGACY_DRAFT_KEY = "howdi.work.bookdraft.v1";
const OWNER_KEY = "howdi.work.bookdraft.owner"; // sessionStorage guard — see guard grammar below; never holds a bearer credential
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written to the blob

// Guard grammar (versioned so a missing/old guard is never mistaken for a verified guest):
//   "bd2:guest"                 → a verified guest draft
//   "bd2:acct:<epoch>:<boundary>" → owned by that opaque session boundary at that epoch
const GUEST_GUARD = "bd2:guest";
const ACCT_PREFIX = "bd2:acct:";
// Mirrors the host contract's session-id shape (connect-auth-lifecycle.mjs SESSION_ID_RE). Defensive only; the authority is isCurrent().
const BOUNDARY_RE = /^session-[a-f0-9-]{32,36}$/;

const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
function purgeLegacy(s) { try { s.removeItem(LEGACY_DRAFT_KEY); } catch { /* storage blocked */ } }
function isValidBoundary(b) { return typeof b === "string" && BOUNDARY_RE.test(b); }

// Map a Zen ctx to the auth view this module consumes. Until the host contract (App.jsx zenHostProps + ZenHost ctx, owners Gemini /
// Q-005 Writer A) is wired, ctx carries none of these fields, so the view resolves to "unknown" and the adapter fails closed.
export function draftAuthFromCtx(ctx) {
  if (!ctx || typeof ctx !== "object") return null;
  const isCurrent = typeof ctx.isCurrentBoundary === "function"
    ? (b) => { try { return ctx.isCurrentBoundary(b) === true; } catch { return false; } }
    : () => false;
  return {
    phase: typeof ctx.authPhase === "string" ? ctx.authPhase : undefined,
    boundary: typeof ctx.sessionBoundary === "string" ? ctx.sessionBoundary : null,
    epoch: Number.isFinite(ctx.authEpoch) ? ctx.authEpoch : 0,
    isCurrent,
  };
}

// Readiness from the auth view. Returns one of:
//   { kind: "guest" } | { kind: "auth", boundary, epoch } | { kind: "unknown" }
function readiness(auth) {
  if (!auth || typeof auth.isCurrent !== "function") return { kind: "unknown" };
  if (auth.phase === "signed_out") return { kind: "guest" };
  if (auth.phase === "signed_in" && isValidBoundary(auth.boundary) && auth.isCurrent(auth.boundary) === true) {
    return { kind: "auth", boundary: auth.boundary, epoch: String(Number(auth.epoch) || 0) };
  }
  return { kind: "unknown" }; // hydrating, no live boundary, or a stale caller (isCurrent false)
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

// saveDraft(ref, data, auth, { now }). The draft is owned by the current readiness: a confirmed guest writes a guest draft; a confirmed
// authenticated session writes a draft owned by its opaque boundary+epoch. Unknown readiness writes nothing and clears any existing
// draft (fail closed). The blob never contains a token, boundary, epoch or identity. Write + guard are read back; any incoherence clears both.
export function saveDraft(ref, data, auth, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s || !ref) return false;
  purgeLegacy(s);
  const r = readiness(auth);
  if (r.kind === "unknown") { clearDraft(); return false; } // fail closed: never persist under an unproven identity
  const guard = r.kind === "guest" ? GUEST_GUARD : acctGuard(r);
  const d = { ref: String(ref), ts: now }; for (const k of DRAFT_FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  const blob = JSON.stringify(d);
  try {
    s.setItem(DRAFT_KEY, blob);
    s.setItem(OWNER_KEY, guard);
    // Atomic read-back: both the blob and the guard must be coherently committed, or we deny and clear.
    if (String(s.getItem(DRAFT_KEY) || "") !== blob || String(s.getItem(OWNER_KEY) || "") !== guard) {
      try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ }
      return false;
    }
    return true;
  } catch { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ } return false; }
}

// loadDraft(ref, auth, { now }). Only allow-listed fields are ever returned; ownership is never returned. When `ref` is given, only a
// draft for that worker is surfaced. Ownership is proven from the live auth view — the caller passes no identity and no token.
export function loadDraft(ref, auth, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s) return null;
  purgeLegacy(s);
  let raw;
  try { raw = JSON.parse(s.getItem(DRAFT_KEY) || "null"); } catch { clearDraft(); return null; }
  if (!raw || typeof raw !== "object" || !raw.ref || now - Number(raw.ts || 0) > DRAFT_TTL_MS || now < Number(raw.ts || 0) - 60000) {
    if (raw) clearDraft(); return null; // absent, malformed, expired (30-min TTL) or future-skewed
  }
  // The guard key must be readable; if it is not, we cannot prove ownership, so fail closed.
  let guard;
  try { guard = String(s.getItem(OWNER_KEY) || ""); } catch { clearDraft(); return null; }
  const r = readiness(auth);
  const owned = parseAcct(guard);

  if (owned) {
    // An owned draft is readable only by the SAME live session: same opaque boundary AND same epoch (isCurrent already enforced in
    // readiness). A different account, a rotated boundary, a signed-out/guest reader or an unknown/stale reader gets nothing + clear.
    if (!(r.kind === "auth" && owned.boundary === r.boundary && owned.epoch === r.epoch)) { clearDraft(); return null; }
  } else if (guard === GUEST_GUARD) {
    if (r.kind === "auth") {
      // Guest-to-login: the first confirmed authenticated reader CLAIMS the guest draft once (so a second session cannot inherit it).
      // The claim must be read back before the draft is returned; a failed ownership write denies and clears (fail closed).
      const g = acctGuard(r);
      try { s.setItem(OWNER_KEY, g); } catch { clearDraft(); return null; }
      if (String(s.getItem(OWNER_KEY) || "") !== g) { clearDraft(); return null; }
    } else if (r.kind === "unknown") {
      return null; // leave the guest draft intact (it belongs to no account); surface nothing under an unproven identity
    }
    // r.kind === "guest": a guest reads its own guest draft.
  } else {
    // Present blob with a missing/empty or unrecognized guard. Per contract this is AMBIGUOUS, never a verified guest draft → clear.
    clearDraft(); return null;
  }

  if (ref && String(ref) !== String(raw.ref)) return null; // a different worker's draft: not surfaced, not removed
  const d = { ref: String(raw.ref), ts: Number(raw.ts) || 0 };
  for (const k of DRAFT_FIELDS) d[k] = String(raw[k] ?? "").slice(0, 600);
  return d;
}
