// C3 (Codex finding, 2026-10-14): Move's saved-places boundary must be the authenticated session, never usernames.
// Negative controls against the real createSessionBoundary() + refreshPlaces() + placesReducer with a simulated App auth
// store (localStorage-style token + getAuthHeaders exactly as App.jsx builds them) and a fake server that answers each
// request with the addresses of the session that issued it. No network, no React, no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { INITIAL_PLACES, placesReducer as reduce, refreshPlaces, createSessionBoundary, sessionDigestOf, NO_SESSION_BOUNDARY, PLACES_NO_SESSION, PLACES_ERROR } from "../src/v8/move/movePlaces.mjs";
let pass = 0; const t = async (n, fn) => { await fn(); pass += 1; console.log("ok -", n); };
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---- simulated App auth store: what App.jsx does on login / logout / session replacement
// every sign-in mints a fresh session token (createUserSession on the server); ≥ 40 chars like the real ones
let mint = 0; const tokenFor = (label, n = ++mint) => `tok-${label}-${String(n).padStart(4, "0")}-${"a1b2c3d4e5f6a7b8c9d0e1f2".repeat(2)}`;
function authStore() {
  let token = ""; const issued = []; // localStorage.howdiSessionToken; every token ever issued (for leak checks)
  return {
    getAuthHeaders: () => (token ? { Authorization: `Bearer ${token}` } : {}), // identical to customerSessionHeaders()
    login: (label) => { token = tokenFor(label); issued.push(token); }, logout: () => { token = ""; }, token: () => token, issued: () => issued,
  };
}
// ---- fake server: each request is answered with the addresses of the session that sent it; resolution is manual
const BOOK = {
  A: { status: "success", addresses: [{ id: "aaaaaaaa-1111-4111-8111-111111111111", label: "A Home", address_line1: "1 A Lane", city: "Warangal", state: "TS", phone: "9000000001", full_name: "User A" }] },
  B: { status: "success", addresses: [{ id: "bbbbbbbb-2222-4222-8222-222222222222", label: "B Studio", address_line1: "2 B Road", city: "Hyderabad", state: "TS", phone: "9000000002", full_name: "User B" }] },
  C: { status: "success", addresses: [{ id: "cccccccc-3333-4333-8333-333333333333", label: "C Office", address_line1: "3 C Street", city: "Nizamabad", state: "TS", phone: "9000000003", full_name: "User C" }] },
};
function fakeServer(store) {
  const calls = [];
  const api = (method, path) => new Promise((resolve) => {
    const m = String((store.getAuthHeaders().Authorization || "")).match(/^Bearer tok-([A-Z0-9]+)-/);
    calls.push({ method, path, who: m ? m[1] : null, resolve });
  });
  const answer = (i, kind) => {
    const c = calls[i];
    if (kind === "ok") c.resolve({ ok: true, status: 200, json: BOOK[c.who] });
    else if (kind === "401") c.resolve({ ok: false, status: 401, json: { status: "error", message: "Please sign in to continue." } });
    else c.resolve({ ok: false, status: 0, json: {} });
  };
  return { api, calls, answer };
}
const screen = (store) => { // the Move screen's places state driven by the real boundary + refresh
  let state = INITIAL_PLACES; const dispatch = (a) => { state = reduce(state, a); };
  const boundary = createSessionBoundary(store.getAuthHeaders); const seqRef = { current: 0 }; const srv = fakeServer(store);
  return { get state() { return state; }, boundary, srv, refresh: () => refreshPlaces({ api: srv.api, dispatch, seqRef, boundary }), chips: () => state.items.slice(0, 2).map((p) => p.name) };
};
const noSecrets = (st, store) => {
  const s = JSON.stringify(st);
  for (const tok of store.issued()) assert.equal(s.includes(tok), false, "session token never in state");
  assert.doesNotMatch(s, /tok-|Bearer|9000000|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/i, "no token, phone or raw address id in state");
};

