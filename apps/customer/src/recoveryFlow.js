// D06 Phase 2A recovery flow (recoveryFlow.js). Pure, dependency-free state machine that MIRRORS a backend recovery attempt.
// The backend is authoritative: this module never decides that an identity proof is valid, never grants anything, never issues or
// stores a token, never makes a network call, never reads storage, never touches the DOM and never reads the clock on its own
// (time is always passed in). It only (1) maps backend events to client phases, (2) refuses transitions that are illegal or that
// contradict the agreed recovery policy (it can only ever be STRICTER than the backend, never more permissive), and (3) supplies
// generic, non-enumerating copy.
//
// Policy mirrored (founder/ChatGPT D06 decisions): two independently verified factor families -> immediate recovery; one factor ->
// delayed, cancellable hold, never for privileged identities (duration comes from the backend, `hold_until`); zero factors -> independently
// reviewed, time-locked assistance; privileged identities finish in a RESTRICTED phase; recovery restores authentication only and never
// grants roles/ownership/entitlements or overrides suspended/blocked/other non-active status.

export const PHASE = Object.freeze({
  IDLE: "idle", REQUESTED: "requested", MORE_FACTORS: "more_factors", HOLD: "hold", REVIEW: "review", READY: "ready",
  COMPLETED: "completed", RESTRICTED: "restricted", CANCELLED: "cancelled", REJECTED: "rejected", EXPIRED: "expired", UNAVAILABLE: "unavailable",
});
export const TERMINAL = Object.freeze([PHASE.COMPLETED, PHASE.RESTRICTED, PHASE.CANCELLED, PHASE.REJECTED, PHASE.EXPIRED, PHASE.UNAVAILABLE]);

export const EVENT = Object.freeze({
  START_ACCEPTED: "START_ACCEPTED", ASSISTED_OPENED: "ASSISTED_OPENED", FACTOR_VERIFIED: "FACTOR_VERIFIED", FACTOR_FAILED: "FACTOR_FAILED",
  CHALLENGE_EXPIRED: "CHALLENGE_EXPIRED", HOLD_RELEASED: "HOLD_RELEASED", REVIEW_DECIDED: "REVIEW_DECIDED", CANCEL_CONFIRMED: "CANCEL_CONFIRMED",
  COMPLETE_CONFIRMED: "COMPLETE_CONFIRMED", REJECTED: "REJECTED", EXPIRED: "EXPIRED", UNAVAILABLE: "UNAVAILABLE",
});

export const ERROR = Object.freeze({
  BAD_EVENT: "BAD_EVENT", TERMINAL: "TERMINAL", NOT_ALLOWED: "NOT_ALLOWED", REF_MISMATCH: "REF_MISMATCH", ALREADY_COMPLETED: "ALREADY_COMPLETED",
  DUPLICATE_FACTOR_FAMILY: "DUPLICATE_FACTOR_FAMILY", PROTOCOL_VIOLATION: "PROTOCOL_VIOLATION", MISSING_FACTOR: "MISSING_FACTOR",
  NO_TRUSTED_TIME: "NO_TRUSTED_TIME", HOLD_INVALID: "HOLD_INVALID", HOLD_NOT_FUTURE: "HOLD_NOT_FUTURE", STATUS_REQUIRED: "STATUS_REQUIRED", STATUS_INVALID: "STATUS_INVALID",
});

// Factor kinds -> independence family. Two factors are independent only if their families differ (SMS and WhatsApp codes are both "phone").
export const FACTOR_FAMILY = Object.freeze({ phone_otp: "phone", whatsapp_otp: "phone", sms_otp: "phone", email_otp: "email", google: "google", passkey: "passkey", recovery_code: "recovery_code" });
export const familyOf = (kind) => (typeof kind === "string" && Object.prototype.hasOwnProperty.call(FACTOR_FAMILY, kind) ? FACTOR_FAMILY[kind] : null);

