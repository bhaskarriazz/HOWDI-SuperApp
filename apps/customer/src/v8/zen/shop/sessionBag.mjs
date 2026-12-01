import { bag, bagOwner, BAG_KEY_PREFIX } from "./bag.js";
import { moduleSessionKey, moduleSessionReady } from "../sessionRequest.mjs";
import { parseShopCartSnapshot } from "./shopOrderReorder.mjs";

const carts = new Map();
// Survives a module/page reload and is cleared by the existing account-cache
// cleanup (all BAG_KEY_PREFIX keys). Once this account has a remote cart, an
// empty server result must not revive old locally cached lines after a failed
// DELETE readback. Mark before the first import attempt, including uncertain ones.
const remoteKey = (owner) => `${BAG_KEY_PREFIX}remote.v1:${owner}`;
const remoteKnown = (owner) => { try { return window.localStorage.getItem(remoteKey(owner)) === "1"; } catch { return false; } };
function rememberRemote(owner) {
  if (remoteKnown(owner)) return;
  try { window.localStorage.setItem(remoteKey(owner), "1"); } catch { /* checked below */ }
  if (!remoteKnown(owner)) throw new Error("Your browser could not save cart sync information. Allow local storage before changing your account bag.");
}
const readLines = (value) => parseShopCartSnapshot(value);
const isSameScope = (ctx, scope, owner) => moduleSessionReady(ctx) && moduleSessionKey(ctx) === scope && bagOwner() === owner;
const abortError = () => Object.assign(new Error("Your session changed. Open this screen again before continuing."), { code: "SESSION_CHANGED" });
const pendingError = (reconciled = false) => Object.assign(new Error(reconciled
  ? "Your bag was refreshed from your account. Check its quantities before trying the change again."
  : "Your last bag change could not be confirmed. Open your bag again to check it before trying another change."), { code: "CART_RECONCILIATION_REQUIRED" });
const assertScope = (ctx, scope, owner) => { if (!isSameScope(ctx, scope, owner)) throw abortError(); };
const stateFor = (scope, owner) => {
  const key = `${scope}:${owner}`;
  if (!carts.has(key)) carts.set(key, { tail: Promise.resolve(), unresolved: false, prepared: false });
  return carts.get(key);
};
// Hydration and mutations share one queue. An older initial GET cannot overwrite a
// newer add, and two rapid quantity changes cannot return in the opposite order.
const enqueue = (state, run) => {
  const task = state.tail.then(run);
  state.tail = task.catch(() => {});
  return task;
};
async function snapshot(ctx, scope, owner) {
  assertScope(ctx, scope, owner);
  const value = await ctx.api("/api/shop/cart", { method: "GET" });
  assertScope(ctx, scope, owner);
  return readLines(value);
}
const uncertain = (error) => error?.sent !== false &&
  (error?.sent === true || error?.requestAttempted === true || !error?.status || error.status >= 500);

async function reconcile(ctx, scope, owner, state) {
  try {
    const lines = await snapshot(ctx, scope, owner);
    rememberRemote(owner); bag.replaceLines(lines); state.unresolved = false; state.prepared = true;
    return { status: "reconciled", lines: lines.length };
  } catch (error) {
    if (!isSameScope(ctx, scope, owner) || error?.code === "SESSION_CHANGED") throw abortError();
    return { status: "unresolved", error };
  }
}
async function hydrate(ctx, scope, owner, state) {
  if (state.unresolved) return reconcile(ctx, scope, owner, state);
  let writeAttempted = false;
  try {
    let lines = await snapshot(ctx, scope, owner);
    const local = bag.get();
    // Preserve the accepted initial guest/local transfer. A persisted provenance
    // marker distinguishes that first import from stale lines left by a prior
    // remote write/readback, even after a full reload resets this module's state.
    const importLocal = !state.prepared && !remoteKnown(owner) && !lines.length && local.lines.length;
    rememberRemote(owner);
    if (importLocal) {
      for (const line of local.lines) {
          const quantity = Number(line.quantity);
          if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error("Your local bag has an invalid quantity. Refresh it before syncing.");
        assertScope(ctx, scope, owner); writeAttempted = true;
        await ctx.api("/api/shop/cart/items", { method: "POST", body: {
          productId: String(line.productId), variantId: line.variantId == null ? null : String(line.variantId),
          quantity,
        } });
      }
      lines = await snapshot(ctx, scope, owner);
    }
    assertScope(ctx, scope, owner);
    bag.replaceLines(lines); state.prepared = true;
    return { status: "synced", lines: lines.length };
  } catch (error) {
    if (writeAttempted && uncertain(error)) state.unresolved = true;
    if (!isSameScope(ctx, scope, owner) || error?.code === "SESSION_CHANGED") throw abortError();
    return { status: state.unresolved ? "unresolved" : "error", error };
  }
}

