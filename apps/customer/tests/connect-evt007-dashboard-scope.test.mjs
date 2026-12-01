// EVT007 (organiser dashboard), EVT003 (organisation events) and EVT005 (invitations): a panel or picker the user opened
// points at one organisation's event. It must belong to the account and organisation that opened it and must never issue
// that event's read under the next organisation, or keep that panel on screen after the switch.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];

const EVENT = (code, title) => ({ code, title, status: "open", starts_at: "2026-12-05T10:00", venue: "Hall", going: 3, capacity: 20, my_status: null, can_run: true, registered: 3, checked_in: 1, waitlisted: 0, invited: 0 });
const REPORT = (code, title) => ({ code, title, status: "open", starts_at: "2026-12-05T10:00", registered: 3, checked_in: 1, waitlisted: 0, invited: 0, capacity: 20 });
const ATTENDANCE = (title) => ({ item: { title, counts: { registered: 3, checked_in: 1, waitlisted: 0, cancelled: 0, no_show: 0 }, ended: false, attendance_rate: null, sessions: 1, volunteers: { signed_up: 0, attended: 0 } } });
const REGISTRATIONS = { item: { counts: { invited: 0, registered: 0, waitlisted: 0, checked_in: 0 }, capacity: 20, people: [] } };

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
  const reads = []; const panels = [];
  const api = (path, o = {}) => {
    if (path === "/api/v8/org/spaces") return Promise.resolve({ spaces: SPACES });
    const isPanel = /\/(registrations|attendance|sessions)\?code=/.test(path);
    const rec = { path, opts: o, ...deferred() };
    if (isPanel) panels.push(rec); else reads.push(rec);
    const answer = opts.respond ? opts.respond(path, o, rec) : undefined;
    return answer === undefined ? rec.promise : answer;
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
  let current = null;
  const ctxFor = (boundary) => ({ user, sessionBoundary: boundary, api, requireLogin() {}, isLiveInstance: () => true, isCurrentBoundary: (b) => b === current });
  const render = async (screen, boundary) => { current = boundary; await act(async () => { root.render(h(screen, { ctx: ctxFor(boundary), params: {}, back() {}, go() {} })); }); await flush(); };
  const click = async (text) => {
    const node = find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
    assert.ok(node, `a "${text}" control is on screen`);
    await act(async () => { dispatch(container, node, "click"); });
    await flush();
  };
  const unmount = async () => { await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { act, container, reads, panels, flush, render, click, unmount, EVT003: CONNECT_EVENTS.EVT003, EVT005: CONNECT_EVENTS.EVT005, EVT007: CONNECT_EVENTS.EVT007 };
}

const space = (o) => o.headers["X-HOWDI-Space"];

test("EVT007: an attendance panel opened in organisation A does not carry into organisation B", async () => {
  const m = await mount({
    respond: (path, o) => {
      if (path === "/api/v8/org/events/report") {
        return Promise.resolve({ rows: [space(o) === "ALPHA" ? REPORT("EVT-A1", "Alpha picnic") : REPORT("EVT-B1", "Beta meetup")] });
      }
      if (path.startsWith("/api/v8/org/events/attendance?code=")) return Promise.resolve(ATTENDANCE("Alpha picnic"));
      return undefined;
    },
  });
  await m.render(m.EVT007, A);
  await m.click("Alpha Org");
  await m.click("Attendance");
  assert.equal(m.panels.length, 1, "Alpha's attendance is read");
  assert.match(m.panels[0].path, /code=EVT-A1/, "for Alpha's own event");
  assert.equal(space(m.panels[0].opts), "ALPHA");
  assert.match(m.container.textContent, /Going 4/, "the panel shows Alpha's numbers");

  await m.click("Beta Org");
  assert.match(m.container.textContent, /Beta meetup/, "Beta's own dashboard is shown");
  assert.equal(m.panels.length, 1, "Beta issues no attendance read for Alpha's event");
  assert.doesNotMatch(m.container.textContent, /Going 4/, "Alpha's attendance panel is not left open under Beta");
  await m.unmount();
});

test("EVT003: a schedule opened in organisation A does not carry into organisation B", async () => {
  const m = await mount({
    respond: (path, o) => {
      if (path === "/api/v8/org/events/list") {
        return Promise.resolve({ rows: [space(o) === "ALPHA" ? EVENT("EVT-A1", "Alpha picnic") : EVENT("EVT-B1", "Beta meetup")] });
      }
      if (path.startsWith("/api/v8/org/events/sessions?code=")) {
        return Promise.resolve({ rows: [{ code: "S1", title: "Opening talk", starts_at: "2026-12-05T10:00", ends_at: "2026-12-05T11:00", room: "Hall" }] });
      }
      return undefined;
    },
  });
  await m.render(m.EVT003, A);
  await m.click("Alpha Org");
  await m.click("Schedule");
  assert.equal(m.panels.length, 1, "Alpha's schedule is read");
  assert.match(m.panels[0].path, /code=EVT-A1/, "for Alpha's own event");
  assert.match(m.container.textContent, /Opening talk/, "Alpha's schedule is on screen");

  await m.click("Beta Org");
  assert.match(m.container.textContent, /Beta meetup/, "Beta's own events are shown");
  assert.equal(m.panels.length, 1, "Beta issues no schedule read for Alpha's event");
  assert.doesNotMatch(m.container.textContent, /Opening talk/, "Alpha's schedule is not left open under Beta");
  await m.unmount();
});

test("EVT005: an event picked in organisation A does not stay picked in organisation B", async () => {
  const m = await mount({
    respond: (path, o) => {
      if (path === "/api/v8/org/events/list") {
        return Promise.resolve({ rows: space(o) === "ALPHA" ? [EVENT("EVT-A1", "Alpha picnic"), EVENT("EVT-A2", "Alpha fair")] : [EVENT("EVT-B1", "Beta meetup")] });
      }
      if (path.startsWith("/api/v8/org/events/registrations?code=")) return Promise.resolve(REGISTRATIONS);
      return undefined;
    },
  });
  await m.render(m.EVT005, A);
  await m.click("Alpha Org");
  await m.click("Alpha fair");
  const fair = m.panels.filter((p) => /code=EVT-A2/.test(p.path) && space(p.opts) === "ALPHA");
  assert.equal(fair.length, 1, "Alpha's second event was picked and read");

  await m.click("Beta Org");
  assert.match(m.container.textContent, /Beta meetup/, "Beta's own events are shown");
  assert.equal(m.panels.filter((p) => /code=EVT-A2/.test(p.path) && space(p.opts) === "BETA").length, 0, "Beta issues no read for the event picked in Alpha");
  assert.equal(m.panels.filter((p) => /code=EVT-B1/.test(p.path) && space(p.opts) === "BETA").length, 1, "Beta reads its own first event instead");
  await m.unmount();
});
