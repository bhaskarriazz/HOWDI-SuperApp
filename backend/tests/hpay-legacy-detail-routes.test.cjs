"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHpayLegacyDetailRoutes, RETIRED_ROUTES } = require("../hpay-legacy-detail-routes.cjs");

function harness() {
  const calls = { responses: [], headers: {} };
  return {
    calls,
    routes: createHpayLegacyDetailRoutes({
      sendJSON: (res, status, body) => calls.responses.push({ status, body }),
    }),
    res: { setHeader: (key, value) => { calls.headers[key] = value; } },
  };
}

test("unused record-level HPay detail endpoints are retired without database access", async () => {
  const h = harness();
  for (const pathname of RETIRED_ROUTES) {
    for (const suffix of ["", "/"]) {
      const url = new URL(`http://localhost${pathname}${suffix}?q=private`);
      assert.equal(await h.routes.handle({ method: "GET", url: `${url.pathname}${url.search}` }, h.res, url), true);
      const response = h.calls.responses.at(-1);
      assert.equal(response.status, 410);
      assert.equal(response.body.code, "HPAY_DETAIL_API_RETIRED");
      assert.equal(JSON.stringify(response.body).includes("private"), false);
    }
  }
  assert.equal(h.calls.headers["Cache-Control"], "no-store");
  assert.equal(h.calls.responses.length, RETIRED_ROUTES.length * 2);
});

test("route retirement is method/path exact and leaves aggregate oversight available", async () => {
  const h = harness();
  assert.equal(await h.routes.handle({ method: "POST", url: RETIRED_ROUTES[0] }, h.res), false);
  assert.equal(await h.routes.handle({ method: "GET", url: `${RETIRED_ROUTES[0]}/extra` }, h.res), false);
  assert.equal(await h.routes.handle({ method: "GET", url: "/api/admin/hpay/oversight" }, h.res), false);
  assert.equal(h.calls.responses.length, 0);
});

test("server applies the Admin session gate before retiring legacy detail and has no legacy PII projections", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  const authGate = source.indexOf("securityBatch1.isAdminApiPath(pathname)");
  const retiredRouteDispatch = source.indexOf("hpayLegacyDetailInst.handle(req, res, url)");
  assert.ok(authGate >= 0 && retiredRouteDispatch > authGate, "legacy route must remain behind the shared Admin session/RBAC gate");
  assert.equal(source.includes("SELECT t.*, sa.hpay_id AS sender_hpay_id"), false);
  assert.equal(source.includes("u.howdi_id AS requester_howdi_id"), false);
  assert.equal(source.includes("SELECT a.*, u.full_name, u.email, u.phone, u.howdi_id"), false);
  assert.equal(source.includes("risk_events:result.rows"), false);
});