/** Existing account cart is authoritative; late responses cannot cross sessions. */
export function syncPersistentCart(ctx) {
  if (!moduleSessionReady(ctx) || bagOwner() === "guest") return Promise.resolve({ status: "skipped" });
  const scope = moduleSessionKey(ctx), owner = bagOwner(), state = stateFor(scope, owner);
  return enqueue(state, () => hydrate(ctx, scope, owner, state));
}

async function mutate(ctx, scope, owner, operation, args) {
  assertScope(ctx, scope, owner);
  if (!ctx.user) { bag[operation](...args); return true; }
  const state = stateFor(scope, owner);
  return enqueue(state, async () => {
    assertScope(ctx, scope, owner);
    if (state.unresolved) {
      const result = await reconcile(ctx, scope, owner, state);
      // Never interpret retrying a failed add as permission to increment again.
      // This attempt only reconciles; the displayed server result is authoritative.
      throw pendingError(result.status === "reconciled");
    }
    if (!state.prepared) {
      const result = await hydrate(ctx, scope, owner, state);
      if (result.status !== "synced") throw result.status === "unresolved" ? pendingError() : result.error;
    }
    assertScope(ctx, scope, owner);
    const line = operation === "add" ? args[0] : bag.get().lines.find((item) => bag.key(item) === args[0]);
    if (!line) throw new Error("Your bag changed. Open it again before changing this item.");
    const requestedQuantity = operation === "add" ? (line.quantity || 1) : args[1];
    const quantity = Number(requestedQuantity);
    const removing = operation === "setQty" && quantity <= 0;
    if (!removing && (!Number.isSafeInteger(quantity) || quantity < 1)) throw new Error("Enter a valid whole quantity before changing your bag.");
    const path = removing ? `/api/shop/cart/items/${encodeURIComponent(line.productId)}${line.variantId == null ? "" : `?variantId=${encodeURIComponent(line.variantId)}`}` : "/api/shop/cart/items";
    let acknowledged = false;
    try {
      assertScope(ctx, scope, owner);
      await ctx.api(path, { method: removing ? "DELETE" : operation === "add" ? "POST" : "PUT", ...(!removing ? { body: {
        productId: String(line.productId), variantId: line.variantId == null ? null : String(line.variantId), quantity,
      } } : {}) });
      acknowledged = true;
      const lines = await snapshot(ctx, scope, owner);
      bag.replaceLines(lines); return true;
    } catch (error) {
      if (acknowledged || uncertain(error)) state.unresolved = true;
      if (!isSameScope(ctx, scope, owner) || error?.code === "SESSION_CHANGED") throw abortError();
      if (state.unresolved) throw pendingError();
      throw error;
    }
  });
}

export function sessionBag(ctx) {
  const owner = bagOwner(), scope = moduleSessionKey(ctx);
  const allowed = () => isSameScope(ctx, scope, owner) && (!ctx.user || owner !== "guest");
  return {
    key: bag.key,
    ...Object.fromEntries(["add", "setQty"].map((name) => [name, (...args) => {
      if (!allowed()) return Promise.resolve(false);
      return mutate(ctx, scope, owner, name, args);
    }])),
    ...Object.fromEntries(["setPrice", "setGift"].map((name) => [name, (...args) => {
      if (!allowed()) return false;
      bag[name](...args); return true;
    }])),
    syncPersistentCart: () => syncPersistentCart(ctx),
  };
}
