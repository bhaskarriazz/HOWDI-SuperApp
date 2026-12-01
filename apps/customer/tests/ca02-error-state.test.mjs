// CA02 uses synthetic School API failures; this is not authenticated or PostgreSQL acceptance.
import assert from "node:assert/strict";
import test from "node:test";
import { installDom, find, dispatch } from "./lib/mini-dom.mjs";

const { document } = installDom();
document.body.classList = { add() {}, remove() {} };
document.querySelector = () => null;
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { CA02 } = await loadModule("./src/v8/zen/learn/SchoolScreens.jsx");
const { act, createElement: h } = React;

function mount(status, code) {
  let todayCalls = 0;
  const writes = [];
  const ctx = {
    user: { id: "synthetic-student" },
    sessionBoundary: "synthetic-session-A",
    authEpoch: 1,
    api(path, options = {}) {
      if ((options.method || "GET") !== "GET") writes.push(`${options.method} ${path}`);
      if (path === "/api/v8/org/spaces") return Promise.resolve({
        spaces: [{ code: "ORG-SYNTHETIC-CA02", kind: "school", name: "Synthetic School", role: "student", role_label: "Student" }],
      });
      if (path === "/api/v8/school/me/today") {
        todayCalls += 1;
        return Promise.reject(Object.assign(new Error("Synthetic School failure"), { status, code }));
      }
      return Promise.reject(Object.assign(new Error("Unexpected synthetic route"), { status: 404 }));
    },
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = () => act(async () => {
    root.render(h(CA02, { back() {}, go() {}, ctx }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const button = (label) => find(container, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === label);
  return { container, root, render, flush, button, writes, get todayCalls() { return todayCalls; }, unmount: () => act(async () => { root.unmount(); document.body.removeChild(container); }) };
}

test("CA02 reports 503 honestly and retries only after an explicit tap", async () => {
  const s = mount(503, "ORG_NOT_READY");
  await s.render();
  assert.match(s.container.textContent, /School features aren’t switched on in this environment yet/);
  assert.doesNotMatch(s.container.textContent, /This is the student view|No notes yet/);
  assert.equal(s.todayCalls, 1, "one initial read is made");
  assert.ok(s.button("Try again"), "503 has a manual retry");
  assert.deepEqual(s.writes, [], "the student screen sends no School write");

  await s.flush();
  assert.equal(s.todayCalls, 1, "the failed read is not automatically repeated");
  await act(async () => { dispatch(s.container, s.button("Try again"), "click"); await Promise.resolve(); });
  await s.flush();
  assert.equal(s.todayCalls, 2, "one retry follows the user's tap");
  assert.deepEqual(s.writes, []);
  await s.unmount();
});

test("CA02 shows a 403 permission denial without offering retry or false empty content", async () => {
  const s = mount(403, "NOT_ALLOWED");
  await s.render();
  assert.match(s.container.textContent, /Your role in this school doesn’t include this/);
  assert.doesNotMatch(s.container.textContent, /Try again|This is the student view|No notes yet/);
  assert.equal(s.todayCalls, 1);
  assert.deepEqual(s.writes, []);
  await s.unmount();
});
