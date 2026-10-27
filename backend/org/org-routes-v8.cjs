'use strict';
// Organisation OS — member-facing routes (Slice 0).
//
//   GET /api/v8/org/spaces    the signed-in account's active Spaces (organisations) and roles
//   GET /api/v8/org/members   members of the chosen Space; header X-HOWDI-Space: ORG-XXXXXX; needs members.view
//
// Identity comes only from the customer session (deps.viewer). The Space header is a selector; membership, role and
// capability are re-checked on the server on every request. Organisation ids, roles or user ids sent in the query
// string or body are never read. Responses carry public codes and @handles only — never internal ids.
const { createOrgDb, createReadiness } = require('./org-db.cjs');
const { listSpaces, resolveSpace, listMembers } = require('./org-tenants.cjs');
const { ok, fail, handleError } = require('./org-http.cjs');

function createOrgV8(deps) {
  const { pool, viewer, resolveHandles } = deps;
  const db = deps.db || createOrgDb(pool);
  const ready = deps.ready || createReadiness(pool);

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith('/api/v8/org/')) return false;
    try {
      const r = await ready();
      if (!r.ok) { fail(res, 503, 'ORG_NOT_READY', 'Organisation features are not available yet.'); return true; }
      if (req.method !== 'GET') { fail(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET.'); return true; }
      const v = await viewer(req);
      if (!v || !v.id) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in first.'); return true; }
      const userId = String(v.id);

      if (p === '/api/v8/org/spaces') {
        const rows = await listSpaces(db, userId);
        ok(res, { spaces: rows.map((s) => ({ code: s.code, kind: s.kind, name: s.name, role: s.role, role_label: s.role_label })) });
        return true;
      }

      if (p === '/api/v8/org/members') {
        const space = req.headers['x-howdi-space'];
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        const rows = await listMembers(db, ctx);
        const handles = await resolveHandles(rows.map((m) => String(m.user_id)));
        ok(res, {
          space: ctx.code,
          members: rows.map((m) => ({ handle: handles.get(String(m.user_id)) || null, role: m.role, role_label: m.role_label, status: m.status })),
        });
        return true;
      }

      fail(res, 404, 'NOT_FOUND', 'Not found.');
      return true;
    } catch (e) { handleError(res, e); return true; }
  }

  return { handle };
}

// Production handle resolver: reads public @usernames from the existing Connect profiles table (read-only).
function createProfileHandleResolver(pool) {
  return async function resolveHandles(userIds) {
    const ids = [...new Set(userIds.filter((x) => /^[1-9]\d{0,18}$/.test(String(x))))];
    const out = new Map();
    if (!ids.length) return out;
    const rows = (await pool.query(
      `SELECT user_id::text AS id, public_username FROM howdi_connect_profiles WHERE user_id = ANY($1::bigint[])`, [ids])).rows;
    for (const r of rows) if (r.public_username) out.set(r.id, `@${r.public_username}`);
    return out;
  };
}

module.exports = { createOrgV8, createProfileHandleResolver };
