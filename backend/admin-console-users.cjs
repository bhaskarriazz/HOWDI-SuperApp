'use strict';

const { CANONICAL, LEGACY_ALIASES, canonicalStatus } = require('./account-status.cjs');

const DIRECTORY = '/api/admin/users';
const fields = `u.full_name, u.email, u.phone, at.code AS account_type_code,
  at.name AS account_type_name, u.account_status, u.role, u.created_at, u.updated_at`;
const tables = 'FROM users u LEFT JOIN account_types at ON at.id = u.account_type_id';

const maskEmail = (value) => {
  const email = String(value || '');
  const at = email.indexOf('@');
  return at > 0 ? `${email[0]}***${email.slice(at)}` : null;
};
const maskPhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : null;
};
const boundedInt = (value, fallback, min, max) => /^\d+$/.test(value || '')
  ? Math.min(max, Math.max(min, Number(value))) : fallback;

function accountDto(row, pii) {
  return {
    display_name: row.full_name || null,
    email: pii ? row.email : maskEmail(row.email),
    phone: pii ? row.phone : maskPhone(row.phone),
    account_type: row.account_type_code ? { code: row.account_type_code, name: row.account_type_name } : null,
    account_status: canonicalStatus(row.account_status),
    role: row.role || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function createAdminConsoleUsers({ pool, authz, sendJSON, audit }) {
  async function handle(req, res, url, session = req.adminSession) {
    if (req.method !== 'GET') return false;
    const path = url.pathname.replace(/\/+$/, '');
    const detail = /^\/api\/admin\/users\/([^/]+)$/.exec(path);
    if (path !== DIRECTORY && (!detail || detail[1] === 'status-review')) return false;

    res.setHeader('Cache-Control', 'no-store');
    const respond = (status, data) => { sendJSON(res, status, data); return true; };
    if (session?.auth_method !== 'staff') return respond(401, { status: 'error', code: 'UNAUTHORIZED' });

    // The directory spans the platform. A grant bound to one organisation cannot authorize its reads.
    const scope = { organizationId: null };
    const access = await authz.can(session, 'users.read.masked', scope);
    if (!access.allowed) {
      await audit(req, session, 'ADMIN_USERS_READ_DENIED', { reason: access.reason });
      return respond(403, { status: 'error', code: 'FORBIDDEN' });
    }
    const pii = (await authz.can(session, 'users.read.pii', scope)).allowed;

    if (detail) {
      let id;
      try { id = decodeURIComponent(detail[1]); } catch { id = ''; }
      // Preserve the established detail address without letting malformed IDs reach PostgreSQL.
      if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
        return respond(400, { status: 'error', code: 'INVALID_USER_ID' });
      }
      const { rows } = await pool.query(`SELECT ${fields} ${tables} WHERE u.id = $1::bigint LIMIT 1`, [id]);
      await audit(req, session, 'ADMIN_USERS_READ', { count: rows.length, pii });
      return rows.length ? respond(200, { status: 'success', user: accountDto(rows[0], pii) })
        : respond(404, { status: 'error', code: 'NOT_FOUND' });
    }

    const limit = boundedInt(url.searchParams.get('limit'), 25, 1, 100);
    const offset = boundedInt(url.searchParams.get('offset'), 0, 0, 1_000_000);
    const search = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const status = (url.searchParams.get('status') || '').trim().toUpperCase();
    if (status && !CANONICAL.includes(status)) return respond(400, { status: 'error', code: 'INVALID_STATUS' });
    const values = [];
    const where = [];
    if (search) {
      values.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
      where.push(`u.full_name ILIKE $${values.length}`);
    }
    if (status) {
      values.push([status, ...Object.keys(LEGACY_ALIASES).filter((alias) => LEGACY_ALIASES[alias] === status)]);
      where.push(`UPPER(BTRIM(u.account_status)) = ANY($${values.length}::text[])`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await pool.query(`SELECT count(*)::bigint AS count FROM users u ${clause}`, values);
    const { rows } = await pool.query(`SELECT ${fields} ${tables} ${clause}
      ORDER BY u.created_at DESC NULLS LAST, u.id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]);
    await audit(req, session, 'ADMIN_USERS_READ', { count: rows.length, pii });
    return respond(200, { status: 'success', users: rows.map((row) => accountDto(row, pii)),
      count: Number(total.rows[0].count), limit, offset });
  }

  return { handle };
}

module.exports = { createAdminConsoleUsers };
