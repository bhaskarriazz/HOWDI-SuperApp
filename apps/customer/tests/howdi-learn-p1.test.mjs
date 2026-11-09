// P1 regression tests (HOWDI-LEARN-P1-CORRECTION-001):
//  (1) a write that was sent and then lost its connection is "unconfirmed", never a definitive failure, never replayed;
//  (2) the 8 s read deadline covers the response headers AND the complete body (late / never-ending bodies).
// Uses a REAL local HTTP server (127.0.0.1, synthetic data) for the transport tests.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const handlers = {};
globalThis.window = { addEventListener: (n, f) => { handlers[n] = f; } };
let onLine = true;
Object.defineProperty(globalThis, "navigator", { get: () => ({ onLine }), configurable: true });

const R = await import("../src/v8/lifecycle/learnReads.js");
const C = await import("../src/v8/lifecycle/connection.js");
const E = await import("../src/v8/lifecycle/errors.js");
const { zenApi } = await import("../src/v8/zen/zenApi.js");
const { messageFor } = await import("../src/v8/lifecycle/messages.js");

const UNCONFIRMED = messageFor("unconfirmed").text, SAVEFAILED = messageFor("saveFailed").text;
const API = "http://x/api/learning/";
C.getConnection(); // wire the store once, before any test forces its state
const reset = (online = true) => { R.__resetLearnReadsForTest(); C.__resetConnectionForTest(online); onLine = online; };

// Make the 8 s deadline fire on demand (everything else keeps real timers).
function fakeDeadline() {
  const real = globalThis.setTimeout; let fire = null;
  globalThis.setTimeout = (fn, ms, ...a) => { if (ms === 8000) { fire = fn; return real(() => {}, 0); } return real(fn, ms, ...a); };
  return { fire: () => fire && fire(), restore: () => { globalThis.setTimeout = real; } };
}
// A fetch mock like the browser's: resolves with headers immediately; the body stream errors when the signal aborts.
function stalledBodyFetch({ bodyAfter = null, text = '{"status":"success"}' } = {}) {
  return (url, o) => {
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      start(c) {
        o.signal.addEventListener("abort", () => { try { c.error(Object.assign(new Error("aborted"), { name: "AbortError" })); } catch { /* closed */ } });
        if (bodyAfter) bodyAfter.then(() => { try { c.enqueue(enc.encode(text)); c.close(); } catch { /* aborted */ } });
      },
    });
    return Promise.resolve(new Response(stream, { status: 200, headers: { "content-type": "application/json" } }));
  };
}

// ---------------- (1) writes ----------------
test("P1 write: connection lost WHILE the request is in flight => unconfirmed (store flips offline before the rejection)", async () => {
  reset(true); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; C.__resetConnectionForTest(false); handlers.offline && handlers.offline(); throw new TypeError("network error"); }, {});
  await assert.rejects(f(API + "enroll", { method: "POST" }));
  assert.equal(R.getLearnReads().write.key, "unconfirmed");
  assert.notEqual(R.getLearnReads().write.key, "saveFailed");
  assert.equal(calls, 1, "no automatic replay");
  // coming back online does not replay either
  handlers.online && handlers.online(); await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls, 1);
});

test("P1 write: 5xx / gateway statuses may have executed => unconfirmed; 429 is unconfirmed too (no non-execution guarantee); definitive 4xx are not", async () => {
  for (const [status, key] of [[500, "unconfirmed"], [502, "unconfirmed"], [503, "unconfirmed"], [504, "unconfirmed"], [429, "unconfirmed"], [409, "invalid"]]) {
    reset(true);
    const f = R.wrapLearningFetch(async () => new Response("{}", { status }), {});
    await f(API + "live/book", { method: "POST" });
    assert.equal(R.getLearnReads().write.key, key, "status " + status);
  }
});

test("P1 write: only 'offline and NOT attempted' is a definitive not-saved (network function never called)", async () => {
  reset(false); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; throw new TypeError("x"); }, {});
  await assert.rejects(f(API + "enroll", { method: "POST" }));
  assert.equal(calls, 0);
  assert.equal(R.getLearnReads().write.key, "saveFailed");
});

