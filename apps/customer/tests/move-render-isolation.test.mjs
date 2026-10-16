// C4 (Codex finding, 2026-10-14): previously loaded saved addresses could reach a committed React render after the session
// boundary changed but before the passive effect cleared the reducer state. Lifecycle-level controls: the REAL Rides screen
// is mounted with react-dom/client (React 19) on a minimal test DOM and driven only the way the app drives it — a parent
// re-render after the stored session changed, the window `storage` / `online` events, clicks on its own buttons, and server
// answers arriving late. Nothing here calls refreshPlaces() by hand.
//   * A probe sibling records the committed DOM in the LAYOUT phase of every parent-driven commit: after React's DOM
//     mutations and before any passive effect of that commit runs — exactly the moment Codex's finding is about.
//   * The test DOM records every node insertion and text update, so "A's text was never (re)introduced into the DOM after
//     the switch" is asserted at the mutation level, independent of effect timing.
// No network, no browser, no new dependency.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installDom, serialize, find, dispatch } from "./lib/mini-dom.mjs";
const { document } = installDom(); // before react-dom is imported
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const M = await import("../src/v8/move/movePlaces.mjs");
const { createSessionBoundary, INITIAL_PLACES, PLACES_NO_SESSION, PLACES_ERROR, placesReducer } = M;
const visiblePlaces = M.visiblePlaces; // read as a property so this file also loads on the pre-C4 tree (negative control: the lifecycle controls must then fail)
const Rides = (await loadModule("./src/v8/works/Rides.jsx")).default;
const { act, createElement: h, useState, useLayoutEffect } = React;

let pass = 0; const t = async (n, fn) => { await fn(); pass += 1; console.log("ok -", n); };
const realSetInterval = globalThis.setInterval; globalThis.setInterval = () => 0; // the screen's 15 s refresh / 1 s clock never tick here
process.on("exit", () => { globalThis.setInterval = realSetInterval; });

