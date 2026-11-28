import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmedRoleDecision,
  pageRoleApplications,
  parseRoleApplicationQueue,
  roleQueuePath,
} from "../src/role-review-contract.mjs";

const application = (index, name = `Applicant ${index}`) => ({
  public_key: `RAP-${String(index).padStart(12, "0")}`,
  role: "teacher",
  label: "Teacher",
  status: "submitted",
  submitted_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  applicant: { display_name: name },
  fields: { skill: `Skill ${index}` },
});

test("queue path uses only the documented status and role query parameters", () => {
  assert.equal(roleQueuePath({ status: "submitted", role: "all" }), "/api/admin/v8/roles/applications?status=submitted");
  assert.equal(roleQueuePath({ status: "info_requested", role: "teacher" }), "/api/admin/v8/roles/applications?status=info_requested&role=teacher");
  assert.throws(() => roleQueuePath({ status: "suspended" }), /Unsupported/);
  assert.throws(() => roleQueuePath({ role: "teacher/../users" }), /Invalid/);
});

test("queue accepts backend-issued RAP references and rejects missing or malformed references", () => {
  assert.deepEqual(parseRoleApplicationQueue({ items: [application(1)] }), [application(1)]);
  assert.throws(() => parseRoleApplicationQueue({ applications: [application(1)] }), /invalid/);
  assert.throws(() => parseRoleApplicationQueue({ items: [{ ...application(1), public_key: "17" }] }), /public reference/);
});

test("search, sorting and page controls operate on the returned queue snapshot", () => {
  const rows = Array.from({ length: 23 }, (_, index) => application(index + 1));
  const searched = pageRoleApplications(rows, { query: "Skill 19", pageSize: 10 });
  assert.equal(searched.total, 1);
  assert.equal(searched.items[0].public_key, application(19).public_key);

  const oldest = pageRoleApplications(rows, { sort: "oldest", page: 3, pageSize: 10 });
  assert.equal(oldest.total, 23);
  assert.equal(oldest.pageCount, 3);
  assert.deepEqual(oldest.items.map((item) => item.public_key), rows.slice(20).map((item) => item.public_key));
  const newest = pageRoleApplications(rows, { sort: "newest", page: 1, pageSize: 10 });
  assert.equal(newest.items[0].public_key, rows.at(-1).public_key);
});

test("decision is accepted only when response matches public reference, state, and server audit history", () => {
  const reference = application(3).public_key;
  for (const [decision, status] of [["approve", "approved"], ["reject", "rejected"], ["request_info", "info_requested"]]) {
    const response = { application: { ...application(3), status, history: [{ actor: "admin · reviewer", action: status }] } };
    assert.equal(confirmedRoleDecision(response, reference, decision).status, status);
    assert.equal(confirmedRoleDecision(response, application(4).public_key, decision), null);
    assert.equal(confirmedRoleDecision({ application: { ...response.application, status: "submitted" } }, reference, decision), null);
    assert.equal(confirmedRoleDecision({ application: { ...response.application, history: [] } }, reference, decision), null);
    assert.equal(confirmedRoleDecision({ application: { ...response.application, history: [{ actor: "applicant", action: status }] } }, reference, decision), null);
  }
});
