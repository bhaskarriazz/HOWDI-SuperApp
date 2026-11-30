// CIV010 (civic moderation): a moderator must see post reports inside their own section, be able to restore a hidden post
// (the screen already promises it and the backend exposes POST /posts/restore), see a refusal when the server refuses a
// decision, and never carry one account's decision result or reports into the next account.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];

const REPORT = (id, body) => ({ id, body, reason: "Spam", author_handle: "@bob", created_at: "2026-11-29T10:00:00Z" });
const HIDDEN = (code, body) => ({ code, body, status: "hidden", author_handle: "@bob", created_at: "2026-11-29T09:00:00Z", kind: "post" });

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
  const section = (title) => {
    const head = find(container, (n) => n.nodeType === 1 && n.tagName === "H2" && n.textContent.trim() === title);
    return head && head.parentNode ? head.parentNode.parentNode : null;
  };
  const button = (text) => find(container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === text);
  const unmount = async () => { await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { act, container, reads, actions, flush, render, click, section, button, unmount, CIV010: CONNECT_EVENTS.CIV010 };
}

const space = (o) => o.headers["X-HOWDI-Space"];

test("CIV010: a reported post is shown inside the 'Reported posts' section", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/community/reports") return Promise.resolve({ rows: [REPORT(7, "Spam offer")] });
      if (path === "/api/v8/org/community/comments/reports") return Promise.resolve({ rows: [] });
      if (path === "/api/v8/org/community/posts") return Promise.resolve({ rows: [] });
      return undefined;
    },
  });
  await m.render(m.CIV010, A);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Spam offer/, "the report is on screen");
  const sec = m.section("Reported posts");
  assert.ok(sec, "the 'Reported posts' section is on screen");
  assert.equal(sec.tagName, "SECTION");
  assert.match(sec.textContent, /Spam offer/, "the reported post sits inside its own section");
  await m.unmount();
});

test("CIV010: a moderator can restore a hidden post from the moderation screen", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/community/reports") return Promise.resolve({ rows: [] });
      if (path === "/api/v8/org/community/comments/reports") return Promise.resolve({ rows: [] });
      if (path === "/api/v8/org/community/posts") return Promise.resolve({ rows: [HIDDEN("P-A2", "Rude post")] });
      if (path === "/api/v8/org/community/posts/restore") return Promise.resolve({ code: "P-A2", status: "visible" });
      return undefined;
    },
  });
  await m.render(m.CIV010, A);
  await m.click("Alpha Org");
  const sec = m.section("Hidden posts");
  assert.ok(sec, "a 'Hidden posts' section is on screen for the moderator");
  assert.match(sec.textContent, /Rude post/, "the hidden post is listed");

  await m.click("Restore");
  const restore = m.actions.filter((a) => /\/posts\/restore$/.test(a.path));
  assert.equal(restore.length, 1, "the restore request was sent");
  assert.equal(space(restore[0].opts), "ALPHA");
  assert.deepEqual(restore[0].opts.body, { code: "P-A2" }, "it restores the hidden post by its code");
  assert.match(m.container.textContent, /Post restored/, "the moderator is told it worked");
  await m.unmount();
});

test("CIV010: a refused decision shows the server's reason and leaves the report in place", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/community/reports") return Promise.resolve({ rows: [REPORT(7, "Spam offer")] });
      if (path === "/api/v8/org/community/comments/reports") return Promise.resolve({ rows: [] });
      if (path === "/api/v8/org/community/posts") return Promise.resolve({ rows: [] });
      return undefined;
    },
  });
  await m.render(m.CIV010, A);
  await m.click("Alpha Org");
  await m.click("Hide");
  assert.equal(m.actions.length, 1, "the decision left the screen");
  m.actions[0].reject(Object.assign(new Error("You cannot decide a report you made."), { status: 403 }));
  await m.flush();
  assert.match(m.container.textContent, /You cannot decide a report you made/, "the server's reason is shown");
  assert.match(m.container.textContent, /Spam offer/, "the report is still listed");
  await m.unmount();
});

test("CIV010: without the moderator permission the screen says so and offers no decision", async () => {
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/community/reports") return Promise.reject(Object.assign(new Error("Your role can't do that."), { status: 403 }));
      if (path === "/api/v8/org/community/comments/reports") return Promise.reject(Object.assign(new Error("Your role can't do that."), { status: 403 }));
      if (path === "/api/v8/org/community/posts") return Promise.resolve({ rows: [] });
      return undefined;
    },
  });
  await m.render(m.CIV010, A);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Your role here doesn't include moderation/, "the refusal is explained");
  assert.equal(m.button("Hide"), null, "no decision is offered without the permission");
  await m.unmount();
});

test("CIV010: a decision pending under account A never reports its result under account B", async () => {
  let who = "A";
  const m = await mount({
    respond: (path) => {
      if (path === "/api/v8/org/community/reports") return Promise.resolve({ rows: [who === "A" ? REPORT(7, "Spam offer") : REPORT(9, "Beta spam")] });
      if (path === "/api/v8/org/community/comments/reports") return Promise.resolve({ rows: [] });
      if (path === "/api/v8/org/community/posts") return Promise.resolve({ rows: [] });
      return undefined;
    },
  });
  await m.render(m.CIV010, A);
  await m.click("Alpha Org");
  await m.click("Hide");
  assert.equal(m.actions.length, 1, "A's decision left the screen");

  who = "B";
  await m.render(m.CIV010, B);
  await m.click("Alpha Org");
  assert.match(m.container.textContent, /Beta spam/, "B sees its own report");
  m.actions[0].resolve({ post: "P-A9", decision: "hide" });
  await m.flush();
  assert.doesNotMatch(m.container.textContent, /Post hidden/, "A's decision result is not shown under B");
  await m.unmount();
});