// Phase 2B: events are validated against a strict, event-type-specific FIELD ALLOW-LIST. Any other own key (session/token/credential/cookie/role/
// ownership/grant aliases of any spelling, reviewer identities, unknown fields) refuses the whole event, and nothing unknown is ever copied into state.
// Account-status vocabulary (mirrors backend/account-status.cjs CANONICAL; the backend, not this module, owns the meaning of each status).
const STATUSES = Object.freeze(["ACTIVE", "PENDING", "INACTIVE", "SUSPENDED", "BLOCKED", "DEACTIVATED", "DELETION_PENDING", "DELETED"]);
const COMMON = ["type", "ref", "account_status"];
const ALLOWED = Object.freeze({
  START_ACCEPTED: [...COMMON, "expires_at", "factors_offered", "privileged"],
  ASSISTED_OPENED: [...COMMON, "privileged"],
  FACTOR_VERIFIED: [...COMMON, "factor", "outcome", "remaining", "hold_until", "privileged"],
  FACTOR_FAILED: COMMON, CHALLENGE_EXPIRED: COMMON, HOLD_RELEASED: COMMON, CANCEL_CONFIRMED: COMMON, EXPIRED: COMMON, UNAVAILABLE: COMMON,
  REVIEW_DECIDED: [...COMMON, "decision", "independent_review", "executes_after"],
  COMPLETE_CONFIRMED: [...COMMON, "restricted"],
  REJECTED: [...COMMON, "code"],
});
const BOOLEAN_FIELDS = ["privileged", "restricted", "independent_review"];
const MAX_LIST = 16;
const CODE_RE = /^[A-Z][A-Z0-9_]{0,63}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const freeze = (o) => Object.freeze(o);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" && v.length > 0 && v.length <= 200 ? v : null);
// Strict timestamp: a positive safe-integer epoch in milliseconds, or an ISO-8601 string with an explicit offset. Nothing else ("0", "2026", booleans, arrays).
const ms = (v) => {
  if (typeof v === "number") return Number.isSafeInteger(v) && v > 0 ? v : null;
  if (typeof v === "string" && ISO_RE.test(v)) { const t = Date.parse(v); return Number.isFinite(t) && t > 0 ? t : null; }
  return null;
};
// Reads one own DATA property without invoking accessors; undefined when absent.
const dataProp = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return d !== undefined && Object.hasOwn(d, "value") ? d.value : undefined; };
const list = (v) => { // own-data array of strings, bounded; null when malformed
  if (!Array.isArray(v)) return null; const n = dataProp(v, "length"); if (typeof n !== "number" || n > MAX_LIST) return null;
  const out = []; for (let i = 0; i < n; i += 1) { const e = dataProp(v, String(i)); if (typeof e !== "string") return null; out.push(e); } return out;
};
// Returns { ok:true, ev } with a null-prototype copy holding ONLY allowed own data properties, or { ok:false, error }.
function snapshotEvent(event) {
  if (!isObj(event)) return { ok: false, error: ERROR.BAD_EVENT };
  const proto = Object.getPrototypeOf(event);
  if (proto !== Object.prototype && proto !== null) return { ok: false, error: ERROR.BAD_EVENT }; // G:event-proto
  const type = dataProp(event, "type");
  if (typeof type !== "string" || !Object.hasOwn(ALLOWED, type)) return { ok: false, error: ERROR.BAD_EVENT };
  const allowed = ALLOWED[type]; const ev = Object.create(null);
  for (const k of Reflect.ownKeys(event)) {
    if (typeof k !== "string" || !allowed.includes(k)) return { ok: false, error: ERROR.PROTOCOL_VIOLATION }; // G:event-allowlist
    const d = Object.getOwnPropertyDescriptor(event, k);
    if (d === undefined || !Object.hasOwn(d, "value")) return { ok: false, error: ERROR.PROTOCOL_VIOLATION }; // G:event-accessor
    ev[k] = d.value;
  }
  for (const k of BOOLEAN_FIELDS) if (k in ev && typeof ev[k] !== "boolean") return { ok: false, error: ERROR.PROTOCOL_VIOLATION }; // G:boolean-types
  for (const k of ["factors_offered", "remaining"]) if (k in ev) { const l = list(ev[k]); if (l === null) return { ok: false, error: ERROR.PROTOCOL_VIOLATION }; ev[k] = l; } // G:list-shape
  for (const k of ["factors_offered", "remaining"]) if (k in ev && !(ev[k].every((f) => familyOf(f) !== null) && new Set(ev[k]).size === ev[k].length)) return { ok: false, error: ERROR.PROTOCOL_VIOLATION }; // G:factor-kinds
  if ("code" in ev && !(typeof ev.code === "string" && CODE_RE.test(ev.code))) return { ok: false, error: ERROR.PROTOCOL_VIOLATION }; // G:code-shape
  return { ok: true, ev: freeze(ev) };
}
// A hold/lock time is valid only if it is a strictly later instant than the explicitly supplied trusted `now`. No duration is assumed or enforced here:
// the minimum hold is backend policy. Returns { until } or { error }.
function futureTime(value, now) {
  const n = ms(now); if (n === null) return { error: ERROR.NO_TRUSTED_TIME }; // G:trusted-now
  if (value === undefined) return { error: ERROR.HOLD_INVALID }; // G:hold-required
  const t = ms(value); if (t === null) return { error: ERROR.HOLD_INVALID }; // G:hold-valid
  if (t <= n) return { error: ERROR.HOLD_NOT_FUTURE }; // G:hold-future
  return { until: t };
}

