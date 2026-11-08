// MAPPLS-FE-01 — location logic, mock provider (no network) and draft allow-list. Run: node --test apps/customer/tests/zen-location.logic.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const L = await import("../src/v8/zen/work/locationLogic.mjs");
const M = await import("../src/v8/zen/work/mockLocationProvider.mjs");
const D = await import("../src/v8/zen/work/bookDraft.mjs");

// ---- state machine
test("ask moves to requesting; a result is accepted only while requesting", () => {
  let s = L.reduce(L.STATES.IDLE, { type: L.EVENTS.ASK });
  assert.equal(s, L.STATES.REQUESTING);
  assert.equal(L.reduce(s, { type: L.EVENTS.RESULT, status: "granted" }), L.STATES.GRANTED);
  assert.equal(L.reduce(L.STATES.IDLE, { type: L.EVENTS.RESULT, status: "granted" }), L.STATES.IDLE, "stray result ignored");
});
test("denied, unavailable and timeout results map to their own states; unknown status becomes unavailable", () => {
  const req = L.STATES.REQUESTING;
  assert.equal(L.reduce(req, { type: L.EVENTS.RESULT, status: "denied" }), L.STATES.DENIED);
  assert.equal(L.reduce(req, { type: L.EVENTS.RESULT, status: "unavailable" }), L.STATES.UNAVAILABLE);
  assert.equal(L.reduce(req, { type: L.EVENTS.RESULT, status: "timeout" }), L.STATES.TIMEOUT);
  assert.equal(L.reduce(req, { type: L.EVENTS.RESULT, status: "weird" }), L.STATES.UNAVAILABLE);
});
test("manual and reset transitions", () => {
  assert.equal(L.reduce(L.STATES.DENIED, { type: L.EVENTS.MANUAL }), L.STATES.MANUAL);
  assert.equal(L.reduce(L.STATES.GRANTED, { type: L.EVENTS.RESET }), L.STATES.IDLE);
});

// ---- accuracy
test("accuracy above 150 m or unknown is approximate; within 150 m is not", () => {
  assert.equal(L.isApproximate(40), false);
  assert.equal(L.isApproximate(150), false);
  assert.equal(L.isApproximate(151), true);
  assert.equal(L.isApproximate(undefined), true);
  assert.equal(L.isApproximate(NaN), true);
});

// ---- area rules
test("area: 3 to 80 characters, no phone number", () => {
  assert.equal(L.validateArea("ab").ok, false);
  assert.equal(L.validateArea("  Sample Nagar  ").value, "Sample Nagar");
  assert.equal(L.validateArea("x".repeat(81)).ok, false);
  assert.equal(L.validateArea("call 9876543210 now").ok, false);
});
test("resolvedArea returns only areaText and source", () => {
  const out = L.resolvedArea("Sample Nagar, Sample City", "manual");
  assert.deepEqual(Object.keys(out).sort(), ["areaText", "source"]);
  assert.equal(out.source, "manual");
  assert.equal(L.resolvedArea("", "mock"), null);
});

// ---- mock provider: labelled, no network, no coordinates
test("mock provider never calls fetch or any network API", async () => {
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { calls++; throw new Error("network must not be used"); };
  try {
    for (const sc of M.SCENARIOS) await M.simulateLocation(sc);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = realFetch; }
});
test("mock outcomes cover all four states and never contain an address or coordinates", async () => {
  for (const sc of M.SCENARIOS) {
    const r = await M.simulateLocation(sc);
    assert.equal(r.status, sc === "granted" ? "granted" : sc);
    assert.equal(r.mock, true);
    for (const k of ["lat", "lng", "latitude", "longitude", "address", "pincode", "landmark"]) assert.equal(k in r, false, `${sc} must not carry ${k}`);
  }
  assert.match(M.MOCK_LABEL, /MOCK/);
  for (const a of M.MOCK_AREAS) assert.match(a.label, /mock/);
});

// ---- draft allow-list (policy: service, booking time and general area only)
test("draft stores only service, slot and area, even when given private fields", () => {
  mem.clear();
  const ok = D.saveDraft("HW-1", {
    service: "SVC-PLUMB", slot: "2026-11-09T04:30:00.000Z", area: "Sample Nagar, Sample City",
    address: "12-3-45 Sample Lane", landmark: "near Sample Bus Stand", pincode: "506001",
    summary: "tap is leaking", lat: 17.1, lng: 79.6, accuracyM: 30,
  }, 1000);
  assert.equal(ok, true);
  const raw = JSON.parse(mem.get(D.DRAFT_KEY));
  for (const k of ["address", "landmark", "pincode", "summary", "lat", "lng", "accuracyM"]) assert.equal(k in raw, false, `${k} must not be persisted`);
  const d = D.loadDraft("HW-1", 2000);
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  assert.equal(d.area, "Sample Nagar, Sample City");
});
test("draft expires after 30 minutes and is removed", () => {
  mem.clear();
  D.saveDraft("HW-1", { area: "Sample Nagar" }, 1000);
  assert.equal(D.loadDraft("HW-1", 1000 + D.DRAFT_TTL_MS + 1), null);
  assert.equal(mem.has(D.DRAFT_KEY), false);
});
test("draft is bound to its worker and clear removes it", () => {
  mem.clear();
  D.saveDraft("HW-1", { area: "Sample Nagar" }, 1);
  assert.equal(D.loadDraft("HW-2", 2), null);
  D.clearDraft();
  assert.equal(D.loadDraft("HW-1", 3), null);
});
test("legacy v1 draft (may hold a private address) is purged on any draft access", () => {
  mem.clear();
  mem.set("howdi.work.bookdraft.v1", JSON.stringify({ ref: "HW-1", ts: 1, address: "12-3-45 Sample Lane", landmark: "x" }));
  assert.equal(D.loadDraft("HW-1", 2), null);
  assert.equal(mem.has("howdi.work.bookdraft.v1"), false);
});
test("corrupt stored data is dropped and not returned", () => {
  mem.clear();
  mem.set(D.DRAFT_KEY, "{bad");
  assert.equal(D.loadDraft("HW-1", 1), null);
  assert.equal(mem.has(D.DRAFT_KEY), false);
});
test("long area is capped at 600 characters", () => {
  mem.clear();
  D.saveDraft("HW-1", { area: "a".repeat(5000) }, 1);
  assert.equal(D.loadDraft("HW-1", 2).area.length, 600);
});
test("the idempotency key is never stored in the draft", () => {
  mem.clear();
  D.saveDraft("HW-1", { area: "Sample Nagar", key: "zw-SECRET-KEY-VALUE" }, 1);
  assert.equal(mem.get(D.DRAFT_KEY).includes("SECRET"), false);
});
