// EVT001 (R7): the "my events" read and the actions on it must survive an account change and an unmount without
// carrying one account's loading state, rows, error or action result into the next one.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };

function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function mount(opts = {}) {
  const { installDom, find, dispatch } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const { CONNECT_EVENTS } = await loadModule("./src/v8/zen/home/extra/connectEvents.jsx");
  const { act, createElement: h } = React;
  const mineCalls = [];
  const posts = [];
  const api = opts.api || ((path) => {
    if (path.endsWith("/mine")) { const d = deferred(); mineCalls.push(d); return d.promise; }
    const d = deferred(); posts.push({ path, ...d }); return d.promise;
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
  let current = null;
  const ctxFor = (boundary) => ({ user, sessionBoundary: boundary, api, requireLogin() {}, isLiveInstance: () => true, isCurrentBoundary: (b) => b === current });
  const render = async (boundary) => { current = boundary; await act(async () => { root.render(h(CONNECT_EVENTS.EVT001, { ctx: ctxFor(boundary), params: {}, back() {}, go() {} })); }); await flush(); };
  const click = async (text) => {
    const node = find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
    assert.ok(node, `a "${text}" control is on screen`);
    await act(async () => { dispatch(container, node, "click"); });
    await flush();
  };
  return { act, root, container, document, mineCalls, posts, flush, render, click };
}

const ROW = (code, title, status) => ({ code, title, status, organisation: title.split(" ")[0], starts_at: "2026-12-05T10:00", venue: null });

test("a signed-in change of account never shows the previous account's rows or its pending load", async () => {
  const m = await mount();
  await m.render(A);
  assert.equal(m.mineCalls.length, 1, "A asks for its own events once");
  assert.match(m.container.textContent, /Sign in|events/i, "the screen is up while A's list loads");

  await m.render(B);
  assert.equal(m.mineCalls.length, 2, "B asks for its own events, not A's answer");

  m.mineCalls[1].resolve({ rows: [ROW("EVT-BBB222", "Beta summit", "registered")] });
  await m.flush();
  assert.match(m.container.textContent, /Beta summit/, "B's own list is shown");

  m.mineCalls[0].resolve({ rows: [ROW("EVT-AAA111", "Alpha picnic", "registered")] });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Alpha picnic/, "A's late answer never appears under B");
  assert.match(m.container.textContent, /Beta summit/, "B's list stays on screen");
  await m.act(async () => { m.root.unmount(); m.document.body.removeChild(m.container); });
});

test("a denied 'my events' response under account A never reports a failed load under account B", async () => {
  const m = await mount();
  await m.render(A);
  await m.render(B);

  m.mineCalls[1].resolve({ rows: [ROW("EVT-BBB222", "Beta summit", "registered")] });
  await m.flush();
  assert.match(m.container.textContent, /Beta summit/);

  m.mineCalls[0].reject(Object.assign(new Error("You don't have access to these events."), { status: 403 }));
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /didn't load/, "A's denied response does not mark B's screen as failed");
  assert.doesNotMatch(m.container.textContent, /don't have access/, "A's denied message is not shown");
  assert.match(m.container.textContent, /Beta summit/, "B keeps its own list");
  await m.act(async () => { m.root.unmount(); m.document.body.removeChild(m.container); });
});

test("unmounting while the 'my events' read is pending settles nothing and throws nothing", async () => {
  const m = await mount();
  await m.render(A);
  await m.act(async () => { m.root.unmount(); m.document.body.removeChild(m.container); });
  m.mineCalls[0].resolve({ rows: [ROW("EVT-AAA111", "Alpha picnic", "registered")] });
  await m.flush();
  await m.act(async () => { for (let i = 0; i < 3; i += 1) await Promise.resolve(); });
  assert.equal(m.container.textContent, "", "nothing is written into an unmounted screen");
});

test("an event action pending under account A never shows its result under account B", async () => {
  const posts = [];
  let mine = 0;
  const m = await mount({
    api: (path) => {
      if (path.endsWith("/mine")) { mine += 1; return Promise.resolve({ rows: mine === 1 ? [ROW("EVT-AAA111", "Alpha picnic", "registered")] : [] }); }
      const d = deferred(); posts.push({ path, ...d }); return d.promise;
    },
  });
  await m.render(A);
  assert.match(m.container.textContent, /Alpha picnic/, "A sees its own registration");

  await m.click("Cancel");
  assert.equal(posts.length, 1, "the cancellation left the screen");
  assert.match(posts[0].path, /\/events\/leave$/, "it is a leave request");

  await m.render(B);
  assert.doesNotMatch(m.container.textContent, /Alpha picnic/, "B does not inherit A's list");

  posts[0].resolve({ ok: true });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Registration cancelled/, "A's action result is not shown under B");
  assert.doesNotMatch(m.container.textContent, /didn't load/, "and no load error appears either");
  await m.act(async () => { m.root.unmount(); m.document.body.removeChild(m.container); });
});
