// D06 Phase 2A recovery flow (recoveryFlow.js). Pure Node. The "backend" below is a MOCK that only emits events; the module under test
// never decides that identity proof is valid.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { ERROR as E, EVENT as V, GENERIC_FAILURE, PHASE as P, canCancel, canComplete, holdRemainingMs, initial, isTerminal, messageFor, nextAction, tick, transition } from "../src/recoveryFlow.js";

const REF = "RCV-AAAAAA";
const T0 = Date.parse("2026-10-26T10:00:00Z");
const step = (s, ev) => { const r = transition(s, ev); return r; };
const run = (events, s0 = initial()) => events.reduce((s, ev) => { const r = transition(s, ev); assert.equal(r.ok, true, `${ev.type}: ${r.error}`); return r.state; }, s0);
const start = (o = {}) => ({ type: V.START_ACCEPTED, ref: REF, expires_at: T0 + 3600e3, factors_offered: ["phone_otp", "email_otp", "google"], ...o });
const verified = (factor, outcome, o = {}) => ({ type: V.FACTOR_VERIFIED, ref: REF, factor, outcome, ...o });
const complete = (o = {}) => ({ type: V.COMPLETE_CONFIRMED, ref: REF, ...o });
const ready = () => run([start(), verified("phone_otp", "more_required", { remaining: ["email_otp", "google"] }), verified("email_otp", "ready")]);

test("initial state and guidance", () => {
  const s = initial(); assert.equal(s.phase, P.IDLE); assert.equal(nextAction(s), "start"); assert.ok(Object.isFrozen(s) && Object.isFrozen(s.verified));
});

test("two independent factor families -> ready -> complete (authentication only)", () => {
  let s = run([start()]); assert.equal(s.phase, P.REQUESTED); assert.equal(nextAction(s), "choose_factor");
  s = run([verified("phone_otp", "more_required", { remaining: ["email_otp"] })], s); assert.equal(s.phase, P.MORE_FACTORS); assert.deepEqual([...s.verified], ["phone_otp"]);
  s = run([verified("email_otp", "ready")], s); assert.equal(s.phase, P.READY); assert.equal(canComplete(s), true); assert.equal(nextAction(s), "complete");
  s = run([complete()], s); assert.equal(s.phase, P.COMPLETED); assert.equal(isTerminal(s), true); assert.match(messageFor(s), /Sign in again/);
});

test("the helper refuses a 'ready' that the policy contradicts (one factor family only)", () => {
  const s = run([start()]); const r = step(s, verified("phone_otp", "ready")); assert.equal(r.ok, false); assert.equal(r.error, E.PROTOCOL_VIOLATION); assert.equal(r.state, s);
  const w = run([start(), verified("phone_otp", "more_required")]); const r2 = step(w, verified("whatsapp_otp", "ready"));
  assert.equal(r2.error, E.DUPLICATE_FACTOR_FAMILY, "SMS and WhatsApp are the same independence family"); assert.equal(r2.state, w);
});

test("missing / unknown factor kinds are refused", () => {
  const s = run([start()]);
  for (const f of [undefined, null, "", "carrier_pigeon", 5, {}]) { const r = step(s, verified(f, "more_required")); assert.equal(r.ok, false); assert.equal(r.error, E.MISSING_FACTOR); }
  const none = run([start({ factors_offered: [] })]); assert.equal(none.phase, P.REQUESTED); assert.equal(nextAction(none), "request_assistance", "no factors offered => assistance path");
  assert.deepEqual([...run([start({ factors_offered: ["phone_otp", "bogus"] })]).factorsOffered], ["phone_otp"]);
});

