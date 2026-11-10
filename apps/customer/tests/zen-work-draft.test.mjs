// WRK-DRAFT-001 policy + WRK-DRAFT-003 integration against the ACTUAL Auth V2 host contract (Gemini 0017de0e) + CW2 corrections
// (Issue #72 6767275609). The adapter consumes the CURRENT ctx's host-owned origin + live methods — callerOrigin, isCurrentBoundary(b),
// isLiveInstance(), isConfirmedGuest() — and, for a guest WRITE, the stale-safe live fence isLiveGuest() (the required host addition).
// The host RE-CREATES ctx on identity change; moving the live state under a previously-returned ctx reproduces a stale retained caller.
// Covers H1 (A cannot adopt B), H2 (logout/unmount not guest), H4 (invalid/expired/fenceless-guest fail closed; method is not aliased),
// W1 (claim readback throw), the one-time guest->login claim, stale-safe guest writes, and the preserved policy invariants.
//   node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";

function makeSession() {
  const mem = new Map(); let throwSet = null; let throwGet = null; let swallow = null;
  const api = {
    getItem: (k) => { if (throwGet && k === throwGet) throw new Error("read blocked"); return mem.has(k) ? mem.get(k) : null; },
    setItem: (k, v) => { if (throwSet && k === throwSet) throw new Error("quota"); if (swallow && k === swallow) return; mem.set(k, String(v)); },
    removeItem: (k) => mem.delete(k),
  };
  return { api, mem, failWritesTo: (k) => { throwSet = k; }, failReadsOf: (k) => { throwGet = k; }, swallowWritesTo: (k) => { swallow = k; }, allow: () => { throwSet = throwGet = swallow = null; } };
}
const sess = makeSession(); globalThis.sessionStorage = sess.api;
const OWNER_KEY = "howdi.work.bookdraft.owner", LEGACY_KEY = "howdi.work.bookdraft.v1";
const { saveDraft, loadDraft, clearDraft, draftReadiness, DRAFT_KEY, DRAFT_TTL_MS } = await import("../src/v8/zen/work/bookDraft.mjs");

const B_A = "session-" + "a".repeat(32); const B_B = "session-" + "b".repeat(32);
// Faithful model of Gemini's host (ZenHost.jsx 0017de0e): one mount with a shared live state; ctxFor() mints a ctx with a FROZEN
// origin and live, instance-bound methods. `withLiveGuest` adds the REQUIRED-HOST-ADDITION isLiveGuest() (stale-safe, epoch-bound);
// the DEFAULT host omits it, reproducing today's real host where guest drafting is fail-closed.
function makeHost({ withLiveGuest = false } = {}) {
  let liveBoundary = null; let livePhase = "signed_out"; let liveEpoch = 0; let isLive = true;
  const ctxFor = (origin) => {
    const o = Object.freeze({ ...origin });
    const ctx = {
      user: o.phase === "signed_in" ? { boundary: o.boundary } : null,
      callerOrigin: o,
      isCurrentBoundary: (b) => isLive && !!o.boundary && b === o.boundary && b === liveBoundary,
      isLiveInstance: () => isLive && !!o.boundary && liveBoundary === o.boundary,
      isConfirmedGuest: () => isLive && o.phase === "signed_out" && (o.reason === "initial" || o.reason === "logout"), // stale-UNSAFE (origin-based)
    };
    // The stale-safe live guest fence: live, currently signed_out, and the live epoch still equals this caller's origin epoch.
    if (withLiveGuest) ctx.isLiveGuest = () => isLive && livePhase === "signed_out" && liveEpoch === o.epoch;
    return ctx;
  };
  const set = (b, p, e) => { liveBoundary = b; livePhase = p; liveEpoch = e; isLive = true; };
  return {
    authA: () => { set(B_A, "signed_in", 1); return ctxFor({ phase: "signed_in", boundary: B_A, epoch: 1, reason: "sign_in" }); },
    authB: () => { set(B_B, "signed_in", 2); return ctxFor({ phase: "signed_in", boundary: B_B, epoch: 2, reason: "account_switch" }); },
    guestInitial: () => { set(null, "signed_out", 0); return ctxFor({ phase: "signed_out", boundary: null, epoch: 0, reason: "initial" }); },
    guestLogout: () => { set(null, "signed_out", 3); return ctxFor({ phase: "signed_out", boundary: null, epoch: 3, reason: "logout" }); },
    // CW2: a null-currentUser invalid establish collapses to signed_out/"initial" on the real host (isConfirmedGuest()=true).
    invalidAsGuest: () => { set(null, "signed_out", 4); return ctxFor({ phase: "signed_out", boundary: null, epoch: 4, reason: "initial" }); },
    expired: () => { set(null, "signed_out", 5); return ctxFor({ phase: "signed_out", boundary: null, epoch: 5, reason: "expired" }); },
    hydrating: () => { set(null, "hydrating", 0); return ctxFor({ phase: "hydrating", boundary: null, epoch: 0, reason: "hydrate" }); },
    moveLiveToB: () => { set(B_B, "signed_in", 2); }, moveLiveToGuest: () => { set(null, "signed_out", 9); }, unmount: () => { isLive = false; },
  };
}
const reset = () => { sess.allow(); clearDraft(); };
const PRIVATE = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = { service: "Plumber", slot: "Tomorrow 10:00", area: "Koramangala", address: "12 Lane", landmark: "Near temple", pincode: "560034", summary: "tap leaking", problem: "tap leaking", lat: 12.9352, lng: 77.6245, accuracyM: 40, key: "SECRET", token: "x" };

