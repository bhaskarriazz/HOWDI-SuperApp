import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find } from "./lib/mini-dom.mjs";

installDom();
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");

const { MoveProvider, useMove, MoveMap, MoveProgress, BASE, rup, shortPlace, isMovePreviewDisabled, classifyMoveRefreshError, FALLBACK_CONFIG } = await loadModule("./src/v8/zen/move/moveCore.jsx");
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
    sessionBoundary: "sb-rider1",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "sb-rider1",
    isLiveInstance: () => true,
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

test("classifyMoveRefreshError: correctly isolates safe preview demo from auth and error states", () => {
  // 1. Explicit preview-disabled -> safe demo
  assert.equal(isMovePreviewDisabled({ status: 404, code: "PREVIEW_DISABLED" }), true);
  assert.equal(isMovePreviewDisabled({ status: 404, body: { code: "PREVIEW_DISABLED" } }), true);
  assert.equal(isMovePreviewDisabled({ status: 404, code: "MOVE_PREVIEW_DISABLED" }), true);
  assert.equal(isMovePreviewDisabled({ status: 404, code: "MOVE_PREVIEW_UNCONFIGURED" }), true);
  const p1 = classifyMoveRefreshError({ status: 404, code: "PREVIEW_DISABLED" });
  assert.equal(p1.kind, "preview_disabled");

  // Contradictory error code with preview message must NEVER enter demo
  assert.equal(isMovePreviewDisabled({ status: 404, code: "NOT_FOUND", message: "Rides preview is unavailable." }), false);

  // 2. Auth failures (401, 403) -> auth_error (never safe demo)
  const a1 = classifyMoveRefreshError({ status: 401, code: "SIGN_IN_REQUIRED" });
  assert.equal(a1.kind, "auth_error");
  assert.match(a1.message, /sign in/i);

  const a2 = classifyMoveRefreshError({ status: 403, code: "NEED_HANDLE", message: "Choose your public @handle first." });
  assert.equal(a2.kind, "auth_error");
  assert.equal(a2.message, "Choose your public @handle first.");

  // 3. Unexpected 404 (not PREVIEW_DISABLED) -> error (never safe demo)
  assert.equal(isMovePreviewDisabled({ status: 404, code: "NOT_FOUND" }), false);
  const u404 = classifyMoveRefreshError({ status: 404, code: "NOT_FOUND" });
  assert.equal(u404.kind, "error");
  assert.equal(u404.status, 404);

  // 4. Bad request (400) -> error (never safe demo)
  const e400 = classifyMoveRefreshError({ status: 400, message: "Invalid parameters" });
  assert.equal(e400.kind, "error");
  assert.equal(e400.status, 400);

  // 5. Rate limit (429) -> error (never safe demo)
  const e429 = classifyMoveRefreshError({ status: 429 });
  assert.equal(e429.kind, "error");
  assert.equal(e429.status, 429);
  assert.match(e429.message, /too many requests/i);

  // 6. Server error (5xx) -> error (never safe demo)
  const e500 = classifyMoveRefreshError({ status: 500, message: "Database connection failed" });
  assert.equal(e500.kind, "error");
  assert.equal(e500.status, 500);

  // 7. Network / timeout error -> error (never safe demo)
  const netErr = classifyMoveRefreshError(new TypeError("Failed to fetch"));
  assert.equal(netErr.kind, "error");
  assert.equal(netErr.status, 0);
  assert.match(netErr.message, /network error/i);

  const timeErr = classifyMoveRefreshError(Object.assign(new Error("Timeout"), { timedOut: true }));
  assert.equal(timeErr.kind, "error");
  assert.match(timeErr.message, /timed out/i);
});

