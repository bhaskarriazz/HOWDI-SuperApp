// D1: the Zen Shop bag is isolated per account on a shared device (switch, sign-out, sign-in, reload, expired session).
import assert from "node:assert/strict";

const m = new Map();
const ls = { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
  setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
globalThis.window = { localStorage: ls, addEventListener() {} };
let n = 0;
const load = async () => (await import(`../src/v8/zen/shop/bag.js?i=${n++}`)); // fresh module instance = a page reload
const signIn = (u) => { ls.setItem("howdiSessionToken", "tok-" + (u.public_username || u.phone)); ls.setItem("howdiUser", JSON.stringify(u)); };
const signOut = () => { ls.removeItem("howdiSessionToken"); ls.removeItem("howdiUser"); };
const MEERA = { name: "Meera", phone: "9811085008", public_username: "principal.meera.ntyx9" };
const IRA = { name: "Ira", phone: "9123456788", public_username: "kavya94053" };
const RAVI = { name: "Ravi", phone: "9123456782", public_username: null };
const SITA = { name: "Sita", phone: "9123456781", public_username: null };
const tote = (id, price = 450) => ({ productId: String(id), variantId: null, name: "Tote " + id, price });
const names = (s) => s.lines.map((l) => l.name).sort();
let pass = 0; const t = async (name, fn) => { await fn(); pass += 1; console.log("ok -", name); };

await t("legacy device-wide v1 bag is never adopted by an account", async () => {
  ls.clear(); ls.setItem("howdi.zen.shop.bag.v1", JSON.stringify({ lines: [{ ...tote(9), quantity: 1 }] })); signIn(IRA);
  const { bag } = await load();
  assert.deepEqual(bag.get().lines, []); assert.equal(ls.getItem("howdi.zen.shop.bag.v1"), null);
});
await t("Meera → Ira → Meera without any clearing: each sees only their own bag (same page, no reload)", async () => {
  ls.clear(); signIn(MEERA); const { bag, bagOwner } = await load();
  bag.add(tote(9)); assert.deepEqual(names(bag.get()), ["Tote 9"]); assert.equal(bagOwner(), "h:principal.meera.ntyx9");
  signIn(IRA); assert.deepEqual(bag.get().lines, [], "Ira must not see Meera's bag");
  bag.add(tote(10)); assert.deepEqual(names(bag.get()), ["Tote 10"]);
  signIn(MEERA); assert.deepEqual(names(bag.get()), ["Tote 9"], "Meera's bag must not contain Ira's line");
  assert.ok(ls.getItem("howdi.zen.shop.bag.v2:h:kavya94053").includes("Tote 10"));
});
await t("reload keeps each account's own bag (fresh module, same storage)", async () => {
  signIn(IRA); let { bag } = await load(); assert.deepEqual(names(bag.get()), ["Tote 10"]);
  signIn(MEERA); ({ bag } = await load()); assert.deepEqual(names(bag.get()), ["Tote 9"]);
});
await t("signed out / expired session (token gone) shows the guest bag, never the last account's", async () => {
  signIn(MEERA); const { bag } = await load(); assert.deepEqual(names(bag.get()), ["Tote 9"]);
  signOut(); assert.deepEqual(bag.get().lines, []);
  ls.setItem("howdiUser", JSON.stringify(MEERA)); assert.deepEqual(bag.get().lines, [], "stale user without a session token is a guest");
});
await t("writes go to the account signed in at write time, not the one loaded earlier", async () => {
  ls.clear(); signIn(MEERA); const { bag } = await load(); bag.get();
  signIn(IRA); bag.add(tote(11));
  assert.equal(ls.getItem("howdi.zen.shop.bag.v2:h:principal.meera.ntyx9"), null);
  assert.ok(ls.getItem("howdi.zen.shop.bag.v2:h:kavya94053").includes("Tote 11"));
});
await t("accounts without a @handle are kept apart, and the storage key does not carry the phone number", async () => {
  ls.clear(); signIn(RAVI); const { bag, bagOwner } = await load(); bag.add(tote(12)); const kRavi = bagOwner();
  signIn(SITA); assert.deepEqual(bag.get().lines, []); assert.notEqual(bagOwner(), kRavi);
  for (const k of [...m.keys()]) { assert.ok(!k.includes("9123456782") && !k.includes("9123456781"), k); }
});
await t("a guest's bag follows the guest into their sign-in, and is not merged into a bag already owned by another account", async () => {
  ls.clear(); signIn(MEERA); const { bag } = await load(); bag.add(tote(9));
  signOut(); bag.add(tote(20)); assert.deepEqual(names(bag.get()), ["Tote 20"]);
  signIn(IRA); assert.deepEqual(names(bag.get()), ["Tote 20"]); assert.equal(ls.getItem("howdi.zen.shop.bag.v2:guest"), null);
  signIn(MEERA); assert.deepEqual(names(bag.get()), ["Tote 9"]);
});
await t("emptying the bag removes its key", async () => {
  ls.clear(); signIn(IRA); const { bag } = await load(); bag.add(tote(30)); bag.setQty(bag.key(tote(30)), 0);
  assert.equal(ls.getItem("howdi.zen.shop.bag.v2:h:kavya94053"), null);
});
console.log(`zen-shop-bag-isolation: ${pass} passed`);
