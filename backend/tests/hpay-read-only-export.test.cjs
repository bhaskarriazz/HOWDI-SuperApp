"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PATH, csvCell, safeLabel, buildAggregateCsv, createHpayReadOnlyExport } = require("../hpay-read-only-export.cjs");
const { classify } = require("../admin-route-policy.cjs");

const staff = { auth_method: "staff", staff_id: 19, mfa_verified_at: "2026-11-22T00:00:00Z" };
const overview = {
  close: { status: "CLOSED", total: 123.45 },
  programTotals: [{ program: "Vendor Commerce", net: 92.1 }],
  operationalRecords: {
    ledger: { available: true, byStatus: [{ eventType: "TIP", status: "POSTED", currency: "INR", records: 2, amount: 20 }] },
    refunds: { available: true, byStatus: [{ status: "PENDING", currency: "INR", records: 1, amount: 5 }] },
    paymentIntents: { available: false, byStatus: [] },
  },
};
function res() {
  return { headers: {}, body: null, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, end(body) { this.body = body; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
}
function make({ env = { MONEY_DISABLED: "true" }, decision = { allowed: true }, audit, getOverview = async () => overview } = {}) {
  const audits = [];
  const api = createHpayReadOnlyExport({ pool: { query: async () => { throw new Error("export must use aggregate overview only"); } },
    authz: { can: async (session, action, scope) => session === staff && action === "finance.read" && scope.organizationId === null ? decision : { allowed: false } },
    audit: audit || (async (...args) => audits.push(args)), sendJSON: (response, status, body) => { response.statusCode = status; response.body = body; }, getOverview, env });
  return { api, audits };
}

test("aggregate CSV contains only allowlisted summary fields and neutralizes spreadsheet formulas", () => {
  const csv = buildAggregateCsv(overview);
  assert.match(csv, /^"section","category","status","currency","count","amount"\r\n/);
  assert.match(csv, /"LEDGER","TIP","POSTED","INR","2","20"/);
  for (const secret of ["request_id", "user_id", "account", "payment_reference", "customer", "private-id"]) assert.ok(!csv.toLowerCase().includes(secret));
  assert.equal(safeLabel("=HYPERLINK(x)"), "OTHER");
  assert.equal(csvCell("=HYPERLINK(\"https://evil\")"), "\"'=HYPERLINK(\"\"https://evil\"\")\"");
});

test("export route has a native staff, platform finance-read policy", () => {
  const result = classify("GET", PATH);
  assert.deepEqual({ kind: result.kind, action: result.action, staffOnly: result.staffOnly, platformOnly: result.platformOnly },
    { kind: "action", action: "finance.read", staffOnly: true, platformOnly: true });
});

test("non-GET, disabled-money, missing staff/MFA and denied permission all fail closed", async () => {
  const h = make();
  const wrongMethod = res();
  await h.api.handle({ method: "POST", url: PATH, adminSession: staff }, wrongMethod);
  assert.equal(wrongMethod.statusCode, 405);
  const off = make({ env: { MONEY_DISABLED: "false" } });
  const offRes = res();
  await off.api.handle({ method: "GET", url: PATH, adminSession: staff }, offRes);
  assert.equal(offRes.statusCode, 503);
  assert.equal(offRes.body.code, "FINANCE_EXPORT_DISABLED");
  const missing = res();
  await h.api.handle({ method: "GET", url: PATH, adminSession: { ...staff, mfa_verified_at: null } }, missing);
  assert.equal(missing.statusCode, 403);
  const denied = make({ decision: { allowed: false } });
  const deniedRes = res();
  await denied.api.handle({ method: "GET", url: PATH, adminSession: staff }, deniedRes);
  assert.equal(deniedRes.statusCode, 403);
  assert.equal(denied.audits.length, 0);
});

test("export requires both attempt and completion audit before returning the CSV", async () => {
  const h = make();
  const response = res();
  await h.api.handle({ method: "GET", url: PATH, adminSession: staff }, response);
  assert.equal(response.statusCode, 200);
  assert.match(response.headers["content-type"], /^text\/csv/);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.match(response.headers["content-disposition"], /^attachment; filename="howdi-finance-aggregates-\d{4}-\d{2}-\d{2}\.csv"$/);
  assert.match(response.body, /"LEDGER","TIP","POSTED","INR","2","20"/);
  assert.equal(h.audits.length, 2);
  assert.equal(h.audits[0][2], "ADMIN_FINANCE_AGGREGATE_EXPORT_ATTEMPT");
  assert.equal(h.audits[1][2], "ADMIN_FINANCE_AGGREGATE_EXPORT_COMPLETE");
  assert.equal(h.audits[1][3].money_movement, false);
});

test("audit, overview and completion-audit failures never return an export", async () => {
  const attemptFailure = make({ audit: async () => { throw new Error("audit unavailable"); } });
  const first = res();
  await attemptFailure.api.handle({ method: "GET", url: PATH, adminSession: staff }, first);
  assert.equal(first.statusCode, 503);
  assert.equal(first.body.code, "FINANCE_EXPORT_UNAVAILABLE");

  let reads = 0;
  const overviewFailure = make({ getOverview: async () => { reads++; throw new Error("db unavailable"); } });
  const second = res();
  await overviewFailure.api.handle({ method: "GET", url: PATH, adminSession: staff }, second);
  assert.equal(second.statusCode, 503);
  assert.equal(reads, 1);

  let auditCalls = 0;
  const completionFailure = make({ audit: async () => { auditCalls++; if (auditCalls === 2) throw new Error("completion audit unavailable"); } });
  const third = res();
  await completionFailure.api.handle({ method: "GET", url: PATH, adminSession: staff }, third);
  assert.equal(third.statusCode, 503);
  assert.equal(third.body.code, "FINANCE_EXPORT_UNAVAILABLE");
  assert.equal(auditCalls, 2);
});

test("only the exact export route is registered", async () => {
  const h = make();
  const routes = [];
  h.api.register({ get: (...args) => routes.push(args) });
  assert.equal(routes.length, 1);
  assert.equal(routes[0][0], PATH);
  const response = res();
  assert.equal(await h.api.handle({ method: "GET", url: `${PATH}/other`, adminSession: staff }, response), false);
});
