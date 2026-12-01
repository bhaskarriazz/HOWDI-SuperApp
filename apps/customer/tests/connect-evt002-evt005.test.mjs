// EVT002 (event creation) and EVT005 (invitation management): an organiser must be able to correct an event they run
// through the backend's own POST /events/update (which notifies registered and invited people about a time or place
// change, and refuses a cancelled event or a capacity below the people already registered), and the invitation screen
// must show the refusals the server reports and must not offer an invitation the server always rejects.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];

const EV = (o) => ({ code: "EVT-ABC234", title: "Open day", details: null, starts_at: "2026-12-05T04:30:00Z", ends_at: "2026-12-05T10:30:00Z", venue: "Hall", capacity: 40, visibility: "members", status: "draft", going: 0, my_status: null, can_run: true, ...o });
const REGS = (o) => ({ code: "EVT-ABC234", title: "Open day", capacity: 40, counts: { invited: 1, registered: 2, waitlisted: 0, checked_in: 0, cancelled: 2, declined: 1 }, people: [{ person_user_id: "9", status: "invited", at: "2026-11-29T10:00:00Z" }], ...o });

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
  const render = async (screen, boundary) => { current = boundary; await act(async () => { root.render(h(screen, { ctx: ctxFor(boundary), params: {}, back() {}, go() {} })); }); await flush(); };
  const click = async (text) => {
    const node = find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
    assert.ok(node, `a "${text}" control is on screen`);
    await act(async () => { dispatch(container, node, "click"); });
    await flush();
  };
  const button = (text) => find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
  const formWith = (text) => {
    let n = button(text);
    while (n && n.tagName !== "FORM") n = n.parentNode;
    return n || null;
  };
  const control = (labelText, submitText = "Save changes") => {
    const form = formWith(submitText);
    assert.ok(form, `the "${submitText}" form is on screen`);
    const lab = find(form, (n) => n.nodeType === 1 && n.tagName === "LABEL" && n.textContent.trim().startsWith(labelText));
    return lab ? find(lab, (n) => n.nodeType === 1 && (n.tagName === "INPUT" || n.tagName === "SELECT")) : null;
  };
  const fill = async (labelText, value, submitText = "Save changes") => {
    const c = control(labelText, submitText);
    assert.ok(c, `a "${labelText}" field is on screen`);
    const key = Object.keys(c).find((k) => k.startsWith("__reactProps"));
    if (key && typeof c[key]?.onChange === "function") {
      await act(async () => { c[key].onChange({ target: { value } }); });
    } else {
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), "value").set;
      await act(async () => { set.call(c, value); dispatch(container, c, "input"); if (c.tagName === "SELECT") dispatch(container, c, "change"); });
    }
    await flush();
  };
  const submitForm = async (submitText = "Save changes") => {
    const form = formWith(submitText);
    assert.ok(form, `the "${submitText}" form is on screen`);
    await act(async () => { dispatch(container, form, "submit"); });
    await flush();
  };
  const save = () => submitForm("Save changes");
  const unmount = async () => { await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { act, container, reads, actions, flush, render, click, button, control, fill, submitForm, save, unmount, EVT002: CONNECT_EVENTS.EVT002, EVT005: CONNECT_EVENTS.EVT005 };
}

const space = (o) => o.headers["X-HOWDI-Space"];

test("EVT002: an event you run offers the edit the server's update route supports, filled in from the event", async () => {
  const m = await mount({ respond: (path) => (path === "/api/v8/org/events/list" ? Promise.resolve({ rows: [EV({})] }) : undefined) });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");
  await m.click("Edit");
  assert.ok(m.control("Title"), "the title can be changed");
  assert.equal(m.control("Title").value, "Open day", "the title is filled in from the event");
  assert.equal(m.control("Venue (optional)").value, "Hall", "the venue is filled in");
  assert.equal(m.control("Starts (India time)").value, "2026-12-05T10:00", "the start is shown in India time");
  assert.equal(m.control("Ends (India time)").value, "2026-12-05T16:00", "the end is shown in India time");
  assert.equal(m.control("Seats (optional)").value, "40", "the seats are filled in");
  await m.unmount();
});

