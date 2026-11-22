"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PATH, PREFLIGHT_SQL, projectException, createAdminFinanceExceptionsRead } = require("../admin-finance-exceptions-read.cjs");
const { classify } = require("../admin-route-policy.cjs");

const staff = { auth_method: "staff", staff_id: 17, mfa_verified_at: "2026-11-22T00:00:00Z" };
const ready = { relations_exist: true, columns_exist: true, select_allowed: true, role_restricted: true, schema_create_denied: true, runtime_not_owner: true };
const maliciousRow = { run_number: "REC-2026-11-22", program_key: "WORKER_SERVICES", issue_type: "LEDGER_MISMATCH", severity: "CRITICAL", status: "OPEN",
  created_at: "2026-11-22T00:00:00Z", updated_at: "2026-11-22T00:00:00Z", id: 12345678, run_id: 1, entity_reference: "acct-abcdefabcdefabcdefabcdef", detail: { email: "private@example.test" },
  expected_amount: "99.00", actual_amount: "0.00", resolution_note: "private", assigned_to: "founder@example.test" };

function setup({ gate = ready, allowed = true, auditFails = false, env = { MONEY_DISABLED: "true" }, rows = [maliciousRow] } = {}) {
  const calls = [];
  const audits = [];
  const pool = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    if (String(sql) === PREFLIGHT_SQL) return { rows: [gate] };
    return { rows };
  } };
  const api = createAdminFinanceExceptionsRead({ pool,
    authz: { can: async (session, action, scope) => ({ allowed: allowed && session === staff && action === "finance.read" && scope.organizationId === null }) },
    sendJSON: (res, status, body) => { res.result = { status, body }; },
    audit: async (...args) => { audits.push(args); if (auditFails) throw new Error("audit unavailable"); }, env });
  return { api, calls, audits };
}

test("GET exception review is platform finance.read; writes remain under the money policy", () => {
  assert.deepEqual(classify("GET", PATH), { kind: "action", action: "finance.read", staffOnly: true, platformOnly: true, family: String(/^\/api\/admin\/hpay\/reconciliation\/exceptions$/) });
  assert.equal(classify("POST", PATH).kind, "money");
  assert.equal(classify("PATCH", PATH).kind, "money");
});

test("DTO exposes only run/category/status/time and omits internal, amount and entity details", () => {
  const projected = projectException(maliciousRow, 0);
  assert.deepEqual(projected, { row: 1, run: "REC-2026-11-22", program: "WORKER_SERVICES", issue_type: "LEDGER_MISMATCH", severity: "CRITICAL", status: "OPEN",
    created_at: maliciousRow.created_at, updated_at: maliciousRow.updated_at });
  const json = JSON.stringify(projected);
  for (const secret of ["entity_reference", "acct-", "detail", "private@example", "expected_amount", "99.00", "resolution_note", "assigned_to", "12345678"]) assert.ok(!json.includes(secret));
  assert.equal(projectException({ ...maliciousRow, issue_type: "private@example.test", severity: "SECRET", status: "UNKNOWN" }).issue_type, "OTHER");
});

test("unauthorized, shared, non-MFA or money-enabled requests fail before data reads", async () => {
  const h = setup();
  for (const session of [null, { ...staff, auth_method: "shared" }, { ...staff, mfa_verified_at: null }]) {
    const res = {};
    await h.api.list({ method: "GET", adminSession: session, query: {} }, res);
    assert.equal(res.result.status, 403);
  }
  const denied = setup({ allowed: false });
  const deniedRes = {};
  await denied.api.list({ method: "GET", adminSession: staff, query: {} }, deniedRes);
  assert.equal(deniedRes.result.status, 403);
  assert.equal(denied.calls.length, 0);
  const moneyOn = setup({ env: { MONEY_DISABLED: "false" } });
  const moneyRes = {};
  await moneyOn.api.list({ method: "GET", adminSession: staff, query: {} }, moneyRes);
  assert.equal(moneyRes.result.status, 503);
  assert.equal(moneyOn.calls.length, 0);
});

test("filters are bounded and method is read-only", async () => {
  const h = setup();
  for (const query of [{ days: "0" }, { days: "91" }, { limit: "51" }, { status: "UNKNOWN" }]) {
    const res = {};
    await h.api.list({ method: "GET", adminSession: staff, query }, res);
    assert.equal(res.result.status, 400);
  }
  const res = {};
  await h.api.list({ method: "POST", adminSession: staff, query: {} }, res);
  assert.equal(res.result.status, 405);
  assert.equal(h.calls.length, 0);
});

test("unsafe role/storage fails closed, audit is required, and SQL selects only approved columns", async () => {
  for (const gate of [{ ...ready, relations_exist: false }, { ...ready, runtime_not_owner: false }, { ...ready, schema_create_denied: false }]) {
    const h = setup({ gate });
    const res = {};
    await h.api.list({ method: "GET", adminSession: staff, query: {} }, res);
    assert.equal(res.result.status, 503);
    assert.equal(h.calls.length, 1);
  }
  const auditFailure = setup({ auditFails: true });
  const auditRes = {};
  await auditFailure.api.list({ method: "GET", adminSession: staff, query: {} }, auditRes);
  assert.equal(auditRes.result.status, 503);
  assert.equal(auditFailure.calls.length, 1);
  assert.equal(auditFailure.audits[0][2], "ADMIN_FINANCE_RECONCILIATION_EXCEPTIONS_VIEW");

  const h = setup();
  const res = {};
  await h.api.list({ method: "GET", adminSession: staff, query: { days: "14", status: "OPEN", limit: "20" } }, res);
  assert.equal(res.result.status, 200);
  assert.equal(res.result.body.exceptions.length, 1);
  assert.equal(res.result.body.amounts_available, false);
  assert.equal(res.result.body.lifecycle, "READ_ONLY_REVIEW");
  assert.deepEqual(h.calls[1].values, [14, "OPEN", 20]);
  assert.match(h.calls[1].sql, /SELECT r\.run_number,i\.program_key,i\.issue_type,i\.severity,i\.status,i\.created_at,i\.updated_at/);
  assert.doesNotMatch(h.calls[1].sql, /SELECT\s+\*|entity_reference|expected_amount|actual_amount|detail|resolution_note|assigned_to|\bINSERT\b|\bUPDATE\b|\bDELETE\b/i);
});

test("only GET is registered", () => {
  const h = setup();
  const routes = [];
  h.api.register({ get: (...args) => routes.push(["GET", ...args]), post: (...args) => routes.push(["POST", ...args]) });
  assert.equal(routes.length, 1);
  assert.equal(routes[0][0], "GET");
  assert.equal(routes[0][1], PATH);
});
