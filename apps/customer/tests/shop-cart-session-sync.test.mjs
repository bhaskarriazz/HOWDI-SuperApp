import assert from "node:assert/strict";

const storage = new Map();
const ls = {
  getItem: (k) => storage.has(k) ? storage.get(k) : null,
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};
globalThis.window = { localStorage: ls, addEventListener() {} };

const { bag, bagOwner } = await import("../src/v8/zen/shop/bag.js");
const { syncPersistentCart } = await import("../src/v8/zen/shop/sessionBag.mjs");

const account = (name) => ({ public_username: name });
const line = (id, name = `Item ${id}`) => ({ productId: String(id), variantId: null, quantity: 1, name, price: 100 });
const serverLine = (id, name = `Server ${id}`) => ({ productId: String(id), variantId: null, quantity: 2, name, unitPrice: 125, status: "ok", creator: { public_username: "maker" } });
let active = { boundary: "A", epoch: 1, user: account("account-a") };
const signIn = (name, boundary = name.toUpperCase()) => {
  active = { boundary, epoch: active.epoch + 1, user: account(name) };
  ls.setItem("howdiSessionToken", `tok-${name}`); ls.setItem("howdiUser", JSON.stringify(active.user));
};
const ctxFor = (api) => ({
  get user() { return active.user; },
  get sessionBoundary() { return active.boundary; },
  get authEpoch() { return active.epoch; },
  authPhase: "signed_in",
  isLiveInstance: () => true,
  isCurrentBoundary: (b) => b === active.boundary,
  api,
});

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log(`ok - ${name}`); };

await test("empty account cart uploads transferred local lines and hydrates the server snapshot", async () => {
  ls.clear(); signIn("account-a", "A"); bag.add(line("11", "Guest tote"));
  const calls = []; let server = [];
  const ctx = ctxFor(async (path, options = {}) => {
    calls.push([path, options.method || "GET", options.body]);
    if (path === "/api/shop/cart" && (options.method || "GET") === "GET") return { lines: server };
    if (path === "/api/shop/cart/items") {
      const item = JSON.parse(JSON.stringify(options.body)); server = [{ ...item, name: "Server tote", unitPrice: 99, status: "ok" }]; return { status: "success", item: server[0] };
    }
    throw new Error(`unexpected ${path}`);
  });
  const result = await syncPersistentCart(ctx);
  assert.equal(result.status, "synced"); assert.equal(calls.filter(([p]) => p === "/api/shop/cart/items").length, 1);
  assert.equal(bag.get().lines[0].name, "Server tote"); assert.equal(bag.get().lines[0].price, 99);
});

await test("existing server cart wins and local lines are never merged", async () => {
  ls.clear(); signIn("account-b", "B"); bag.add(line("local", "Local-only"));
  const calls = [];
  const ctx = ctxFor(async (path, options = {}) => { calls.push([path, options.method || "GET"]); return { lines: [serverLine("22")] }; });
  await syncPersistentCart(ctx);
  assert.deepEqual(bag.get().lines.map((x) => x.productId), ["22"]);
  assert.equal(calls.some(([p]) => p === "/api/shop/cart/items"), false);
});

await test("late Account A response cannot hydrate Account B", async () => {
  ls.clear(); signIn("account-a", "A"); bag.add(line("a", "A local"));
  let release; const pending = new Promise((resolve) => { release = resolve; });
  const ctx = ctxFor(async (path) => { if (path === "/api/shop/cart") return pending; throw new Error("unexpected write"); });
  const first = syncPersistentCart(ctx);
  signIn("account-b", "B"); bag.replaceLines([serverLine("b", "B server")]);
  release({ lines: [serverLine("a", "A server")] });
  await assert.rejects(first, (error) => error.code === "SESSION_CHANGED");
  assert.deepEqual(bag.get().lines.map((x) => x.productId), ["b"]);
});

await test("same-account reauthentication invalidates an older cart response", async () => {
  ls.clear(); signIn("account-d", "D1"); bag.add(line("old", "Old session"));
  let release; const pending = new Promise((resolve) => { release = resolve; });
  const ctx = ctxFor(async (path) => path === "/api/shop/cart" ? pending : { status: "success" });
  const first = syncPersistentCart(ctx);
  active = { boundary: "D2", epoch: active.epoch + 1, user: account("account-d") };
  ls.setItem("howdiSessionToken", "tok-account-d-reauth"); ls.setItem("howdiUser", JSON.stringify(active.user));
  bag.replaceLines([serverLine("fresh", "Fresh session")]);
  release({ lines: [serverLine("old", "Old server response")] });
  await assert.rejects(first, (error) => error.code === "SESSION_CHANGED");
  assert.deepEqual(bag.get().lines.map((x) => x.productId), ["fresh"]);
});

await test("malformed or rejected persistence leaves the local bag unchanged", async () => {
  ls.clear(); signIn("account-c", "C"); bag.add(line("keep", "Keep local"));
  const ctx = ctxFor(async () => ({ nope: true }));
  const result = await syncPersistentCart(ctx);
  assert.equal(result.status, "error"); assert.deepEqual(bag.get().lines.map((x) => x.productId), ["keep"]);
  assert.equal(bagOwner(), "h:account-c");
});

await test("uncertain cart writes are fenced and never automatically resent", async () => {
  ls.clear(); signIn("account-e", "E"); bag.add(line("uncertain", "Uncertain"));
  let writes = 0;
  const ctx = ctxFor(async (path) => {
    if (path === "/api/shop/cart") return { lines: [] };
    writes += 1;
    throw Object.assign(new Error("transport lost after send"), { requestAttempted: true, sent: true });
  });
  const first = await syncPersistentCart(ctx); const second = await syncPersistentCart(ctx);
  assert.equal(first.status, "unresolved"); assert.equal(second.status, "reconciled"); assert.equal(writes, 1);
  assert.deepEqual(bag.get().lines, [], "read-only reconciliation adopts the server result and never resends");
});

console.log(`shop-cart-session-sync: ${passed} passed`);
process.exit(0);
