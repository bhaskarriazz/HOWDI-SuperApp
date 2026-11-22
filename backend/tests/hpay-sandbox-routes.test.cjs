"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ROUTE, createHpaySandboxRoutes } = require("../hpay-sandbox-routes.cjs");

function harness({ env = { MONEY_DISABLED: "true" }, audit } = {}) {
  const calls = { bodyReads: 0, audits: [], responses: [] };
  const routes = createHpaySandboxRoutes({
    env,
    getBody: async () => { calls.bodyReads++; return calls.body; },
    audit: audit || (async (...args) => calls.audits.push(args)),
    sendJSON: (res, status, body) => calls.responses.push({ status, body }),
  });
  return { calls, routes, req: { method: "POST", url: ROUTE, adminSession: { id: "synthetic-staff" } }, res: { setHeader() {} } };
}

test("sandbox route is exact-path, method checked, and money flag checked before reading body", async () => {
  const h = harness();
  assert.equal(await h.routes.handle({ method: "GET", url: ROUTE }, h.res, new URL(`http://local${ROUTE}`)), true);
  assert.equal(h.calls.responses[0].status, 405);
  assert.equal(h.calls.bodyReads, 0);
  const off = harness({ env: { MONEY_DISABLED: "false" } });
  assert.equal(await off.routes.handle(off.req, off.res, new URL(`http://local${ROUTE}`)), true);
  assert.equal(off.calls.responses[0].body.code, "FINANCE_SANDBOX_DISABLED");
  assert.equal(off.calls.bodyReads, 0);
  assert.equal(await h.routes.handle({ method: "POST", url: `${ROUTE}/extra` }, h.res, new URL(`http://local${ROUTE}/extra`)), false);
});

test("sandbox rejects client data and records no audit for invalid requests", async () => {
  const h = harness();
  h.calls.body = { scenario_id: "DUPLICATE_WEBHOOK", account_id: "customer-data" };
  assert.equal(await h.routes.handle(h.req, h.res, new URL(`http://local${ROUTE}`)), true);
  assert.equal(h.calls.responses[0].body.code, "INVALID_SANDBOX_INPUT");
  assert.equal(h.calls.audits.length, 0);
  const badJson = harness();
  badJson.routes = createHpaySandboxRoutes({
    env: { MONEY_DISABLED: "true" }, getBody: async () => { throw new Error("bad json"); },
    audit: async () => { throw new Error("must not reach audit"); },
    sendJSON: (res, status, body) => badJson.calls.responses.push({ status, body }),
  });
  await badJson.routes.handle(badJson.req, badJson.res, new URL(`http://local${ROUTE}`));
  assert.equal(badJson.calls.responses[0].body.code, "BAD_BODY");
});

test("sandbox responds only after a privacy-safe required audit succeeds", async () => {
  const h = harness();
  h.calls.body = { scenario_id: "DUPLICATE_WEBHOOK" };
  assert.equal(await h.routes.handle(h.req, h.res, new URL(`http://local${ROUTE}`)), true);
  assert.equal(h.calls.responses[0].status, 200);
  assert.equal(h.calls.responses[0].body.controls.financialRecordsPersisted, false);
  assert.equal(h.calls.responses[0].body.simulation.providerCalls, 0);
  assert.equal(h.calls.audits.length, 1);
  assert.deepEqual(h.calls.audits[0][3], {
    scenario_id: "DUPLICATE_WEBHOOK", evidence_type: "EPHEMERAL_SYNTHETIC_SANDBOX",
    financial_movement: false, provider_calls: 0, result: "PASS",
  });
  const auditFailure = harness({ audit: async () => { throw new Error("audit unavailable"); } });
  auditFailure.calls.body = { scenario_id: "LEDGER_TOTAL_MISMATCH" };
  await auditFailure.routes.handle(auditFailure.req, auditFailure.res, new URL(`http://local${ROUTE}`));
  assert.equal(auditFailure.calls.responses[0].status, 503);
  assert.equal(auditFailure.calls.responses[0].body.code, "FINANCE_SANDBOX_AUDIT_UNAVAILABLE");
});
