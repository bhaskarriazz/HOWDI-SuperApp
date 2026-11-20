import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find, findAll } from "./lib/mini-dom.mjs";

installDom();
if (!document.body.classList) {
  const classes = new Set();
  document.body.classList = {
    add: (...values) => values.forEach((value) => classes.add(value)),
    remove: (...values) => values.forEach((value) => classes.delete(value)),
    contains: (value) => classes.has(value),
  };
}
if (!document.querySelector) document.querySelector = () => null;

const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { SPARK_ASSISTANTS } = await loadModule("./src/v8/zen/home/extra/sparkAssistants.jsx");
const { act, createElement: h, useState } = React;
const user = { id: "spark-test-account", public_username: "spark-test" };
const kinds = { SPK010: "business", SPK011: "agriculture", SPK012: "career", SPK013: "events", SPK014: "media" };
const render = async (container, Component, ctx) => {
  const root = createRoot(container);
  await act(async () => {
    root.render(h(Component, { ctx, back: () => {} }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return root;
};

test("SPK010–014 use confirmed mock copy and keep their assistant-specific history request", async () => {
  for (const [id, Component] of Object.entries(SPARK_ASSISTANTS)) {
    const calls = [];
    const ctx = {
      user,
      api: async (path) => {
        calls.push(path);
        if (path === "/api/v8/spark/status") {
          return { available: true, real_ai: false, mock: true, quota: { remaining: 4, daily_limit: 10 } };
        }
        return { conversations: [] };
      },
    };
    const container = document.createElement("div");
    const root = await render(container, Component, ctx);

    assert.match(container.textContent, /Test mode/);
    assert.match(container.textContent, /uses a mock provider/);
    assert.match(container.textContent, /4 of 10 test messages left today/);
    const inputs = findAll(container, (node) => node.tagName === "INPUT");
    assert.equal(inputs.length, 1);
    assert.equal(inputs[0].hasAttribute("disabled"), false);
    assert.ok(calls.includes(`/api/v8/spark/conversations?assistant=${kinds[id]}`));
    await act(async () => root.unmount());
  }
});

test("SPK assistants reflect confirmed real and unavailable provider states", async () => {
  for (const [status, expected, disabled, testMode] of [
    [{ available: true, real_ai: true, mock: false }, /real AI provider/, false, false],
    [{ available: false, reason: "Provider is offline." }, /Provider is offline/, true, false],
    [{ available: true, real_ai: false, mock: true }, /Test mode/, false, true],
  ]) {
    const ctx = {
      user,
      api: async (path) => path === "/api/v8/spark/status" ? status : { conversations: [] },
    };
    const container = document.createElement("div");
    const root = await render(container, SPARK_ASSISTANTS.SPK010, ctx);

    assert.match(container.textContent, expected);
    assert.equal(/Test mode/.test(container.textContent), testMode);
    assert.equal(find(container, (node) => node.tagName === "INPUT")?.hasAttribute("disabled"), disabled);
    await act(async () => root.unmount());
  }
});

test("SPK assistants do not claim test mode or send while provider mode is unconfirmed", async () => {
  const calls = [];
  const ctx = {
    user,
    api: async (path) => {
      calls.push(path);
      if (path === "/api/v8/spark/status") return { available: true, real_ai: true };
      return { conversations: [] };
    },
  };
  const container = document.createElement("div");
  const root = await render(container, SPARK_ASSISTANTS.SPK010, ctx);

  assert.match(container.textContent, /provider mode couldn’t be confirmed/i);
  assert.doesNotMatch(container.textContent, /Test mode/);
  assert.equal(find(container, (node) => node.tagName === "INPUT")?.hasAttribute("disabled"), true);
  assert.equal(find(container, (node) => node.tagName === "BUTTON" && node.textContent.includes("Send"))?.hasAttribute("disabled"), true);
  assert.ok(calls.includes("/api/v8/spark/conversations?assistant=business"));
  await act(async () => root.unmount());
});

test("SPK assistant status failures stay honest and cannot leak across account changes", async () => {
  let resolveFirstStatus;
  const calls = [];
  const ctxFor = (id) => ({
    user: { id, public_username: id },
    sessionBoundary: id,
    api: async (path) => {
      calls.push(`${id}:${path}`);
      if (path === "/api/v8/spark/status" && id === "first") {
        return new Promise((resolve) => { resolveFirstStatus = resolve; });
      }
      if (path === "/api/v8/spark/status") throw new Error("offline");
      return { conversations: [] };
    },
  });
  let update;
  function Harness() {
    const [ctx, setCtx] = useState(ctxFor("first"));
    update = setCtx;
    return h(SPARK_ASSISTANTS.SPK010, { ctx, back: () => {} });
  }
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.match(container.textContent, /Checking Spark availability/);
  assert.equal(find(container, (node) => node.tagName === "INPUT")?.hasAttribute("disabled"), true);
  await act(async () => {
    update(ctxFor("second"));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await act(async () => {
    resolveFirstStatus({ available: true, real_ai: false, mock: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  assert.match(container.textContent, /provider mode couldn’t be confirmed/i);
  assert.doesNotMatch(container.textContent, /Test mode/);
  assert.ok(calls.includes("second:/api/v8/spark/status"));
  await act(async () => root.unmount());
});
