import test from "node:test"; import assert from "node:assert/strict";
import { parseSSE, errorText, streamMessage } from "../src/v8/zen/spark/sparkChat.mjs";
test("parseSSE handles split chunks and keeps the remainder", () => {
  const a = parseSSE('event: meta\ndata: {"a":1}\n\nevent: delta\ndata: {"text":"hi"}\n\nevent: del');
  assert.deepEqual(a.events.map((e) => e.name), ["meta", "delta"]); assert.equal(a.events[1].data.text, "hi"); assert.equal(a.rest, "event: del");
  const b = parseSSE(a.rest + 'ta\ndata: {"text":"!"}\n\n'); assert.equal(b.events[0].data.text, "!"); assert.equal(b.rest, "");
  assert.equal(parseSSE("event: x\ndata: not-json\n\n").events[0].data, null);
});
test("error text is honest and specific", () => {
  assert.match(errorText("QUOTA_EXHAUSTED"), /tomorrow/); assert.match(errorText("PROVIDER_UNAVAILABLE"), /Nothing was sent or charged/); assert.match(errorText(undefined, 401), /Sign in/); assert.match(errorText("???"), /try again/);
});
const sse = (s) => ({ ok: true, headers: { get: () => "text/event-stream" }, body: { getReader() { let done = false; return { read: async () => (done ? { done: true } : ((done = true), { done: false, value: new TextEncoder().encode(s) })) }; } } });
test("streamMessage delivers events in order and sends auth headers + JSON body", async () => {
  let seen; const got = [];
  await streamMessage({ apiBase: "http://x", headers: { Authorization: "Bearer t" }, code: "SPC-1", text: "hello", onEvent: (e) => got.push(e.name), fetchImpl: async (u, o) => { seen = { u, o }; return sse('event: meta\ndata: {}\n\nevent: delta\ndata: {"text":"a"}\n\nevent: done\ndata: {}\n\n'); } });
  assert.deepEqual(got, ["meta", "delta", "done"]); assert.equal(seen.u, "http://x/api/v8/spark/conversations/SPC-1/messages"); assert.equal(seen.o.headers.Authorization, "Bearer t"); assert.deepEqual(JSON.parse(seen.o.body), { text: "hello", stream: true });
});
test("non-stream error responses reject with the server code", async () => {
  await assert.rejects(streamMessage({ apiBase: "", code: "SPC-1", text: "x", onEvent() {}, fetchImpl: async () => ({ ok: false, status: 429, headers: { get: () => "application/json" }, json: async () => ({ code: "QUOTA_EXHAUSTED", message: "m" }) }) }), (e) => e.code === "QUOTA_EXHAUSTED" && e.status === 429);
});
