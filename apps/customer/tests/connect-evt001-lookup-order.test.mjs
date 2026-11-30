// EVT001 (R6): two lookups in the SAME account arrive in whatever order the network returns them, not in click order.
// The screen shows the event of the newest lookup, and an older response — success or rejection — never replaces it.
// The host account fence cannot cover this: both reads here are made by the same live account.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };

async function mountDiscover(boundary = A) {
  const { installDom, find, dispatch } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const { CONNECT_EVENTS } = await loadModule("./src/v8/zen/home/extra/connectEvents.jsx");
  const { act, createElement: h } = React;
  const calls = [];
  const pending = new Map();
  const api = (path) => {
    if (path.endsWith("/mine")) return Promise.resolve({ rows: [] });
    const code = decodeURIComponent(path.split("code=")[1] || "");
    calls.push(code);
    return new Promise((resolve, reject) => { pending.set(code, { resolve, reject }); });
  };
  const ctx = { user, sessionBoundary: boundary, api, requireLogin() {}, isLiveInstance: () => true, isCurrentBoundary: (b) => b === boundary };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
  const input = () => find(container, (n) => n.nodeType === 1 && n.tagName === "INPUT");
  const form = () => find(container, (n) => n.nodeType === 1 && n.tagName === "FORM");
  const type = async (value) => {
    // The mini DOM keeps no input value tracker, so React's change plugin cannot see a typed value. Call the same
    // onChange prop React would call, with the value React would hand it.
    const field = input();
    const key = Object.keys(field).find((k) => k.startsWith("__reactProps"));
    await act(async () => { field[key].onChange({ target: { value } }); });
  };
  const submit = async () => { await act(async () => { dispatch(container, form(), "submit"); }); await flush(); };
  const render = async (c) => { await act(async () => { root.render(h(CONNECT_EVENTS.EVT001, { ctx: c, params: {}, back() {}, go() {} })); }); await flush(); };
  await render(ctx);
  return { act, root, container, document, calls, pending, flush, type, submit, render, api };
}

const EVENT = (code, title) => ({ item: { code, title, organisation: title.split(" ")[0], going: 3, capacity: 20, starts_at: "2026-12-05T10:00", ends_at: "2026-12-05T12:00" } });
const close = async (m) => { await m.act(async () => { m.root.unmount(); m.document.body.removeChild(m.container); }); };

test("a lookup that resolves after a newer one never replaces the event on screen", async () => {
  const m = await mountDiscover();
  await m.type("EVT-AAA111"); await m.submit();
  await m.type("EVT-BBB222"); await m.submit();
  assert.deepEqual(m.calls, ["EVT-AAA111", "EVT-BBB222"], "both lookups reached the server, oldest first");

  m.pending.get("EVT-BBB222").resolve(EVENT("EVT-BBB222", "Beta summit"));
  await m.flush();
  assert.match(m.container.textContent, /Beta summit/, "the newest lookup shows its event");

  m.pending.get("EVT-AAA111").resolve(EVENT("EVT-AAA111", "Alpha picnic"));
  await m.flush();
  assert.match(m.container.textContent, /Beta summit/, "the late older response does not take the screen");
  assert.doesNotMatch(m.container.textContent, /Alpha picnic/, "the event of the earlier lookup stays off the screen");
  await close(m);
});

test("a late rejection from an earlier lookup neither clears nor replaces the newer event", async () => {
  const m = await mountDiscover();
  await m.type("EVT-CCC333"); await m.submit();
  await m.type("EVT-DDD444"); await m.submit();

  m.pending.get("EVT-DDD444").resolve(EVENT("EVT-DDD444", "Delta meetup"));
  await m.flush();
  assert.match(m.container.textContent, /Delta meetup/);

  m.pending.get("EVT-CCC333").reject(Object.assign(new Error("No event with that code."), { status: 404 }));
  await m.flush();
  assert.match(m.container.textContent, /Delta meetup/, "the newer event survives the older rejection");
  assert.doesNotMatch(m.container.textContent, /No event with that code/, "the stale error is not shown");
  assert.doesNotMatch(m.container.textContent, /didn't load/, "the stale rejection does not report a failed load");
  await close(m);
});

test("a lookup started under account A never lands under account B", async () => {
  const m = await mountDiscover(A);
  await m.type("EVT-EEE555"); await m.submit();
  assert.deepEqual(m.calls, ["EVT-EEE555"]);

  const ctxB = { user, sessionBoundary: B, api: m.api, requireLogin() {}, isLiveInstance: () => true, isCurrentBoundary: (b) => b === B };
  await m.render(ctxB);

  m.pending.get("EVT-EEE555").resolve(EVENT("EVT-EEE555", "Echo fair"));
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Echo fair/, "A's event never appears under B");
  await close(m);
});
