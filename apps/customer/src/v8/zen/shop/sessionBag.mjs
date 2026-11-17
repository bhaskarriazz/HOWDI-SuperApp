import { bag, bagOwner } from "./bag.js";
import { moduleSessionKey, moduleSessionReady } from "../sessionRequest.mjs";

const syncRuns = new Map();
const unresolvedRuns = new Set();
const currentPayload = (value) => value?.payload && typeof value.payload === "object" ? value.payload : value;
const readLines = (value) => {
  const payload = currentPayload(value);
  if (!payload || !Array.isArray(payload.lines)) throw new Error("Persistent cart returned an invalid snapshot");
  return payload.lines;
};
const isSameScope = (ctx, scope, owner) => moduleSessionReady(ctx) && moduleSessionKey(ctx) === scope && bagOwner() === owner;
const abortError = () => Object.assign(new Error("Shop cart sync was superseded by a session change"), { code: "SESSION_CHANGED" });
async function reconcileUnresolved(ctx, scope, owner, key) {
  const controller = new AbortController();
  try {
    const payload = currentPayload(await ctx.api("/api/shop/cart", { method: "GET", signal: controller.signal }));
    if (!isSameScope(ctx, scope, owner)) throw abortError();
    const lines = readLines(payload);
    bag.replaceLines(lines);
    unresolvedRuns.delete(key);
    return { status: "reconciled", lines: lines.length };
  } catch (error) {
    if (error?.name === "AbortError" || error?.code === "SESSION_CHANGED") throw abortError();
    return { status: "unresolved", error };
  } finally { controller.abort(); }
}

/**
 * Reconcile the existing account-scoped local bag with CB-01's persistent cart.
 *
 * Guest → account transfer remains the existing explicit sign-in policy in bag.js.
 * Once signed in, the server is authoritative: an existing server cart is never
 * merged with local lines, while a genuinely empty server cart receives the
 * already-transferred local lines one at a time. Every read/write is fenced by
 * the immutable module scope and owner so a late Account A response cannot land
 * in Account B's bag.
 */
export async function syncPersistentCart(ctx) {
  if (!moduleSessionReady(ctx) || bagOwner() === "guest") return { status: "skipped" };
  const scope = moduleSessionKey(ctx); const owner = bagOwner(); const key = `${scope}:${owner}`;
  // A write that reached fetch() but did not return a definitive response may have
  // committed server-side. Never resend it automatically; an operator/UI-triggered
  // reconciliation must first read the authoritative cart and clear this fence.
  if (unresolvedRuns.has(key)) return reconcileUnresolved(ctx, scope, owner, key);
  if (syncRuns.has(key)) return syncRuns.get(key);
  const task = (async () => {
    const controller = new AbortController();
    let writeAttempted = false;
    try {
      const readCart = () => ctx.api("/api/shop/cart", { method: "GET", signal: controller.signal });
      let snapshot = currentPayload(await readCart());
      if (!isSameScope(ctx, scope, owner)) throw abortError();
      let lines = readLines(snapshot);
      const local = bag.get();
      // Only upload local lines when the account's server cart is truly empty. This
      // is the explicit guest-transfer path; it is never a cross-account merge.
      if (!lines.length && local.lines.length) {
        for (const line of local.lines) {
          if (!isSameScope(ctx, scope, owner)) throw abortError();
          writeAttempted = true;
          await ctx.api("/api/shop/cart/items", { method: "POST", body: {
            productId: String(line.productId),
            variantId: line.variantId == null ? null : String(line.variantId),
            quantity: Math.max(1, Math.min(10, Number(line.quantity) || 1)),
          } });
        }
        if (!isSameScope(ctx, scope, owner)) throw abortError();
        snapshot = currentPayload(await readCart());
        lines = readLines(snapshot);
      }
      if (!isSameScope(ctx, scope, owner)) throw abortError();
      bag.replaceLines(lines);
      unresolvedRuns.delete(key);
      return { status: "synced", lines: lines.length };
    } catch (error) {
      if (error?.name === "AbortError" || error?.code === "SESSION_CHANGED") throw abortError();
      const uncertain = writeAttempted && (error?.sent === true || error?.requestAttempted === true || !error?.status);
      if (uncertain) { unresolvedRuns.add(key); return { status: "unresolved", error }; }
      // Keep the local bag untouched on transport/server errors. Callers may retry.
      return { status: "error", error };
    } finally {
      controller.abort();
    }
  })();
  syncRuns.set(key, task);
  try { return await task; } finally { syncRuns.delete(key); }
}

// Keep the accepted bag storage/migration policy unchanged. Only bind caller-side mutations.
export function sessionBag(ctx) {
  const owner = bagOwner();
  const allowed = () => moduleSessionReady(ctx) && (!ctx.user || owner !== "guest") && bagOwner() === owner;
  return { key: bag.key, ...Object.fromEntries(["add", "setQty", "setPrice", "setGift"].map((name) => [name, (...args) => {
    if (!allowed()) return false;
    bag[name](...args); return true;
  }])), syncPersistentCart: () => syncPersistentCart(ctx) };
}