// ---- H4 host-contract reconciliation (boolean -> method, no unsafe alias) --------------------------------------------------------
test("draftReadiness reconciles to host methods; a method-only guest WITHOUT the live fence is fail-closed (current host)", () => {
  const cur = makeHost();                                      // current real host: no isLiveGuest
  assert.deepEqual(draftReadiness(cur.authA()), { kind: "auth", boundary: B_A, epoch: "1" });
  assert.equal(draftReadiness(cur.guestInitial()).kind, "unknown", "isConfirmedGuest() alone is NOT aliased to guest (CW2)");
  assert.equal(draftReadiness(cur.invalidAsGuest()).kind, "unknown", "null-currentUser invalid-as-signed_out is not a guest (H4)");
  assert.equal(draftReadiness(cur.expired()).kind, "unknown");
  assert.equal(draftReadiness(cur.hydrating()).kind, "unknown");
  assert.equal(draftReadiness({ authConfirmedGuest: true, callerOrigin: { phase: "signed_out" } }).kind, "unknown", "old boolean field is not honored");
  const fenced = makeHost({ withLiveGuest: true });            // host with the required addition
  assert.equal(draftReadiness(fenced.guestInitial()).kind, "guest", "with the live fence, a genuine guest is recognized");
  assert.equal(draftReadiness(fenced.invalidAsGuest()).kind, "guest", "NOTE: the live fence alone still admits the reducer-provenance case -> Gemini lifecycle fix still required");
});

