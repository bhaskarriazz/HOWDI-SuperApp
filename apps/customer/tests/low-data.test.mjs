// E05 low-data utility (lowData.js). Pure; no browser, no network.
import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, normalizePrefs } from "../src/howdiNewPrefs.js";
import { isDataSaverOn, lowDataState, mediaHints, pickImageSrc, shouldDefer } from "../src/lowData.js";

const on = { data: { saver: true, lowCalls: true, photoQ: "low", videoQ: "low" } };
const off = { data: { saver: false } };

test("missing / malformed preferences behave as Data Saver OFF", () => {
  for (const p of [null, 0, "x", [], {}, { data: null }, { data: [] }, { data: { saver: "true" } }, { data: { saver: 1 } }]) {
    assert.equal(isDataSaverOn(p), false, JSON.stringify(p));
    assert.equal(shouldDefer("video", p), false);
  }
  assert.equal(isDataSaverOn(), false, "no argument and no storage (node) => off, no throw");
  assert.equal(isDataSaverOn(DEFAULTS), false, "shipped defaults are off");
});

test("enabled: videos never autoplay, preload none, tap label; images lazy", () => {
  assert.equal(isDataSaverOn(on), true);
  const v = mediaHints("video", on, { src: "/m/a.mp4", poster: "/m/a.jpg" });
  assert.equal(v.deferred, true); assert.equal(v.autoPlay, false); assert.equal(v.preload, "none"); assert.equal(v.poster, "/m/a.jpg"); assert.equal(v.loadLabel, "Play");
  const i = mediaHints("image", on, { src: "/m/a.jpg" });
  assert.equal(i.loading, "lazy"); assert.equal(i.decoding, "async"); assert.equal(i.src, "/m/a.jpg");
  assert.equal(lowDataState(on).autoplay, false);
});

test("disabled: no opinions, existing behaviour preserved", () => {
  for (const kind of ["video", "image"]) {
    const h = mediaHints(kind, off, { src: "/m/x", smallSrc: "/m/x-small", poster: "/m/p" });
    assert.equal(h.deferred, false); assert.equal(h.src, "/m/x", "original source kept");
    for (const k of ["autoPlay", "preload", "loading", "decoding", "poster", "loadLabel"]) assert.equal(k in h, false, `${kind} must not set ${k}`);
  }
  assert.equal(lowDataState(off).autoplay, true);
});

test("manual per-item override always loads", () => {
  assert.equal(shouldDefer("video", on, { userRequested: true }), false);
  const v = mediaHints("video", on, { src: "/m/a.mp4", userRequested: true });
  assert.equal(v.deferred, false); assert.equal(v.preload, "auto"); assert.equal(v.autoPlay, false, "tap loads; the screen decides whether to start");
  const i = mediaHints("image", on, { src: "/m/a.jpg", smallSrc: "/m/a-t.jpg", userRequested: true });
  assert.equal(i.src, "/m/a.jpg", "tapped image uses the full source"); assert.equal(i.deferred, false);
  assert.equal(pickImageSrc(on, { src: "/m/a.jpg", smallSrc: "/m/a-t.jpg", userRequested: true }), "/m/a.jpg");
  assert.equal(shouldDefer("video", on, { userRequested: "yes" }), true, "only a literal true counts as an override");
});

test("no invented image-size URLs: only a caller-supplied smallSrc is ever used", () => {
  const a = mediaHints("image", on, { src: "https://h.test/media/vibes/a.jpg" });
  assert.equal(a.src, "https://h.test/media/vibes/a.jpg"); assert.equal(a.usedSmallSource, false);
  assert.equal(pickImageSrc(on, { src: "/a.jpg" }), "/a.jpg");
  assert.equal(pickImageSrc(on, { src: "/a.jpg", smallSrc: "/a-thumb.jpg" }), "/a-thumb.jpg", "existing thumbnail field");
  assert.equal(pickImageSrc(off, { src: "/a.jpg", smallSrc: "/a-thumb.jpg" }), "/a.jpg", "saver off keeps original");
  for (const out of [a.src, pickImageSrc(on, { src: "/a.jpg" })]) assert.doesNotMatch(out, /[?&](w|width|size|q)=/, "no resize params added");
  assert.equal(pickImageSrc(on, {}), undefined);
});

test("unsupported media kinds are never deferred and never get hints", () => {
  for (const kind of ["audio", "doc", "", undefined, null, 5]) {
    assert.equal(shouldDefer(kind, on), false);
    const h = mediaHints(kind, on, { src: "/x" });
    assert.equal(h.supported, false); assert.equal(h.deferred, false); assert.equal(h.src, "/x");
    assert.equal("autoPlay" in h || "preload" in h || "loading" in h, false);
  }
});

test("call-quality preference is separate from the media decision", () => {
  const a = { data: { saver: false, lowCalls: true } }, b = { data: { saver: false, lowCalls: false } };
  assert.equal(isDataSaverOn(a), false); assert.equal(isDataSaverOn(b), false);
  assert.deepEqual(mediaHints("video", a, { src: "/v" }), mediaHints("video", b, { src: "/v" }));
  const c = { data: { saver: true, lowCalls: false } };
  assert.equal(isDataSaverOn(c), true, "media saving does not depend on lowCalls");
  assert.equal(lowDataState(a).callQuality, "low"); assert.equal(lowDataState(c).callQuality, "normal");
  assert.equal(lowDataState(a).enabled, false, "lowCalls alone does not enable Data Saver");
});

test("never mutates stored preferences", () => {
  const p = normalizePrefs({ data: { saver: true } }); Object.freeze(p.data); Object.freeze(p);
  const snap = JSON.stringify(p);
  isDataSaverOn(p); lowDataState(p); shouldDefer("video", p); mediaHints("video", p, { src: "/v" }); pickImageSrc(p, { src: "/i", smallSrc: "/t" });
  assert.equal(JSON.stringify(p), snap);
  const raw = { data: { saver: true } }; const rs = JSON.stringify(raw); isDataSaverOn(raw); assert.equal(JSON.stringify(raw), rs, "raw input untouched (not normalised in place)");
  assert.throws(() => { mediaHints("video", on, { src: "/v" }).autoPlay = true; }, TypeError, "returned hints are frozen");
});

test("reads only: module has no storage writes or network", async () => {
  const fs = await import("node:fs"); const src = fs.readFileSync(new URL("../src/lowData.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /setItem|savePrefs|setPref|fetch\(|XMLHttpRequest|document\.|navigator\./);
});
