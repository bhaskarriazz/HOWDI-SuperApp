'use strict';
// Organisation OS — scoped database access.
//
// Every Organisation OS query runs inside one transaction whose row-level-security context is set with
// set_config(..., is_local => true). The context therefore ends with the transaction and can never leak to the next
// request that reuses the pooled connection. Values come only from verified server-side state (session, membership,
// admin session) — never from request bodies, query strings or headers directly.

class OrgError extends Error {
  constructor(http, code, message) { super(message); this.http = http; this.code = code; }
}

const SCOPES = new Set(['user', 'tenant', 'admin']);
const isId = (v) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) || (typeof v === 'string' && /^[1-9]\d{0,18}$/.test(v));

// Serialize membership changes within one tenant so concurrent owner demotions
// cannot both pass a last-owner check. The lock is transaction-scoped and does
// not require broad tenant-row update privileges under RLS.
async function lockTenantMembershipChanges(q, tenantId) {
  if (!isId(tenantId)) throw new OrgError(404, 'NOT_FOUND', 'Organisation not found.');
  await q.query(`SELECT pg_advisory_xact_lock(hashtextextended('howdi_org_membership:' || $1::text, 0))`, [String(tenantId)]);
}

async function setScope(client, scope, ctx = {}) {
  if (!SCOPES.has(scope)) throw new Error(`invalid org scope ${scope}`);
  const tenantId = ctx.tenantId == null ? '' : String(ctx.tenantId);
  const userId = ctx.userId == null ? '' : String(ctx.userId);
  const admin = ctx.admin == null ? '' : String(ctx.admin);
  if (scope === 'user' && !isId(userId)) throw new Error('user scope requires a verified user id');
  if (scope === 'tenant' && !isId(tenantId)) throw new Error('tenant scope requires a verified tenant id');
  if (scope === 'tenant' && userId && !isId(userId)) throw new Error('tenant scope user id is invalid');
  if (scope === 'admin' && !/^[A-Za-z0-9_.@:-]{1,80}$/.test(admin)) throw new Error('admin scope requires a verified admin username');
  await client.query(
    `SELECT set_config('howdi_org.scope', $1, true), set_config('howdi_org.tenant_id', $2, true),
            set_config('howdi_org.user_id', $3, true), set_config('howdi_org.admin', $4, true)`,
    [scope, scope === 'admin' ? '' : tenantId, userId, scope === 'admin' ? admin : '']);
}

function createOrgDb(pool) {
  async function inScope(scope, ctx, fn) {
    if (!pool) throw new OrgError(503, 'ORG_NOT_READY', 'Organisation features are not available yet.');
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      await setScope(client, scope, ctx);
      const q = {
        query: (text, params) => client.query(text, params),
        setScope: (s, c) => setScope(client, s, c),
      };
      const out = await fn(q);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      // If even ROLLBACK fails, the connection's state is unknown: destroy it instead of returning it to the pool.
      await client.query('ROLLBACK').catch(() => { broken = true; });
      throw e;
    } finally {
      client.release(broken);
    }
  }
  return {
    asUser: (userId, fn) => inScope('user', { userId }, fn),
    asTenant: (ctx, fn) => inScope('tenant', { tenantId: ctx.tenantId, userId: ctx.userId }, fn),
    asAdmin: (admin, fn) => inScope('admin', { admin }, fn),
  };
}

// Readiness: Organisation OS routes stay disabled (503) unless the database is migrated and the runtime role is safe.
function createReadiness(pool, { ttlMs = 60000 } = {}) {
  let cached = null;
  async function check() {
    const r = (await pool.query(`
      SELECT r.rolsuper AS sup, r.rolbypassrls AS byp, r.rolcreatedb AS createdb, r.rolcreaterole AS createrole, r.rolreplication AS repl,
             (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'howdi_org' AND c.relrowsecurity AND c.relforcerowsecurity
                 AND c.relname IN ('howdi_org_tenants', 'howdi_org_memberships', 'howdi_org_audit_events'))::int AS forced,
             (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'howdi_org' AND pg_get_userbyid(c.relowner) = current_user)::int AS owned_by_app,
             (SELECT count(*) FROM howdi_org.howdi_org_capabilities)::int AS caps,
             pg_has_role(current_user, 'howdi_org_owner', 'MEMBER') AS is_owner_member,
             EXISTS (SELECT 1 FROM pg_roles x WHERE (x.rolsuper OR x.rolbypassrls OR x.rolcreatedb OR x.rolcreaterole OR x.rolreplication)
                       AND x.rolname <> current_user AND pg_has_role(current_user, x.oid, 'MEMBER')) AS privileged_member
      FROM pg_roles r WHERE r.rolname = current_user`)).rows[0];
    if (!r) return { ok: false, reason: 'runtime role not found' };
    if (r.sup || r.byp) return { ok: false, reason: 'runtime database role is SUPERUSER or BYPASSRLS' };
    // The runtime role must not be able to create databases or roles or open replication connections (directly, or by
    // switching to a role it belongs to): none of these is needed to serve requests, and each widens the blast radius.
    if (r.createdb || r.createrole || r.repl) return { ok: false, reason: 'runtime database role has CREATEDB, CREATEROLE or REPLICATION' };
    if (r.forced !== 3) return { ok: false, reason: 'row-level security is not forced on all organisation tables' };
    if (r.owned_by_app !== 0) return { ok: false, reason: 'runtime role owns organisation objects' };
    if (r.is_owner_member || r.privileged_member) return { ok: false, reason: 'runtime role is a member of the owner or a privileged role' };
    if (r.caps < 1) return { ok: false, reason: 'organisation seed data missing' };
    return { ok: true };
  }
  return async function ready() {
    if (!pool) return { ok: false, reason: 'organisation database connection not configured' };
    if (cached && Date.now() - cached.at < ttlMs) return cached.value;
    let value;
    try { value = await check(); } catch (e) { value = { ok: false, reason: 'organisation tables not migrated' }; }
    cached = { at: Date.now(), value };
    return value;
  };
}

module.exports = { createOrgDb, createReadiness, setScope, lockTenantMembershipChanges, OrgError, isId };
