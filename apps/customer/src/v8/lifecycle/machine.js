// Pure lifecycle logic: timing stages, API-result classification, retry safety, shaky-connection detection.
import { TIMING, timeoutFor } from "./messages.js";

// Held / not-yet-available contracts are honest "unavailable" states, never errors or spinners.
const HELD_CODES = new Set(["CHECKOUT_DISABLED", "HPAY_UNAVAILABLE", "LIMITED_PROMPTS_UNAVAILABLE"]);

export function stageForElapsed(ms, kind = "read") {
  if (ms < TIMING.showAfterMs) return "idle";
  if (ms >= timeoutFor(kind)) return "timeout";
  if (ms >= TIMING.slowAfterMs) return "slow";
  return "loading";
}

// Map an api() result ({ok,status,aborted,timedOut,json}) to a catalog key. null = nothing to show.
export function classifyResult(res, { online = true, signedIn = false } = {}) {
  if (!res) return "networkError";
  if (res.aborted) return null;
  if (res.ok) return null;
  const status = Number(res.status) || 0;
  const code = String((res.json && res.json.code) || "").toUpperCase();
  if (status === 0) {
    if (res.timedOut) return "timeout";
    return online === false ? "offline" : "networkError";
  }
  if (HELD_CODES.has(code) || ((status === 503 || status === 404) && /(_UNAVAILABLE|_DISABLED)$/.test(code))) return "unavailable";
  if (status === 401) return signedIn ? "sessionExpired" : "signInRequired";
  if (status === 403) return "notAllowed";
  if (status === 404) return "notFound";
  if (status === 408) return "timeout";
  if (status === 429) return "rateLimited";
  if (status === 409 || status === 400 || status === 422) return "invalid";
  if (status >= 500) return "serverError";
  return "serverError";
}

const SAFE_METHODS = new Set(["GET", "HEAD"]);

// May the app repeat this request WITHOUT asking? Only reads. Never payments, orders, posts, uploads or messages.
export function canAutoRetry(method, kind = "read") {
  return SAFE_METHODS.has(String(method || "GET").toUpperCase()) && kind === "read";
}

// A write whose request was SENT may or may not have been applied. Anything that could mean "the server may have executed it"
// (lost network mid-flight, timeout, 5xx / gateway errors) is "unconfirmed" — never a definitive failure — and is never replayed.
// A definitive "not saved" needs PROOF the server never executed the write:
//  - `sent === false` is accepted ONLY when the transport itself refused to make the request (offline before sending, no network
//    request attempted). Anything else, including a missing/unknown flag, means the request may have left -> "unconfirmed".
//  - 429 is definitive ONLY with `nonExecutionGuaranteed: true`. No Learn route documents such a guarantee (the backend emits no 429 for
//    Learn writes, and a proxy/edge 429 cannot be vouched for), so by default a 429 on a write is "unconfirmed".
export function writeFailureKey(key, { sent, nonExecutionGuaranteed = false } = {}) {
  if (!key) return null;
  if (key === "offline") return sent === false ? "saveFailed" : "unconfirmed";
  if (key === "timeout" || key === "networkError" || key === "serverError") return "unconfirmed";
  if (key === "rateLimited") return nonExecutionGuaranteed === true ? "saveFailed" : "unconfirmed";
  return key;
}

// Should a "Try again" button be shown for this state?
// "safe" states need a repeatable request; "user" states are the person's own explicit choice.
export function showRetry(retryClass, method, { idempotent = false } = {}) {
  if (retryClass === "user") return true;
  if (retryClass !== "safe") return false;
  return SAFE_METHODS.has(String(method || "GET").toUpperCase()) || idempotent === true;
}

// Shaky = several network failures inside a short window while the browser still says "online".
export function isShaky(failureTimes, now, { windowMs = TIMING.shakyWindowMs, count = TIMING.shakyFailures } = {}) {
  return failureTimes.filter((t) => now - t <= windowMs).length >= count;
}

// Learn live class: map the classroom's own connection state to a catalog key. We never guess a reason.
export function classroomMessageKey({ rtcState, waitedMs = 0, networkQuality = "", online = true }) {
  if (online === false) return "offline";
  if (rtcState === "waiting") return waitedMs >= 5 * 60 * 1000 ? "classLongWait" : "classWaiting";
  if (rtcState === "teacher-left") return "classTeacherLeft";
  // 1:1: "connecting" is only set when the teacher's OFFER signal arrives; "ended" only when a HANGUP signal arrives.
  if (rtcState === "connecting") return "classTeacherJoined";
  if (rtcState === "ended") return "classCallEnded";
  if (rtcState === "reconnecting") return "classDropped";
  if (rtcState === "connected" && /poor|weak|bad|shaky/i.test(String(networkQuality))) return "classShaky";
  return null;
}
