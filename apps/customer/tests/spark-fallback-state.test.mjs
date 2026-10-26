import test from "node:test";
import assert from "node:assert/strict";
import { classifySparkPrompt, createRetryHandler, failureCopy } from "../src/v8/zen/spark/sparkFallbackState.mjs";

test("failure copy covers provider, limit, interrupted, cancelled, and partial states", () => {
  for (const kind of ["provider_unavailable", "provider_failure", "rate_limited", "interrupted", "cancelled", "partial"]) {
    const copy = failureCopy(kind);
    assert.ok(copy.title);
    assert.match(copy.message, /prompt/i);
  }
  assert.equal(failureCopy("unknown"), failureCopy("provider_failure"));
});

test("authentication, permission and quota failures are clearly blocked without success language", () => {
  for (const kind of ["auth_required", "permission_denied", "quota_exhausted"]) {
    const copy = failureCopy(kind);
    assert.ok(copy.title);
    assert.match(copy.message, /prompt/i);
    assert.doesNotMatch(`${copy.title} ${copy.message}`, /completed|successful|answered/i);
  }
});

test("only explicit product-search prompts use the authenticated Shop search API", () => {
  assert.deepEqual(classifySparkPrompt("Find products crochet yarn"), { kind: "product_search", query: "crochet yarn" });
  assert.deepEqual(classifySparkPrompt("shop for a birthday gift"), { kind: "product_search", query: "a birthday gift" });
  assert.deepEqual(classifySparkPrompt("Plan a birthday"), { kind: "assistant_unavailable" });
  assert.deepEqual(classifySparkPrompt("Explain this bill"), { kind: "assistant_unavailable" });
  assert.deepEqual(classifySparkPrompt("  "), { kind: "invalid" });
  assert.deepEqual(classifySparkPrompt("x".repeat(2001)), { kind: "invalid" });
});

test("retry is disabled when not eligible and does not invoke the callback", async () => {
  let calls = 0;
  const retry = createRetryHandler({ allowed: false, onRetry: async () => { calls += 1; } });
  assert.equal(await retry(), false);
  assert.equal(calls, 0);
});

test("repeated retry activation is blocked while a new request is pending", async () => {
  let release;
  let calls = 0;
  const pending = [];
  const retry = createRetryHandler({
    allowed: true,
    onRetry: () => { calls += 1; return new Promise((resolve) => { release = resolve; }); },
    onPendingChange: (value) => pending.push(value),
  });

  const first = retry();
  assert.equal(await retry(), false);
  assert.equal(calls, 1);
  assert.deepEqual(pending, [true]);
  release();
  assert.equal(await first, true);
  assert.deepEqual(pending, [true, false]);
});

test("retry reports completion after callback failure and releases the pending lock", async () => {
  const states = [];
  const retry = createRetryHandler({ allowed: true, onRetry: async () => { throw new Error("network"); }, onPendingChange: (v) => states.push(v) });
  await assert.rejects(retry(), /network/);
  assert.deepEqual(states, [true, false]);
});
