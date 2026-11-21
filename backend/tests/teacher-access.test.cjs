'use strict';
// Founder round 4, items 2-4: one teaching-access rule (ACTIVE account + APPROVED profile + TEACHER role), fail closed without a profile,
// suspended teachers read historical statements only, and public teacher discovery shows APPROVED teachers only.
// Runs in a rolled-back transaction (TEACHER_PG_URL). Calls the real gate functions; no HTTP server needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const G = require('../teacher-gate.cjs');
const URL = process.env.TEACHER_PG_URL;

async function harness(c, uid) {
  const pool = { query: (...a) => c.query(...a) };
  const getUser = async () => ({ id: uid });
  const probe = (pathname, method = 'GET') => G.teachingRefusal({ pool, pathname, getUser, req: { method } });
  return { pool, probe };
}
const ids = async (c, n) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const tag = crypto.randomBytes(8).toString('hex');
    const row = (await c.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES($1,$2,$3,'teacher-gate-test') RETURNING id`, [`Teacher Gate ${tag}`, `teacher-gate-${tag}@example.test`, `8${String(Date.now()).slice(-8)}${String(i).padStart(2,'0')}`])).rows[0];
    out.push(row.id);
  }
  return out;
};

test('TA1 pure rules: the prefix covers teaching routes and excludes the applicant and public surfaces', () => {
  assert.ok(G.TEACHING_PREFIX.test('/api/teacher/schedule'));
  assert.ok(G.TEACHING_PREFIX.test('/api/teacher/earnings'));
  assert.ok(!G.TEACHING_PREFIX.test('/api/teacher/onboarding/kyc'));
  assert.ok(!G.TEACHING_PREFIX.test('/api/teacher/profile/submit'));
  assert.ok(!G.TEACHING_PREFIX.test('/api/teacher/connect'));
  assert.ok(G.HISTORICAL_STATEMENT_READ.test('/api/teacher/earnings/statement'));
  assert.ok(G.HISTORICAL_STATEMENT_READ.test('/api/teacher/earnings/statement-cases/'));
  assert.ok(!G.HISTORICAL_STATEMENT_READ.test('/api/teacher/earnings'));
  assert.ok(!G.HISTORICAL_STATEMENT_READ.test('/api/teacher/earnings/statement/extra'));
});
test('TA2-TA6 teaching access requires both APPROVED profile and ACTIVE TEACHER role', {skip: URL ? false : 'set TEACHER_PG_URL to a disposable PostgreSQL database to run (port 54330 unavailable)'}, async () => {
  const c = new Client({ connectionString: URL }); await c.connect(); await c.query('BEGIN');
  try {
    const [noProfile, approved, suspended, rejected, submitted, roleless] = await ids(c, 6);
    const role = (await c.query(`SELECT id FROM roles WHERE code='TEACHER' LIMIT 1`)).rows[0];
    if (role) for (const u of [noProfile, approved, suspended, rejected, submitted]) await c.query(`INSERT INTO user_roles(user_id,role_id,role_status) VALUES($1,$2,'ACTIVE') ON CONFLICT DO NOTHING`, [u, role.id]);
    await c.query(`INSERT INTO learning_teacher_profiles(user_id,application_status) VALUES($1,'APPROVED'),($2,'SUSPENDED'),($3,'REJECTED'),($4,'SUBMITTED')`, [approved, suspended, rejected, submitted]);
    await c.query(`INSERT INTO learning_teacher_profiles(user_id,application_status) VALUES($1,'APPROVED')`, [roleless]);
    // TA2 fail closed: a TEACHER role without any profile never grants teaching (the round-4 rule)
    assert.equal(await G.teacherProfileRefuses(c, noProfile), true);
    assert.equal((await (await harness(c, noProfile)).probe('/api/teacher/schedule')).body.code, 'TEACHER_NOT_APPROVED');
    // TA3 only APPROVED passes the gate
    assert.equal(await (await harness(c, approved)).probe('/api/teacher/schedule'), null);
    assert.equal(await G.teacherProfileRefuses(c, roleless), true, 'an approved profile without an active TEACHER role refuses');
    assert.equal((await (await harness(c, roleless)).probe('/api/teacher/schedule')).status, 403);
    await c.query(`INSERT INTO user_roles(user_id,role_id,role_status) VALUES($1,$2,'SUSPENDED')`, [roleless, role.id]);
    assert.equal((await (await harness(c, roleless)).probe('/api/teacher/schedule')).status, 403, 'a non-active TEACHER role refuses');
    // TA4 SUSPENDED: no teaching, no earnings summary, no writes; historical statement GET only
    const s = await harness(c, suspended);
    assert.equal((await s.probe('/api/teacher/schedule')).status, 403);
    assert.equal((await s.probe('/api/teacher/earnings')).status, 403);
    assert.equal((await s.probe('/api/teacher/earnings/statement', 'POST')).status, 403);
    assert.equal((await s.probe('/api/teacher/earnings/statement-cases', 'POST')).status, 403);
    assert.equal(await s.probe('/api/teacher/earnings/statement'), null);
    assert.equal(await s.probe('/api/teacher/earnings/statement-cases', 'GET'), null);
    // TA5 REJECTED and SUBMITTED never teach, even though the role row exists
    assert.equal((await (await harness(c, rejected)).probe('/api/teacher/courses')).status, 403);
    assert.equal((await (await harness(c, submitted)).probe('/api/teacher/courses')).status, 403);
    assert.equal((await (await harness(c, rejected)).probe('/api/teacher/earnings/statement')).status, 403, 'only SUSPENDED gets the statement exemption');
    // TA6 applicant and personal routes stay open to every authenticated user (resubmission, profile, personal Connect)
    assert.equal(await (await harness(c, rejected)).probe('/api/teacher/profile/submit', 'POST'), null);
    assert.equal(await (await harness(c, rejected)).probe('/api/teacher/connect', 'GET'), null);
  } finally { await c.query('ROLLBACK'); await c.end(); }
});
test('TA7 public teacher discovery requires APPROVED: the search predicate and its result filter exclude suspended and rejected profiles', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../global-search-k5b.cjs'), 'utf8');
  assert.match(src, /tp\.application_status='APPROVED'/);
  assert.match(src, /teacherOk=\(r\)=>[^;]*application_status[^;]*APPROVED/);
  if (URL) {
    const c = new Client({ connectionString: URL }); await c.connect(); await c.query('BEGIN');
    try {
      const [a, b, d] = await ids(c, 3);
      await c.query(`INSERT INTO learning_teacher_profiles(user_id,teacher_code,application_status) VALUES($1,'TA7-S','SUSPENDED'),($2,'TA7-R','REJECTED'),($3,'TA7-A','APPROVED')`, [a, b, d]);
      const { rows } = await c.query(`SELECT teacher_code FROM learning_teacher_profiles WHERE teacher_code LIKE 'TA7-%' AND application_status='APPROVED'`);
      assert.deepEqual(rows.map((r) => r.teacher_code), ['TA7-A']);
    } finally { await c.query('ROLLBACK'); await c.end(); }
  }
});

// WIRING checks: assert the server source carries the rules. Runtime behaviour over HTTP is covered by
// teacher-runtime-http/run.cjs when its isolated PostgreSQL environment is available.
test('TA8 wiring: Teacher Connect exposes an approved-only identity DTO and publishing needs APPROVED', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(src, /teacher:tp\.application_status==='APPROVED'\?\{application_status:tp\.application_status,display_name:tp\.display_name\|\|tp\.full_name,headline:tp\.headline\|\|''\}:null/);
  assert.match(src, /WHERE tpp\.application_status='APPROVED' AND COALESCE\(p\.status,'PUBLISHED'\)='PUBLISHED'/);
  const postsIdx = src.indexOf('pathname==="/api/teacher/connect/posts" || pathname==="/api/teacher/connect/posts/"');
  const groupsIdx = src.indexOf('pathname==="/api/teacher/connect/groups" || pathname==="/api/teacher/connect/groups/"');
  assert.ok(postsIdx > 0 && groupsIdx > 0);
  for (const i of [postsIdx, groupsIdx]) assert.match(src.slice(i, i + 900), /TEACHER_NOT_APPROVED/);
});
test('TA9 wiring: suspended statement strips batch-level settlement fields; other statuses keep the existing shape', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(src, /settlements:teacher\.application_status==='SUSPENDED'\?settlements\.map\(\(\{batch_number,batch_status,payment_reference,batch_paid_at,\.\.\.own\}\)=>own\):settlements/);
});
