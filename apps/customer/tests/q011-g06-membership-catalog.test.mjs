import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizeMembershipCatalog } from "../src/v8/zen/home/membership-catalog.mjs";

const here = new URL(".", import.meta.url);
const source = readFileSync(new URL("../src/v8/zen/home/HomeAccount.jsx", here), "utf8");

function catalog(overrides = {}) {
  return {
    status: "success",
    billing_available: false,
    organisation_access: false,
    plans: [
      { plan_code: "HOWDI_MEMBER", name: "HOWDI Member", description: "Member foundation", price: 0, catalog_status: "AVAILABLE", purchase_enabled: false, benefits: ["Member profile badge"] },
      { plan_code: "HOWDI_PLUS", name: "HOWDI Plus", description: "Plus foundation", price: null, catalog_status: "PRICING_NOT_FINAL", purchase_enabled: false, benefits: ["Enhanced member benefits"] },
      { plan_code: "HOWDI_PREMIUM", name: "HOWDI Premium", description: "Premium foundation", price: null, catalog_status: "PRICING_NOT_FINAL", purchase_enabled: false, benefits: ["Premium member benefits"] },
    ],
    ...overrides,
  };
}

test("G06 accepts only the canonical informational catalog and never exposes prices", () => {
  const shaped = normalizeMembershipCatalog(catalog());
  assert.deepEqual(shaped.plans.map(({ code, name }) => [code, name]), [
    ["HOWDI_MEMBER", "HOWDI Member"],
    ["HOWDI_PLUS", "HOWDI Plus"],
    ["HOWDI_PREMIUM", "HOWDI Premium"],
  ]);
  assert.deepEqual(shaped.plans.map((plan) => plan.statusLabel), ["Catalog information", "Pricing not finalized", "Pricing not finalized"]);
  assert.ok(shaped.plans.every((plan) => !Object.hasOwn(plan, "price")));
});

test("G06 fails closed on legacy catalogs, paid prices, purchase flags, and organisation access", () => {
  assert.equal(normalizeMembershipCatalog({ status: "success", plans: [{ plan_code: "free", price: 0 }] }), null);
  assert.equal(normalizeMembershipCatalog(catalog({ organisation_access: true })), null);
  assert.equal(normalizeMembershipCatalog(catalog({ billing_available: true })), null);
  assert.equal(normalizeMembershipCatalog(catalog({ plans: catalog().plans.map((plan) => plan.plan_code === "HOWDI_PLUS" ? { ...plan, price: 199 } : plan) })), null);
  assert.equal(normalizeMembershipCatalog(catalog({ plans: catalog().plans.map((plan) => plan.plan_code === "HOWDI_PREMIUM" ? { ...plan, catalog_status: "AVAILABLE" } : plan) })), null);
  assert.equal(normalizeMembershipCatalog(catalog({ plans: catalog().plans.map((plan) => plan.plan_code === "HOWDI_PREMIUM" ? { ...plan, purchase_enabled: true } : plan) })), null);
  assert.equal(normalizeMembershipCatalog(catalog({ plans: catalog().plans.filter((plan) => plan.plan_code !== "HOWDI_MEMBER") })), null);
});

test("G06 loads the server catalog and states that identity and organisation access are separate", () => {
  assert.match(source, /ctx\.api\("\/api\/memberships\/plans"\)/);
  assert.match(source, /normalizeMembershipCatalog\(payload\)/);
  assert.match(source, /subscription does not grant school or organisation membership or administrative capabilities/);
  assert.match(source, /Identity verification is separate and is never granted by a paid tier/);
  assert.doesNotMatch(source, /HOWDI Free|HOWDI Pro|₹\s?\d|verified badge|"Popular"/);
  assert.doesNotMatch(source, /POST.*\/api\/(?:memberships\/subscribe|subscription\/checkout)|purchase_enabled\s*:\s*true/);
});
