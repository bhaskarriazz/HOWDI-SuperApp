import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { find, installDom } from "../../customer/tests/lib/mini-dom.mjs";

installDom();
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  plugins: [react()],
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const { default: OrgReview } = await server.ssrLoadModule("/src/screens/OrgReview.jsx");
const { setToken } = await server.ssrLoadModule("/src/live.js");

const CASE_A = "ORG-AAAAAAAAAAAA";
const CASE_B = "ORG-BBBBBBBBBBBB";
const details = (code, name) => ({
  tenant: { code, name, kind: "business", status: "applied" },
  application: null,
  viewer: { independent: true },
  actions: [{ to: "under_verification", reason_codes: ["review_started"] }],
  history: [],
});
const hashFor = (code) => `#/orgs?code=${code}`;
const json = (data) => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

async function fixture(t, { pendingCaseB } = {}) {
  const container = document.createElement("div");
  const root = createRoot(container);
  const originalFetch = globalThis.fetch;
  const originalLocation = window.location;
  const requests = [];
  const transition = deferred();
  const base = "/api/admin/v1/org";
  window.location = new URL(`https://fixtures.invalid/${hashFor(CASE_A)}`);
  setToken("synthetic-staff-a");
  globalThis.fetch = async (path, options) => {
    const { pathname } = new URL(path, "https://fixtures.invalid");
    if (pathname === "/api/admin/reviewer/link") return json({ linked: true, effective: true });
    if (pathname === `${base}/applications`) return json({ applications: [] });
    if (pathname.endsWith("/audit")) return json({ events: [] });
    if (pathname === `${base}/tenants/${CASE_A}`) return json(details(CASE_A, "Synthetic case A"));
    if (pathname === `${base}/tenants/${CASE_B}`) return pendingCaseB?.promise ?? json(details(CASE_B, "Synthetic case B"));
    if (pathname.endsWith("/transitions") && options.method === "POST") {
      requests.push({ pathname, headers: options.headers, body: JSON.parse(options.body) });
      return transition.promise;
    }
    throw new Error("Unexpected synthetic request");
  };
  t.after(async () => {
    await act(async () => root.unmount());
    setToken(null);
    window.location = originalLocation;
    globalThis.fetch = originalFetch;
  });
  const showCase = async (code) => {
    window.location.hash = hashFor(code);
    await act(async () => root.render(createElement(OrgReview, { params: { code } })));
  };
  const startReview = () => {
    const button = find(container, (node) => node.tagName === "BUTTON" && node.textContent === "Start review");
    assert.ok(button, "review action is mounted");
    const reactProps = Object.keys(button).find((key) => key.startsWith("__reactProps$"));
    return button[reactProps].onClick;
  };
  await showCase(CASE_A);
  return { container, showCase, startReview, requests, transition };
}

test("an active decision sends once and keeps the existing transition payload and navigation", async (t) => {
  const { container, startReview, requests, transition } = await fixture(t);
  const start = startReview();
  await act(async () => { start(); start(); });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].pathname, `/api/admin/v1/org/tenants/${CASE_A}/transitions`);
  assert.equal(requests[0].headers["x-howdi-admin-token"], "synthetic-staff-a");
  assert.match(requests[0].headers["idempotency-key"], /^adm-[a-f0-9]{32}$/);
  assert.deepEqual(requests[0].body, { to: "under_verification", reason_code: "review_started", expected_status: "applied" });
  await act(async () => transition.resolve(json({ status: "success" })));
  assert.equal(window.location.hash, `#/orgs?status=under_verification&code=${CASE_A}`);
  assert.match(container.textContent, /Start review: recorded/);
});

test("an old case disappears while the next case loads and its delayed result cannot redirect", async (t) => {
  const pendingCaseB = deferred();
  const { container, showCase, startReview, requests, transition } = await fixture(t, { pendingCaseB });
  await act(async () => { startReview()(); });
  assert.equal(requests.length, 1);
  await showCase(CASE_B);
  assert.doesNotMatch(container.textContent, /Synthetic case A/);
  assert.match(container.textContent, /Loading application/);
  await act(async () => transition.resolve(json({ status: "success" })));
  assert.equal(window.location.hash, hashFor(CASE_B));
  await act(async () => pendingCaseB.resolve(json(details(CASE_B, "Synthetic case B"))));
  assert.match(container.textContent, /Synthetic case B/);
  assert.doesNotMatch(container.textContent, /Start review: recorded/);
});

test("a stale handler sends no write after a route or staff session changes before rerender", async (t) => {
  const { container, startReview, requests, transition } = await fixture(t);
  const start = startReview();
  window.location.hash = hashFor(CASE_B);
  start();
  window.location.hash = hashFor(CASE_A);
  setToken("synthetic-staff-b");
  start();
  assert.equal(requests.length, 0);
  setToken(null);
  start();
  assert.equal(requests.length, 0);
  assert.doesNotMatch(container.textContent, /Start review: recorded/);
  transition.resolve(json({ status: "success" }));
});