test("P1 write wording: the person never sees 'Couldn't save' for an ambiguous outcome", () => {
  assert.equal(messageFor("unconfirmed").text, UNCONFIRMED);
  assert.match(UNCONFIRMED, /couldn't confirm/i); assert.doesNotMatch(UNCONFIRMED, /fail|saved|success/i);
});

// ---------------- (2) read deadline covers the body ----------------
test("P1 read: headers arrive, body never finishes => deadline aborts the BODY and reports timeout", async () => {
  reset(true); const t = fakeDeadline();
  try {
    const f = R.wrapLearningFetch(stalledBodyFetch(), {});
    const p = f(API + "catalog"); const settled = p.then(() => "resolved", () => "rejected");
    await new Promise((r) => setImmediate(r)); // headers are in, body still pending
    assert.equal(R.getLearnReads().areas.catalog.pending, 1, "still loading while the body is outstanding");
    t.fire();
    assert.equal(await settled, "rejected");
    const a = R.getLearnReads().areas.catalog; assert.equal(a.key, "timeout"); assert.equal(a.pending, 0);
  } finally { t.restore(); }
});

test("P1 read: a body that arrives AFTER the deadline is not accepted as success", async () => {
  reset(true); const t = fakeDeadline(); let release; const gate = new Promise((r) => { release = r; });
  try {
    const f = R.wrapLearningFetch(stalledBodyFetch({ bodyAfter: gate }), {});
    const p = f(API + "me/home"); const settled = p.then(() => "resolved", () => "rejected");
    await new Promise((r) => setImmediate(r));
    t.fire(); release(); // late body
    assert.equal(await settled, "rejected");
    assert.equal(R.getLearnReads().areas.home.key, "timeout");
  } finally { t.restore(); }
});

test("P1 read: a complete body inside the deadline succeeds and is fully readable by the caller", async () => {
  reset(true); const t = fakeDeadline();
  try {
    const f = R.wrapLearningFetch(stalledBodyFetch({ bodyAfter: Promise.resolve(), text: '{"status":"success","courses":[1,2]}' }), {});
    const res = await f(API + "catalog");
    assert.deepEqual(await res.json(), { status: "success", courses: [1, 2] });
    assert.equal(R.getLearnReads().areas.catalog.key, null);
    assert.equal(R.getLearnReads().areas.catalog.pending, 0);
  } finally { t.restore(); }
});

test("P1 read: the deadline also applies when the caller passes its own AbortSignal; the caller's own abort is not an error", async () => {
  reset(true); const t = fakeDeadline();
  try {
    const f = R.wrapLearningFetch(stalledBodyFetch(), {});
    const own = new AbortController(); const p = f(API + "catalog", { signal: own.signal }).then(() => "resolved", () => "rejected");
    await new Promise((r) => setImmediate(r)); t.fire();
    assert.equal(await p, "rejected"); assert.equal(R.getLearnReads().areas.catalog.key, "timeout");
  } finally { t.restore(); }
  reset(true);
  const f2 = R.wrapLearningFetch(stalledBodyFetch(), {}); const own2 = new AbortController();
  const p2 = f2(API + "catalog", { signal: own2.signal }).then(() => "resolved", () => "rejected");
  await new Promise((r) => setImmediate(r)); own2.abort();
  assert.equal(await p2, "rejected"); assert.equal(R.getLearnReads().areas.catalog.key, null);
});

// ---------------- real HTTP server: zenApi (all Zen modules) ----------------
function serve(handler) {
  return new Promise((res) => { const hits = { n: 0, bodies: [] }; const srv = http.createServer((req, rsp) => { hits.n++; handler(req, rsp, hits); }); srv.listen(0, "127.0.0.1", () => res({ srv, hits, base: `http://127.0.0.1:${srv.address().port}` })); });
}
const close = (s) => new Promise((r) => { s.closeAllConnections?.(); s.close(() => r()); });

test("P1 zenApi GET over real HTTP: headers sent, body never finishes => deadline covers the body (timedOut), one request only", async () => {
  reset(true); const t = fakeDeadline();
  const s = await serve((req, rsp) => { rsp.writeHead(200, { "content-type": "application/json" }); rsp.write('{"items":['); /* never ends */ });
  try {
    const p = zenApi({ apiBase: s.base }, "/api/v8/learn/courses").then(() => null, (e) => e);
    const start1 = Date.now(); while (s.hits.n === 0 && Date.now() - start1 < 2000) { await new Promise((r) => setTimeout(r, 10)); } t.fire();
    const e = await p; assert.ok(e, "rejected"); assert.equal(e.timedOut, true);
    assert.equal(E.keyForError(e), "timeout");
    assert.equal(s.hits.n, 1, "not replayed");
  } finally { t.restore(); await close(s.srv); }
});

test("P1 zenApi GET over real HTTP: a body that would complete after the deadline is not used", async () => {
  reset(true); const t = fakeDeadline();
  const s = await serve((req, rsp) => { rsp.writeHead(200, { "content-type": "application/json" }); rsp.write('{"items":'); setTimeout(() => { try { rsp.end("[]}"); } catch {} }, 400); });
  try {
    const p = zenApi({ apiBase: s.base }, "/api/v8/learn/courses").then((v) => ({ v }), (e) => ({ e }));
    const start2 = Date.now(); while (s.hits.n === 0 && Date.now() - start2 < 2000) { await new Promise((r) => setTimeout(r, 10)); } t.fire();
    const r = await p; assert.ok(r.e && r.e.timedOut, "timeout, not data");
  } finally { t.restore(); await close(s.srv); }
});

test("P1 zenApi POST over real HTTP: server drops the connection mid-flight => error tagged sent, wording is 'unconfirmed', one request, no retry", async () => {
  reset(true);
  const s = await serve((req, rsp) => { req.on("data", () => {}); req.on("end", () => req.socket.destroy()); });
  try {
    const e = await zenApi({ apiBase: s.base }, "/api/v8/learn/courses/X/enroll", { method: "POST", body: { idem_key: "k1" } }).then(() => null, (x) => x);
    assert.ok(e, "rejected"); assert.equal(e.sent, true); assert.equal(e.offlineBeforeSend, false); assert.ok(!e.status);
    assert.equal(E.writeMessage(e), UNCONFIRMED);
    assert.notEqual(E.writeMessage(e), SAVEFAILED);
    assert.equal(s.hits.n, 1, "write never replayed");
  } finally { await close(s.srv); }
});

test("P1 zenApi POST over real HTTP: server executed and answered, but the RESPONSE body is cut off => unconfirmed", async () => {
  reset(true);
  const s = await serve((req, rsp) => { req.on("data", () => {}); req.on("end", () => { rsp.writeHead(200, { "content-type": "application/json", "content-length": "500" }); rsp.write('{"completed":'); setTimeout(() => req.socket.destroy(), 50); }); });
  try {
    const e = await zenApi({ apiBase: s.base }, "/api/v8/learn/lessons/L/complete", { method: "POST" }).then(() => null, (x) => x);
    assert.ok(e, "rejected, not treated as success"); assert.equal(E.writeMessage(e), UNCONFIRMED); assert.equal(s.hits.n, 1);
  } finally { await close(s.srv); }
});

test("P1 zenApi POST over real HTTP: 5xx => unconfirmed; a person-readable 4xx reason is kept; 429 is unconfirmed", async () => {
  for (const [status, body, want] of [[500, "{}", UNCONFIRMED], [502, "{}", UNCONFIRMED], [409, '{"error":"You already joined this course"}', "You already joined this course"], [429, "{}", UNCONFIRMED]]) {
    reset(true);
    const s = await serve((req, rsp) => { req.on("data", () => {}); req.on("end", () => { rsp.writeHead(status, { "content-type": "application/json" }); rsp.end(body); }); });
    try {
      const e = await zenApi({ apiBase: s.base }, "/x", { method: "POST" }).then(() => null, (x) => x);
      assert.equal(E.writeMessage(e), want, "status " + status); assert.equal(s.hits.n, 1);
    } finally { await close(s.srv); }
  }
});

test("P1 zenApi: a write gets NO timeout/abort of our own, and offline-before-send is the only definitive not-saved", async () => {
  reset(true); let seen = null;
  await zenApi({ apiBase: "http://x", fetchImpl: async (u, init) => { seen = init; return new Response("{}", { status: 200 }); } }, "/p", { method: "POST", body: { a: 1 } });
  assert.equal(seen.signal, undefined, "writes are never aborted by us");
  reset(false); let calls = 0;
  const e = await zenApi({ apiBase: "http://x", fetchImpl: async () => { calls++; throw new TypeError("x"); } }, "/p", { method: "POST" }).then(() => null, (x) => x);
  assert.equal(calls, 0, "offline: fetch not called"); assert.equal(e.requestAttempted, false);
  assert.equal(e.offlineBeforeSend, true); assert.equal(E.writeMessage(e), SAVEFAILED);
  reset(true); // online when sent, then dropped: unconfirmed even though the store is offline by the time it fails
  const e2 = await zenApi({ apiBase: "http://x", fetchImpl: async () => { C.__resetConnectionForTest(false); throw new TypeError("x"); } }, "/p", { method: "POST" }).then(() => null, (x) => x);
  assert.equal(e2.sent, true); assert.equal(E.writeMessage(e2), UNCONFIRMED);
});
