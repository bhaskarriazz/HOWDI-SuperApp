"use strict";

const crypto = require("node:crypto");
const BASE = "/api/admin/runtime-incidents";
const SEVERITIES = new Set(["LOW", "NORMAL", "MEDIUM", "HIGH", "CRITICAL"]);

const PREFLIGHT_SQL = `
WITH relation AS (
  SELECT to_regclass(format('%I.%I', current_schema(), 'howdi_runtime_incidents_v166d')) AS oid,
         current_database() AS database_name,
         current_user AS runtime_role,
         current_schema() AS schema_name
), required_columns AS (
  SELECT count(*) = 9 AS present
  FROM information_schema.columns c, relation r
  WHERE c.table_schema = r.schema_name
    AND c.table_name = 'howdi_runtime_incidents_v166d'
    AND c.column_name = ANY(ARRAY['id','request_id','event_type','route_path','method','severity','message','metadata','created_at'])
)
SELECT r.database_name, r.runtime_role,
  r.oid IS NOT NULL AS relation_exists,
  c.present AS columns_exist,
  COALESCE(has_table_privilege(r.runtime_role, r.oid, 'SELECT'), FALSE) AS select_allowed,
  NOT EXISTS (
    SELECT 1 FROM pg_roles p
    WHERE p.rolname = r.runtime_role
      AND (p.rolsuper OR p.rolcreatedb OR p.rolcreaterole OR p.rolreplication OR p.rolbypassrls)
  ) AS role_restricted,
  COALESCE(NOT has_schema_privilege(r.runtime_role, r.schema_name, 'CREATE'), FALSE) AS schema_create_denied,
  COALESCE((SELECT p.oid <> cls.relowner AND NOT pg_has_role(p.oid, cls.relowner, 'MEMBER')
    FROM pg_roles p JOIN pg_class cls ON cls.oid = r.oid WHERE p.rolname=r.runtime_role), FALSE) AS runtime_not_owner
FROM relation r CROSS JOIN required_columns c`;

function cleanRoute(value) {
  const path = String(value ?? "").split("?", 1)[0].replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 240);
  return path.split("/").map((part) => {
    let decoded = part;
    try { decoded = decodeURIComponent(part); } catch { /* Keep the encoded value for conservative matching. */ }
    if (/^[0-9]+$/.test(decoded) || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(decoded) || /^[A-Za-z0-9_-]{24,}$/.test(decoded)) return ":ref";
    if (/^[^/\s@]+@[^/\s@]+$/.test(decoded) || /^[+()\d\s.-]{8,}$/.test(decoded)) return ":ref";
    return part;
  }).join("/") || null;
}

function cleanEventType(value) {
  const type = String(value ?? "").toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,59}$/.test(type) || /\d{6,}/.test(type) || /[A-F0-9]{24,}/.test(type)) return "OTHER";
  return type;
}

function incidentReference(value) {
  const sourceId = String(value ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceId)) return null;
  return `RI-${crypto.createHash("sha256").update(sourceId.toLowerCase()).digest("hex").slice(0, 32)}`;
}

function projectIncident(row = {}) {
  const severity = String(row.severity ?? "").toUpperCase();
  const method = String(row.method ?? "").toUpperCase();
  return {
    incident_ref: incidentReference(row.source_event_key),
    event_type: cleanEventType(row.event_type),
    severity: SEVERITIES.has(severity) ? severity : "OTHER",
    route: cleanRoute(row.route_path),
    method: /^[A-Z]{3,8}$/.test(method) ? method : null,
    occurred_at: row.created_at || null,
  };
}

