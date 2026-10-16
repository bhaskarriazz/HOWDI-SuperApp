// HOWDI-LEARN-P1-CORRECTION-002 regression tests.
//  (1) "never sent" (definitive saveFailed) is claimed ONLY when no network request was attempted; any uncertain outcome is unconfirmed.
//  (2) HTTP 429 on a write is NOT a definitive failure: the Learn backend contract gives no non-execution guarantee -> unconfirmed.
// Real local HTTP server (127.0.0.1, synthetic data) for the transport proofs.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const handlers = {};
globalThis.window = { addEventListener: (n, f) => { handlers[n] = f; } };
let onLine = true;
Object.defineProperty(globalThis, "navigator", { get: () => ({ onLine }), configurable: true });

const R = await import("../src/v8/lifecycle/learnReads.js");
const C = await import("../src/v8/lifecycle/connection.js");
const E = await import("../src/v8/lifecycle/errors.js");
const L = await import("../src/v8/lifecycle/machine.js");
const { zenApi } = await import("../src/v8/zen/zenApi.js");
const { messageFor } = await import("../src/v8/lifecycle/messages.js");
const UNCONFIRMED = messageFor("unconfirmed").text, SAVEFAILED = messageFor("saveFailed").text;
C.getConnection();
const reset = (online = true) => { R.__resetLearnReadsForTest(); C.__resetConnectionForTest(online); onLine = online; };
const API = "http://x/api/learning/";
function serve(handler) {
  return new Promise((res) => { const hits = { n: 0 }; const srv = http.createServer((req, rsp) => { hits.n++; handler(req, rsp); }); srv.listen(0, "127.0.0.1", () => res({ srv, hits, base: `http://127.0.0.1:${srv.address().port}` })); });
}
const close = (s) => new Promise((r) => { s.closeAllConnections?.(); s.close(() => r()); });

// ---------------- (1) offline-before-send ----------------
test("002-1 classifier: sent===false is the ONLY route to saveFailed; undefined/null/true/garbage => unconfirmed", () => {
  assert.equal(L.writeFailureKey("offline", { sent: false }), "saveFailed");
  for (const sent of [undefined, null, true, 0, "", "false"]) assert.equal(L.writeFailureKey("offline", { sent }), "unconfirmed", String(sent));
  assert.equal(L.writeFailureKey("offline"), "unconfirmed");
  assert.equal(L.writeFailureKey("networkError", { sent: false }), "unconfirmed", "a network error is never definitive, whatever flag is passed");
  assert.equal(L.writeFailureKey("timeout", { sent: false }), "unconfirmed");
});
test("002-1 learningFetch: offline => rawFetch is NEVER called, the rejection says requestAttempted=false, state is saveFailed", async () => {
  reset(false); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; return new Response("{}"); }, {});
  const e = await f(API + "enroll", { method: "POST" }).then(() => null, (x) => x);
  assert.equal(calls, 0); assert.ok(e); assert.equal(e.requestAttempted, false); assert.equal(e.sent, false);
  assert.equal(R.getLearnReads().write.key, "saveFailed");
  assert.equal(E.writeMessage(e), SAVEFAILED);
});
test("002-1 learningFetch: the SAME offline write is attempted once the app is online, and a failure of that attempt is unconfirmed (no replay of the refused one)", async () => {
  reset(false); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; throw new TypeError("net"); }, {});
  await assert.rejects(f(API + "enroll", { method: "POST" })); assert.equal(calls, 0);
  C.__resetConnectionForTest(true); onLine = true;
  const e = await f(API + "enroll", { method: "POST" }).then(() => null, (x) => x); // a fresh, user-initiated attempt
  assert.equal(calls, 1, "exactly one attempt, no hidden replay"); assert.equal(R.getLearnReads().write.key, "unconfirmed");
  assert.notEqual(e.requestAttempted, false);
});
test("002-1 learningFetch: store says online but the network call fails => the request WAS attempted => unconfirmed (never saveFailed)", async () => {
  reset(true); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; throw new TypeError("net"); }, {});
  await assert.rejects(f(API + "live/book", { method: "POST" }));
  assert.equal(calls, 1); assert.equal(R.getLearnReads().write.key, "unconfirmed");
});
test("002-1 learningFetch: navigator offline flag flips DURING the call (request already handed to the network) => unconfirmed", async () => {
  reset(true);
  const f = R.wrapLearningFetch(async () => { C.__resetConnectionForTest(false); onLine = false; throw new TypeError("net"); }, {});
  await assert.rejects(f(API + "live/book", { method: "POST" }));
  assert.equal(R.getLearnReads().write.key, "unconfirmed");
});
test("002-1 zenApi: offline => fetch never called, error tagged requestAttempted=false; online-then-drop => requestAttempted=true, unconfirmed", async () => {
  reset(false); let calls = 0;
  const e = await zenApi({ apiBase: "http://x", fetchImpl: async () => { calls++; return new Response("{}"); } }, "/p", { method: "POST", body: { a: 1 } }).then(() => null, (x) => x);
  assert.equal(calls, 0); assert.equal(e.requestAttempted, false); assert.equal(e.sent, false); assert.equal(E.writeMessage(e), SAVEFAILED);
  reset(true);
  const e2 = await zenApi({ apiBase: "http://x", fetchImpl: async () => { calls++; throw new TypeError("net"); } }, "/p", { method: "POST" }).then(() => null, (x) => x);
  assert.equal(calls, 1); assert.equal(e2.requestAttempted, true); assert.equal(e2.sent, true); assert.equal(E.writeMessage(e2), UNCONFIRMED);
});
test("002-1 zenApi over real HTTP: offline => the server receives ZERO requests; online => exactly one", async () => {
  const s = await serve((req, rsp) => { req.on("data", () => {}); req.on("end", () => { rsp.writeHead(200, { "content-type": "application/json" }); rsp.end("{}"); }); });
  try {
    reset(false);
    const e = await zenApi({ apiBase: s.base }, "/api/v8/learn/lessons/L/complete", { method: "POST" }).then(() => null, (x) => x);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(s.hits.n, 0, "nothing reached the server"); assert.equal(e.requestAttempted, false); assert.equal(E.writeMessage(e), SAVEFAILED);
    reset(true);
    await zenApi({ apiBase: s.base }, "/api/v8/learn/lessons/L/complete", { method: "POST" });
    assert.equal(s.hits.n, 1);
  } finally { await close(s.srv); }
});
test("002-1 reads are untouched: an offline GET still goes through the read path (no write short-circuit)", async () => {
  reset(false); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; return new Response('{"status":"success"}', { status: 200 }); }, {});
  await f(API + "catalog");
  assert.equal(calls, 1);
});

