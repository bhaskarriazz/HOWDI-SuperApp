import test from "node:test";
import assert from "node:assert/strict";

// minimal browser stubs for the connection store
const handlers = {};
globalThis.window = { addEventListener: (n, f) => { handlers[n] = f; } };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const M = await import("../src/v8/lifecycle/messages.js");
const L = await import("../src/v8/lifecycle/machine.js");
const C = await import("../src/v8/lifecycle/connection.js");

test("timing ladder: nothing under 300 ms, loading, slow at 2 s, timeout per operation class", () => {
  assert.equal(L.stageForElapsed(0), "idle");
  assert.equal(L.stageForElapsed(299), "idle");
  assert.equal(L.stageForElapsed(300), "loading");
  assert.equal(L.stageForElapsed(1999), "loading");
  assert.equal(L.stageForElapsed(2000), "slow");
  assert.equal(L.stageForElapsed(7999, "read"), "slow");
  assert.equal(L.stageForElapsed(8000, "read"), "timeout");
  assert.equal(L.stageForElapsed(14999, "write"), "slow");
  assert.equal(L.stageForElapsed(15000, "write"), "timeout");
  assert.equal(L.stageForElapsed(29999, "ai"), "slow");
  assert.equal(L.stageForElapsed(30000, "ai"), "timeout");
});

test("classifyResult maps contracts to catalog keys and never shows nothing for a failure", () => {
  const c = (r, o) => L.classifyResult(r, o);
  assert.equal(c({ ok: true, status: 200 }), null);
  assert.equal(c({ ok: false, aborted: true, status: 0 }), null);
  assert.equal(c({ ok: false, status: 0 }, { online: false }), "offline");
  assert.equal(c({ ok: false, status: 0 }, { online: true }), "networkError");
  assert.equal(c({ ok: false, status: 0, timedOut: true }), "timeout");
  assert.equal(c({ ok: false, status: 401 }, { signedIn: true }), "sessionExpired");
  assert.equal(c({ ok: false, status: 401 }, { signedIn: false }), "signInRequired");
  assert.equal(c({ ok: false, status: 403 }), "notAllowed");
  assert.equal(c({ ok: false, status: 404 }), "notFound");
  assert.equal(c({ ok: false, status: 429 }), "rateLimited");
  assert.equal(c({ ok: false, status: 422 }), "invalid");
  assert.equal(c({ ok: false, status: 500 }), "serverError");
  assert.equal(c({ ok: false, status: 503, json: { code: "CHECKOUT_DISABLED" } }), "unavailable");
  assert.equal(c({ ok: false, status: 503, json: { code: "HPAY_UNAVAILABLE" } }), "unavailable");
  assert.equal(c({ ok: false, status: 503, json: { code: "LIMITED_PROMPTS_UNAVAILABLE" } }), "unavailable");
  assert.equal(c(undefined), "networkError");
  for (const k of ["offline", "networkError", "timeout", "sessionExpired", "signInRequired", "notAllowed", "notFound", "rateLimited", "invalid", "serverError", "unavailable"]) assert.ok(M.MESSAGES[k], k);
});