function createAdminRuntimeIncidents({ pool, authz, sendJSON, audit }) {
  if (!pool || !authz || typeof sendJSON !== "function" || typeof audit !== "function") {
    throw new TypeError("Admin runtime incidents require pool, authz, sendJSON and audit.");
  }
  const reply = (res, status, code, message, body = {}) => sendJSON(res, status, {
    status: status >= 200 && status < 300 ? "success" : "error",
    ...(code ? { code } : {}), ...(message ? { message } : {}), ...body,
  });

  async function permitted(req, res) {
    const session = req.adminSession;
    if (!session || session.auth_method !== "staff" || !Number.isSafeInteger(Number(session.staff_id)) ||
        Number(session.staff_id) < 1 || !session.mfa_verified_at) {
      reply(res, 403, "STAFF_IDENTITY_REQUIRED", "An active MFA-verified staff session is required.");
      return false;
    }
    try {
      const decision = await authz.can(session, "audit.read", { organizationId: null });
      if (decision?.allowed) return true;
      reply(res, decision?.reason === "ORG_VALIDATION_UNAVAILABLE" ? 503 : 403,
        decision?.reason === "ORG_VALIDATION_UNAVAILABLE" ? "AUTHORIZATION_UNAVAILABLE" : "FORBIDDEN",
        "The platform audit permission was not verified.");
      return false;
    } catch {
      reply(res, 503, "AUTHORIZATION_UNAVAILABLE", "The platform audit permission could not be verified.");
      return false;
    }
  }

  async function list(req, res) {
    if (!(await permitted(req, res))) return;
    const query = req.query || {};
    const severity = String(query.severity || "ALL").toUpperCase();
    if (severity !== "ALL" && !SEVERITIES.has(severity)) {
      return reply(res, 400, "INVALID_SEVERITY", "Choose a supported severity or ALL.");
    }
    const hoursText = String(query.hours ?? "72");
    if (!/^\d{1,3}$/.test(hoursText) || Number(hoursText) < 1 || Number(hoursText) > 720) {
      return reply(res, 400, "INVALID_WINDOW", "Choose a time window from 1 to 720 hours.");
    }
    const limitText = String(query.limit ?? "50");
    if (!/^\d{1,3}$/.test(limitText) || Number(limitText) < 1 || Number(limitText) > 100) {
      return reply(res, 400, "INVALID_LIMIT", "Choose a page size from 1 to 100.");
    }
    const hours = Number(hoursText);
    const limit = Number(limitText);
    const filter = severity === "ALL" ? null : severity;

    try {
      const gate = (await pool.query(PREFLIGHT_SQL)).rows?.[0];
      if (!gate || !gate.relation_exists || !gate.columns_exist || !gate.select_allowed || !gate.role_restricted ||
          !gate.schema_create_denied || !gate.runtime_not_owner) {
        return reply(res, 503, "INCIDENTS_UNAVAILABLE", "Runtime incident storage is not available under the required restricted read-only role.");
      }
      await audit(req, req.adminSession, "ADMIN_RUNTIME_INCIDENTS_VIEW", { severity: filter, hours, limit }, { required: true });
      const counts = (await pool.query(`SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE UPPER(severity)='CRITICAL')::int AS critical,
          COUNT(*) FILTER (WHERE UPPER(severity)='HIGH')::int AS high
        FROM howdi_runtime_incidents_v166d
        WHERE created_at >= NOW() - make_interval(hours => $1)
          AND ($2::text IS NULL OR UPPER(severity)=$2)`, [hours, filter])).rows?.[0] || {};
      const rows = (await pool.query(`SELECT id::text AS source_event_key,event_type,severity,route_path,method,created_at
        FROM howdi_runtime_incidents_v166d
        WHERE created_at >= NOW() - make_interval(hours => $1)
          AND ($2::text IS NULL OR UPPER(severity)=$2)
        ORDER BY created_at DESC,id DESC LIMIT $3`, [hours, filter, limit])).rows || [];
      return reply(res, 200, null, null, {
        incidents: rows.map(projectIncident),
        counts: { total: Number(counts.total || 0), critical: Number(counts.critical || 0), high: Number(counts.high || 0) },
        window_hours: hours,
        limit,
        lifecycle: "READ_ONLY_EVENT_FEED",
      });
    } catch {
      return reply(res, 503, "INCIDENTS_UNAVAILABLE", "Runtime incidents could not be loaded and were not exposed.");
    }
  }

  function register(app) {
    app.get(BASE, list);
  }

  return { register, list, preflightSql: PREFLIGHT_SQL };
}

module.exports = { BASE, PREFLIGHT_SQL, cleanRoute, incidentReference, projectIncident, createAdminRuntimeIncidents };
