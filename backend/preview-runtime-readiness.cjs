"use strict";

// Read-only guards for a schema prepared by the approved database owner.
// Runtime startup must never repair missing objects with DDL.
const ADMIN_RUNTIME_COLUMNS = Object.freeze({
  howdi_staff: [
    "id", "staff_code", "email", "display_name", "role", "status", "password_hash",
    "invite_token_hash", "invite_expires_at", "mfa_secret_enc", "mfa_pending_enc",
    "mfa_enrolled_at", "mfa_last_step", "failed_attempts", "locked_until",
    "organization_id", "created_at", "updated_at",
  ],
  howdi_admin_sessions: [
    "id", "username", "token_hash", "ip_address", "user_agent", "is_active", "created_at",
    "last_seen_at", "expires_at", "revoked_at", "revoked_reason", "staff_id", "auth_method",
    "mfa_verified_at",
  ],
  howdi_admin_security_audit: [
    "id", "session_id", "username", "action", "method", "path", "ip_address", "metadata", "created_at", "staff_id",
  ],
  howdi_staff_pending: ["id", "token_hash", "staff_id", "step", "tries", "expires_at", "used", "created_at"],
  howdi_staff_audit: [
    "id", "at", "actor_staff_id", "actor_label", "session_id", "action", "target_staff_id",
    "organization_id", "ip_address", "metadata",
  ],
  howdi_staff_grants: [
    "id", "staff_id", "action", "organization_id", "granted_by_staff_id", "granted_by_shared",
    "granted_at", "revoked_at", "revoked_by_staff_id",
  ],
  howdi_staff_recovery_codes: ["id", "staff_id", "code_hash", "created_at", "used_at", "key_id"],
  howdi_break_glass_custodians: [
    "id", "staff_id", "designated_by", "designated_at", "expires_at", "revoked_at", "revoked_by",
  ],
  howdi_staff_recovery_requests: [
    "id", "staff_id", "kind", "status", "requested_at", "executes_after", "operator", "reason",
    "cancelled_by_staff_id", "cancelled_at", "executed_at",
  ],
  howdi_admin_approvals: [
    "id", "action", "organization_id", "payload", "payload_hash", "status", "maker_staff_id",
    "maker_session_id", "checker_staff_id", "checker_session_id", "decided_at", "decision_note", "expires_at", "created_at",
  ],
});

function assertStaffMfaKeyReady(env, keyRing) {
  if (String(env?.HOWDI_ADMIN_REQUIRE_STAFF || "") !== "1") return { required: false };
  if (typeof keyRing !== "function" || !keyRing(env)) {
    const error = new Error("Named-staff Admin startup requires valid MFA key material");
    error.code = "Q004_ADMIN_MFA_KEY_REQUIRED";
    throw error;
  }
  return { required: true };
}

async function verifyPreparedAdminSchema(pool) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("A database query interface is required");
  const relationNames = Object.keys(ADMIN_RUNTIME_COLUMNS);
  const result = await pool.query(
    `SELECT c.relname AS table_name, a.attname AS column_name
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
        AND a.attnum > 0 AND NOT a.attisdropped AND c.relname = ANY($1::text[])`,
    [relationNames],
  );
  const actual = new Map(relationNames.map((name) => [name, new Set()]));
  for (const row of result.rows || []) {
    if (actual.has(row.table_name)) actual.get(row.table_name).add(row.column_name);
  }
  const missing = [];
  for (const [table, columns] of Object.entries(ADMIN_RUNTIME_COLUMNS)) {
    for (const column of columns) if (!actual.get(table).has(column)) missing.push(`${table}.${column}`);
  }
  if (missing.length) {
    const error = new Error(`Prepared Admin schema is incomplete: ${missing.join(", ")}`);
    error.code = "Q004_ADMIN_SCHEMA_NOT_READY";
    error.missing = missing;
    throw error;
  }
  return { tables: relationNames.length, columns: Object.values(ADMIN_RUNTIME_COLUMNS).reduce((n, cols) => n + cols.length, 0) };
}

module.exports = { ADMIN_RUNTIME_COLUMNS, assertStaffMfaKeyReady, verifyPreparedAdminSchema };
