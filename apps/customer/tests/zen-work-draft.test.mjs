// WRK-DRAFT-001 draft store (policy): sessionStorage only, 30-minute expiry, per-worker, allow-listed fields only, legacy v1 purge.
// WRK-DRAFT-002 account isolation (CW2 corrections 2026-11-10): ownership is bound to the app's existing session token
// (localStorage.howdiSessionToken), never to a hash of profile fields. No collisions, no shared sentinel, stable across ctx.user
// field-shape changes, and guest-to-login claiming fails closed when the ownership write fails.
//   node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";

// sessionStorage mock with optional write-failure injection (for the fail-closed claim case).
function makeSession() {
  const mem = new Map(); let throwOnKey = null;
  return {
    api: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { if (throwOnKey && k === throwOnKey) throw new Error("quota"); mem.set(k, String(v)); },
      removeItem: (k) => mem.delete(k),
    },
    mem, failWritesTo: (k) => { throwOnKey = k; }, allowWrites: () => { throwOnKey = null; },
  };
}
const sess = makeSession(); globalThis.sessionStorage = sess.api;
// localStorage mock holds the app's session token; setToken() simulates the signed-in account (or "" for a guest).
const local = new Map(); globalThis.localStorage = { getItem: (k) => (local.has(k) ? local.get(k) : null), setItem: (k, v) => local.set(k, String(v)), removeItem: (k) => local.delete(k) };
const TOKEN_KEY = "howdiSessionToken", OWNER_KEY = "howdi.work.bookdraft.owner", LEGACY_KEY = "howdi.work.bookdraft.v1";
const setToken = (t) => { if (t) local.set(TOKEN_KEY, t); else local.delete(TOKEN_KEY); };

const { saveDraft, loadDraft, clearDraft, DRAFT_KEY, DRAFT_TTL_MS, DRAFT_FIELDS } = await import("../src/v8/zen/work/bookDraft.mjs");
const PRIVATE_FIELDS = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = { service: "Plumber", slot: "Tomorrow 10:00", area: "Koramangala", address: "12 Lane", landmark: "Near temple", pincode: "560034", summary: "tap leaking", problem: "tap leaking", lat: 12.9352, lng: 77.6245, accuracyM: 40, key: "SECRET", token: "x" };
const reset = () => { sess.allowWrites(); setToken(""); clearDraft(); };

// ---- WRK-DRAFT-001 policy ------------------------------------------------------------------------------------------------------
test("save/load round trip for the same worker only; restores service, slot and general area", () => {
  reset();
  assert.ok(saveDraft("HW-1", FULL, { now: 1000 }));
  const d = loadDraft("HW-1", { now: 2000 });
  assert.equal(d.service, "Plumber"); assert.equal(d.slot, "Tomorrow 10:00"); assert.equal(d.area, "Koramangala");
  assert.equal(d.address, undefined); assert.equal(d.summary, undefined); assert.equal(d.key, undefined);
  assert.equal(loadDraft("HW-2", { now: 2000 }), null);
  assert.equal(loadDraft(undefined, { now: 2000 }).ref, "HW-1");
});

test("restored draft has exactly the allow-listed keys (no owner/token); stored blob holds no private value and no token", () => {
  reset(); setToken("token-A"); saveDraft("HW-1", FULL, { now: 1000 });
  const d = loadDraft("HW-1", { now: 1500 });
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  assert.equal(d.owner, undefined);
  assert.deepEqual([...DRAFT_FIELDS], ["service", "slot", "area"]);
  const blob = sess.mem.get(DRAFT_KEY);
  assert.equal(blob.includes("token-A"), false, "the session token must never be written into the draft blob");
  for (const p of PRIVATE_FIELDS) assert.equal(blob.includes(`"${p}"`), false, `blob must not contain field ${p}`);
  for (const v of ["12 Lane", "Near temple", "560034", "tap leaking", "12.9352", "77.6245", "SECRET"]) assert.equal(blob.includes(v), false, `blob must not contain value ${v}`);
});

