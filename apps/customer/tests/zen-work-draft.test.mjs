// WRK-DRAFT-001 draft store (policy-enforced): sessionStorage only, 30-minute expiry, per-worker, allow-listed fields only, legacy v1 purge.
// WRK-DRAFT-002 account isolation: a draft owned by one account is never returned to another and is removed on that attempt; a guest
// draft restores for whoever signs in next, then becomes that account's. Owner is an opaque hash — never a raw email/phone/handle.
//   node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";
const mem = new Map(); globalThis.sessionStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { saveDraft, loadDraft, clearDraft, ownerKey, DRAFT_KEY, DRAFT_TTL_MS, DRAFT_FIELDS } = await import("../src/v8/zen/work/bookDraft.mjs");
const LEGACY_KEY = "howdi.work.bookdraft.v1";
// Private values that must never be persisted or restored (founder policy 2026-11-08).
const PRIVATE_FIELDS = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = { service: "Plumber", slot: "Tomorrow 10:00", area: "Koramangala", address: "12 Lane", landmark: "Near temple", pincode: "560034", summary: "tap leaking", problem: "tap leaking", lat: 12.9352, lng: 77.6245, accuracyM: 40, key: "SECRET", token: "x" };
const A = ownerKey({ public_username: "asha_a" });
const B = ownerKey({ public_username: "bilal_b" });

// ---- WRK-DRAFT-001 policy (preserved under the new {account, now} signature) ---------------------------------------------------
test("save/load round trip for the same worker only; restores service, slot and general area", () => {
  clearDraft();
  assert.ok(saveDraft("HW-1", FULL, { now: 1000 }));
  const d = loadDraft("HW-1", { now: 2000 });
  assert.equal(d.service, "Plumber"); assert.equal(d.slot, "Tomorrow 10:00"); assert.equal(d.area, "Koramangala");
  assert.equal(d.address, undefined); assert.equal(d.summary, undefined); assert.equal(d.key, undefined); assert.equal(d.token, undefined);
  assert.equal(loadDraft("HW-2", { now: 2000 }), null);
  assert.equal(loadDraft(undefined, { now: 2000 }).ref, "HW-1");
});

test("restored draft has exactly the allow-listed keys (no owner) and stored JSON holds no private value", () => {
  clearDraft(); saveDraft("HW-1", FULL, { now: 1000 });
  const d = loadDraft("HW-1", { now: 1500 });
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  assert.equal(d.owner, undefined, "the owner token is internal and must never be returned to the UI");
  assert.deepEqual([...DRAFT_FIELDS], ["service", "slot", "area"]);
  const stored = mem.get(DRAFT_KEY);
  for (const p of PRIVATE_FIELDS) assert.equal(stored.includes(`"${p}"`), false, `stored draft must not contain field ${p}`);
  for (const v of ["12 Lane", "Near temple", "560034", "tap leaking", "12.9352", "77.6245", "SECRET"]) assert.equal(stored.includes(v), false, `stored draft must not contain value ${v}`);
});

test("expires after 30 minutes and is removed", () => { clearDraft(); saveDraft("HW-1", { area: "a" }, { now: 1000 }); assert.equal(loadDraft("HW-1", { now: 1000 + DRAFT_TTL_MS + 1 }), null); assert.equal(mem.has(DRAFT_KEY), false); });

test("clear removes it; corrupt data is dropped", () => { saveDraft("HW-1", { area: "a" }, { now: 5 }); clearDraft(); assert.equal(loadDraft("HW-1", { now: 6 }), null); mem.set(DRAFT_KEY, "{bad"); assert.equal(loadDraft("HW-1"), null); assert.equal(mem.has(DRAFT_KEY), false); });

test("long allow-listed values are capped at 600 characters; long private values are not stored", () => {
  clearDraft(); saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, { now: 1 });
  const d = loadDraft("HW-1", { now: 2 });
  assert.equal(d.area.length, 600); assert.equal(d.address, undefined);
  assert.equal(mem.get(DRAFT_KEY).includes("y".repeat(20)), false);
});

