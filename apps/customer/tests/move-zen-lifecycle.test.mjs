import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find } from "./lib/mini-dom.mjs";

installDom();
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");

const { MoveProvider, useMove, MoveMap, MoveProgress, BASE, rup, shortPlace } = await loadModule("./src/v8/zen/move/moveCore.jsx");
const { act, createElement: h, useState } = React;

test("MoveProvider: guest status by default, no API calls sent", async () => {
  let ctxCalls = [];
  const fakeCtx = {
    user: null,
    api: async (url) => { ctxCalls.push(url); return {}; }
  };

  let captured;
  function TestChild() {
    captured = useMove();
    return h("div", null, captured.status);
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: fakeCtx }, h(TestChild)));
  });

  assert.equal(captured.status, "guest");
  assert.equal(captured.data, null);
  assert.equal(captured.draft.pickup, "");
  assert.equal(captured.draft.destination, "");
  assert.equal(ctxCalls.length, 0, "Guest must not trigger API calls");
});

test("MoveProvider: authenticated user loads config and data", async () => {
  const fakeCtx = {
    user: { public_username: "user_a", id: "ua1" },
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru preview", modes: [{ name: "Auto", enabled: true }] };
      if (url === BASE) return { rides: [{ code: "R1", state: "requested", side: "customer" }] };
      return {};
    }
  };

  let captured;
  function TestChild() {
    captured = useMove();
    return h("div", null, captured.status);
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: fakeCtx }, h(TestChild)));
  });

  assert.equal(captured.status, "ok");
  assert.notEqual(captured.data, null);
  assert.equal(captured.data.rides.length, 1);
  assert.equal(captured.config.zone, "Bengaluru preview");
});

test("MoveProvider: switching user accounts immediately wipes previous user rides and draft addresses", async () => {
  let currentUser = { public_username: "user_alice", id: "u_alice" };
  const fakeCtx = (u) => ({
    user: u,
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) {
        return {
          rides: [{ code: `RIDE_${u.public_username}`, side: "customer", pickup: `${u.public_username} Home` }]
        };
      }
      return {};
    }
  });

  let captured;
  let updateCtx;
  function Harness() {
    const [user, setUser] = useState(currentUser);
    updateCtx = setUser;
    return h(MoveProvider, { ctx: fakeCtx(user) }, h(TestChild));
  }

  function TestChild() {
    captured = useMove();
    return h("div", null, captured.status);
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_user_alice");

  // User Alice enters draft pickup and destination
  act(() => {
    captured.setDraft({ pickup: "Alice Secret House 123", destination: "Alice Secret Office 456" });
  });

  assert.equal(captured.draft.pickup, "Alice Secret House 123");
  assert.equal(captured.draft.destination, "Alice Secret Office 456");

  // Switch account to Bob
  await act(async () => {
    updateCtx({ public_username: "user_bob", id: "u_bob" });
  });

  // Bob must NOT see Alice's draft or Alice's rides
  assert.equal(captured.draft.pickup, "", "Alice's draft pickup must be purged on switch");
  assert.equal(captured.draft.destination, "", "Alice's draft destination must be purged on switch");
  assert.equal(captured.data.rides[0].code, "RIDE_user_bob", "Bob's data must replace Alice's");

  // Logout (switch to guest)
  await act(async () => {
    updateCtx(null);
  });

  assert.equal(captured.status, "guest");
  assert.equal(captured.data, null, "Logged out user must have data=null");
  assert.equal(captured.draft.pickup, "");
  assert.equal(captured.draft.destination, "");
});

test("MoveMap: renders role='img' on map visual separate from interactive buttons", () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  act(() => {
    root.render(
      h(MoveMap, { label: "Test Map" },
        h("button", { type: "button", "aria-label": "Change pickup" }, "Click me")
      )
    );
  });

  const mapImg = find(container, (n) => n.getAttribute?.("class")?.includes("zmv-mapimg"));
  assert.ok(mapImg, ".zmv-mapimg container must exist");
  assert.equal(mapImg.getAttribute("role"), "img");
  assert.equal(mapImg.getAttribute("aria-label"), "Test Map");

  const btn = find(container, (n) => n.tagName === "BUTTON");
  assert.ok(btn, "Interactive button must exist");
  assert.equal(btn.parentElement, container.firstChild, "Button must be sibling of image container, NOT descendant");
});

test("MoveProgress: renders accessible progress bar with label and range attributes", () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  act(() => {
    root.render(h(MoveProgress, { pct: 75, label: "Finding driver" }));
  });

  const bar = find(container, (n) => n.getAttribute?.("role") === "progressbar");
  assert.ok(bar, "Role progressbar must exist");
  assert.equal(bar.getAttribute("aria-label"), "Finding driver");
  assert.equal(bar.getAttribute("aria-valuemin"), "0");
  assert.equal(bar.getAttribute("aria-valuemax"), "100");
  assert.equal(bar.getAttribute("aria-valuenow"), "75");

  const inner = find(bar, (n) => n.tagName === "I");
  assert.equal(inner.style.width, "75%");
});

test("MoveProvider act(): routes cancel and support calls to exact backend endpoints", async () => {
  const calls = [];
  const fakeCtx = {
    user: { public_username: "rider1" },
    api: async (url, opts) => {
      calls.push({ url, opts });
      if (url.includes("/cancel")) return { status: "cancelled", code: "R100" };
      if (url.includes("/support")) return { case: "CASE-42" };
      return {};
    }
  };

  let captured;
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: fakeCtx }, h(TestChild)));
  });

  // Call cancel
  const cancelRes = await captured.act("/R100/cancel", { reason: "Cancelled by rider", confirm: true });
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.json.status, "cancelled");

  const lastCall = calls[calls.length - 1];
  assert.equal(lastCall.url, `${BASE}/R100/cancel`);
  assert.equal(lastCall.opts.method, "POST");
  assert.deepEqual(lastCall.opts.body, { reason: "Cancelled by rider", confirm: true });

  // Call support
  const supportRes = await captured.act("/R100/support", { kind: "incident", reason: "Driver delayed" });
  assert.equal(supportRes.ok, true);
  assert.equal(supportRes.json.case, "CASE-42");

  const supCall = calls[calls.length - 1];
  assert.equal(supCall.url, `${BASE}/R100/support`);
  assert.equal(supCall.opts.method, "POST");
  assert.deepEqual(supCall.opts.body, { kind: "incident", reason: "Driver delayed" });
});

test("rup and shortPlace pure formatters", () => {
  assert.equal(rup(0), "₹0");
  assert.equal(rup(5000), "₹50");
  assert.equal(rup(123456), "₹1,234.56");
  assert.equal(shortPlace("Indiranagar, Bengaluru, Karnataka"), "Indiranagar");
  assert.equal(shortPlace("Very Long Address Without Comma That Exceeds Limit", 15), "Very Long Addr…");
});
