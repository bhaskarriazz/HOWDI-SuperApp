import assert from "node:assert/strict";
import { installDom } from "./lib/mini-dom.mjs";

const { document } = installDom();
globalThis.localStorage = new Map();
const storage = globalThis.localStorage;
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};

const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { useSchool } = await loadModule("./src/v8/zen/learn/SchoolShared.jsx");
const { readSpace, writeSpace } = await import("../src/v8/zen/learn/schoolApi.js");
const { createElement: h, useLayoutEffect } = React;

const calls = [];
const commits = [];
let resolveB;
let ctx = {
  user: { public_username: "synthetic_a" },
  sessionBoundary: "opaque-session-a",
  authEpoch: 1,
  api: async (path) => { calls.push({ path, session: ctx.sessionBoundary }); return { spaces: [{ code: "ORG-A", name: "Synthetic A School", kind: "school" }] }; },
};
function Probe({ value }) {
  const state = useSchool(value);
  useLayoutEffect(() => { commits.push(document.body.textContent); });
  return h("div", null, `${state.state}:${state.space || ""}:${state.schools.map((s) => s.code).join(",")}`);
}

const container = document.createElement("div");
document.body.appendChild(container);
const root = createRoot(container);
await React.act(async () => { root.render(h(Probe, { value: ctx })); await new Promise((resolve) => setTimeout(resolve, 0)); });
assert.ok(calls.some((call) => call.path === "/api/v8/org/spaces"), "signed-in public Customer DTO queries its organization spaces");
assert.match(container.textContent, /^ready:ORG-A:ORG-A$/, "a public-identity account loads its school, not signed out");

writeSpace("ORG-A", "session:opaque-session-a");
writeSpace("ORG-B", "session:opaque-session-b");
assert.equal(readSpace("session:opaque-session-a"), "ORG-A");
assert.equal(readSpace("session:opaque-session-b"), "ORG-B");

const oldCommitCount = commits.length;
ctx = {
  user: { public_username: "synthetic_b" },
  sessionBoundary: "opaque-session-b",
  authEpoch: 2,
  api: async (path) => {
    calls.push({ path, session: ctx.sessionBoundary });
    return new Promise((resolve) => { resolveB = () => resolve({ spaces: [{ code: "ORG-B", name: "Synthetic B School", kind: "school" }] }); });
  },
};
await React.act(async () => { root.render(h(Probe, { value: ctx })); await new Promise((resolve) => setTimeout(resolve, 0)); });
assert.ok(commits.slice(oldCommitCount).every((text) => !text.includes("ORG-A")), "A's institution selection never reappears across the session boundary");
await React.act(async () => { resolveB(); await new Promise((resolve) => setTimeout(resolve, 0)); });
assert.match(container.textContent, /^ready:ORG-B:ORG-B$/, "B loads only B's institution selection");
assert.ok(calls.some((call) => call.path === "/api/v8/org/spaces" && call.session === "opaque-session-b"));

await React.act(async () => root.unmount());
document.body.removeChild(container);
console.log("PASS mounted public-auth DTO school loading and session-scoped space isolation");
