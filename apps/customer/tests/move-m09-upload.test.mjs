// M09 file-read failure and retry use the existing authenticated Move API contract.
import assert from "node:assert/strict";
import test from "node:test";
import { installDom, find, findAll, dispatch } from "./lib/mini-dom.mjs";

const { document } = installDom();
globalThis.location = { hash: "" };
document.body.classList = { add() {}, remove() {} };
document.querySelector = () => null;
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { default: ZenMove } = await loadModule("./src/v8/zen/move/ZenMove.jsx");
const { act, createElement: h } = React;
const blankSummary = { count: 0, items: [], truncated: false };

test("M09 keeps document upload recoverable when the browser cannot read a file", async () => {
  const priorReader = globalThis.FileReader;
  const writes = [];
  const application = {
    code: "RA-SYNTHETIC01", vehicle_class: "Auto", zone: "Synthetic zone", state: "draft", reason: "", available: false,
    eligible_now: false, details: { plate: "AA01AA1111", age_confirmed: true, declaration: true }, document_kinds: [],
  };
  const ctx = {
    user: { id: "synthetic-driver", public_username: "synthetic_driver" },
    sessionBoundary: "move-synthetic-session",
    authEpoch: 1,
    isCurrentBoundary: (boundary) => boundary === "move-synthetic-session",
    isLiveInstance: () => true,
    entry: "M09",
    api(path, options = {}) {
      const method = options.method || "GET";
      if (method !== "GET") writes.push({ path, method, body: options.body });
      if (path === "/api/v8/rides/config") return Promise.resolve({ zone: "Synthetic zone", classes: ["Auto", "Cab"], modes: [], preview: false });
      if (path === "/api/v8/rides") return Promise.resolve({ applications: [structuredClone(application)], rides: [], offers: [] });
      if (path === "/api/v8/rides/active" || path === "/api/v8/move/requests/active") return Promise.resolve(blankSummary);
      if (path === "/api/v8/rides/applications/RA-SYNTHETIC01/document" && method === "POST") {
        application.document_kinds = [...new Set([...application.document_kinds, options.body.kind])];
        return Promise.resolve({ saved: true });
      }
      return Promise.reject(Object.assign(new Error(`Unexpected synthetic route: ${method} ${path}`), { status: 404 }));
    },
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = () => act(async () => {
    root.render(h(ZenMove, { ctx }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const button = (label) => find(document.body, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === label);
  const fileInput = () => find(document.body, (node) => node.nodeType === 1 && node.tagName === "INPUT" && (node.type === "file" || node.getAttribute("type") === "file"));

  try {
    await render();
    await flush();
    assert.match(container.textContent, /Status: draft · Synthetic zone/);
    const add = findAll(container, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === "Add")[0];
    assert.ok(add, "a missing required document has an upload action");
    await act(async () => { dispatch(container, add, "click"); });
    const input = fileInput();
    assert.ok(input, `the existing document picker is available; body=${document.body.textContent}; inputs=${findAll(document.body, (node) => node.nodeType === 1 && node.tagName === "INPUT").map((node) => JSON.stringify({ attrs: [...node.attributes], type: node.type }))}`);
    input.files = [{ name: "synthetic.png", size: 100 }];

    globalThis.FileReader = class { readAsDataURL() { this.onerror?.(new Error("synthetic file read failed")); } };
    await act(async () => { dispatch(document.body, input, "change"); await Promise.resolve(); });
    await flush();
    assert.match(document.body.textContent, /The selected file couldn’t be read/);
    assert.equal(writes.filter((write) => write.path.endsWith("/document")).length, 0, "failed local read sends no document request");

    globalThis.FileReader = class { readAsDataURL() { this.result = "data:image/png;base64,AA=="; this.onload?.(); } };
    input.files = [{ name: "synthetic.png", size: 100 }];
    await act(async () => { dispatch(document.body, input, "change"); await Promise.resolve(); });
    await flush();
    assert.equal(writes.filter((write) => write.path.endsWith("/document")).length, 1, "one deliberate retry sends one document request");
    assert.deepEqual(writes.find((write) => write.path.endsWith("/document")), {
      path: "/api/v8/rides/applications/RA-SYNTHETIC01/document", method: "POST", body: { kind: "licence", image: "data:image/png;base64,AA==" },
    });
    assert.match(container.textContent, /Driving licence.*On file/s, "readback reflects the server-confirmed document kind");
  } finally {
    await act(async () => { root.unmount(); document.body.removeChild(container); });
    globalThis.FileReader = priorReader;
  }
});
