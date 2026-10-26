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
});

// Factor kinds -> independence family. Two factors are independent only if their families differ (SMS and WhatsApp codes are both "phone").
export const FACTOR_FAMILY = Object.freeze({ phone_otp: "phone", whatsapp_otp: "phone", sms_otp: "phone", email_otp: "email", google: "google", passkey: "passkey", recovery_code: "recovery_code" });
export const familyOf = (kind) => (typeof kind === "string" && Object.prototype.hasOwnProperty.call(FACTOR_FAMILY, kind) ? FACTOR_FAMILY[kind] : null);

// Backend payload keys that must never appear in a recovery event: the flow restores authentication only. Session issuance happens through
// the normal sign-in layer after completion; this module never holds a token.
const FORBIDDEN_KEYS = ["session", "session_token", "token", "access_token", "refresh_token", "roles", "role", "permissions", "entitlements", "ownership", "owner", "grants", "grant", "is_admin"];
// Backend codes that would reveal account state. They all collapse into the one generic UNAVAILABLE phase.
const REVEALING_CODES = ["ACCOUNT_SUSPENDED", "ACCOUNT_BLOCKED", "ACCOUNT_DELETED", "ACCOUNT_DEACTIVATED", "ACCOUNT_DELETION_PENDING", "ACCOUNT_NOT_FOUND", "NO_ACCOUNT", "NOT_ELIGIBLE", "UNKNOWN_IDENTIFIER", "STATUS_RESTRICTED"];

const freeze = (o) => Object.freeze(o);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" && v.length > 0 && v.length <= 200 ? v : null);
const ms = (v) => (typeof v === "string" || typeof v === "number" ? (Number.isFinite(new Date(v).getTime()) ? new Date(v).getTime() : null) : null);

export const initial = () => freeze({ phase: PHASE.IDLE, ref: null, privileged: false, factorsOffered: freeze([]), verified: freeze([]), remaining: freeze([]), attemptExpiresAt: null, holdUntil: null, holdKind: null, notice: null });

const fail = (state, error) => freeze({ state, ok: false, error });
const ok = (state) => freeze({ state: freeze(state), ok: true, error: null });
const to = (s, patch) => freeze({ ...s, ...patch, factorsOffered: freeze([...(patch.factorsOffered || s.factorsOffered)]), verified: freeze([...(patch.verified || s.verified)]), remaining: freeze([...(patch.remaining || s.remaining)]) });
const unavailable = (s) => to(s, { phase: PHASE.UNAVAILABLE, holdUntil: null, holdKind: null, notice: null });

function containsForbidden(ev) {
  const seen = new Set(); const walk = (v, depth) => {
    if (!isObj(v) || depth > 4 || seen.has(v)) return false; seen.add(v);
    return Object.keys(v).some((k) => FORBIDDEN_KEYS.includes(k.toLowerCase()) || walk(v[k], depth + 1));
  };
  return walk(ev, 0);
}
const kinds = (list) => (Array.isArray(list) ? list.filter((k) => familyOf(k) !== null) : []);
const fams = (verified) => new Set(verified.map(familyOf));