// Backend codes that would reveal account state. They all collapse into the one generic UNAVAILABLE phase.
const REVEALING_CODES = ["ACCOUNT_SUSPENDED", "ACCOUNT_BLOCKED", "ACCOUNT_DELETED", "ACCOUNT_DEACTIVATED", "ACCOUNT_DELETION_PENDING", "ACCOUNT_NOT_FOUND", "NO_ACCOUNT", "NOT_ELIGIBLE", "UNKNOWN_IDENTIFIER", "STATUS_RESTRICTED"];

export const initial = () => freeze({ phase: PHASE.IDLE, ref: null, privileged: false, factorsOffered: freeze([]), verified: freeze([]), remaining: freeze([]), attemptExpiresAt: null, holdUntil: null, holdKind: null, notice: null });

const fail = (state, error) => freeze({ state, ok: false, error });
const ok = (state) => freeze({ state: freeze(state), ok: true, error: null });
const to = (s, patch) => freeze({ ...s, ...patch, factorsOffered: freeze([...(patch.factorsOffered || s.factorsOffered)]), verified: freeze([...(patch.verified || s.verified)]), remaining: freeze([...(patch.remaining || s.remaining)]) });
const unavailable = (s) => to(s, { phase: PHASE.UNAVAILABLE, holdUntil: null, holdKind: null, notice: null });

// Lists reaching here were already validated by snapshotEvent (known kinds, no duplicates). Nothing is filtered or defaulted.
const kinds = (list) => [...list];
const fams = (verified) => new Set(verified.map(familyOf));

