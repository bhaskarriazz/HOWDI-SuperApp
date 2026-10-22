import test from "node:test";
import assert from "node:assert/strict";
import { fromServer, viewOf, seedOf, bodyFor, failKind, TOPICS } from "../src/v8/zen/home/todaySync.mjs";
const dev = { todayPaused: true, personalised: false, neverTopics: ["grow", "bogus", "grow"], other: 1 };
const okSaved = { status: "ok", saved: true, prefs: { paused: false, personalised: true, hidden_topics: ["earn"] } };
test("fromServer validates shape and drops unknown topics", () => {
  assert.equal(fromServer(null), null); assert.equal(fromServer({ prefs: { paused: "x" } }), null);
  const m = fromServer({ saved: true, prefs: { paused: true, personalised: false, hidden_topics: ["earn", "zzz"] } });
  assert.deepEqual(m, { saved: true, prefs: { paused: true, personalised: false, hidden_topics: ["earn"] } });
  assert.equal(fromServer({ saved: false, prefs: { paused: false, personalised: true, hidden_topics: [] } }).saved, false);
});
test("account row is authoritative once saved; device state is used before that (and when unavailable)", () => {
  assert.deepEqual(viewOf(dev, okSaved), { ...dev, todayPaused: false, personalised: true, neverTopics: ["earn"] });
  assert.equal(viewOf(dev, { status: "ok", saved: false, prefs: okSaved.prefs }), dev);
  for (const s of ["device", "loading", "off", "down"]) assert.equal(viewOf(dev, { status: s }), dev);
});
test("first change seeds from the device (valid topics only); later changes send only the operation", () => {
  assert.deepEqual(seedOf(dev), { paused: true, personalised: false, hidden_topics: ["grow"] });
  assert.deepEqual(bodyFor({ hide_topic: "earn" }, dev, { status: "ok", saved: false }), { hide_topic: "earn", seed: { paused: true, personalised: false, hidden_topics: ["grow"] } });
  assert.deepEqual(bodyFor({ paused: false }, dev, okSaved), { paused: false });
});
test("failure kinds: feature off is quiet, other failures are reported", () => {
  assert.equal(failKind({ status: 404 }), "off"); assert.equal(failKind({ code: "TODAY_PREFS_DISABLED" }), "off");
  assert.equal(failKind({ status: 503 }), "down"); assert.equal(failKind(new TypeError("x")), "down");
  assert.equal(TOPICS.length, 10);
});
