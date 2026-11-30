// CIV006 (community board) and CIV007 (volunteering): the board must show only the signed-in account's and the selected
// organisation's rows, must not carry one organisation's denial or action result into the next one, and must not leave an
// organisation-specific panel (comments, volunteer list) open after the organisation or the account changes.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];
const TOTALS = { item: { totals: { posts: 0, comments: 0, votes: 0, events_attended: 0, volunteer_attended: 0 } } };

function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const POST = (code, body) => ({ code, body, author_handle: "@alice", created_at: "2026-11-29T10:00:00Z", kind: "post", mine: true });
const POLL = (code, body) => ({ ...POST(code, body), kind: "poll", closed: false, my_vote: null, options: [{ option: "o1", label: "Pizza", votes: 1 }] });
const OPP = (code, title) => ({ code, title, status: "open", starts_at: "2026-12-05T10:00", slots: 4, signed_up: 1, my_status: null, event: null });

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
  const reads = []; const actions = []; const panels = [];
  const api = (path, o = {}) => {
    if (path === "/api/v8/org/spaces") return Promise.resolve({ spaces: SPACES });
    if (path.endsWith("/history")) return Promise.resolve(TOTALS);
    const isAction = o.method === "POST";
    const isPanel = /\/(comments|volunteer\/signups)\?code=/.test(path);
    const rec = { path, opts: o, ...deferred() };
    if (isAction) actions.push(rec); else if (isPanel) panels.push(rec); else reads.push(rec);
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
  const type = async (value) => {
    // The mini DOM keeps no input value tracker, so React's change plugin cannot see a typed value. Call the same
    // onChange prop React would call, with the value React would hand it.
    const field = find(container, (n) => n.nodeType === 1 && (n.tagName === "INPUT" || n.tagName === "TEXTAREA"));
    assert.ok(field, "a text field is on screen");
    const key = Object.keys(field).find((k) => k.startsWith("__reactProps"));
    await act(async () => { field[key].onChange({ target: { value } }); });
  };
  const submit = async () => {
    const form = find(container, (n) => n.nodeType === 1 && n.tagName === "FORM");
    assert.ok(form, "a form is on screen");
    await act(async () => { dispatch(container, form, "submit"); });
    await flush();
  };
  return { act, container, reads, actions, panels, flush, render, click, type, submit, unmount, CIV006: CONNECT_EVENTS.CIV006, CIV007: CONNECT_EVENTS.CIV007 };
}

test("CIV006: organisation A rows never appear under organisation B", async () => {
  const m = await mount();
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  assert.equal(m.reads.length, 1, "Alpha's board is read once");
  assert.equal(m.reads[0].opts.headers["X-HOWDI-Space"], "ALPHA");

  await m.click("Beta Org");
  assert.equal(m.reads.length, 2, "Beta's board is read on its own");
  assert.equal(m.reads[1].opts.headers["X-HOWDI-Space"], "BETA");

  m.reads[1].resolve({ rows: [POST("P-B1", "Beta meetup")] });
  await m.flush();
  assert.match(m.container.textContent, /Beta meetup/, "Beta's own row is shown");

  m.reads[0].resolve({ rows: [POST("P-A1", "Alpha picnic")] });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Alpha picnic/, "Alpha's late answer never appears under Beta");
  assert.match(m.container.textContent, /Beta meetup/, "Beta keeps its own row");
  await m.unmount();
});

test("CIV006: an account change in the same organisation starts the board empty and asks again", async () => {
  const m = await mount();
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  assert.equal(m.reads.length, 1);

  await m.render(m.CIV006, B);
  assert.doesNotMatch(m.container.textContent, /didn't load/, "A's pending load is not shown to B");
  await m.click("Alpha Org");
  assert.equal(m.reads.length, 2, "B reads the board for itself");
  m.reads[1].resolve({ rows: [POST("P-B1", "Beta meetup")] });
  await m.flush();
  assert.match(m.container.textContent, /Beta meetup/);

  m.reads[0].resolve({ rows: [POST("P-A1", "Alpha picnic")] });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Alpha picnic/, "A's late answer never appears under B");
  await m.unmount();
});