test("MoveProvider: explicit 404 PREVIEW_DISABLED activates safe demo fallback", async () => {
  const fakeCtx = {
    user: { public_username: "user_p", id: "up1" },
    api: async () => {
      const err = new Error("Rides preview is unavailable.");
      err.status = 404;
      err.code = "PREVIEW_DISABLED";
      throw err;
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

  assert.equal(captured.status, "ok", "Safe demo fallback sets status=ok");
  assert.equal(captured.config.isDemo, true);
  assert.equal(captured.config.zone, "Bengaluru preview");
  assert.equal(captured.error, "");
});

test("MoveProvider: 401/403 authorization failure does not activate demo and shows auth error", async () => {
  const fakeCtx = {
    user: { public_username: "user_auth", id: "uauth1" },
    api: async () => {
      const err = new Error("Unauthorized");
      err.status = 401;
      err.code = "SIGN_IN_REQUIRED";
      throw err;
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

  assert.equal(captured.status, "error");
  assert.equal(captured.config, null, "Must not set demo config on auth failure");
  assert.equal(captured.data, null);
  assert.match(captured.error, /sign in again/i);
});

test("MoveProvider: 400, 429, unexpected 404, 5xx, and network errors show truthful errors (never demo)", async () => {
  const testCases = [
    { status: 400, message: "Bad Request" },
    { status: 429, message: "Too many requests" },
    { status: 404, message: "Not found", code: "UNKNOWN_ROUTE" },
    { status: 500, message: "Internal server error" },
    { status: 0, message: "Network error", isTypeErr: true },
  ];

  for (const tc of testCases) {
    const fakeCtx = {
      user: { public_username: "user_test", id: "utest" },
      api: async () => {
        const err = tc.isTypeErr ? new TypeError("Failed to fetch") : new Error(tc.message);
        if (!tc.isTypeErr) {
          err.status = tc.status;
          if (tc.code) err.code = tc.code;
        }
        throw err;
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

    assert.equal(captured.status, "error", `Status ${tc.status} must yield status=error`);
    assert.equal(captured.config, null, `Status ${tc.status} must NOT activate demo config`);
    assert.equal(captured.data, null, `Status ${tc.status} must have data=null`);
    assert.ok(captured.error.length > 0, `Status ${tc.status} must set truthful error message`);
  }
});

test("Strict preview-disabled classification: contradictory error code NOT_FOUND never enters demo", () => {
  const contradictory = { status: 404, code: "NOT_FOUND", message: "Rides preview is unavailable." };
  assert.equal(isMovePreviewDisabled(contradictory), false, "Must not trust free-text message over code=NOT_FOUND");
  const classified = classifyMoveRefreshError(contradictory);
  assert.equal(classified.kind, "error");
  assert.equal(classified.status, 404);
  assert.match(classified.message, /endpoint not found/i);
});

test("Mounted React: same-session user object refresh does not supersede pending Ride reads", async () => {
  const pending = [];
  const sessionBoundary = "session-alice-stable";
  let ctx = {
    user: { id: "alice-1", phone: "9000000002", public_username: "preview_alice" },
    sessionBoundary,
    authEpoch: 1,
    isCurrentBoundary: (b) => b === sessionBoundary,
    api: (url) => url.endsWith("/active")
      ? Promise.resolve({ count: 0, items: [], truncated: false })
      : new Promise((resolve) => pending.push({ url, resolve })),
  };
  let captured;
  let updateCtx;
  function TestChild() { captured = useMove(); return h("div"); }
  function Harness() {
    const [liveCtx, setLiveCtx] = useState(ctx);
    updateCtx = setLiveCtx;
    return h(MoveProvider, { ctx: liveCtx }, h(TestChild));
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => { root.render(h(Harness)); });
  assert.equal(pending.length, 2, "one config and one Ride read start for the signed-in session");
  assert.equal(captured.status, "loading");

  // Host rerenders can replace the user object while preserving the same
  // authenticated identity, boundary, and auth epoch.
  for (let i = 0; i < 3; i++) {
    ctx = { ...ctx, user: { ...ctx.user } };
    await act(async () => { updateCtx(ctx); });
  }

  assert.equal(pending.length, 2, "same-session object replacement does not supersede the active GET pair");
  await act(async () => { await captured.refresh(true); });
  assert.equal(pending.length, 2, "the poll tick does not supersede pending GETs");
  // Settle the active authorized pair; an empty Ride response is a successful
  // state and must reach the screen instead of leaving its loading skeleton.
  await act(async () => {
    for (const request of pending) {
      if (request.url === `${BASE}/config`) request.resolve({ zone: "Bengaluru preview" });
      else request.resolve({ applications: [], rides: [], offers: [], notices: [] });
    }
  });
  assert.equal(captured.status, "ok");
  assert.deepEqual(captured.data.rides, []);
  await act(async () => root.unmount());
});

test("Mounted React: delayed Account A success after Account B signs in is ignored", async () => {
  let resolveA;
  const deferA = new Promise((res) => { resolveA = res; });

  let ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === ctx.sessionBoundary,
    api: async (url) => {
      if (ctx.sessionBoundary === "session-boundary-A") {
        await deferA;
        if (url === `${BASE}/config`) return { zone: "Zone A" };
        if (url === BASE) return { rides: [{ code: "RIDE_A", side: "customer" }] };
      }
      if (ctx.sessionBoundary === "session-boundary-B") {
        if (url === `${BASE}/config`) return { zone: "Zone B" };
        if (url === BASE) return { rides: [{ code: "RIDE_B", side: "customer" }] };
      }
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  // User A is loading (deferA is pending)
  assert.equal(captured.status, "loading");

  // Account switch to B before A resolves
  ctx = {
    ...ctx,
    user: { public_username: "user_b", id: "ub1" },
    sessionBoundary: "session-boundary-B",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-boundary-B",
  };

  await act(async () => {
    updateCtx(ctx);
  });

  // B loaded successfully
  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_B");

  // Now resolve late response for A
  await act(async () => {
    resolveA();
  });

  // Account B's state MUST NOT be overwritten by delayed A response
  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_B", "Stale A success must not overwrite B data");
});

test("Mounted React: delayed Account A 401 after Account B signs in is ignored", async () => {
  let rejectA;
  const deferA = new Promise((_, rej) => { rejectA = rej; });

  let ctx = {
    user: { public_username: "user_a" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === ctx.sessionBoundary,
    api: async (url) => {
      if (ctx.sessionBoundary === "session-boundary-A") {
        await deferA;
      }
      if (ctx.sessionBoundary === "session-boundary-B") {
        if (url === `${BASE}/config`) return { zone: "Zone B" };
        if (url === BASE) return { rides: [{ code: "RIDE_B" }] };
      }
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  // Switch to B before A rejects
  ctx = {
    ...ctx,
    user: { public_username: "user_b" },
    sessionBoundary: "session-boundary-B",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-boundary-B",
  };

  await act(async () => {
    updateCtx(ctx);
  });

  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_B");

  // Reject late A request with 401
  await act(async () => {
    const err = new Error("Session expired");
    err.status = 401;
    err.code = "SIGN_IN_REQUIRED";
    rejectA(err);
  });

  // B must NOT be flipped to error by stale A 401
  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_B", "Stale A 401 must not pollute B status");
});

test("Mounted React: delayed Account A success after logout is ignored", async () => {
  let resolveA;
  const deferA = new Promise((res) => { resolveA = res; });

  let ctx = {
    user: { public_username: "user_a" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === ctx.sessionBoundary,
    api: async (url) => {
      await deferA;
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [{ code: "RIDE_A" }] };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  // User logs out while request is in flight
  ctx = {
    ...ctx,
    user: null,
    sessionBoundary: null,
    authEpoch: 2,
    isCurrentBoundary: () => false,
  };

  await act(async () => {
    updateCtx(ctx);
  });

  assert.equal(captured.status, "guest");
  assert.equal(captured.data, null);

  // Late response for A arrives
  await act(async () => {
    resolveA();
  });

  // Logged-out state must remain guest with data=null
  assert.equal(captured.status, "guest");
  assert.equal(captured.data, null, "Late response after logout must not revive data");
});

test("Mounted React: two different phone-only accounts are isolated and reset drafts", async () => {
  let ctx = {
    user: { phone: "9876543210" },
    sessionBoundary: "session-phone-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === ctx.sessionBoundary,
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) return { rides: [{ code: "RIDE_PHONE_A" }] };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_PHONE_A");

  // Phone A sets a draft
  act(() => {
    captured.setDraft({ pickup: "Phone A Secret Pickup", destination: "Phone A Secret Drop" });
  });

  assert.equal(captured.draft.pickup, "Phone A Secret Pickup");

  // Switch to Phone-only Account B
  ctx = {
    user: { phone: "9123456789" },
    sessionBoundary: "session-phone-B",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-phone-B",
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) return { rides: [{ code: "RIDE_PHONE_B" }] };
      return {};
    }
  };

  await act(async () => {
    updateCtx(ctx);
  });

  // Phone B must NOT inherit Phone A's drafts or rides
  assert.equal(captured.status, "ok");
  assert.equal(captured.draft.pickup, "", "Phone A pickup must be wiped for Phone B");
  assert.equal(captured.draft.destination, "", "Phone A destination must be wiped for Phone B");
  assert.equal(captured.data.rides[0].code, "RIDE_PHONE_B");
});

test("Mounted React: same handle with new session boundary resets draft and data cleanly", async () => {
  let ctx = {
    user: { public_username: "user_alice" },
    sessionBoundary: "session-alice-1",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === ctx.sessionBoundary,
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) return { rides: [{ code: "RIDE_ALICE_S1" }] };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_ALICE_S1");

  act(() => {
    captured.setDraft({ pickup: "Session 1 Airport", destination: "Session 1 Hotel" });
  });

  assert.equal(captured.draft.pickup, "Session 1 Airport");

  // Alice re-authenticates: fresh session boundary minted for same handle
  ctx = {
    ...ctx,
    sessionBoundary: "session-alice-2",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-alice-2",
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) return { rides: [{ code: "RIDE_ALICE_S2" }] };
      return {};
    }
  };

  await act(async () => {
    updateCtx(ctx);
  });

  // Drafts must be reset cleanly on new session boundary
  assert.equal(captured.draft.pickup, "", "Fresh session boundary must reset pickup draft");
  assert.equal(captured.draft.destination, "", "Fresh session boundary must reset destination draft");
  assert.equal(captured.data.rides[0].code, "RIDE_ALICE_S2");
});

test("Mounted React: same-account token refresh preserves draft and state without boundary reset", async () => {
  let ctx = {
    user: { public_username: "user_alice" },
    sessionBoundary: "session-alice-live",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-alice-live",
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) return { rides: [{ code: "RIDE_ALICE_LIVE" }] };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  act(() => {
    captured.setDraft({ pickup: "Draft Pickup", destination: "Draft Drop" });
  });

  assert.equal(captured.draft.pickup, "Draft Pickup");

  // Token refreshed on the same session: sessionBoundary remains unchanged
  ctx = {
    ...ctx,
    // new token object, but SAME sessionBoundary and authEpoch
    sessionBoundary: "session-alice-live",
    authEpoch: 1,
  };

  await act(async () => {
    updateCtx(ctx);
  });

  // Draft and data must be preserved!
  assert.equal(captured.draft.pickup, "Draft Pickup", "Token refresh must preserve draft");
  assert.equal(captured.draft.destination, "Draft Drop", "Token refresh must preserve drop");
  assert.equal(captured.data.rides[0].code, "RIDE_ALICE_LIVE");
});

test("Mounted React: older refresh in same session completing after newer refresh is discarded", async () => {
  let resolve1;
  const defer1 = new Promise((res) => { resolve1 = res; });

  let callCount = 0;
  const ctx = {
    user: { public_username: "user_alice" },
    sessionBoundary: "session-alice",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-alice",
    api: async (url) => {
      if (url.endsWith("/active")) return { count: 0, items: [], truncated: false };
      callCount++;
      const currentCall = callCount;
      if (currentCall <= 2) {
        // Request 1
        await defer1;
        if (url === `${BASE}/config`) return { zone: "Zone 1" };
        if (url === BASE) return { rides: [{ code: "RIDE_OLD_1" }] };
      } else {
        // Request 2
        if (url === `${BASE}/config`) return { zone: "Zone 2" };
        if (url === BASE) return { rides: [{ code: "RIDE_NEW_2" }] };
      }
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
    root.render(h(MoveProvider, { ctx }, h(TestChild)));
  });

  // Request 1 is pending
  assert.equal(captured.status, "loading");

  // Trigger Request 2 (e.g. user retries)
  await act(async () => {
    captured.refresh();
  });

  // Request 2 resolved immediately
  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_NEW_2");

  // Now resolve Request 1 late
  await act(async () => {
    resolve1();
  });

  // State must NOT be overwritten by Request 1
  assert.equal(captured.status, "ok");
  assert.equal(captured.data.rides[0].code, "RIDE_NEW_2", "Older refresh must not overwrite newer refresh");
});

test("Scenario 7(a): Retained Account A action after Account B login fails synchronously with zero network write", async () => {
  const dispatches = [];
  let ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-boundary-A",
    isLiveInstance: () => true,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [] };
      if (url.includes("/bookings")) return { status: "booked", id: "BK1" };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  // Retain Account A's act callback
  const oldAct = captured.act;

  // Switch mounted provider to Account B
  ctx = {
    ...ctx,
    user: { public_username: "user_b", id: "ub1" },
    sessionBoundary: "session-boundary-B",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-boundary-B",
  };

  await act(async () => {
    updateCtx(ctx);
  });

  dispatches.length = 0;

  // Invoke retained Account A action
  const res = await oldAct("/bookings", { quote_code: "SYNTHETIC_ACCOUNT_A_QUOTE", request_key: "SYNTHETIC_ONLY" });

  assert.equal(dispatches.length, 0, "Retained A action must NEVER dispatch a POST after Account B signs in");
  assert.equal(res.ok, false);
  assert.equal(res.error, "Session expired or changed.");
});

test("Scenario 7(b): Retained action fails synchronously with zero network write when B live headers are current before rerender", async () => {
  const dispatches = [];
  let isBoundaryLive = true;
  const ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => isBoundaryLive && b === "session-boundary-A",
    isLiveInstance: () => isBoundaryLive,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [] };
      return {};
    }
  };

  let captured;
  function Harness() {
    return h(MoveProvider, { ctx }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const oldAct = captured.act;
  dispatches.length = 0;

  // Revoke boundary before React rerenders (e.g. host credentials switched to B)
  isBoundaryLive = false;

  const res = await oldAct("/bookings", { quote_code: "SYNTHETIC_ACCOUNT_A_QUOTE" });

  assert.equal(dispatches.length, 0, "Old action must NEVER dispatch when origin boundary is revoked before rerender");
  assert.equal(res.ok, false);
  assert.equal(res.error, "Session expired or changed.");
});

test("Scenario 7(c): Retained action fails synchronously with zero network write during pending logout before rerender", async () => {
  const dispatches = [];
  let isLive = true;
  const ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => isLive && b === "session-boundary-A",
    isLiveInstance: () => isLive,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [] };
      return {};
    }
  };

  let captured;
  function Harness() {
    return h(MoveProvider, { ctx }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const oldAct = captured.act;
  dispatches.length = 0;

  // User calls signOut(): host immediately invalidates live status before React unmounts/rerenders
  isLive = false;

  const res = await oldAct("/bookings", { quote_code: "SYNTHETIC_ACCOUNT_A_QUOTE" });

  assert.equal(dispatches.length, 0, "Old action must NEVER dispatch during pending logout");
  assert.equal(res.ok, false);
  assert.equal(res.error, "Session expired or changed.");
});

test("Scenario 7(d): Retained action fails synchronously with zero network write after logout completed", async () => {
  const dispatches = [];
  let ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-boundary-A",
    isLiveInstance: () => true,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [] };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const oldAct = captured.act;

  // Logout completed: provider receives user=null, sessionBoundary=null
  ctx = {
    user: null,
    sessionBoundary: null,
    authEpoch: 2,
    isCurrentBoundary: () => false,
    isLiveInstance: () => false,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      return {};
    }
  };

  await act(async () => {
    updateCtx(ctx);
  });

  dispatches.length = 0;

  const res = await oldAct("/bookings", { quote_code: "SYNTHETIC_ACCOUNT_A_QUOTE" });

  assert.equal(dispatches.length, 0, "Old action must NEVER dispatch after logout completed");
  assert.equal(res.ok, false);
  assert.equal(res.error, "Session expired or changed.");
});

test("Scenario 7(e): Retained action fails synchronously with zero network write after unmount", async () => {
  const dispatches = [];
  const ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-boundary-A",
    isLiveInstance: () => true,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [] };
      return {};
    }
  };

  let captured;
  function Harness() {
    return h(MoveProvider, { ctx }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const oldAct = captured.act;
  dispatches.length = 0;

  // Unmount component
  await act(async () => {
    root.unmount();
  });

  const res = await oldAct("/bookings", { quote_code: "SYNTHETIC_ACCOUNT_A_QUOTE" });

  assert.equal(dispatches.length, 0, "Old action must NEVER dispatch after component unmount");
  assert.equal(res.ok, false);
  assert.match(res.error, /Component unmounted|Session expired or changed/);
});

test("Scenario 7(f): Current Account B action succeeds and dispatches exactly one POST", async () => {
  const dispatches = [];
  let ctx = {
    user: { public_username: "user_a", id: "ua1" },
    sessionBoundary: "session-boundary-A",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-boundary-A",
    isLiveInstance: () => true,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone A" };
      if (url === BASE) return { rides: [] };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  // Switch to Account B
  ctx = {
    user: { public_username: "user_b", id: "ub1" },
    sessionBoundary: "session-boundary-B",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-boundary-B",
    isLiveInstance: () => true,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Zone B" };
      if (url === BASE) return { rides: [] };
      if (url.includes("/bookings")) return { status: "booked", code: "BK-B1" };
      return {};
    }
  };

  await act(async () => {
    updateCtx(ctx);
  });

  dispatches.length = 0;

  // Current Account B action
  const res = await captured.act("/bookings", { quote_code: "SYNTHETIC_ACCOUNT_B_QUOTE" });

  assert.equal(dispatches.length, 1, "Current Account B action must dispatch exactly one POST");
  assert.equal(dispatches[0].url, `${BASE}/bookings`);
  assert.equal(dispatches[0].opts.method, "POST");
  assert.deepEqual(dispatches[0].opts.body, { quote_code: "SYNTHETIC_ACCOUNT_B_QUOTE" });
  assert.equal(res.ok, true);
  assert.equal(res.json.status, "booked");
  assert.equal(res.json.code, "BK-B1");
});

test("Scenario 7(g): Same account token refresh with unchanged boundary preserves action dispatch", async () => {
  const dispatches = [];
  let ctx = {
    user: { public_username: "user_alice", id: "ua_live" },
    sessionBoundary: "session-alice-live",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-alice-live",
    isLiveInstance: () => true,
    api: async (url, opts = {}) => {
      if (opts.method === "POST") dispatches.push({ url, opts });
      if (url === `${BASE}/config`) return { zone: "Bengaluru" };
      if (url === BASE) return { rides: [] };
      if (url.includes("/bookings")) return { status: "booked", code: "BK-ALICE-REFRESH" };
      return {};
    }
  };

  let captured;
  let updateCtx;
  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const oldAct = captured.act;

  // Token refreshed on the same session: boundary and epoch preserved
  ctx = {
    ...ctx,
    token: "new-access-token-456",
    sessionBoundary: "session-alice-live",
    authEpoch: 1,
  };

  await act(async () => {
    updateCtx(ctx);
  });

  dispatches.length = 0;

  // Action dispatched via either callback proceeds and succeeds
  const res = await oldAct("/bookings", { quote_code: "SYNTHETIC_ALICE_QUOTE" });

  assert.equal(dispatches.length, 1, "Action must dispatch successfully after token refresh on same boundary");
  assert.equal(dispatches[0].url, `${BASE}/bookings`);
  assert.equal(res.ok, true);
  assert.equal(res.json.status, "booked");
  assert.equal(res.json.code, "BK-ALICE-REFRESH");
});

test("MoveProvider Negative 1: Action dispatch fails closed (0 network writes) when isCurrentBoundary throws", async () => {
  let captured;
  let dispatches = [];
  const throwingCtx = {
    user: { public_username: "alice", id: "ua1" },
    sessionBoundary: "session-alice-throw",
    authEpoch: 1,
    isCurrentBoundary: () => {
      throw new Error("Authoritative boundary check failed with exception");
    },
    isLiveInstance: () => true,
    api: async (url, opts) => {
      dispatches.push({ url, opts });
      return { ok: true };
    },
  };

  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: throwingCtx }, h(TestChild)));
  });

  dispatches.length = 0;

  // Attempting to dispatch an action with a throwing boundary validator must fail closed
  const res = await captured.act("/bookings", { quote_code: "Q123" });

  assert.equal(res.ok, false, "Action must NOT succeed when validator throws");
  assert.equal(res.error, "Session expired or changed.");
  assert.equal(dispatches.length, 0, "Zero network requests must be dispatched when boundary check throws");
});

