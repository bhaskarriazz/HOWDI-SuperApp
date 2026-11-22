"use strict";

const PATH = "/api/admin/hpay/reconciliation/exceptions";
const SEVERITIES = new Set(["CRITICAL", "WARNING", "INFO"]);
const STATUSES = new Set(["OPEN", "ACKNOWLEDGED", "IN_REVIEW", "RESOLVED", "REOPENED"]);

const PREFLIGHT_SQL = `
WITH targets AS (
  SELECT current_database() AS database_name, current_schema() AS schema_name, current_user AS runtime_role,
    to_regclass(format('%I.%I', current_schema(), 'hpay_reconciliation_issues')) AS issues_oid,
    to_regclass(format('%I.%I', current_schema(), 'hpay_reconciliation_runs')) AS runs_oid
), columns AS (
  SELECT count(DISTINCT c.table_name || ':' || c.column_name) = 11 AS present
  FROM information_schema.columns c, targets t
  WHERE c.table_schema=t.schema_name AND (
    (c.table_name='hpay_reconciliation_issues' AND c.column_name=ANY(ARRAY['id','run_id','program_key','issue_type','severity','status','created_at','updated_at'])) OR
    (c.table_name='hpay_reconciliation_runs' AND c.column_name=ANY(ARRAY['id','run_number','created_at']))
  )
), role_state AS (
  SELECT NOT EXISTS (SELECT 1 FROM pg_roles p WHERE p.rolname=current_user
    AND (p.rolsuper OR p.rolcreatedb OR p.rolcreaterole OR p.rolreplication OR p.rolbypassrls)) AS restricted,
    COALESCE(NOT has_schema_privilege(current_user, current_schema(), 'CREATE'), FALSE) AS schema_create_denied
)
SELECT t.database_name,t.runtime_role,
  t.issues_oid IS NOT NULL AND t.runs_oid IS NOT NULL AS relations_exist,
  c.present AS columns_exist,
  COALESCE(has_table_privilege(t.runtime_role,t.issues_oid,'SELECT'),FALSE) AND
    COALESCE(has_table_privilege(t.runtime_role,t.runs_oid,'SELECT'),FALSE) AS select_allowed,
  r.restricted AS role_restricted,
  r.schema_create_denied,
  COALESCE((SELECT p.oid<>cls.relowner AND NOT pg_has_role(p.oid,cls.relowner,'MEMBER')
    FROM pg_roles p JOIN pg_class cls ON cls.oid=t.issues_oid WHERE p.rolname=t.runtime_role),FALSE) AND
  COALESCE((SELECT p.oid<>cls.relowner AND NOT pg_has_role(p.oid,cls.relowner,'MEMBER')
    FROM pg_roles p JOIN pg_class cls ON cls.oid=t.runs_oid WHERE p.rolname=t.runtime_role),FALSE) AS runtime_not_owner
FROM targets t CROSS JOIN columns c CROSS JOIN role_state r`;

function safeCode(value, fallback = "OTHER") {
  const text = String(value ?? "").trim().toUpperCase().slice(0, 80);
  return /^[A-Z][A-Z0-9_-]{0,79}$/.test(text) && !/\d{6,}|[A-F0-9]{24,}/.test(text) ? text : fallback;
}

