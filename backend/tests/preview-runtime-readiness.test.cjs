"use strict";

const assert = require("node:assert/strict");
const { ADMIN_RUNTIME_COLUMNS, assertStaffMfaKeyReady, verifyPreparedAdminSchema } = require("../preview-runtime-readiness.cjs");
const { keyRing } = require("../admin-staff.cjs");

const rows = Object.entries(ADMIN_RUNTIME_COLUMNS).flatMap(([table_name, columns]) => columns.map((column_name) => ({ table_name, column_name })));
let capturedSql = "";
const readyPool = { async query(sql) { capturedSql = sql; return { rows }; } };

(async () => {
  const result = await verifyPreparedAdminSchema(readyPool);
  assert.equal(result.tables, Object.keys(ADMIN_RUNTIME_COLUMNS).length);
  assert.match(capturedSql, /^\s*SELECT/i);
  assert.doesNotMatch(capturedSql, /\b(CREATE|ALTER|DROP|GRANT|REVOKE)\b/i);

  let incomplete = false;
  try {
    await verifyPreparedAdminSchema({ async query() { return { rows: rows.filter((row) => !(row.table_name === "howdi_admin_sessions" && row.column_name === "mfa_verified_at")) }; } });
  } catch (error) {
    incomplete = error.code === "Q004_ADMIN_SCHEMA_NOT_READY" && error.missing.includes("howdi_admin_sessions.mfa_verified_at");
  }
  assert.equal(incomplete, true, "missing Admin columns must fail closed");
  assert.throws(() => assertStaffMfaKeyReady({ HOWDI_ADMIN_REQUIRE_STAFF: "1" }, keyRing), { code: "Q004_ADMIN_MFA_KEY_REQUIRED" });
  assert.throws(() => assertStaffMfaKeyReady({ HOWDI_ADMIN_REQUIRE_STAFF: "1", HOWDI_STAFF_SECRET_KEY: "bad" }, keyRing), { code: "Q004_ADMIN_MFA_KEY_REQUIRED" });
  assert.equal(assertStaffMfaKeyReady({ HOWDI_ADMIN_REQUIRE_STAFF: "1", HOWDI_STAFF_SECRET_KEY: "ab".repeat(32) }, keyRing).required, true);
  assert.equal(assertStaffMfaKeyReady({ HOWDI_ADMIN_REQUIRE_STAFF: "0" }, keyRing).required, false);
  console.log("PASS: prepared Admin schema read-only validation (complete and missing-column cases)");
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
