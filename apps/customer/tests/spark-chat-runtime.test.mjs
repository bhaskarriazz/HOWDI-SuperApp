import test from "node:test";
import assert from "node:assert/strict";
import { cancelSparkRequest, classifySparkPrompt, createSparkConversation, createSparkGatewayAdapter, makeSparkTitle, normalizeGatewayRequest, normalizeSparkFailure } from "../src/v8/zen/spark/sparkChatRuntime.mjs";

test("gateway adapter is unavailable without an injected transport and performs no network work", () => {
  assert.equal(createSparkGatewayAdapter(), null);
});

test("gateway adapter passes only validated conversation text and forwards session-independent stream hooks", async () => {
  let got;
  const adapter = createSparkGatewayAdapter({ sendTurn: async (request, options) => { got = { request, options }; return "answer"; } });
  const controller = new AbortController();
  const deltas = [];
  const response = await adapter.sendTurn({
    prompt: "Why is the sky blue?", conversationId: "local-7",
    history: [{ role: "user", content: "Earlier" }, { role: "system", content: "untrusted role" }, { role: "assistant", content: "Prior answer" }],
    userId: "must-not-forward", token: "must-not-forward",
  }, { signal: controller.signal, onDelta: (v) => deltas.push(v) });
  got.options.onDelta("stream chunk");
  assert.equal(response, "answer");
  assert.deepEqual(got.request, { prompt: "Why is the sky blue?", conversationId: "local-7", history: [{ role: "user", content: "Earlier" }, { role: "assistant", content: "Prior answer" }] });
  assert.equal(got.options.signal, controller.signal);
  assert.deepEqual(deltas, ["stream chunk"]);
  controller.abort(); got.options.onDelta("late chunk");
  assert.deepEqual(deltas, ["stream chunk"]);
});

test("request validation rejects empty/oversized prompts and caps history", () => {
  assert.throws(() => normalizeGatewayRequest({ prompt: "  " }), /empty or too long/);
  assert.throws(() => normalizeGatewayRequest({ prompt: "x".repeat(2001) }), /empty or too long/);
  const history = Array.from({ length: 45 }, (_, i) => ({ role: "user", content: String(i) }));
  assert.equal(normalizeGatewayRequest({ prompt: "ok", history }).history.length, 40);
});

test("Shop search is selected only by explicit product-search phrasing", () => {
  assert.deepEqual(classifySparkPrompt("Find products crochet yarn"), { kind: "product_search", query: "crochet yarn" });
  assert.deepEqual(classifySparkPrompt("shop for a birthday gift"), { kind: "product_search", query: "a birthday gift" });
  assert.deepEqual(classifySparkPrompt("Plan a birthday"), { kind: "assistant" });
  assert.deepEqual(classifySparkPrompt("Explain this bill"), { kind: "assistant" });
  assert.deepEqual(classifySparkPrompt("x".repeat(2001)), { kind: "invalid" });
});

test("auth, permission, rate limit, quota and provider failures map to safe states", () => {
  assert.deepEqual(normalizeSparkFailure({ status: 401 }), { kind: "auth_required", retryEligible: false });
  assert.deepEqual(normalizeSparkFailure({ status: 403 }), { kind: "permission_denied", retryEligible: false });
  assert.deepEqual(normalizeSparkFailure({ status: 429 }), { kind: "rate_limited", retryEligible: false });
  assert.deepEqual(normalizeSparkFailure({ code: "QUOTA_EXHAUSTED" }), { kind: "quota_exhausted", retryEligible: false });
  assert.deepEqual(normalizeSparkFailure({ status: 503 }), { kind: "provider_unavailable", retryEligible: true });
  assert.deepEqual(normalizeSparkFailure({ name: "AbortError" }), { kind: "cancelled", retryEligible: true });
});

test("cancel aborts client work and asks an injected transport to cancel without failing closed UI", async () => {
  const controller = new AbortController(); let cancels = 0;
  await cancelSparkRequest({ controller, adapter: { cancelTurn: async ({ conversationId }) => { assert.equal(conversationId, "local-c1"); cancels++; } }, conversationId: "local-c1" });
  assert.equal(controller.signal.aborted, true);
  assert.equal(cancels, 1);
  await cancelSparkRequest({ controller, adapter: { cancelTurn: async () => { throw new Error("unsupported"); } }, conversationId: "local-c1" });
});

test("aborting an in-flight mocked stream rejects the request and suppresses later deltas", async () => {
  const controller = new AbortController();
  let emit;
  const adapter = createSparkGatewayAdapter({ sendTurn: (_request, { signal, onDelta }) => {
    emit = onDelta;
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(Object.assign(new Error("cancelled"), { name: "AbortError" })), { once: true }));
  } });
  const chunks = [];
  const pending = adapter.sendTurn({ prompt: "Explain gravity", conversationId: "local-2" }, { signal: controller.signal, onDelta: (chunk) => chunks.push(chunk) });
  emit("partial");
  await cancelSparkRequest({ controller, adapter, conversationId: "local-2" });
  emit("after cancel");
  await assert.rejects(pending, { name: "AbortError" });
  assert.deepEqual(chunks, ["partial"]);
});

test("adapter preserves ordered stream deltas and resolves the completed turn", async () => {
  const adapter = createSparkGatewayAdapter({
    async sendTurn(_request, { onDelta }) {
      onDelta("First ");
      onDelta("second");
      onDelta(" chunk.");
      return { text: "First second chunk." };
    },
  });
  const deltas = [];
  const result = await adapter.sendTurn({ prompt: "Explain a rainbow" }, { onDelta: (chunk) => deltas.push(chunk) });
  assert.deepEqual(deltas, ["First ", "second", " chunk."]);
  assert.deepEqual(result, { text: "First second chunk." });
});

test("already-cancelled requests do not reach the injected transport", async () => {
  let calls = 0;
  const adapter = createSparkGatewayAdapter({ sendTurn: async () => { calls++; return "should not run"; } });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(adapter.sendTurn({ prompt: "Explain a rainbow" }, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(calls, 0);
});

test("unrecognized gateway failures stay explicit and retryable without claiming success", () => {
  assert.deepEqual(normalizeSparkFailure(new Error("offline")), { kind: "provider_failure", retryEligible: true });
  assert.deepEqual(normalizeSparkFailure({ status: 504 }), { kind: "provider_failure", retryEligible: true });
  assert.deepEqual(normalizeSparkFailure({ code: "RATE_LIMIT_EXCEEDED" }), { kind: "rate_limited", retryEligible: false });
});

test("session conversation metadata does not require or include HOWDI identity fields", () => {
  const conversation = createSparkConversation("local-1", "Science question", "student_doubt");
  assert.deepEqual(Object.keys(conversation).sort(), ["id", "messages", "mode", "title", "updatedAt"].sort());
  assert.equal(makeSparkTitle("  Explain   photosynthesis please "), "Explain photosynthesis please");
});
