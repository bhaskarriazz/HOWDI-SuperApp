'use strict';
// Q-004 additive Shop review bootstrap. Run only through the approved secure DBA launcher.
// DATABASE_URL is inherited by this process and is never printed or passed as a process argument.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');

async function main() {
  const dsn = process.env.Q004_DSN;
  if (!dsn) throw new Error('Q004_DSN is required through the approved secure launcher');
  const parsed = new URL(dsn);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!/^howdi_[a-z0-9_]*_preview$/.test(database) || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Refusing: expected the existing loopback HOWDI *_preview database');
  }
  const target = fs.realpathSync(path.resolve(__dirname, '..'));
  const backupDir = path.resolve(target, '..', '..', 'work', 'shop-review-backup');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `before-shop-reviews-${stamp}.sql`);
  const childEnv = {
    ...process.env,
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || '5432',
    PGUSER: decodeURIComponent(parsed.username),
    PGPASSWORD: decodeURIComponent(parsed.password),
    PGDATABASE: database,
  };
  const localPgDump = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL', '16', 'bin', 'pg_dump.exe');
  const pgDump = process.env.PG_DUMP && fs.existsSync(process.env.PG_DUMP) ? process.env.PG_DUMP :
    fs.existsSync(localPgDump) ? localPgDump : 'pg_dump';
  const backup = spawnSync(pgDump, ['--schema-only', '--no-owner', '--no-privileges', '--file', backupPath], {
    env: childEnv, encoding: 'utf8', windowsHide: true,
  });
  delete childEnv.PGPASSWORD;
  if (backup.error || backup.status !== 0) {
    fs.rmSync(backupPath, { force: true });
    throw new Error(`Schema backup failed (${backup.status ?? 'pg_dump unavailable'}); no database changes were made`);
  }
  const client = new Client({ connectionString: dsn });
  try {
    await client.connect();
    const identity = (await client.query(`SELECT current_database() database, session_user, current_user,
      (SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR NOT rolcanlogin FROM pg_roles WHERE rolname='howdi_b0_runtime') runtime_unsafe`)).rows[0];
    if (identity.database !== database || identity.session_user !== 'howdi_b0_dba' || identity.current_user !== 'howdi_b0_dba' || identity.runtime_unsafe !== false) {
      throw new Error('Database identity or restricted runtime role verification failed; no database changes were made');
    }
    const sql = fs.readFileSync(path.join(target, 'schema', 'shop-reviews.sql'), 'utf8');
    await client.query(sql);
    const grants = (await client.query(`SELECT
      has_table_privilege('howdi_b0_runtime','howdi_shop_reviews','SELECT,INSERT') AS review_read_write,
      has_column_privilege('howdi_b0_runtime','howdi_shop_reviews','status','UPDATE') AS status_update,
      has_column_privilege('howdi_b0_runtime','howdi_shop_reviews','decided_at','UPDATE') AS decided_at_update,
      has_column_privilege('howdi_b0_runtime','howdi_shop_reviews','body','UPDATE') AS body_update,
      has_table_privilege('howdi_b0_runtime','howdi_shop_reviews','DELETE') AS review_delete,
      has_table_privilege('howdi_b0_runtime','howdi_shop_review_events','INSERT') AS event_insert,
      has_sequence_privilege('howdi_b0_runtime','howdi_shop_review_events_id_seq','USAGE') AS event_sequence`)).rows[0];
    if (!grants.review_read_write || !grants.status_update || !grants.decided_at_update || grants.body_update || grants.review_delete || !grants.event_insert || !grants.event_sequence) {
      throw new Error(`Least-privilege Shop review grant verification failed: ${JSON.stringify(grants)}`);
    }
    process.stdout.write(JSON.stringify({ database: identity.database, role: 'howdi_b0_runtime', schema_backup: backupPath, tables_ready: true, grants: 'verified least privilege' }) + '\n');
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((e) => { process.stderr.write(`Shop review provisioning failed: ${e.message}\n`); process.exitCode = 1; });
