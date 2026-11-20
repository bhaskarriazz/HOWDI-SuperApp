import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find, findAll } from "./lib/mini-dom.mjs";

installDom();
if (!document.body.classList) {
  const classes = new Set();
  document.body.classList = {
    add: (...c) => c.forEach((x) => classes.add(x)),
    remove: (...c) => c.forEach((x) => classes.delete(x)),
    contains: (x) => classes.has(x),
  };
}
if (!document.querySelector) {
  document.querySelector = () => null;
}
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");

const { SP02, sparkProviderMode } = await loadModule("./src/v8/zen/spark/SparkScreens.jsx");
const { act, createElement: h, useState } = React;

test("SP02 provider copy requires a confirmed available mock or real capability", () => {
  assert.equal(sparkProviderMode(null), "loading");
  assert.equal(sparkProviderMode({ available: false, real_ai: false, mock: true }), "unavailable");
  assert.equal(sparkProviderMode({ available: true, real_ai: false, mock: true }), "mock");
  assert.equal(sparkProviderMode({ available: true, real_ai: true, mock: false }), "real");
  assert.equal(sparkProviderMode({ available: true, real_ai: true, mock: true }), "unconfirmed");
  assert.equal(sparkProviderMode({ available: true }), "unconfirmed");
  assert.equal(sparkProviderMode({}), "unconfirmed");
});

test("SP02: renders mock provider honest banner", async () => {
  const fakeCtx = {
    user: { id: "u1", public_username: "testuser" },
    api: async () => ({ available: true, real_ai: false, mock: true, quota: { remaining: 10, daily_limit: 20 } }),
    headers: () => ({ Authorization: "Bearer t" })
  };

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SP02, { ctx: fakeCtx, back: () => {}, go: () => {} }));
  });

  const banner = find(container, (n) => n.textContent?.includes("Test mode — answers come from a mock provider"));
  assert.ok(banner, "Honest mock provider preview banner must be rendered");
});

test("SP02: provider status failure does not claim mock mode and blocks sending", async () => {
  const fakeCtx = {
    user: { id: "u-status-error", public_username: "testuser" },
    api: async () => { throw new Error("offline"); },
    headers: () => ({ Authorization: "Bearer t" })
  };
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SP02, { ctx: fakeCtx, back: () => {}, go: () => {} }));
  });

  assert.match(container.textContent, /provider mode couldn’t be confirmed/i);
  assert.doesNotMatch(container.textContent, /Test mode — answers come from a mock provider/i);
  assert.equal(find(container, (n) => n.getAttribute?.("aria-label") === "Ask a follow-up")?.getAttribute("disabled"), "");
  await act(async () => root.unmount());
});

test("SP02: session switch purges previous user messages and state", async () => {
  let currentUser = { id: "u_alice", public_username: "alice" };
  const fakeCtx = (u) => ({
    user: u,
    api: async () => ({ available: true, real_ai: false, mock: true, quota: { remaining: 5, daily_limit: 20 } }),
    headers: () => ({ Authorization: "Bearer t" })
  });

  let setUser;
  function Harness() {
    const [user, setU] = useState(currentUser);
    setUser = setU;
    return h(SP02, { ctx: fakeCtx(user), back: () => {}, go: () => {} });
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  // Switch user to Bob
  await act(async () => {
    setUser({ id: "u_bob", public_username: "bob" });
  });

  // Check that no previous chat remains
  const answers = findAll(container, (n) => n.getAttribute?.("data-testid") === "SP02-answer");
  assert.equal(answers.length, 0, "No messages should leak across account switch");

  // Logout (switch to null)
  await act(async () => {
    setUser(null);
  });

  const signinPrompt = find(container, (n) => n.textContent?.includes("Sign in to ask Spark"));
  assert.ok(signinPrompt, "Guest state prompt rendered on logout");
});