// ---- simulated App auth store (token minted per sign-in; headers exactly as customerSessionHeaders() builds them)
let mint = 0; const tokenFor = (label) => `tok-${label}-${String(++mint).padStart(4, "0")}-${"a1b2c3d4e5f6a7b8c9d0e1f2".repeat(2)}`;
function authStore() {
  let token = ""; const issued = [];
  return { getAuthHeaders: () => (token ? { Authorization: `Bearer ${token}` } : {}), login: (l) => { token = tokenFor(l); issued.push(token); }, logout: () => { token = ""; }, issued: () => issued };
}
// ---- fake server: rides config/data answer at once (data can be made to fail once); the address book answers only when the
// test says so, with the addresses of the session that sent the request
const CONFIG = { zone: "Warangal", modes: [{ name: "Bike", enabled: true }, { name: "Auto", enabled: true }, { name: "Women Special", enabled: false, reason: "No eligible drivers yet" }] };
const DATA = { rides: [], applications: [], notices: [] };
const BOOK = {
  A: { status: "success", addresses: [{ id: "aaaaaaaa-1111-4111-8111-111111111111", label: "A Home", address_line1: "1 A Lane", city: "Warangal", state: "TS", phone: "9000000001", full_name: "User A" }] },
  B: { status: "success", addresses: [{ id: "bbbbbbbb-2222-4222-8222-222222222222", label: "B Studio", address_line1: "2 B Road", city: "Hyderabad", state: "TS", phone: "9000000002", full_name: "User B" }] },
};
const A_TEXT = ["A Home", "1 A Lane"], B_TEXT = ["B Studio", "2 B Road"];
function fakeServer(store) {
  const book = []; const srv = { book, failRidesOnce: false };
  srv.api = (method, path) => new Promise((resolve) => {
    if (path.startsWith("/api/v8/rides")) {
      if (!path.endsWith("/config") && srv.failRidesOnce) { srv.failRidesOnce = false; return resolve({ ok: false, status: 500, json: { code: "ERROR", message: "Could not load rides." } }); }
      return resolve({ ok: true, status: 200, json: path.endsWith("/config") ? CONFIG : DATA });
    }
    const m = String(store.getAuthHeaders().Authorization || "").match(/^Bearer tok-([A-Z]+)-/);
    book.push({ method, path, who: m ? m[1] : null, resolve, done: false });
  });
  srv.answer = async (i, kind = "ok") => { const c = book[i]; c.done = true; await act(async () => { c.resolve(kind === "ok" ? { ok: true, status: 200, json: BOOK[c.who] } : kind === "401" ? { ok: false, status: 401, json: { status: "error", message: "Please sign in to continue." } } : { ok: false, status: 0, json: {} }); }); };
  srv.pending = () => book.filter((c) => !c.done);
  return srv;
}
// ---- harness: the real screen plus a probe that snapshots the committed DOM in the layout phase (before passive effects)
const isButton = (n, text) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text;
function mount(store) {
  const srv = fakeServer(store); const boundary = createSessionBoundary(store.getAuthHeaders);
  const container = document.createElement("div"); document.body.appendChild(container);
  const commits = []; const inserted = []; let rerender = null;
  document.onMutate = (kind, node) => { if (kind === "insert" || kind === "text") inserted.push(node.textContent); };
  function Probe() { useLayoutEffect(() => { commits.push({ text: container.textContent, html: serialize(container), fetches: srv.book.length }); }); return null; }
  function Harness() { const [, setTick] = useState(0); rerender = () => setTick((x) => x + 1); return [h(Rides, { key: "rides", api: srv.api, sessionBoundary: boundary, nav() {}, onOpenAddresses() {} }), h(Probe, { key: "probe" })]; }
  const root = createRoot(container);
  const click = (pred) => act(async () => { const el = find(container, pred); assert.ok(el, "button to click exists"); dispatch(container, el, "click"); });
  return {
    srv, boundary, container, commits, inserted, root,
    text: () => container.textContent, html: () => serialize(container),
    render: () => act(async () => { root.render(h(Harness)); }),
    rerender: () => act(async () => { rerender(); }),                                   // App re-rendering the screen after a login/logout
    storage: () => act(async () => { globalThis.dispatchWindowEvent("storage"); }),   // another tab changed the stored session
    online: () => act(async () => { globalThis.dispatchWindowEvent("online"); }),     // connectivity regained → the screen reloads rides
    openSaved: () => click((n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.getAttribute("aria-expanded") !== null && n.textContent.includes("Saved")),
    retryRides: () => click((n) => isButton(n, "Retry") && /ERROR ·/.test(n.parentNode.textContent)),          // the rides alert's Retry: load() + loadPlaces()
    retryPlaces: () => click((n) => isButton(n, "Retry") && /sign in|could not be loaded/i.test(n.parentNode.textContent) && !/ERROR ·/.test(n.parentNode.textContent)),
    unmount: () => act(async () => { root.unmount(); }).then(() => { document.onMutate = null; document.body.removeChild(container); }),
  };
}
const none = (text, words, msg) => { for (const w of words) assert.equal(text.includes(w), false, `${msg}: "${w}" is present`); };
const all = (text, words, msg) => { for (const w of words) assert.equal(text.includes(w), true, `${msg}: "${w}" is missing`); };
const noSecrets = (html, store) => { for (const tok of store.issued()) assert.equal(html.includes(tok), false, "session token in DOM"); assert.doesNotMatch(html, /tok-|Bearer|SES-|9000000|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/i, "no token, boundary key, phone or raw address id in the DOM"); };
const neverInserted = (s, from, words, msg) => { for (const text of s.inserted.slice(from)) none(text, words, msg); };

await t("scaffold control: the real screen mounts, loads A's addresses under A's session and renders them (chips and opened list)", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render();
  assert.equal(s.srv.book.length, 1, "mount effect issued one address-book request"); assert.equal(s.srv.book[0].who, "A"); assert.equal(s.srv.book[0].path, "/api/addresses/me");
  none(s.text(), [...A_TEXT, ...B_TEXT], "nothing before the answer"); assert.equal(s.commits.length, 1);
  await s.srv.answer(0);
  all(s.text(), ["A Home"], "shortcut chip"); none(s.text(), B_TEXT, "no B");
  await s.openSaved(); all(s.text(), A_TEXT, "opened list shows name and address text"); noSecrets(s.html(), store);
  await s.unmount();
});

await t("control (Codex finding): A loaded, boundary changes to B, parent re-renders — the FIRST committed render holds zero A addresses, before any effect ran", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render(); await s.srv.answer(0); await s.openSaved(); all(s.text(), A_TEXT, "precondition: A visible");
  const commitsBefore = s.commits.length, fetchesBefore = s.srv.book.length, from = s.inserted.length;
  store.login("B");                 // App stores B's session; no refresh is invoked, no storage event — only a re-render follows
  await s.rerender();
  const first = s.commits[commitsBefore];
  assert.ok(first, "the parent-driven commit was captured");
  console.log(`  first commit after the switch: requests issued ${first.fetches} (was ${fetchesBefore}, i.e. no effect had run) · contains "A Home": ${first.text.includes("A Home")} · contains "1 A Lane": ${first.text.includes("1 A Lane")}`);
  none(first.text, A_TEXT, "first committed render after the boundary change");
  assert.equal(first.fetches, fetchesBefore, "captured before any passive effect ran: no new request had been issued yet");
  assert.equal(first.text.includes("Loading saved addresses…"), true, "the opened list shows the loading state for the new session, not the old list");
  neverInserted(s, from, A_TEXT, "no DOM insertion after the boundary change carried A");
  none(s.text(), A_TEXT, "after effects"); assert.equal(s.srv.book.length, fetchesBefore + 1, "then exactly one refresh for the new session"); assert.equal(s.srv.book.at(-1).who, "B");
  await s.srv.answer(s.srv.book.length - 1);
  all(s.text(), B_TEXT, "B's own addresses"); none(s.text(), A_TEXT, "never A"); noSecrets(s.html(), store);
  await s.unmount();
});