test("never auto-replays non-idempotent actions; retry button only where safe", () => {
  assert.equal(L.canAutoRetry("GET", "read"), true);
  for (const m of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(L.canAutoRetry(m, "read"), false, m);
  assert.equal(L.canAutoRetry("GET", "upload"), false);
  assert.equal(L.canAutoRetry("GET", "write"), false);
  assert.equal(L.showRetry("safe", "GET"), true);
  assert.equal(L.showRetry("safe", "POST"), false);
  assert.equal(L.showRetry("safe", "POST", { idempotent: true }), true);
  assert.equal(L.showRetry("user", "POST"), true);
  assert.equal(L.showRetry("none", "GET"), false);
});

test("write failures: ambiguous outcomes say unconfirmed, never a guessed result", () => {
  assert.equal(L.writeFailureKey("timeout"), "unconfirmed");
  assert.equal(L.writeFailureKey("networkError"), "unconfirmed");
  // P1: a SENT write whose connection drops (offline at completion) or that got a 5xx may have been executed -> unconfirmed.
  assert.equal(L.writeFailureKey("offline"), "unconfirmed");
  assert.equal(L.writeFailureKey("serverError"), "unconfirmed");
  // Only "never left the device" (sent === false: no request attempted) is a definitive not-saved; 429 only with a proven non-execution guarantee.
  assert.equal(L.writeFailureKey("offline", { sent: false }), "saveFailed");
  assert.equal(L.writeFailureKey("rateLimited"), "unconfirmed");
  assert.equal(L.writeFailureKey("rateLimited", { nonExecutionGuaranteed: true }), "saveFailed");
  assert.equal(L.writeFailureKey("sessionExpired"), "sessionExpired");
  assert.equal(L.writeFailureKey(null), null);
});

test("catalog truthfulness: no unconfirmed-success or safety promises, no guessed blame", () => {
  const all = Object.values(M.MESSAGES).map((m) => m.text).join(" | ");
  assert.ok(!/information is safe|nothing was lost|changes are still here|your words stay/i.test(all));
  assert.ok(!/teacher'?s? (network|internet|wifi)/i.test(all), "never blames the teacher's network");
  // success text exists only on confirmed-success keys
  for (const [k, m] of Object.entries(M.MESSAGES)) if (/saved|back online|all set/i.test(m.text)) assert.ok(m.tone === "ok", k + " must be tone ok");
  assert.equal(M.MESSAGES.unavailable.live, "off");
  assert.equal(M.MESSAGES.empty.live, "off");
});

test("every pillar has a loading and empty line; unknown pillar falls back to shared", () => {
  for (const p of M.PILLARS) { assert.ok(M.loadingLine(p).length > 3, p); assert.ok(M.emptyLine(p).length > 3, p); }
  assert.equal(M.loadingLine("nope"), M.loadingLine("shared"));
});

test("classroom state mapping never guesses why the teacher is absent", () => {
  assert.equal(L.classroomMessageKey({ rtcState: "waiting", waitedMs: 1000 }), "classWaiting");
  assert.equal(L.classroomMessageKey({ rtcState: "waiting", waitedMs: 6 * 60000 }), "classLongWait");
  assert.equal(L.classroomMessageKey({ rtcState: "reconnecting" }), "classDropped");
  assert.equal(L.classroomMessageKey({ rtcState: "connected", networkQuality: "Poor" }), "classShaky");
  assert.equal(L.classroomMessageKey({ rtcState: "connected", networkQuality: "Good" }), null);
  assert.equal(L.classroomMessageKey({ rtcState: "waiting", online: false }), "offline");
  assert.ok(!/network|internet/i.test(M.MESSAGES.classWaiting.text + M.MESSAGES.classLongWait.text));
});

test("connection store: offline, shaky after repeated failures, recovery, dismiss", () => {
  C.__resetConnectionForTest(true);
  C.getConnection();
  const seen = [];
  const off = C.subscribeConnection((s) => seen.push({ ...s }));
  handlers.offline();
  assert.equal(C.getConnection().online, false);
  C.reportRequest(false); // ignored while offline
  assert.equal(C.getConnection().shaky, false);
  handlers.online();
  assert.equal(C.getConnection().online, true);
  assert.equal(C.getConnection().backOnline, true);
  C.dismissConnectionNotice();
  assert.equal(C.getConnection().backOnline, false);
  C.reportRequest(false);
  assert.equal(C.getConnection().shaky, false, "one failure is not shaky");
  C.reportRequest(false);
  assert.equal(C.getConnection().shaky, true);
  C.reportRequest(true);
  assert.equal(C.getConnection().shaky, false, "a success clears shaky");
  assert.ok(seen.length >= 4);
  off();
});

test("isShaky respects the window", () => {
  assert.equal(L.isShaky([0, 1000], 2000), true);
  assert.equal(L.isShaky([0, 1000], 60000), false);
  assert.equal(L.isShaky([1000], 2000), false);
});
