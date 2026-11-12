'use strict';
// Applies/audits the narrow, reversible Q004 preview ACL patch. The wrapper
// work/run-db.ps1 obtains the DBA DSN from Windows Credential Manager.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');

const root = path.join(__dirname, '..', 'schema', 'preview');
const files = {
  apply: path.join(root, 'q004-runtime-grants.up.sql'),
  rollback: path.join(root, 'q004-runtime-grants.down.sql'),
};
const action = process.argv[2] || 'audit';
if (!['audit', 'apply', 'rollback'].includes(action)) {
  console.error('Usage: q004-preview-acl.cjs [audit|apply|rollback]'); process.exit(2);
}
if (!process.env.Q004_DSN) { console.error('Q004_DSN is required via the approved secure wrapper'); process.exit(2); }

const tables = [
  'howdi_connect_home_specials','howdi_connect_home_hero','vibe_stats',
  'vendor_products','vendor_profiles','vendor_product_variants','howdi_shop_product_moderation_v162c',
  'howdi_connect_feed_sessions','howdi_public_refs','howdi_shop_cart_items','customer_notifications',
  'learning_courses','user_course_enrollments','learning_course_entitlements','learning_course_modules',
  'learning_course_lessons','learning_teacher_course_assignments','learning_teacher_profiles',
  'learning_live_bookings','learning_batches','learning_batch_memberships','learning_batch_sessions',
  'learning_batch_session_attendance','user_learning_certificates','learning_policy_rules','learning_lesson_progress',
  'user_onboarding','user_personas',
];

(async () => {
  const db = new Client({ connectionString: process.env.Q004_DSN });
  await db.connect();
  try {
    const who = (await db.query(`SELECT current_database() AS database,current_user AS operator,
      has_database_privilege('howdi_b0_runtime',current_database(),'CONNECT') AS runtime_connect,
      has_schema_privilege('howdi_b0_runtime','public','USAGE') AS public_usage`)).rows[0];
    const roles = (await db.query(`SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls
      FROM pg_roles WHERE rolname IN ('howdi_b0_dba','howdi_b0_runtime') ORDER BY rolname`)).rows;
    if (who.database !== 'howdi_b0_preview' || who.operator !== 'howdi_b0_dba') {
      throw new Error('Refusing: expected howdi_b0_preview connected as howdi_b0_dba');
    }
    const runtime = roles.find((r) => r.rolname === 'howdi_b0_runtime');
    if (!runtime || !runtime.rolcanlogin || runtime.rolsuper || runtime.rolcreatedb || runtime.rolcreaterole || runtime.rolreplication || runtime.rolbypassrls) {
      throw new Error('Refusing: restricted howdi_b0_runtime role is absent or unsafe');
    }
    const objects = (await db.query(`SELECT c.relname,pg_get_userbyid(c.relowner) owner,c.relkind,
      c.relrowsecurity,c.relforcerowsecurity,
      has_table_privilege('howdi_b0_runtime',c.oid,'SELECT') AS sel,
      has_table_privilege('howdi_b0_runtime',c.oid,'INSERT') AS ins,
      has_table_privilege('howdi_b0_runtime',c.oid,'UPDATE') AS upd,
      has_table_privilege('howdi_b0_runtime',c.oid,'DELETE') AS del
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY($1::text[]) ORDER BY c.relname`, [tables])).rows;
    const missing = tables.filter((name) => !objects.some((o) => o.relname === name));
    const unsafe = objects.filter((o) => o.owner !== 'howdi_b0_dba' || o.relkind !== 'r' || o.relrowsecurity || o.relforcerowsecurity);
    if (missing.length || unsafe.length) throw new Error(`Refusing: target object inventory differs (missing=${missing.join(',')}; unsafe=${unsafe.map((o) => o.relname).join(',')})`);
    const fingerprint = crypto.createHash('sha256').update(fs.readFileSync(files.apply)).digest('hex').toUpperCase();
    if (action !== 'audit') {
      await db.query('BEGIN');
      try { await db.query(fs.readFileSync(files[action], 'utf8')); await db.query('COMMIT'); }
      catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
    }
    const after = (await db.query(`SELECT c.relname,
      has_table_privilege('howdi_b0_runtime',c.oid,'SELECT') AS sel,
      has_table_privilege('howdi_b0_runtime',c.oid,'INSERT') AS ins,
      has_table_privilege('howdi_b0_runtime',c.oid,'UPDATE') AS upd,
      has_table_privilege('howdi_b0_runtime',c.oid,'DELETE') AS del
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY($1::text[]) ORDER BY c.relname`, [tables])).rows;
    const seq = (await db.query(`SELECT has_sequence_privilege('howdi_b0_runtime','public.howdi_shop_cart_items_id_seq','USAGE') AS shop_cart_sequence_usage`)).rows[0];
    const notification = (await db.query(`SELECT
      has_column_privilege('howdi_b0_runtime','public.customer_notifications','user_id','INSERT') AS notification_insert_owner,
      has_column_privilege('howdi_b0_runtime','public.customer_notifications','is_read','UPDATE') AS notification_mark_read,
      has_column_privilege('howdi_b0_runtime','public.customer_notifications','title','UPDATE') AS notification_title_update,
      has_sequence_privilege('howdi_b0_runtime','public.customer_notifications_id_seq','USAGE') AS notification_sequence_usage`)).rows[0];
    process.stdout.write(JSON.stringify({ action, patch: 'Q004-2026-11-12-01', sha256: fingerprint, ...who,
      runtimeRole: runtime, tables: after, sequence: seq, notification }) + '\n');
  } finally { await db.end(); }
})().catch((e) => { process.stderr.write(`${e.message}\n`); process.exitCode = 1; });
