"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const recovery = require("../scripts/founder-recovery.cjs");

function mockPool(handler) {
  const calls = [];
  return {
    calls,
    query: async (sql, values) => { calls.push({ sql: String(sql), values }); return handler(String(sql), values); },
    connect: async () => ({
      query: async (sql, values) => { calls.push({ sql: String(sql), values }); return handler(String(sql), values); },
      release() {},
    }),
  };
}

test("lock duration rejects unsafe and malformed overrides", () => {
  const file = path.resolve(__dirname, "../scripts/founder-recovery.cjs");
  for (const value of ["0", "-1", "NaN", "Infinity"]) {
    const child = spawnSync(process.execPath, ["-e", `require(${JSON.stringify(file)})`], {
      env: { ...process.env, HOWDI_FOUNDER_RECOVERY_LOCK_HOURS: value }, encoding: "utf8",
    });
    assert.notEqual(child.status, 0, `${value} must fail closed`);
    assert.match(child.stderr, /must be at least 24/);
  }
  assert.equal(recovery.LOCK_HOURS >= 24, true);
});

test("inspect is a read-only, sanitized snapshot and does not run schema DDL", async () => {
  const row = {
    id: 3, kind: "reissue_invite", status: "pending",
    requested_at: "2026-11-14T06:03:41.105Z", executes_after: "2026-11-15T04:33:41.105Z",
    lock_expired: false, role: "founder", staff_status: "invited", email_on_record: true,
    other_active_founders: 0, session_after_request: false,
    request_audit_count: 1, execution_audit_count: 0,
  };
  const pool = mockPool((sql) => {
    if (/^BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY$/i.test(sql.trim())) return { rows: [], rowCount: 0 };
    if (/^SELECT r\.id/i.test(sql.trim())) return { rows: [row], rowCount: 1 };
    if (/^COMMIT$/i.test(sql.trim())) return { rows: [], rowCount: 0 };
    throw new Error(`unexpected SQL in inspect: ${sql}`);
  });
  const result = await recovery.inspect(pool, { id: 3 });
  assert.equal(result.ok, true);
  assert.equal(result.preliminary_eligible, false);
  assert.equal(result.request.id, 3);
  assert.equal(result.request.email_on_record, true);
  assert.equal("email" in result.request, false);
  assert.equal("staff_code" in result.request, false);
  assert.equal(pool.calls.some((c) => /^\s*(?:CREATE|UPDATE|INSERT|DELETE|ALTER|DROP)\b/im.test(c.sql)), false);
  assert.match(pool.calls[0].sql, /READ ONLY/);
});

test("TIME_LOCK uses PostgreSQL clock and makes no recovery mutation", async () => {
  const pool = mockPool((sql) => {
    if (/^BEGIN$/i.test(sql.trim())) return { rows: [], rowCount: 0 };
    if (/SELECT \* FROM howdi_staff_recovery_requests/i.test(sql)) return { rows: [{ id: 3, kind: "reissue_invite", status: "pending", executes_after: "future", staff_id: 9 }], rowCount: 1 };
    if (/clock_timestamp\(\)/i.test(sql)) return { rows: [{ locked: true }], rowCount: 1 };
    if (/^ROLLBACK$/i.test(sql.trim())) return { rows: [], rowCount: 0 };
    throw new Error(`unexpected SQL in locked execute: ${sql}`);
  });
  const result = await recovery.execute(pool, { id: 3, operator: "isolated-test" });
  assert.equal(result.code, "TIME_LOCK");
  assert.equal(pool.calls.some((c) => /^\s*(?:UPDATE|INSERT|CREATE|DELETE|ALTER|DROP)\b/im.test(c.sql)), false);
  assert.ok(pool.calls.some((c) => /clock_timestamp\(\)/i.test(c.sql)));
});

test("CLI fails closed for invitation reissue and emits no activation token", async () => {
  let token = "";
  const pool = mockPool((sql) => {
    if (/SELECT kind FROM howdi_staff_recovery_requests/i.test(sql)) return { rows: [{ kind: "reissue_invite" }], rowCount: 1 };
    throw new Error(`unexpected SQL: ${sql}`);
  });
  const code = await recovery.runCli(pool, ["execute", "--id", "3", "--operator", "test"], { log: (s) => { token += s; } });
  assert.equal(code, 1);
  assert.match(token, /SECURE_DELIVERY_UNAVAILABLE/);
  assert.doesNotMatch(token, /activation_token|inv-[0-9a-f]{48}/);
  assert.equal(pool.calls.some((c) => /^\s*(?:UPDATE|INSERT|CREATE|DELETE|ALTER|DROP)\b/im.test(c.sql)), false);
});
