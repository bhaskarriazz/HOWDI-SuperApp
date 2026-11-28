import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyHowdiApplication,
  classifyHowdiRole,
  formatHowdiRoleDate,
  groupHowdiRoleEntries,
  howdiApplicationStatusLabel,
  howdiRoleApplicationReference,
  howdiRoleStatusLabel,
  howdiVerifiedNextAction,
  normalizeHowdiRoleStatusPayload,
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

test("C28 role and top-level application summaries normalize without breaking legacy fields", () => {
  const state = normalizeHowdiRoleStatusPayload({
    status: "success",
    roles: [{ code: "WORKER", status: "NEEDS_INFORMATION", publicBadge: true, application: {
      role: "WORKER", status: "needs_information", sourceStatus: "info_requested", publicReference: "WAP-A1B2C3D4E5F6",
      reviewerReason: "Please provide a clearer identity document.", correctionRequired: true, approved: false, activated: false,
      resubmissionEligible: true, nextAction: { code: "provide_corrections", destination: { area: "works", view: "become" } },
    } }],
    applications: [{ requestedRole: "WORKER", status: "needs_information", publicReference: "WAP-A1B2C3D4E5F6" }, { requestedRole: "RIDER", status: "approved" }],
    memberships: [{ publicOrganisationCode: "ORG-EXAMPLE", kind: "school", role: "OWNER", roleLabel: "Owner", active: true }],
    applicationSources: { rider: "available", learn: "schema_unavailable", organisation: "not_configured" },
  });
  assert.ok(state);
  assert.equal(state.byCode.WORKER.status, "NEEDS_INFORMATION");
  assert.equal(state.byCode.WORKER.applicationReference, "WAP-A1B2C3D4E5F6");
  assert.equal(state.byCode.WORKER.reason, "Please provide a clearer identity document.");
  assert.equal(state.applications.length, 2, "nested and top-level duplicate summaries collapse by backend public reference");
  assert.equal(state.applications[1].role, "RIDER");
  assert.deepEqual(state.memberships[0], { publicOrganisationCode: "ORG-EXAMPLE", kind: "school", role: "OWNER", roleLabel: "Owner", active: true });
  assert.ok(Object.values(state.applicationSources).includes("schema_unavailable"));
  assert.ok(Object.values(state.applicationSources).includes("not_configured"));
  assert.ok(["rider", "learn", "organisation", "vendor", "worker", "teacher"].every((key) => Object.hasOwn(state.applicationSources, key)));
  assert.equal(normalizeHowdiRoleStatusPayload({ roles: [{ code: "VENDOR", status: "PENDING" }] }).byCode.VENDOR.status, "PENDING");
  assert.ok(Object.values(normalizeHowdiRoleStatusPayload({ status: "success", roles: [], applicationSources: {} }).applicationSources).every((status) => status === "unknown"));
});

test("application lifecycle remains explicit, including malformed status and approved-but-inactive", () => {
  const cases = [
    ["needs_information", "changes-required", "Correction required"],
    ["rejected", "rejected", "Rejected"],
    ["under_review", "in-review", "Under review"],
    ["approved", "approved-pending-activation", "Approved · not active"],
    ["suspended", "inactive", "Suspended"],
    ["expired", "inactive", "Expired"],
    ["revoked", "inactive", "Revoked"],
    ["not-a-real-status", "unknown", "Status unavailable"],
  ];
  for (const [status, expected, label] of cases) {
    const app = { status, activated: false };
    assert.equal(classifyHowdiApplication(app), expected, status);
    assert.equal(howdiApplicationStatusLabel(app), label, status);
  }
  assert.equal(classifyHowdiRole({ status: "APPROVED", application: { status: "approved", activated: false } }), "approved-pending-activation");
  assert.equal(classifyHowdiRole({ status: "ACTIVE", application: { status: "active", activated: false } }), "unknown");
});