// ---------------- (2) HTTP 429 ----------------
test("002-2 classifier: 429 is unconfirmed unless non-execution is explicitly guaranteed (opt-in only)", () => {
  assert.equal(L.writeFailureKey("rateLimited"), "unconfirmed");
  assert.equal(L.writeFailureKey("rateLimited", {}), "unconfirmed");
  assert.equal(L.writeFailureKey("rateLimited", { nonExecutionGuaranteed: "yes" }), "unconfirmed", "only literal true counts");
  assert.equal(L.writeFailureKey("rateLimited", { nonExecutionGuaranteed: true }), "saveFailed");
  assert.equal(L.classifyResult({ ok: false, status: 429 }, {}), "rateLimited", "READ classification is unchanged (a read is safe to describe as rate limited)");
});
test("002-2 learningFetch: 429 on a write => unconfirmed, one request, never replayed", async () => {
  reset(true); let calls = 0;
  const f = R.wrapLearningFetch(async () => { calls++; return new Response('{"message":"Too many requests"}', { status: 429 }); }, {});
  const res = await f(API + "live/book", { method: "POST" });
  assert.equal(res.status, 429); assert.equal(calls, 1); assert.equal(R.getLearnReads().write.key, "unconfirmed");
});
test("002-2 zenApi over real HTTP: 429 (even with Retry-After and a 'not processed' body) => unconfirmed wording; one request; no retry", async () => {
  reset(true);
  const s = await serve((req, rsp) => { req.on("data", () => {}); req.on("end", () => { rsp.writeHead(429, { "content-type": "application/json", "retry-after": "1" }); rsp.end('{"status":"error","message":"Too many requests. Your request was not processed."}'); }); });
  try {
    const e = await zenApi({ apiBase: s.base }, "/api/v8/learn/lessons/L/complete", { method: "POST" }).then(() => null, (x) => x);
    assert.equal(e.status, 429);
    assert.equal(E.writeMessage(e), UNCONFIRMED, "a server/proxy claim in the body is not a guarantee");
    assert.notEqual(E.writeMessage(e), SAVEFAILED);
    await new Promise((r) => setTimeout(r, 1300)); // longer than Retry-After: still no automatic replay
    assert.equal(s.hits.n, 1);
  } finally { await close(s.srv); }
});
test("002-2 other definitive 4xx are unchanged: a person-readable 409 reason is kept", async () => {
  reset(true);
  const s = await serve((req, rsp) => { req.on("data", () => {}); req.on("end", () => { rsp.writeHead(409, { "content-type": "application/json" }); rsp.end('{"error":"You already joined this course"}'); }); });
  try {
    const e = await zenApi({ apiBase: s.base }, "/x", { method: "POST" }).then(() => null, (x) => x);
    assert.equal(E.writeMessage(e), "You already joined this course");
  } finally { await close(s.srv); }
});
test("002-2 backend contract (static): the Learn module itself documents/emits NO 429 and no non-execution guarantee", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const learn = fs.readFileSync(path.resolve(here, "../../../backend/learn-v8.cjs"), "utf8");
  assert.doesNotMatch(learn, /\b429\b|RATE_LIMIT|rate[_ ]?limit|Retry-After/i, "learn-v8.cjs defines no rate-limit/429 contract");
  assert.doesNotMatch(learn, /not (executed|processed|applied)/i);
});
