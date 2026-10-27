'use strict';

// Safe platform-only view over the append-only staff audit ledger. Tenant-bound
// events and raw metadata, IPs, session IDs and database identifiers are omitted.
function createAdminAuditActivity({ pool, authz, sendJSON, getRequestIp = () => null }) {
  const path = '/api/admin/security/activity';
  const fail = (res, status, code) => sendJSON(res, status, { status: 'error', code });
  const pageValue = (value, fallback, max) => /^\d+$/.test(String(value ?? '')) ? Math.min(Number(value), max) : fallback;
  const scopeFilter = `a.organization_id IS NULL
    AND (actor.id IS NULL OR actor.organization_id IS NULL)
    AND (target.id IS NULL OR target.organization_id IS NULL)
    AND a.action <> 'STAFF_AUDIT_ACTIVITY_READ'
    AND COALESCE(a.metadata,'{}'::jsonb)::text !~* '"(organization_id|organisation_id|tenant_id|org_id|organizationId|tenantId)"[[:space:]]*:'`;

  async function handle(req, res, pathname, session) {
    if (String(pathname || '').replace(/\/+$/, '') !== path) return false;
    if (req.method !== 'GET') { fail(res, 405, 'METHOD_NOT_ALLOWED'); return true; }
    if (!session || session.auth_method !== 'staff') { fail(res, 403, 'STAFF_IDENTITY_REQUIRED'); return true; }
    const decision = await authz.can(session, 'audit.read');
    if (!decision.allowed) { fail(res, 403, 'FORBIDDEN'); return true; }

    const url = new URL(req.url, 'http://local');
    const limit = pageValue(url.searchParams.get('limit'), 50, 100) || 1;
    const offset = pageValue(url.searchParams.get('offset'), 0, 1000000);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const activitySource = `
        SELECT a.id,a.at,CASE WHEN a.action ~ '^[A-Z][A-Z0-9_]{0,59}$' THEN a.action ELSE 'OTHER' END AS action,
          CASE WHEN actor.staff_code ~ '^STF-[A-Z0-9-]{1,16}$' THEN 'Staff · ' || actor.staff_code
               WHEN actor.id IS NULL THEN 'Unidentified Admin' ELSE 'Staff · identity' END AS actor,
          CASE WHEN target.staff_code ~ '^STF-[A-Z0-9-]{1,16}$' THEN 'Staff · ' || target.staff_code ELSE NULL END AS target,
          CASE WHEN a.action ~ '(^|_)(FAILED|FAILURE)$' THEN 'FAILED'
               WHEN a.action ~ '(^|_)DENIED$' THEN 'DENIED' ELSE 'RECORDED' END AS outcome
        FROM howdi_staff_audit a
        LEFT JOIN howdi_staff actor ON actor.id=a.actor_staff_id
        LEFT JOIN howdi_staff target ON target.id=a.target_staff_id
        WHERE ${scopeFilter}
        UNION ALL
        SELECT a.id,a.created_at AS at,CASE WHEN a.action ~ '^[A-Z][A-Z0-9_]{0,99}$' THEN a.action ELSE 'OTHER' END AS action,
          CASE WHEN actor.staff_code ~ '^STF-[A-Z0-9-]{1,16}$' THEN 'Staff · ' || actor.staff_code ELSE 'Staff · identity' END AS actor,
          CASE WHEN COALESCE(a.metadata->>'resource_type','')='support_case' THEN 'Support case' ELSE 'Admin activity' END AS target,
          CASE WHEN lower(COALESCE(a.metadata->>'outcome',''))='denied' THEN 'DENIED'
               WHEN lower(COALESCE(a.metadata->>'outcome',''))='failed' THEN 'FAILED' ELSE 'RECORDED' END AS outcome
        FROM howdi_admin_security_audit a
        JOIN howdi_staff actor ON actor.id=a.staff_id AND actor.organization_id IS NULL
        WHERE a.staff_id IS NOT NULL AND a.action LIKE 'ADMIN_SUPPORT_CASE_%'
          AND COALESCE(a.metadata,'{}'::jsonb)::text !~* '"(organization_id|organisation_id|tenant_id|org_id|organizationId|tenantId)"[[:space:]]*:'`;
      const count = Number((await client.query(`SELECT COUNT(*)::int AS count FROM (${activitySource}) activity`)).rows[0]?.count || 0);
      const rows = (await client.query(`SELECT at,action,actor,target,outcome FROM (${activitySource}) activity
        ORDER BY at DESC,id DESC LIMIT $1 OFFSET $2`, [limit, offset])).rows;
      await client.query(`INSERT INTO howdi_staff_audit
        (actor_staff_id,actor_label,session_id,action,target_staff_id,organization_id,ip_address,metadata)
        VALUES($1,$2,$3,'STAFF_AUDIT_ACTIVITY_READ',NULL,NULL,$4,$5::jsonb)`, [
        session.staff_id, `staff:${session.staff_code || 'STF-UNKNOWN'}`, session.id || null,
        getRequestIp(req), JSON.stringify({ outcome: 'RECORDED', returned: rows.length }),
      ]);
      await client.query('COMMIT');
      sendJSON(res, 200, { status: 'success', events: rows, count, limit, offset, scope: 'platform_only' });
    } catch {
      await client.query('ROLLBACK').catch(() => {});
      fail(res, 500, 'SERVER_ERROR');
    } finally { client.release(); }
    return true;
  }
  return { handle };
}

module.exports = { createAdminAuditActivity };