test("only applicant-visible reviewerReason is exposed for C28; private legacy notes are not copied onto expanded applications", () => {
  const state = normalizeHowdiRoleStatusPayload({
    status: "success",
    roles: [{ code: "TEACHER", status: "REJECTED", rejectionReason: "PRIVATE_REVIEW_NOTE", application: { role: "TEACHER", status: "rejected" } }],
    applications: [{ role: "WORKER", status: "needs_information", reviewerReason: "Applicant-visible correction" }],
  });
  assert.equal(state.byCode.TEACHER.reason, "");
  assert.equal(state.applications.find((application) => application.role === "WORKER").reviewerReason, "Applicant-visible correction");
});

test("Account A and B status snapshots stay independent; invalid response shape is unavailable", () => {
  const accountA = normalizeHowdiRoleStatusPayload({ status: "success", roles: [{ code: "VENDOR", status: "REJECTED", application: { role: "VENDOR", status: "rejected", reviewerReason: "A-only" } }] });
  const accountB = normalizeHowdiRoleStatusPayload({ status: "success", roles: [{ code: "WORKER", status: "UNDER_REVIEW", application: { role: "WORKER", status: "under_review" } }] });
  assert.equal(accountA.byCode.VENDOR.reason, "A-only");
  assert.equal(accountB.byCode.VENDOR, undefined);
  assert.equal(accountB.byCode.WORKER.application.reviewerReason, null);
  assert.equal(normalizeHowdiRoleStatusPayload({ status: "success", roles: {} }), null);
  assert.equal(normalizeHowdiRoleStatusPayload({ status: "error", roles: [] }), null);
});

test("public references are shown only from backend reference fields and remain opaque", () => {
  assert.equal(howdiRoleApplicationReference({ application: { publicReference: "WAP-A1B2C3D4E5F6" } }), "WAP-A1B2C3D4E5F6");
  assert.equal(howdiRoleApplicationReference({ publicReference: "RAP-0123456789AB" }), "RAP-0123456789AB");
  assert.equal(howdiRoleApplicationReference({ application: { id: "internal-row-8" }, id: "internal-row-8" }), null);
});

test("nextAction destination is used only for a known role/action destination pair", () => {
  const valid = normalizeHowdiRoleStatusPayload({ status: "success", roles: [{ code: "WORKER", status: "NEEDS_INFORMATION", application: {
    role: "WORKER", status: "needs_information", resubmissionEligible: true, nextAction: { code: "provide_corrections", destination: { area: "works", view: "become" } },
  } }] });
  assert.deepEqual(howdiVerifiedNextAction(valid.byCode.WORKER.application), { code: "provide_corrections", destination: { area: "works", view: "become" } });
  const forged = normalizeHowdiRoleStatusPayload({ status: "success", roles: [{ code: "WORKER", status: "NEEDS_INFORMATION", application: {
    role: "WORKER", status: "needs_information", nextAction: { code: "open_workspace", destination: { area: "admin", view: "users" } },
  } }] });
  assert.equal(howdiVerifiedNextAction(forged.byCode.WORKER.application), null);
});

test("application approval or Rider approval does not create an active workspace grant", () => {
  const state = normalizeHowdiRoleStatusPayload({
    status: "success",
    roles: [{ code: "VENDOR", status: "APPROVED", application: { role: "VENDOR", status: "approved", approved: true, activated: false, nextAction: { code: "complete_verification", destination: { area: "shop", view: "vendor" } } } }],
    applications: [{ role: "RIDER", status: "approved", approved: true, activated: false }],
  });
  assert.notEqual(classifyHowdiRole(state.byCode.VENDOR), "active");
  assert.equal(state.byCode.VENDOR.activeGrant, false);
  const riderApplication = state.applications.find((application) => application.role === "RIDER");
  assert.equal(riderApplication.activated, false);
  assert.equal(classifyHowdiApplication(riderApplication), "approved-pending-activation");
});
