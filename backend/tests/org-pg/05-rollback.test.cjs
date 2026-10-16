'use strict';
// R1–R4 rollback, re-apply, backup/restore drill and lifecycle refusal.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { Client } = require('pg');
const L = require('./lib.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
const { verifyChain } = require('../../org/org-audit.cjs');

async function orgSnapshot() {
  return L.withMigrator(async (c) => {
    const q = async (sql) => (await c.query(sql)).rows.map((r) => JSON.stringify(r)).sort();
    return {
      relations: await q(`SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'howdi_org'`),
      functions: await q(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'howdi_org'`),
      policies: await q(`SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'howdi_org'`),
      grants: await q(`SELECT table_name, privilege_type, grantee FROM information_schema.role_table_grants WHERE table_schema = 'howdi_org' AND grantee = 'howdi_app'`),
    };
  });
}

test('R1 down 0003 → 0001 restores the howdi_org schema contents to their post-bootstrap state; the schema, ledger and roles remain', async () => {
  await L.resetSchema();
  await L.migrateCmd('status'); // creates only the runner's ledger
  const before = await orgSnapshot();
  await L.migrateCmd('up');
  assert.notDeepEqual(await orgSnapshot(), before);
  const r = await L.migrateCmd('down', { to: '0000', confirm: true });
  assert.deepEqual(r.reverted, ['0003', '0002', '0001']);
  assert.deepEqual(await orgSnapshot(), before);
  // What down deliberately does NOT remove (documented in docs/ORG_SLICE0_ROLLBACK.md):
  await L.withMigrator(async (c) => {
    const one = async (sql, p = []) => (await c.query(sql, p)).rows;
    assert.equal((await one(`SELECT 1 FROM pg_namespace WHERE nspname = 'howdi_org'`)).length, 1, 'schema remains');
    const rels = (await one(`SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'howdi_org' AND c.relkind IN ('r','p','v','m','S','f') ORDER BY 1`)).map((r) => r.relname);
    assert.ok(rels.includes('howdi_org_schema_migrations'), 'runner ledger remains');
    assert.deepEqual(rels.filter((x) => !x.startsWith('howdi_org_schema_migrations')), [], 'nothing but the ledger (and its own sequence/index objects) remains');
    assert.equal((await one(`SELECT count(*)::int n FROM howdi_org.howdi_org_schema_migrations WHERE version IN ('0001','0002','0003')`))[0].n, 0, 'ledger no longer lists 0001-0003');
    assert.equal((await one(`SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'howdi_org'`))[0].n, 0, 'no functions remain');
    assert.equal((await one(`SELECT count(*)::int n FROM pg_roles WHERE rolname IN ('howdi_org_owner','howdi_migrator','howdi_app')`))[0].n, 3, 'roles remain');
  });
});

test('R2 up again after down succeeds and isolation works again', async () => {
  const r = await L.migrateCmd('up');
  assert.deepEqual(r.applied, ['0001', '0002', '0003']);
  const pool = L.appPool(3);
  try {
    const S = await L.seed(pool);
    const h = await L.startHarness(pool);
    try {
      const own = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': S.A }) });
      assert.equal(own.status, 200);
      const other = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': S.B }) });
      assert.equal(other.status, 403);
    } finally { await h.close(); }
  } finally { await pool.end(); }
});

test('R3 a backup of organisation data restores cleanly and its audit chains still verify', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL not provided (backup/restore needs privileged dump access)' }, async () => {
  const dump = execFileSync('pg_dump', ['--schema=howdi_org', '--format=custom', '--no-owner', '--no-privileges', L.SUPER_URL], { maxBuffer: 64 * 1024 * 1024 });
  const s = new Client({ connectionString: L.SUPER_URL });
  await s.connect();
  let before;
  try {
    before = (await s.query(`SELECT tenant_id::text, count(*)::int AS n FROM howdi_org.howdi_org_audit_events GROUP BY 1 ORDER BY 1`)).rows;
    // Restore drill on the same disposable database: remove the organisation schema, then restore it from the dump.
    await s.query(`DROP SCHEMA howdi_org CASCADE`);
  } finally { await s.end(); }
  execFileSync('pg_restore', ['--no-owner', '--no-privileges', '-d', L.SUPER_URL], { input: dump });
  // Re-apply ownership and grants exactly as the bootstrap and migrations define them.
  const fix = new Client({ connectionString: L.SUPER_URL });
  await fix.connect();
  try {
    await fix.query(`ALTER SCHEMA howdi_org OWNER TO howdi_org_owner`);
    for (const r of (await fix.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'howdi_org'`)).rows) await fix.query(`ALTER TABLE howdi_org."${r.tablename}" OWNER TO howdi_org_owner`);
    for (const r of (await fix.query(`SELECT p.oid::regprocedure::text AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'howdi_org'`)).rows) await fix.query(`ALTER FUNCTION ${r.sig} OWNER TO howdi_org_owner`);
    await fix.query(`REVOKE ALL ON SCHEMA howdi_org FROM PUBLIC; GRANT USAGE ON SCHEMA howdi_org TO howdi_migrator, howdi_app`);
  } finally { await fix.end(); }
  const fs = require('fs'); const path = require('path');
  const stmts = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', '0002_org_rls.up.sql'), 'utf8')
    .replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter((x) => /^(GRANT|REVOKE)\b/.test(x));
  await L.withMigrator(async (c) => { for (const st of stmts) await c.query(st); });
  const pool = L.appPool(2);
  try {
    const db = createOrgDb(pool);
    const after = await db.asAdmin('restore.drill', async (q) => (await q.query(`SELECT tenant_id::text, count(*)::int AS n FROM howdi_org.howdi_org_audit_events GROUP BY 1 ORDER BY 1`)).rows);
    assert.deepEqual(after, before);
    for (const r of after) {
      const v = await db.asAdmin('restore.drill', (q) => verifyChain(q, r.tenant_id));
      assert.equal(v.ok, true, `tenant ${r.tenant_id}: ${JSON.stringify(v)}`);
    }
  } finally { await pool.end(); }
});

