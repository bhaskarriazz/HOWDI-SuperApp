// EVT003 (event detail): the organisation's event list is only a summary. The server's GET /events/detail returns the
// full record for one event — description, complete time window, seats taken, your own status, the cancellation reason
// and the organisers by @handle — and the customer app never showed it. These tests pin the panel that reads it.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];

const EV = (o) => ({ code: "EVT-ABC234", title: "Open day", starts_at: "2026-12-05T04:30:00Z", ends_at: "2026-12-05T10:30:00Z", venue: "Hall", capacity: 12, visibility: "members", status: "open", going: 3, my_status: null, can_run: true, ...o });
const DETAIL = (o) => ({ code: "EVT-ABC234", title: "Open day", details: "A day of talks and stalls.", starts_at: "2026-12-05T04:30:00Z", ends_at: "2026-12-05T10:30:00Z", venue: "Hall B", capacity: 12, visibility: "members", status: "cancelled", going: 3, my_status: null, can_run: true, cancel_reason: "Venue flooded", organisers: [{ organiser_user_id: "9", organiser_handle: "ravi" }], ...o });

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
  const reads = []; const actions = [];
  const api = (path, o = {}) => {
    if (path === "/api/v8/org/spaces") return Promise.resolve({ spaces: SPACES });
    const rec = { path, opts: o, ...deferred() };
    if (o.method === "POST") actions.push(rec); else reads.push(rec);
    const answer = opts.respond ? opts.respond(path, o, rec) : undefined;
    return answer === undefined ? rec.promise : answer;
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
  let current = null;
  const ctxFor = (boundary) => ({ user, sessionBoundary: boundary, api, requireLogin() {}, isLiveInstance: () => true, isCurrentBoundary: (b) => b === current });
  const render = async (screen, boundary = A) => { current = boundary; await act(async () => { root.render(h(screen, { ctx: ctxFor(boundary), params: {}, back() {}, go() {} })); }); await flush(); };
  const click = async (text) => {
    const node = find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
    assert.ok(node, `a "${text}" control is on screen`);
    await act(async () => { dispatch(container, node, "click"); });
    await flush();
  };
  const unmount = async () => { await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { container, reads, actions, flush, render, click, unmount, EVT003: CONNECT_EVENTS.EVT003 };
}

const space = (o) => o.headers["X-HOWDI-Space"];
const respond = (events, detail) => (path) => {
  if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: events });
  if (path.startsWith("/api/v8/org/events/detail")) return detail;
  return undefined;
};

test("EVT003: Details shows the full event the server returns, including why it was cancelled", async () => {
  const m = await mount({ respond: respond([EV({ status: "cancelled" })], Promise.resolve({ item: DETAIL({}) })) });
  await m.render(m.EVT003);
  await m.click("Alpha Org");
  await m.click("Details");
  assert.match(m.container.textContent, /A day of talks and stalls\./, "the description is shown");
  assert.match(m.container.textContent, /Hall B/, "the venue is shown");
  assert.match(m.container.textContent, /3 of 12 going/, "seats taken out of capacity are shown");
  assert.match(m.container.textContent, /Cancelled: Venue flooded/, "the organiser's cancellation reason is shown");
  assert.match(m.container.textContent, /Organised by @ravi/, "the organiser is named by @handle, never an internal ID");
  assert.doesNotMatch(m.container.textContent, /organiser_user_id|"9"/, "no internal user id reaches the screen");
  const read = m.reads.find((r) => r.path.includes("/events/detail"));
  assert.equal(read.path, "/api/v8/org/events/detail?code=EVT-ABC234", "the existing detail route is used");
  assert.equal(space(read.opts), "ALPHA", "it is read in the organisation the event belongs to");
  await m.unmount();
});

test("EVT003: an open detail is closed by an account change instead of carrying the previous account's event", async () => {
  const m = await mount({ respond: respond([EV({ status: "cancelled" })], Promise.resolve({ item: DETAIL({}) })) });
  await m.render(m.EVT003);
  await m.click("Alpha Org");
  await m.click("Details");
  assert.match(m.container.textContent, /Venue flooded/, "the detail is open on the first account");
  await m.render(m.EVT003, B);
  assert.doesNotMatch(m.container.textContent, /Venue flooded/, "the previous account's detail is not shown");
  await m.unmount();
});

test("EVT003: a refused detail names the failure instead of showing a stale panel", async () => {
  const m = await mount({ respond: (path) => {
    if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({})] });
    if (path.startsWith("/api/v8/org/events/detail")) return Promise.reject(Object.assign(new Error("No event with that code."), { status: 404 }));
    return undefined;
  } });
  await m.render(m.EVT003);
  await m.click("Alpha Org");
  await m.click("Details");
  assert.match(m.container.textContent, /This event didn't load/, "the failure is on screen");
  assert.doesNotMatch(m.container.textContent, /A day of talks and stalls\./, "nothing from a previous read is shown");
  await m.unmount();
});
