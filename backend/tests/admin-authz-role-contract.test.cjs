"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createAdminAuthz } = require("../admin-authz.cjs");

test("shared identities can never exercise grants through the grant checker", async () => {
  let queries = 0;
  const authz = createAdminAuthz({ pool: { query: async () => { queries++; throw new Error("must not query staff grants"); } }, env: {} });
  const result = await authz.can({ auth_method: "shared" }, "staff.invite", { organizationId: null });
  assert.deepEqual(result, { allowed: false, reason: "SHARED_IDENTITY_NOT_AUTHORISED" });
  assert.equal(queries, 0);
});

test("organization_id NULL is the platform-global grant scope", async () => {
  const grantRows = [{ organization_id: null }];
  const authz = createAdminAuthz({
    pool: { query: async (_sql, [_staffId, _action, scope]) => ({ rows: grantRows.filter((g) => g.organization_id == null || g.organization_id === scope) }) },
    getOrgPool: () => ({ query: async () => ({ rows: [{ status: "active" }] }) }),
    env: {},
  });
  const platform = await authz.can({ auth_method: "staff", staff_id: 14 }, "verification.review", { organizationId: null });
  assert.deepEqual(platform, { allowed: true, reason: "GLOBAL_GRANT" });
  grantRows.splice(0, 1, { organization_id: 23 });
  const orgOnlyAtPlatform = await authz.can({ auth_method: "staff", staff_id: 14 }, "verification.review", { organizationId: null });
  assert.deepEqual(orgOnlyAtPlatform, { allowed: false, reason: "NO_GRANT" });
  const scoped = await authz.can({ auth_method: "staff", staff_id: 14 }, "verification.review", { organizationId: 23 });
  assert.deepEqual(scoped, { allowed: true, reason: "ORG_GRANT" });
});
