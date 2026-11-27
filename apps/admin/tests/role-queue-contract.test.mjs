import test from "node:test";
import assert from "node:assert/strict";
import {
  ROLE_APPLICATION_ROLES,
  ROLE_APPLICATION_STATES,
  buildRoleQueuePath,
  expectedApplicationStatus,
  filterRoleApplications,
  validDecisionReason,
} from "../src/screens/role-queue.mjs";

test("queue filters use only the statuses and roles exposed by the current API", () => {
  assert.deepEqual(ROLE_APPLICATION_STATES.map(({ id }) => id), ["submitted", "info_requested", "approved", "rejected"]);
  assert.deepEqual(ROLE_APPLICATION_ROLES.map(({ id }) => id), ["teacher", "institute", "startup"]);
  assert.equal(buildRoleQueuePath({ status: "submitted", role: "teacher" }), "/api/admin/v8/roles/applications?status=submitted&role=teacher");
  assert.equal(buildRoleQueuePath({ status: "assigned", role: "worker" }), "/api/admin/v8/roles/applications?status=submitted");
});

test("search is limited to loaded, public applicant fields and sorting is stable by submission time", () => {
  const items = [
    { public_key: "RAP-BBBBBBBBBBBB", role: "teacher", label: "Teacher", submitted_at: "2026-11-27T10:00:00Z", applicant: { display_name: "Asha Rao" } },
    { public_key: "RAP-AAAAAAAAAAAA", role: "institute", label: "Institute / College", submitted_at: "2026-11-26T10:00:00Z", applicant: { legal_name: "North College" } },
  ];
  assert.deepEqual(filterRoleApplications(items, { query: "asha", sort: "oldest" }).map(({ public_key }) => public_key), ["RAP-BBBBBBBBBBBB"]);
  assert.deepEqual(filterRoleApplications(items, { role: "institute", sort: "oldest" }).map(({ public_key }) => public_key), ["RAP-AAAAAAAAAAAA"]);
  assert.deepEqual(filterRoleApplications(items, { sort: "oldest" }).map(({ public_key }) => public_key), ["RAP-AAAAAAAAAAAA", "RAP-BBBBBBBBBBBB"]);
  assert.deepEqual(filterRoleApplications(items, { sort: "newest" }).map(({ public_key }) => public_key), ["RAP-BBBBBBBBBBBB", "RAP-AAAAAAAAAAAA"]);
  assert.deepEqual(filterRoleApplications([{ public_key: "RAP-CCCCCCCCCCCC" }, null], {}).map(({ public_key }) => public_key), ["RAP-CCCCCCCCCCCC"]);
});

test("decisions require confirmation at the UI and preserve the backend's free-text reason contract", () => {
  assert.equal(validDecisionReason("approve", ""), true);
  assert.equal(validDecisionReason("reject", "no"), false);
  assert.equal(validDecisionReason("reject", "missing proof"), true);
  assert.equal(validDecisionReason("request_info", "  fix  "), false);
  assert.equal(validDecisionReason("request_info", "Please update the proof"), true);
  assert.equal(expectedApplicationStatus("approve"), "approved");
  assert.equal(expectedApplicationStatus("reject"), "rejected");
  assert.equal(expectedApplicationStatus("request_info"), "info_requested");
  assert.equal(expectedApplicationStatus("suspend"), null);
});