test("expires after 30 minutes and is removed", () => { reset(); saveDraft("HW-1", { area: "a" }, { now: 1000 }); assert.equal(loadDraft("HW-1", { now: 1000 + DRAFT_TTL_MS + 1 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false); });

test("clear removes the draft and its owner guard; corrupt data is dropped", () => { reset(); setToken("token-A"); saveDraft("HW-1", { area: "a" }, { now: 5 }); clearDraft(); assert.equal(loadDraft("HW-1", { now: 6 }), null); assert.equal(sess.mem.has(OWNER_KEY), false); sess.mem.set(DRAFT_KEY, "{bad"); assert.equal(loadDraft("HW-1"), null); assert.equal(sess.mem.has(DRAFT_KEY), false); });

test("long allow-listed values are capped at 600 characters; long private values are not stored", () => {
  reset(); saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, { now: 1 });
  const d = loadDraft("HW-1", { now: 2 });
  assert.equal(d.area.length, 600); assert.equal(d.address, undefined);
  assert.equal(sess.mem.get(DRAFT_KEY).includes("y".repeat(20)), false);
});

test("legacy v1 draft (may hold a private address) is purged on load, save and clear", () => {
  reset();
  sess.mem.set(LEGACY_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", { now: 1500 }), null); assert.equal(sess.mem.has(LEGACY_KEY), false);
  sess.mem.set(LEGACY_KEY, "{}"); assert.ok(saveDraft("HW-1", FULL, { now: 1500 })); assert.equal(sess.mem.has(LEGACY_KEY), false);
  sess.mem.set(LEGACY_KEY, "{}"); clearDraft(); assert.equal(sess.mem.has(LEGACY_KEY), false);
});

// ---- WRK-DRAFT-002 account isolation by session token (CW2 findings 1–3) -------------------------------------------------------
test("CW2-1: two different signed-in sessions are isolated — no hash collision, no shared sentinel", () => {
  // A draft owned by one session token is never returned to a session with a different token, and is removed on that attempt.
  reset(); setToken("token-A"); saveDraft("HW-1", { service: "Plumber", area: "K" }, { now: 1000 });
  assert.equal(loadDraft("HW-1", { now: 2000 }).service, "Plumber", "its own session restores it"); // same token A
  reset(); setToken("token-A"); saveDraft("HW-1", { service: "Plumber", area: "K" }, { now: 1000 });
  setToken("token-B");
  assert.equal(loadDraft("HW-1", { now: 2000 }), null, "a different session gets nothing");
  assert.equal(sess.mem.has(DRAFT_KEY), false, "...and the draft is removed");
});

test("CW2-1b: an owned draft is refused and removed when there is no live session (e.g. after logout)", () => {
  reset(); setToken("token-A"); saveDraft("HW-1", { area: "a" }, { now: 1000 });
  setToken(""); // signed out: no live token
  assert.equal(loadDraft("HW-1", { now: 2000 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("CW2-2: the same session keeps its draft regardless of ctx.user field shape (ownership never reads ctx.user)", () => {
  // Ownership is the session token, not a hash of profile fields; loadDraft/saveDraft take no identity argument at all.
  reset(); setToken("token-A"); saveDraft("HW-1", { service: "Plumber", area: "K" }, { now: 1000 });
  // the account's ctx.user could gain/lose fields (id, public_username, email, phone) — the token is unchanged, so the draft survives
  // reading with assorted {account}-style args (as a careless caller might) changes nothing: the extra arg is ignored, the token decides
  assert.equal(loadDraft("HW-1", { now: 1100, account: "anything" }).service, "Plumber");
  assert.equal(loadDraft("HW-1", { now: 1200 }).area, "K");
  // and a draft saved by this same token is still that session's even if a (now irrelevant) identity arg is passed
  setToken("token-A"); assert.ok(saveDraft("HW-1", { area: "K2" }, { now: 1300, account: "ignored" }));
  assert.equal(loadDraft("HW-1", { now: 1400 }).area, "K2");
});

test("guest-to-login: a guest draft restores for the session that signs in, then that session owns it; a second session is refused and it is removed", () => {
  reset(); // guest: no token
  saveDraft("HW-1", { service: "Plumber", area: "K" }, { now: 1000 });
  assert.equal(sess.mem.has(OWNER_KEY), false, "a guest draft has no owner guard");
  setToken("token-A");
  const resumed = loadDraft(undefined, { now: 2000 });
  assert.equal(resumed.ref, "HW-1"); assert.equal(resumed.service, "Plumber");
  assert.equal(sess.mem.get(OWNER_KEY), "token-A", "the claim stamped the draft to session A");
  setToken("token-B");
  assert.equal(loadDraft(undefined, { now: 2100 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("CW2-3: guest-to-login claiming FAILS CLOSED when the ownership write fails — the restore is denied and the draft cleared", () => {
  reset();
  saveDraft("HW-1", { service: "Plumber", area: "K" }, { now: 1000 }); // guest draft
  setToken("token-A");
  sess.failWritesTo(OWNER_KEY); // the claim write will throw
  assert.equal(loadDraft("HW-1", { now: 2000 }), null, "a restore that cannot be claimed is denied, never returned unowned");
  assert.equal(sess.mem.has(DRAFT_KEY), false, "...and the draft is cleared");
  sess.allowWrites();
  // a second session also gets nothing (the draft is gone), so it cannot be inherited
  setToken("token-B");
  assert.equal(loadDraft("HW-1", { now: 2100 }), null);
});

test("the owner guard is unreadable -> fail closed (ownership cannot be proven, nothing is returned)", () => {
  reset(); setToken("token-A"); saveDraft("HW-1", { area: "a" }, { now: 1000 });
  const realGet = sess.api.getItem;
  sess.api.getItem = (k) => { if (k === OWNER_KEY) throw new Error("blocked"); return realGet(k); };
  try { assert.equal(loadDraft("HW-1", { now: 2000 }), null); } finally { sess.api.getItem = realGet; }
});

test("a draft for one worker is not restored into another worker's sheet, and stays for the same session", () => {
  reset(); setToken("token-A"); saveDraft("HW-1", { area: "a" }, { now: 1000 });
  assert.equal(loadDraft("HW-2", { now: 1100 }), null, "different worker: not restored");
  assert.equal(sess.mem.has(DRAFT_KEY), true, "...and not removed for the same session");
  assert.equal(loadDraft("HW-1", { now: 1200 }).area, "a");
});
