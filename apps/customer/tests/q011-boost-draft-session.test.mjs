import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const spark = path.join(here, "../src/v8/zen/spark");
const { boostDraftScope, createBoostDraftStore } = await import(pathToFileURL(path.join(spark, "bridge/boostDraftStore.mjs")).href);

const ctx = (id, boundary, epoch) => ({ user: { id }, sessionBoundary: boundary, authEpoch: epoch });

test("Boost draft store isolates account changes and new login sessions in memory", () => {
  const store = createBoostDraftStore();
  const fresh = () => ({ caption: "", audience: [] });
  const a = boostDraftScope(ctx(101, "session-a", 1));
  const b = boostDraftScope(ctx(202, "session-b", 2));
  const aAgain = boostDraftScope(ctx(101, "session-a-returned", 3));

  store.update(a, { caption: "private draft for A" }, fresh);
  assert.equal(store.read(a, fresh).caption, "private draft for A");
  assert.equal(store.read(b, fresh).caption, "");
  assert.equal(store.read(aAgain, fresh).caption, "");
});

test("Boost draft reset starts clean and its scope contains no request or form contents", () => {
  const store = createBoostDraftStore();
  const scope = boostDraftScope(ctx(1, "boundary-secret", 8));
  const fresh = () => ({ place: "", days: 7 });
  store.update(scope, { place: "Warangal" }, fresh);
  assert.deepEqual(store.reset(scope, fresh), { place: "", days: 7 });
  assert.equal(scope.includes("Warangal"), false);
  assert.equal(store.read(scope, fresh).place, "");
});

test("Boost audience and duration review do not manufacture defaults or paid delivery", () => {
  const source = fs.readFileSync(path.join(spark, "BoostScreens.jsx"), "utf8");
  assert.match(source, /mode: null, locs: \[\]/);
  assert.match(source, /interests: \[\]/);
  assert.match(source, /Places and interests are entered by you/);
  assert.match(source, /Budget controls are disabled until an approved price and payment contract exist/);
  assert.match(source, /A duration preference does not schedule or launch a promotion/);
  assert.match(source, /Creative preview only — this isn't a live sponsored placement/);
  assert.doesNotMatch(source, /Charged only after you approve/);
  assert.doesNotMatch(source, /Warangal|Hanamkonda|Kazipet|Home décor|Handmade/);
});
