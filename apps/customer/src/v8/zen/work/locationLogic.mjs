// MAPPLS-FE-01 — pure location-picker logic for the Work customer booking sheet.
// No React, no network, no geolocation API. Coordinates and accuracy are accepted as in-memory inputs only and are never
// returned by anything in this module except the explicit `previewOnly` fields; drafts take ONLY the area text (see bookDraft.mjs).
export const STATES = Object.freeze({
  IDLE: "idle", REQUESTING: "requesting", GRANTED: "granted", DENIED: "denied", UNAVAILABLE: "unavailable", TIMEOUT: "timeout", MANUAL: "manual",
});
export const EVENTS = Object.freeze({ ASK: "ask", RESULT: "result", MANUAL: "manual", RESET: "reset" });
export const APPROX_ACCURACY_M = 150; // above this radius the fix is shown as approximate and the customer is asked to confirm the area

// Reducer: (state, event) -> state. A result is accepted only while a request is in flight.
export function reduce(state, event) {
  switch (event?.type) {
    case EVENTS.RESET: return STATES.IDLE;
    case EVENTS.MANUAL: return STATES.MANUAL;
    case EVENTS.ASK: return state === STATES.REQUESTING ? state : STATES.REQUESTING;
    case EVENTS.RESULT: {
      if (state !== STATES.REQUESTING) return state;
      const ok = [STATES.GRANTED, STATES.DENIED, STATES.UNAVAILABLE, STATES.TIMEOUT];
      return ok.includes(event.status) ? event.status : STATES.UNAVAILABLE;
    }
    default: return state;
  }
}

// Unknown accuracy counts as approximate.
export function isApproximate(accuracyM) {
  return !Number.isFinite(accuracyM) || accuracyM > APPROX_ACCURACY_M;
}

// Area text rules, mirroring the server-side checks already applied to a booking's area:
// 3 to 80 characters, and no phone number.
const PHONE = /\b[6-9]\d{9}\b/;
export function validateArea(text) {
  const t = String(text || "").trim();
  if (t.length < 3) return { ok: false, reason: "Add your area, for example “Sample Nagar, Sample City”." };
  if (t.length > 80) return { ok: false, reason: "Keep the area under 80 characters." };
  if (PHONE.test(t)) return { ok: false, reason: "Don't put a phone number in the area." };
  return { ok: true, value: t };
}

// The ONLY shape that may leave the picker towards the booking sheet: the general area and where it came from.
export function resolvedArea(text, source) {
  const v = validateArea(text);
  return v.ok ? { areaText: v.value, source: source === "manual" ? "manual" : "mock" } : null;
}