// transition(state, event, now?) -> { state, ok, error }. Never throws; never mutates; on any refusal returns the SAME state.
export function transition(state, event) {
  try {
    if (!isObj(state) || !isObj(event) || typeof event.type !== "string" || !Object.values(EVENT).includes(event.type)) return fail(state, ERROR.BAD_EVENT);
    const s = state;
    // Terminal phases accept nothing, except that a repeated completion is named explicitly.
    if (TERMINAL.includes(s.phase)) {
      if (event.type === EVENT.COMPLETE_CONFIRMED && (s.phase === PHASE.COMPLETED || s.phase === PHASE.RESTRICTED)) return fail(s, ERROR.ALREADY_COMPLETED);
      return fail(s, ERROR.TERMINAL);
    }
    if (containsForbidden(event)) return fail(s, ERROR.PROTOCOL_VIOLATION);
    // Any non-active account status in a payload collapses to the generic phase (recovery never overrides suspended/blocked/etc.).
    const acct = event.account_status ?? event.accountStatus;
    if (acct !== undefined && String(acct).trim().toUpperCase() !== "ACTIVE") return ok(unavailable(s));
    if (event.type === EVENT.UNAVAILABLE) return ok(unavailable(s));
    if (event.type === EVENT.REJECTED) {
      if (typeof event.code === "string" && REVEALING_CODES.includes(event.code.toUpperCase())) return ok(unavailable(s));
      return ok(to(s, { phase: PHASE.REJECTED, holdUntil: null, holdKind: null, notice: null }));
    }
    if (event.type === EVENT.EXPIRED) return ok(to(s, { phase: PHASE.EXPIRED, holdUntil: null, holdKind: null, notice: null }));

    // From here every event except START_ACCEPTED/ASSISTED_OPENED must belong to the current attempt.
    const isStart = event.type === EVENT.START_ACCEPTED || event.type === EVENT.ASSISTED_OPENED;
    if (!isStart) {
      if (s.phase === PHASE.IDLE) return fail(s, ERROR.NOT_ALLOWED);
      if (str(event.ref) === null || event.ref !== s.ref) return fail(s, ERROR.REF_MISMATCH);
    }
    switch (event.type) {
      case EVENT.START_ACCEPTED: {
        if (s.phase !== PHASE.IDLE) return fail(s, ERROR.NOT_ALLOWED);
        const ref = str(event.ref); if (!ref) return fail(s, ERROR.BAD_EVENT);
        const exp = event.expires_at === undefined ? null : ms(event.expires_at); if (event.expires_at !== undefined && exp === null) return fail(s, ERROR.BAD_EVENT);
        return ok(to(s, { phase: PHASE.REQUESTED, ref, privileged: event.privileged === true, factorsOffered: kinds(event.factors_offered), attemptExpiresAt: exp }));
      }
      case EVENT.ASSISTED_OPENED: {
        if (s.phase !== PHASE.IDLE && s.phase !== PHASE.REQUESTED) return fail(s, ERROR.NOT_ALLOWED);
        const ref = s.phase === PHASE.IDLE ? str(event.ref) : (event.ref === s.ref ? s.ref : null); if (!ref) return fail(s, s.phase === PHASE.IDLE ? ERROR.BAD_EVENT : ERROR.REF_MISMATCH);
        return ok(to(s, { phase: PHASE.REVIEW, ref, privileged: s.privileged || event.privileged === true, holdKind: "assisted" }));
      }
      case EVENT.FACTOR_VERIFIED: {
        if (s.phase !== PHASE.REQUESTED && s.phase !== PHASE.MORE_FACTORS) return fail(s, ERROR.NOT_ALLOWED);
        const fam = familyOf(event.factor); if (!fam) return fail(s, ERROR.MISSING_FACTOR);
        if (fams(s.verified).has(fam)) return fail(s, ERROR.DUPLICATE_FACTOR_FAMILY);
        const verified = [...s.verified, event.factor]; const nf = fams(verified).size;
        const privileged = s.privileged || event.privileged === true;
        const base = { verified, privileged, notice: null };
        switch (event.outcome) {
          case "more_required": return ok(to(s, { ...base, phase: PHASE.MORE_FACTORS, remaining: kinds(event.remaining) }));
          case "ready": if (nf < 2) return fail(s, ERROR.PROTOCOL_VIOLATION); return ok(to(s, { ...base, phase: PHASE.READY, remaining: [] }));
          case "hold": {
            const until = ms(event.hold_until);
            if (nf !== 1 || privileged || until === null) return fail(s, ERROR.PROTOCOL_VIOLATION);
            return ok(to(s, { ...base, phase: PHASE.HOLD, holdKind: "delayed", holdUntil: until, remaining: [] }));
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
        if (event.decision === "rejected") return ok(to(s, { phase: PHASE.REJECTED, holdUntil: null, holdKind: null }));
        if (event.decision !== "approved") return fail(s, ERROR.BAD_EVENT);
        const until = ms(event.executes_after);
        if (event.independent_review !== true || until === null) return fail(s, ERROR.PROTOCOL_VIOLATION);
        return ok(to(s, { phase: PHASE.HOLD, holdKind: "assisted", holdUntil: until }));
      }
      case EVENT.HOLD_RELEASED:
        if (s.phase !== PHASE.HOLD) return fail(s, ERROR.NOT_ALLOWED);
        return ok(to(s, { phase: PHASE.READY, holdUntil: null, holdKind: s.holdKind }));
      case EVENT.CANCEL_CONFIRMED:
        return ok(to(s, { phase: PHASE.CANCELLED, holdUntil: null, holdKind: null, notice: null }));
      case EVENT.COMPLETE_CONFIRMED: {
        if (s.phase !== PHASE.READY) return fail(s, ERROR.NOT_ALLOWED);
        const restricted = event.restricted === true;
        if (s.privileged && !restricted) return fail(s, ERROR.PROTOCOL_VIOLATION);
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
