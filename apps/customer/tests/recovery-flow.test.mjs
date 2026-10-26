// D06 Phase 2A recovery flow (recoveryFlow.js). Pure Node. The "backend" below is a MOCK that only emits events; the module under test
// never decides that identity proof is valid.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { ERROR as E, EVENT as V, GENERIC_FAILURE, PHASE as P, canCancel, canComplete, holdRemainingMs, initial, isTerminal, messageFor, nextAction, tick, transition } from "../src/recoveryFlow.js";

const REF = "RCV-AAAAAA";
const T0 = Date.parse("2026-10-26T10:00:00Z");
const NOW = T0; // the trusted time the caller supplies (Phase 2B)
const step = (s, ev, now = NOW) => transition(s, ev, now);
const run = (events, s0 = initial()) => events.reduce((s, ev) => { const r = transition(s, ev, NOW); assert.equal(r.ok, true, `${ev.type}: ${r.error}`); return r.state; }, s0);
const start = (o = {}) => ({ type: V.START_ACCEPTED, ref: REF, expires_at: T0 + 3600e3, factors_offered: ["phone_otp", "email_otp", "google"], ...o });
const verified = (factor, outcome, o = {}) => ({ type: V.FACTOR_VERIFIED, ref: REF, factor, outcome, ...(outcome === "more_required" && !("remaining" in o) ? { remaining: ["google", "passkey"] } : {}), ...o });
const complete = (o = {}) => ({ type: V.COMPLETE_CONFIRMED, ref: REF, account_status: "ACTIVE", ...o });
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
  assert.equal(step(initial(), start({ factors_offered: ["phone_otp", "bogus"] })).error, E.PROTOCOL_VIOLATION, "unknown kinds are refused, not filtered");
});

test("delayed hold: single factor, backend-supplied duration, display-only countdown, release -> ready", () => {
  const until = T0 + 24 * 3600e3;
  let s = run([start(), verified("phone_otp", "hold", { hold_until: until })]); assert.equal(s.phase, P.HOLD); assert.equal(s.holdKind, "delayed"); assert.equal(nextAction(s), "wait");
  assert.equal(holdRemainingMs(s, T0), 24 * 3600e3); assert.equal(holdRemainingMs(s, until + 5), 0);
  assert.equal(canComplete(s), false, "elapsed time on the client never makes a hold completable");
  assert.equal(step(s, complete()).error, E.NOT_ALLOWED);
  assert.equal(canComplete(tick(s, until + 1e9)), false);
  s = run([{ type: V.HOLD_RELEASED, ref: REF }], s); assert.equal(s.phase, P.READY);
  assert.equal(step(run([start()]), verified("phone_otp", "hold")).error, E.HOLD_INVALID, "a hold needs a backend hold_until");
  assert.equal(step(run([start()]), verified("phone_otp", "hold", { hold_until: "not-a-date" })).error, E.HOLD_INVALID);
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
  for (const s of [initial(), run([start(), { type: V.EXPIRED, ref: REF }]), run([start(), { type: V.REJECTED, ref: REF }])]) assert.equal(canCancel(s), false);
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
  assert.equal(step(r, complete({ reauth_required: true })).error, E.PROTOCOL_VIOLATION, "unknown fields are refused, never copied into state");
  const done = run([complete()], r); assert.deepEqual(Object.keys(done).sort(), Object.keys(initial()).sort(), "state keeps a fixed whitelist of fields");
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
  assert.equal(step(ready(), complete({ account_status: "ACTIVE" })).state.phase, P.COMPLETED, "exact canonical ACTIVE does not interfere");
  assert.equal(step(ready(), complete({ account_status: "BLOCKED" })).state.phase, P.UNAVAILABLE, "never completes for a non-active account");
  assert.equal(step(ready(), complete({ account_status: "active" })).error, E.STATUS_INVALID, "a non-canonical status is refused on completion");
  assert.equal(step(ready(), complete({ accountStatus: "ACTIVE" })).error, E.PROTOCOL_VIOLATION, "alias spellings are unknown fields");
});

