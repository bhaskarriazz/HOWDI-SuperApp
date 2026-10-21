#!/usr/bin/env node
// HOWDI Organisation OS — versioned, reversible migration runner (Slice 0).
//
//   MIGRATION_DATABASE_URL=postgresql://howdi_migrator:...@127.0.0.1:5432/howdi_org_dev_preview \
//     node backend/scripts/migrate.cjs status | up [--to 0003] | down --to 0000 --confirm-destroy-preview
//
// Safety rules (Slice 0):
//  * Only databases whose name ends in `_preview` are accepted. Real environments need a separately approved change.
//  * The connecting account must not be SUPERUSER or BYPASSRLS; it works by SET ROLE to the owner role (howdi_org_owner).
//  * Only files in backend/migrations named NNNN_name.up.sql (each with a matching .down.sql) are applied, in order, once.
//  * The SHA-256 of each migration's up AND down file is recorded; if either changes after it was applied, the runner
//    refuses to continue. After connecting, the server-reported database name is re-checked against the _preview rule.
//  * `down` is destructive and requires --confirm-destroy-preview. Never run it against real organisation data.
//
// What `down --to 0000` does and does not undo (see docs/ORG_SLICE0_ROLLBACK.md):
//  * Removes: the six Organisation OS tables and their data, row-level security policies, ctx_* functions, triggers,
//    the app-role grants from 0002 and the seed rows from 0003.
//  * Leaves in place: the `howdi_org` schema, this runner's ledger table (howdi_org_schema_migrations, now empty of
//    those versions), the three database roles and the bootstrap's schema-level grants. Removing those is a separate,
//    manual DBA step on a _preview database only.
//  * It is not a rollback for any real environment: there, rollback means restoring a backup or shipping a forward fix.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
const OWNER_ROLE = 'howdi_org_owner';
const LEDGER = 'howdi_org.howdi_org_schema_migrations';
const LOCK_KEY = "hashtext('howdi_org_migrate')";

function fail(msg) { const e = new Error(msg); e.userFacing = true; throw e; }

function listMigrations(dir = MIGRATIONS_DIR) {
  const files = fs.readdirSync(dir);
  const ups = files.filter((f) => /^\d{4}_[a-z0-9_]+\.up\.sql$/.test(f)).sort();
  return ups.map((up) => {
    const version = up.slice(0, 4);
    const name = up.slice(5, -'.up.sql'.length);
    const down = `${version}_${name}.down.sql`;
    if (!files.includes(down)) fail(`Migration ${up} has no matching ${down}`);
    const upSql = fs.readFileSync(path.join(dir, up), 'utf8');
    const downSql = fs.readFileSync(path.join(dir, down), 'utf8');
    return { version, name, upSql, downSql, checksum: crypto.createHash('sha256').update(upSql).update('\0').update(downSql).digest('hex') };
  });
}