test("MoveProvider Negative 2: Action dispatch fails closed (0 network writes) when isLiveInstance throws", async () => {
  let captured;
  let dispatches = [];
  const throwingCtx = {
    user: { public_username: "alice", id: "ua1" },
    sessionBoundary: "session-alice-live-throw",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-alice-live-throw",
    isLiveInstance: () => {
      throw new Error("Liveness validator threw exception");
    },
    api: async (url, opts) => {
      dispatches.push({ url, opts });
      return { ok: true };
    },
  };

  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: throwingCtx }, h(TestChild)));
  });

  dispatches.length = 0;

  const res = await captured.act("/bookings", { quote_code: "Q123" });

  assert.equal(res.ok, false, "Action must NOT succeed when isLiveInstance throws");
  assert.equal(res.error, "Session expired or changed.");
  assert.equal(dispatches.length, 0, "Zero network requests must be dispatched when liveness check throws");
});

test("MoveProvider Negative 3: Account switching with throwing validator isolates accounts and prevents stale writes", async () => {
  let captured;
  let dispatches = [];
  let updateCtx;

  let ctxA = {
    user: { public_username: "alice", id: "ua1" },
    sessionBoundary: "session-alice",
    authEpoch: 1,
    isCurrentBoundary: () => {
      throw new Error("Account A validator throws during switch");
    },
    isLiveInstance: () => false,
    api: async (url) => {
      dispatches.push({ url, user: "alice" });
      return {};
    },
  };

  function Harness() {
    const [c, setC] = useState(ctxA);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const oldActA = captured.act;

  // Account B signs in with clean session
  const ctxB = {
    user: { public_username: "bob", id: "ub2" },
    sessionBoundary: "session-bob",
    authEpoch: 2,
    isCurrentBoundary: (b) => b === "session-bob",
    isLiveInstance: () => true,
    api: async (url) => {
      dispatches.push({ url, user: "bob" });
      if (url === `${BASE}/config`) return { zone: "Bengaluru preview", modes: [{ name: "Auto", enabled: true }] };
      if (url === BASE) return { rides: [{ code: "R-BOB", state: "requested", side: "customer" }] };
      if (url === `${BASE}/bookings`) return { status: "booked", code: "BK-BOB" };
      return {};
    },
  };

  await act(async () => {
    updateCtx(ctxB);
  });

  dispatches.length = 0;

  // Retained Account A action MUST fail closed
  const resA = await oldActA("/bookings", { quote_code: "STALE_ALICE" });
  assert.equal(resA.ok, false);
  assert.equal(resA.error, "Session expired or changed.");
  assert.equal(dispatches.filter((d) => d.user === "alice").length, 0, "Account A must not dispatch network writes");

  // Account B's live action succeeds normally
  const resB = await captured.act("/bookings", { quote_code: "BOB_BOOKING" });
  assert.equal(resB.ok, true);
  assert.equal(resB.json.code, "BK-BOB");
  assert.equal(captured.data?.rides[0]?.code, "R-BOB");
});

test("MoveProvider Negative 4: Logout with throwing validator blocks actions and stale commits", async () => {
  let captured;
  let dispatches = [];
  let updateCtx;

  let ctx = {
    user: { public_username: "alice", id: "ua1" },
    sessionBoundary: "session-alice",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-alice",
    isLiveInstance: () => true,
    api: async (url) => {
      dispatches.push({ url });
      if (url === `${BASE}/config`) return { zone: "Bengaluru preview", modes: [] };
      if (url === BASE) return { rides: [] };
      return {};
    },
  };

  function Harness() {
    const [c, setC] = useState(ctx);
    updateCtx = setC;
    return h(MoveProvider, { ctx: c }, h(TestChild));
  }
  function TestChild() {
    captured = useMove();
    return h("div");
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(Harness));
  });

  const retainedAct = captured.act;

  // User logs out, and boundary check becomes a throwing function
  const loggedOutCtx = {
    user: null,
    sessionBoundary: null,
    authEpoch: 2,
    isCurrentBoundary: () => {
      throw new Error("Logged out session boundary check threw");
    },
    isLiveInstance: () => false,
    api: async (url) => {
      dispatches.push({ url, unexpected: true });
      return {};
    },
  };

  await act(async () => {
    updateCtx(loggedOutCtx);
  });

  dispatches.length = 0;

  // Retained action after logout MUST fail closed
  const res = await retainedAct("/bookings", { quote_code: "POST_LOGOUT" });
  assert.equal(res.ok, false);
  assert.equal(res.error, "Session expired or changed.");
  assert.equal(dispatches.length, 0, "No network writes after logout even if validator throws");
  assert.equal(captured.status, "guest");
  assert.equal(captured.data, null);
});

