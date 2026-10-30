// FB-1: shared-device privacy — account caches are scoped to the signed-in account.
import assert from "node:assert/strict";
import { claimAccountCaches, releaseAccountCaches, clearAccountCaches } from "../src/howdiAccountCache.js";

function mem(init = {}) {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), dump: () => Object.fromEntries(m) };
}
let pass = 0; const t = (name, fn) => { fn(); pass += 1; console.log("ok -", name); };

t("legacy caches with no owner are dropped for a guest, guest cart kept", () => {
  const s = mem({ howdiMessages: "[1]", howdiPaymentMethods: "[1]", howdiOrders_alice: "[1]", howdiCart: "[1]", howdiVibeAdminToken: "x", "howdi.v8.prefs": "{}" });
  claimAccountCaches("", { storage: s });
  assert.deepEqual(Object.keys(s.dump()).sort(), ["howdi.v8.prefs", "howdiCart"]);
});
t("guest → sign in keeps the guest cart, records owner", () => {
  const s = mem({ howdiCart: "[1]", howdiRecentlyViewed: "[1]" });
  assert.equal(claimAccountCaches("Alice", { storage: s }), true);
  assert.equal(s.getItem("howdiCart"), "[1]"); assert.equal(s.getItem("howdiCacheOwner"), "alice");
});
t("same account reload keeps its caches", () => {
  const s = mem({ howdiCacheOwner: "alice", howdiMessages: "[1]", howdiCart: "[1]" });
  assert.equal(claimAccountCaches("alice", { storage: s }), false);
  assert.equal(s.getItem("howdiMessages"), "[1]");
});
t("account switch A → B drops A's data including cart", () => {
  const s = mem({ howdiCacheOwner: "alice", howdiMessages: "[1]", howdiPaymentMethods: "[1]", howdiOrders_alice: "[1]", howdiWishlist_alice: "[1]",
    howdiSecurityAlerts_alice: "{}", howdiCart: "[1]", "howdi_recently_viewed_v1:alice": "[1]", howdi_taste_events_v1: "[1]", howdiCustomerLocation: "Khammam" });
  claimAccountCaches("bob", { storage: s });
  assert.deepEqual(Object.keys(s.dump()).sort(), ["howdiCacheOwner", "howdiCustomerLocation"]);
  assert.equal(s.getItem("howdiCacheOwner"), "bob");
});
t("sign-out releases everything account + guest, keeps device prefs", () => {
  const s = mem({ howdiCacheOwner: "alice", howdiMessages: "[1]", howdiCart: "[1]", howdiSessionToken: "t", "howdi.v8.prefs": "{}" });
  releaseAccountCaches({ storage: s });
  assert.deepEqual(Object.keys(s.dump()).sort(), ["howdi.v8.prefs", "howdiSessionToken"]);
});
t("clear with keepGuest leaves guest keys", () => {
  const s = mem({ howdiMessages: "[1]", howdiCart: "[1]", howdiSavedForLater: "[1]" });
  clearAccountCaches({ keepGuest: true, storage: s });
  assert.deepEqual(Object.keys(s.dump()).sort(), ["howdiCart", "howdiSavedForLater"]);
});
t("D1: address cache is account data — dropped on account switch and on sign-out (incl. shared _account key)", () => {
  const s = mem({ howdiCacheOwner: "alice", howdiAddresses_alice: "[{\"line\":\"1\"}]", howdiAddresses_account: "[{\"line\":\"2\"}]" });
  claimAccountCaches("bob", { storage: s });
  assert.equal(s.getItem("howdiAddresses_alice"), null); assert.equal(s.getItem("howdiAddresses_account"), null);
  const r = mem({ howdiCacheOwner: "bob", howdiAddresses_bob: "[1]" });
  releaseAccountCaches({ storage: r });
  assert.equal(r.getItem("howdiAddresses_bob"), null);
});
t("D1: Zen bag keys are removed on sign-out/expiry release, kept on an account claim (scoped by key)", () => {
  const s = mem({ howdiCacheOwner: "alice", "howdi.zen.shop.bag.v2:h:alice": "{\"lines\":[1]}", "howdi.zen.shop.bag.v2:guest": "{\"lines\":[1]}", "howdi.zen.shop.bag.v1": "{}" });
  claimAccountCaches("bob", { storage: s });
  assert.notEqual(s.getItem("howdi.zen.shop.bag.v2:h:alice"), null);
  releaseAccountCaches({ storage: s });
  assert.deepEqual(Object.keys(s.dump()).filter((k) => k.startsWith("howdi.zen.shop.bag.")), []);
});
console.log(`account-cache: ${pass} passed`);
