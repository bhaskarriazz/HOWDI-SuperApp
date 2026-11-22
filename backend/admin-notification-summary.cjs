"use strict";

const PATH = "/api/admin/notifications/summary";

const PREFLIGHT_SQL = `
WITH relation AS (
  SELECT to_regclass(format('%I.%I', current_schema(), 'howdi_unified_notifications_v165a')) AS oid,
    current_database() AS database_name, current_schema() AS schema_name, current_user AS runtime_role
), required_columns AS (
  SELECT count(*) = 10 AS present
  FROM information_schema.columns c, relation r
  WHERE c.table_schema=r.schema_name AND c.table_name='howdi_unified_notifications_v165a'
    AND c.column_name=ANY(ARRAY['id','user_id','module','type','title','body','reference_type','reference_id','is_read','created_at'])
)
SELECT r.database_name,r.runtime_role,r.oid IS NOT NULL AS relation_exists,c.present AS columns_exist,
  COALESCE(has_table_privilege(r.runtime_role,r.oid,'SELECT'),FALSE) AS select_allowed,
  NOT EXISTS (SELECT 1 FROM pg_roles p WHERE p.rolname=r.runtime_role
    AND (p.rolsuper OR p.rolcreatedb OR p.rolcreaterole OR p.rolreplication OR p.rolbypassrls)) AS role_restricted,
  COALESCE(NOT has_schema_privilege(r.runtime_role,r.schema_name,'CREATE'),FALSE) AS schema_create_denied,
  COALESCE((SELECT p.oid<>cls.relowner AND NOT pg_has_role(p.oid,cls.relowner,'MEMBER')
    FROM pg_roles p JOIN pg_class cls ON cls.oid=r.oid WHERE p.rolname=r.runtime_role),FALSE) AS runtime_not_owner
FROM relation r CROSS JOIN required_columns c`;

function safeCode(value, fallback = "OTHER") {
  const text = String(value ?? "").trim().toUpperCase().slice(0, 60);
  return /^[A-Z][A-Z0-9_-]{0,59}$/.test(text) && !/\d{6,}|[A-F0-9]{24,}/.test(text) ? text : fallback;
}

function createAdminNotificationSummary({ pool, authz, sendJSON, audit }) {
  if (!pool || !authz || typeof sendJSON !== "function" || typeof audit !== "function") {
    throw new TypeError("Admin notification summary requires pool, authz, sendJSON and audit.");
  }
  const reply = (res, status, code, message, data = {}) => sendJSON(res, status, {
    status: status >= 200 && status < 300 ? "success" : "error", ...(code ? { code } : {}), ...(message ? { message } : {}), ...data,
  });

  async function list(req, res) {
    const session = req.adminSession;
    if (!session || session.auth_method !== "staff" || !Number.isSafeInteger(Number(session.staff_id)) || Number(session.staff_id) < 1 || !session.mfa_verified_at) {
      return reply(res, 403, "STAFF_IDENTITY_REQUIRED", "An active MFA-verified staff session is required.");
    }
    try {
      const decision = await authz.can(session, "platform.config.read", { organizationId: null });
      if (!decision?.allowed) {
        const unavailable = decision?.reason === "ORG_VALIDATION_UNAVAILABLE";
        return reply(res, unavailable ? 503 : 403, unavailable ? "AUTHORIZATION_UNAVAILABLE" : "FORBIDDEN", "The platform notification-read permission was not verified.");
      }
    } catch {
      return reply(res, 503, "AUTHORIZATION_UNAVAILABLE", "The platform notification-read permission could not be verified.");
    }
    const daysText = String(req.query?.days ?? "7");
    if (!/^\d{1,2}$/.test(daysText) || Number(daysText) < 1 || Number(daysText) > 90) {
      return reply(res, 400, "INVALID_WINDOW", "Choose a notification window from 1 to 90 days.");
    }
    const days = Number(daysText);
    try {
      const gate = (await pool.query(PREFLIGHT_SQL)).rows?.[0];
      if (!gate || !gate.relation_exists || !gate.columns_exist || !gate.select_allowed || !gate.role_restricted || !gate.schema_create_denied || !gate.runtime_not_owner) {
        return reply(res, 503, "NOTIFICATIONS_UNAVAILABLE", "Unified notification storage is not available under the required restricted read-only role.");
      }
      await audit(req, session, "ADMIN_NOTIFICATION_ACTIVITY_VIEW", { days, scope: "aggregate-only" }, { required: true });
      const summary = (await pool.query(`SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE is_read=FALSE)::int AS unread,
          COUNT(*) FILTER (WHERE is_read=TRUE)::int AS read
        FROM howdi_unified_notifications_v165a
        WHERE created_at >= NOW() - make_interval(days => $1)`, [days])).rows?.[0] || {};
      const groups = (await pool.query(`SELECT module,type,is_read,COUNT(*)::int AS count
        FROM howdi_unified_notifications_v165a
        WHERE created_at >= NOW() - make_interval(days => $1)
        GROUP BY module,type,is_read
        ORDER BY module,type,is_read
        LIMIT 200`, [days])).rows || [];
      return reply(res, 200, null, null, {
        window_days: days,
        summary: { total: Number(summary.total || 0), unread: Number(summary.unread || 0), read: Number(summary.read || 0) },
        groups: groups.map((row) => {
          const count = Number(row.count || 0);
          return { module: safeCode(row.module), type: safeCode(row.type), is_read: row.is_read === true, count: Number.isFinite(count) ? Math.max(0, count) : 0 };
        }),
        source: "HOWDI_UNIFIED_IN_APP_NOTIFICATIONS",
        delivery_status_available: false,
        templates_available: false,
      });
    } catch {
      return reply(res, 503, "NOTIFICATIONS_UNAVAILABLE", "Notification activity could not be loaded and was not exposed.");
    }
  }

  function register(app) { app.get(PATH, list); }
  return { list, register, preflightSql: PREFLIGHT_SQL };
}

module.exports = { PATH, PREFLIGHT_SQL, safeCode, createAdminNotificationSummary };
