// Pre-dispatch request safety for Connect/Events and Organisation screens:
// deferred ctx.api calls scheduled in useEffect must not fire after an Account A -> B or Organisation A -> B switch
// (or unmount), while existing post-dispatch response fences remain intact.
import test from "node:test";
import assert from "node:assert/strict";

const A = "session-aaaaaaaa-0000-4000-8000-000000000001";
const B = "session-bbbbbbbb-0000-4000-8000-000000000002";
const user = { id: "1", public_username: "alice" };
const SPACES = [{ code: "ALPHA", name: "Alpha Org" }, { code: "BETA", name: "Beta Org" }];

function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function setupDom() {
  const { installDom, find, dispatch } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const { CONNECT_EVENTS } = await loadModule("./src/v8/zen/home/extra/connectEvents.jsx");
  const { SCREENS } = await loadModule("./src/v8/zen/home/extra/org.jsx");
  const { act, createElement: h } = React;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
  const unmount = async () => { await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { act, h, root, container, find, dispatch, flush, unmount, CONNECT_EVENTS, SCREENS };
}

function measureScheduled(fn) {
  let scheduled = 0;
  const origResolve = Promise.resolve.bind(Promise);
  Promise.resolve = (...args) => {
    const p = origResolve(...args);
    if (args.length === 0) {
      const origThen = p.then.bind(p);
      p.then = (...thenArgs) => {
        scheduled += 1;
        return origThen(...thenArgs);
      };
    }
    return p;
  };
  try {
    fn();
  } finally {
    Promise.resolve = origResolve;
  }
  return scheduled;
}

test("mounted EVT001: Account A -> B before deferred /mine dispatch issues zero stale Account A requests", async () => {
  const m = await setupDom();
  let current = A;
  const calls = [];
  const boundaryChecks = [];
  const makeCtx = (boundary) => ({
    user,
    sessionBoundary: boundary,
    requireLogin() {},
    isLiveInstance: () => true,
    isCurrentBoundary: (b) => {
      boundaryChecks.push(b);
      return b === current;
    },
    api: (path) => {
      calls.push({ boundary, path });
      return Promise.resolve({ rows: [{ code: `EVT-${boundary.slice(8, 11)}`, title: `${boundary === A ? "Alpha" : "Beta"} event`, status: "registered", organisation: "Org", starts_at: "2026-12-05T10:00" }] });
    },
  });

  // Commit Account A in its own act() while instrumenting Promise.resolve() to prove A's deferred request was scheduled.
  const scheduledForA = measureScheduled(() => {
    m.act(() => {
      m.root.render(m.h(m.CONNECT_EVENTS.EVT001, { ctx: makeCtx(A), params: {}, back() {}, go() {} }));
    });
  });

  assert.equal(scheduledForA, 1, "Account A's useEffect committed and scheduled its deferred request");
  assert.ok(boundaryChecks.includes(A), "Account A's pre-dispatch boundary check ran");
  assert.equal(calls.length, 0, "Account A's ctx.api has not dispatched yet");

  // Switch to Account B before flushing microtasks.
  current = B;
  m.act(() => {
    m.root.render(m.h(m.CONNECT_EVENTS.EVT001, { ctx: makeCtx(B), params: {}, back() {}, go() {} }));
  });
  await m.flush();

  assert.equal(calls.filter((c) => c.boundary === A).length, 0, "zero stale ctx.api calls for Account A");
  assert.equal(calls.filter((c) => c.boundary === B && c.path === "/api/v8/org/events/mine").length, 1, "Account B dispatches its own /mine request");
  assert.match(m.container.textContent, /Beta event/);
  assert.doesNotMatch(m.container.textContent, /Alpha event/);
  await m.unmount();
});

test("mounted ORG001: Account A -> B before deferred /spaces dispatch issues zero stale Account A requests", async () => {
  const m = await setupDom();
  let current = A;
  const calls = [];
  const boundaryChecks = [];
  const makeCtx = (boundary) => ({
    user,
    sessionBoundary: boundary,
    requireLogin() {},
    isLiveInstance: () => true,
    isCurrentBoundary: (b) => {
      boundaryChecks.push(b);
      return b === current;
    },
    api: (path) => {
      calls.push({ boundary, path });
      return Promise.resolve({ spaces: [{ code: boundary === A ? "ALPHA" : "BETA", name: boundary === A ? "Alpha Org" : "Beta Org", kind: "other", role: "member" }] });
    },
  });

  const scheduledForA = measureScheduled(() => {
    m.act(() => {
      m.root.render(m.h(m.SCREENS.ORG001, { ctx: makeCtx(A), params: {}, back() {}, go() {} }));
    });
  });

  assert.equal(scheduledForA, 1, "Account A's useEffect committed and scheduled its deferred /spaces request");
  assert.ok(boundaryChecks.includes(A), "Account A's pre-dispatch boundary check ran");
  assert.equal(calls.length, 0, "Account A's ctx.api has not dispatched yet");

  current = B;
  m.act(() => {
    m.root.render(m.h(m.SCREENS.ORG001, { ctx: makeCtx(B), params: {}, back() {}, go() {} }));
  });
  await m.flush();

  assert.equal(calls.filter((c) => c.boundary === A).length, 0, "zero stale /spaces requests for Account A");
  assert.equal(calls.filter((c) => c.boundary === B && c.path === "/api/v8/org/spaces").length, 1, "Account B dispatches its own /spaces request");
  assert.match(m.container.textContent, /Beta Org/);
  assert.doesNotMatch(m.container.textContent, /Alpha Org/);
  await m.unmount();
});

test("mounted EVT003: Organisation A -> B before deferred useGet dispatch issues zero stale ALPHA requests and preserves response fence", async () => {
  const m = await setupDom();
  let current = A;
  const calls = [];
  const pending = [];
  const ctx = {
    user,
    sessionBoundary: A,
    requireLogin() {},
    isLiveInstance: () => true,
    isCurrentBoundary: (b) => b === current,
    api: (path, opts = {}) => {
      const space = opts?.headers?.["X-HOWDI-Space"] || null;
      const d = deferred();
      calls.push({ path, space, ...d });
      if (path === "/api/v8/org/spaces") return Promise.resolve({ spaces: SPACES });
      pending.push({ path, space, ...d });
      return d.promise;
    },
  };

  await m.act(async () => {
    m.root.render(m.h(m.CONNECT_EVENTS.EVT003, { ctx, params: {}, back() {}, go() {} }));
  });
  await m.flush();

  const chip = (name) => m.find(m.container, (n) => n.nodeType === 1 && n.tagName === "BUTTON" && n.textContent.trim() === name);
  assert.ok(chip("Alpha Org") && chip("Beta Org"), "both organisations are rendered");

  // Commit Alpha Org in its own act() so useGet schedules ALPHA's deferred request, then switch to Beta Org before flushing.
  const scheduledForAlpha = measureScheduled(() => {
    m.act(() => {
      m.dispatch(m.container, chip("Alpha Org"), "click");
    });
  });
  assert.equal(scheduledForAlpha, 1, "Alpha Org's useGet committed and scheduled its deferred request");
  assert.equal(calls.filter((c) => c.space === "ALPHA").length, 0, "ALPHA's ctx.api has not dispatched yet");

  m.act(() => {
    m.dispatch(m.container, chip("Beta Org"), "click");
  });
  await m.flush();

  assert.equal(calls.filter((c) => c.space === "ALPHA").length, 0, "zero stale ALPHA requests dispatched");
  const betaCalls = pending.filter((c) => c.space === "BETA" && c.path === "/api/v8/org/events/list");
  assert.equal(betaCalls.length, 1, "BETA dispatches its own list request");

  // Response fence check: if BETA's in-flight request resolves after Account A -> B, it must not render under B.
  current = B;
  const ctxB = {
    ...ctx,
    sessionBoundary: B,
    api: (path, opts = {}) => {
      if (path === "/api/v8/org/spaces") return Promise.resolve({ spaces: [{ code: "GAMMA", name: "Gamma Org" }] });
      const space = opts?.headers?.["X-HOWDI-Space"] || null;
      calls.push({ boundary: B, path, space });
      return Promise.resolve({ rows: [{ code: "EVT-G1", title: "Gamma gala", status: "open", starts_at: "2026-12-05T10:00", going: 1 }] });
    },
  };
  await m.act(async () => {
    m.root.render(m.h(m.CONNECT_EVENTS.EVT003, { ctx: ctxB, params: { space: "GAMMA" }, back() {}, go() {} }));
  });
  await m.flush();

  betaCalls[0].resolve({ rows: [{ code: "EVT-B1", title: "Beta leaked", status: "open", starts_at: "2026-12-05T10:00", going: 2 }] });
  await m.flush();

  assert.match(m.container.textContent, /Gamma gala/);
  assert.doesNotMatch(m.container.textContent, /Beta leaked/, "existing response fence drops late Account A/BETA response");
  await m.unmount();
});