function assertPreviewUrl(url) {
  if (!url) fail('MIGRATION_DATABASE_URL is not set');
  let dbName;
  try { dbName = decodeURIComponent(new URL(url).pathname.replace(/^\//, '')); } catch { fail('MIGRATION_DATABASE_URL is not a valid URL'); }
  if (!/_preview$/.test(dbName)) fail(`Refusing: database "${dbName}" does not end in _preview (Slice 0 is development/staging only)`);
  return dbName;
}

async function connect(url, expectedDb) {
  const db = new Client({ connectionString: url });
  await db.connect();
  const actual = (await db.query('SELECT current_database() AS d')).rows[0].d;
  if (actual !== expectedDb || !/_preview$/.test(actual)) { await db.end(); fail(`Refusing: connected to database "${actual}", expected "${expectedDb}"`); }
  const who = (await db.query(
    `SELECT session_user AS u, r.rolsuper AS sup, r.rolbypassrls AS byp FROM pg_roles r WHERE r.rolname = session_user`)).rows[0];
  if (!who || who.sup || who.byp) { await db.end(); fail(`Refusing: migration account ${who && who.u} is SUPERUSER or BYPASSRLS`); }
  const schema = (await db.query(`SELECT nspowner::regrole::text AS owner FROM pg_namespace WHERE nspname = 'howdi_org'`)).rows[0];
  if (!schema) { await db.end(); fail('Schema howdi_org does not exist; run backend/migrations/bootstrap/org-roles-and-schema.sql first'); }
  if (schema.owner !== OWNER_ROLE) { await db.end(); fail(`Schema howdi_org is owned by ${schema.owner}, expected ${OWNER_ROLE}`); }
  await db.query(`SET ROLE ${OWNER_ROLE}`);
  await db.query(`SELECT pg_advisory_lock(${LOCK_KEY})`);
  await db.query(`CREATE TABLE IF NOT EXISTS ${LEDGER} (
    version VARCHAR(4) PRIMARY KEY, name VARCHAR(80) NOT NULL, checksum CHAR(64) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  return db;
}

async function applied(db) {
  return (await db.query(`SELECT version, name, checksum, applied_at FROM ${LEDGER} ORDER BY version`)).rows;
}

function verifyChecksums(done, all) {
  for (const row of done) {
    const m = all.find((x) => x.version === row.version);
    if (!m) fail(`Applied migration ${row.version}_${row.name} is missing from ${MIGRATIONS_DIR}`);
    if (m.checksum !== row.checksum) fail(`Checksum mismatch for ${row.version}_${row.name}: the file changed after it was applied`);
  }
}

async function run({ command, to, confirm, url = process.env.MIGRATION_DATABASE_URL, dir = MIGRATIONS_DIR, log = console.log }) {
  const dbName = assertPreviewUrl(url);
  const all = listMigrations(dir);
  const db = await connect(url, dbName);
  try {
    const done = await applied(db);
    verifyChecksums(done, all);
    const doneSet = new Set(done.map((r) => r.version));
    if (command === 'status') {
      for (const m of all) log(`${doneSet.has(m.version) ? 'applied' : 'pending'}  ${m.version}_${m.name}  ${m.checksum.slice(0, 12)}`);
      return { database: dbName, applied: done.map((r) => r.version) };
    }
    if (command === 'up') {
      const target = to || all.length && all[all.length - 1].version;
      const out = [];
      for (const m of all) {
        if (doneSet.has(m.version) || m.version > target) continue;
        await db.query('BEGIN');
        try {
          await db.query(m.upSql);
          await db.query(`INSERT INTO ${LEDGER} (version, name, checksum) VALUES ($1, $2, $3)`, [m.version, m.name, m.checksum]);
          await db.query('COMMIT');
        } catch (e) { await db.query('ROLLBACK').catch(() => {}); fail(`Migration ${m.version}_${m.name} failed and was rolled back: ${e.message}`); }
        log(`applied  ${m.version}_${m.name}`); out.push(m.version);
      }
      if (!out.length) log('nothing to apply');
      return { database: dbName, applied: out };
    }
    if (command === 'down') {
      if (!to) fail('down requires --to <version> (use --to 0000 to remove everything)');
      if (!confirm) fail('down is destructive; pass --confirm-destroy-preview to run it on this _preview database');
      const out = [];
      for (const row of [...done].reverse()) {
        if (row.version <= to) break;
        const m = all.find((x) => x.version === row.version);
        await db.query('BEGIN');
        try {
          await db.query(m.downSql);
          await db.query(`DELETE FROM ${LEDGER} WHERE version = $1`, [m.version]);
          await db.query('COMMIT');
        } catch (e) { await db.query('ROLLBACK').catch(() => {}); fail(`Down ${m.version}_${m.name} failed and was rolled back: ${e.message}`); }
        log(`reverted ${m.version}_${m.name}`); out.push(m.version);
      }
      if (!out.length) log('nothing to revert');
      return { database: dbName, reverted: out };
    }
    fail(`Unknown command "${command}" (use status, up or down)`);
  } finally {
    await db.query(`SELECT pg_advisory_unlock(${LOCK_KEY})`).catch(() => {});
    await db.end();
  }
}

module.exports = { run, listMigrations, assertPreviewUrl };

if (require.main === module) {
  const args = process.argv.slice(2);
  const command = args[0];
  const toIdx = args.indexOf('--to');
  const to = toIdx >= 0 ? args[toIdx + 1] : undefined;
  if (to !== undefined && !/^\d{4}$/.test(to)) { console.error('--to expects a 4-digit version, e.g. 0002'); process.exit(2); }
  run({ command, to, confirm: args.includes('--confirm-destroy-preview') })
    .then(() => process.exit(0))
    .catch((e) => { console.error(e.userFacing ? e.message : e); process.exit(1); });
}
