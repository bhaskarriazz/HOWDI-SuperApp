// WRK-DRAFT-001 draft store (policy): sessionStorage only, 30-minute expiry, per-worker, allow-listed fields only, legacy v1 purge.
// WRK-DRAFT-003 credential-free adapter (approved Auth V2 contract, Issue #63 6761202229): ownership is bound to the host-owned Auth V2
// lifecycle view { phase, boundary, epoch, isCurrent(b) } — NOT to any bearer token. No raw credential is read or stored anywhere.
// Readiness: confirmed guest (signed_out) / confirmed authenticated (signed_in + live boundary + isCurrent) / unknown (hydrating,
// no live boundary, stale caller, or malformed view) which FAILS CLOSED. Covers account switch, boundary+epoch rotation, stale mounted
// caller rejection, guest-to-login claim (fail-closed on write failure), ambiguous guard, and independence from localStorage.
//   node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";

// sessionStorage mock: optional write-throw, write-swallow (store nothing, to force a read-back mismatch), and getItem-throw injection.
function makeSession() {
  const mem = new Map(); let throwOnKey = null; let swallowKey = null;
  return {
    api: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { if (throwOnKey && k === throwOnKey) throw new Error("quota"); if (swallowKey && k === swallowKey) return; mem.set(k, String(v)); },
      removeItem: (k) => mem.delete(k),
    },
    mem,
    failWritesTo: (k) => { throwOnKey = k; }, swallowWritesTo: (k) => { swallowKey = k; },
    allowWrites: () => { throwOnKey = null; swallowKey = null; },
  };
}
const sess = makeSession(); globalThis.sessionStorage = sess.api;
// No localStorage is set on purpose for most tests: the adapter must never touch it (the bearer-token copy is gone).
const OWNER_KEY = "howdi.work.bookdraft.owner", LEGACY_KEY = "howdi.work.bookdraft.v1";

const { saveDraft, loadDraft, clearDraft, draftAuthFromCtx, DRAFT_KEY, DRAFT_TTL_MS, DRAFT_FIELDS } = await import("../src/v8/zen/work/bookDraft.mjs");

// Auth views (the host-owned contract the caller derives from ctx).
const B_A = "session-" + "a".repeat(32);   // valid opaque boundary shape: /^session-[a-f0-9-]{32,36}$/
const B_B = "session-" + "b".repeat(32);
const guest = { phase: "signed_out", boundary: null, epoch: 0, isCurrent: () => false };
const hydrating = { phase: "hydrating", boundary: null, epoch: 0, isCurrent: () => false };
const authed = (boundary, epoch = 1, live = true) => ({ phase: "signed_in", boundary, epoch, isCurrent: (b) => live && b === boundary });
const staleAt = (boundary, epoch = 1) => ({ phase: "signed_in", boundary, epoch, isCurrent: () => false }); // mounted under A, A no longer live

const PRIVATE_FIELDS = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = { service: "Plumber", slot: "Tomorrow 10:00", area: "Koramangala", address: "12 Lane", landmark: "Near temple", pincode: "560034", summary: "tap leaking", problem: "tap leaking", lat: 12.9352, lng: 77.6245, accuracyM: 40, key: "SECRET", token: "x" };
const reset = () => { sess.allowWrites(); clearDraft(); };

// ---- WRK-DRAFT-001 policy ------------------------------------------------------------------------------------------------------
test("save/load round trip for the same worker only; restores service, slot and general area", () => {
  reset();
  assert.ok(saveDraft("HW-1", FULL, guest, { now: 1000 }));
  const d = loadDraft("HW-1", guest, { now: 2000 });
  assert.equal(d.service, "Plumber"); assert.equal(d.slot, "Tomorrow 10:00"); assert.equal(d.area, "Koramangala");
  assert.equal(d.address, undefined); assert.equal(d.summary, undefined); assert.equal(d.key, undefined);
  assert.equal(loadDraft("HW-2", guest, { now: 2000 }), null);
  assert.equal(loadDraft(undefined, guest, { now: 2000 }).ref, "HW-1");
});