await t("sessionDigestOf: null without a session or with a malformed header; stable, distinct and non-reversible with one", async () => {
  for (const h of [undefined, null, {}, { Authorization: "" }, { Authorization: "Basic abc" }, { Authorization: "Bearer" }, { Authorization: "Bearer short" }, { authorization: "Token xyz" }, "nonsense", () => { throw new Error("storage unavailable"); }]) {
    assert.equal(sessionDigestOf(h), null, JSON.stringify(String(h)));
  }
  const tA = tokenFor("A", 1), tB = tokenFor("B", 1), tA2 = tokenFor("A", 2);
  const d1 = sessionDigestOf({ Authorization: `Bearer ${tA}` }), d1b = sessionDigestOf(() => ({ authorization: `bearer ${tA}` })), d2 = sessionDigestOf({ Authorization: `Bearer ${tB}` }), d3 = sessionDigestOf({ Authorization: `Bearer ${tA2}` });
  assert.match(d1, /^[0-9a-f]{16}$/); assert.equal(d1, d1b, "deterministic, header-name and scheme case-insensitive"); assert.notEqual(d1, d2); assert.notEqual(d1, d3, "a new token of the same account is a new digest");
  assert.equal(tA.includes(d1), false); assert.equal(d1.includes("tok-"), false);
  assert.equal(NO_SESSION_BOUNDARY(), null);
});

await t("createSessionBoundary: null with no session; generation advances on every observed change, not on repeated reads", async () => {
  const store = authStore(); const b = createSessionBoundary(store.getAuthHeaders);
  assert.equal(b(), null); assert.equal(b(), null);
  store.login("A"); const kA = b(); assert.match(kA, /^SES-2-[0-9a-f]{16}$/); assert.equal(b(), kA, "same session, same boundary");
  store.logout(); assert.equal(b(), null);
  store.login("A"); const kA2 = b(); assert.notEqual(kA2, kA, "a new session of the same account is a new boundary (new token and new generation)");
  store.login("B"); const kB = b(); assert.notEqual(kB, kA2); assert.match(kB, /^SES-5-/);
});

await t("control: two distinct users with NO usernames get distinct boundaries and never see each other's addresses", async () => {
  const store = authStore(); const s = screen(store);
  store.login("A"); let p = s.refresh(); s.srv.answer(0, "ok"); await p;
  assert.deepEqual(s.chips(), ["A Home"]); const kA = s.state.account;
  store.logout(); store.login("B"); // no username involved anywhere: the token alone separates them
  p = s.refresh(); assert.deepEqual(s.state.items, [], "cleared the moment the new session's refresh starts"); assert.notEqual(s.state.account, kA);
  s.srv.answer(1, "ok"); await p; assert.deepEqual(s.chips(), ["B Studio"]); noSecrets(s.state, store);
});

await t("control: two accounts with colliding public/legacy username strings are still separated (usernames play no part)", async () => {
  const store = authStore(); const s = screen(store);
  // both accounts would have produced the key "same_name" under the old public_username || username rule
  const usersWithSameName = [{ public_username: "same_name" }, { username: "same_name" }]; assert.equal(usersWithSameName.length, 2);
  store.login("A"); let p = s.refresh(); s.srv.answer(0, "ok"); await p; const kA = s.state.account;
  store.login("B"); p = s.refresh(); const kB = s.state.account;
  assert.notEqual(kA, kB, "boundary comes from the session, so identical username strings cannot merge two accounts");
  assert.deepEqual(s.state.items, []); s.srv.answer(1, "ok"); await p; assert.deepEqual(s.chips(), ["B Studio"]);
});

await t("control: logout followed by login to another account — fail closed in between, old answer never restores A", async () => {
  const store = authStore(); const s = screen(store);
  store.login("A"); let p = s.refresh(); s.srv.answer(0, "ok"); await p; assert.deepEqual(s.chips(), ["A Home"]);
  const slowA = s.refresh();                      // A refreshes; the answer will arrive after logout/login
  store.logout();
  let q = s.refresh();                            // signed out: fail closed without a network call
  await q; assert.deepEqual(s.state.items, []); assert.equal(s.state.error, PLACES_NO_SESSION); assert.equal(s.state.account, null);
  assert.equal(s.srv.calls.length, 2, "no request is sent without a session");
  store.login("C"); q = s.refresh(); assert.equal(s.state.account.startsWith("SES-"), true);
  s.srv.answer(1, "ok"); await slowA; await tick(); // A's late answer
  assert.deepEqual(s.state.items, [], "A's late answer is discarded — boundary changed while it was in flight");
  s.srv.answer(2, "ok"); await q; assert.deepEqual(s.chips(), ["C Office"]); noSecrets(s.state, store);
});

await t("control: session replacement for the same account clears the list and reloads under the new boundary", async () => {
  const store = authStore(); const s = screen(store);
  store.login("A"); let p = s.refresh(); s.srv.answer(0, "ok"); await p; const kA1 = s.state.account; assert.deepEqual(s.chips(), ["A Home"]);
  store.login("A");                               // same account, new session token (e.g. signed in again)
  p = s.refresh(); assert.notEqual(s.state.account, kA1); assert.deepEqual(s.state.items, [], "cleared on session replacement");
  s.srv.answer(1, "ok"); await p; assert.deepEqual(s.chips(), ["A Home"], "reloaded from the new session");
});