await t("control: logout — the first unauthenticated render holds zero previous addresses, fails closed and sends no request", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render(); await s.srv.answer(0); await s.openSaved(); all(s.text(), A_TEXT, "precondition: A visible");
  const commitsBefore = s.commits.length, fetchesBefore = s.srv.book.length, from = s.inserted.length;
  store.logout(); await s.rerender();
  const first = s.commits[commitsBefore];
  none(first.text, A_TEXT, "first unauthenticated render"); assert.equal(first.fetches, fetchesBefore);
  assert.equal(first.text.includes(PLACES_NO_SESSION), true, "fail-closed message rendered synchronously");
  neverInserted(s, from, A_TEXT, "no DOM insertion after logout carried A");
  assert.equal(s.srv.book.length, fetchesBefore, "no address-book request without a session"); none(s.text(), A_TEXT, "after effects");
  await s.unmount();
});

await t("control: same-account session replacement — the first render holds zero previous addresses; the new session reloads its own", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render(); await s.srv.answer(0); await s.openSaved(); all(s.text(), A_TEXT, "precondition: A visible");
  const commitsBefore = s.commits.length, fetchesBefore = s.srv.book.length, from = s.inserted.length;
  store.login("A");                 // same account, new token (signed in again)
  await s.rerender();
  const first = s.commits[commitsBefore];
  none(first.text, A_TEXT, "first render under the replaced session"); assert.equal(first.fetches, fetchesBefore);
  neverInserted(s, from, A_TEXT, "nothing of the previous session was re-inserted before the new session answered");
  assert.equal(s.srv.book.length, fetchesBefore + 1, "one refresh for the new session"); assert.equal(s.srv.book.at(-1).who, "A");
  await s.srv.answer(s.srv.book.length - 1); all(s.text(), A_TEXT, "reloaded by the new session's own answer"); noSecrets(s.html(), store);
  await s.unmount();
});

await t("control: a stale asynchronous response (issued under A, answered after the switch to B) never reaches the DOM", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render(); await s.openSaved();                 // A's mount request is in flight (not answered)
  assert.equal(s.srv.pending().length, 1); assert.equal(s.srv.pending()[0].who, "A");
  const from = s.inserted.length;
  store.login("B"); await s.rerender();                  // boundary changes while A's answer is outstanding
  none(s.text(), A_TEXT, "nothing of A");
  await s.srv.answer(0);                                 // A's late answer arrives now
  neverInserted(s, from, A_TEXT, "A's late answer never produced a DOM insertion");
  none(s.text(), A_TEXT, "still nothing of A");
  const forB = s.srv.book.filter((c) => c.who === "B"); assert.ok(forB.length >= 1, "refresh issued for B");
  for (const c of forB) if (!c.done) await s.srv.answer(s.srv.book.indexOf(c));
  all(s.text(), B_TEXT, "B's addresses"); none(s.text(), A_TEXT, "never A"); noSecrets(s.html(), store);
  await s.unmount();
});

await t("control: another tab signs in as B (storage event, no parent re-render) — A disappears before any request and B loads its own", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render(); await s.srv.answer(0); await s.openSaved(); all(s.text(), A_TEXT, "precondition: A visible");
  const fetchesBefore = s.srv.book.length, from = s.inserted.length;
  store.login("B"); await s.storage();
  neverInserted(s, from, A_TEXT, "no DOM insertion after the storage event carried A");
  none(s.text(), A_TEXT, "A cleared"); assert.equal(s.srv.book.at(-1).who, "B"); assert.ok(s.srv.book.length > fetchesBefore);
  await s.srv.answer(s.srv.book.length - 1); all(s.text(), B_TEXT, "B's addresses"); none(s.text(), A_TEXT, "never A");
  await s.unmount();
});

