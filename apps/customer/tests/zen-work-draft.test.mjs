// WRK-DRAFT-001 draft store (policy-enforced): sessionStorage only, 30-minute expiry, per-worker, allow-listed fields only, legacy v1 purge.  node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";
const mem = new Map(); globalThis.sessionStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { saveDraft, loadDraft, clearDraft, DRAFT_KEY, DRAFT_TTL_MS, DRAFT_FIELDS } = await import("../src/v8/zen/work/bookDraft.mjs");
const LEGACY_KEY = "howdi.work.bookdraft.v1";
// Private values that must never be persisted or restored (founder policy 2026-11-08).
const PRIVATE_FIELDS = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = { service: "Plumber", slot: "Tomorrow 10:00", area: "Koramangala", address: "12 Lane", landmark: "Near temple", pincode: "560034", summary: "tap leaking", problem: "tap leaking", lat: 12.9352, lng: 77.6245, accuracyM: 40, key: "SECRET", token: "x" };

test("save/load round trip for the same worker only; restores service, slot and general area", () => {
  clearDraft();
  assert.ok(saveDraft("HW-1", FULL, 1000));
  const d = loadDraft("HW-1", 2000);
  assert.equal(d.service, "Plumber"); assert.equal(d.slot, "Tomorrow 10:00"); assert.equal(d.area, "Koramangala");
  assert.equal(d.address, undefined); assert.equal(d.summary, undefined); assert.equal(d.key, undefined); assert.equal(d.token, undefined);
  assert.equal(loadDraft("HW-2", 2000), null);
  assert.equal(loadDraft(undefined, 2000).ref, "HW-1");
});

test("restored draft has exactly the allow-listed keys and stored JSON holds no private value", () => {
  clearDraft(); saveDraft("HW-1", FULL, 1000);
  const d = loadDraft("HW-1", 1500);
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  assert.deepEqual([...DRAFT_FIELDS], ["service", "slot", "area"]);
  const stored = mem.get(DRAFT_KEY);
  for (const p of PRIVATE_FIELDS) assert.equal(stored.includes(`"${p}"`), false, `stored draft must not contain field ${p}`);
  for (const v of ["12 Lane", "Near temple", "560034", "tap leaking", "12.9352", "77.6245", "SECRET"]) assert.equal(stored.includes(v), false, `stored draft must not contain value ${v}`);
});

test("expires after 30 minutes and is removed", () => { clearDraft(); saveDraft("HW-1", { area: "a" }, 1000); assert.equal(loadDraft("HW-1", 1000 + DRAFT_TTL_MS + 1), null); assert.equal(mem.has(DRAFT_KEY), false); });

test("clear removes it; corrupt data is dropped", () => { saveDraft("HW-1", { area: "a" }, 5); clearDraft(); assert.equal(loadDraft("HW-1", 6), null); mem.set(DRAFT_KEY, "{bad"); assert.equal(loadDraft("HW-1"), null); assert.equal(mem.has(DRAFT_KEY), false); });

test("long allow-listed values are capped at 600 characters; long private values are not stored", () => {
  clearDraft(); saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, 1);
  const d = loadDraft("HW-1", 2);
  assert.equal(d.area.length, 600); assert.equal(d.address, undefined);
  assert.equal(mem.get(DRAFT_KEY).includes("y".repeat(20)), false);
});

test("legacy v1 draft (may hold a private address) is purged on load, save and clear", () => {
  clearDraft();
  mem.set(LEGACY_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", 1500), null); assert.equal(mem.has(LEGACY_KEY), false);
  mem.set(LEGACY_KEY, "{}"); assert.ok(saveDraft("HW-1", FULL, 1500)); assert.equal(mem.has(LEGACY_KEY), false);
  mem.set(LEGACY_KEY, "{}"); clearDraft(); assert.equal(mem.has(LEGACY_KEY), false);
});
