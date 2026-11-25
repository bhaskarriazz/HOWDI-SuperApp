'use strict';

const { previewFeatureEnabled } = require('./preview-db-gate.cjs');

const FLAG = 'HOWDI_CONNECT_SCHEDULE_READS';
const LEGACY_TIME = 'p.created_at';
const COMMITTED_TIME = 'COALESCE(p.schedule_published_at, p.created_at)';

function postPublicationTimeSql(committedReads = false) {
  return committedReads === true ? COMMITTED_TIME : LEGACY_TIME;
}

// Call before mounting traffic. The default and every mismatch use the legacy
// SQL, which does not mention a column that may not exist.
async function verifyScheduledPublicationReads(pool, env = process.env) {
  const database = env.HOWDI_CONNECT_SCHEDULE_READ_DATABASE;
  const oid = env.HOWDI_CONNECT_SCHEDULE_READ_DATABASE_OID;
  if (env.HOWDI_PREVIEW_SCHEMA_READY !== '1' || !previewFeatureEnabled(env, database, FLAG)
    || typeof oid !== 'string' || !/^[1-9]\d{0,9}$/.test(oid)) {
    return false;
  }
  try {
    const { rows: [target] } = await pool.query({
      text: `
        SELECT current_database() AS database, d.oid::text AS database_oid,
          session_user AS login_role, current_user AS runtime_role,
          host(inet_server_addr()) AS server_host, inet_server_port() AS server_port,
          r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
            AND NOT pg_has_role(r.oid, c.relowner, 'MEMBER') AS restricted,
          pg_catalog.has_column_privilege(r.oid, c.oid, a.attnum, 'SELECT') AS can_project
        FROM pg_catalog.pg_database d
        JOIN pg_catalog.pg_roles r ON r.rolname = current_user
        JOIN pg_catalog.pg_class c ON c.oid = pg_catalog.to_regclass('public.howdi_community_posts')
        JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
          AND a.attname = 'schedule_published_at' AND a.attnum > 0 AND NOT a.attisdropped
          AND a.atttypid = 'pg_catalog.timestamptz'::regtype
        WHERE d.datname = current_database()`,
      query_timeout: 3500,
    });
    return target?.database === database && target.database_oid === oid
      && target.login_role === 'howdi_b0_runtime' && target.runtime_role === 'howdi_b0_runtime'
      && target.restricted === true && target.can_project === true
      && target.server_host === '127.0.0.1' && target.server_port === 55433;
  } catch {
    return false;
  }
}

module.exports = { postPublicationTimeSql, verifyScheduledPublicationReads };
