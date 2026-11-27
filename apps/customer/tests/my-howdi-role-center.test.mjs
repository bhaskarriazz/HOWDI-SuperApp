import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyHowdiRole,
  formatHowdiRoleDate,
  groupHowdiRoleEntries,
  howdiRoleApplicationReference,
  howdiRoleStatusLabel,
} from "../src/v8/zen/home/myHowdiRoles.mjs";

test("active roles are grouped by the server's publicBadge flag, not inferred from the role name", () => {
  const groups = groupHowdiRoleEntries([
    { id: "creator", role: { status: "ACTIVE", publicBadge: true } },
    { id: "learner", role: { status: "ACTIVE", publicBadge: false } },
    { id: "rider", role: { status: "ACTIVE" } },
  ]);
  assert.deepEqual(groups.activePublic.map((item) => item.id), ["creator"]);
  assert.deepEqual(groups.activePrivate.map((item) => item.id), ["learner"]);
  assert.deepEqual(groups.activeVisibilityUnknown.map((item) => item.id), ["rider"]);
});

test("application states remain distinct and approval never implies active access", () => {
  assert.equal(classifyHowdiRole({ status: "PENDING", onboardingState: "CHANGES_REQUIRED" }), "changes-required");
  assert.equal(howdiRoleStatusLabel({ status: "PENDING", onboardingState: "CHANGES_REQUIRED" }), "Changes requested");
  assert.equal(classifyHowdiRole({ status: "PENDING", onboardingState: "VERIFICATION" }), "approved-pending-activation");
  assert.equal(classifyHowdiRole({ status: "APPROVED" }), "approved-pending-activation");
  assert.equal(classifyHowdiRole({ status: "REJECTED" }), "rejected");
  assert.notEqual(classifyHowdiRole({ status: "APPROVED" }), "active");
});

test("suspended, expired, revoked, available and unknown states are not presented as active", () => {
  for (const status of ["SUSPENDED", "EXPIRED", "REVOKED"]) {
    assert.equal(classifyHowdiRole({ status }), "inactive");
  }
  assert.equal(classifyHowdiRole({ status: "AVAILABLE" }), "available");
  assert.equal(classifyHowdiRole({ status: "SOMETHING_NEW" }), "unknown");
});

test("role application reference is only surfaced when the response contains a safe public code", () => {
  assert.equal(howdiRoleApplicationReference({ status: "PENDING" }), null);
  assert.equal(howdiRoleApplicationReference({ applicationCode: "HOWDI-VAPP-123-ABCD" }), "HOWDI-VAPP-123-ABCD");
  assert.equal(howdiRoleApplicationReference({ applicationReference: "123" }), null);
  assert.equal(howdiRoleApplicationReference({ applicationCode: "123" }), null);
});

test("role dates tolerate missing and invalid server values", () => {
  assert.equal(formatHowdiRoleDate(null), "");
  assert.equal(formatHowdiRoleDate("not-a-date"), "");
  assert.match(formatHowdiRoleDate("2026-11-27T00:00:00.000Z"), /2026/);
});
