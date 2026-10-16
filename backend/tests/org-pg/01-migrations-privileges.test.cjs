'use strict';
// M1–M6 migrations · P1–P7 database privileges and role safety.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Client } = require('pg');
const L = require('./lib.cjs');
const { run: migrate, assertPreviewUrl, listMigrations } = require('../../scripts/migrate.cjs');
const { createReadiness } = require('../../org/org-db.cjs');

const MIG_DIR = path.join(__dirname, '..', '..', 'migrations');

async function catalogSnapshot(where) {
  const c = new Client({ connectionString: L.APP_URL });
  await c.connect();
  try {
    const q = async (sql) => (await c.query(sql)).rows.map((r) => JSON.stringify(r)).sort();
    return {
      relations: await q(`SELECT n.nspname, c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE ${where}`),
      columns: await q(`SELECT table_schema, table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns c WHERE ${where.replace(/n\.nspname/g, 'c.table_schema')}`),
      constraints: await q(`SELECT n.nspname, conname, pg_get_constraintdef(co.oid) FROM pg_constraint co JOIN pg_namespace n ON n.oid = co.connamespace WHERE ${where}`),
    };
  } finally { await c.end(); }
}
const outsideOrg = `n.nspname NOT IN ('howdi_org', 'pg_catalog', 'information_schema', 'pg_toast') AND n.nspname NOT LIKE 'pg_temp%' AND n.nspname NOT LIKE 'pg_toast_temp%'`;

test.before(async () => { await L.resetSchema(); });

