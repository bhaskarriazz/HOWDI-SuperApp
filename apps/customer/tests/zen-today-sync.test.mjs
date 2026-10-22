import test from "node:test";
import assert from "node:assert/strict";
import { fromServer, viewOf, seedOf, bodyFor, failKind, TOPICS } from "../src/v8/zen/home/todaySync.mjs";
const dev = { todayPaused: true, personalised: false, neverTopics: ["grow", "bogus", "grow"], other: 1 };
const okSaved = { status: "ok", saved: true, prefs: { paused: false, personalised: true, hidden_topics: ["earn"], moments: [] } };
test("fromServer validates shape and drops unknown topics", () => {
  assert.equal(fromServer(null), null); assert.equal(fromServer({ prefs: { paused: "x" } }), null);
  const m = fromServer({ saved: true, prefs: { paused: true, personalised: false, hidden_topics: ["earn", "zzz"] } });
  assert.deepEqual(m, { saved: true, prefs: { paused: true, personalised: false, hidden_topics: ["earn"], moments: [] } });
  assert.equal(fromServer({ saved: false, prefs: { paused: false, personalised: true, hidden_topics: [] } }).saved, false);
});
test("account row is authoritative once saved; device state is used before that (and when unavailable)", () => {
  assert.deepEqual(viewOf(dev, okSaved), { ...dev, todayPaused: false, personalised: true, neverTopics: ["earn"], moments: {} });
  assert.equal(viewOf(dev, { status: "ok", saved: false, prefs: okSaved.prefs }), dev);
  for (const s of ["device", "loading", "off", "down"]) assert.equal(viewOf(dev, { status: s }), dev);
});
test("first change seeds from the device (valid topics only); later changes send only the operation", () => {
  assert.deepEqual(seedOf(dev), { paused: true, personalised: false, hidden_topics: ["grow"], moments: [] });
  assert.deepEqual(bodyFor({ hide_topic: "earn" }, dev, { status: "ok", saved: false }), { hide_topic: "earn", seed: { paused: true, personalised: false, hidden_topics: ["grow"], moments: [] } });
  assert.deepEqual(bodyFor({ paused: false }, dev, okSaved), { paused: false });
});
test("failure kinds: feature off is quiet, other failures are reported", () => {
  assert.equal(failKind({ status: 404 }), "off"); assert.equal(failKind({ code: "TODAY_PREFS_DISABLED" }), "off");
  assert.equal(failKind({ status: 503 }), "down"); assert.equal(failKind(new TypeError("x")), "down");
  assert.equal(TOPICS.length, 10);
});
import { momentAction, consentOp } from "../src/v8/zen/home/todaySync.mjs";
const acct = (moments, saved = true) => ({ status: "ok", saved, prefs: { paused: false, personalised: true, hidden_topics: [], moments } });
test("moments: account row authoritative; a device-only baby stays on this device", () => {
  const d = { moments: { exam: true, baby: true }, neverTopics: [] };
  assert.deepEqual(viewOf(d, acct(["travel"])).moments, { travel: true, baby: true });
  assert.deepEqual(viewOf({ moments: { exam: true } }, acct(["travel"])).moments, { travel: true });
  assert.deepEqual(viewOf(d, { status: "device" }).moments, { exam: true, baby: true });
});
test("seeds never include baby; other device moments are seeded", () => {
  assert.deepEqual(seedOf({ moments: { exam: true, baby: true, shop: true, junk: true } }).moments, ["exam", "shop"]);
  assert.deepEqual(bodyFor({ enable_moment: "travel" }, { moments: { baby: true } }, { status: "ok", saved: false }).seed.moments, []);
  assert.deepEqual(bodyFor(consentOp, { moments: { baby: true, exam: true } }, { status: "ok", saved: false }), { enable_moment: "baby", consent_moments: ["baby"], seed: { paused: false, personalised: true, hidden_topics: [], moments: ["exam"] } });
});
test("momentAction: baby asks first; refusal path is local; others sync; offline is local", () => {
  const view = (m) => ({ moments: m });
  assert.deepEqual(momentAction("baby", view({}), acct([])), { ask: true });
  assert.deepEqual(momentAction("baby", view({}), acct([], false)), { ask: true });
  assert.deepEqual(momentAction("exam", view({}), acct([])), { account: true, op: { enable_moment: "exam" } });
  assert.deepEqual(momentAction("baby", view({ baby: true }), acct(["baby"])), { account: true, op: { disable_moment: "baby" }, clearDevice: true });
  assert.deepEqual(momentAction("baby", view({ baby: true }), acct([])), { local: false });
  assert.deepEqual(momentAction("exam", view({ exam: true }), acct([], false)), { account: true, op: { disable_moment: "exam" } });
  for (const s of ["device", "loading", "off", "down"]) { assert.deepEqual(momentAction("baby", view({}), { status: s }), { local: true }); assert.deepEqual(momentAction("exam", view({ exam: true }), { status: s }), { local: false }); }
});
