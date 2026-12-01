// ADR1 (Address Book): the real ZenModule stays mounted while its auth context changes,
// as ZenHost does when its stable home module receives the next account context.
// Synthetic API fixtures verify account privacy, dispatch fencing and late-response handling.
import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find, findAll } from "./lib/mini-dom.mjs";

const { document } = installDom();
document.body.classList = { add() {}, remove() {} };
document.querySelector = () => null;
globalThis.location = { hash: "" };

const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const ADR1Host = (await loadModule("./tests/fixtures/adr1-host.jsx")).default;
const { act, createElement: h, useLayoutEffect } = React;

const ADDRESS_A = {
  id: "address-account-a", label: "Home", full_name: "Private Address A", phone: "9000000001",
  address_line1: "A confidential street", address_line2: "A private area", landmark: "A landmark",
  city: "A City", state: "A State", pincode: "500001", is_default: false,
};
const ADDRESS_B = {
  id: "address-account-b", label: "Work", full_name: "Private Address B", phone: "9000000002",
  address_line1: "B confidential street", address_line2: "B private area", landmark: "B landmark",
  city: "B City", state: "B State", pincode: "500002", is_default: false,
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

function fixture({ deferReads = false, deferWrites = false, failWrites = false } = {}) {
  const session = { account: "A", boundary: "boundary-A", epoch: 1, live: true };
  const addresses = { A: [clone(ADDRESS_A)], B: [clone(ADDRESS_B)] };
  const calls = [];
  let failNextWrite = failWrites;
  const api = (path, options = {}) => {
    const method = String(options.method || "GET").toUpperCase();
    const account = session.account;
    const call = { path: String(path), method, account, body: options.body ? clone(options.body) : undefined };
    calls.push(call);
    if (call.path === "/api/addresses/me" && method === "GET") {
      if (deferReads) {
        const pending = deferred();
        call.respond = (value = { status: "success", addresses: clone(addresses[account]) }, status = 200) => status >= 400
          ? pending.reject(Object.assign(new Error(value.message || "Synthetic read failed."), { status }))
          : pending.resolve(value);
        return pending.promise;
      }
      return Promise.resolve({ status: "success", addresses: clone(addresses[account]) });
    }
    if (failNextWrite && method !== "GET") {
      failNextWrite = false;
      return Promise.reject(Object.assign(new Error("Synthetic address service unavailable."), { status: 503 }));
    }
    if (deferWrites && method !== "GET") {
      const pending = deferred();
      call.respond = (value = { status: "success" }, status = 200) => {
        if (status >= 400) return pending.reject(Object.assign(new Error(value.message || "Synthetic write failed."), { status }));
        applyWrite(call, addresses);
        pending.resolve(value);
      };
      return pending.promise;
    }
    applyWrite(call, addresses);
    return Promise.resolve({ status: "success" });
  };
  const ctxFor = (account) => {
    const originBoundary = `boundary-${account}`;
    return {
      user: { id: `synthetic-${account}`, public_username: `@fixture_${account.toLowerCase()}` },
      authPhase: "signed_in", authEpoch: account === "A" ? 1 : 2, sessionBoundary: originBoundary, api,
      isLiveInstance: () => session.live && session.boundary === originBoundary,
      isCurrentBoundary: (boundary) => session.live && boundary === session.boundary,
    };
  };
  const container = document.createElement("div"); document.body.appendChild(container);
  const root = createRoot(container); const commits = [];
  function Probe() {
    useLayoutEffect(() => {
      commits.push({
        text: document.body.textContent,
        addressForm: Boolean(find(document.body, (node) => node.nodeType === 1 && node.getAttribute?.("data-testid") === "ADR1-form")),
        inputValues: findAll(document.body, (node) => node.nodeType === 1 && node.tagName === "INPUT").map((node) => node.value),
      });
    });
    return null;
  }
  const render = async (account = session.account) => {
    await act(async () => {
      root.render(h(React.Fragment, null, h(ADR1Host, { ctx: ctxFor(account) }), h(Probe)));
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    });
  };
  const flush = async () => act(async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  const button = (text) => find(document.body, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === text);
  const buttonContaining = (text) => find(document.body, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.includes(text));
  const handlerFor = (node, event = "onClick") => { const key = Object.keys(node || {}).find((name) => name.startsWith("__reactProps")); return key ? node[key]?.[event] : null; };
  const invoke = async (handler, node) => { assert.equal(typeof handler, "function", "captured action handler exists"); await act(async () => { handler({ target: node, currentTarget: node, preventDefault() {}, stopPropagation() {} }); }); await flush(); };
  const click = async (node) => { assert.ok(node, "button exists"); await invoke(handlerFor(node), node); };
  const switchToB = async () => { session.account = "B"; session.boundary = "boundary-B"; session.epoch = 2; const at = commits.length; await render("B"); return commits[at]; };
  const unmount = async () => { session.live = false; await act(async () => { root.unmount(); document.body.removeChild(container); }); };
  return { session, addresses, calls, container, commits, render, flush, button, buttonContaining, handlerFor, invoke, click, switchToB, unmount };
}

function applyWrite(call, addresses) {
  if (call.account !== "A" && call.account !== "B") return;
  const list = addresses[call.account];
  if (call.method === "POST" && call.path === "/api/addresses") {
    list.push({ id: `server-${call.account}-${list.length + 1}`, ...call.body });
  } else if (call.method === "PUT") {
    const id = decodeURIComponent(call.path.split("/").at(-1));
    const index = list.findIndex((address) => address.id === id);
    if (index >= 0) list[index] = { ...list[index], ...call.body };
  } else if (call.method === "DELETE") {
    const id = decodeURIComponent(call.path.split("/").at(-1));
    addresses[call.account] = list.filter((address) => address.id !== id);
  }
}

function inputFor(container, labelText) {
  const label = find(container, (node) => node.nodeType === 1 && node.tagName === "LABEL" && node.textContent.includes(labelText) && find(node, (child) => child.nodeType === 1 && child.tagName === "INPUT"));
  return label && find(label, (node) => node.nodeType === 1 && node.tagName === "INPUT");
}
async function fill(container, name, value) {
  const input = inputFor(container, name);
  assert.ok(input, `input for ${name} exists`);
  await act(async () => {
    input.value = value;
    const key = Object.keys(input).find((name) => name.startsWith("__reactProps"));
    input[key]?.onChange?.({ target: input, currentTarget: input });
  });
}

test("ADR1 A→B: the editor drops A's private data and an old Save cannot write with B's session", async () => {
  const app = fixture();
  try {
    await app.render();
    await app.flush();
    const aRow = app.buttonContaining("Private Address A");
    assert.ok(aRow, "A's address is loaded");
    await app.click(aRow);
    const aForm = find(document.body, (node) => node.nodeType === 1 && node.getAttribute?.("data-testid") === "ADR1-form");
    assert.ok(aForm, "A's edit sheet is open");
    assert.equal(inputFor(document.body, "House, building, street").value, "A confidential street", "A's private address is prefilled in the editor");
    const oldSave = app.button("Save address");
    const oldPut = app.handlerFor(oldSave);
    await app.click(app.button("Delete this address"));
    const oldDelete = app.handlerFor(app.button("Yes, delete"));
    await app.click(app.button("Keep it"));
    const firstBCommit = await app.switchToB();
    const aDataVisible = ["Private Address A", "A confidential street"]
      .some((value) => firstBCommit.text.includes(value) || firstBCommit.inputValues.includes(value));
    const writesBeforeOldClick = app.calls.length;
    await app.invoke(oldPut, oldSave);
    await app.invoke(oldDelete, null);
    const staleWrites = app.calls.slice(writesBeforeOldClick).filter((call) => ["POST", "PUT", "DELETE"].includes(call.method));
    const crossedWrites = staleWrites.filter((call) => call.account === "B");

    assert.equal(aDataVisible, false, "A's private address and editor must disappear on B's first committed render");
    assert.equal(firstBCommit.addressForm, false, "the edit sheet is closed in B's first committed render");
    assert.deepEqual(staleWrites, [], "stale A actions are not sent after the session changes");
    assert.deepEqual(crossedWrites, [], "old A edit and delete actions must not dispatch with B's session");
    assert.ok(document.body.textContent.includes("Private Address B"), "B sees only B's address after its read completes");
  } finally { await app.unmount(); }
});

test("ADR1 A→B: an old add-address action cannot POST an A draft with B's session", async () => {
  const app = fixture();
  try {
    await app.render(); await app.flush();
    await app.click(app.button("Add a new address"));
    await fill(document.body, "Full name", "A draft customer");
    await fill(document.body, "Mobile number", "9000000003");
    await fill(document.body, "House, building, street", "3 A Draft Road");
    await fill(document.body, "City", "Draft City");
    await fill(document.body, "State", "Draft State");
    await fill(document.body, "Pincode", "500003");
    const oldPost = app.handlerFor(app.button("Save address"));
    const firstBCommit = await app.switchToB();
    const draftVisible = firstBCommit.text.includes("A draft customer") || firstBCommit.inputValues.includes("A draft customer") || firstBCommit.inputValues.includes("3 A Draft Road");
    const beforeOldPost = app.calls.length;
    await app.invoke(oldPost, null);
    const writes = app.calls.slice(beforeOldPost).filter((call) => ["POST", "PUT", "DELETE"].includes(call.method));
    assert.equal(draftVisible, false, "A's unsaved address details disappear on B's first committed render");
    assert.equal(firstBCommit.addressForm, false, "A's unsaved form is closed on B's first committed render");
    assert.deepEqual(writes, [], "the retained A POST handler is fenced before API dispatch");
    assert.ok(document.body.textContent.includes("Private Address B"), "B's list loads under B's session");
  } finally { await app.unmount(); }
});

test("ADR1 late A write response cannot close or update B's screen", async () => {
  const app = fixture({ deferWrites: true });
  try {
    await app.render(); await app.flush();
    await app.click(app.buttonContaining("Private Address A"));
    await app.click(app.button("Save address"));
    const write = app.calls.find((call) => call.method === "PUT");
    assert.ok(write, "the edit was dispatched once under A");
    assert.equal(write.account, "A");
    await app.switchToB();
    const callsAtSwitch = app.calls.length;
    write.respond({ status: "success" });
    await app.flush();
    assert.doesNotMatch(document.body.textContent, /Address saved\./, "A's late success receipt is not shown in B's UI");
    assert.equal(app.calls.length, callsAtSwitch, "the late A response does not trigger a B readback or another operation");
    assert.ok(document.body.textContent.includes("Private Address B"), "B's address list remains visible");
  } finally { await app.unmount(); }
});

test("ADR1 late A list response does not replace B's addresses", async () => {
  const app = fixture({ deferReads: true });
  try {
    await app.render(); await app.flush();
    const aRead = app.calls.find((call) => call.path === "/api/addresses/me");
    assert.ok(aRead?.respond, "A's synthetic list response is pending");
    await app.switchToB();
    const bRead = app.calls.filter((call) => call.path === "/api/addresses/me").at(-1);
    assert.ok(bRead?.respond, "B has its own pending list request");
    aRead.respond({ status: "success", addresses: [clone(ADDRESS_A)] });
    await app.flush();
    assert.doesNotMatch(document.body.textContent, /Private Address A|A confidential street/, "A's late response is absent under B");
    bRead.respond({ status: "success", addresses: [clone(ADDRESS_B)] });
    await app.flush();
    assert.match(document.body.textContent, /Private Address B/);
    assert.doesNotMatch(document.body.textContent, /Private Address A|A confidential street/);
  } finally { await app.unmount(); }
});

test("ADR1 still validates and preserves server-confirmed edit, failed-write, delete and add flows", async () => {
  const app = fixture({ failWrites: true });
  try {
    await app.render(); await app.flush();
    await app.click(app.buttonContaining("Private Address A"));
    await fill(document.body, "Full name", "Locally requested name");
    await app.click(app.button("Save address"));
    assert.ok(document.body.textContent.includes("Synthetic address service unavailable."), "failed writes remain visible in the editor");
    assert.equal(app.calls.filter((call) => call.method === "PUT").length, 1, "failed edit is attempted once");

    const edit = app.calls.find((call) => call.method === "PUT");
    assert.equal(edit.account, "A");
    const readsBeforeRetry = app.calls.filter((call) => call.method === "GET" && call.path === "/api/addresses/me").length;
    const successButton = app.button("Save address");
    assert.ok(successButton, "the failed editor remains available for an explicit retry");
    await app.click(successButton);
    await app.flush();
    assert.equal(app.calls.filter((call) => call.method === "PUT").length, 2, "only the explicit retry sends the second edit");
    assert.equal(app.calls.filter((call) => call.method === "GET" && call.path === "/api/addresses/me").length, readsBeforeRetry + 1, "successful edit triggers exactly one server readback");
    assert.ok(document.body.textContent.includes("Locally requested name"), "the list displays the value returned by the server readback");
    assert.ok(document.body.textContent.includes("Address saved."), "success is reported only after the API confirms it");

    await app.click(app.buttonContaining("Locally requested name"));
    await app.click(app.button("Delete this address"));
    const readsBeforeDelete = app.calls.filter((call) => call.method === "GET" && call.path === "/api/addresses/me").length;
    await app.click(app.button("Yes, delete"));
    await app.flush();
    assert.ok(app.calls.some((call) => call.method === "DELETE" && call.account === "A"), "delete uses the existing API");
    assert.equal(app.calls.filter((call) => call.method === "DELETE").length, 1, "delete is dispatched once");
    assert.equal(app.calls.filter((call) => call.method === "GET" && call.path === "/api/addresses/me").length, readsBeforeDelete + 1, "successful delete triggers exactly one server readback");
    assert.doesNotMatch(document.body.textContent, /Locally requested name/, "deleted state is verified by the refreshed list");

    await app.click(app.button("Add a new address"));
    const writesBeforeBlank = app.calls.filter((call) => call.method === "POST").length;
    await app.click(app.button("Save address"));
    assert.ok(document.body.textContent.includes("Enter the full name."), "blank form validation remains visible");
    assert.equal(app.calls.filter((call) => call.method === "POST").length, writesBeforeBlank, "invalid input is rejected before dispatch");

    await fill(document.body, "Full name", "New customer");
    await fill(document.body, "Mobile number", "9000000044");
    await fill(document.body, "House, building, street", "4 Sample Road");
    await fill(document.body, "City", "Test City");
    await fill(document.body, "State", "Test State");
    await fill(document.body, "Pincode", "500004");
    const readsBeforeAdd = app.calls.filter((call) => call.method === "GET" && call.path === "/api/addresses/me").length;
    await app.click(app.button("Save address"));
    await app.flush();
    assert.equal(app.calls.filter((call) => call.method === "POST" && call.path === "/api/addresses" && call.account === "A").length, 1, "add uses the existing API once");
    assert.equal(app.calls.filter((call) => call.method === "GET" && call.path === "/api/addresses/me").length, readsBeforeAdd + 1, "successful add triggers exactly one server readback");
    assert.ok(document.body.textContent.includes("New customer"), "new address appears after the server readback");
  } finally { await app.unmount(); }
});
