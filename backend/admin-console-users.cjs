'use strict';

// Minimal platform-wide Users & Accounts read API. The route policy and this module
// both enforce grants; callers never receive internal identity/master/account keys.
function createAdminConsoleUsers({ pool, authz, sendJSON, audit = async () => {} }) {
  const maskEmail = (v) => {
    const s = String(v || ''); const at = s.indexOf('@');
    return at > 0 ? `${s[0]}***${s.slice(at)}` : null;
  };
  const maskPhone = (v) => { const s = String(v || '').replace(/\D/g, ''); return s.length >= 4 ? `••••${s.slice(-4)}` : null; };
  const safeInt = (v, fallback, max) => /^\d+$/.test(String(v || '')) ? Math.min(Number(v), max) : fallback;
  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p !== '/api/admin/users' && !/^\/api\/admin\/users\/\d+$/.test(p)) return false;
    if (req.method !== 'GET') { sendJSON(res, 405, { status: 'error', code: 'METHOD_NOT_ALLOWED' }); return true; }
    const session = req.adminSession;
    const d = await authz.can(session, 'users.read.masked');
    if (!d.allowed) { await audit(req, 'ADMIN_USERS_READ_DENIED', { reason: d.reason }); sendJSON(res, 403, { status: 'error', code: 'FORBIDDEN' }); return true; }
    const pii = (await authz.can(session, 'users.read.pii')).allowed;
    const idMatch = p.match(/^\/api\/admin\/users\/(\d+)$/);
    const limit = safeInt(url.searchParams.get('limit'), 25, 100);
    const offset = safeInt(url.searchParams.get('offset'), 0, 1000000);
    const search = String(url.searchParams.get('q') || '').trim().slice(0, 100);
    const status = String(url.searchParams.get('status') || '').trim().slice(0, 30);
    const vals = []; const where = [];
    if (idMatch) { vals.push(idMatch[1]); where.push(`u.id=$${vals.length}`); }
    if (search) { vals.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`); where.push(`u.full_name ILIKE $${vals.length}`); }
    if (status) { vals.push(status); where.push(`u.account_status=$${vals.length}`); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const count = (await pool.query(`SELECT count(*)::int AS count FROM users u ${clause}`, vals)).rows[0]?.count || 0;
    vals.push(limit); const lim = `$${vals.length}`; vals.push(offset); const off = `$${vals.length}`;
    const rows = (await pool.query(`SELECT u.id,u.full_name,u.email,u.phone,u.howdi_id,u.account_type_id,at.code AS account_type_code,at.name AS account_type_name,u.account_status,u.role,u.is_active,u.created_at,u.updated_at
      FROM users u LEFT JOIN account_types at ON at.id=u.account_type_id ${clause}
      ORDER BY u.created_at DESC NULLS LAST,u.id DESC LIMIT ${lim} OFFSET ${off}`, vals)).rows;
    const users = rows.map((u) => ({ user_id: String(u.id), display_name: u.full_name || null,
      email: pii ? u.email : maskEmail(u.email), phone: pii ? u.phone : maskPhone(u.phone),
      account_type: u.account_type_code ? { code: u.account_type_code, name: u.account_type_name } : null,
      account_status: u.account_status || (u.is_active ? 'active' : 'inactive'), role: u.role || null,
      created_at: u.created_at || null, updated_at: u.updated_at || null }));
    await audit(req, 'ADMIN_USERS_READ', { count: users.length, pii });
    sendJSON(res, 200, idMatch ? { status: 'success', user: users[0] || null } : { status: 'success', users, count, limit, offset });
    return true;
  }
  return { handle };
}
module.exports = { createAdminConsoleUsers };
