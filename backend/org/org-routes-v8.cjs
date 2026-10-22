'use strict';
// Organisation OS — member-facing routes (Slice 0).
//
//   GET /api/v8/org/spaces    the signed-in account's active Spaces (organisations) and roles
//   GET /api/v8/org/members   members of the chosen Space; header X-HOWDI-Space: ORG-XXXXXX; needs members.view
//   POST /api/v8/org/members        invite a person by @handle into a role; needs members.manage; audited
//   POST /api/v8/org/members/status change a membership's status (active/suspended/ended...) by @handle + role; needs members.manage; audited
//   GET /api/v8/org/roles     the roles of this kind of Space and what each may do; needs members.view
//   GET /api/v8/org/audit     newest-first audit activity (?before=<seq>&limit=); needs audit.view; no ids, no free-form detail
//
// Identity comes only from the customer session (deps.viewer). The Space header is a selector; membership, role and
// capability are re-checked on the server on every request. Organisation ids, roles or user ids sent in the query
// string or body are never read. Responses carry public codes and @handles only — never internal ids.
const { createOrgDb, createReadiness } = require('./org-db.cjs');
const { listSpaces, resolveSpace, listMembers, listRoles, listAudit, addMembership, setMembershipStatus } = require('./org-tenants.cjs');
const { ok, fail, handleError, readJson } = require('./org-http.cjs');
const { OrgError } = require('./org-db.cjs');

function createOrgV8(deps) {
  const { pool, viewer, resolveHandles, resolveHandle } = deps;
  const db = deps.db || createOrgDb(pool);
  const ready = deps.ready || createReadiness(pool);

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith('/api/v8/org/')) return false;
    try {
      const r = await ready();
      if (!r.ok) { fail(res, 503, 'ORG_NOT_READY', 'Organisation features are not available yet.'); return true; }
      const isWrite = req.method === 'POST' && (p === '/api/v8/org/members' || p === '/api/v8/org/members/status');
      if (req.method !== 'GET' && !isWrite) { fail(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET.'); return true; }
      const v = await viewer(req);
      if (!v || !v.id) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in first.'); return true; }
      const userId = String(v.id);

      if (isWrite) {
        const space = req.headers['x-howdi-space'];
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        const b = await readJson(req);
        const handle = typeof b.handle === 'string' ? b.handle.trim() : '';
        if (!/^@?[A-Za-z0-9_.]{2,40}$/.test(handle) || typeof b.role !== 'string') throw new OrgError(400, 'INVALID_INPUT', 'Give a person\u2019s @handle and a role.');
        const target = resolveHandle ? await resolveHandle(handle.replace(/^@/, '')) : null;
        if (!target) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.');
        if (String(target) === String(userId)) throw new OrgError(422, 'SELF_CHANGE', 'You can\u2019t change your own membership here.');
        if (p === '/api/v8/org/members') { ok(res, { space: ctx.code, member: await addMembership(db, ctx, { userId: String(target), role: b.role }) }, 201); return true; }
        if (typeof b.to !== 'string') throw new OrgError(400, 'INVALID_INPUT', 'Say which status to move to.');
        ok(res, { space: ctx.code, member: await setMembershipStatus(db, ctx, { userId: String(target), role: b.role, to: b.to, noForcedAccept: true }) });
        return true;
      }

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

      if (p === '/api/v8/org/roles' || p === '/api/v8/org/audit') {
        const space = req.headers['x-howdi-space'];
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        if (p === '/api/v8/org/roles') {
          const r = await listRoles(db, ctx);
          ok(res, { space: ctx.code, you: ctx.bundles, capabilities: r.capabilities, roles: r.roles });
          return true;
        }
        const a = await listAudit(db, ctx, { before: url.searchParams.get('before'), limit: url.searchParams.get('limit') });
        const handles = await resolveHandles(a.rows.filter((e) => e.actor_kind === 'member' && e.actor_user_id != null).map((e) => String(e.actor_user_id)));
        ok(res, {
          space: ctx.code, chain: a.chain, more: a.more,
          events: a.rows.map((e) => ({
            seq: String(e.seq), at: new Date(e.created_at).toISOString(), action: e.action, subject_type: e.subject_type,
            by: e.actor_kind === 'member' ? (handles.get(String(e.actor_user_id)) || 'A member') : e.actor_kind === 'howdi_admin' ? 'HOWDI team' : 'System',
            role: e.subject_type === 'membership' ? e.subject_ref : null,
          })),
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

// Reverse lookup for invitations: public @username -> account id. Only used server-side; the id is never returned.
function createProfileHandleLookup(pool) {
  return async function resolveHandle(username) {
    if (!/^[A-Za-z0-9_.]{2,40}$/.test(String(username))) return null;
    const r = (await pool.query(`SELECT user_id::text AS id FROM howdi_connect_profiles WHERE lower(public_username) = lower($1) LIMIT 1`, [username])).rows[0];
    return r ? r.id : null;
  };
}

module.exports = { createOrgV8, createProfileHandleResolver, createProfileHandleLookup };
