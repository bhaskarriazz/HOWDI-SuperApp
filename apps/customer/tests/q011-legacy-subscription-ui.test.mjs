import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const accountSource = readFileSync(new URL("../src/components/HowdiMyHowdi.jsx", import.meta.url), "utf8");

test("membership labels accept only canonical HOWDI subscription identifiers", () => {
  assert.match(accountSource, /HOWDI_MEMBER:\s*"HOWDI Member"/);
  assert.match(accountSource, /HOWDI_PLUS:\s*"HOWDI Plus"/);
  assert.match(accountSource, /HOWDI_PREMIUM:\s*"HOWDI Premium"/);
  assert.match(accountSource, /\|\|\s*"Membership not confirmed"/);
  assert.doesNotMatch(accountSource, /String\(code\s*\|\|\s*"free"\)/);
});

test("legacy subscription entry is read-only and links to the canonical membership center", () => {
  const start = appSource.indexOf('{profileTab === "subscription" && (');
  const end = appSource.indexOf('{profileTab === "settings" && (', start);
  assert.notEqual(start, -1, "legacy navigation entry should remain available");
  assert.notEqual(end, -1, "subscription panel should end before account settings");
  const panel = appSource.slice(start, end);

  assert.match(panel, /membershipData\.membership\?\.plan_code/);
  assert.match(panel, /setProfileTab\("membership"\)/);
  assert.match(panel, /Pricing and membership changes are unavailable/);
  assert.doesNotMatch(panel, /chooseSubscriptionPlan|changeSubscriptionPlan|Auto-renew|Cancel paid|Choose what works/);
  assert.doesNotMatch(panel, /₹\s*\d|\b(?:FREE|PLUS|PRO) ACTIVE\b|30 days from activation/);
});

test("Customer source no longer calls the legacy account subscription write API", () => {
  assert.doesNotMatch(appSource, /\/api\/subscription\/user\//);
  assert.doesNotMatch(appSource, /subscriptionPlan|setSubscriptionPlan|subscriptionAutoRenew|setSubscriptionAutoRenew/);
  assert.match(appSource, /setMembershipData\(\{ membership: null, activity: \[\] \}\)/);
});
