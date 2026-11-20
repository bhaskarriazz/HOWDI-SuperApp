// Account-scoped pointer to one sandbox checkout intent. It contains only the
// idempotency key, synthetic SKU/quantity payload and opaque server order code.
const PREFIX = "howdi.sandbox.provider.intent.v1:";

export function providerIntentOwner(user) {
  if (!user || typeof user !== "object") return "";
  const id = user.id ?? user.user_id;
  if (id != null && String(id).trim()) return `id:${String(id).trim()}`;
  const handle = String(user.public_username || user.username || "").trim().toLowerCase();
  return handle ? `handle:${handle}` : "";
}

export function providerIntentKey(owner) {
  return owner ? `${PREFIX}${encodeURIComponent(owner)}` : "";
}

function storage() {
  try { return typeof localStorage === "undefined" ? null : localStorage; }
  catch { return null; }
}

export function readProviderIntent(owner) {
  const key = providerIntentKey(owner), store = storage();
  if (!key || !store) return null;
  try {
    const value = JSON.parse(store.getItem(key) || "null");
    if (!value || value.version !== 1 || value.owner !== owner ||
      !/^[A-Za-z0-9_-]{16,100}$/.test(value.request?.key || "") ||
      !["razorpay_test", "cashfree_sandbox"].includes(value.request?.body?.payment_method) ||
      value.request.body.synthetic_preview !== true || !Array.isArray(value.request.body.items) ||
      !value.request.body.items.length || value.request.body.items.length > 50 ||
      value.request.body.items.some(x => typeof x?.sku !== "string" || !/^[A-Za-z0-9_.:-]{1,80}$/.test(x.sku) ||
        !Number.isSafeInteger(x.quantity) || x.quantity < 1 || x.quantity > 10) ||
      (value.order_code != null && !/^SCP-[A-F0-9]{24}$/.test(value.order_code))) return null;
    return value;
  } catch { return null; }
}

export function writeProviderIntent(owner, intent) {
  const key = providerIntentKey(owner), store = storage();
  if (!key || !store) return false;
  try {
    store.setItem(key, JSON.stringify({
      version: 1, owner,
      request: { key: intent.request.key, body: intent.request.body },
      order_code: intent.order_code || null,
      updated_at: Date.now(),
    }));
    return true;
  } catch { return false; }
}

export function clearProviderIntent(owner) {
  const key = providerIntentKey(owner), store = storage();
  if (!key || !store) return false;
  try { store.removeItem(key); return true; }
  catch { return false; }
}
