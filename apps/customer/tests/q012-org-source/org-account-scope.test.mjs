// Q-012 Organisation: a loaded answer and a screen's working state belong to one account (OBS-ORG-03 follow-through).
// Run: node apps/customer/tests/q012-org-source/org-account-scope.test.mjs
// The browser fixture (run-org-source-fixes.mjs) proves the reload keeps what is open. This proves the rule that keeps it from
// reaching another account: this lineage's Zen host has no account boundary of its own, so the screens carry their own.
import assert from "node:assert/strict";
import { accountOf, readKeyOf, retain } from "../../src/v8/zen/home/extra/orgAccount.js";

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`); };

test("a guest has no account name, and any signed-in member has one", () => {
  assert.equal(accountOf(null), "");
  assert.equal(accountOf(undefined), "");
  assert.equal(accountOf({}), "signed-in");
});
test("the account name comes from the first field the server actually sends", () => {
  assert.equal(accountOf({ id: 7, public_username: "asha_a" }), "id:7");
  assert.equal(accountOf({ public_username: "Asha_A", email: "a@example.com" }), "public_username:asha_a");
  assert.equal(accountOf({ public_username: null, email: "A@Example.com", phone: "9000000011" }), "email:a@example.com");
  assert.equal(accountOf({ public_username: "", phone: "9000000011" }), "phone:9000000011");
});
test("two new accounts with no handle and no id are still two different accounts", () => {
  assert.notEqual(accountOf({ public_username: null, phone: "9000000033" }), accountOf({ public_username: null, phone: "9000000044" }));
});
test("a read is identified by its account, its path and its organisation", () => {
  const a = readKeyOf(accountOf({ public_username: "asha_a" }), "/api/v8/org/grocery/orders", "ACME");
  assert.equal(a, "public_username:asha_a|/api/v8/org/grocery/orders|ACME");
  assert.notEqual(a, readKeyOf(accountOf({ public_username: "bilal_b" }), "/api/v8/org/grocery/orders", "ACME"));
  assert.notEqual(a, readKeyOf(accountOf({ public_username: "asha_a" }), "/api/v8/org/grocery/orders", "OTHER"));
  assert.notEqual(a, readKeyOf(accountOf({ public_username: "asha_a" }), "/api/v8/org/crm/leads", "ACME"));
});
test("a reload of the same read keeps what is on screen", () => {
  const key = readKeyOf("public_username:asha_a", "/p", "ACME");
  assert.deepEqual(retain({ key, data: { rows: [1] } }, key), { rows: [1] });
});
test("another account, another organisation or another path shows nothing of the previous answer", () => {
  const mine = { key: readKeyOf("public_username:asha_a", "/p", "ACME"), data: { rows: [1] } };
  assert.equal(retain(mine, readKeyOf("public_username:bilal_b", "/p", "ACME")), null);
  assert.equal(retain(mine, readKeyOf("public_username:asha_a", "/p", "OTHER")), null);
  assert.equal(retain(mine, readKeyOf("public_username:asha_a", "/q", "ACME")), null);
  assert.equal(retain(mine, readKeyOf("", "/p", "ACME")), null, "signing out shows nothing either");
});
test("a first load and a state with no answer yet retain nothing", () => {
  const key = readKeyOf("public_username:asha_a", "/p", "ACME");
  assert.equal(retain(null, key), null);
  assert.equal(retain({ key, data: null }, key), null);
  assert.equal(retain({ data: { rows: [1] } }, key), null, "an answer with no identity is never reused");
});

console.log(`org-account-scope: ${passed} passed`);