// transition(state, event, now?) -> { state, ok, error }. Never throws; never mutates; on any refusal returns the SAME state object (safe to retry).
// `now` is the caller's explicitly supplied TRUSTED time (epoch ms or ISO with offset). It is used only to validate that a required hold is in the future;
// this module never reads a clock. It does not decide hold length: the minimum is backend policy.
export function transition(state, event, now) {
  try {
    if (!isObj(state)) return fail(state, ERROR.BAD_EVENT);
    const snap = snapshotEvent(event); if (!snap.ok) return fail(state, snap.error);
    const ev = snap.ev; const type = ev.type; const s = state;
    // Terminal phases accept nothing, except that a repeated completion is named explicitly.
    if (TERMINAL.includes(s.phase)) {
      if (type === EVENT.COMPLETE_CONFIRMED && (s.phase === PHASE.COMPLETED || s.phase === PHASE.RESTRICTED)) return fail(s, ERROR.ALREADY_COMPLETED);
      return fail(s, ERROR.TERMINAL);
    }
    // From here every event except START_ACCEPTED/ASSISTED_OPENED must belong to the current attempt. This check comes BEFORE any event can end the attempt
    // (REJECTED, EXPIRED, UNAVAILABLE, or a non-ACTIVE account_status): an absent, stale or foreign ref changes nothing.
    const isStart = type === EVENT.START_ACCEPTED || type === EVENT.ASSISTED_OPENED;
    if (!isStart) {
      if (s.phase === PHASE.IDLE) return fail(s, ERROR.NOT_ALLOWED);
      if (str(ev.ref) === null || ev.ref !== s.ref) return fail(s, ERROR.REF_MISMATCH); // G:attempt-ref
    }
    // Account status: only the exact canonical "ACTIVE" lets an attempt continue. Any other value collapses to the one generic phase, so recovery never
    // overrides a suspended/blocked/other non-active account. A COMPLETE event must carry a status from the known vocabulary (checked again below).
    if ("account_status" in ev) {
      const st = ev.account_status;
      if (type === EVENT.COMPLETE_CONFIRMED && !(typeof st === "string" && STATUSES.includes(st))) return fail(s, ERROR.STATUS_INVALID); // G:status-valid
      if (st !== "ACTIVE") return ok(unavailable(s)); // G:status-active
    }
    if (type === EVENT.UNAVAILABLE) return ok(unavailable(s));
    if (type === EVENT.REJECTED) {
      if (typeof ev.code === "string" && REVEALING_CODES.includes(ev.code)) return ok(unavailable(s));
      return ok(to(s, { phase: PHASE.REJECTED, holdUntil: null, holdKind: null, notice: null }));
    }
    if (type === EVENT.EXPIRED) return ok(to(s, { phase: PHASE.EXPIRED, holdUntil: null, holdKind: null, notice: null }));
    switch (type) {
      case EVENT.START_ACCEPTED: {
        if (s.phase !== PHASE.IDLE) return fail(s, ERROR.NOT_ALLOWED);
        const ref = str(ev.ref); if (!ref) return fail(s, ERROR.BAD_EVENT);
        if (!("factors_offered" in ev)) return fail(s, ERROR.PROTOCOL_VIOLATION); // G:offered-required
        const exp = ev.expires_at === undefined ? null : ms(ev.expires_at); if (ev.expires_at !== undefined && exp === null) return fail(s, ERROR.BAD_EVENT);
        return ok(to(s, { phase: PHASE.REQUESTED, ref, privileged: ev.privileged === true, factorsOffered: kinds(ev.factors_offered), attemptExpiresAt: exp }));
      }
      case EVENT.ASSISTED_OPENED: {
        if (s.phase !== PHASE.IDLE && s.phase !== PHASE.REQUESTED) return fail(s, ERROR.NOT_ALLOWED);
        const ref = s.phase === PHASE.IDLE ? str(ev.ref) : (ev.ref === s.ref ? s.ref : null); if (!ref) return fail(s, s.phase === PHASE.IDLE ? ERROR.BAD_EVENT : ERROR.REF_MISMATCH);
        return ok(to(s, { phase: PHASE.REVIEW, ref, privileged: s.privileged || ev.privileged === true, holdKind: "assisted" }));
      }
      case EVENT.FACTOR_VERIFIED: {
        if (s.phase !== PHASE.REQUESTED && s.phase !== PHASE.MORE_FACTORS) return fail(s, ERROR.NOT_ALLOWED);
        const fam = familyOf(ev.factor); if (!fam) return fail(s, ERROR.MISSING_FACTOR);
        if (fams(s.verified).has(fam)) return fail(s, ERROR.DUPLICATE_FACTOR_FAMILY);
        // Fields that do not belong to the stated outcome are ambiguous and refused (never silently ignored).
        if (("hold_until" in ev && ev.outcome !== "hold") || ("remaining" in ev && ev.outcome !== "more_required")) return fail(s, ERROR.PROTOCOL_VIOLATION); // G:outcome-fields
        const verified = [...s.verified, ev.factor]; const nf = fams(verified).size;
        const privileged = s.privileged || ev.privileged === true;
        const base = { verified, privileged, notice: null };
        switch (ev.outcome) {
          case "more_required":
            if (!("remaining" in ev) || ev.remaining.length === 0) return fail(s, ERROR.PROTOCOL_VIOLATION); // G:remaining-required
            return ok(to(s, { ...base, phase: PHASE.MORE_FACTORS, remaining: kinds(ev.remaining) }));
          case "ready": if (nf < 2) return fail(s, ERROR.PROTOCOL_VIOLATION); return ok(to(s, { ...base, phase: PHASE.READY, remaining: [] }));
          case "hold": {
            if (nf !== 1 || privileged) return fail(s, ERROR.PROTOCOL_VIOLATION);
            const h = futureTime(ev.hold_until, now); if (h.error) return fail(s, h.error);
            return ok(to(s, { ...base, phase: PHASE.HOLD, holdKind: "delayed", holdUntil: h.until, remaining: [] }));
          }
          case "review": return ok(to(s, { ...base, phase: PHASE.REVIEW, holdKind: "assisted" }));
          default: return fail(s, ERROR.BAD_EVENT);
        }
      }
      case EVENT.FACTOR_FAILED:
        if (s.phase !== PHASE.REQUESTED && s.phase !== PHASE.MORE_FACTORS) return fail(s, ERROR.NOT_ALLOWED);
        return ok(to(s, { notice: "try_again" }));
      case EVENT.CHALLENGE_EXPIRED:
        if (s.phase !== PHASE.REQUESTED && s.phase !== PHASE.MORE_FACTORS) return fail(s, ERROR.NOT_ALLOWED);
        return ok(to(s, { notice: "code_expired" }));
      case EVENT.REVIEW_DECIDED: {
        if (s.phase !== PHASE.REVIEW) return fail(s, ERROR.NOT_ALLOWED);
        if (ev.decision === "rejected") { if ("executes_after" in ev || "independent_review" in ev) return fail(s, ERROR.PROTOCOL_VIOLATION); return ok(to(s, { phase: PHASE.REJECTED, holdUntil: null, holdKind: null })); }
        if (ev.decision !== "approved") return fail(s, ERROR.BAD_EVENT);
        // Approval needs an explicit independent_review === true from the backend. This module cannot verify WHO reviewed (two distinct reviewers,
        // requester exclusion): that is a backend control and no reviewer identity field is accepted here.
        if (ev.independent_review !== true) return fail(s, ERROR.PROTOCOL_VIOLATION); // G:independent-review
        const h = futureTime(ev.executes_after, now); if (h.error) return fail(s, h.error);
        return ok(to(s, { phase: PHASE.HOLD, holdKind: "assisted", holdUntil: h.until }));
      }
      case EVENT.HOLD_RELEASED:
        if (s.phase !== PHASE.HOLD) return fail(s, ERROR.NOT_ALLOWED);
        return ok(to(s, { phase: PHASE.READY, holdUntil: null, holdKind: s.holdKind }));
      case EVENT.CANCEL_CONFIRMED:
        return ok(to(s, { phase: PHASE.CANCELLED, holdUntil: null, holdKind: null, notice: null }));
      case EVENT.COMPLETE_CONFIRMED: {
        if (s.phase !== PHASE.READY) return fail(s, ERROR.NOT_ALLOWED);
        // Completion is valid only with a backend-issued explicit status; the vocabulary/ACTIVE checks above already ran when it is present.
        if (!("account_status" in ev)) return fail(s, ERROR.STATUS_REQUIRED); // G:status-required
        const restricted = ev.restricted === true;
        if (s.privileged && !restricted) return fail(s, ERROR.PROTOCOL_VIOLATION); // G:privileged-restricted
        return ok(to(s, { phase: restricted ? PHASE.RESTRICTED : PHASE.COMPLETED, holdUntil: null, notice: null }));
      }
      default: return fail(s, ERROR.BAD_EVENT);
    }
  } catch { return fail(state, ERROR.BAD_EVENT); }
}