test("legacy v1 draft (may hold a private address) is purged on load, save and clear", () => {
  clearDraft();
  mem.set(LEGACY_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", { now: 1500 }), null); assert.equal(mem.has(LEGACY_KEY), false);
  mem.set(LEGACY_KEY, "{}"); assert.ok(saveDraft("HW-1", FULL, { now: 1500 })); assert.equal(mem.has(LEGACY_KEY), false);
  mem.set(LEGACY_KEY, "{}"); clearDraft(); assert.equal(mem.has(LEGACY_KEY), false);
});

// ---- WRK-DRAFT-002 account isolation ------------------------------------------------------------------------------------------
test("ownerKey: a guest has none, a signed-in account has a stable one, two accounts differ", () => {
  // only a genuine guest (null/undefined) has no owner; any signed-in user object gets an isolated token, even a sparse one
  assert.equal(ownerKey(null), ""); assert.equal(ownerKey(undefined), ""); assert.equal(ownerKey("x"), "");
  assert.notEqual(ownerKey({}), ""); assert.equal(ownerKey({}), ownerKey({ public_username: "" }), "a field-less signed-in user is isolated from guests");
  assert.equal(ownerKey({ public_username: "asha_a" }), ownerKey({ public_username: "ASHA_A" }), "case-insensitive and stable");
  assert.notEqual(A, B);
  // falls back through the fields the server actually sends (no internal id, new accounts have no handle)
  assert.notEqual(ownerKey({ phone: "9000000033" }), ownerKey({ phone: "9000000044" }));
  assert.ok(A.length <= 10 && A.startsWith("o"), "token is short and opaque");
});

test("the owner token is an opaque hash: no raw email, phone or handle is ever written to storage", () => {
  clearDraft();
  const acct = ownerKey({ email: "asha@example.com", phone: "9000000011" });
  assert.equal(acct.includes("asha@example.com"), false); assert.equal(acct.includes("9000000011"), false);
  saveDraft("HW-1", { area: "a" }, { account: acct, now: 1000 });
  const stored = mem.get(DRAFT_KEY);
  assert.equal(stored.includes("asha@example.com"), false); assert.equal(stored.includes("9000000011"), false);
  assert.ok(stored.includes(acct), "only the hashed token is stored");
});

test("a signed-in draft restores only for its own account; another account gets nothing and it is removed", () => {
  clearDraft();
  saveDraft("HW-1", { service: "Plumber", area: "Koramangala" }, { account: A, now: 1000 });
  // the owning account restores it
  assert.equal(loadDraft("HW-1", { account: A, now: 2000 }).service, "Plumber");
  // a different account sees nothing, and the draft is removed from the device
  clearDraft(); saveDraft("HW-1", { service: "Plumber", area: "Koramangala" }, { account: A, now: 1000 });
  assert.equal(loadDraft("HW-1", { account: B, now: 2000 }), null);
  assert.equal(mem.has(DRAFT_KEY), false, "another account reading an owned draft removes it");
  // a guest viewer also cannot read an owned draft, and it is removed
  saveDraft("HW-1", { area: "a" }, { account: A, now: 1000 });
  assert.equal(loadDraft("HW-1", { account: "", now: 2000 }), null);
  assert.equal(mem.has(DRAFT_KEY), false);
});

test("guest-to-login: a guest draft restores for whoever signs in, then becomes that account's", () => {
  clearDraft();
  // guest prepares the request (account "")
  saveDraft("HW-1", { service: "Plumber", area: "Koramangala" }, { account: "", now: 1000 });
  // account A signs in and resumes it (ref-less resume, as ZenWorkBook does)
  const resumed = loadDraft(undefined, { account: A, now: 2000 });
  assert.equal(resumed.ref, "HW-1"); assert.equal(resumed.service, "Plumber");
  // it is now A's: a second account B signing in on the same tab cannot inherit it, and it is removed
  assert.equal(loadDraft(undefined, { account: B, now: 2100 }), null);
  assert.equal(mem.has(DRAFT_KEY), false);
});

test("a guest draft read by another guest stays a guest draft (not stamped) and is still restorable", () => {
  clearDraft();
  saveDraft("HW-1", { area: "a" }, { account: "", now: 1000 });
  assert.equal(loadDraft("HW-1", { account: "", now: 1100 }).area, "a");
  // still guest-owned, so a signed-in account can still claim it
  assert.equal(loadDraft(undefined, { account: A, now: 1200 }).ref, "HW-1");
});

test("a draft for one worker is not restored into another worker's sheet, and stays for the same account", () => {
  clearDraft();
  saveDraft("HW-1", { area: "a" }, { account: A, now: 1000 });
  assert.equal(loadDraft("HW-2", { account: A, now: 1100 }), null, "different worker: not restored");
  assert.equal(mem.has(DRAFT_KEY), true, "...and not removed for the same account");
  assert.equal(loadDraft("HW-1", { account: A, now: 1200 }).area, "a");
});