test("EVT002: saving the edit uses the server's update route with the event's own details and says who is told", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({})] });
      if (path === "/api/v8/org/events/update") return Promise.resolve({ code: "EVT-ABC234", updated: true });
      return undefined;
    },
  });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");
  await m.click("Edit");
  await m.save();
  const saved = m.actions.filter((a) => /\/events\/update$/.test(a.path));
  assert.equal(saved.length, 1, "the edit was sent to the server");
  assert.equal(space(saved[0].opts), "ALPHA", "it is sent in the organisation the event belongs to");
  assert.deepEqual(saved[0].opts.body, { code: "EVT-ABC234", title: "Open day", venue: "Hall", starts_at: "2026-12-05T04:30:00.000Z", ends_at: "2026-12-05T10:30:00.000Z", capacity: 40, visibility: "members" },
    "every field the update route accepts is sent, and the India-time fields keep the event's own instant");
  assert.match(m.container.textContent, /registered and invited people are told/, "the organiser is told who hears about the change");
  await m.unmount();
});

test("EVT002: a refused change shows the server's reason and leaves the form open", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({})] });
      return undefined;
    },
  });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");
  await m.click("Edit");
  await m.fill("Seats (optional)", "1");
  await m.save();
  assert.equal(m.actions.length, 1, "the change left the screen");
  m.actions[0].reject(Object.assign(new Error("More people are registered than that capacity."), { status: 409 }));
  await m.flush();
  assert.match(m.container.textContent, /More people are registered than that capacity/, "the server's reason is shown");
  assert.ok(m.button("Save changes"), "the form stays open so the organiser can correct it");
  await m.unmount();
});

test("EVT002: a cancelled event offers no edit, since the server never allows one", async () => {
  const m = await mount({ respond: (path) => (path === "/api/v8/org/events/list" ? Promise.resolve({ rows: [EV({ status: "cancelled" })] }) : undefined) });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");
  assert.ok(m.container.textContent.includes("Open day"), "the cancelled event is still listed");
  assert.equal(m.button("Edit"), null, "no edit is offered for a cancelled event");
  await m.unmount();
});

test("EVT002: an edit opened under account A is not left open under account B", async () => {
  const m = await mount({ respond: (path) => (path === "/api/v8/org/events/list" ? Promise.resolve({ rows: [EV({})] }) : undefined) });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");
  await m.click("Edit");
  assert.ok(m.button("Save changes"), "A has the form open");
  await m.render(m.EVT002, B);
  await m.click("Alpha Org");
  assert.equal(m.button("Save changes"), null, "B does not inherit A's open form");
  assert.doesNotMatch(m.container.textContent, /Edit EVT-ABC234/, "A's editor is not shown to B");
  await m.unmount();
});

test("EVT005: the invitation screen shows the people who declined or cancelled", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({ status: "open" })] });
      if (path.startsWith("/api/v8/org/events/registrations")) return Promise.resolve({ item: REGS({}) });
      return undefined;
    },
  });
  await m.render(m.EVT005, A);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Declined 1/, "people who declined are counted");
  assert.match(m.container.textContent, /Cancelled 2/, "people who cancelled are counted");
  await m.unmount();
});

test("EVT005: a cancelled event offers no invitation the server would always refuse", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({ status: "cancelled" })] });
      if (path.startsWith("/api/v8/org/events/registrations")) return Promise.resolve({ item: REGS({}) });
      return undefined;
    },
  });
  await m.render(m.EVT005, A);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /This event is cancelled/, "the reason is on screen");
  assert.doesNotMatch(m.container.textContent, /Invite someone by @handle/, "no invitation form is offered");
  await m.unmount();
});