await t("control (C2 in the real screen): a same-session refresh answering 401, then a network failure, clears the rendered list; a later success restores it", async () => {
  const store = authStore(); store.login("A"); const s = mount(store);
  await s.render(); await s.srv.answer(0); await s.openSaved(); all(s.text(), A_TEXT, "precondition: A visible");
  await s.storage(); assert.equal(s.srv.book.length, 1, "storage event with an unchanged session: no refresh, nothing cleared"); all(s.text(), A_TEXT, "unchanged");
  s.srv.failRidesOnce = true; await s.online();          // rides reload fails → the rides alert offers Retry (load + loadPlaces)
  await s.retryRides(); assert.equal(s.srv.book.length, 2, "Retry refreshed the address book under the same session"); all(s.text(), ["A Home", "Loading saved addresses…"], "same-session refresh: chips keep the current list while the list section shows loading (unchanged C2 behaviour)");
  await s.srv.answer(1, "401");
  none(s.text(), A_TEXT, "401 cleared the rendered list and chips"); all(s.text(), ["Please sign in to continue."], "server message kept");
  await s.retryPlaces(); await s.srv.answer(2, "ok"); all(s.text(), A_TEXT, "legitimate success under the same session restores");
  s.srv.failRidesOnce = true; await s.online(); await s.retryRides(); await s.srv.answer(3, "network");
  none(s.text(), A_TEXT, "network failure cleared"); all(s.text(), [PLACES_ERROR], "default message"); noSecrets(s.html(), store);
  await s.unmount();
});

await t("visiblePlaces(): pure projection — no boundary fails closed; another boundary shows nothing; only the exact boundary shows its state", async () => {
  const loaded = placesReducer(placesReducer(INITIAL_PLACES, { type: "start", seq: 1, account: "SES-1-x" }), { type: "result", seq: 1, account: "SES-1-x", ok: true, items: [{ key: "ADR-1", name: "A Home" }], error: "" });
  assert.deepEqual(visiblePlaces(loaded, null), { items: [], loading: false, error: PLACES_NO_SESSION, current: false });
  assert.deepEqual(visiblePlaces(loaded, undefined), { items: [], loading: false, error: PLACES_NO_SESSION, current: false });
  assert.deepEqual(visiblePlaces(loaded, "SES-2-y"), { items: [], loading: true, error: "", current: false }, "state of another boundary is invisible");
  assert.deepEqual(visiblePlaces(loaded, "SES-1-x"), { items: loaded.items, loading: false, error: "", current: true });
  assert.deepEqual(visiblePlaces(INITIAL_PLACES, "SES-1-x"), { items: [], loading: true, error: "", current: false }, "nothing loaded yet for this boundary");
  assert.deepEqual(visiblePlaces(undefined, "SES-1-x").items, []);
  const failed = placesReducer(placesReducer(loaded, { type: "start", seq: 2, account: "SES-1-x" }), { type: "result", seq: 2, account: "SES-1-x", ok: false, items: [], error: "Please sign in to continue." });
  assert.deepEqual(visiblePlaces(failed, "SES-1-x"), { items: [], loading: false, error: "Please sign in to continue.", current: true }, "C2 failure clearing is passed through unchanged");
});

await t("sources: Rides projects through visiblePlaces() before deriving places, discards previous-boundary state in render; chips still derive from the guarded list", async () => {
  const jsx = readFileSync(fileURLToPath(new URL("../src/v8/works/Rides.jsx", import.meta.url)), "utf8");
  const projection = jsx.indexOf("const visible = visiblePlaces(placesState, sessionKey);"), derive = jsx.indexOf("const places = visible.items, placesLoading = visible.loading, placesError = visible.error;");
  assert.ok(projection > 0 && derive > projection, "places are derived only from the projection");
  assert.match(jsx, /if \(placesState\.account !== null && placesState\.account !== sessionKey\) dispatchPlaces\(\{ type: 'account', account: sessionKey \}\);/, "render-phase discard of a previous boundary's state");
  assert.doesNotMatch(jsx, /placesState\.items|placesState\.loading|placesState\.error/, "nothing render-facing reads the reducer state directly");
  assert.match(jsx, /const quick = places\.slice\(0, 2\);/);
  assert.doesNotMatch(jsx, /accountKey|public_username|\.username\b|howdiSessionToken|localStorage/);
  assert.doesNotMatch(jsx, /\{sessionKey\}/, "the boundary key is never rendered");
  const mod = readFileSync(fileURLToPath(new URL("../src/v8/move/movePlaces.mjs", import.meta.url)), "utf8");
  assert.match(mod, /export function visiblePlaces\(state, boundary\)/);
});

console.log(`move-render-isolation: ${pass} passed`);