test("generic, non-enumerating copy: failure, unknown and revealing codes share one message", () => {
  const fromRejected = run([start(), { type: V.REJECTED, ref: REF, code: "FACTOR_FAILED" }]);
  const revealing = ["ACCOUNT_SUSPENDED", "ACCOUNT_BLOCKED", "NO_ACCOUNT", "ACCOUNT_NOT_FOUND", "NOT_ELIGIBLE", "UNKNOWN_IDENTIFIER", "ACCOUNT_DELETED"];
  assert.equal(fromRejected.phase, P.REJECTED);
  for (const code of revealing) { const s = run([start(), { type: V.REJECTED, ref: REF, code }]); assert.equal(s.phase, P.UNAVAILABLE); assert.equal(messageFor(s), messageFor(fromRejected)); }
  assert.equal(messageFor(fromRejected), GENERIC_FAILURE);
  assert.equal(step(run([start()]), { type: V.REJECTED, ref: REF, code: "account_deleted" }).error, E.PROTOCOL_VIOLATION, "codes must be UPPER_SNAKE; anything else is refused, not interpreted");
  // a start for an unknown account has the same observable shape as a real one: the module cannot tell them apart
  assert.deepEqual(run([start({ ref: "RCV-ZZZZZZ" })], initial()).phase, run([start()]).phase);
  for (const ph of Object.values(P)) assert.doesNotMatch(messageFor({ phase: ph }), /suspend|block|not found|no account|doesn't exist|does not exist|exists|registered|unknown number/i);
});

test("zero factors: independently reviewed, time-locked, cancellable assistance", () => {
  let s = run([start({ factors_offered: [] }), { type: V.ASSISTED_OPENED, ref: REF }]); assert.equal(s.phase, P.REVIEW); assert.equal(nextAction(s), "wait");
  assert.equal(step(s, complete()).error, E.NOT_ALLOWED);
  for (const [bad, err] of [[{ decision: "approved" }, E.PROTOCOL_VIOLATION], [{ decision: "approved", executes_after: T0 + 1e6 }, E.PROTOCOL_VIOLATION], [{ decision: "approved", independent_review: false, executes_after: T0 + 1e6 }, E.PROTOCOL_VIOLATION], [{ decision: "approved", independent_review: true, executes_after: "x" }, E.HOLD_INVALID], [{ decision: "approved", independent_review: true }, E.HOLD_INVALID]]) {
    const x = step(s, { type: V.REVIEW_DECIDED, ref: REF, ...bad }); assert.equal(x.ok, false); assert.equal(x.error, err, JSON.stringify(bad)); assert.equal(x.state, s);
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

// =====================================================================================================================================
// Phase 2B (HOWDI-D06-PHASE2B-FRONTEND-SECURITY): event allow-list, trusted-time hold validation, explicit completion status.
// The backend below is still a MOCK. Nothing here proves who reviewed, which factors were really verified, or that a session was revoked.
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as REAL from "../src/recoveryFlow.js";

const SRC = new URL("../src/recoveryFlow.js", import.meta.url);
const A = (o = {}) => ({ type: V.COMPLETE_CONFIRMED, ref: REF, account_status: "ACTIVE", ...o });
const holdState = () => run([start(), verified("phone_otp", "hold", { hold_until: T0 + 3600e3 })]);
const reviewState = () => run([start({ factors_offered: [] }), { type: V.ASSISTED_OPENED, ref: REF }]);
const privState = () => run([start({ privileged: true }), verified("phone_otp", "more_required", { remaining: ["email_otp"] }), verified("email_otp", "ready")]);
const accessor = (o, k, get) => Object.defineProperty(o, k, { get, enumerable: true, configurable: true });

test("2B event categories: every one of the 12 event types has a valid path and refuses fields outside its allow-list", () => {
  const live = { START_ACCEPTED: initial(), ASSISTED_OPENED: initial(), FACTOR_VERIFIED: run([start()]), FACTOR_FAILED: run([start()]), CHALLENGE_EXPIRED: run([start()]), HOLD_RELEASED: holdState(), REVIEW_DECIDED: reviewState(), CANCEL_CONFIRMED: run([start()]), COMPLETE_CONFIRMED: ready(), REJECTED: run([start()]), EXPIRED: run([start()]), UNAVAILABLE: run([start()]) };
  const valid = { START_ACCEPTED: start(), ASSISTED_OPENED: { type: V.ASSISTED_OPENED, ref: REF }, FACTOR_VERIFIED: verified("phone_otp", "more_required", { remaining: ["email_otp"] }), FACTOR_FAILED: { type: V.FACTOR_FAILED, ref: REF }, CHALLENGE_EXPIRED: { type: V.CHALLENGE_EXPIRED, ref: REF }, HOLD_RELEASED: { type: V.HOLD_RELEASED, ref: REF }, REVIEW_DECIDED: { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, executes_after: T0 + 1e6 }, CANCEL_CONFIRMED: { type: V.CANCEL_CONFIRMED, ref: REF }, COMPLETE_CONFIRMED: A(), REJECTED: { type: V.REJECTED, ref: REF, code: "FACTOR_FAILED" }, EXPIRED: { type: V.EXPIRED, ref: REF }, UNAVAILABLE: { type: V.UNAVAILABLE, ref: REF } };
  assert.deepEqual(Object.keys(valid).sort(), Object.keys(V).sort());
  for (const [t, ev] of Object.entries(valid)) {
    const ok1 = step(live[t], ev); assert.equal(ok1.ok, true, `${t} valid path: ${ok1.error}`);
    const pre = JSON.stringify(live[t]);
    for (const extra of [{ sessionId: "x" }, { jwt: "x" }, { cookie: "x" }, { extra_field: 1 }, { __proto__x: 1 }]) { const bad = step(live[t], { ...ev, ...extra }); assert.equal(bad.ok, false, `${t} + ${Object.keys(extra)}`); assert.equal(bad.error, E.PROTOCOL_VIOLATION); assert.equal(bad.state, live[t]); }
    assert.equal(JSON.stringify(live[t]), pre, "refusal leaves the state untouched");
  }
});

test("2B finding A: sensitive aliases are refused by allow-list, on every event type, however spelled", () => {
  const aliases = ["session", "sessionId", "session_id", "sid", "token", "jwt", "id_token", "access_token", "refresh_token", "bearer", "auth", "authorization", "Authorization", "cookie", "set_cookie", "csrf", "api_key", "apiKey", "secret", "password", "pin", "otp", "code_value", "credential", "credentials", "role", "roles", "permissions", "scope", "entitlements", "ownership", "owner", "owner_id", "grant", "grants", "is_admin", "admin", "login", "signin", "reauth_required", "reviewers", "reviewer", "reviewer_ids", "reviewer_count", "requester", "approved_by", "accountStatus", "ACCOUNT_STATUS", "Account_Status"];
  const states = [initial(), run([start()]), holdState(), reviewState(), ready()];
  for (const s of states) for (const k of aliases) for (const base of [{ type: V.HOLD_RELEASED, ref: REF }, A(), { type: V.CANCEL_CONFIRMED, ref: REF }, { type: V.REJECTED, ref: REF, code: "X" }, { type: V.EXPIRED, ref: REF }, start()]) {
    const r = step(s, { ...base, [k]: "v" }); assert.equal(r.ok, false, `${base.type}+${k}`); assert.equal(r.error, E.PROTOCOL_VIOLATION); assert.equal(r.state, s);
  }
  const r = ready(); const nested = step(r, A({ restricted: false, data: { token: "t" } })); assert.equal(nested.ok, false);
  assert.doesNotMatch(JSON.stringify(run([A()], r)), /token|session|cookie|jwt|role|owner|entitle|grant|auth/i, "nothing but whitelisted fields ever reaches state");
  assert.equal(Object.hasOwn(run([A()], r), "account_status"), false, "even a legitimate status is not stored in state");
});

test("2B finding A: accessor, inherited, symbol, non-enumerable and prototype-bearing event inputs", () => {
  const r = ready(); const priv = privState();
  const g1 = A(); delete g1.account_status; accessor(g1, "account_status", () => "ACTIVE"); assert.equal(step(r, g1).error, E.PROTOCOL_VIOLATION, "accessor on an allowed key");
  const g2 = A(); accessor(g2, "restricted", () => false); assert.equal(step(r, g2).error, E.PROTOCOL_VIOLATION, "getter must not stand in for a data field");
  const g3 = A({ restricted: true }); delete g3.restricted; let n = 0; accessor(g3, "restricted", () => { n += 1; return true; }); assert.equal(step(priv, g3).ok, false); assert.equal(n, 0, "accessor never invoked");
  const g4 = A(); accessor(g4, "type", () => V.COMPLETE_CONFIRMED); delete g4.type; assert.equal(step(r, g4).ok, false);
  const th = A(); delete th.ref; accessor(th, "ref", () => { throw new Error("boom"); }); assert.doesNotThrow(() => step(r, th)); assert.equal(step(r, th).ok, false);
  assert.equal(step(r, Object.create(A())).ok, false, "inherited fields are not fields");
  class Ev { constructor() { Object.assign(this, A()); } } assert.equal(step(r, new Ev()).ok, false, "class instances refused (prototype is not Object.prototype)");
  assert.equal(step(r, Object.assign(Object.create(null), A())).ok, true, "null-prototype plain data is fine");
  const sym = A(); sym[Symbol("s")] = 1; assert.equal(step(r, sym).error, E.PROTOCOL_VIOLATION);
  const hidden = A(); Object.defineProperty(hidden, "token", { value: "t", enumerable: false }); assert.equal(step(r, hidden).error, E.PROTOCOL_VIOLATION, "non-enumerable own key is still an unexpected field");
  const fr = Object.freeze(A()); assert.equal(step(r, fr).ok, true);
  Object.prototype.token = "polluted"; try { assert.equal(step(r, A()).ok, true, "prototype pollution does not matter: only own data keys are read"); assert.equal(step(r, A()).state.phase, P.COMPLETED); } finally { delete Object.prototype.token; }
  for (const bad of [null, undefined, 0, "x", [], [A()], true, () => A(), Symbol("e"), 10n, new Date(), /x/]) { const x = step(r, bad); assert.equal(x.ok, false); assert.equal(x.error, E.BAD_EVENT); assert.equal(x.state, r); }
  for (const bs of [null, undefined, "x", 0, []]) assert.doesNotThrow(() => transition(bs, A(), T0));
  const pr = new Proxy(A(), { getOwnPropertyDescriptor() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } }); assert.equal(step(r, pr).ok, false, "throwing Proxy traps fail closed (Proxy traps otherwise cannot be excluded without a trusted-data boundary)");
});

test("2B finding A: types of every field are strict (no truthy coercion, no silent downgrade)", () => {
  for (const v of ["true", "false", "yes", 1, 0, null, [], {}]) {
    assert.equal(step(initial(), start({ privileged: v })).error, E.PROTOCOL_VIOLATION, `privileged ${JSON.stringify(v)}`);
    assert.equal(step(ready(), A({ restricted: v })).error, E.PROTOCOL_VIOLATION, `restricted ${JSON.stringify(v)}`);
    assert.equal(step(reviewState(), { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: v, executes_after: T0 + 1e6 }).error, E.PROTOCOL_VIOLATION, `independent_review ${JSON.stringify(v)}`);
  }
  assert.equal(step(initial(), start({ factors_offered: "phone_otp" })).error, E.PROTOCOL_VIOLATION);
  assert.equal(step(initial(), start({ factors_offered: ["phone_otp", { x: 1 }] })).error, E.PROTOCOL_VIOLATION);
  assert.equal(step(initial(), start({ factors_offered: Array(17).fill("phone_otp") })).error, E.PROTOCOL_VIOLATION);
  const sparse = []; sparse.length = 2; assert.equal(step(initial(), start({ factors_offered: sparse })).error, E.PROTOCOL_VIOLATION);
  const ga = ["phone_otp"]; accessor(ga, "0", () => "phone_otp"); assert.equal(step(initial(), start({ factors_offered: ga })).error, E.PROTOCOL_VIOLATION);
  for (const code of ["lower", "HAS SPACE", "", "A".repeat(65), 7, null, {}]) assert.equal(step(run([start()]), { type: V.REJECTED, ref: REF, code }).error, E.PROTOCOL_VIOLATION, JSON.stringify(code));
  for (const bad of [{ ref: "" }, { ref: 5 }, { ref: "x".repeat(201) }, { ref: null }, {}]) assert.equal(step(initial(), { ...start(), ...bad, ...(("ref" in bad) ? {} : { ref: undefined }) }).ok, false);
});

test("2B finding B: required holds are strictly future, well-formed, and judged against the supplied trusted time only", () => {
  const s = run([start()]); const H = (v, ...now) => transition(s, verified("phone_otp", "hold", v === undefined ? {} : { hold_until: v }), ...(now.length ? now : [NOW]));
  for (const [v, code] of [[undefined, E.HOLD_INVALID], [null, E.HOLD_INVALID], [0, E.HOLD_INVALID], [-5, E.HOLD_INVALID], [1.5, E.HOLD_INVALID], [NaN, E.HOLD_INVALID], [Infinity, E.HOLD_INVALID], [2 ** 60, E.HOLD_INVALID], [true, E.HOLD_INVALID], ["", E.HOLD_INVALID], ["0", E.HOLD_INVALID], ["1", E.HOLD_INVALID], ["2030", E.HOLD_INVALID], ["tomorrow", E.HOLD_INVALID], ["2026-10-26", E.HOLD_INVALID], ["2026-10-27T10:00:00", E.HOLD_INVALID], ["2026-13-01T00:00:00Z", E.HOLD_INVALID], [[T0 + 1e6], E.HOLD_INVALID], [{ valueOf: () => T0 + 1e6 }, E.HOLD_INVALID], [new Date(T0 + 1e6), E.HOLD_INVALID], [1, E.HOLD_NOT_FUTURE], [T0 - 1, E.HOLD_NOT_FUTURE], [T0, E.HOLD_NOT_FUTURE], ["2020-01-01T00:00:00Z", E.HOLD_NOT_FUTURE], ["2026-10-26T10:00:00Z", E.HOLD_NOT_FUTURE], ["2026-10-26T15:29:59+05:30", E.HOLD_NOT_FUTURE]]) { const x = H(v); assert.equal(x.ok, false, String(v)); assert.equal(x.error, code, String(v)); assert.equal(x.state, s); }
  for (const v of [T0 + 1, T0 + 1e6, "2026-10-26T10:00:01Z", "2026-10-26T15:30:01+05:30", "2026-10-26T10:00:00.001Z", "2026-10-26T10:01Z"]) assert.equal(H(v).ok, true, String(v));
  for (const now of [undefined, null, 0, -1, "now", "", NaN, true, {}, [], "2026", new Date(T0)]) { const x = H(T0 + 1e6, now); assert.equal(x.ok, false, String(now)); assert.equal(x.error, E.NO_TRUSTED_TIME); }
  assert.equal(H(T0 + 1e6, "2026-10-26T10:00:00Z").ok, true, "trusted time may be ISO or epoch ms");
  assert.equal(transition(s, verified("phone_otp", "hold", { hold_until: T0 + 1e6 })).error, E.NO_TRUSTED_TIME, "no hidden clock: omitting now fails closed");
  // approval lock times use the same rule
  const rv = reviewState(); const R = (v, ...now) => transition(rv, { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, ...(v === undefined ? {} : { executes_after: v }) }, ...(now.length ? now : [NOW]));
  for (const [v, code] of [[undefined, E.HOLD_INVALID], [0, E.HOLD_INVALID], ["x", E.HOLD_INVALID], [T0, E.HOLD_NOT_FUTURE], [T0 - 1e6, E.HOLD_NOT_FUTURE]]) { const x = R(v); assert.equal(x.ok, false); assert.equal(x.error, code); assert.equal(x.state, rv); }
  assert.equal(R(T0 + 1).ok, true); assert.equal(R(T0 + 1, undefined).error, E.NO_TRUSTED_TIME);
  // events that need no hold do not require a clock
  assert.equal(transition(initial(), start()).ok, true); assert.equal(transition(holdState(), { type: V.HOLD_RELEASED, ref: REF }).ok, true);
  // no minimum duration is invented: one millisecond in the future is accepted, the backend owns the policy
  assert.equal(H(T0 + 1).state.holdUntil, T0 + 1);
  // fields that do not belong to the outcome are refused
  for (const [outcome, extra] of [["ready", { hold_until: T0 + 1e6 }], ["more_required", { hold_until: T0 + 1e6 }], ["review", { hold_until: T0 + 1e6 }], ["hold", { remaining: ["email_otp"] }], ["ready", { remaining: ["email_otp"] }]]) assert.equal(transition(run([start(), verified("email_otp", "more_required")]), verified("phone_otp", outcome, extra), NOW).error, E.PROTOCOL_VIOLATION, outcome + JSON.stringify(extra));
  assert.equal(transition(reviewState(), { type: V.REVIEW_DECIDED, ref: REF, decision: "rejected", executes_after: T0 + 1e6 }, NOW).error, E.PROTOCOL_VIOLATION);
  // the client countdown never completes anything, and a past hold_until cannot arrive via tick/holdRemainingMs either
  assert.equal(holdRemainingMs(holdState(), "garbage"), 0); assert.equal(holdRemainingMs(holdState(), 0), 0); assert.equal(tick(holdState(), "garbage").phase, P.HOLD);
});

test("2B finding C: completion requires an explicit, valid, ACTIVE account_status issued by the backend", () => {
  const r = ready();
  const miss = step(r, { type: V.COMPLETE_CONFIRMED, ref: REF }); assert.equal(miss.ok, false); assert.equal(miss.error, E.STATUS_REQUIRED); assert.equal(miss.state, r);
  assert.equal(step(r, A({ account_status: undefined })).ok, false, "explicit undefined is not a status");
  for (const v of [null, "", " ", "active", "Active", " ACTIVE", "ACTIVE ", "ACTIVE\n", "ACTIVEX", "OK", "weird", "RESTRICTED", "BANNED", 1, true, [], ["ACTIVE"], {}, { status: "ACTIVE" }]) { const x = step(r, A({ account_status: v })); assert.equal(x.ok, false, JSON.stringify(v)); assert.equal(x.error, E.STATUS_INVALID, JSON.stringify(v)); assert.equal(x.state, r); }
  for (const v of ["PENDING", "INACTIVE", "SUSPENDED", "BLOCKED", "DEACTIVATED", "DELETION_PENDING", "DELETED"]) { const x = step(r, A({ account_status: v })); assert.equal(x.ok, true); assert.equal(x.state.phase, P.UNAVAILABLE, v); assert.equal(messageFor(x.state), GENERIC_FAILURE); assert.doesNotMatch(JSON.stringify(x.state), /suspend|block|delet|deactiv|pending|inactive/i); }
  assert.equal(step(r, A()).state.phase, P.COMPLETED);
  // other events: any status other than exact ACTIVE is the generic outcome, including unknown/garbage (fail closed, never enumerating)
  for (const v of ["SUSPENDED", "active", "weird", "", null, 0, [], {}]) { const x = step(holdState(), { type: V.HOLD_RELEASED, ref: REF, account_status: v }); assert.equal(x.state.phase, P.UNAVAILABLE, JSON.stringify(v)); }
  assert.equal(step(holdState(), { type: V.HOLD_RELEASED, ref: REF, account_status: "ACTIVE" }).state.phase, P.READY);
  // contradictory representations: alias spellings and duplicates cannot smuggle a second status
  for (const alias of ["accountStatus", "status", "ACCOUNT_STATUS", "account_state"]) assert.equal(step(r, A({ [alias]: "SUSPENDED" })).error, E.PROTOCOL_VIOLATION, alias);
  // frontend completion grants nothing: no session, role or lock release is representable
  const done = step(r, A()).state; assert.deepEqual(Object.keys(done).sort(), Object.keys(initial()).sort());
  assert.equal(messageFor(done), "Recovery is complete. Sign in again to continue.");
  const priv = step(privState(), A()); assert.equal(priv.ok, false); assert.equal(priv.error, E.PROTOCOL_VIOLATION);
  assert.equal(step(privState(), A({ restricted: true })).state.phase, P.RESTRICTED);
  assert.equal(step(r, A({ restricted: true })).state.phase, P.RESTRICTED, "backend may restrict any account; it never loosens");
  // wrong-phase completion is refused before status is considered, and never succeeds
  for (const s of [initial(), run([start()]), holdState(), reviewState()]) assert.equal(step(s, A()).ok, false);
});

test("2B zero-factor review: only an explicit independent_review === true from the backend; no reviewer identity is accepted or implied", () => {
  const rv = reviewState(); const approve = (o = {}) => ({ type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, executes_after: T0 + 48 * 3600e3, ...o });
  assert.equal(step(rv, approve()).state.phase, P.HOLD);
  for (const o of [{ independent_review: undefined }, { independent_review: false }, { independent_review: "true" }, { independent_review: 1 }, { independent_review: null }, { independent_review: ["a", "b"] }]) assert.equal(step(rv, approve(o)).ok, false, JSON.stringify(o));
  for (const o of [{ reviewers: ["a", "b"] }, { reviewer: "a" }, { reviewer_ids: ["a", "a"] }, { reviewer_count: 2 }, { requester: REF }, { approved_by: "staff-1" }, { decision_by: "x" }]) { const x = step(rv, approve(o)); assert.equal(x.ok, false, JSON.stringify(o)); assert.equal(x.error, E.PROTOCOL_VIOLATION); }
  assert.equal(step(rv, approve({ decision: "APPROVED" })).error, E.BAD_EVENT); assert.equal(step(rv, approve({ decision: undefined })).error, E.BAD_EVENT);
  assert.equal(step(step(rv, approve()).state, approve()).error, E.NOT_ALLOWED, "a second approval (replay) does nothing");
  assert.equal(step(step(rv, { type: V.REVIEW_DECIDED, ref: REF, decision: "rejected" }).state, approve()).error, E.TERMINAL);
  assert.equal(step(run([start()]), approve()).error, E.NOT_ALLOWED, "review decisions need the review phase");
  assert.equal(step(run([start({ privileged: true }), { type: V.ASSISTED_OPENED, ref: REF }]).phase === P.REVIEW ? run([start({ privileged: true }), { type: V.ASSISTED_OPENED, ref: REF }]) : rv, approve()).state.phase, P.HOLD);
  // BACKEND REQUIREMENT, not provable here: this test documents that the module cannot tell two reviewers from one.
});

test("2B privileged recovery cannot be downgraded by later or ambiguous events", () => {
  const p0 = run([start({ privileged: true })]);
  assert.equal(step(p0, verified("phone_otp", "hold", { hold_until: T0 + 1e6 })).error, E.PROTOCOL_VIOLATION, "privileged identities never get a single-factor hold");
  assert.equal(step(p0, verified("phone_otp", "hold", { hold_until: T0 + 1e6, privileged: false })).error, E.PROTOCOL_VIOLATION, "a later privileged:false cannot clear the flag");
  assert.equal(step(p0, verified("phone_otp", "more_required", { privileged: false })).state.privileged, true);
  assert.equal(step(p0, verified("phone_otp", "more_required", { privileged: "false" })).error, E.PROTOCOL_VIOLATION);
  const late = run([start(), verified("phone_otp", "more_required", { remaining: ["email_otp"], privileged: true })]); assert.equal(late.privileged, true, "privilege learned mid-attempt sticks");
  assert.equal(step(late, verified("email_otp", "ready")).state.privileged, true);
  assert.equal(step(privState(), A({ restricted: false })).error, E.PROTOCOL_VIOLATION); assert.equal(step(privState(), A()).error, E.PROTOCOL_VIOLATION);
  assert.equal(step(privState(), A({ restricted: undefined })).error, E.PROTOCOL_VIOLATION);
  const assisted = run([start({ privileged: true, factors_offered: [] }), { type: V.ASSISTED_OPENED, ref: REF, privileged: false }]); assert.equal(assisted.privileged, true, "ASSISTED_OPENED cannot clear privilege");
  const ap = run([{ type: V.ASSISTED_OPENED, ref: REF, privileged: true }, { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, executes_after: T0 + 1e6 }, { type: V.HOLD_RELEASED, ref: REF }]);
  assert.equal(step(ap, A()).error, E.PROTOCOL_VIOLATION); assert.equal(step(ap, A({ restricted: true })).state.phase, P.RESTRICTED);
});

test("2B duplicate, replayed and out-of-order events; idempotent retries return the SAME state", () => {
  const s1 = run([start()]);
  assert.equal(step(s1, start()).error, E.NOT_ALLOWED); assert.equal(step(s1, start({ ref: "RCV-OTHER0" })).error, E.NOT_ALLOWED);
  const f1 = run([start(), verified("phone_otp", "more_required", { remaining: ["email_otp"] })]);
  for (const f of ["phone_otp", "sms_otp", "whatsapp_otp"]) { const x = step(f1, verified(f, "more_required")); assert.equal(x.error, E.DUPLICATE_FACTOR_FAMILY, f); assert.equal(x.state, f1); }
  const h = holdState(); const rel = run([{ type: V.HOLD_RELEASED, ref: REF }], h);
  assert.equal(step(rel, { type: V.HOLD_RELEASED, ref: REF }).error, E.NOT_ALLOWED); assert.equal(step(rel, { type: V.HOLD_RELEASED, ref: REF }).state, rel);
  assert.equal(step(h, verified("email_otp", "ready")).error, E.NOT_ALLOWED, "factor events after the hold started are refused");
  const done = run([A()], ready()); const again = step(done, A()); assert.equal(again.error, E.ALREADY_COMPLETED); assert.equal(again.state, done);
  assert.equal(step(done, { type: V.CANCEL_CONFIRMED, ref: REF }).error, E.TERMINAL); assert.equal(step(done, A({ restricted: true })).error, E.ALREADY_COMPLETED);
  const old = ready(); const next = initial();
  assert.equal(step(run([start({ ref: "RCV-SECOND" })]), verified("phone_otp", "more_required")).error, E.REF_MISMATCH, "events from an earlier attempt are refused");
  assert.equal(step(next, A()).error, E.NOT_ALLOWED); assert.equal(step(old, A({ ref: "RCV-OLD000" })).error, E.REF_MISMATCH);
  for (const ref of [undefined, null, "", 7, REF.toLowerCase(), ` ${REF}`]) assert.equal(step(old, A({ ref })).ok, false, String(ref));
  // retries of a refused event any number of times keep returning the identical state object and never change it
  const before = JSON.stringify(old); for (let i = 0; i < 5; i += 1) { const x = step(old, A({ account_status: "weird" })); assert.equal(x.state, old); }
  assert.equal(JSON.stringify(old), before);
  // an accepted event is not applied twice: the second delivery of the same factor is refused
  const a = step(s1, verified("phone_otp", "more_required")); assert.equal(a.ok, true); assert.equal(step(a.state, verified("phone_otp", "more_required")).ok, false);
});

test("2B cancellation, expiry, backend error and unavailable states", () => {
  for (const s of [run([start()]), run([start(), verified("phone_otp", "more_required")]), holdState(), reviewState(), ready()]) { const c = step(s, { type: V.CANCEL_CONFIRMED, ref: REF }); assert.equal(c.state.phase, P.CANCELLED); assert.equal(c.state.holdUntil, null); assert.equal(step(c.state, A()).error, E.TERMINAL); assert.equal(step(c.state, { type: V.HOLD_RELEASED, ref: REF }).error, E.TERMINAL); }
  assert.equal(step(run([start()]), { type: V.CANCEL_CONFIRMED, ref: "RCV-OTHER0" }).error, E.REF_MISMATCH);
  assert.equal(step(initial(), { type: V.CANCEL_CONFIRMED, ref: REF }).error, E.NOT_ALLOWED);
  for (const s of [run([start()]), holdState(), reviewState(), ready()]) { const x = step(s, { type: V.EXPIRED, ref: REF }); assert.equal(x.state.phase, P.EXPIRED); assert.equal(step(x.state, A()).error, E.TERMINAL); }
  assert.equal(tick(run([start({ expires_at: T0 + 1000 })]), T0 + 1000).phase, P.EXPIRED); assert.equal(tick(run([start({ expires_at: T0 + 1000 })]), "garbage").phase, P.REQUESTED);
  assert.equal(step(initial(), start({ expires_at: "soon" })).error, E.BAD_EVENT); assert.equal(step(initial(), start({ expires_at: 0 })).error, E.BAD_EVENT);
  const generic = step(run([start()]), { type: V.UNAVAILABLE, ref: REF }); assert.equal(generic.state.phase, P.UNAVAILABLE); assert.equal(messageFor(generic.state), GENERIC_FAILURE);
  const rej = step(run([start()]), { type: V.REJECTED, ref: REF }); assert.equal(rej.state.phase, P.REJECTED); assert.equal(messageFor(rej.state), GENERIC_FAILURE);
  for (const code of ["ACCOUNT_SUSPENDED", "NO_ACCOUNT", "NOT_ELIGIBLE", "UNKNOWN_IDENTIFIER", "STATUS_RESTRICTED"]) assert.equal(step(run([start()]), { type: V.REJECTED, ref: REF, code }).state.phase, P.UNAVAILABLE, code);
  assert.equal(step(run([start()]), { type: V.REJECTED, ref: REF, code: "FACTOR_FAILED" }).state.phase, P.REJECTED);
  const fe = step(run([start()]), { type: V.FACTOR_FAILED, ref: REF }); assert.equal(fe.state.phase, P.REQUESTED); assert.equal(fe.state.notice, "try_again");
  assert.equal(step(run([start()]), { type: V.CHALLENGE_EXPIRED, ref: REF }).state.notice, "code_expired");
  // backend errors for a different attempt do not terminate this one
  const live = run([start()]);
  for (const t of [V.UNAVAILABLE, V.REJECTED, V.EXPIRED]) assert.equal(step(live, { type: t, ref: "RCV-OTHER0" }).error, E.REF_MISMATCH, `${t} with a foreign ref no longer ends the attempt`);
});

test("2B-r1 correction 1: REJECTED / EXPIRED / UNAVAILABLE need the CURRENT attempt reference", () => {
  const states = { requested: run([start()]), more: run([start(), verified("phone_otp", "more_required")]), hold: holdState(), review: reviewState(), ready: ready() };
  for (const [name, s] of Object.entries(states)) for (const t of [V.REJECTED, V.EXPIRED, V.UNAVAILABLE]) {
    for (const ref of [undefined, null, "", 5, "RCV-OTHER0", "rcv-aaaaaa", REF + " ", {}]) { const ev = ref === undefined ? { type: t } : { type: t, ref }; const r = step(s, ev); assert.equal(r.ok, false, `${name}/${t}/${String(ref)}`); assert.equal(r.error, E.REF_MISMATCH); assert.equal(r.state, s, "refusal returns the SAME state object"); }
    assert.equal(step(s, { type: t, ref: REF }).ok, true, `${name}/${t} with the current ref still works`);
  }
  // a non-ACTIVE account_status on a stale/foreign event cannot end the attempt either
  for (const ref of [undefined, "RCV-OTHER0"]) for (const t of [V.FACTOR_FAILED, V.HOLD_RELEASED, V.UNAVAILABLE]) { const r = step(states.hold, { type: t, ...(ref ? { ref } : {}), account_status: "BLOCKED" }); assert.equal(r.error, E.REF_MISMATCH); assert.equal(r.state, states.hold); }
  assert.equal(step(states.hold, { type: V.HOLD_RELEASED, ref: REF, account_status: "BLOCKED" }).state.phase, P.UNAVAILABLE, "a current-attempt non-active status still collapses");
  // idle: nothing to terminate; terminal: nothing accepted
  for (const t of [V.REJECTED, V.EXPIRED, V.UNAVAILABLE]) { assert.equal(step(initial(), { type: t, ref: REF }).error, E.NOT_ALLOWED); assert.equal(step(step(run([start()]), { type: t, ref: REF }).state, { type: t, ref: REF }).error, E.TERMINAL); }
  // a stale event cannot terminate attempt B after attempt A ended and B began
  const a = step(run([start()]), { type: V.EXPIRED, ref: REF }).state; assert.equal(a.phase, P.EXPIRED);
  const b = run([start({ ref: "RCV-BBBBBB" })]); const stale = step(b, { type: V.EXPIRED, ref: REF }); assert.equal(stale.error, E.REF_MISMATCH); assert.equal(stale.state.phase, P.REQUESTED);
});

test("2B-r1 correction 2: unknown / malformed factor lists fail closed (never filtered, emptied or turned into assistance)", () => {
  const bad = [["phone_otp", "future_kind"], ["bogus"], [""], ["phone_otp", "phone_otp"], ["phone_otp", 5], ["phone_otp", null], ["__proto__"], ["constructor"], ["toString"], ["PHONE_OTP"], [" phone_otp"]];
  for (const l of bad) {
    const r = step(initial(), start({ factors_offered: l })); assert.equal(r.ok, false, JSON.stringify(l)); assert.equal(r.error, E.PROTOCOL_VIOLATION); assert.equal(r.state.phase, P.IDLE); assert.equal(nextAction(r.state), "start", "no assistance recommendation from malformed input");
    const live = run([start()]); const q = step(live, verified("phone_otp", "more_required", { remaining: l })); assert.equal(q.ok, false, JSON.stringify(l)); assert.equal(q.error, E.PROTOCOL_VIOLATION); assert.equal(q.state, live);
  }
  // absent / non-array: not defaulted to []
  const noOffer = { type: V.START_ACCEPTED, ref: REF, expires_at: T0 + 3600e3 }; assert.equal(step(initial(), noOffer).error, E.PROTOCOL_VIOLATION);
  for (const v of [null, undefined, "phone_otp", {}, 0]) assert.equal(step(initial(), start({ factors_offered: v })).ok, false, String(v));
  const live = run([start()]);
  assert.equal(step(live, { type: V.FACTOR_VERIFIED, ref: REF, factor: "phone_otp", outcome: "more_required" }).error, E.PROTOCOL_VIOLATION, "more_required with no remaining list");
  assert.equal(step(live, verified("phone_otp", "more_required", { remaining: [] })).error, E.PROTOCOL_VIOLATION, "more_required with nothing remaining");
  for (const v of [null, "email_otp", {}]) assert.equal(step(live, verified("phone_otp", "more_required", { remaining: v })).ok, false);
  // the explicit, well-formed empty offer is still the only route to the assistance path
  assert.equal(nextAction(run([start({ factors_offered: [] })])), "request_assistance");
  // valid lists are stored exactly as sent
  assert.deepEqual([...run([start({ factors_offered: ["sms_otp", "google"] })]).factorsOffered], ["sms_otp", "google"]);
  assert.deepEqual([...run([start(), verified("phone_otp", "more_required", { remaining: ["email_otp", "passkey"] })]).remaining], ["email_otp", "passkey"]);
});

test("2B purity: results frozen, inputs unmutated, still no clock, network or storage", () => {
  const ev = A(); const snap = JSON.stringify(ev); const r = ready(); const out = transition(r, ev, T0);
  assert.equal(JSON.stringify(ev), snap); assert.ok(Object.isFrozen(out) && Object.isFrozen(out.state) && Object.isFrozen(out.state.verified));
  const src = fs.readFileSync(SRC, "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(src, /\bimport\s|require\(|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|document\.|window\.|navigator\.|setTimeout|setInterval|Date\.now|new Date\(|Math\.random|crypto\.|console\.|JSON\.parse|eval\(|Function\(/);
  assert.doesNotMatch(src, /FORBIDDEN_KEYS|containsForbidden/, "deny-list removed in favour of allow-list");
});

// ---- guard-removal (mutation) checks for every Phase 2B guard ----------------------------------------------------------------------
const PROBES = {
  "event-proto": (m) => { class Ev { constructor() { Object.assign(this, start()); } } return !m.transition(m.initial(), new Ev(), T0).ok; },
  "event-allowlist": (m) => { const s = ready(); const hidden = A(); Object.defineProperty(hidden, "token", { value: "t", enumerable: false }); const sym = A(); sym[Symbol("s")] = 1; return [A({ sessionId: "x" }), A({ jwt: "x" }), hidden, sym, A({ reviewers: [1, 2] })].every((e) => !m.transition(s, e, T0).ok); },
  "event-accessor": (m) => { const g = start(); delete g.expires_at; accessor(g, "expires_at", () => T0 + 1e6); return !m.transition(m.initial(), g, T0).ok; },
  "boolean-types": (m) => !m.transition(m.initial(), start({ privileged: "yes" }), T0).ok && !m.transition(ready(), A({ restricted: "true" }), T0).ok,
  "list-shape": (m) => !m.transition(m.initial(), start({ factors_offered: ["phone_otp", { x: 1 }] }), T0).ok && !m.transition(m.initial(), start({ factors_offered: Array(17).fill("phone_otp") }), T0).ok,
  "code-shape": (m) => !m.transition(run([start()]), { type: V.REJECTED, ref: REF, code: "account_deleted" }, T0).ok,
  "trusted-now": (m) => !m.transition(run([start()]), verified("phone_otp", "hold", { hold_until: T0 + 1e6 })).ok && !m.transition(run([start()]), verified("phone_otp", "hold", { hold_until: T0 + 1e6 }), "garbage").ok,
  "hold-required": (m) => !m.transition(run([start()]), verified("phone_otp", "hold"), T0).ok && !m.transition(reviewState(), { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true }, T0).ok,
  "hold-valid": (m) => [0, "1", "2030", true, "tomorrow", NaN].every((v) => !m.transition(run([start()]), verified("phone_otp", "hold", { hold_until: v }), T0).ok),
  "hold-future": (m) => [1, T0 - 1, T0, "2020-01-01T00:00:00Z"].every((v) => !m.transition(run([start()]), verified("phone_otp", "hold", { hold_until: v }), T0).ok) && !m.transition(reviewState(), { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", independent_review: true, executes_after: T0 - 5 }, T0).ok,
  "status-valid": (m) => m.transition(ready(), A({ account_status: "weird" }), T0).error === E.STATUS_INVALID && m.transition(ready(), A({ account_status: "active" }), T0).error === E.STATUS_INVALID,
  "status-active": (m) => m.transition(ready(), A({ account_status: "BLOCKED" }), T0).state.phase === P.UNAVAILABLE && m.transition(holdState(), { type: V.HOLD_RELEASED, ref: REF, account_status: "SUSPENDED" }, T0).state.phase === P.UNAVAILABLE,
  "outcome-fields": (m) => !m.transition(run([start(), verified("email_otp", "more_required")]), verified("phone_otp", "ready", { hold_until: T0 + 1e6 }), T0).ok,
  "independent-review": (m) => !m.transition(reviewState(), { type: V.REVIEW_DECIDED, ref: REF, decision: "approved", executes_after: T0 + 1e6 }, T0).ok,
  "attempt-ref": (m) => ["REJECTED", "EXPIRED", "UNAVAILABLE"].every((t) => !m.transition(run([start()]), { type: t, ref: "RCV-OTHER0" }, T0).ok) && !m.transition(m.initial(), { type: "UNAVAILABLE", ref: REF }, T0).ok && !m.transition(run([start()]), { type: "FACTOR_FAILED", ref: "RCV-OTHER0", account_status: "BLOCKED" }, T0).ok,
  "factor-kinds": (m) => !m.transition(m.initial(), start({ factors_offered: ["phone_otp", "future_kind"] }), T0).ok && !m.transition(run([start()]), verified("phone_otp", "more_required", { remaining: ["bogus"] }), T0).ok && !m.transition(m.initial(), start({ factors_offered: ["phone_otp", "phone_otp"] }), T0).ok,
  "offered-required": (m) => m.transition(m.initial(), { type: "START_ACCEPTED", ref: REF }, T0).error === "PROTOCOL_VIOLATION",
  "remaining-required": (m) => !m.transition(run([start()]), verified("phone_otp", "more_required", { remaining: [] }), T0).ok,
  "status-required": (m) => !m.transition(ready(), { type: V.COMPLETE_CONFIRMED, ref: REF }, T0).ok,
  "privileged-restricted": (m) => !m.transition(privState(), A(), T0).ok,
};
// Guards that are deliberately layered are removed together with the layer that masks them (as in the B09 suite).
const GROUP = { "list-shape": ["list-shape", "factor-kinds"], "hold-required": ["hold-required", "hold-valid", "hold-future"], "hold-valid": ["hold-valid", "hold-future"] };
const REPL = {
  "trusted-now": "  const n = ms(now);",
  "hold-valid": "  const t = ms(value);",
  "list-shape": '  for (const k of ["factors_offered", "remaining"]) if (k in ev) ev[k] = ev[k]; // mutant: no element validation',
};
const lines = fs.readFileSync(SRC, "utf8").split("\n");
const mutate = (names) => lines.map((l) => { const n = names.find((x) => l.trimEnd().endsWith(`// G:${x}`)); return n ? (REPL[n] ?? `/* removed ${n} */`) : l; }).join("\n");
async function load(text, tag) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rcv2b-")); const file = path.join(dir, `${tag}.mjs`); fs.writeFileSync(file, text); try { return await import(pathToFileURL(file).href); } finally { fs.rmSync(dir, { recursive: true, force: true }); } }
const failing = (m) => Object.entries(PROBES).filter(([, fn]) => { try { return fn(m) !== true; } catch { return true; } }).map(([n]) => n);
test("mutation: every Phase 2B guard is marked exactly once and the unmodified module passes all probes", () => {
  const text = lines.join("\n"); for (const n of Object.keys(PROBES)) assert.equal(text.split("\n").filter((l) => l.trimEnd().endsWith(`// G:${n}`)).length, 1, `guard ${n}`);
  assert.deepEqual(failing(REAL), []);
});
for (const name of Object.keys(PROBES)) test(`mutation: removing guard '${name}' is detected`, async () => {
  const m = await load(mutate(GROUP[name] || [name]), `m-${name}`); assert.ok(failing(m).length > 0, `removing ${name} went undetected`);
});
