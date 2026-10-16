import test from "node:test";
import assert from "node:assert/strict";

const handlers = {};
globalThis.window = { addEventListener: (n, f) => { handlers[n] = f; } };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const R = await import("../src/v8/lifecycle/learnReads.js");
const L = await import("../src/v8/lifecycle/machine.js");
const C = await import("../src/v8/lifecycle/connection.js");

const res = (status, json = {}) => ({ ok: status >= 200 && status < 300, status, clone() { return this; }, json: async () => json });
const API = "http://x/api/learning/";
const reset = () => { R.__resetLearnReadsForTest(); C.__resetConnectionForTest(true); };

test("area mapping: screens map to areas; classroom polling, access-health and HPay are ignored", () => {
  assert.equal(R.areaForUrl(API + "catalog"), "catalog");
  assert.equal(R.areaForUrl(API + "me/home"), "home");
  assert.equal(R.areaForUrl(API + "me/courses"), "courses");
  assert.equal(R.areaForUrl(API + "live/availability"), "live");
  assert.equal(R.areaForUrl(API + "me/batches"), "batches");
  assert.equal(R.areaForUrl(API + "live/bookings/abc/signals?receiver_role=LEARNER"), null);
  assert.equal(R.areaForUrl(API + "live/bookings/abc/messages?role=LEARNER"), null);
  assert.equal(R.areaForUrl(API + "batch-sessions/abc/classroom/signals"), null);
  assert.equal(R.areaForUrl(API + "access-health"), null);
  assert.equal(R.areaForUrl(API + "hpay/rewards"), null);
  assert.equal(R.areaForUrl("http://x/api/other/thing"), null);
});

test("read: success clears; 500 / 401 / 503-held / network error classify honestly", async () => {
  reset();
  const mk = (r) => R.wrapLearningFetch(async () => { if (r instanceof Error) throw r; return r; }, { signedIn: () => true });
  await mk(res(200))(API + "catalog"); assert.equal(R.getLearnReads().areas.catalog.key, null);
  await mk(res(500))(API + "catalog"); assert.equal(R.getLearnReads().areas.catalog.key, "serverError");
  await mk(res(401))(API + "me/home"); assert.equal(R.getLearnReads().areas.home.key, "sessionExpired");
  await mk(res(503, { code: "HPAY_UNAVAILABLE" }))(API + "me/courses"); assert.equal(R.getLearnReads().areas.courses.key, "unavailable");
  await assert.rejects(mk(new TypeError("Failed to fetch"))(API + "live/availability"));
  assert.equal(R.getLearnReads().areas.live.key, "networkError");
  await mk(res(200))(API + "catalog"); assert.equal(R.getLearnReads().areas.catalog.key, null, "a later success clears the failure");
});

test("read: our own 8 s timeout aborts and is reported as timeout; a caller's own abort is not an error", async () => {
  reset();
  const realSet = globalThis.setTimeout; let fire;
  globalThis.setTimeout = (fn, ms) => { if (ms === 8000) { fire = fn; return 1; } return realSet(fn, ms); };
  try {
    const hang = R.wrapLearningFetch((u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(Object.assign(new Error("a"), { name: "AbortError" })))), {});
    const p = hang(API + "catalog"); assert.equal(R.getLearnReads().areas.catalog.pending, 1);
    fire(); await assert.rejects(p);
    assert.equal(R.getLearnReads().areas.catalog.key, "timeout"); assert.equal(R.getLearnReads().areas.catalog.pending, 0);
  } finally { globalThis.setTimeout = realSet; }
  reset();
  const ctl = new AbortController();
  const own = R.wrapLearningFetch((u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(Object.assign(new Error("a"), { name: "AbortError" })))), {});
  const p2 = own(API + "catalog", { signal: ctl.signal }); ctl.abort(); await assert.rejects(p2);
  assert.equal(R.getLearnReads().areas.catalog.key, null);
});

test("write: never retried, never timed out by us; network loss = unconfirmed; 500 = unconfirmed (server may have run it); success clears", async () => {
  reset(); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; throw new TypeError("Failed to fetch"); }, {});
  await assert.rejects(f(API + "live/book", { method: "POST" }));
  assert.equal(calls, 1, "exactly one attempt, no replay");
  assert.equal(R.getLearnReads().write.key, "unconfirmed");
  const f2 = R.wrapLearningFetch(async () => res(500), {});
  await f2(API + "enroll", { method: "POST" }); assert.equal(R.getLearnReads().write.key, "unconfirmed");
  const f3 = R.wrapLearningFetch(async () => res(200), {});
  await f3(API + "enroll", { method: "POST" }); assert.equal(R.getLearnReads().write, null);
  // previously-GET-looking calls that carry a method are writes too (cancel / reschedule / enroll)
  const f4 = R.wrapLearningFetch(async () => { throw new TypeError("x"); }, {});
  await assert.rejects(f4(API + "live/bookings/1/cancel", { method: "PATCH" })); assert.equal(R.getLearnReads().write.key, "unconfirmed");
});

test("write offline before sending is saveFailed because no request is attempted", async () => {
  reset(); C.__resetConnectionForTest(false); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; throw new TypeError("x"); }, {});
  await assert.rejects(f(API + "enroll", { method: "POST" })); assert.equal(R.getLearnReads().write.key, "saveFailed"); assert.equal(calls, 0);
});

test("1:1 classroom: teacher joined (OFFER) and call ended (HANGUP) are honest; no invented presence", () => {
  const k = (rtcState, extra = {}) => L.classroomMessageKey({ rtcState, ...extra });
  assert.equal(k("connecting"), "classTeacherJoined");
  assert.equal(k("ended"), "classCallEnded");
  assert.equal(k("waiting"), "classWaiting");
  assert.equal(k("waiting", { waitedMs: 5 * 60 * 1000 }), "classLongWait");
  assert.equal(k("idle"), null); assert.equal(k("camera"), null); assert.equal(k("failed"), null);
  assert.equal(k("connecting", { online: false }), "offline");
});