test("restored draft has exactly the allow-listed keys; the blob holds no private value, no boundary, no epoch, no token", () => {
  reset(); assert.ok(saveDraft("HW-1", FULL, authed(B_A, 1), { now: 1000 }));
  const d = loadDraft("HW-1", authed(B_A, 1), { now: 1500 });
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  assert.equal(d.owner, undefined);
  assert.deepEqual([...DRAFT_FIELDS], ["service", "slot", "area"]);
  const blob = sess.mem.get(DRAFT_KEY);
  assert.equal(blob.includes("session-"), false, "the opaque boundary must never be written into the draft blob");
  assert.equal(blob.includes(B_A), false);
  for (const p of PRIVATE_FIELDS) assert.equal(blob.includes(`"${p}"`), false, `blob must not contain field ${p}`);
  for (const v of ["12 Lane", "Near temple", "560034", "tap leaking", "12.9352", "77.6245", "SECRET"]) assert.equal(blob.includes(v), false, `blob must not contain value ${v}`);
});

test("the owner guard is versioned and holds the opaque boundary+epoch — never a bearer token", () => {
  reset(); assert.ok(saveDraft("HW-1", { area: "K" }, authed(B_A, 3), { now: 1000 }));
  assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:3:${B_A}`);
  reset(); assert.ok(saveDraft("HW-1", { area: "K" }, guest, { now: 1000 }));
  assert.equal(sess.mem.get(OWNER_KEY), "bd2:guest", "a guest draft carries an explicit versioned guest guard");
});

test("expires after 30 minutes and is removed", () => { reset(); saveDraft("HW-1", { area: "a" }, guest, { now: 1000 }); assert.equal(loadDraft("HW-1", guest, { now: 1000 + DRAFT_TTL_MS + 1 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false); });

test("clear removes the draft and its owner guard; corrupt data is dropped", () => { reset(); saveDraft("HW-1", { area: "a" }, authed(B_A), { now: 5 }); clearDraft(); assert.equal(loadDraft("HW-1", authed(B_A), { now: 6 }), null); assert.equal(sess.mem.has(OWNER_KEY), false); sess.mem.set(DRAFT_KEY, "{bad"); assert.equal(loadDraft("HW-1", guest), null); assert.equal(sess.mem.has(DRAFT_KEY), false); });

test("long allow-listed values are capped at 600 characters; long private values are not stored", () => {
  reset(); saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, guest, { now: 1 });
  const d = loadDraft("HW-1", guest, { now: 2 });
  assert.equal(d.area.length, 600); assert.equal(d.address, undefined);
  assert.equal(sess.mem.get(DRAFT_KEY).includes("y".repeat(20)), false);
});

test("legacy v1 draft (may hold a private address) is purged on load, save and clear", () => {
  reset();
  sess.mem.set(LEGACY_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", guest, { now: 1500 }), null); assert.equal(sess.mem.has(LEGACY_KEY), false);
  sess.mem.set(LEGACY_KEY, "{}"); assert.ok(saveDraft("HW-1", FULL, guest, { now: 1500 })); assert.equal(sess.mem.has(LEGACY_KEY), false);
  sess.mem.set(LEGACY_KEY, "{}"); clearDraft(); assert.equal(sess.mem.has(LEGACY_KEY), false);
});

// ---- WRK-DRAFT-003 credential-free ownership (contract edges) -------------------------------------------------------------------
test("account switch A->B: an owned draft is never returned to a different account, and is removed on that attempt", () => {
  reset(); saveDraft("HW-1", { service: "Plumber", area: "K" }, authed(B_A, 1), { now: 1000 });
  assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 2000 }).service, "Plumber", "its own live session restores it");
  reset(); saveDraft("HW-1", { service: "Plumber", area: "K" }, authed(B_A, 1), { now: 1000 });
  assert.equal(loadDraft("HW-1", authed(B_B, 2), { now: 2000 }), null, "a different account/boundary gets nothing");
  assert.equal(sess.mem.has(DRAFT_KEY), false, "...and the draft is removed");
});

test("boundary+epoch rotation (same handle re-auth): a rotated session is a different owner -> cleared", () => {
  reset(); saveDraft("HW-1", { area: "K" }, authed(B_A, 1), { now: 1000 });
  // same opaque boundary but a bumped epoch (defensive: the reducer rotates both together) -> not the same owner
  assert.equal(loadDraft("HW-1", authed(B_A, 2), { now: 1100 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("logout: an owned draft is refused and removed once readiness is guest", () => {
  reset(); saveDraft("HW-1", { area: "a" }, authed(B_A, 1), { now: 1000 });
  assert.equal(loadDraft("HW-1", guest, { now: 2000 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("STALE mounted caller: an instance still holding boundary A after it stopped being live (isCurrent=false) is rejected -> cleared", () => {
  reset(); saveDraft("HW-1", { area: "a" }, authed(B_A, 1), { now: 1000 });
  assert.equal(loadDraft("HW-1", staleAt(B_A, 1), { now: 1100 }), null, "the live host-owned check rejects a stale instance");
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("hydrating -> unknown -> fail closed: no save, no load, and a guest draft is left intact (not claimed)", () => {
  reset();
  assert.equal(saveDraft("HW-1", { area: "a" }, hydrating, { now: 1000 }), false, "saving under hydrating is denied");
  assert.equal(sess.mem.has(DRAFT_KEY), false, "...and nothing is stored");
  // a pre-existing guest draft must not be claimed or surfaced while auth is still hydrating
  saveDraft("HW-1", { service: "Plumber", area: "K" }, guest, { now: 1000 });
  assert.equal(loadDraft("HW-1", hydrating, { now: 1100 }), null, "hydrating reader surfaces nothing");
  assert.equal(sess.mem.get(OWNER_KEY), "bd2:guest", "...and the guest draft is left intact for a later confirmed session");
  assert.equal(loadDraft("HW-1", guest, { now: 1200 }).service, "Plumber", "the guest can still read its own draft");
});

test("the same session keeps its draft across ctx.user field-shape changes (ownership is the opaque boundary, not ctx.user)", () => {
  reset(); saveDraft("HW-1", { service: "Plumber", area: "K" }, authed(B_A, 1), { now: 1000 });
  // ctx.user may gain/lose id/public_username/email between renders; the boundary is unchanged, so the draft survives
  assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 1100 }).service, "Plumber");
  assert.ok(saveDraft("HW-1", { area: "K2" }, authed(B_A, 1), { now: 1300 }));
  assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 1400 }).area, "K2");
});

test("guest-to-login: a guest draft restores for the first confirmed session, which then owns it; a second account is refused and it is removed", () => {
  reset();
  saveDraft("HW-1", { service: "Plumber", area: "K" }, guest, { now: 1000 });
  const resumed = loadDraft(undefined, authed(B_A, 1), { now: 2000 });
  assert.equal(resumed.ref, "HW-1"); assert.equal(resumed.service, "Plumber");
  assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:1:${B_A}`, "the claim stamped the draft to session A");
  assert.equal(loadDraft(undefined, authed(B_B, 2), { now: 2100 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("guest-to-login claiming FAILS CLOSED when the ownership write fails — the restore is denied and the draft cleared", () => {
  reset();
  saveDraft("HW-1", { service: "Plumber", area: "K" }, guest, { now: 1000 });
  sess.failWritesTo(OWNER_KEY); // the claim write throws
  assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 2000 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
  sess.allowWrites();
  assert.equal(loadDraft("HW-1", authed(B_B, 2), { now: 2100 }), null, "a second session cannot inherit the cleared draft");
});

test("save FAILS CLOSED when the guard write is swallowed (read-back mismatch) — nothing is left persisted", () => {
  reset(); sess.swallowWritesTo(OWNER_KEY); // blob writes, guard silently does not -> read-back mismatch
  assert.equal(saveDraft("HW-1", { area: "a" }, authed(B_A, 1), { now: 1000 }), false);
  assert.equal(sess.mem.has(DRAFT_KEY), false, "the orphaned blob is removed");
});

test("the owner guard is unreadable -> fail closed (ownership cannot be proven, nothing is returned)", () => {
  reset(); saveDraft("HW-1", { area: "a" }, authed(B_A, 1), { now: 1000 });
  const realGet = sess.api.getItem;
  sess.api.getItem = (k) => { if (k === OWNER_KEY) throw new Error("blocked"); return realGet(k); };
  try { assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 2000 }), null); } finally { sess.api.getItem = realGet; }
});

test("ambiguous: a blob with a missing or garbage guard is NEVER treated as a verified guest draft -> cleared", () => {
  reset(); // blob present, no owner guard at all
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, service: "Plumber", area: "K" }));
  assert.equal(loadDraft("HW-1", guest, { now: 1100 }), null, "missing ownership metadata is ambiguous, not guest");
  assert.equal(sess.mem.has(DRAFT_KEY), false);
  // a garbage guard is likewise cleared
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, area: "K" })); sess.mem.set(OWNER_KEY, "whatever-xyz");
  assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 1100 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("unknown-readiness save clears any existing draft (fail closed)", () => {
  reset(); saveDraft("HW-1", { area: "a" }, authed(B_A, 1), { now: 1000 });
  assert.equal(saveDraft("HW-1", { area: "b" }, staleAt(B_A, 1), { now: 1100 }), false);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("a draft for one worker is not restored into another worker's sheet, and stays for the same session", () => {
  reset(); saveDraft("HW-1", { area: "a" }, authed(B_A, 1), { now: 1000 });
  assert.equal(loadDraft("HW-2", authed(B_A, 1), { now: 1100 }), null, "different worker: not restored");
  assert.equal(sess.mem.has(DRAFT_KEY), true, "...and not removed for the same session");
  assert.equal(loadDraft("HW-1", authed(B_A, 1), { now: 1200 }).area, "a");
});

test("the adapter never reads localStorage (no bearer-token copy): it works with localStorage undefined", () => {
  reset();
  const hadLocal = "localStorage" in globalThis; const prev = globalThis.localStorage;
  try {
    delete globalThis.localStorage; // any access would throw ReferenceError inside the module if it tried
    assert.ok(saveDraft("HW-1", { area: "K" }, guest, { now: 1000 }));
    const claimed = loadDraft("HW-1", authed(B_A, 1), { now: 1100 });
    assert.equal(claimed.area, "K");
    assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:1:${B_A}`);
  } finally { if (hadLocal) globalThis.localStorage = prev; }
});

// ---- draftAuthFromCtx mapping (fail-closed until the host contract is wired) ----------------------------------------------------
test("draftAuthFromCtx: a ctx without the Auth V2 fields resolves to unknown -> fail closed", () => {
  reset();
  const a = draftAuthFromCtx({ user: { public_username: "x" } }); // pre-integration ctx: no authPhase/sessionBoundary/isCurrentBoundary
  assert.equal(saveDraft("HW-1", { area: "a" }, a, { now: 1000 }), false, "no contract -> no persistence");
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

test("draftAuthFromCtx: a fully wired ctx maps to a usable authenticated view", () => {
  reset();
  const ctx = { authPhase: "signed_in", sessionBoundary: B_A, authEpoch: 1, isCurrentBoundary: (b) => b === B_A };
  const a = draftAuthFromCtx(ctx);
  assert.ok(saveDraft("HW-1", { area: "K" }, a, { now: 1000 }));
  assert.equal(loadDraft("HW-1", a, { now: 1100 }).area, "K");
  // and a ctx whose isCurrentBoundary rejects the boundary (stale) fails closed
  const staleCtx = draftAuthFromCtx({ authPhase: "signed_in", sessionBoundary: B_A, authEpoch: 1, isCurrentBoundary: () => false });
  assert.equal(loadDraft("HW-1", staleCtx, { now: 1200 }), null);
});
