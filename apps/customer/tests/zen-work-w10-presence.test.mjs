// W10 lifecycle regressions: mount the real screen with synthetic account-scoped API responses.
//   node --test apps/customer/tests/zen-work-w10-presence.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { installDom, find, dispatch } from "./lib/mini-dom.mjs";

const { document } = installDom();
document.body.classList = { add() {}, remove() {} };
document.querySelector = () => null;
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { W10 } = await loadModule("./src/v8/zen/work/ZenWorkWorker.jsx");
const { act, createElement: h, useState } = React;
const realSetInterval = globalThis.setInterval;
globalThis.setInterval = () => 0;
process.on("exit", () => { globalThis.setInterval = realSetInterval; });

const deferred = () => {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const accountData = (account, presence) => ({
  worker: {
    presence, person: { display_name: `Worker ${account}` }, service: `${account} service`,
    city: `${account} city`, ref: `W-${account}`, live: true,
  },
  earnings: { today: account === "A" ? 111 : 222, jobs_done: account === "A" ? 1 : 2 },
});
const offerData = (account) => ({
  items: [{
    public_key: `OFFER-${account}`, summary: `${account} repair`, service: `${account} service`,
    area: `${account} area`, starts_at: "2026-11-10T04:30:00.000Z", amount: account === "A" ? 111 : 222,
  }],
});

function mount(width, initialAccount = "A") {
  globalThis.window.innerWidth = width;
  const requests = []; const messages = []; let switchAccount;
  function Harness() {
    const [account, setAccount] = useState(initialAccount);
    switchAccount = (next) => setAccount(next);
    const ctx = {
      user: { id: account },
      api(path, options = {}) {
        const result = deferred();
        requests.push({ account, path, options, ...result });
        return result.promise;
      },
    };
    return h(W10, { go() {}, back() {}, ctx, say: (message) => messages.push(message) });
  }
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = () => act(async () => { root.render(h(Harness)); });
  const switchTo = (account) => act(async () => { switchAccount(account); });
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const text = () => container.textContent;
  const toggle = () => find(container, (node) => node.nodeType === 1 && node.getAttribute("role") === "switch");
  const clickToggle = () => act(async () => {
    const button = toggle();
    assert.ok(button, "presence toggle is rendered");
    dispatch(container, button, "click");
  });
  const reply = (request, value) => act(async () => { request.resolve(value); await Promise.resolve(); });
  const fail = (request, error = new Error("status request failed")) => act(async () => { request.reject(error); await Promise.resolve(); });
  const pending = (account, suffix) => requests.filter((request) => request.account === account && request.path.endsWith(suffix));
  const answerJobs = async (account) => {
    for (const request of requests.filter((item) => item.account === account && item.path.includes("/worker/jobs?"))) {
      await reply(request, request.path.endsWith("tab=offers") ? offerData(account) : { items: [] });
    }
  };
  const loadAccount = async (account, presence) => {
    const me = pending(account, "/worker/me").at(-1);
    assert.ok(me, `${account} /worker/me request exists`);
    await reply(me, accountData(account, presence));
    await flush();
    await answerJobs(account);
    await flush();
  };
  return {
    container, requests, messages, render, switchTo, flush, text, toggle, clickToggle,
    reply, fail, pending, answerJobs, loadAccount,
    unmount: () => act(async () => { root.unmount(); document.body.removeChild(container); }),
  };
}
const checked = (screen) => screen.toggle()?.getAttribute("aria-checked");
const hasAttribute = (root, name, value) => Boolean(find(root, (node) => node.nodeType === 1 && node.getAttribute(name) === value));

test("390px and 768px: A's optimistic presence and delayed failure never affect B", async () => {
  for (const width of [390, 768]) {
    const s = mount(width);
    await s.render();
    await s.loadAccount("A", "offline");
    assert.equal(checked(s), "false");
    await s.clickToggle();
    assert.equal(checked(s), "true", "online change is optimistic while A's request is pending");
    const status = s.pending("A", "/worker/status")[0];
    assert.ok(status, "A's status request is held");

    await s.switchTo("B");
    await s.flush();
    assert.doesNotMatch(s.text(), /Worker A|A service|A city|A repair/, "A's loaded data is hidden at the account boundary");
    await s.loadAccount("B", "offline");
    assert.equal(checked(s), "false", "B uses B's offline status, not A's optimistic online state");
    assert.match(s.text(), /Worker B/);
    assert.match(s.text(), /₹222/);

    await s.fail(status, new Error("A status failed"));
    await s.flush();
    assert.equal(checked(s), "false", "A's delayed failure cannot change B's status");
    assert.deepEqual(s.messages, [], "A's delayed failure is not reported into B's session");
    assert.match(s.text(), /B repair/);
    await s.unmount();
  }
});

test("390px and 768px: delayed status success from A cannot announce into B", async () => {
  for (const width of [390, 768]) {
    const s = mount(width);
    await s.render();
    await s.loadAccount("A", "offline");
    await s.clickToggle();
    const status = s.pending("A", "/worker/status")[0];
    await s.switchTo("B");
    await s.flush();
    await s.loadAccount("B", "offline");
    assert.deepEqual(s.messages, []);

    await s.reply(status, {});
    await s.flush();
    assert.deepEqual(s.messages, [], "A's completion message is ignored after the account switch");
    assert.equal(checked(s), "false", "A's success cannot change B's offline status");
    assert.match(s.text(), /B repair/);
    await s.unmount();
  }
});

test("390px and 768px: late /worker/me from A cannot replace B or B's offers and earnings", async () => {
  for (const width of [390, 768]) {
    const s = mount(width);
    await s.render();
    const aLoad = s.pending("A", "/worker/me")[0];
    assert.ok(aLoad, "A's initial worker request is held");
    await s.switchTo("B");
    await s.flush();
    const bLoad = s.pending("B", "/worker/me")[0];
    assert.ok(bLoad, "B's worker request starts after the account switch");
    await s.reply(bLoad, accountData("B", "online"));
    await s.flush();
    await s.answerJobs("B");
    await s.flush();
    assert.match(s.text(), /Worker B/);
    assert.match(s.text(), /B repair/);
    assert.match(s.text(), /₹222/);

    await s.reply(aLoad, accountData("A", "offline"));
    await s.flush();
    assert.match(s.text(), /Worker B/, "late A response cannot replace B's worker");
    assert.match(s.text(), /B repair/, "late A response cannot replace B's offers");
    assert.match(s.text(), /₹222/, "late A response cannot replace B's earnings");
    assert.doesNotMatch(s.text(), /Worker A|A repair|₹111/);
    assert.equal(checked(s), "true", "B's online state remains visible");
    await s.unmount();
  }
});

test("failed latest status request rolls back and reports its error", async () => {
  const s = mount(390);
  await s.render();
  await s.loadAccount("A", "offline");
  await s.clickToggle();
  assert.equal(checked(s), "true", "pending change is visible");
  await s.fail(s.pending("A", "/worker/status")[0], new Error("Could not save availability."));
  await s.flush();
  assert.equal(checked(s), "false", "failed change returns to the last confirmed state");
  assert.match(s.messages.at(-1), /Could not save availability/);
  await s.unmount();
});

test("390px and 768px: worker loading and request failure remain explicit", async () => {
  for (const width of [390, 768]) {
    const s = mount(width);
    await s.render();
    assert.equal(hasAttribute(s.container, "aria-busy", "true"), true, "initial worker request displays a loading state");
    const request = s.pending("A", "/worker/me")[0];
    await s.fail(request, new Error("Worker desk unavailable."));
    await s.flush();
    assert.match(s.text(), /Couldn't load your desk/);
    assert.match(s.text(), /Worker desk unavailable/);
    assert.equal(checked(s), undefined, "no status toggle is shown after a failed worker load");
    await s.unmount();
  }
});

test("rapid status changes with inverted responses keep the latest choice", async () => {
  const s = mount(768);
  await s.render();
  await s.loadAccount("A", "offline");
  await s.clickToggle(); // online (request 1)
  await s.clickToggle(); // offline (request 2)
  await s.clickToggle(); // online (request 3)
  const status = s.pending("A", "/worker/status");
  assert.equal(status.length, 3, "rapid choices are sent independently");

  await s.reply(status[2], {});
  await s.flush();
  assert.equal(checked(s), "true", "latest successful choice remains online");
  await s.fail(status[1], new Error("stale middle request failed"));
  await s.flush();
  assert.equal(checked(s), "true", "older failure cannot roll back a newer success");
  assert.deepEqual(s.messages, ["You're online"], "stale failure is not presented as the current result");
  await s.reply(status[0], {});
  await s.flush();
  assert.equal(checked(s), "true", "old success cannot change the latest choice");
  await s.unmount();
});

test("W10 locks the full-replacement hours editor until the saved schedule loads", async () => {
  const s = mount(390);
  const button = (label) => find(s.container, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === label);
  const bodyButton = (label) => find(document.body, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === label);
  await s.render();
  await s.loadAccount("A", "offline");

  const hoursReads = () => s.requests.filter((r) => r.account === "A" && r.path.endsWith("/worker/hours") && !r.options.method);
  const firstRead = hoursReads()[0];
  assert.ok(firstRead, "W10 requests the authoritative working-hours DTO");
  assert.equal(button("Edit hours")?.hasAttribute("disabled"), true, "editing stays locked during the initial read");

  await s.fail(firstRead, new Error("Saved hours unavailable."));
  await s.flush();
  assert.match(s.text(), /saved working hours couldn’t be loaded/i);
  assert.equal(button("Edit hours")?.hasAttribute("disabled"), true, "failed read keeps editor locked");
  await act(async () => { dispatch(s.container, button("Edit hours"), "click"); });
  assert.doesNotMatch(s.text(), /Set working hours/, "a direct click cannot open the editor after a failed read");
  assert.equal(s.requests.filter((r) => r.account === "A" && r.path.endsWith("/worker/hours") && r.options.method === "PUT").length, 0,
    "no schedule replacement is sent from fallback defaults");

  await act(async () => { dispatch(s.container, button("Try again"), "click"); });
  await s.flush();
  const retry = hoursReads().at(-1);
  assert.ok(retry && retry !== firstRead, "retry is a separate user-triggered read");
  await s.reply(retry, { hours: [{ weekday: 1, start_min: 540, end_min: 1080 }], timeoff: [] });
  await s.flush();
  assert.equal(button("Edit hours")?.hasAttribute("disabled"), false, "valid server schedule enables editing");

  await act(async () => { dispatch(s.container, button("Edit hours"), "click"); });
  assert.match(document.body.textContent, /Set working hours/);
  await act(async () => { dispatch(document.body, bodyButton("Save working hours"), "click"); });
  await s.flush();
  const writes = s.requests.filter((r) => r.account === "A" && r.path.endsWith("/worker/hours") && r.options.method === "PUT");
  assert.equal(writes.length, 1, "one explicit save sends one replacement");
  assert.deepEqual(writes[0].options.body, { hours: [{ weekday: 1, start_min: 540, end_min: 1080 }], timeoff: [] },
    "save preserves the loaded schedule and time-off contract");
  await s.unmount();
});