await t("control: late response from a previous session — discarded, then one fresh refresh for the current session", async () => {
  const store = authStore(); const s = screen(store);
  store.login("A"); const slow = s.refresh(); const kA = s.state.account;   // A's request in flight under A's boundary
  store.login("B");                               // session replaced before the answer (no new refresh triggered yet)
  s.srv.answer(0, "ok"); await tick(); await tick(); // A's late answer arrives; `slow` settles only after the automatic fresh refresh completes
  assert.deepEqual(s.state.items, [], "A's answer never shown"); assert.match(s.state.account, /^SES-/); assert.notEqual(s.state.account, kA, "state now belongs to B's boundary");
  assert.equal(s.srv.calls.length, 2, "exactly one fresh refresh was issued for the new session"); assert.equal(s.srv.calls[1].who, "B");
  s.srv.answer(1, "ok"); await slow; assert.deepEqual(s.chips(), ["B Studio"]);
});

await t("control: missing or invalid authentication identity fails closed — nothing fetched, nothing retained", async () => {
  const store = authStore(); const s = screen(store);
  store.login("A"); let p = s.refresh(); s.srv.answer(0, "ok"); await p; assert.deepEqual(s.chips(), ["A Home"]);
  store.logout(); p = s.refresh(); await p;
  assert.deepEqual(s.state.items, [], "previous data not retained"); assert.equal(s.state.error, PLACES_NO_SESSION); assert.equal(s.state.loading, false);
  assert.equal(s.srv.calls.length, 1, "no network call without a session");
  // a screen whose parent passes no boundary at all also fails closed
  let state = INITIAL_PLACES; await refreshPlaces({ api: () => { throw new Error("must not be called"); }, dispatch: (a) => { state = reduce(state, a); }, seqRef: { current: 0 } });
  assert.deepEqual([state.items, state.error, state.account], [[], PLACES_NO_SESSION, null]);
});

await t("control: successful refresh, then 401, then network failure — each failure clears; nothing stale reappears", async () => {
  const store = authStore(); const s = screen(store);
  store.login("A"); let p = s.refresh(); s.srv.answer(0, "ok"); await p; assert.deepEqual(s.chips(), ["A Home"]);
  p = s.refresh(); s.srv.answer(1, "401"); await p; assert.deepEqual(s.chips(), []); assert.equal(s.state.error, "Please sign in to continue.");
  p = s.refresh(); s.srv.answer(2, "ok"); await p; assert.deepEqual(s.chips(), ["A Home"], "a later success under the same session restores legitimately");
  p = s.refresh(); s.srv.answer(3, "network"); await p; assert.deepEqual(s.chips(), []); assert.equal(s.state.error, PLACES_ERROR); assert.equal(s.state.loading, false);
  noSecrets(s.state, store);
});

await t("sources: Rides defaults to fail-closed, derives the key from the session boundary, and no username/token touches the DTO", async () => {
  const jsx = readFileSync(fileURLToPath(new URL("../src/v8/works/Rides.jsx", import.meta.url)), "utf8");
  assert.match(jsx, /sessionBoundary = NO_SESSION_BOUNDARY/); assert.match(jsx, /const sessionKey = sessionBoundary\(\);/);
  assert.match(jsx, /addEventListener\('storage', onStorage\)/, "cross-tab session change re-derives the boundary");
  assert.doesNotMatch(jsx, /accountKey|public_username|\.username\b|howdiSessionToken|localStorage/);
  const move = readFileSync(fileURLToPath(new URL("../src/v8/move/V8Move.jsx", import.meta.url)), "utf8");
  assert.match(move, /createSessionBoundary\(\(\) => \(hdr\.current \? hdr\.current\(\) : \{\}\)\)/); assert.match(move, /sessionBoundary=\{sessionBoundary\}/);
  assert.doesNotMatch(move, /accountKeyOf|public_username|\.username\b|user\.id\b/);
  const mod = readFileSync(fileURLToPath(new URL("../src/v8/move/movePlaces.mjs", import.meta.url)), "utf8");
  assert.doesNotMatch(mod, /accountKeyOf|\|\| 'me'|user\.username|user\.public_username/);
});

console.log(`move-session-boundary: ${pass} passed`);
