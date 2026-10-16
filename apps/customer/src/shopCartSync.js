// Shop S2 account cart mirror. The on-device cart stays the UI source of truth; when the shopper is signed in, lines that
// are real catalogue products (digit-string product ids) are mirrored to /api/shop/cart. Contract (Codex 2026-10-16):
// PUT sets an absolute quantity and creates the line if it is missing (upsert), so it is safe for add and change. POST adds
// quantity and is not idempotent, so it is never used here. DELETE removes. checkout_enabled is always false, no stock reserve.
// Nothing here retries automatically. Lines that are not catalogue products stay device-only.
const ID = /^\d{1,18}$/;
export const cartLineKey = (productId, variantId) => `${productId}::${variantId || ""}`;

export function desiredLines(cart) {
  const out = new Map();
  for (const item of Array.isArray(cart) ? cart : []) {
    const productId = String(item?.id ?? item?.product_id ?? "");
    if (!ID.test(productId)) continue;
    const variantId = item.selectedVariantId ? String(item.selectedVariantId) : null;
    if (variantId && !ID.test(variantId)) continue;
    const quantity = Math.min(99, Math.max(1, Math.floor(Number(item.quantity) || 1)));
    const key = cartLineKey(productId, variantId);
    out.set(key, { productId, variantId, quantity: Math.min(99, (out.get(key)?.quantity || 0) + quantity) });
  }
  return [...out.values()].slice(0, 30);
}

export function serverLinesToMap(lines) {
  const m = new Map();
  for (const l of Array.isArray(lines) ? lines : []) {
    const productId = String(l.productId ?? "");
    if (!ID.test(productId)) continue;
    m.set(cartLineKey(productId, l.variantId ? String(l.variantId) : null), Number(l.quantity) || 0);
  }
  return m;
}

// Returns the operations needed to make the server cart match `want`, given what the server is known to hold.
// Server-only lines are never deleted (another device may own them).
export function planCartOps(want, known, prevWanted) {
  const ops = [];
  const wantKeys = new Set();
  for (const l of want) {
    const key = cartLineKey(l.productId, l.variantId);
    wantKeys.add(key);
    if (!known.has(key)) ops.push({ op: "add", ...l });
    else if (known.get(key) !== l.quantity) ops.push({ op: "set", ...l });
  }
  for (const l of prevWanted) {
    const key = cartLineKey(l.productId, l.variantId);
    if (!wantKeys.has(key) && known.has(key)) ops.push({ op: "remove", productId: l.productId, variantId: l.variantId });
  }
  return ops;
}

export async function applyCartOp(request, o) {
  if (o.op === "remove") {
    const q = o.variantId ? `?variantId=${encodeURIComponent(o.variantId)}` : "";
    return request(`/api/shop/cart/items/${encodeURIComponent(o.productId)}${q}`, { method: "DELETE" });
  }
  const body = { productId: o.productId, quantity: o.quantity };
  if (o.variantId) body.variantId = o.variantId;
  return request("/api/shop/cart/items", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