test('M1 migrations 0001–0003 apply on an empty schema and record versions with checksums', async () => {
  const r = await L.migrateCmd('up');
  assert.deepEqual(r.applied, ['0001', '0002', '0003']);
  await L.withMigrator(async (c) => {
    const rows = (await c.query(`SELECT version, checksum FROM howdi_org.howdi_org_schema_migrations ORDER BY version`)).rows;
    assert.deepEqual(rows.map((x) => x.version), ['0001', '0002', '0003']);
    for (const x of rows) assert.match(x.checksum, /^[0-9a-f]{64}$/);
    const tables = (await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'howdi_org' AND tablename <> 'howdi_org_schema_migrations' ORDER BY 1`)).rows.map((x) => x.tablename);
    assert.deepEqual(tables, ['howdi_org_audit_events', 'howdi_org_bundle_capabilities', 'howdi_org_capabilities', 'howdi_org_memberships', 'howdi_org_role_bundles', 'howdi_org_tenants']);
  });
});

test('M2 applying again changes nothing', async () => {
  const r = await L.migrateCmd('up');
  assert.deepEqual(r.applied, []);
});

test('M3 a migration file edited after it was applied is refused (checksum mismatch)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-mig-'));
  for (const f of fs.readdirSync(MIG_DIR).filter((x) => x.endsWith('.sql'))) fs.copyFileSync(path.join(MIG_DIR, f), path.join(tmp, f));
  fs.appendFileSync(path.join(tmp, '0001_org_core.up.sql'), '\n-- tampered\n');
  await assert.rejects(migrate({ command: 'status', url: L.MIGRATOR_URL, dir: tmp, log: () => {} }), /Checksum mismatch for 0001_org_core/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('M3b editing a down file after it was applied is also refused', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-mig-'));
  for (const f of fs.readdirSync(MIG_DIR).filter((x) => x.endsWith('.sql'))) fs.copyFileSync(path.join(MIG_DIR, f), path.join(tmp, f));
  fs.appendFileSync(path.join(tmp, '0002_org_rls.down.sql'), '\n-- tampered down file\n');
  await assert.rejects(migrate({ command: 'status', url: L.MIGRATOR_URL, dir: tmp, log: () => {} }), /Checksum mismatch for 0002_org_rls/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('M4 migrations change nothing outside the howdi_org schema (static scan + catalog snapshot)', async () => {
  for (const m of listMigrations(MIG_DIR)) {
    for (const sql of [m.upSql, m.downSql]) {
      const stripped = sql.replace(/--.*$/gm, '');
      for (const stmt of stripped.match(/\b(CREATE|ALTER|DROP|TRUNCATE)\s+(TABLE|INDEX|FUNCTION|TRIGGER|POLICY|SCHEMA|VIEW|SEQUENCE)\b[^;]*/gi) || []) {
        assert.match(stmt, /howdi_org\./i, `statement outside howdi_org in ${m.version}_${m.name}: ${stmt.slice(0, 80)}`);
      }
      assert.doesNotMatch(stripped, /\bpublic\./i, `${m.version}_${m.name} must not reference the public schema`);
    }
  }
  const before = await catalogSnapshot(outsideOrg);
  await L.migrateCmd('down', { to: '0000', confirm: true });
  await L.migrateCmd('up');
  const after = await catalogSnapshot(outsideOrg);
  assert.deepEqual(after, before);
});

test('M5 the runtime role is not SUPERUSER, has no BYPASSRLS and owns no organisation object', async () => {
  const c = new Client({ connectionString: L.APP_URL });
  await c.connect();
  try {
    const r = (await c.query(`SELECT current_user AS u, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = current_user`)).rows[0];
    assert.equal(r.u, 'howdi_app');
    assert.equal(r.rolsuper, false); assert.equal(r.rolbypassrls, false); assert.equal(r.rolcreaterole, false); assert.equal(r.rolcreatedb, false);
    const owned = (await c.query(`SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'howdi_org' AND pg_get_userbyid(c.relowner) = current_user`)).rows[0].n;
    assert.equal(owned, 0);
    const forced = (await c.query(`SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'howdi_org' AND c.relrowsecurity AND c.relforcerowsecurity ORDER BY 1`)).rows.map((x) => x.relname);
    assert.deepEqual(forced, ['howdi_org_audit_events', 'howdi_org_memberships', 'howdi_org_tenants']);
    assert.deepEqual(await createReadiness({ query: (s, p) => c.query(s, p) }, { ttlMs: 0 })(), { ok: true });
  } finally { await c.end(); }
});

test('M6 the runner refuses databases that do not end in _preview, and destructive down without confirmation', async () => {
  assert.throws(() => assertPreviewUrl('postgresql://u:p@127.0.0.1:5432/howdi_production'), /does not end in _preview/);
  assert.throws(() => assertPreviewUrl('postgresql://u:p@127.0.0.1:5432/howdi_staging'), /does not end in _preview/);
  await assert.rejects(L.migrateCmd('down', { to: '0000' }), /destructive/);
});

async function asApp(sql) {
  const c = new Client({ connectionString: L.APP_URL });
  await c.connect();
  try { return await c.query(sql); } finally { await c.end(); }
}

test('P1 the runtime role cannot CREATE anything in the howdi_org schema', async () => {
  await assert.rejects(asApp(`CREATE TABLE howdi_org.squatter (x int)`), /permission denied for schema howdi_org/);
  await assert.rejects(asApp(`CREATE FUNCTION howdi_org.f() RETURNS int LANGUAGE sql AS 'SELECT 1'`), /permission denied for schema howdi_org/);
});

test('P2 the runtime role cannot ALTER organisation tables or their row-level security', async () => {
  await assert.rejects(asApp(`ALTER TABLE howdi_org.howdi_org_tenants ADD COLUMN x int`), /must be owner/);
  await assert.rejects(asApp(`ALTER TABLE howdi_org.howdi_org_memberships DISABLE ROW LEVEL SECURITY`), /must be owner/);
  await assert.rejects(asApp(`ALTER TABLE howdi_org.howdi_org_audit_events DISABLE TRIGGER ALL`), /must be owner/);
});

test('P3 the runtime role cannot DROP or TRUNCATE organisation tables', async () => {
  await assert.rejects(asApp(`DROP TABLE howdi_org.howdi_org_audit_events`), /must be owner/);
  await assert.rejects(asApp(`TRUNCATE howdi_org.howdi_org_tenants`), /permission denied/);
});

test('P4 the runtime role cannot take ownership or act as the owner or migrator', async () => {
  await assert.rejects(asApp(`ALTER TABLE howdi_org.howdi_org_tenants OWNER TO howdi_app`), /must be owner/);
  await assert.rejects(asApp(`SET ROLE howdi_org_owner`), /permission denied to set role/);
  await assert.rejects(asApp(`SET ROLE howdi_migrator`), /permission denied to set role/);
});

test('P5 the runtime role cannot read the migration ledger or create roles', async () => {
  await assert.rejects(asApp(`SELECT * FROM howdi_org.howdi_org_schema_migrations`), /permission denied/);
  await assert.rejects(asApp(`CREATE ROLE intruder`), /permission denied to create role/);
});

test('P6 a decoy table in the public schema cannot shadow organisation tables (all SQL is schema-qualified)', async () => {
  const src = ['org-db.cjs', 'org-tenants.cjs', 'org-audit.cjs', 'org-routes-v8.cjs', 'org-admin-api-v1.cjs']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'org', f), 'utf8')).join('\n');
  const unqualified = src.match(/\b(FROM|JOIN|INTO|UPDATE)\s+howdi_org_[a-z_]+/g) || [];
  assert.deepEqual(unqualified, [], 'every organisation table reference must be written as howdi_org.<table>');
});

test('P7 organisation routes refuse to run when connected as a superuser', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL not provided' }, async () => {
  const c = new Client({ connectionString: L.SUPER_URL });
  await c.connect();
  try { assert.deepEqual(await createReadiness({ query: (s, p) => c.query(s, p) }, { ttlMs: 0 })(), { ok: false, reason: 'runtime database role is SUPERUSER or BYPASSRLS' }); }
  finally { await c.end(); }
});

test('P8 development admin roles fail closed outside an explicit development/test setting, whatever identities are configured', () => {
  const { devAdminRoles } = require('../../org/org-admin-api-v1.cjs');
  const ids = 'test.lead=org_supervisor|org_reviewer';
  const lead = { username: 'test.lead' };
  for (const env of [
    { NODE_ENV: 'production', HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: ids },
    { NODE_ENV: 'PRODUCTION', HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: ids },
    { HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: ids },
    { NODE_ENV: 'staging', HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: ids },
    { NODE_ENV: 'development', HOWDI_ORG_ADMIN_DEV_IDENTITIES: ids },
    { NODE_ENV: 'development', HOWDI_ORG_ADMIN_DEV: 'true', HOWDI_ORG_ADMIN_DEV_IDENTITIES: ids },
  ]) assert.deepEqual(devAdminRoles(env)(lead), [], JSON.stringify(env));
  // The old shared mapping (every named admin got the same roles) is gone.
  assert.deepEqual(devAdminRoles({ NODE_ENV: 'development', HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_ROLES: 'org_supervisor' })({ username: 'admin' }), []);
});

test('P10 development admin roles map only explicitly configured test identities', () => {
  const { devAdminRoles, parseDevIdentities } = require('../../org/org-admin-api-v1.cjs');
  const env = { NODE_ENV: 'test', HOWDI_ORG_ADMIN_DEV: '1',
    HOWDI_ORG_ADMIN_DEV_IDENTITIES: 'test.reviewer=org_reviewer; test.lead=org_supervisor|org_auditor|not_a_role ;admin=org_supervisor;ops.lead=org_supervisor;test.bad=;Test.Upper=org_auditor;test.x=org_auditor=extra' };
  const rolesFor = devAdminRoles(env);
  assert.deepEqual(rolesFor({ username: 'test.reviewer' }), ['org_reviewer']);
  assert.deepEqual(rolesFor({ username: 'test.lead' }), ['org_supervisor', 'org_auditor']);
  for (const username of ['admin', 'ops.lead', 'test.bad', 'Test.Upper', 'test.x', 'test.unlisted', 'test.reviewer ', '', undefined]) {
    assert.deepEqual(rolesFor({ username }), [], `no roles for ${JSON.stringify(username)}`);
  }
  assert.deepEqual(rolesFor(null), []);
  assert.deepEqual([...parseDevIdentities(env.HOWDI_ORG_ADMIN_DEV_IDENTITIES).keys()].sort(), ['test.lead', 'test.reviewer']);
  // A returned role list is a copy: callers cannot widen another session's roles.
  rolesFor({ username: 'test.reviewer' }).push('org_supervisor');
  assert.deepEqual(rolesFor({ username: 'test.reviewer' }), ['org_reviewer']);
  assert.deepEqual(devAdminRoles({ NODE_ENV: 'development', HOWDI_ORG_ADMIN_DEV: '1' })({ username: 'test.reviewer' }), [], 'nothing configured, nothing mapped');
});

test('P9 routes refuse to run if the runtime role is made a member of the owner role', { skip: !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL not provided' }, async () => {
  const s = new Client({ connectionString: L.SUPER_URL });
  await s.connect();
  try {
    await s.query('GRANT howdi_org_owner TO howdi_app');
    const c = new Client({ connectionString: L.APP_URL });
    await c.connect();
    try {
      assert.deepEqual(await createReadiness({ query: (q, p) => c.query(q, p) }, { ttlMs: 0 })(), { ok: false, reason: 'runtime role is a member of the owner or a privileged role' });
    } finally { await c.end(); }
  } finally { await s.query('REVOKE howdi_org_owner FROM howdi_app'); await s.end(); }
});
