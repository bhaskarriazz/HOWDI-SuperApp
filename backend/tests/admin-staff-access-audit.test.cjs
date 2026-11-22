"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { classify } = require("../admin-route-policy.cjs");
const { CATALOG } = require("../admin-authz.cjs");
const { ACCESS_ACTIONS, projectStaffAccessAuditRows, createStaffAccessAuditHandler } = require("../admin-staff-access-audit.cjs");

test("staff access projection allowlists fields and hides internal IDs and raw metadata", () => {
  const projected = projectStaffAccessAuditRows([{
    id: 81, at: "2026-11-22T09:00:00.000Z", action: "GRANT_ADDED", actor_staff_code: "STF-ACTOR", target_staff_code: "STF-TARGET",
    actor_staff_id: 9, target_staff_id: 10, ip_address: "192.0.2.5", session_id: "session-secret",
    metadata: { action: "staff.invite", organization_id: 73, email: "private@example.test", token: "must-not-appear" },
  }, {
    id: 82, at: new Date("2026-11-22T09:01:00.000Z"), action: "UNRELATED", metadata: { private: "x" },
  }], new Set(["staff.invite"]));
  assert.deepEqual(projected, [{ action: "GRANT_ADDED", occurred_at: "2026-11-22T09:00:00.000Z", actor_staff_code: "STF-ACTOR", target_staff_code: "STF-TARGET", permission: "staff.invite", scope: "organisation" }]);
  const wire = JSON.stringify(projected);
  for (const secret of ["session-secret", "192.0.2.5", "private@example.test", "must-not-appear", "organization_id", "73", "actor_staff_id", "target_staff_id"]) assert.equal(wire.includes(secret), false);
  assert.deepEqual(ACCESS_ACTIONS.includes("GRANT_ADDED"), true);
  assert.equal(projectStaffAccessAuditRows(Array.from({ length: 105 }, (_, id) => ({ action: "STAFF_INVITED", at: "2026-11-22T00:00:00Z", actor_staff_code: `STF-${id}` }))).length, 100);
});

test("staff access audit requires an individual session and both global read grants before querying", async () => {
  let connects = 0;
  const sent = [];
  const handler = createStaffAccessAuditHandler({
    pool: { connect: async () => { connects++; throw new Error("must not connect"); } },
    sendJSON: (_res, status, body) => sent.push({ status, body }),
    need: async (_req, _res, _session, action) => {
      if (action === "audit.read") { sent.push({ status: 403, body: { code: "FORBIDDEN" } }); return false; }
      return true;
    },
    auditRequired: async () => {}, catalogActions: new Set(Object.keys(CATALOG)),
  });
  await handler({ method: "GET", url: "/api/admin/staff/access-audit" }, {}, { auth_method: "shared", staff_id: 4 }, "/api/admin/staff/access-audit");
  assert.equal(sent.at(-1).status, 401);
  await handler({ method: "GET", url: "/api/admin/staff/access-audit" }, {}, { auth_method: "staff", staff_id: 4 }, "/api/admin/staff/access-audit");
  assert.deepEqual(sent.at(-1), { status: 403, body: { code: "FORBIDDEN" } });
  assert.equal(connects, 0);
});

test("staff access audit writes a required read event and returns only bounded projected history", async () => {
  const calls = [];
  const responseHeaders = {};
  const resultBody = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql: String(sql), params });
      if (/SELECT a\.at/.test(String(sql))) return { rows: [
        { at: "2026-11-22T09:00:00.000Z", action: "STAFF_INVITED", metadata: { role: "support", explicit_grants: [{ email: "private@example.test" }] }, actor_staff_code: "STF-01", target_staff_code: "STF-02", id: 55 },
      ] };
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ release: true }); },
  };
  const handler = createStaffAccessAuditHandler({
    pool: { connect: async () => client },
    sendJSON: (_res, status, body) => resultBody.push({ status, body }),
    need: async (_req, _res, _session, action, org) => { assert.equal(org, null); calls.push({ permission: action }); return true; },
    auditRequired: async (tx, _req, _session, action, _target, metadata) => { calls.push({ auditAction: action, metadata }); await tx.query("INSERT staff read audit"); },
    catalogActions: new Set(Object.keys(CATALOG)),
  });
  const handled = await handler({ method: "GET", url: "/api/admin/staff/access-audit?days=45" }, { setHeader: (name, value) => { responseHeaders[name] = value; } }, { auth_method: "staff", staff_id: 4 }, "/api/admin/staff/access-audit");
  assert.equal(handled, true);
  assert.equal(responseHeaders["Cache-Control"], "no-store");
  assert.deepEqual(calls.filter((x) => x.permission).map((x) => x.permission), ["staff.read", "audit.read"]);
  assert.deepEqual(calls.find((x) => x.auditAction), { auditAction: "STAFF_ACCESS_AUDIT_READ", metadata: { days: 45 } });
  const select = calls.find((x) => /SELECT a\.at/.test(x.sql));
  assert.deepEqual(select.params, [45, ACCESS_ACTIONS]);
  assert.match(select.sql, /LIMIT 100/);
  assert.match(select.sql, /ORDER BY a\.at DESC,a\.id DESC/);
  const wire = JSON.stringify(resultBody);
  for (const secret of ["private@example.test", "explicit_grants", "session_id", "ip_address", "target_staff_id", "55"]) assert.equal(wire.includes(secret), false);
  assert.equal(resultBody[0].status, 200);
  assert.equal(resultBody[0].body.events[0].role, "support");
  assert.equal(calls.some((x) => x.sql === "COMMIT"), true);
  assert.equal(calls.some((x) => x.release), true);
});

test("invalid time windows, write verbs and ledger failures fail closed", async () => {
  const sent = [];
  let connects = 0;
  const handler = createStaffAccessAuditHandler({
    pool: { connect: async () => { connects++; return { query: async (sql) => { if (sql === "COMMIT") throw new Error("commit failed"); return { rows: [] }; }, release() {} }; } },
    sendJSON: (_res, status, body) => sent.push({ status, body }),
    need: async () => true,
    auditRequired: async () => {},
    catalogActions: new Set(Object.keys(CATALOG)),
  });
  const staff = { auth_method: "staff", staff_id: 2 };
  await handler({ method: "GET", url: "/api/admin/staff/access-audit?days=365" }, {}, staff, "/api/admin/staff/access-audit");
  assert.equal(sent.at(-1).status, 400);
  assert.equal(connects, 0);
  await handler({ method: "POST", url: "/api/admin/staff/access-audit" }, {}, staff, "/api/admin/staff/access-audit");
  assert.equal(sent.at(-1).status, 405);
  await handler({ method: "GET", url: "/api/admin/staff/access-audit" }, {}, staff, "/api/admin/staff/access-audit");
  assert.equal(sent.at(-1).status, 503);
  assert.equal(sent.at(-1).body.code, "STAFF_ACCESS_AUDIT_UNAVAILABLE");
  assert.equal(sent.at(-1).body.message.includes("commit failed"), false);
});

test("route is classified as staff self-service and the real staff handler dispatches the audit route", () => {
  assert.deepEqual(classify("GET", "/api/admin/staff/access-audit"), { kind: "self", read: true });
  const staffSource = fs.readFileSync(require.resolve("../admin-staff.cjs"), "utf8");
  assert.match(staffSource, /createStaffAccessAuditHandler/);
  assert.match(staffSource, /if \(await staffAccessAudit\(req, res, session, pathname\)\) return true/);
});