function projectException(row = {}, index = 0) {
  const severity = String(row.severity ?? "").toUpperCase();
  const status = String(row.status ?? "").toUpperCase();
  return {
    row: index + 1,
    run: safeCode(row.run_number),
    program: safeCode(row.program_key),
    issue_type: safeCode(row.issue_type),
    severity: SEVERITIES.has(severity) ? severity : "OTHER",
    status: STATUSES.has(status) ? status : "OTHER",
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function createAdminFinanceExceptionsRead({ pool, authz, sendJSON, audit, env = process.env }) {
  if (!pool || !authz || typeof sendJSON !== "function" || typeof audit !== "function") {
    throw new TypeError("Finance exceptions read requires pool, authz, sendJSON and audit.");
  }
  const reply = (res, status, code, message, body = {}) => sendJSON(res, status, {
    status: status >= 200 && status < 300 ? "success" : "error", ...(code ? { code } : {}), ...(message ? { message } : {}), ...body,
  });

  async function list(req, res) {
    res.setHeader?.("Cache-Control", "no-store");
    if (String(req.method || "GET").toUpperCase() !== "GET") return reply(res, 405, "METHOD_NOT_ALLOWED", "Use GET to review reconciliation exceptions.");
    if (env.MONEY_DISABLED !== "true") return reply(res, 503, "FINANCE_REVIEW_DISABLED", "Read-only finance review requires MONEY_DISABLED=true.");
    const session = req.adminSession;
    if (!session || session.auth_method !== "staff" || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) < 1 || !session.mfa_verified_at) {
      return reply(res, 403, "STAFF_IDENTITY_REQUIRED", "An active MFA-verified staff session is required.");
    }
    try {
      const decision = await authz.can(session, "finance.read", { organizationId: null });
      if (!decision?.allowed) {
        const unavailable = decision?.reason === "ORG_VALIDATION_UNAVAILABLE";
        return reply(res, unavailable ? 503 : 403, unavailable ? "AUTHORIZATION_UNAVAILABLE" : "FORBIDDEN", "The platform finance read permission was not verified.");
      }
    } catch {
      return reply(res, 503, "AUTHORIZATION_UNAVAILABLE", "The platform finance read permission could not be verified.");
    }
    const daysText = String(req.query?.days ?? "30");
    const limitText = String(req.query?.limit ?? "50");
    const status = String(req.query?.status ?? "ALL").toUpperCase();
    if (!/^\d{1,2}$/.test(daysText) || Number(daysText) < 1 || Number(daysText) > 90 ||
        !/^\d{1,2}$/.test(limitText) || Number(limitText) < 1 || Number(limitText) > 50 ||
        (status !== "ALL" && !STATUSES.has(status))) {
      return reply(res, 400, "INVALID_FILTER", "Choose a 1–90 day window, a 1–50 row limit and a supported status.");
    }
    const days = Number(daysText);
    const limit = Number(limitText);
    const statusFilter = status === "ALL" ? null : status;
    try {
      const gate = (await pool.query(PREFLIGHT_SQL)).rows?.[0];
      if (!gate || !gate.relations_exist || !gate.columns_exist || !gate.select_allowed || !gate.role_restricted ||
          !gate.schema_create_denied || !gate.runtime_not_owner) {
        return reply(res, 503, "FINANCE_EXCEPTIONS_UNAVAILABLE", "Reconciliation storage is not available under the required restricted read-only role.");
      }
      await audit(req, session, "ADMIN_FINANCE_RECONCILIATION_EXCEPTIONS_VIEW", { days, status: statusFilter, limit, projection: "status-only-no-entity-references" }, { required: true });
      const rows = (await pool.query(`SELECT r.run_number,i.program_key,i.issue_type,i.severity,i.status,i.created_at,i.updated_at
        FROM hpay_reconciliation_issues i
        JOIN hpay_reconciliation_runs r ON r.id=i.run_id
        WHERE i.created_at >= NOW() - make_interval(days => $1)
          AND ($2::text IS NULL OR UPPER(i.status)=$2)
        ORDER BY CASE UPPER(i.severity) WHEN 'CRITICAL' THEN 1 WHEN 'WARNING' THEN 2 ELSE 3 END,
          i.created_at DESC,i.id DESC
        LIMIT $3`, [days, statusFilter, limit])).rows || [];
      return reply(res, 200, null, null, {
        exceptions: rows.map(projectException),
        window_days: days,
        limit,
        status_filter: status,
        amounts_available: false,
        lifecycle: "READ_ONLY_REVIEW",
      });
    } catch {
      return reply(res, 503, "FINANCE_EXCEPTIONS_UNAVAILABLE", "Reconciliation exceptions could not be loaded and were not exposed.");
    }
  }

  function register(app) { app.get(PATH, list); }
  return { list, register, preflightSql: PREFLIGHT_SQL };
}

module.exports = { PATH, PREFLIGHT_SQL, safeCode, projectException, createAdminFinanceExceptionsRead };
