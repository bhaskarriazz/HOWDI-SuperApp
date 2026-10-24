'use strict';
// Organisation OS Slice 0 — shared test harness.
//
// Required environment (disposable databases only; names must end in _preview):
//   ORG_TEST_APP_URL       postgresql://howdi_app:...@127.0.0.1:5432/<db>_preview        (runtime role)
//   ORG_TEST_MIGRATOR_URL  postgresql://howdi_migrator:...@127.0.0.1:5432/<db>_preview   (migration role)
// Optional:
//   ORG_TEST_SUPERUSER_URL privileged URL for the same database, used only by the backup/restore drill (R3) and the
//                          "routes refuse to run as a superuser" check. Tests that need it are skipped without it.
//
// The harness does NOT start backend/server.js (which creates the existing tables at boot). It mounts only the
// Organisation OS modules on a local HTTP server, with test doubles for the customer session, the admin session and
// @handle lookup. Everything below the HTTP layer — services, SQL, row-level security, grants — is the real code.
const http = require('http');
const { Pool, Client } = require('pg');
const { run: migrate } = require('../../scripts/migrate.cjs');
const { createOrgDb, createReadiness } = require('../../org/org-db.cjs');
const { createOrgV8 } = require('../../org/org-routes-v8.cjs');
const { createOrgAdminApiV1, ROLES } = require('../../org/org-admin-api-v1.cjs');
const T = require('../../org/org-tenants.cjs');

const APP_URL = process.env.ORG_TEST_APP_URL;
const MIGRATOR_URL = process.env.ORG_TEST_MIGRATOR_URL;
const SUPER_URL = process.env.ORG_TEST_SUPERUSER_URL || '';
for (const [k, v] of [['ORG_TEST_APP_URL', APP_URL], ['ORG_TEST_MIGRATOR_URL', MIGRATOR_URL]]) {
  if (!v) throw new Error(`${k} is required`);
  if (!/_preview$/.test(new URL(v).pathname)) throw new Error(`${k} must point at a database ending in _preview`);
}

// Fictional people (HOWDI account ids are test values only) and their public handles.
const U = {
  lakshmi: '1001', ravi_catalog: '1002', swathi_mgr: '1003', ended: '1004', suspended: '1005', invited: '1006',
  arjun: '2001', naresh_mgr: '2002', shared: '3001', cora: '4001', applicant: '5001', outsider: '9001',
};
const HANDLES = new Map(Object.entries({
  [U.lakshmi]: '@lakshmi', [U.ravi_catalog]: '@ravi', [U.swathi_mgr]: '@swathi', [U.ended]: '@former', [U.suspended]: '@paused',
  [U.invited]: '@newbie', [U.arjun]: '@arjun', [U.naresh_mgr]: '@naresh', [U.shared]: '@meena', [U.cora]: '@cora',
  [U.applicant]: '@applicant', [U.outsider]: '@outsider',
}));
const resolveHandles = async (ids) => new Map(ids.filter((i) => HANDLES.has(String(i))).map((i) => [String(i), HANDLES.get(String(i))]));

const quiet = () => {};
// Scope of THIS suite: the Organisation OS core on its own, so it applies only its own migrations (0001-0003) from a copy of the
// migrations directory. Later migrations that build on the core (0004+ School OS) are verified by their own suite
// (backend/tests/school-pg), which applies the full set. The static scans in M4 still read the real directory, so every
// migration in the repository — school ones included — is checked for touching anything outside the howdi_org schema.
const SLICE0_LAST = '0003';
const SLICE0_DIR = (() => {
  const fsx = require('fs'); const pathx = require('path'); const osx = require('os');
  const src = pathx.join(__dirname, '..', '..', 'migrations');
  const dir = fsx.mkdtempSync(pathx.join(osx.tmpdir(), 'org-slice0-migrations-'));
  for (const f of fsx.readdirSync(src)) {
    if (!/^\d{4}_.*\.(up|down)\.sql$/.test(f) || (f.slice(0, 4) > SLICE0_LAST && !String(process.env.ORG_TEST_INCLUDE_MIGRATIONS || '').split(',').includes(f.slice(0, 4)))) continue;
    fsx.copyFileSync(pathx.join(src, f), pathx.join(dir, f));
  }
  return dir;
})();
const migrateCmd = (command, extra = {}) => migrate({ command, url: MIGRATOR_URL, dir: SLICE0_DIR, log: quiet, ...extra });

async function withMigrator(fn) {
  const c = new Client({ connectionString: MIGRATOR_URL });
  await c.connect();
  try { await c.query('SET ROLE howdi_org_owner'); return await fn(c); } finally { await c.end(); }
}