test("delayed hold: single factor, backend-supplied duration, display-only countdown, release -> ready", () => {
  const until = T0 + 24 * 3600e3;
  let s = run([start(), verified("phone_otp", "hold", { hold_until: until })]); assert.equal(s.phase, P.HOLD); assert.equal(s.holdKind, "delayed"); assert.equal(nextAction(s), "wait");
  assert.equal(holdRemainingMs(s, T0), 24 * 3600e3); assert.equal(holdRemainingMs(s, until + 5), 0);
  assert.equal(canComplete(s), false, "elapsed time on the client never makes a hold completable");
  assert.equal(step(s, complete()).error, E.NOT_ALLOWED);
  assert.equal(canComplete(tick(s, until + 1e9)), false);
  s = run([{ type: V.HOLD_RELEASED, ref: REF }], s); assert.equal(s.phase, P.READY);
  assert.equal(step(run([start()]), verified("phone_otp", "hold")).error, E.PROTOCOL_VIOLATION, "a hold needs a backend hold_until");
  assert.equal(step(run([start()]), verified("phone_otp", "hold", { hold_until: "not-a-date" })).error, E.PROTOCOL_VIOLATION);
});

test("hold is never hardcoded: the module contains no duration constants", () => {
  const src = fs.readFileSync(new URL("../src/recoveryFlow.js", import.meta.url), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(src, /\b\d+\s*\*\s*(60|3600|1000)|\b86400|\b3600|\b60000|\bDEFAULT_HOLD|\bHOLD_(MS|HOURS)/);
});

test("cancelled hold: cancel confirmed, then nothing else is accepted", () => {
  let s = run([start(), verified("phone_otp", "hold", { hold_until: T0 + 1e6 })]); assert.equal(canCancel(s), true);
  s = run([{ type: V.CANCEL_CONFIRMED, ref: REF }], s); assert.equal(s.phase, P.CANCELLED); assert.equal(s.holdUntil, null); assert.equal(canCancel(s), false);
  for (const ev of [{ type: V.HOLD_RELEASED, ref: REF }, complete(), { type: V.CANCEL_CONFIRMED, ref: REF }, verified("email_otp", "ready")]) { const r = step(s, ev); assert.equal(r.ok, false); assert.equal(r.error, E.TERMINAL); assert.equal(r.state, s); }
  assert.equal(messageFor(s), "Recovery was cancelled.");
});

test("cancel is available from every live phase and not from terminal ones", () => {
  for (const s of [run([start()]), run([start(), verified("phone_otp", "more_required")]), ready(), run([start(), verified("phone_otp", "review")])]) assert.equal(canCancel(s), true);
  for (const s of [initial(), run([start(), { type: V.EXPIRED }]), run([start(), { type: V.REJECTED, ref: REF }])]) assert.equal(canCancel(s), false);
});

test("expired challenge keeps the attempt open; expired attempt is terminal", () => {
  let s = run([start(), { type: V.CHALLENGE_EXPIRED, ref: REF }]); assert.equal(s.phase, P.REQUESTED); assert.equal(s.notice, "code_expired"); assert.match(messageFor(s), /expired/);
  s = run([verified("phone_otp", "more_required")], s); assert.equal(s.notice, null);
  const timed = tick(run([start({ expires_at: T0 + 1000 })]), T0 + 1000); assert.equal(timed.phase, P.EXPIRED);
  assert.equal(tick(run([start({ expires_at: T0 + 1000 })]), T0 + 999).phase, P.REQUESTED);
  assert.equal(tick(initial(), T0).phase, P.IDLE); assert.equal(tick(s, "garbage"), s);
  const ex = run([start(), { type: V.EXPIRED, ref: REF }]); assert.equal(ex.phase, P.EXPIRED); assert.equal(step(ex, complete()).error, E.TERMINAL);
  assert.equal(step(ready(), { type: V.CHALLENGE_EXPIRED, ref: REF }).error, E.NOT_ALLOWED, "a ready attempt has no live challenge");
  const done = tick(ready(), T0 + 7200e3); assert.equal(done.phase, P.EXPIRED, "a ready attempt that outlives its window expires");
});

test("repeated completion is named and changes nothing", () => {
  const done = run([complete()], ready()); const again = step(done, complete()); assert.equal(again.ok, false); assert.equal(again.error, E.ALREADY_COMPLETED); assert.equal(again.state, done);
  const restricted = run([start({ privileged: true }), verified("phone_otp", "more_required"), verified("email_otp", "ready"), complete({ restricted: true })]);
  assert.equal(step(restricted, complete({ restricted: true })).error, E.ALREADY_COMPLETED);
});

test("unauthorised completion: wrong phase, other attempt, no ref, idle", () => {
  const early = run([start(), verified("phone_otp", "more_required")]);
  assert.equal(step(early, complete()).error, E.NOT_ALLOWED); assert.equal(step(initial(), complete()).error, E.NOT_ALLOWED);
  const r = ready();
  for (const ref of ["RCV-BBBBBB", "", undefined, null, 7]) { const x = step(r, complete({ ref })); assert.equal(x.ok, false); assert.equal(x.error, E.REF_MISMATCH); assert.equal(x.state, r); }
  assert.equal(step(r, { type: V.HOLD_RELEASED, ref: REF }).error, E.NOT_ALLOWED);
});

test("recovery restores authentication only: any grant/token/role payload is refused", () => {
  const r = ready();
  for (const bad of [{ session: "abc" }, { token: "t" }, { access_token: "t" }, { refresh_token: "t" }, { roles: ["admin"] }, { role: "owner" }, { permissions: ["x"] }, { entitlements: ["pro"] }, { ownership: true }, { owner: true }, { grants: [] }, { nested: { deep: { Session_Token: "x" } } }]) {
    const x = step(r, complete(bad)); assert.equal(x.ok, false, JSON.stringify(bad)); assert.equal(x.error, E.PROTOCOL_VIOLATION); assert.equal(x.state, r);
  }
  const done = run([complete({ reauth_required: true })], r); assert.deepEqual(Object.keys(done).sort(), Object.keys(initial()).sort(), "state keeps a fixed whitelist of fields");
  assert.doesNotMatch(JSON.stringify(done), /token|session|role|owner|entitle/i);
});

test("suspension / blocked / non-active status: always the one generic outcome, never a bypass", () => {
  const live = [run([start()]), run([start(), verified("phone_otp", "more_required")]), ready(), run([start(), verified("phone_otp", "hold", { hold_until: T0 + 1e6 })])];
  for (const s of live) {
    for (const status of ["SUSPENDED", "BLOCKED", "suspended", "DELETED", "DEACTIVATED", "DELETION_PENDING", "", "weird"]) {
      const x = step(s, { type: V.HOLD_RELEASED, ref: REF, account_status: status }); assert.equal(x.ok, true); assert.equal(x.state.phase, P.UNAVAILABLE, status);
      assert.equal(x.state.holdUntil, null);
      assert.equal(messageFor(x.state), GENERIC_FAILURE);
      assert.doesNotMatch(JSON.stringify(x.state) + messageFor(x.state), /suspend|block|delet|deactiv|status/i);
    }
  }
  const sus = run([start(), { type: V.UNAVAILABLE, ref: REF }]); assert.equal(sus.phase, P.UNAVAILABLE);
  for (const ev of [verified("email_otp", "ready"), complete(), { type: V.HOLD_RELEASED, ref: REF }, { type: V.CANCEL_CONFIRMED, ref: REF }]) assert.equal(step(sus, ev).error, E.TERMINAL);
  assert.equal(step(ready(), complete({ account_status: "ACTIVE" })).state.phase, P.COMPLETED, "ACTIVE (any case) does not interfere");
  assert.equal(step(ready(), complete({ accountStatus: "blocked" })).state.phase, P.UNAVAILABLE, "never completes for a non-active account");
});

test("generic, non-enumerating copy: failure, unknown and revealing codes share one message", () => {
  const fromRejected = run([start(), { type: V.REJECTED, ref: REF, code: "FACTOR_FAILED" }]);
  const revealing = ["ACCOUNT_SUSPENDED", "ACCOUNT_BLOCKED", "NO_ACCOUNT", "ACCOUNT_NOT_FOUND", "NOT_ELIGIBLE", "UNKNOWN_IDENTIFIER", "account_deleted"];
  assert.equal(fromRejected.phase, P.REJECTED);
  for (const code of revealing) { const s = run([start(), { type: V.REJECTED, ref: REF, code }]); assert.equal(s.phase, P.UNAVAILABLE); assert.equal(messageFor(s), messageFor(fromRejected)); }
  assert.equal(messageFor(fromRejected), GENERIC_FAILURE);
  // a start for an unknown account has the same observable shape as a real one: the module cannot tell them apart
  assert.deepEqual(run([start({ ref: "RCV-ZZZZZZ" })], initial()).phase, run([start()]).phase);
  for (const ph of Object.values(P)) assert.doesNotMatch(messageFor({ phase: ph }), /suspend|block|not found|no account|doesn't exist|does not exist|exists|registered|unknown number/i);
});

test("zero factors: independently reviewed, time-locked, cancellable assistance", () => {
  let s = run([start({ factors_offered: [] }), { type: V.ASSISTED_OPENED, ref: REF }]); assert.equal(s.phase, P.REVIEW); assert.equal(nextAction(s), "wait");
  assert.equal(step(s, complete()).error, E.NOT_ALLOWED);
  for (const bad of [{ decision: "approved" }, { decision: "approved", executes_after: T0 + 1e6 }, { decision: "approved", independent_review: false, executes_after: T0 + 1e6 }, { decision: "approved", independent_review: true, executes_after: "x" }]) {
    const x = step(s, { type: V.REVIEW_DECIDED, ref: REF, ...bad }); assert.equal(x.ok, false); assert.equal(x.error, E.PROTOCOL_VIOLATION); assert.equal(x.state, s);
  }
  assert.equal(step(s, { type: V.REVIEW_DECIDED, ref: REF, decision: "maybe" }).error, E.BAD_EVENT);
  const locked = run([{ type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, executes_after: T0 + 48 * 3600e3 }], s);
  assert.equal(locked.phase, P.HOLD); assert.equal(locked.holdKind, "assisted"); assert.equal(canCancel(locked), true);
  assert.equal(run([{ type: V.HOLD_RELEASED, ref: REF }], locked).phase, P.READY);
  assert.equal(run([{ type: V.REVIEW_DECIDED, ref: REF, decision: "rejected" }], s).phase, P.REJECTED);
  assert.equal(step(initial(), { type: V.ASSISTED_OPENED, ref: REF }).state.phase, P.REVIEW, "assisted path may open directly");
  assert.equal(step(initial(), { type: V.ASSISTED_OPENED }).error, E.BAD_EVENT);
  assert.equal(step(run([start()]), { type: V.ASSISTED_OPENED, ref: "other" }).error, E.REF_MISMATCH);
});

test("privileged accounts: no single-factor hold, restricted completion only", () => {
  const p = run([start({ privileged: true })]); assert.equal(p.privileged, true);
  assert.equal(step(p, verified("phone_otp", "hold", { hold_until: T0 + 1e6 })).error, E.PROTOCOL_VIOLATION, "privileged identity cannot take the delayed single-factor path");
  assert.equal(step(run([start()]), verified("phone_otp", "hold", { hold_until: T0 + 1e6, privileged: true })).error, E.PROTOCOL_VIOLATION, "privilege learned later is honoured");
  const r = run([verified("phone_otp", "more_required"), verified("email_otp", "ready")], p); assert.equal(r.phase, P.READY);
  const x = step(r, complete()); assert.equal(x.ok, false); assert.equal(x.error, E.PROTOCOL_VIOLATION, "unrestricted completion of a privileged identity is refused"); assert.equal(x.state, r);
  const done = run([complete({ restricted: true })], r); assert.equal(done.phase, P.RESTRICTED); assert.notEqual(done.phase, P.COMPLETED); assert.match(messageFor(done), /extra check/);
  const viaReview = run([start(), { type: V.ASSISTED_OPENED, ref: REF, privileged: true }, { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, executes_after: T0 + 1e6 }, { type: V.HOLD_RELEASED, ref: REF }]);
  assert.equal(step(viaReview, complete()).error, E.PROTOCOL_VIOLATION); assert.equal(step(viaReview, complete({ restricted: true })).state.phase, P.RESTRICTED);
  assert.equal(step(ready(), complete({ restricted: true })).state.phase, P.RESTRICTED, "backend may always choose the stricter outcome");
});

test("invalid transitions are refused and never change state", () => {
  const cases = [
    [initial(), { type: V.FACTOR_VERIFIED, ref: REF, factor: "phone_otp", outcome: "ready" }],
    [initial(), { type: V.HOLD_RELEASED, ref: REF }], [initial(), { type: V.CANCEL_CONFIRMED, ref: REF }], [initial(), { type: V.CHALLENGE_EXPIRED, ref: REF }],
    [run([start()]), start()], [run([start()]), { type: V.HOLD_RELEASED, ref: REF }], [run([start()]), { type: V.REVIEW_DECIDED, ref: REF, decision: "rejected" }],
    [ready(), verified("google", "ready")], [ready(), { type: V.FACTOR_FAILED, ref: REF }],
  ];
  for (const [s, ev] of cases) { const r = step(s, ev); assert.equal(r.ok, false, JSON.stringify(ev)); assert.equal(r.state, s); }
  for (const bad of [null, undefined, 5, "x", [], {}, { type: "NOPE" }, { type: 5 }]) { const r = step(initial(), bad); assert.equal(r.ok, false); assert.equal(r.error, E.BAD_EVENT); }
  assert.equal(transition(null, start()).ok, false); assert.equal(transition("x", start()).error, E.BAD_EVENT);
  assert.equal(step(run([start()]), verified("phone_otp", "sideways")).error, E.BAD_EVENT);
  assert.equal(step(initial(), start({ ref: "" })).error, E.BAD_EVENT); assert.equal(step(initial(), start({ expires_at: "nope" })).error, E.BAD_EVENT);
});

test("failed factor attempts keep the attempt open with a generic notice", () => {
  let s = run([start(), { type: V.FACTOR_FAILED, ref: REF }]); assert.equal(s.phase, P.REQUESTED); assert.equal(s.notice, "try_again"); assert.doesNotMatch(messageFor(s), /attempt|remaining|locked|exists/i);
  s = run([verified("phone_otp", "more_required")], s); assert.equal(s.notice, null);
});

test("no input is mutated and every result is frozen", () => {
  const ev = start(); const snap = JSON.stringify(ev); const s0 = initial(); const r = transition(s0, ev);
  assert.equal(JSON.stringify(ev), snap); assert.equal(s0.phase, P.IDLE); assert.ok(Object.isFrozen(r) && Object.isFrozen(r.state) && Object.isFrozen(r.state.verified));
  assert.throws(() => { r.state.phase = "x"; }, TypeError);
});

test("source guard: pure — no network, storage, DOM, timers, clock reads, randomness or imports", () => {
  const src = fs.readFileSync(new URL("../src/recoveryFlow.js", import.meta.url), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(src, /\bimport\s|require\(|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|document\.|window\.|navigator\.|setTimeout|setInterval|Date\.now|new Date\(\)|Math\.random|crypto\.|console\.|process\.env/);
});

test("importing the module touches nothing", async () => {
  const touched = []; const keys = ["navigator", "window", "document", "localStorage"]; const prev = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const k of keys) Object.defineProperty(globalThis, k, { configurable: true, get() { touched.push(k); return undefined; } });
  try { await import("../src/recoveryFlow.js?fresh=" + Date.now()); } finally { for (const k of keys) { if (prev[k]) Object.defineProperty(globalThis, k, prev[k]); else delete globalThis[k]; } }
  assert.deepEqual(touched, []);
});
