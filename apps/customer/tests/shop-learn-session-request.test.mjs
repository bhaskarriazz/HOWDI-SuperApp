import test from "node:test";
import assert from "node:assert/strict";
import { sessionRequests, moduleSessionKey } from "../src/v8/zen/sessionRequest.mjs";

function fixture() {
  const live = { boundary: "A", signedIn: true, credential: "synthetic-A", calls: [] };
  const origin = { user: { public_username: "synthetic_a" }, authPhase: "signed_in", sessionBoundary: "A", authEpoch: 1,
    isLiveInstance: () => live.signedIn && live.boundary === "A",
    isCurrentBoundary: (b) => live.signedIn && b === live.boundary,
    api: async (path, options) => { live.calls.push({ path, options, credential: live.credential }); return { ok: true }; },
  };
  return { live, origin };
}
test("retained A read/write cannot use B live headers before rerender", async () => {
  for (const method of ["GET", "POST", "PUT", "DELETE"]) {
    const { live, origin } = fixture(); const adapter = sessionRequests(origin);
    live.boundary = "B"; live.credential = "synthetic-B";
    await assert.rejects(adapter.api("/fixture", { method }), (e) => e.code === "SESSION_CHANGED" && !e.requestAttempted && !e.sent);
    assert.equal(live.calls.length, 0);
  }
});
test("logout and throwing authoritative validators fail closed before dispatch", async () => {
  for (const mode of ["logout", "boundary throws", "liveness throws"]) {
    const { live, origin } = fixture();
    if (mode === "logout") live.signedIn = false;
    else if (mode === "boundary throws") origin.isCurrentBoundary = () => { throw Error("boundary"); };
    else origin.isLiveInstance = () => { throw Error("liveness"); };
    await assert.rejects(sessionRequests(origin).api("/fixture", { method: "POST" })); assert.equal(live.calls.length, 0);
  }
});
test("same-boundary refresh preserves scope and uses exactly one current authorized request", async () => {
  const { live, origin } = fixture(); const adapter = sessionRequests(origin);
  live.credential = "synthetic-refreshed"; await adapter.api("/fixture", { method: "POST" });
  assert.equal(live.calls.length, 1); assert.equal(live.calls[0].credential, "synthetic-refreshed");
  assert.equal(moduleSessionKey(origin), moduleSessionKey({ ...origin, user: { public_username: "renamed" } }));
  assert.notEqual(moduleSessionKey(origin), moduleSessionKey({ ...origin, authEpoch: 2 }));
});
test("late A success and failure are rejected after B becomes authoritative", async () => {
  for (const fail of [false, true]) {
    const { live, origin } = fixture(); let finish;
    origin.api = () => new Promise((resolve, reject) => { finish = () => fail ? reject(Error("old A error")) : resolve({ privateA: true }); });
    const request = sessionRequests(origin).api("/fixture"); live.boundary = "B"; finish();
    await assert.rejects(request, (e) => e.code === "SESSION_CHANGED");
  }
});
test("a started write remains unconfirmed if its session changes while awaiting the response", async () => {
  const { live, origin } = fixture(); let finish; origin.api = () => new Promise((resolve) => finish = resolve);
  const request = sessionRequests(origin).api("/fixture", { method: "POST" }); live.boundary = "B"; finish({ ok: true });
  await assert.rejects(request, (e) => e.requestAttempted && e.sent);
});
test("only confirmed live guests can read; guest writes and unknown/hydrating never dispatch", async () => {
  let calls = 0; const guest = { user: null, authPhase: "signed_out", authEpoch: 0, isLiveGuest: () => true, api: async () => { calls++; return []; } };
  await sessionRequests(guest).api("/catalogue"); assert.equal(calls, 1);
  await assert.rejects(sessionRequests(guest).api("/fixture", { method: "POST" })); assert.equal(calls, 1);
  for (const authPhase of ["hydrating", "invalid", undefined]) {
    await assert.rejects(sessionRequests({ ...guest, authPhase, isLiveGuest: () => false }).api("/catalogue")); assert.equal(calls, 1);
  }
});
test("only an explicitly declared read-only POST keeps guest cart validation available", async () => {
  let calls = 0; const ctx = { user: null, isLiveGuest: () => true, api: async () => { calls++; return {}; } };
  const api = sessionRequests(ctx, { readOnlyPosts: ["/api/shop/cart/validate"] });
  await api.api("/api/shop/cart/validate", { method: "POST" });
  await assert.rejects(api.api("/api/shop/orders", { method: "POST" })); assert.equal(calls, 1);
});
