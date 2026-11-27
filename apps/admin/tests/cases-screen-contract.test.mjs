import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import policy from '../../../backend/admin-route-policy.cjs';
import { holds } from '../src/live.js';

const screen = readFileSync(new URL('../src/screens/Cases.jsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('Cases screen is mounted only behind the support case read grant', () => {
  assert.match(app, /"x\/support-cases":\s*\{\s*label:\s*"Support cases",\s*need:\s*"support\.case\.read",\s*C:\s*Cases/);
  assert.equal(holds([{ action: 'support.case.read', scope: 'global' }], 'support.case.read'), true);
  assert.equal(holds([{ action: 'support.case.read', scope: 'org:19' }], 'support.case.read'), false);
  assert.equal(policy.classify('GET', '/api/admin/support-cases').staffOnly, true);
  assert.equal(policy.classify('PATCH', '/api/admin/support-cases/44').action, 'support.case.update');
});

test('Cases UI consumes staff-safe DTO fields and does not request customer UUIDs', () => {
  assert.match(screen, /assigned_staff_code/);
  assert.match(screen, /call\("\/api\/admin\/support-cases"/);
  assert.doesNotMatch(screen, /assigned_staff_id|user_id|howdi_id|customerId/);
});

const { createServer } = await import("vite");
const { default: react } = await import("@vitejs/plugin-react");
const { fileURLToPath } = await import("node:url");
const { installDom, find } = await import("../../customer/tests/lib/mini-dom.mjs");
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
const { default: Cases } = await server.ssrLoadModule("/src/screens/Cases.jsx");
const { setToken } = await server.ssrLoadModule("/src/live.js");

const READ = { action: "support.case.read", scope: "global" };
const UPDATE = { action: "support.case.update", scope: "global" };
const ownCase = {
  case_id: "41", status: "OPEN", module: "CONNECT", subject: "Community issue", reference_id: "TEST-COMMUNITY",
  assigned_staff_code: "STF-41", assigned_to_me: true,
};
const otherCase = {
  case_id: "42", status: "OPEN", module: "SHOP", subject: "Seller issue", reference_id: "TEST-SELLER",
  assigned_staff_code: "STF-41", assigned_to_me: false,
};
const unassignedCase = { ...otherCase, case_id: "43", reference_id: null, assigned_staff_code: null };
const closedCase = { ...unassignedCase, case_id: "44", status: "CLOSED" };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function fixture(t, grants = [READ, UPDATE]) {
  const container = document.createElement("div");
  const root = createRoot(container);
  const originalFetch = globalThis.fetch;
  const records = new Map([ownCase, otherCase, unassignedCase, closedCase].map((item) => [item.case_id, item]));
  const reads = [];
  const writes = [];
  const replies = { detail: null, write: null };
  setToken("synthetic-case-staff");
  globalThis.fetch = async (path, options) => {
    const { pathname } = new URL(path, "https://fixtures.invalid");
    if (options.method !== "GET") {
      writes.push({ pathname, method: options.method, body: JSON.parse(options.body) });
      return replies.write ?? json({ status: "success" });
    }
    reads.push(pathname);
    const id = pathname.split("/").pop();
    if (id === "support-cases") return json({ count: 40, cases: [...records.values()] });
    return replies.detail?.(id) ?? json({ item: records.get(id), events: [] });
  };
  t.after(async () => {
    await act(async () => root.unmount());
    setToken(null);
    globalThis.fetch = originalFetch;
  });
  const button = (label) => find(container, (node) => node.tagName === "BUTTON" && node.textContent === label);
  const props = (node) => node[Object.keys(node).find((name) => name.startsWith("__reactProps$"))];
  const press = (label) => act(async () => props(button(label)).onClick());
  const render = (search = "") => act(async () => root.render(createElement(Cases, { grants, search })));
  await render();
  return { container, records, replies, reads, writes, button, press, render, props };
}

test("case search filters only the currently loaded references and IDs", async (t) => {
  const { container, render, reads, button } = await fixture(t);
  await render("test-seller");
  assert.ok(button("42"));
  assert.ok(!button("41"));
  assert.match(container.textContent, /40 cases · showing 1 matching loaded cases/);
  await render("41");
  assert.ok(button("41"));
  assert.ok(!button("42"));
  await render("unmatched");
  assert.match(container.textContent, /Search uses only the cases loaded for this status/);
  assert.deepEqual(reads, ["/api/admin/support-cases"]);
});

test("owner actions follow the server assignment marker and case lifecycle", async (t) => {
  const { container, button, press, props } = await fixture(t);
  await press("41");
  assert.ok(button("Release case"));
  assert.ok(button("Set In Progress"));
  assert.ok(!button("Claim case"));
  const note = find(container, (node) => node.tagName === "TEXTAREA");
  await act(async () => props(note).onChange({ target: { value: "Draft for 41 only" } }));
  await press("42");
  assert.ok(!button("Set In Progress"));
  assert.ok(!button("Release case"));
  assert.ok(!button("Claim case"));
  await press("41");
  assert.equal(props(find(container, (node) => node.tagName === "TEXTAREA")).value, "");
  await press("43");
  assert.ok(button("Claim case"));
  assert.ok(!button("Set In Progress"));
  await press("44");
  assert.ok(!button("Claim case"));
});

test("denied and malformed detail responses hide records and controls, with read retry for failures", async (t) => {
  const { container, button, press, replies } = await fixture(t);
  replies.detail = () => json({ item: ownCase, events: [], message: "Sensitive case" }, 403);
  await press("41");
  assert.match(container.textContent, /Access denied/);
  assert.doesNotMatch(container.textContent, /Sensitive case/);
  assert.ok(button("Close details"));
  assert.ok(!button("Release case"));
  await press("Close details");
  replies.detail = () => json({ item: otherCase, events: [{ action: {} }] });
  await press("41");
  assert.match(container.textContent, /unexpected case response/);
  assert.ok(!button("Release case"));
  replies.detail = () => json({ item: ownCase, events: [] });
  await press("Retry case details");
  assert.ok(button("Release case"));
});

test("unconfirmed mutations trigger readback without claiming success", async (t) => {
  const { container, button, press, replies, reads, writes } = await fixture(t);
  await press("43");
  replies.write = json({ status: "success", case_id: "41", case_status: "OPEN", action: "CLAIMED", assigned_to_me: true });
  await press("Claim case");
  assert.deepEqual(writes, [{ pathname: "/api/admin/support-cases/43", method: "PATCH", body: { action: "claim" } }]);
  assert.match(container.textContent, /could not be confirmed/);
  assert.doesNotMatch(container.textContent, /saved and audited/);
  assert.equal(reads.filter((path) => path.endsWith("/43")).length, 2);
  assert.ok(button("Claim case"));
});

test("read-only staff see data without mutation controls", async (t) => {
  const { container, button, press, writes } = await fixture(t, [READ]);
  await press("41");
  assert.match(container.textContent, /Case history/);
  assert.ok(!button("New case"));
  assert.ok(!button("Release case"));
  assert.ok(!button("Add internal note"));
  assert.equal(writes.length, 0);
});

test("a matching audited response refreshes the selected case and queue", async (t) => {
  const { container, records, replies, button, press, reads } = await fixture(t);
  await press("43");
  records.set("43", { ...unassignedCase, assigned_staff_code: "STF-41", assigned_to_me: true });
  replies.write = json({ status: "success", case_id: "43", case_status: "OPEN", action: "CLAIMED", assigned_to_me: true });
  await press("Claim case");
  assert.match(container.textContent, /Case update saved and audited/);
  assert.equal(reads.filter((path) => path.endsWith("/43")).length, 2);
  assert.equal(reads.filter((path) => path.endsWith("/support-cases")).length, 2);
  assert.ok(button("Release case"));
  assert.ok(!button("Claim case"));
});

test("pending and retained handlers cannot dispatch duplicate or wrong-session writes", async (t) => {
  const { container, replies, writes, button, press, props } = await fixture(t);
  await press("43");
  let finish;
  replies.write = new Promise((resolve) => { finish = resolve; });
  const retainedClaim = props(button("Claim case")).onClick;
  await act(async () => { retainedClaim(); retainedClaim(); });
  assert.equal(writes.length, 1);
  assert.ok(props(button("Claim case")).disabled);
  await press("42");
  setToken("synthetic-different-staff");
  await act(async () => {
    retainedClaim();
    finish(json({ status: "success", case_id: "43", case_status: "OPEN", action: "CLAIMED", assigned_to_me: true }));
  });
  assert.equal(writes.length, 1);
  assert.doesNotMatch(container.textContent, /Case update saved and audited/);
});
