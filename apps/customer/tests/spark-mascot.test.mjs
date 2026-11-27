import test from "node:test";
import assert from "node:assert/strict";
import {
  isCurrent, openSparkDestination, recognitionFailure, recognitionTranscript,
  sparkIntent, SPARK_DESTINATIONS,
} from "../src/v8/zen/spark/sparkMascotLogic.mjs";

test("plaza needs clarification and there are no local place or weather results", () => {
  assert.deepEqual(sparkIntent("Hey, I want a plaza"), {
    kind: "clarify", text: "Did you mean a shopping plaza, pizza, or another place?",
  });
  for (const input of ["Shopping plaza", "Find a place near me", "Weather in Hyderabad"]) {
    assert.equal(sparkIntent(input).kind, "unavailable");
  }
  assert.deepEqual(sparkIntent("Pizza"), { kind: "route", key: "shop" });
  assert.deepEqual(sparkIntent("Please explain photosynthesis"), { kind: "chat" });
});

test("Spark intent delegates only to known owning modules", () => {
  for (const [text, key] of [
    ["Play a song", "connect"], ["Find trending videos", "connect"], ["Read India news", "connect"],
    ["Buy a product", "shop"], ["I need a taxi", "ride"], ["Find a job", "work"],
    ["Find a class", "learn"], ["Mandi crop prices", "kisan"],
  ]) {
    assert.deepEqual(sparkIntent(text), { kind: "route", key }, text);
  }
});

test("owner handoff uses approved routes and shares query only with Shop search", async () => {
  const calls = [];
  const ctx = { user: {}, openArea: (...args) => calls.push(args), openZen: (...args) => calls.push(args) };
  for (const key of ["connect", "shop", "ride", "work", "learn", "kisan"]) {
    await openSparkDestination(ctx, SPARK_DESTINATIONS[key], "sample query");
  }
  assert.deepEqual(calls, [
    ["connect", "home"], ["shop", "SH02", { q: "sample query" }], ["move", "M01", {}],
    ["work", "W01", {}], ["learn", "L01", {}], ["roles", "K01", {}],
  ]);
  await openSparkDestination({ ...ctx, user: null, requireLogin: () => calls.push("login") }, SPARK_DESTINATIONS.kisan, "");
  assert.equal(calls.at(-1), "login");
});

test("stale caller snapshot cannot be rescued by a live getter", () => {
  const base = { user: {}, isLiveInstance: () => true, isCurrentBoundary: () => true };
  const origin = { ...base, sessionBoundary: "B", authEpoch: 2, callerOrigin: { boundary: "A", epoch: 1 } };
  assert.equal(isCurrent(origin, origin), false);
  const updated = { ...origin, callerOrigin: { boundary: "B", epoch: 2 } };
  assert.equal(isCurrent(updated, updated), true);
  assert.equal(isCurrent({ ...updated, isLiveInstance: () => false }, updated), false);
  assert.equal(isCurrent({ get sessionBoundary() { throw new Error("revoked"); } }, updated), false);
});

test("transcripts keep recognized segments and bound length; permission errors offer typing", () => {
  assert.equal(recognitionTranscript([[{ transcript: " hello " }], [{ transcript: "world" }]]), "hello world");
  assert.equal(recognitionTranscript([[{ transcript: "x".repeat(2500) }]]).length, 2000);
  assert.equal(recognitionTranscript(null), "");
  assert.equal(recognitionFailure("not-allowed").phase, "denied");
  assert.match(recognitionFailure("service-not-allowed").caption, /type/);
  assert.equal(recognitionFailure("audio-capture").phase, "error");
});
