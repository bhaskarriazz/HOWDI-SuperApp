// MOVE-ADDR-01 correction (Codex finding 2): saved places must be cleared when an authenticated refresh fails (401 or any
// failure), late/out-of-order answers must never restore an older list, and an account change must never show another
// session's addresses. Pure reducer + the real refreshPlaces() with deferred fake api() calls. No network, no server, no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { INITIAL_PLACES, placesReducer as reduce, refreshPlaces, PLACES_ERROR } from "../src/v8/move/movePlaces.mjs";
let pass = 0; const t = async (n, fn) => { await fn(); pass += 1; console.log("ok -", n); };
const ok = (json) => ({ ok: true, status: 200, json });
const unauth = () => ({ ok: false, status: 401, json: { status: "error", message: "Please sign in to continue." } });
const addr = (id, label) => ({ id, label, address_line1: `${label} street`, city: "Warangal", state: "Telangana", phone: "9000000009", full_name: "X" });
const A1 = { status: "success", addresses: [addr("11111111-1111-4111-8111-111111111111", "Home"), addr("22222222-2222-4222-8222-222222222222", "Office")] };
const B1 = { status: "success", addresses: [addr("33333333-3333-4333-8333-333333333333", "Studio")] };
const names = (s) => s.items.map((p) => p.name);
const quick = (s) => s.items.slice(0, 2).map((p) => p.name); // what the Pickup/Drop shortcut chips render
const run = (actions, s0 = INITIAL_PLACES) => actions.reduce((s, a) => reduce(s, a), s0);
// deferred api(): each call returns a promise the test resolves by hand, in any order
const deferredApi = () => { const calls = []; const api = (method, path) => new Promise((resolve) => calls.push({ method, path, resolve })); return { api, calls }; };
const dispatcher = () => { let state = INITIAL_PLACES; return { dispatch: (a) => { state = reduce(state, a); }, get state() { return state; } }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

await t("initial state renders the loading state, nothing else", async () => {
  assert.deepEqual(INITIAL_PLACES, { items: [], loading: true, error: "", seq: 0, account: null });
});

await t("1. successful load, then an authenticated refresh answers 401 → list cleared, sign-in message kept, no shortcut chips", async () => {
  const items = [{ key: "ADR-A", name: "Home", line1: "x", line2: "", landmark: "", city: "", state: "" }, { key: "ADR-B", name: "Office", line1: "y", line2: "", landmark: "", city: "", state: "" }];
  const loaded = run([{ type: "start", seq: 1, account: "asha" }, { type: "result", seq: 1, account: "asha", ok: true, items, error: "" }]);
  assert.deepEqual(quick(loaded), ["Home", "Office"]); assert.equal(loaded.loading, false); assert.equal(loaded.error, "");
  const refreshing = reduce(loaded, { type: "start", seq: 2, account: "asha" });
  assert.deepEqual(quick(refreshing), ["Home", "Office"], "same-account refresh keeps the current list while loading (unchanged behaviour)");
  assert.equal(refreshing.loading, true);
  const expired = reduce(refreshing, { type: "result", seq: 2, account: "asha", ok: false, items: [], error: "Please sign in to continue." });
  assert.deepEqual(expired.items, [], "stale addresses cleared on 401");
  assert.deepEqual(quick(expired), [], "no stale shortcut chips");
  assert.equal(expired.error, "Please sign in to continue."); assert.equal(expired.loading, false);
  const network = reduce(refreshing, { type: "result", seq: 2, account: "asha", ok: false, items: [], error: "" });
  assert.deepEqual([network.items, network.error], [[], PLACES_ERROR], "any failed refresh clears; default message when the server gave none");
});

await t("2. account / session change → previous account's list disappears immediately; its late answer is ignored", async () => {
  const items = [{ key: "ADR-A", name: "Home" }];
  const asha = run([{ type: "start", seq: 1, account: "asha" }, { type: "result", seq: 1, account: "asha", ok: true, items, error: "" }]);
  const switching = reduce(asha, { type: "start", seq: 2, account: "ravi" });
  assert.deepEqual(switching.items, [], "cleared the moment a refresh starts for another account"); assert.equal(switching.error, ""); assert.equal(switching.loading, true);
  const lateAsha = reduce(switching, { type: "result", seq: 1, account: "asha", ok: true, items, error: "" });
  assert.equal(lateAsha, switching, "old account's late success is ignored (no state change)");
  const wrongAccountSameSeq = reduce(switching, { type: "result", seq: 2, account: "asha", ok: true, items, error: "" });
  assert.equal(wrongAccountSameSeq, switching, "an answer tagged with another account is ignored even with the current sequence");
  const ravi = reduce(switching, { type: "result", seq: 2, account: "ravi", ok: true, items: [{ key: "ADR-S", name: "Studio" }], error: "" });
  assert.deepEqual(names(ravi), ["Studio"]);
  const explicit = reduce(ravi, { type: "account", account: "meena" });
  assert.deepEqual(explicit, { ...INITIAL_PLACES, account: "meena" }, "explicit account change resets everything");
  assert.equal(reduce(ravi, { type: "account", account: "ravi" }), ravi, "same account: no change");
});

await t("3. failed refresh followed by a stale success → list stays cleared; out-of-order successes keep the latest", async () => {
  const items1 = [{ key: "ADR-A", name: "Home" }];
  const s = run([{ type: "start", seq: 1, account: "asha" }, { type: "start", seq: 2, account: "asha" }]);
  const failed2 = reduce(s, { type: "result", seq: 2, account: "asha", ok: false, items: [], error: "Saved addresses could not be loaded." });
  assert.deepEqual(failed2.items, []); assert.equal(failed2.loading, false);
  const late1 = reduce(failed2, { type: "result", seq: 1, account: "asha", ok: true, items: items1, error: "" });
  assert.equal(late1, failed2, "the earlier request's success cannot resurrect the list after the newer refresh failed");
  const outOfOrder = run([{ type: "start", seq: 1, account: "asha" }, { type: "start", seq: 2, account: "asha" },
    { type: "result", seq: 2, account: "asha", ok: true, items: [{ key: "ADR-N", name: "Newest" }], error: "" },
    { type: "result", seq: 1, account: "asha", ok: true, items: [{ key: "ADR-O", name: "Older" }], error: "" }]);
  assert.deepEqual(names(outOfOrder), ["Newest"], "older answer arriving last is ignored");
  assert.equal(reduce(failed2, { type: "nonsense" }), failed2); assert.equal(reduce(failed2, undefined), failed2);
});

await t("4. end-to-end with the real refreshPlaces(): success, then 401 refresh; the earlier slow success never comes back", async () => {
  const { api, calls } = deferredApi(); const d = dispatcher(); const seqRef = { current: 0 };
  const boundary = () => "SES-1-ASHA"; // fixed session for this test; C3 session changes are covered in move-session-boundary.test.mjs
  const first = refreshPlaces({ api, dispatch: d.dispatch, seqRef, boundary });
  assert.equal(d.state.loading, true); assert.equal(calls.length, 1); assert.deepEqual([calls[0].method, calls[0].path], ["GET", "/api/addresses/me"]);
  calls[0].resolve(ok(A1)); await first;
  assert.deepEqual(quick(d.state), ["Home", "Office"]); assert.equal(d.state.loading, false);
  const slow = refreshPlaces({ api, dispatch: d.dispatch, seqRef, boundary });   // seq 2, will answer late with stale data
  const retry = refreshPlaces({ api, dispatch: d.dispatch, seqRef, boundary });  // seq 3, answers first with 401
  assert.equal(calls.length, 3);
  calls[2].resolve(unauth()); await retry;
  assert.deepEqual(d.state.items, [], "401 cleared the list"); assert.equal(d.state.error, "Please sign in to continue."); assert.equal(d.state.loading, false);
  assert.deepEqual(quick(d.state), [], "no stale shortcut chips after the failure");
  calls[1].resolve(ok(A1)); await slow; await tick();
  assert.deepEqual(d.state.items, [], "the slow earlier success is ignored: nothing restored"); assert.equal(d.state.error, "Please sign in to continue.");
});

await t("5. end-to-end session switch mid-flight: the other session's addresses never appear", async () => {
  const { api, calls } = deferredApi(); const d = dispatcher(); const seqRef = { current: 0 };
  let session = "SES-1-ASHA"; const boundary = () => session;
  const ashaLoad = refreshPlaces({ api, dispatch: d.dispatch, seqRef, boundary }); // in flight under Asha's session
  session = "SES-2-RAVI";                                                          // Ravi signs in before Asha's answer
  const raviLoad = refreshPlaces({ api, dispatch: d.dispatch, seqRef, boundary });
  assert.deepEqual(d.state.items, []); assert.equal(d.state.account, "SES-2-RAVI");
  calls[0].resolve(ok(A1)); await ashaLoad; await tick();
  assert.deepEqual(d.state.items, [], "Asha's late answer is not shown to Ravi"); assert.equal(d.state.account, "SES-2-RAVI");
  assert.equal(calls.length, 2, "the discarded answer did not trigger an extra fetch while a newer refresh was already in flight");
  calls[1].resolve(ok(B1)); await raviLoad;
  assert.deepEqual(names(d.state), ["Studio"]); assert.equal(d.state.loading, false);
  const dto = JSON.stringify(d.state); assert.equal(dto.includes("9000000009"), false); assert.equal(dto.includes("1111-4111"), false, "no phone or raw id in state");
});

await t("Rides.jsx uses the guarded state; V8Move passes the session boundary; visuals untouched", async () => {
  const jsx = readFileSync(fileURLToPath(new URL("../src/v8/works/Rides.jsx", import.meta.url)), "utf8");
  assert.match(jsx, /useReducer\(placesReducer, INITIAL_PLACES\)/);
  assert.match(jsx, /refreshPlaces\(\{ api, dispatch: dispatchPlaces, seqRef: placesSeq, boundary: sessionBoundary \}\)/);
  assert.match(jsx, /\[api, sessionBoundary, sessionKey\]\)/, "loadPlaces re-created on a session change so the effect reloads");
  assert.doesNotMatch(jsx, /accountKey|public_username|\.username\b/, "no username-derived account key anywhere in the screen");
  assert.doesNotMatch(jsx, /setPlaces\(|setPlacesError\(|setPlacesLoading\(/);
  assert.match(jsx, /const quick = places\.slice\(0, 2\);/, "shortcut chips still derive from the (now guarded) list");
  for (const s of ["Loading saved addresses…", "No saved addresses yet.", "{placesError} <button type=\"button\" onClick={onRetryPlaces}>Retry</button>", "Saved places", "From your HOWDI address book."]) assert.ok(jsx.includes(s), s);
  const move = readFileSync(fileURLToPath(new URL("../src/v8/move/V8Move.jsx", import.meta.url)), "utf8");
  assert.match(move, /sessionBoundary=\{sessionBoundary\}/);
  assert.match(move, /createSessionBoundary\(/);
  assert.doesNotMatch(move, /accountKeyOf|public_username|\.username\b|user\.id\b/, "no username or internal id used as the boundary");
});

console.log(`move-places-state: ${pass} passed`);
