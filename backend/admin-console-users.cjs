'use strict';

const { CANONICAL, LEGACY_ALIASES, canonicalStatus } = require('./account-status.cjs');

const DIRECTORY = '/api/admin/users';
const fields = `u.id, u.full_name, u.email, u.phone, at.code AS account_type_code,
  at.name AS account_type_name, u.account_status, u.role, u.created_at, u.updated_at,
  cp.public_username`;
const tables = 'FROM users u LEFT JOIN account_types at ON at.id = u.account_type_id LEFT JOIN howdi_connect_profiles cp ON cp.user_id = u.id';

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
    public_handle: row.public_username ? `@${String(row.public_username).replace(/^@/, '')}` : null,
    email: pii ? row.email : maskEmail(row.email),
    phone: pii ? row.phone : maskPhone(row.phone),
    account_type: row.account_type_code ? { code: row.account_type_code, name: row.account_type_name } : null,
    account_status: canonicalStatus(row.account_status),
    role: row.role || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function statusReviewDto(row) {
  return {
    display_name: row.full_name || null,
    email: maskEmail(row.email),
    phone: maskPhone(row.phone),
    current_status: canonicalStatus(row.current_status),
    current_is_active: typeof row.current_is_active === 'boolean' ? row.current_is_active : null,
    observed_status: canonicalStatus(row.observed_status),
    observed_is_active: typeof row.observed_is_active === 'boolean' ? row.observed_is_active : null,
    detected_at: row.detected_at || null,
    last_seen_at: row.last_seen_at || null,
    resolved_at: row.resolved_at || null,
    resolved_status: canonicalStatus(row.resolved_status),
  };
}

function statusHistoryDto(row) {
  return {
    previous_status: canonicalStatus(row.previous_status),
    new_status: canonicalStatus(row.new_status),
    created_at: row.created_at || null,
  };
}

function createAdminConsoleUsers({ pool, authz, sendJSON, audit, opaqueUserRef, resolveUserRef }) {
  async function handle(req, res, url, session = req.adminSession) {
    if (req.method !== 'GET') return false;
    const path = url.pathname.replace(/\/+$/, '');
    const statusReview = path === `${DIRECTORY}/status-review`;
    const opaqueStatusHistory = /^\/api\/admin\/users\/ref\/([^/]+)\/status-history$/.exec(path);
    const opaqueDetail = /^\/api\/admin\/users\/ref\/([^/]+)$/.exec(path);
    const statusHistory = /^\/api\/admin\/users\/([^/]+)\/status-history$/.exec(path);
    const detail = /^\/api\/admin\/users\/([^/]+)$/.exec(path);
    if (path !== DIRECTORY && !statusReview && !opaqueStatusHistory && !opaqueDetail && !statusHistory && !detail) return false;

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
    const accountRef = (id) => {
      try {
        const ref = typeof opaqueUserRef === 'function' ? opaqueUserRef(Number(id)) : 0;
        return Number.isSafeInteger(Number(ref)) && Number(ref) > 0 ? String(ref) : null;
      } catch { return null; }
    };
    const withAccountRef = (row) => ({ ...accountDto(row, pii), account_ref: accountRef(row.id) });

    if (statusReview) {
      const rows = (await pool.query(`
        SELECT u.full_name,u.email,u.phone,u.account_status AS current_status,u.is_active AS current_is_active,
               r.observed_status,r.observed_is_active,r.detected_at,r.last_seen_at,r.resolved_at,r.resolved_status
        FROM howdi_account_status_reviews r JOIN users u ON u.id = r.user_id
        ORDER BY (r.resolved_at IS NULL) DESC,r.detected_at ASC LIMIT 500
      `)).rows;
      const pending = rows.filter((row) => !row.resolved_at).length;
      await audit(req, session, 'ADMIN_ACCOUNT_STATUS_REVIEW_READ', { count: rows.length, pending });
      return respond(200, { status: 'success', pending, reviews: rows.map(statusReviewDto) });
    }

    if (statusHistory || opaqueStatusHistory) {
      let id;
      if (opaqueStatusHistory) {
        try { id = String(typeof resolveUserRef === 'function' ? resolveUserRef(decodeURIComponent(opaqueStatusHistory[1])) : 0); } catch { id = '0'; }
      } else {
        try { id = decodeURIComponent(statusHistory[1]); } catch { id = ''; }
      }
      if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
        if (opaqueStatusHistory) return respond(404, { status: 'error', code: 'NOT_FOUND' });
        return respond(400, { status: 'error', code: 'INVALID_USER_ID' });
      }
      const { rows } = await pool.query(`
        SELECT previous_status,new_status,created_at
        FROM identity_status_history WHERE user_id=$1::bigint ORDER BY created_at DESC,id DESC LIMIT 200
      `, [id]);
      await audit(req, session, 'ADMIN_ACCOUNT_STATUS_HISTORY_READ', { count: rows.length });
      return respond(200, { status: 'success', history: rows.map(statusHistoryDto), count: rows.length });
    }

    if (detail || opaqueDetail) {
      let id;
      if (opaqueDetail) {
        try { id = String(typeof resolveUserRef === 'function' ? resolveUserRef(decodeURIComponent(opaqueDetail[1])) : 0); } catch { id = '0'; }
      } else {
        try { id = decodeURIComponent(detail[1]); } catch { id = ''; }
      }
      // Preserve the established detail address without letting malformed IDs reach PostgreSQL.
      if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
        if (opaqueDetail) return respond(404, { status: 'error', code: 'NOT_FOUND' });
        return respond(400, { status: 'error', code: 'INVALID_USER_ID' });
      }
      const { rows } = await pool.query(`SELECT ${fields} ${tables} WHERE u.id = $1::bigint LIMIT 1`, [id]);
      await audit(req, session, 'ADMIN_USERS_READ', { count: rows.length, pii });
      return rows.length ? respond(200, { status: 'success', user: withAccountRef(rows[0]) })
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
      const handleOnly = search.startsWith('@');
      const term = handleOnly ? search.slice(1) : search;
      if (!term) return respond(400, { status: 'error', code: 'INVALID_SEARCH' });
      values.push(`%${term.replace(/[\\%_]/g, '\\$&')}%`);
      where.push(handleOnly
        ? `cp.public_username ILIKE $${values.length}`
        : `(u.full_name ILIKE $${values.length} OR cp.public_username ILIKE $${values.length})`);
    }
    if (status) {
      values.push([status, ...Object.keys(LEGACY_ALIASES).filter((alias) => LEGACY_ALIASES[alias] === status)]);
      where.push(`UPPER(BTRIM(u.account_status)) = ANY($${values.length}::text[])`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await pool.query(`SELECT count(*)::bigint AS count ${tables} ${clause}`, values);
    const { rows } = await pool.query(`SELECT ${fields} ${tables} ${clause}
      ORDER BY u.created_at DESC NULLS LAST, u.id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]);
    await audit(req, session, 'ADMIN_USERS_READ', { count: rows.length, pii });
    return respond(200, { status: 'success', users: rows.map(withAccountRef),
      count: Number(total.rows[0].count), limit, offset });
  }

  return { handle };
}

module.exports = { createAdminConsoleUsers, statusReviewDto, statusHistoryDto };
