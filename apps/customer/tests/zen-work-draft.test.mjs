// WRK-DRAFT-001 draft store (policy): sessionStorage only, 30-min expiry, per-worker, allow-listed fields only, legacy v1 purge.
// WRK-DRAFT-003 + corrections (CW2 Issue #72 6765460166, founder 6765610860): ownership binds to the host-owned Auth V2 lifecycle AND
// to an IMMUTABLE caller-origin captured once by openDraftSession(ctx). The host model below gives the ctx LIVE identity getters (as the
// real ZenHost does), so retaining a ctx and moving the host to B / logout / unmount reproduces the exact CW2 scenarios:
//   H1 a retained Account-A caller must not adopt Account B · H2 logout/unmount must not turn a stale caller into a guest writer ·
//   H4 missing-handle/ambiguous signed_out must fail closed · W1 a throwing claim guard readback must deny + clean up (no partial claim).
//   node --test apps/customer/tests/zen-work-draft.test.mjs
import test from "node:test"; import assert from "node:assert/strict";

function makeSession() {
  const mem = new Map(); let throwOnKey = null; let throwOnGet = null; let swallowKey = null;
  const api = {
    getItem: (k) => { if (throwOnGet && k === throwOnGet) throw new Error("read blocked"); return mem.has(k) ? mem.get(k) : null; },
    setItem: (k, v) => { if (throwOnKey && k === throwOnKey) throw new Error("quota"); if (swallowKey && k === swallowKey) return; mem.set(k, String(v)); },
    removeItem: (k) => mem.delete(k),
  };
  return { api, mem, failWritesTo: (k) => { throwOnKey = k; }, failReadsOf: (k) => { throwOnGet = k; }, swallowWritesTo: (k) => { swallowKey = k; }, allow: () => { throwOnKey = throwOnGet = swallowKey = null; } };
}
const sess = makeSession(); globalThis.sessionStorage = sess.api;
const OWNER_KEY = "howdi.work.bookdraft.owner", LEGACY_KEY = "howdi.work.bookdraft.v1";
const { saveDraft, loadDraft, clearDraft, openDraftSession, DRAFT_KEY, DRAFT_TTL_MS } = await import("../src/v8/zen/work/bookDraft.mjs");

const B_A = "session-" + "a".repeat(32); const B_B = "session-" + "b".repeat(32);
// A host whose ctx exposes LIVE getters (the retained-ctx hazard). Mutating the host changes what an already-opened session reads.
function makeHost() {
  let st = { phase: "signed_out", boundary: null, epoch: 0, confirmedGuest: false };
  const ctx = {
    get authPhase() { return st.phase; }, get sessionBoundary() { return st.boundary; },
    get authEpoch() { return st.epoch; }, get authConfirmedGuest() { return st.confirmedGuest; },
    isCurrentBoundary: (b) => st.boundary !== null && b === st.boundary,
  };
  return {
    ctx,
    signInA() { st = { phase: "signed_in", boundary: B_A, epoch: 1, confirmedGuest: false }; },
    signInB() { st = { phase: "signed_in", boundary: B_B, epoch: 2, confirmedGuest: false }; },
    logout() { st = { phase: "signed_out", boundary: null, epoch: 3, confirmedGuest: false }; },
    unmount() { st = { phase: "signed_out", boundary: null, epoch: 0, confirmedGuest: false }; }, // ctx cleanup after root.unmount()
    hydrating() { st = { phase: "hydrating", boundary: null, epoch: 0, confirmedGuest: false }; },
    handleless() { st = { phase: "signed_out", boundary: null, epoch: 4, confirmedGuest: false }; }, // establish w/ invalid/absent handle -> signed_out
    guestConfirmed() { st = { phase: "signed_out", boundary: null, epoch: 0, confirmedGuest: true }; }, // the future authoritative guest signal
  };
}
const reset = () => { sess.allow(); clearDraft(); };
const PRIVATE = ["address", "landmark", "pincode", "summary", "problem", "lat", "lng", "accuracyM", "key", "token"];
const FULL = { service: "Plumber", slot: "Tomorrow 10:00", area: "Koramangala", address: "12 Lane", landmark: "Near temple", pincode: "560034", summary: "tap leaking", problem: "tap leaking", lat: 12.9352, lng: 77.6245, accuracyM: 40, key: "SECRET", token: "x" };