test("MoveProvider Positive: Current session loading failure displays recoverable error state with retry", async () => {
  let captured;
  let attempts = 0;
  const recoverableCtx = {
    user: { public_username: "alice", id: "ua1" },
    sessionBoundary: "session-alice-recover",
    authEpoch: 1,
    isCurrentBoundary: (b) => b === "session-alice-recover",
    isLiveInstance: () => true,
    api: async (url) => {
      if (url.endsWith("/active")) return { count: 0, items: [], truncated: false };
      attempts++;
      if (attempts <= 2) {
        // Initial failure on /config and BASE
        const err = new Error("Move backend temporarily unreachable");
        err.status = 503;
        throw err;
      }
      // On retry: succeeds
      if (url === `${BASE}/config`) return { zone: "Bengaluru preview", modes: [{ name: "Auto", enabled: true }] };
      if (url === BASE) return { rides: [{ code: "R-RETRY", state: "requested", side: "customer" }] };
      return {};
    },
  };

  function TestChild() {
    captured = useMove();
    return h("div", null, captured.status);
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: recoverableCtx }, h(TestChild)));
  });

  // Must settle out of loading into recoverable error state
  assert.equal(captured.status, "error", "Initial load failure must settle to error status");
  assert.equal(captured.data, null);
  assert.ok(captured.error.includes("temporarily unavailable") || captured.error.includes("unreachable"));

  // Calling refresh (as the Retry button does) recovers to ok
  await act(async () => {
    await captured.refresh();
  });

  assert.equal(captured.status, "ok", "Retry must successfully recover to ok status");
  assert.equal(captured.error, "");
  assert.equal(captured.data?.rides[0]?.code, "R-RETRY");
});

test("MoveProvider Negative 5: Throwing isCurrentBoundary during refresh fails closed and does not commit data", async () => {
  let captured;
  const throwingRefreshCtx = {
    user: { public_username: "alice", id: "ua1" },
    sessionBoundary: "session-alice-throw-refresh",
    authEpoch: 1,
    isCurrentBoundary: () => {
      throw new Error("Authoritative validator threw in refresh");
    },
    isLiveInstance: () => true,
    api: async (url) => {
      if (url === `${BASE}/config`) return { zone: "Bengaluru preview", modes: [{ name: "Auto", enabled: true }] };
      if (url === BASE) return { rides: [{ code: "R-UNTRUSTED", state: "requested", side: "customer" }] };
      return {};
    },
  };

  function TestChild() {
    captured = useMove();
    return h("div", null, captured.status);
  }

  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(MoveProvider, { ctx: throwingRefreshCtx }, h(TestChild)));
  });

  // Fails closed: unverified/throwing boundary payload is NEVER committed into data
  assert.equal(captured.data, null, "Payload must NOT be committed when boundary check throws");
});