test("EVT002 create: rejects invalid/missing datetimes, equal or reversed times, and out-of-range capacity with zero API mutations", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [] });
      if (path === "/api/v8/org/events/create") return Promise.resolve({ code: "EVT-NEW1" });
      return undefined;
    },
  });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");

  // 1. Invalid calendar datetime
  await m.fill("Title", "Winter fair", "Save");
  await m.fill("Starts (India time)", "2026-02-30T10:00", "Save");
  await m.fill("Ends (India time)", "2026-03-01T12:00", "Save");
  await m.submitForm("Save");
  assert.equal(m.actions.length, 0, "invalid datetime sends zero API requests");
  assert.match(m.container.textContent, /Enter a valid start date and time/);

  // 2. Equal start and end times
  await m.fill("Starts (India time)", "2026-12-05T10:00", "Save");
  await m.fill("Ends (India time)", "2026-12-05T10:00", "Save");
  await m.submitForm("Save");
  assert.equal(m.actions.length, 0, "equal start/end sends zero API requests");
  assert.match(m.container.textContent, /The event must end after it starts/);

  // 3. End time preceding start
  await m.fill("Ends (India time)", "2026-12-05T09:00", "Save");
  await m.submitForm("Save");
  assert.equal(m.actions.length, 0, "end before start sends zero API requests");
  assert.match(m.container.textContent, /The event must end after it starts/);

  // 4. Capacity outside 1..5000 or non-integer
  await m.fill("Ends (India time)", "2026-12-05T16:00", "Save");
  for (const badCap of ["0", "5001", "2.5"]) {
    await m.fill("Seats (optional)", badCap, "Save");
    await m.submitForm("Save");
    assert.equal(m.actions.length, 0, `capacity "${badCap}" sends zero API requests`);
    assert.match(m.container.textContent, /Check the capacity \(1 to 5,000, or leave it empty\)/);
  }

  // 5. Valid create converts Asia/Kolkata to UTC and accepts capacity 5000
  await m.fill("Seats (optional)", "5000", "Save");
  await m.submitForm("Save");
  const created = m.actions.filter((a) => /\/events\/create$/.test(a.path));
  assert.equal(created.length, 1, "valid create dispatches once");
  assert.equal(created[0].opts.body.starts_at, "2026-12-05T04:30:00.000Z");
  assert.equal(created[0].opts.body.ends_at, "2026-12-05T10:30:00.000Z");
  assert.equal(created[0].opts.body.capacity, 5000);
  await m.unmount();
});

test("EVT002 edit: rejects invalid/missing datetimes, equal or reversed times, and invalid capacity with zero API mutations", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/events/list") return Promise.resolve({ rows: [EV({})] });
      if (path === "/api/v8/org/events/update") return Promise.resolve({ code: "EVT-ABC234", updated: true });
      return undefined;
    },
  });
  await m.render(m.EVT002, A);
  await m.click("Alpha Org");
  await m.click("Edit");

  // 1. Missing/invalid datetime via programmatic submit
  await m.fill("Starts (India time)", "not-a-date");
  await m.save();
  assert.equal(m.actions.length, 0, "invalid datetime edit sends zero API requests");
  assert.match(m.container.textContent, /Enter a valid start date and time/);

  // 2. Equal start/end
  await m.fill("Starts (India time)", "2026-12-05T10:00");
  await m.fill("Ends (India time)", "2026-12-05T10:00");
  await m.save();
  assert.equal(m.actions.length, 0, "equal start/end edit sends zero API requests");
  assert.match(m.container.textContent, /The event must end after it starts/);

  // 3. End before start
  await m.fill("Ends (India time)", "2026-12-05T08:00");
  await m.save();
  assert.equal(m.actions.length, 0, "reversed time edit sends zero API requests");
  assert.match(m.container.textContent, /The event must end after it starts/);

  // 4. Out-of-range capacity
  await m.fill("Ends (India time)", "2026-12-05T16:00");
  await m.fill("Seats (optional)", "0");
  await m.save();
  assert.equal(m.actions.length, 0, "zero capacity edit sends zero API requests");
  assert.match(m.container.textContent, /Check the capacity \(1 to 5,000, or leave it empty\)/);

  // 5. Valid edit with optional empty capacity sends null and converts IST->UTC
  await m.fill("Seats (optional)", "");
  await m.save();
  const updated = m.actions.filter((a) => /\/events\/update$/.test(a.path));
  assert.equal(updated.length, 1, "valid edit dispatches once");
  assert.equal(updated[0].opts.body.starts_at, "2026-12-05T04:30:00.000Z");
  assert.equal(updated[0].opts.body.ends_at, "2026-12-05T10:30:00.000Z");
  assert.equal(updated[0].opts.body.capacity, null);
  await m.unmount();
});
