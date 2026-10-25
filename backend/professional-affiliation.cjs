'use strict';

// Resolve a user-entered organisation label only to an active, RLS-visible tenant
// membership. The label must never be treated as proof of affiliation by itself.
async function resolveActiveAffiliation(orgPool, userId, requestedName) {
  const name = String(requestedName == null ? '' : requestedName).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
  if (!name) return { ok: true, organizationName: '' };
  if (!orgPool) return { ok: false, status: 503, code: 'ORGANISATION_MEMBERSHIP_UNAVAILABLE' };
  try {
    const rows = await require('./org/org-db.cjs').createOrgDb(orgPool).asUser(String(userId), (q) => q.query(
      `SELECT t.display_name FROM howdi_org.howdi_org_memberships m
       JOIN howdi_org.howdi_org_tenants t ON t.id=m.tenant_id
       WHERE m.user_id=$1 AND m.status='active' AND t.status='active'
         AND lower(t.display_name)=lower($2)
       ORDER BY t.id LIMIT 1`, [Number(userId), name]
    ));
    const matched = rows.rows[0];
    if (!matched) return { ok: false, status: 403, code: 'ORGANISATION_AFFILIATION_REQUIRES_MEMBERSHIP' };
    return { ok: true, organizationName: matched.display_name };
  } catch {
    return { ok: false, status: 503, code: 'ORGANISATION_MEMBERSHIP_UNAVAILABLE' };
  }
}

module.exports = { resolveActiveAffiliation };