// Client-side clock helpers. Time is passed in; the backend still decides at completion. tick only EXPIRES an attempt that has plainly passed.
export function tick(state, now) {
  const t = ms(now); if (!isObj(state) || t === null || TERMINAL.includes(state.phase) || state.phase === PHASE.IDLE) return state;
  return state.attemptExpiresAt !== null && t >= state.attemptExpiresAt ? to(state, { phase: PHASE.EXPIRED, holdUntil: null, holdKind: null, notice: null }) : state;
}
// Display only: how long until the backend is expected to release the hold. Never used to complete anything.
export function holdRemainingMs(state, now) { const t = ms(now); return isObj(state) && state.phase === PHASE.HOLD && state.holdUntil !== null && t !== null ? Math.max(0, state.holdUntil - t) : 0; }
export const isTerminal = (s) => isObj(s) && TERMINAL.includes(s.phase);
export const canComplete = (s) => isObj(s) && s.phase === PHASE.READY;
export const canCancel = (s) => isObj(s) && [PHASE.REQUESTED, PHASE.MORE_FACTORS, PHASE.HOLD, PHASE.REVIEW, PHASE.READY].includes(s.phase);
export function nextAction(s) {
  if (!isObj(s)) return "none";
  switch (s.phase) {
    case PHASE.IDLE: return "start";
    case PHASE.REQUESTED: return s.factorsOffered.length ? "choose_factor" : "request_assistance";
    case PHASE.MORE_FACTORS: return "choose_factor";
    case PHASE.HOLD: case PHASE.REVIEW: return "wait";
    case PHASE.READY: return "complete";
    default: return "none";
  }
}