// Test-only reset: drops every object inside howdi_org (as the owner), leaving the schema created by the bootstrap.
async function resetSchema() {
  await withMigrator(async (c) => {
    for (const r of (await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'howdi_org'`)).rows) {
      await c.query(`DROP TABLE IF EXISTS howdi_org."${r.tablename}" CASCADE`);
    }
    for (const r of (await c.query(`SELECT p.oid::regprocedure::text AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'howdi_org'`)).rows) {
      await c.query(`DROP FUNCTION IF EXISTS ${r.sig} CASCADE`);
    }
  });
}
async function freshMigrated() { await resetSchema(); await migrateCmd('up'); }

function appPool(max = 5) { return new Pool({ connectionString: APP_URL, max }); }

// Seeds three fictional organisations through the real service layer:
//   A "Lakshmi's Stitches (example)" active: owner lakshmi, catalog ravi, manager swathi, manager meena (shared),
//     ended former, suspended paused, invited newbie
//   B "Arjun Crafts (example)" active: owner arjun, manager naresh, manager meena (shared)
//   C "Cora Bakes (example)" suspended: owner cora
//   D an application still in 'applied' state (applicant)
async function seed(pool) {
  const db = createOrgDb(pool);
  const sup = { username: 'test.supervisor', roles: ['org_supervisor'] };
  let n = 0;
  const key = () => `seed-key-${String(++n).padStart(4, '0')}-xxxxxxxx`;
  async function activate(code) {
    let s = 'applied';
    for (const to of ['under_verification', 'approved', 'provisioned', 'handed_over', 'active']) {
      await T.transitionTenant(db, { admin: sup, code, to, reasonCode: RC(to), expectedStatus: s, idempotencyKey: key() });
      s = to;
    }
  }
  const A = (await T.createTenantApplication(db, { userId: U.lakshmi, kind: 'store', displayName: "Lakshmi's Stitches (example)" })).code;
  const B = (await T.createTenantApplication(db, { userId: U.arjun, kind: 'store', displayName: 'Arjun Crafts (example)' })).code;
  const C = (await T.createTenantApplication(db, { userId: U.cora, kind: 'store', displayName: 'Cora Bakes (example)' })).code;
  const D = (await T.createTenantApplication(db, { userId: U.applicant, kind: 'store', displayName: 'Applicant Store (example)' })).code;
  await activate(A); await activate(B); await activate(C);
  await T.transitionTenant(db, { admin: sup, code: C, to: 'suspended', reasonCode: RC('suspended'), expectedStatus: 'active', idempotencyKey: key() });

  const ctxA = await T.resolveSpace(db, U.lakshmi, A);
  const ctxB = await T.resolveSpace(db, U.arjun, B);
  const add = async (ctx, userId, role, finalStatus) => {
    await T.addMembership(db, ctx, { userId, role });
    if (finalStatus === 'invited') return;
    await T.setMembershipStatus(db, ctx, { userId, role, to: 'active' });
    if (finalStatus === 'suspended' || finalStatus === 'ended') await T.setMembershipStatus(db, ctx, { userId, role, to: finalStatus });
  };
  await add(ctxA, U.ravi_catalog, 'catalog', 'active');
  await add(ctxA, U.swathi_mgr, 'manager', 'active');
  await add(ctxA, U.shared, 'manager', 'active');
  await add(ctxA, U.ended, 'packing', 'ended');
  await add(ctxA, U.suspended, 'manager', 'suspended');
  await add(ctxA, U.invited, 'delivery', 'invited');
  await add(ctxB, U.naresh_mgr, 'manager', 'active');
  await add(ctxB, U.shared, 'manager', 'active');
  return { A, B, C, D, db };
}

// Local HTTP server with only the Organisation OS modules mounted.
//   x-test-session: <userId> | revoked          customer session double
//   x-test-admin: <username>                     named admin session double
//   x-test-admin-roles: org_reviewer,...         that admin's roles (test double for the future per-person roles)
//   x-howdi-admin-token: <anything>              the legacy shared admin token (must always be refused)
async function startHarness(pool, { ready } = {}) {
  const viewer = async (req) => {
    const s = req.headers['x-test-session'];
    return s && /^[1-9]\d*$/.test(String(s)) ? { id: Number(s) } : null;
  };
  const getAdminSession = async (req) => {
    const named = req.headers['x-test-admin'];
    // Reviewer identity double: x-test-admin-links = linked customer ids (comma); x-test-admin-link-status = verified | unverified | unavailable.
    // Without these headers the reviewer is linked to an account unrelated to every test organisation (independent).
    if (named) return { username: String(named), viaSharedToken: false,
      links: String(req.headers['x-test-admin-links'] || '999999').split(',').map((x) => x.trim()).filter(Boolean),
      linkStatus: String(req.headers['x-test-admin-link-status'] || 'verified') };
    if (req.headers['x-howdi-admin-token']) return { username: 'shared-token', viaSharedToken: true };
    return null;
  };
  const adminRoles = () => [];
  const rolesByReq = new WeakMap();
  const orgReady = ready || createReadiness(pool, { ttlMs: 0 });
  const resolveHandle = async (h) => { for (const [id, v] of HANDLES) if (v.toLowerCase() === `@${h}`.toLowerCase()) return id; return null; };
  // Representative phone verification double: the code 2468 is "right", anything else is wrong; issuing always succeeds.
  const contact = { issue: async () => ({ ok: true, codeLength: 4 }), verify: async (_uid, code) => code === '2468' };
  // People foundation doubles: phone / e-mail directory of the fictional people, their own contacts, and captured invitation codes.
  const CONTACTS = new Map(Object.entries({ [U.lakshmi]: { phone: '9000001001', email: 'lakshmi@example.test' }, [U.cora]: { phone: '9000004001', email: 'cora@example.test' }, [U.outsider]: { phone: '9000009001', email: 'outsider@example.test' }, [U.arjun]: { phone: '9000002001', email: null } }));
  const delivered = [];
  const findUser = async ({ handle, phone, email }) => { if (handle) return resolveHandle(String(handle).replace(/^@/, '')); for (const [id, c] of CONTACTS) { if (phone && c.phone === phone) return id; if (email && c.email === email) return id; } return null; };
  const myContacts = async (uid) => CONTACTS.get(String(uid)) || {};
  const deliver = async (d) => { delivered.push(d); };
  const member = createOrgV8({ pool, viewer, resolveHandles, resolveHandle, ready: orgReady, contact, findUser, myContacts, deliver });
  const admin = createOrgAdminApiV1({ pool, getAdminSession: async (req) => { const s = await getAdminSession(req); if (s) rolesByReq.set(s, String(req.headers['x-test-admin-roles'] || '').split(',').filter((r) => ROLES.includes(r))); return s; },
    adminRoles: (s) => rolesByReq.get(s) || adminRoles(s), resolveHandles, resolveHandle, ready: orgReady,
    reviewerIdentity: async (s) => { if (!s || s.linkStatus === 'unavailable') throw new Error('UNAVAILABLE'); return { status: s.linkStatus, userIds: s.links }; } });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    if (await member.handle(req, res, url)) return;
    if (await admin.handle(req, res, url)) return;
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const responses = [];
  async function call(method, path, { headers = {}, body } = {}) {
    const h = { ...headers };
    if (body !== undefined) h['content-type'] = 'application/json';
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { json = null; }
    responses.push({ path, status: r.status, json });
    return { status: r.status, json, text, headers: Object.fromEntries(r.headers.entries()) };
  }
  return { call, responses, delivered, CONTACTS, close: () => new Promise((r) => server.close(r)) };
}

const asMember = (userId, extra = {}) => ({ 'x-test-session': String(userId), ...extra });
const asAdmin = (roles, name = 'test.admin') => ({ 'x-test-admin': name, 'x-test-admin-roles': roles.join(',') });

// Fails if any response contains an internal identifier field or a raw internal user id value.
function findLeaks(responses) {
  const bad = new Set(['id', 'user_id', 'tenant_id', 'bundle_id', 'actor_user_id', 'created_by_user_id', 'invited_by_user_id', 'subject_user_id']);
  const ids = new Set(Object.values(U));
  const leaks = [];
  const walk = (v, where) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where}[${i}]`)); return; }
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { if (bad.has(k)) leaks.push(`${where}.${k}`); walk(x, `${where}.${k}`); } return; }
    if ((typeof v === 'string' || typeof v === 'number') && ids.has(String(v))) leaks.push(`${where}=${v}`);
  };
  for (const r of responses) walk(r.json, r.path);
  return leaks;
}

const RC = (to) => T.REASON_CODES[to][0]; // first listed reason code for a target status

// The reviewer's conflict-of-interest declaration every approval must carry (org-admin-api-v1 COI_DECLARATION).
const DECL = { no_conflict: true, version: 'coi-2026-10' };
const NEEDS_DECL = (to) => ['approved', 'rejected', 'correction_requested'].includes(to); // org-admin-api-v1 DECLARED_DECISIONS
module.exports = {
  RC, DECL, NEEDS_DECL,
  APP_URL, MIGRATOR_URL, SUPER_URL, U, HANDLES, resolveHandles, migrateCmd, SLICE0_DIR, SLICE0_LAST, withMigrator, resetSchema, freshMigrated,
  appPool, seed, startHarness, asMember, asAdmin, findLeaks, T,
};
