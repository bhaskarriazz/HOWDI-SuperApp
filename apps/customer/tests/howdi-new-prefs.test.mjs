import test from "node:test";
import assert from "node:assert/strict";

// Minimal browser stand-ins (the module guards storage and the DOM, so it must also work without them).
const mem = new Map();
globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } } };
const attrs = new Map();
globalThis.document = { documentElement: { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k) } };

const P = await import("../src/howdiNewPrefs.js");

test("defaults load when nothing is stored", () => {
  mem.clear();
  const p = P.loadPrefs();
  assert.equal(p.notif.push, true);
  assert.equal(p.data.photoQ, "standard");
  assert.deepEqual(p.auto.videos, [true, false, false]);
  assert.equal(p.personalised, true);
});

test("corrupt JSON and wrong types fall back to defaults", () => {
  mem.set(P.PREFS_KEY, "{not json");
  assert.equal(P.loadPrefs().data.saver, false);
  mem.set(P.PREFS_KEY, JSON.stringify({ data: { saver: "yes", photoQ: 5 }, auto: { photos: [1, 2] }, firstSale: "x", moments: { exam: true, grief: true } }));
  const p = P.loadPrefs();
  assert.equal(p.data.saver, false);
  assert.equal(p.data.photoQ, "standard");
  assert.deepEqual(p.auto.photos, [true, true, false]);
  assert.deepEqual(p.firstSale, [false, false, false, false]);
  assert.deepEqual(p.moments, { exam: true }, "unknown/sensitive moments are dropped");
});

test("setPref merges a section and persists", () => {
  mem.clear();
  P.setPref("data", { saver: true });
  assert.equal(P.loadPrefs().data.saver, true);
  assert.equal(P.loadPrefs().data.lowCalls, true, "other keys kept");
  P.setPref("blocked", ["@a"]);
  assert.deepEqual(P.loadPrefs().blocked, ["@a"]);
});

test("accessibility prefs are reflected on <html>", () => {
  mem.clear(); attrs.clear();
  P.setPref("a11y", { bold: true, colourblind: true });
  assert.equal(attrs.get("data-z-bold"), "on");
  assert.equal(attrs.get("data-z-cb"), "on");
  assert.equal(attrs.has("data-z-large"), false);
  P.setPref("a11y", { bold: false });
  assert.equal(attrs.has("data-z-bold"), false);
});

test("right-to-left languages flip dir, others keep ltr", () => {
  mem.clear();
  P.setPref("lang", { read: "ar" });
  assert.equal(attrs.get("dir"), "rtl");
  assert.equal(attrs.get("lang"), "ar");
  P.setPref("lang", { read: "hi" });
  assert.equal(attrs.get("dir"), "ltr");
  assert.equal(P.isRtl("ur"), true);
  assert.equal(P.isRtl("en"), false);
});

test("auto-download presets", () => {
  assert.deepEqual(P.AUTO_PRESETS.never.photos, [false, false, false]);
  assert.deepEqual(P.AUTO_PRESETS.wifi.videos, [true, false, false]);
  assert.deepEqual(P.AUTO_PRESETS.balanced, P.DEFAULTS.auto);
});

test("weekly activity records each day once and maps Monday to Sunday", () => {
  mem.clear();
  const wed = new Date(2026, 9, 14); // Wed 14 Oct 2026
  P.recordActiveDay(wed); P.recordActiveDay(wed);
  assert.equal(P.loadPrefs().activeDays.length, 1);
  const w = P.weekActivity(P.loadPrefs(), wed);
  assert.deepEqual(w, [false, false, true, false, false, false, false]);
});

test("moments never include sensitive life events", () => {
  const keys = P.MOMENTS.map((m) => m[0]).join(" ");
  assert.doesNotMatch(keys, /grief|illness|debt|loss|divorce/i);
});

test("today card: stable for a day, honest about why, respects pause and never-topics", () => {
  mem.clear();
  const d = new Date(2026, 9, 15);
  const base = P.loadPrefs();
  const a = P.todayCard(base, ["grow"], d), b = P.todayCard(base, ["grow"], d);
  assert.equal(a.key, b.key, "same day, same card");
  assert.equal(a.topic, "grow");
  assert.equal(a.general, false);
  assert.match(a.why, /Grow/);
  const generic = P.todayCard({ ...base, personalised: false }, ["grow"], d);
  assert.equal(generic.general, true);
  assert.equal(P.todayCard({ ...base, todayPaused: true }, [], d), null);
  const noGrow = P.todayCard({ ...base, neverTopics: ["grow"] }, ["grow"], d);
  assert.notEqual(noGrow.topic, "grow");
  const mom = P.todayCard({ ...base, moments: { festival: true } }, [], d);
  assert.equal(mom.topic, "festival");
  assert.match(mom.why, /turned on/);
});

test("works with storage unavailable", () => {
  const keep = globalThis.window;
  globalThis.window = { get localStorage() { throw new Error("blocked"); } };
  assert.equal(P.loadPrefs().notif.push, true);
  assert.doesNotThrow(() => P.savePrefs(P.DEFAULTS));
  globalThis.window = keep;
});