// Generic copy. Failure, unknown account and every non-active status share ONE message so nothing about account existence or state leaks.
export const GENERIC_FAILURE = "We couldn't complete recovery. Check your details and try again later, or contact HOWDI support.";
export function messageFor(s) {
  const phase = isObj(s) ? s.phase : PHASE.IDLE;
  switch (phase) {
    case PHASE.IDLE: return "Recover your HOWDI account.";
    case PHASE.REQUESTED: return s?.notice === "code_expired" ? "That code has expired. Request a new one." : s?.notice === "try_again" ? "That didn't work. Check the code or request a new one." : "If we can help with this account, we've sent a code to the contact details it has on file.";
    case PHASE.MORE_FACTORS: return "One more check is needed to protect this account.";
    case PHASE.HOLD: return "Recovery is on hold for your protection. You can cancel it at any time.";
    case PHASE.REVIEW: return "Your request is with HOWDI for review. We'll tell you what happens next.";
    case PHASE.READY: return "You can finish recovering your account.";
    case PHASE.COMPLETED: return "Recovery is complete. Sign in again to continue.";
    case PHASE.RESTRICTED: return "Recovery is complete. For your protection, some actions need an extra check after you sign in.";
    case PHASE.CANCELLED: return "Recovery was cancelled.";
    case PHASE.EXPIRED: return "This recovery request has expired. You can start again.";
    case PHASE.REJECTED: case PHASE.UNAVAILABLE: default: return GENERIC_FAILURE;
  }
}
