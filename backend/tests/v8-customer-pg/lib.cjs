'use strict';
// V8 customer preview — PG suite helpers. Reuses the Worker suite harness (real backend/server.js on a scratch database).
const L = require('../worker-pg/lib.cjs');
const { pool } = L;
const { isApprovedDisposablePreviewDatabase } = require('../../preview-db-gate.cjs');

const PREVIEW_ENV = ['HOWDI_V8_CUSTOMER_PREVIEW', 'HOWDI_PREVIEW_SANDBOX', 'HOWDI_PREVIEW_DB_ALLOWLIST', 'NODE_ENV', 'HOWDI_WORKS_PREVIEW', 'HOWDI_RIDES_PREVIEW'];
// Captured once from the test operator's environment. Never infer approval from a database suffix or a value
// written by an earlier test in this process.
const OPERATOR_DB_ALLOWLIST = String(process.env.HOWDI_PREVIEW_DB_ALLOWLIST || '');
// Boot the real server with exactly the given preview-related variables (all others removed).
async function startWith(vars) {
  // Every real-PostgreSQL suite writes synthetic fixtures, including default-off tests. Verify the
  // connection target before starting the server or allowing any fixture operation.
  const databaseName = String((await pool.query('SELECT current_database() AS name')).rows[0].name || '');
  if (!isApprovedDisposablePreviewDatabase({ HOWDI_PREVIEW_DB_ALLOWLIST: OPERATOR_DB_ALLOWLIST }, databaseName)) {
    throw new Error('Customer PostgreSQL suite requires WORKER_PG_URL to resolve to an exact HOWDI_PREVIEW_DB_ALLOWLIST disposable _preview database; target refused.');
  }
  for (const k of PREVIEW_ENV) delete process.env[k];
  Object.assign(process.env, vars);
  process.env.HOWDI_PREVIEW_DB_ALLOWLIST = databaseName;
  // SR-05 N-2: production-mode starts need a valid OTP secret (synthetic, per test process); development ignores it.
  if (!process.env.HOWDI_OTP_SECRET) process.env.HOWDI_OTP_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  return L.start();
}

let seq = 0;
const bigId = () => 8800000 + (++seq) * 7919; // distinctive internal ids the leak scan looks for
async function member(name, username) {
  const u = await L.mkUser(name, { id: bigId() });
  await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username,discoverable,headline,updated_at) VALUES($1,$2,TRUE,'',NOW())
    ON CONFLICT(user_id) DO UPDATE SET public_username=EXCLUDED.public_username`, [u.id, username]);
  return { ...u, username };
}
// A published HOWDI course with one module and `lessons` lessons; price 0 = free.
async function course(title, { price = 0, lessons = 2, publish = 'PUBLISHED' } = {}) {
  const c = (await pool.query(`INSERT INTO learning_courses(title,category,level,price,publish_status,is_active) VALUES($1,'Pottery','Beginner',$2,$3,TRUE) RETURNING id`, [title, price, publish])).rows[0];
  const m = (await pool.query(`INSERT INTO learning_course_modules(course_id,title,sort_order,is_active) VALUES($1,'Basics',1,TRUE) RETURNING id`, [c.id])).rows[0];
  const ls = [];
  for (let i = 1; i <= lessons; i++) {
    ls.push((await pool.query(`INSERT INTO learning_course_lessons(module_id,title,lesson_type,duration_minutes,sort_order,is_active,is_preview,content_text) VALUES($1,$2,'TEXT',5,$3,TRUE,FALSE,'Lesson body') RETURNING id`, [m.id, `Lesson ${i}`, i])).rows[0].id);
  }
  return { id: c.id, module: m.id, lessons: ls };
}
const tableExists = async (t) => Boolean((await pool.query(`SELECT to_regclass($1) r`, ['public.' + t])).rows[0].r);
const columnExists = async (t, c) => Boolean((await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_name=$1 AND column_name=$2`, [t, c])).rows[0]);

// No internal identifier may appear anywhere in a response: identity-bearing keys, raw numeric user ids or course UUIDs.
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
function leaks(r, ids) {
  const hits = r.json ? L.forbiddenKeys(r.json) : [];
  for (const id of ids) if (new RegExp(`(^|[^0-9])${id}([^0-9]|$)`).test(r.text)) hits.push('raw id ' + id);
  if (UUID_RE.test(r.text)) hits.push('uuid ' + r.text.match(UUID_RE)[0]);
  return hits;
}

// ---- crash handling (Codex finding, 2026-10-13): an exception that escapes a suite body must fail the process.
// Previously each suite caught the exception, printed "FAIL crashed" and called finish(), which exits with
// `results.fail ? 1 : 0` — so a crash before any failing check exited 0 and the runner reported PASS. run() records the
// crash as a failed check (the original error is printed in full) and then finishes, so the exit code is nonzero; a crash
// inside finish() itself also exits 1. Node's defaults already exit 1 on an unhandled rejection or uncaught exception; the
// handlers below only make the message consistent before exiting.
// Negative control: V8C_FORCE_CRASH=early throws before any check; V8C_FORCE_CRASH=after-first-pass throws right after
// the first passing check (the exact path that used to exit 0). Both must make the runner report FAIL with exit code 1.
const FORCE_CRASH = String(process.env.V8C_FORCE_CRASH || '');
let forcedAlready = false;
function check(name, cond, detail) {
  L.check(name, cond, detail);
  if (FORCE_CRASH === 'after-first-pass' && cond && !forcedAlready) { forcedAlready = true; throw new Error('NEGATIVE CONTROL: forced crash after the first passing check'); }
}
const describeError = (e) => (e && e.stack) ? String(e.stack) : String(e);
process.on('unhandledRejection', (e) => { console.log('FAIL unhandled rejection :: ' + describeError(e)); process.exit(1); });
process.on('uncaughtException', (e) => { console.log('FAIL uncaught exception :: ' + describeError(e)); process.exit(1); });
async function run(label, body) {
  try {
    if (FORCE_CRASH === 'early' || FORCE_CRASH === '1') throw new Error('NEGATIVE CONTROL: forced crash before any check');
    await body();
  } catch (e) {
    console.log('FAIL suite crashed :: ' + describeError(e));
    L.check('suite completed without an unexpected exception', false, String((e && e.message) || e));
  }
  try { await L.finish(label); } // exits: nonzero whenever any check failed, including the crash recorded above
  catch (e) { console.log('FAIL finish crashed :: ' + describeError(e)); process.exit(1); }
  process.exit(1); // not reachable: finish() always exits; kept so a future change to finish() cannot turn this into exit 0
}

module.exports = { ...L, check, run, startWith, member, course, tableExists, columnExists, leaks };