// ---- H1 — a retained Account-A caller must NOT adopt Account B -------------------------------------------------------------------
test("H1: retained A ctx after the live boundary moves to B -> save denied + cleared; never stamped to B", () => {
  reset(); const h = makeHost(); const ctxA = h.authA();
  assert.ok(saveDraft("HW-1", { service: "Plumber", area: "K" }, ctxA, { now: 1000 }));
  assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:1:${B_A}`);
  h.moveLiveToB();
  assert.equal(ctxA.isCurrentBoundary(B_A), false, "positive control: A no longer live");
  assert.equal(saveDraft("HW-1", { area: "K" }, ctxA, { now: 1100 }), false);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H1: a live B ctx cannot read A's owned draft -> cleared", () => {
  reset(); const h = makeHost(); saveDraft("HW-1", { area: "K" }, h.authA(), { now: 1000 });
  assert.equal(loadDraft("HW-1", h.authB(), { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- H2 — logout/unmount must NOT turn a stale caller into a guest writer --------------------------------------------------------
test("H2: retained A ctx after unmount -> save/load denied (dead instance, not a guest)", () => {
  reset(); const h = makeHost(); const ctxA = h.authA(); saveDraft("HW-1", { area: "K" }, ctxA, { now: 1000 });
  h.unmount();
  assert.equal(saveDraft("HW-1", { area: "stale" }, ctxA, { now: 1100 }), false);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H2: retained A ctx after logout (live moved to guest) is not a confirmed guest -> denied", () => {
  reset(); const h = makeHost({ withLiveGuest: true }); const ctxA = h.authA(); saveDraft("HW-1", { area: "K" }, ctxA, { now: 1000 });
  h.moveLiveToGuest();
  assert.equal(draftReadiness(ctxA).kind, "unknown", "origin was signed_in -> never a guest, even with a live guest fence present");
  assert.equal(saveDraft("HW-1", { area: "x" }, ctxA, { now: 1100 }), false); assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H2: the post-logout confirmed-guest ctx cannot read the previous account's owned draft -> cleared", () => {
  reset(); const h = makeHost({ withLiveGuest: true }); saveDraft("HW-1", { area: "K" }, h.authA(), { now: 1000 });
  assert.equal(loadDraft("HW-1", h.guestLogout(), { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- H4 — fenceless guest / invalid / expired fail closed; stale-safe guest writes ----------------------------------------------
test("H4: on the current host (no live fence) a genuine guest mount cannot write -> fail closed, no draft", () => {
  reset(); const h = makeHost();
  assert.equal(saveDraft("HW-1", { area: "K" }, h.guestInitial(), { now: 1000 }), false);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H4: invalid-auth collapsed to signed_out cannot write as guest (no unsafe alias) -> fail closed", () => {
  reset(); const h = makeHost();
  assert.equal(saveDraft("HW-1", { area: "K" }, h.invalidAsGuest(), { now: 1000 }), false); assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H4 stale-safe: with the live fence, a RETAINED guest ctx cannot write after the live state transitions", () => {
  reset(); const h = makeHost({ withLiveGuest: true }); const g = h.guestInitial();
  assert.ok(saveDraft("HW-1", { area: "K" }, g, { now: 1000 }), "a genuine live guest can write");
  assert.equal(g.isConfirmedGuest(), true, "positive control: the stale method is still true on the retained ctx");
  h.moveLiveToB();                                             // the journey signs in; the retained guest ctx is now stale
  assert.equal(saveDraft("HW-1", { area: "stale" }, g, { now: 1100 }), false, "the live fence (epoch) denies the stale guest write");
});

// ---- guest -> login one-time claim (host re-creates ctx with an auth origin) -----------------------------------------------------
test("confirmed guest saves, then the journey signs in: the auth ctx claims the draft once; a second account cannot inherit it", () => {
  reset(); const h = makeHost({ withLiveGuest: true });
  assert.ok(saveDraft("HW-1", { service: "Plumber", area: "K" }, h.guestInitial(), { now: 1000 }));
  assert.equal(sess.mem.get(OWNER_KEY), "bd2:guest");
  const d = loadDraft("HW-1", h.authA(), { now: 1100 });
  assert.equal(d.service, "Plumber"); assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:1:${B_A}`);
  assert.equal(loadDraft("HW-1", h.authB(), { now: 1200 }), null, "a different account cannot inherit the claimed draft");
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- W1 — claim guard readback exceptions deny + clean up ------------------------------------------------------------------------
test("W1: claim guard getItem readback throws -> claim denied, no partial claim retained", () => {
  reset(); const h = makeHost({ withLiveGuest: true }); saveDraft("HW-1", { service: "Plumber", area: "K" }, h.guestInitial(), { now: 1000 });
  sess.failReadsOf(OWNER_KEY);
  assert.equal(loadDraft("HW-1", h.authA(), { now: 1100 }), null); sess.allow();
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("W1: claim guard setItem throws -> claim denied and cleaned up", () => {
  reset(); const h = makeHost({ withLiveGuest: true }); saveDraft("HW-1", { area: "K" }, h.guestInitial(), { now: 1000 });
  sess.failWritesTo(OWNER_KEY);
  assert.equal(loadDraft("HW-1", h.authA(), { now: 1100 }), null); sess.allow();
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("W1: save guard readback mismatch (swallowed guard write) -> save denied, nothing persisted", () => {
  reset(); const h = makeHost(); sess.swallowWritesTo(OWNER_KEY);
  assert.equal(saveDraft("HW-1", { area: "K" }, h.authA(), { now: 1000 }), false); sess.allow();
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- preserved policy + credential-free invariants -------------------------------------------------------------------------------
test("same live session round trip restores only service/slot/area; blob has no private/boundary/token", () => {
  reset(); const h = makeHost(); const ctxA = h.authA();
  assert.ok(saveDraft("HW-1", FULL, ctxA, { now: 1000 }));
  const d = loadDraft("HW-1", ctxA, { now: 1500 });
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  const blob = sess.mem.get(DRAFT_KEY);
  assert.equal(blob.includes("session-"), false); assert.equal(blob.includes(B_A), false);
  for (const p of PRIVATE) assert.equal(blob.includes(`"${p}"`), false);
  for (const v of ["12 Lane", "560034", "tap leaking", "12.9352", "SECRET"]) assert.equal(blob.includes(v), false);
});
test("a draft for one worker is not restored into another worker's sheet, and stays for the same session", () => {
  reset(); const h = makeHost(); const ctxA = h.authA(); saveDraft("HW-1", { area: "a" }, ctxA, { now: 1000 });
  assert.equal(loadDraft("HW-2", ctxA, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), true);
  assert.equal(loadDraft("HW-1", ctxA, { now: 1200 }).area, "a");
});
test("expires after 30 minutes and is removed", () => { reset(); const h = makeHost(); const c = h.authA(); saveDraft("HW-1", { area: "a" }, c, { now: 1000 }); assert.equal(loadDraft("HW-1", c, { now: 1000 + DRAFT_TTL_MS + 1 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false); });
test("600-char cap on allow-listed values; private values never stored", () => {
  reset(); const h = makeHost(); const c = h.authA(); saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, c, { now: 1 });
  assert.equal(loadDraft("HW-1", c, { now: 2 }).area.length, 600); assert.equal(sess.mem.get(DRAFT_KEY).includes("y".repeat(20)), false);
});
test("legacy v1 draft is purged on load", () => {
  reset(); const h = makeHost(); sess.mem.set(LEGACY_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", h.authA(), { now: 1500 }), null); assert.equal(sess.mem.has(LEGACY_KEY), false);
});
test("missing/garbage guard with a present blob is ambiguous -> cleared, never a guest draft", () => {
  reset(); const h = makeHost(); const c = h.authA();
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, area: "K" }));
  assert.equal(loadDraft("HW-1", c, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, area: "K" })); sess.mem.set(OWNER_KEY, "garbage");
  assert.equal(loadDraft("HW-1", c, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("a remount under the same live account reads its own draft", () => {
  reset(); const h = makeHost(); saveDraft("HW-1", { area: "K" }, h.authA(), { now: 1000 });
  assert.equal(loadDraft("HW-1", h.authA(), { now: 1100 }).area, "K");
});
test("the adapter never reads localStorage (no bearer-token copy): works with localStorage undefined", () => {
  reset(); const hadLocal = "localStorage" in globalThis; const prev = globalThis.localStorage;
  try {
    delete globalThis.localStorage; const h = makeHost(); const c = h.authA();
    assert.ok(saveDraft("HW-1", { area: "K" }, c, { now: 1000 }));
    assert.equal(loadDraft("HW-1", c, { now: 1100 }).area, "K");
  } finally { if (hadLocal) globalThis.localStorage = prev; }
});