test("CIV006: a board read denied under account A never marks account B's screen as failed", async () => {
  const m = await mount();
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  await m.render(m.CIV006, B);
  await m.click("Alpha Org");

  m.reads[1].resolve({ rows: [POST("P-B1", "Beta meetup")] });
  await m.flush();
  assert.match(m.container.textContent, /Beta meetup/);

  m.reads[0].reject(Object.assign(new Error("You don't have access to this board."), { status: 403 }));
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /didn't load/, "A's denied read does not mark B's board as failed");
  assert.doesNotMatch(m.container.textContent, /don't have access/, "A's denial message is not shown");
  assert.match(m.container.textContent, /Beta meetup/, "B keeps its own board");
  await m.unmount();
});

test("CIV006: an older board read that answers last never replaces the newest one", async () => {
  const m = await mount();
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  assert.equal(m.reads.length, 1, "the board is read on arrival");

  await m.type("Hello board");
  await m.submit();
  assert.equal(m.actions.length, 1, "the post left the screen");
  m.actions[0].resolve({ ok: true });
  await m.flush();
  assert.equal(m.reads.length, 2, "a finished post reloads the board while the first read is still pending");

  m.reads[1].resolve({ rows: [POST("P-NEW", "Newest post")] });
  await m.flush();
  assert.match(m.container.textContent, /Newest post/);

  m.reads[0].resolve({ rows: [POST("P-OLD", "Older post")] });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Older post/, "the older answer does not replace the newest board");
  assert.match(m.container.textContent, /Newest post/, "the newest board stays");
  await m.unmount();
});

test("CIV006: unmounting while the board is loading settles nothing and throws nothing", async () => {
  const m = await mount();
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  assert.equal(m.reads.length, 1);
  await m.unmount();
  m.reads[0].resolve({ rows: [POST("P-A1", "Alpha picnic")] });
  await m.flush();
  await m.act(async () => { for (let i = 0; i < 3; i += 1) await Promise.resolve(); });
  assert.equal(m.container.textContent, "", "nothing is written into an unmounted board");
});

test("CIV006: a vote pending under account A never reports its result under account B", async () => {
  let board = 0;
  const m = await mount({
    respond: (path, o) => {
      if (path.endsWith("/posts") && o.method !== "POST") { board += 1; return Promise.resolve({ rows: [POLL(`POLL-${board}`, `Lunch ${board}?`)] }); }
      return undefined;
    },
  });
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  await m.click("Pizza");
  assert.equal(m.actions.length, 1, "the vote left the screen");
  assert.match(m.actions[0].path, /\/posts\/vote$/, "it is a vote");

  await m.render(m.CIV006, B);
  await m.click("Alpha Org");
  m.actions[0].resolve({ ok: true });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Vote recorded/, "A's vote result is not shown under B");
  assert.doesNotMatch(m.container.textContent, /didn't load/, "and no load error appears either");
  await m.unmount();
});

test("CIV006: a comment panel opened in organisation A does not follow the session into organisation B", async () => {
  const m = await mount({
    respond: (path, o) => {
      if (path === "/api/v8/org/community/posts") {
        return Promise.resolve({ rows: [POST(o.headers["X-HOWDI-Space"] === "ALPHA" ? "P-A1" : "P-B1", o.headers["X-HOWDI-Space"] === "ALPHA" ? "Alpha picnic" : "Beta meetup")] });
      }
      return undefined;
    },
  });
  await m.render(m.CIV006, A);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Alpha picnic/);
  await m.click("Comments");
  assert.equal(m.panels.length, 1, "Alpha's comments are read");
  assert.match(m.panels[0].path, /code=P-A1/, "for Alpha's own post");
  assert.equal(m.panels[0].opts.headers["X-HOWDI-Space"], "ALPHA");
  assert.match(m.container.textContent, /Add a comment/, "the panel is open under Alpha");

  await m.click("Beta Org");
  assert.match(m.container.textContent, /Beta meetup/, "Beta's own board is shown");
  assert.equal(m.panels.length, 1, "Beta issues no read for Alpha's post");
  assert.doesNotMatch(m.container.textContent, /Add a comment/, "Alpha's comment panel is not left open under Beta");
  await m.unmount();
});

test("CIV007: a volunteer list opened in organisation A does not follow the session into organisation B", async () => {
  const m = await mount({
    respond: (path, o) => {
      if (path === "/api/v8/org/community/volunteer") {
        return Promise.resolve({ rows: [OPP(o.headers["X-HOWDI-Space"] === "ALPHA" ? "VOL-A1" : "VOL-B1", o.headers["X-HOWDI-Space"] === "ALPHA" ? "Alpha drive" : "Beta drive")] });
      }
      return undefined;
    },
  });
  await m.render(m.CIV007, A);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Alpha drive/);
  await m.click("Volunteers");
  assert.equal(m.panels.length, 1, "Alpha's volunteer list is read");
  assert.match(m.panels[0].path, /code=VOL-A1/, "for Alpha's own opportunity");
  assert.equal(m.panels[0].opts.headers["X-HOWDI-Space"], "ALPHA");

  await m.click("Beta Org");
  assert.match(m.container.textContent, /Beta drive/, "Beta's own opportunities are shown");
  assert.equal(m.panels.length, 1, "Beta issues no read for Alpha's opportunity");
  assert.doesNotMatch(m.container.textContent, /No volunteers yet/, "Alpha's volunteer panel is not left open under Beta");
  await m.unmount();
});
