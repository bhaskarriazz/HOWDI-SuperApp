// EVT006 (guest check-in): at the door an organiser needs to see who has arrived out of the people expected, and the
// screen must not offer a check-in the server always refuses. The backend checks guests in only for an event that is
// open or closed (POST /events/checkin -> 409 NOT_OPEN otherwise), and the registrations payload already reports how
// many are registered and how many have been checked in.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];

const EV = (o) => ({ code: "EVT-ABC234", title: "Open day", starts_at: "2026-12-05T04:30:00Z", ends_at: "2026-12-05T10:30:00Z", venue: "Hall", capacity: 40, visibility: "members", status: "open", going: 12, my_status: null, can_run: true, ...o });
const REGS = (o) => ({ code: "EVT-ABC234", title: "Open day", capacity: 40, counts: { invited: 0, registered: 9, waitlisted: 1, checked_in: 3, cancelled: 0, declined: 0 },
  people: [
    { person_user_id: "9", person_handle: "ravi", status: "checked_in", at: "2026-11-29T10:00:00Z", checked_in_at: "2026-12-05T05:00:00Z" },
    { person_user_id: "10", person_handle: "meera", status: "registered", at: "2026-11-29T11:00:00Z" },
  ], ...o });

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
  const button = (text) => find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
  const unmount = async () => { await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { container, reads, actions, flush, render, click, button, unmount, EVT006: CONNECT_EVENTS.EVT006 };
}

const space = (o) => o.headers["X-HOWDI-Space"];
const respond = (events, regs) => (path) => {
  if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: events });
  if (path.startsWith("/api/v8/org/events/registrations")) return Promise.resolve({ item: regs });
  return undefined;
};

test("EVT006: the door sees how many guests have arrived out of the people expected", async () => {
  const m = await mount({ respond: respond([EV({})], REGS({})) });
  await m.render(m.EVT006);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Checked in 3 of 12/, "the arrival count is on screen");
  await m.unmount();
});

test("EVT006: a draft event offers no check-in, because the server only checks in open or closed events", async () => {
  const m = await mount({ respond: respond([EV({ status: "draft" })], REGS({})) });
  await m.render(m.EVT006);
  await m.click("Alpha Org");
  assert.ok(m.container.textContent.includes("meera"), "the registered guest is still listed");
  assert.equal(m.button("Check in"), null, "no check-in is offered for a draft event");
  assert.match(m.container.textContent, /Check-in opens once the event is open for registration/, "the reason is on screen");
  await m.unmount();
});

test("EVT006: a cancelled event offers no check-in and says why", async () => {
  const m = await mount({ respond: respond([EV({ status: "cancelled" })], REGS({})) });
  await m.render(m.EVT006);
  await m.click("Alpha Org");
  assert.equal(m.button("Check in"), null, "no check-in is offered for a cancelled event");
  assert.match(m.container.textContent, /This event is cancelled\. Nobody can be checked in\./, "the reason is on screen");
  await m.unmount();
});

test("EVT006: an open event checks a registered guest in by their @handle", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({})] });
      if (path.startsWith("/api/v8/org/events/registrations")) return Promise.resolve({ item: REGS({}) });
      if (path === "/api/v8/org/events/checkin") return Promise.resolve({ code: "EVT-ABC234", status: "checked_in" });
      return undefined;
    },
  });
  await m.render(m.EVT006);
  await m.click("Alpha Org");
  await m.click("Check in");
  const sent = m.actions.filter((a) => /\/events\/checkin$/.test(a.path));
  assert.equal(sent.length, 1, "the check-in was sent to the server");
  assert.equal(space(sent[0].opts), "ALPHA", "it is sent in the organisation the event belongs to");
  assert.deepEqual(sent[0].opts.body, { code: "EVT-ABC234", handle: "meera" }, "it names the guest by their @handle");
  await m.unmount();
});

test("EVT006: a second press while the first check-in is in flight is not sent again", async () => {
  const held = deferred();
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({})] });
      if (path.startsWith("/api/v8/org/events/registrations")) return Promise.resolve({ item: REGS({}) });
      if (path === "/api/v8/org/events/checkin") return held.promise;
      return undefined;
    },
  });
  await m.render(m.EVT006);
  await m.click("Alpha Org");
  await m.click("Check in");
  await m.click("Check in");
  const sent = m.actions.filter((a) => /\/events\/checkin$/.test(a.path));
  assert.equal(sent.length, 1, "only the first press reached the server");
  held.resolve({ code: "EVT-ABC234", status: "checked_in" });
  await m.flush();
  assert.match(m.container.textContent, /Checked in\./, "the first press reports success");
  await m.unmount();
});
