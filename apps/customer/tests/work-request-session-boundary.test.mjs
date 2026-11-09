import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find, findAll, serialize } from "./lib/mini-dom.mjs";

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

import { createRequire } from "node:module";
const customerRequire = createRequire(new URL("../package.json", import.meta.url));
const React = customerRequire("react");
const { createRoot } = customerRequire("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");

const { RequestSheet } = await loadModule("./src/v8/zen/work/ZenWorkRequest.jsx");
const { act, createElement: h, useState } = React;

const WORKER = {
  ref: "HW-WRK01",
  name: "Suresh Kumar",
  services: [{ code: "plumber", name: "Plumber" }],
  price_from: 350,
};

test("Work R4 Negative 9 (W4-R2): Delayed address response from Account A never populates request sheet after switching to Account B", async () => {
  let resolveUserAAddress;
  const userAPromise = new Promise((res) => { resolveUserAAddress = res; });

  let currentUser = { id: "u_alpha", public_username: "user_alpha" };

  const fakeCtx = (u) => ({
    user: u,
    api: async (url) => {
      if (url.includes("/slots")) return { slots: [] };
      if (url === "/api/addresses/me") {
        if (u?.public_username === "user_alpha") {
          return userAPromise;
        }
        // User B has no saved addresses
        return { addresses: [] };
      }
      return {};
    }
  });

  let updateHarnessUser;
  function Harness() {
    const [user, setUser] = useState(currentUser);
    updateHarnessUser = setUser;
    return h(RequestSheet, {
      key: "same-mounted-instance", // intentionally test same mounted instance to prove sessionGenRef protection
      ctx: fakeCtx(user),
      worker: WORKER,
      summary: "tap leaking",
      whenKey: "today",
      area: "Hanamkonda",
      svcName: "Plumber",
      now: Date.now(),
      onClose: () => {},
      onDone: () => {},
      onSlotsChanged: () => {},
    });
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  // 1. Mount sheet under Account A (address request is now in-flight)
  await act(async () => {
    root.render(h(Harness));
  });

  // 2. Mid-flight switch: Account A switches to Account B BEFORE Account A's response arrives
  await act(async () => {
    updateHarnessUser({ id: "u_beta", public_username: "user_beta" });
  });

  // 3. Delayed Account A address response finally arrives from the network
  await act(async () => {
    resolveUserAAddress({
      addresses: [{
        id: 999,
        address: "Account A Super Secret Residence 777",
        landmark: "Secret Landmark",
        pincode: "500001",
        is_home: true,
      }]
    });
    await new Promise((r) => setTimeout(r, 50));
  });

  // 4. Assert: Account A's delayed address was discarded and NEVER committed into Account B's sheet
  // Note: ZSheet renders into document.body via createPortal
  const textareas = findAll(document.body, (n) => n.tagName === "TEXTAREA");
  assert.ok(textareas.length > 0, "Request sheet MUST render address textarea field in document.body");
  
  const serialized = serialize(document.body);
  assert.equal(
    serialized.includes("Super Secret Residence 777"),
    false,
    "Delayed Account A address must NEVER populate the request sheet after switching to Account B"
  );
  assert.equal(
    serialized.includes("Secret Landmark"),
    false,
    "Delayed Account A landmark must NEVER populate the request sheet"
  );
  for (const ta of textareas) {
    assert.equal(ta.value, "", "Address textarea for Account B must remain empty");
  }
});

test("Work R4: Boundary-keyed unmount creates isolated fresh instance upon identity change", async () => {
  let currentUser = { id: "u_alpha", public_username: "user_alpha" };

  const fakeCtx = (u) => ({
    user: u,
    api: async (url) => {
      if (url.includes("/slots")) return { slots: [] };
      if (url === "/api/addresses/me") {
        if (u?.public_username === "user_alpha") {
          return {
            addresses: [{
              id: 111,
              address: "Alpha House 111",
              landmark: "Alpha Landmark",
              pincode: "500001",
              is_home: true,
            }]
          };
        }
        return { addresses: [] };
      }
      return {};
    }
  });

  let updateHarnessUser;
  function Harness() {
    const [user, setUser] = useState(currentUser);
    updateHarnessUser = setUser;
    const userId = user ? (user.public_username || user.id || "") : "";
    return h(RequestSheet, {
      key: userId || "guest", // boundary-keyed unmount as wired in ZenWorkBook.jsx
      ctx: fakeCtx(user),
      worker: WORKER,
      summary: "tap leaking",
      whenKey: "today",
      area: "Hanamkonda",
      svcName: "Plumber",
      now: Date.now(),
      onClose: () => {},
      onDone: () => {},
      onSlotsChanged: () => {},
    });
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  // Mount under Alpha
  await act(async () => {
    root.render(h(Harness));
  });

  // Switch to Beta: boundary-keyed unmount forces new instance
  await act(async () => {
    updateHarnessUser({ id: "u_beta", public_username: "user_beta" });
  });

  const textareas = findAll(document.body, (n) => n.tagName === "TEXTAREA");
  assert.ok(textareas.length > 0, "Request sheet MUST render address textarea field for Beta");
  const serialized = serialize(document.body);
  assert.equal(serialized.includes("Alpha House 111"), false, "Alpha's address must not exist in Beta's sheet");
  for (const ta of textareas) {
    assert.equal(ta.value, "", "Address textarea for Beta must remain empty");
  }
});