// ---- H1 — a retained Account-A caller must NOT adopt Account B -------------------------------------------------------------------
test("H1: retained A ctx, host committed to B -> save denied (origin!=live) and the draft is cleared; not rebound to B", () => {
  reset(); const h = makeHost(); h.signInA();
  const draft = openDraftSession(h.ctx);                       // ORIGIN pinned = A
  assert.ok(saveDraft("HW-1", { service: "Plumber", area: "K" }, draft, { now: 1000 }), "A owns its draft");
  assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:1:${B_A}`);
  h.signInB();                                                 // same retained ctx now reports B via live getters
  assert.equal(h.ctx.isCurrentBoundary(B_A), false, "positive control: A is no longer the live boundary");
  assert.equal(saveDraft("HW-1", { service: "Plumber", area: "K" }, draft, { now: 1100 }), false, "stale A caller cannot write under B");
  assert.notEqual(sess.mem.get(OWNER_KEY), `bd2:acct:2:${B_B}`, "never stamped to B");
  assert.equal(sess.mem.has(DRAFT_KEY), false, "cleared");
});
test("H1: retained A ctx, host at B -> load returns nothing and clears (A's draft is never handed to B)", () => {
  reset(); const h = makeHost(); h.signInA();
  const draft = openDraftSession(h.ctx); saveDraft("HW-1", { area: "K" }, draft, { now: 1000 });
  h.signInB();
  assert.equal(loadDraft("HW-1", draft, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- H2 — logout/unmount must NOT turn a stale caller into a guest writer --------------------------------------------------------
test("H2: retained A ctx after logout -> save denied (not written as guest) and cleared", () => {
  reset(); const h = makeHost(); h.signInA();
  const draft = openDraftSession(h.ctx); saveDraft("HW-1", { area: "K" }, draft, { now: 1000 });
  h.logout();
  assert.equal(saveDraft("HW-1", { area: "stale" }, draft, { now: 1100 }), false);
  assert.notEqual(sess.mem.get(OWNER_KEY), "bd2:guest", "a logged-out A caller must never write bd2:guest");
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H2: retained A ctx after unmount -> load denied and cleared (dead instance stays invalid, not a confirmed guest)", () => {
  reset(); const h = makeHost(); h.signInA();
  const draft = openDraftSession(h.ctx); saveDraft("HW-1", { area: "K" }, draft, { now: 1000 });
  h.unmount();
  assert.equal(loadDraft("HW-1", draft, { now: 1100 }), null);
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H2: an auth-origin caller cannot adopt a pre-existing bd2:guest draft -> cleared", () => {
  reset(); const h = makeHost(); h.signInA(); const draft = openDraftSession(h.ctx);
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, service: "Plumber", area: "K" })); sess.mem.set(OWNER_KEY, "bd2:guest");
  assert.equal(loadDraft("HW-1", draft, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- H4 — ambiguous / missing-handle auth must fail closed -----------------------------------------------------------------------
test("H4: missing-handle establish collapses to signed_out -> origin blocked -> save denied (not a guest draft)", () => {
  reset(); const h = makeHost(); h.handleless();
  const draft = openDraftSession(h.ctx);
  assert.equal(saveDraft("HW-1", { area: "K" }, draft, { now: 1000 }), false, "ambiguous signed_out cannot be treated as guest");
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("H4: a bare signed_out (no authConfirmedGuest) load/claim is denied", () => {
  reset(); const h = makeHost();
  // seed a guest-looking draft, then a fresh ambiguous caller
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, area: "K" })); sess.mem.set(OWNER_KEY, "bd2:guest");
  const draft = openDraftSession(h.ctx); // st is signed_out, confirmedGuest false -> origin blocked
  assert.equal(loadDraft("HW-1", draft, { now: 1100 }), null);
});
test("H4: hydrating with a would-be valid session still fails closed (no save, no load)", () => {
  reset(); const h = makeHost(); h.hydrating(); const draft = openDraftSession(h.ctx);
  assert.equal(saveDraft("HW-1", { area: "K" }, draft, { now: 1000 }), false);
  assert.equal(loadDraft("HW-1", draft, { now: 1000 }), null);
});
test("H4 forward-compat: WITH the authoritative authConfirmedGuest signal, a confirmed guest can save and be claimed once", () => {
  reset(); const h = makeHost(); h.guestConfirmed();
  const draft = openDraftSession(h.ctx);                       // origin = confirmed guest
  assert.ok(saveDraft("HW-1", { service: "Plumber", area: "K" }, draft, { now: 1000 }));
  assert.equal(sess.mem.get(OWNER_KEY), "bd2:guest");
  h.signInA();                                                 // same instance signs in -> legitimate claim
  const d = loadDraft("HW-1", draft, { now: 1100 });
  assert.equal(d.service, "Plumber"); assert.equal(sess.mem.get(OWNER_KEY), `bd2:acct:1:${B_A}`);
  // a different account can no longer inherit it
  reset(); h.guestConfirmed(); const d2 = openDraftSession(h.ctx); saveDraft("HW-1", { area: "K" }, d2, { now: 1000 });
  h.signInB(); loadDraft("HW-1", d2, { now: 1100 }); // claimed to B
  h.signInA(); const dA = openDraftSession(h.ctx); // fresh A caller
  assert.equal(loadDraft("HW-1", dA, { now: 1200 }), null, "A cannot read B's claimed draft");
});

// ---- W1 — claim guard readback exceptions must deny + clean up (no partial claim) ------------------------------------------------
test("W1: claim guard getItem readback throws -> claim denied, draft cleared, no partial claim retained", () => {
  reset(); const h = makeHost(); h.guestConfirmed();
  const draft = openDraftSession(h.ctx); saveDraft("HW-1", { service: "Plumber", area: "K" }, draft, { now: 1000 });
  h.signInA();
  sess.failReadsOf(OWNER_KEY);                                 // the readback getItem throws during the claim
  assert.equal(loadDraft("HW-1", draft, { now: 1100 }), null, "the throwing readback is caught and the claim denied");
  sess.allow();
  assert.equal(sess.mem.has(DRAFT_KEY), false, "no partial claim is retained");
});
test("W1: claim guard setItem throws -> claim denied and cleaned up", () => {
  reset(); const h = makeHost(); h.guestConfirmed();
  const draft = openDraftSession(h.ctx); saveDraft("HW-1", { area: "K" }, draft, { now: 1000 });
  h.signInA(); sess.failWritesTo(OWNER_KEY);
  assert.equal(loadDraft("HW-1", draft, { now: 1100 }), null); sess.allow();
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("W1: save guard readback throws -> save denied, nothing persisted", () => {
  reset(); const h = makeHost(); h.signInA(); const draft = openDraftSession(h.ctx);
  sess.failReadsOf(DRAFT_KEY);
  assert.equal(saveDraft("HW-1", { area: "K" }, draft, { now: 1000 }), false); sess.allow();
  assert.equal(sess.mem.has(DRAFT_KEY), false);
});

// ---- preserved invariants (policy + credential-free) ------------------------------------------------------------------------------
test("same live session: save/load round trip restores only service/slot/area; blob has no private/boundary/token", () => {
  reset(); const h = makeHost(); h.signInA(); const draft = openDraftSession(h.ctx);
  assert.ok(saveDraft("HW-1", FULL, draft, { now: 1000 }));
  const d = loadDraft("HW-1", draft, { now: 1500 });
  assert.deepEqual(Object.keys(d).sort(), ["area", "ref", "service", "slot", "ts"]);
  const blob = sess.mem.get(DRAFT_KEY);
  assert.equal(blob.includes("session-"), false); assert.equal(blob.includes(B_A), false);
  for (const p of PRIVATE) assert.equal(blob.includes(`"${p}"`), false);
  for (const v of ["12 Lane", "560034", "tap leaking", "12.9352", "SECRET"]) assert.equal(blob.includes(v), false);
});
test("a draft for one worker is not restored into another worker's sheet, and stays for the same session", () => {
  reset(); const h = makeHost(); h.signInA(); const draft = openDraftSession(h.ctx);
  saveDraft("HW-1", { area: "a" }, draft, { now: 1000 });
  assert.equal(loadDraft("HW-2", draft, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), true);
  assert.equal(loadDraft("HW-1", draft, { now: 1200 }).area, "a");
});
test("expires after 30 minutes and is removed", () => { reset(); const h = makeHost(); h.signInA(); const dr = openDraftSession(h.ctx); saveDraft("HW-1", { area: "a" }, dr, { now: 1000 }); assert.equal(loadDraft("HW-1", dr, { now: 1000 + DRAFT_TTL_MS + 1 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false); });
test("600-char cap on allow-listed values; private values never stored", () => {
  reset(); const h = makeHost(); h.signInA(); const dr = openDraftSession(h.ctx);
  saveDraft("HW-1", { area: "x".repeat(5000), address: "y".repeat(5000) }, dr, { now: 1 });
  assert.equal(loadDraft("HW-1", dr, { now: 2 }).area.length, 600);
  assert.equal(sess.mem.get(DRAFT_KEY).includes("y".repeat(20)), false);
});
test("legacy v1 draft is purged on load, save and clear", () => {
  reset(); const h = makeHost(); h.signInA(); const dr = openDraftSession(h.ctx);
  sess.mem.set(LEGACY_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, address: "12 Lane" }));
  assert.equal(loadDraft("HW-1", dr, { now: 1500 }), null); assert.equal(sess.mem.has(LEGACY_KEY), false);
});
test("missing/garbage guard with a present blob is ambiguous -> cleared, never a guest draft", () => {
  reset(); const h = makeHost(); h.signInA(); const dr = openDraftSession(h.ctx);
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, area: "K" })); // no guard
  assert.equal(loadDraft("HW-1", dr, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
  sess.mem.set(DRAFT_KEY, JSON.stringify({ ref: "HW-1", ts: 1000, area: "K" })); sess.mem.set(OWNER_KEY, "garbage");
  assert.equal(loadDraft("HW-1", dr, { now: 1100 }), null); assert.equal(sess.mem.has(DRAFT_KEY), false);
});
test("a remount under the same account (same boundary+epoch) reads its own draft", () => {
  reset(); const h = makeHost(); h.signInA();
  saveDraft("HW-1", { area: "K" }, openDraftSession(h.ctx), { now: 1000 });
  const remount = openDraftSession(h.ctx); // new session object, same live account
  assert.equal(loadDraft("HW-1", remount, { now: 1100 }).area, "K");
});
test("the adapter never reads localStorage (no bearer-token copy): works with localStorage undefined", () => {
  reset(); const hadLocal = "localStorage" in globalThis; const prev = globalThis.localStorage;
  try {
    delete globalThis.localStorage;
    const h = makeHost(); h.signInA(); const dr = openDraftSession(h.ctx);
    assert.ok(saveDraft("HW-1", { area: "K" }, dr, { now: 1000 }));
    assert.equal(loadDraft("HW-1", dr, { now: 1100 }).area, "K");
  } finally { if (hadLocal) globalThis.localStorage = prev; }
});
test("openDraftSession pins the origin once: an A session denied after B is still denied on a later guest state", () => {
  reset(); const h = makeHost(); h.signInA(); const dr = openDraftSession(h.ctx);
  saveDraft("HW-1", { area: "K" }, dr, { now: 1000 }); h.signInB();
  assert.equal(saveDraft("HW-1", { area: "x" }, dr, { now: 1100 }), false);
  h.guestConfirmed(); // even if the host later reports confirmed guest, the A-origin caller never becomes a guest writer
  assert.equal(saveDraft("HW-1", { area: "y" }, dr, { now: 1200 }), false);
});