test('R4 an illegal lifecycle transition is refused with a reason and writes no audit event', async () => {
  const pool = L.appPool(2);
  try {
    const db = createOrgDb(pool);
    const app = await L.T.createTenantApplication(db, { userId: L.U.outsider, kind: 'store', displayName: 'Lifecycle Store (example)' });
    const sup = { username: 'test.sup', roles: ['org_supervisor'] };
    const count = () => db.asAdmin('t', async (q) => (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_audit_events e JOIN howdi_org.howdi_org_tenants t ON t.id = e.tenant_id WHERE t.public_code = $1`, [app.code])).rows[0].n);
    const before = await count();
    await assert.rejects(L.T.transitionTenant(db, { admin: sup, code: app.code, to: 'active', reasonCode: L.RC('active'), expectedStatus: 'applied', idempotencyKey: 'r4-illegal-key-000001' }),
      (e) => e.code === 'ILLEGAL_TRANSITION' && /from applied to active/.test(e.message));
    await L.T.transitionTenant(db, { admin: sup, code: app.code, to: 'under_verification', reasonCode: L.RC('under_verification'), expectedStatus: 'applied', idempotencyKey: 'r4-start-key-0000001' });
    await L.T.transitionTenant(db, { admin: sup, code: app.code, to: 'rejected', reasonCode: 'documents_invalid', expectedStatus: 'under_verification', idempotencyKey: 'r4-reject-key-000001' });
    await assert.rejects(L.T.transitionTenant(db, { admin: sup, code: app.code, to: 'active', reasonCode: L.RC('active'), expectedStatus: 'rejected', idempotencyKey: 'r4-reopen-key-000001' }), (e) => e.code === 'ILLEGAL_TRANSITION');
    assert.equal(await count(), before + 2);
  } finally { await pool.end(); }
});
