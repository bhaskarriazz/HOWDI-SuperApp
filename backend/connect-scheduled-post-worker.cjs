'use strict';

const { previewFeatureEnabled } = require('./preview-db-gate.cjs');

const WORKER_ROLE = 'howdi_connect_schedule_worker';
const MAX_BATCH = 25;
const INSTALLATION = `
  SELECT current_database() AS database, d.oid::text AS database_oid,
    session_user AS login_role, current_user AS runtime_role,
    host(inet_server_addr()) AS server_host, inet_server_port() AS server_port,
    (r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid)) AS restricted
  FROM pg_catalog.pg_database d
  JOIN pg_catalog.pg_roles r ON r.rolname = current_user
  WHERE d.datname = current_database()`;
const PUBLISH_BATCH = 'SELECT public.howdi_connect_publish_due_v1($1::integer) AS published';

function validInstallation(row, database, oid) {
  return row?.database === database && row.database_oid === oid
    && row.login_role === WORKER_ROLE && row.runtime_role === WORKER_ROLE && row.restricted === true
    && row.server_host === '127.0.0.1' && row.server_port === 55433;
}

// One bounded tick for an independently supervised worker using a dedicated
// pool. Merely importing this module never connects or starts a timer.
function createScheduledPostWorker({ pool, env = process.env }) {
  let running = false;

  async function runOnce({ limit = 10 } = {}) {
    const database = env.HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE;
    const oid = env.HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE_OID;
    if (!previewFeatureEnabled(env, database, 'HOWDI_CONNECT_SCHEDULE_WORKER')) {
      return { status: 'disabled', code: 'SCHEDULE_WORKER_DISABLED' };
    }
    if (typeof oid !== 'string' || !/^[1-9]\d{0,9}$/.test(oid)
      || !Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
      return { status: 'blocked', code: 'SCHEDULE_WORKER_CONFIGURATION_INVALID' };
    }
    if (running) return { status: 'skipped', code: 'SCHEDULE_WORKER_BUSY' };
    running = true;

    let db;
    let poisoned;
    try {
      db = await pool.connect();
      // Verify the live connection, not only the configuration used to create its pool.
      const { rows: [installation] } = await db.query(INSTALLATION);
      if (!validInstallation(installation, database, oid)) {
        return { status: 'blocked', code: 'SCHEDULE_WORKER_TARGET_MISMATCH' };
      }
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await db.query("SET LOCAL statement_timeout = '15s'");
      await db.query("SET LOCAL lock_timeout = '2s'");
      const { rows: [result] } = await db.query(PUBLISH_BATCH, [limit]);
      if (!Number.isInteger(result?.published) || result.published < 0 || result.published > limit) {
        throw new Error('Invalid scheduled publication receipt');
      }
      await db.query('COMMIT');
      return { status: 'ok', published: result.published };
    } catch (error) {
      if (db) {
        try { await db.query('ROLLBACK'); }
        catch (rollbackError) { poisoned = rollbackError; }
      }
      const setupFailure = ['42883', '42P01', '42703', '42501'].includes(error?.code);
      return { status: 'blocked', code: setupFailure ? 'SCHEDULE_WORKER_STORAGE_UNAVAILABLE' : 'SCHEDULE_WORKER_TICK_UNAVAILABLE' };
    } finally {
      running = false;
      db?.release(poisoned);
    }
  }
  return { runOnce };
}

module.exports = { createScheduledPostWorker };
