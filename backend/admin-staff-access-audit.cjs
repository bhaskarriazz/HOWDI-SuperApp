"use strict";

const ACCESS_ACTIONS = Object.freeze([
  "STAFF_INVITED", "SECOND_FOUNDER_INVITED", "STAFF_ACTIVATED", "FOUNDER_ACCEPTED",
  "STAFF_SUSPENDED", "STAFF_REACTIVATED", "STAFF_REVOKED", "STAFF_MFA_RESET",
  "GRANT_ADDED", "GRANT_REVOKED",
]);
const ROLES = new Set(["founder", "super_admin", "operations", "support", "finance", "reviewer"]);
const asIso = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

function projectStaffAccessAuditRows(rows, catalogActions = new Set()) {
  return (Array.isArray(rows) ? rows : []).slice(0, 100).flatMap((row) => {
    if (!ACCESS_ACTIONS.includes(String(row.action || ""))) return [];
    const event = {
      action: row.action,
      occurred_at: asIso(row.at),
      actor_staff_code: /^[A-Z0-9-]{3,20}$/.test(String(row.actor_staff_code || "")) ? row.actor_staff_code : null,
      target_staff_code: /^[A-Z0-9-]{3,20}$/.test(String(row.target_staff_code || "")) ? row.target_staff_code : null,
    };
    let metadata = row.metadata;
    if (typeof metadata === "string") { try { metadata = JSON.parse(metadata); } catch { metadata = null; } }
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) metadata = {};
    if (ROLES.has(metadata.role)) event.role = metadata.role;
    if (typeof metadata.action === "string" && catalogActions.has(metadata.action)) {
      event.permission = metadata.action;
      event.scope = metadata.organization_id == null ? "platform" : "organisation";
    }
    return [event];
  });
}

function createStaffAccessAuditHandler({ pool, sendJSON, need, auditRequired, catalogActions = new Set() }) {
  const path = "/api/admin/staff/access-audit";
  return async function handle(req, res, session, pathname) {
    if (pathname !== path) return false;
    if (res && typeof res.setHeader === "function") res.setHeader("Cache-Control", "no-store");
    if (String(req.method || "GET").toUpperCase() !== "GET") {
      sendJSON(res, 405, { status: "error", code: "METHOD_NOT_ALLOWED", message: "This access-audit route is read-only." });
      return true;
    }
    if (!session || session.auth_method !== "staff" || !session.staff_id) {
      sendJSON(res, 401, { status: "error", code: "STAFF_SESSION_REQUIRED", message: "An individual staff session is required." });
      return true;
    }
    const query = (() => { try { return new URL(req.url, "http://howdi.invalid").searchParams; } catch { return new URLSearchParams(); } })();
    const rawDays = query.get("days");
    const days = rawDays == null ? 30 : Number(rawDays);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      sendJSON(res, 400, { status: "error", code: "INVALID_WINDOW", message: "Choose a window from 1 to 90 days." });
      return true;
    }
    if (!(await need(req, res, session, "staff.read", null))) return true;
    if (!(await need(req, res, session, "audit.read", null))) return true;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await auditRequired(client, req, session, "STAFF_ACCESS_AUDIT_READ", null, { days });
      const result = await client.query(`
        SELECT a.at,a.action,a.metadata,
          actor.staff_code AS actor_staff_code,
          target.staff_code AS target_staff_code
        FROM howdi_staff_audit a
        LEFT JOIN howdi_staff actor ON actor.id=a.actor_staff_id
        LEFT JOIN howdi_staff target ON target.id=a.target_staff_id
        WHERE a.at >= NOW() - ($1::int * INTERVAL '1 day')
          AND a.action = ANY($2::text[])
        ORDER BY a.at DESC,a.id DESC
        LIMIT 100`, [days, ACCESS_ACTIONS]);
      const events = projectStaffAccessAuditRows(result.rows, catalogActions);
      await client.query("COMMIT");
      sendJSON(res, 200, { status: "success", events, window_days: days, capped: true });
    } catch {
      await client.query("ROLLBACK").catch(() => {});
      sendJSON(res, 503, { status: "error", code: "STAFF_ACCESS_AUDIT_UNAVAILABLE", message: "Staff access history is unavailable; no audit details were returned." });
    } finally {
      client.release();
    }
    return true;
  };
}

module.exports = { ACCESS_ACTIONS, projectStaffAccessAuditRows, createStaffAccessAuditHandler };
