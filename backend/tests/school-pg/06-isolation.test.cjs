'use strict';
// S6 — isolation and privacy. The questions a school, a parent and a reviewer will actually ask:
//   can another school see our children? can a tampered header or body get in? can HOWDI staff read a child's record?
//   does anything leak an internal database id? and does the audit trail still verify afterwards?
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('/home/claude/howdi-superapp/backend/node_modules/pg');
const L = require('./lib.cjs');
const { createOrgAdminApiV1, devAdminRoles } = require('../../org/org-admin-api-v1.cjs');
const { createOrgDb, createReadiness } = require('../../org/org-db.cjs');
const http = require('http');

let pool; let h; let S; let head; let linkA;
const TODAY = new Date().toISOString().slice(0, 10);

test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
  const set = await L.setUpSchool(h, S.A, { count: 2 });
  head = set.head;
  const guardianCode = set.applied.created.find((c) => c.admission_no === 'A-101').invite_code;
  await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.guardianA), body: { code: guardianCode, scopes: ['attendance', 'marks'] } });
  const children = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  linkA = children.json.children[0].link;
  await h.call('POST', '/api/v8/school/attendance', { headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-101', status: 'present' }] } });

  // the second school sets itself up too, with its own roster
  const headB = L.as(L.U.otherHead, S.B);
  await h.call('POST', '/api/v8/school/years', { headers: headB, body: { name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' } });
  await h.call('POST', '/api/v8/school/years/2027-28/activate', { headers: headB });
  await h.call('POST', '/api/v8/school/classes', { headers: headB, body: { label: 'Class 8' } });
  await h.call('POST', '/api/v8/school/sections', { headers: headB, body: { class: 'Class 8', name: 'A' } });
  await h.call('POST', '/api/v8/school/imports', { headers: headB, body: { kind: 'student', rows: [
    { admission_no: 'B-1', full_name: 'Other Student (example)', class: 'Class 8', section: 'A',
      guardian_name: 'Other Guardian (example)', guardian_relation: 'father', guardian_contact: '9000000001' }] } });
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('S6.1 one school cannot see another school, whatever it sends', async () => {
  const headB = L.as(L.U.otherHead, S.B);
  const theirs = await h.call('GET', '/api/v8/school/students', { headers: headB });
  assert.equal(theirs.status, 200);
  assert.equal(theirs.json.students.length, 0, 'school B applied no roster, so it has none');

  const ours = await h.call('GET', '/api/v8/school/students', { headers: head });
  assert.equal(ours.json.students.length, 2);

  // school B asks for school A's Space: refused on membership, not on anything the client sent
  const crossSpace = await h.call('GET', '/api/v8/school/students', { headers: L.as(L.U.otherHead, S.A) });
  assert.equal(crossSpace.status, 403);
  assert.equal(crossSpace.json.code, 'NOT_A_MEMBER');

  // school A's own admission number, asked for inside school B
  const crossRecord = await h.call('GET', '/api/v8/school/students/A-101', { headers: headB });
  assert.equal(crossRecord.status, 404, 'another school’s student simply does not exist here');

  // and a forged Space header that is not even a code
  for (const space of ['ORG-ZZZZZZ', 'not-a-code', '1', `${S.A} ${S.B}`, "' OR 1=1 --"]) {
    const r = await h.call('GET', '/api/v8/school/students', { headers: { 'x-test-session': L.U.otherHead, 'x-howdi-space': space } });
    assert.equal(r.status, 403, space);
  }
});

test('S6.2 a teacher from one school cannot be assigned, marked or invited into another', async () => {
  const headB = L.as(L.U.otherHead, S.B);
  const assign = await h.call('POST', '/api/v8/school/sections', { headers: headB, body: { class: 'Class 8', name: 'B', class_teacher: '@kavitha' } });
  assert.equal(assign.status, 404);
  assert.equal(assign.json.code, 'NOT_A_MEMBER', 'a @handle from another school is not a member here');

  const mark = await h.call('POST', '/api/v8/school/attendance', { headers: L.as(L.U.kavitha, S.B),
    body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'B-1', status: 'absent' }] } });
  assert.equal(mark.status, 403);
});

test('S6.3 the database itself refuses: no context, no rows — even for the owner of the tables', async () => {
  const app = new Client({ connectionString: L.APP_URL });
  await app.connect();
  try {
    for (const t of ['howdi_school_students', 'howdi_school_guardian_links', 'howdi_school_attendance', 'howdi_school_marks', 'howdi_school_fees']) {
      const n = (await app.query(`SELECT count(*)::int n FROM howdi_org.${t}`)).rows[0].n;
      assert.equal(n, 0, `${t} returns nothing without a verified context`);
    }
    await assert.rejects(app.query(`ALTER TABLE howdi_org.howdi_school_students DISABLE ROW LEVEL SECURITY`), /must be owner/);
    await assert.rejects(app.query(`DROP TABLE howdi_org.howdi_school_marks`), /must be owner/);
    await assert.rejects(app.query(`CREATE TABLE howdi_org.sneaky (x int)`), /permission denied for schema/);
  } finally { await app.end(); }

  // the owner role is subject to the same rules (FORCE ROW LEVEL SECURITY)
  await L.withMigrator(async (c) => {
    const n = (await c.query(`SELECT count(*)::int n FROM howdi_org.howdi_school_students`)).rows[0].n;
    assert.equal(n, 0, 'the table owner sees nothing either, without a context');
  });

  // with school B's context, school A's rows are still invisible
  await L.inTenant(S.B, async (c) => {
    const rows = (await c.query(`SELECT admission_no FROM howdi_org.howdi_school_students`)).rows;
    assert.deepEqual(rows.map((r) => r.admission_no), [], 'school B has no students of its own, and certainly none of school A’s');
  });
  await L.inTenant(S.A, async (c) => {
    const rows = (await c.query(`SELECT admission_no FROM howdi_org.howdi_school_students ORDER BY admission_no`)).rows;
    assert.deepEqual(rows.map((r) => r.admission_no), ['A-101', 'A-102']);
  });
});

test('S6.4 a HOWDI administrator can see the organisation, never the children in it', async () => {
  const db = createOrgDb(pool);
  const ready = createReadiness(pool, { ttlMs: 0 });
  const admin = createOrgAdminApiV1({
    pool, db, ready,
    getAdminSession: (req) => (req.headers['x-test-admin'] ? { username: String(req.headers['x-test-admin']), viaSharedToken: false } : null),
    adminRoles: devAdminRoles({ NODE_ENV: 'test', HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: 'test.auditor=org_supervisor|org_auditor' }),
    resolveHandles: L.resolveHandles,
  });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (await admin.handle(req, res, url)) return;
    res.writeHead(404); res.end('{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path) => {
    const r = await fetch(base + path, { headers: { 'x-test-admin': 'test.auditor' } });
    return { status: r.status, json: await r.json() };
  };
  try {
    const record = await call(`/api/admin/v1/org/tenants/${S.A}`);
    assert.equal(record.status, 200, JSON.stringify(record.json));
    assert.equal(record.json.tenant.kind, 'school');
    assert.equal(record.json.tenant.status, 'active');

    const audit = await call(`/api/admin/v1/org/tenants/${S.A}/audit`);
    assert.equal(audit.status, 200);
    assert.equal(audit.json.verification.ok, true, 'the hash chain verifies');
    const blob = JSON.stringify(audit.json);
    assert.ok(/school\.(year_created|import_applied|attendance_marked)/.test(blob), 'school activity is in the trail');
    assert.ok(!/A-101|Student 1 \(example\)|Guardian 1 \(example\)|98765/.test(blob), 'no child, guardian or number is in what an administrator reads');
    for (const e of audit.json.events) {
      assert.ok(!('tenant_id' in e) && !('actor_user_id' in e), 'no internal ids in the audit output');
    }
    // there is no administrator route into a school's own data at all
    for (const p of [`/api/admin/v1/org/tenants/${S.A}/students`, `/api/admin/v1/org/tenants/${S.A}/attendance`]) {
      const r = await call(p);
      assert.equal(r.status, 404, p);
    }
  } finally { await new Promise((r) => server.close(r)); }
});

test('S6.5 no response carries an internal database id', async () => {
  const calls = [
    ['GET', '/api/v8/school/overview', head],
    ['GET', '/api/v8/school/students', head],
    ['GET', '/api/v8/school/students/A-101', head],
    ['GET', '/api/v8/school/classes', head],
    ['GET', '/api/v8/school/me/children', L.as(L.U.guardianA, S.A)],
    ['GET', `/api/v8/school/me/children/${linkA}`, L.as(L.U.guardianA, S.A)],
    ['GET', `/api/v8/school/attendance?class=Class%208&section=A&date=${TODAY}`, head],
  ];
  for (const [method, path, headers] of calls) {
    const r = await h.call(method, path, { headers });
    assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.json)}`);
    const blob = JSON.stringify(r.json);
    for (const key of ['"id"', 'tenant_id', 'section_id', 'student_id', 'link_id', 'bundle_id', 'subject_id', 'assessment_id']) {
      assert.ok(!blob.includes(key), `${path} must not expose ${key}`);
    }
  }
});

test('S6.6 a forged body cannot move data between schools or roles', async () => {
  // tenant_id, user_id and role in a body are ignored: the server derives them from the session and the membership
  const forged = await h.call('POST', '/api/v8/school/classes', {
    headers: L.as(L.U.kavitha, S.A), body: { label: 'Class 11', tenant_id: 1, role: 'owner', capabilities: ['school.structure'] } });
  assert.equal(forged.status, 403, 'a teacher stays a teacher whatever the body says');

  const forgedStudent = await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', date: TODAY, tenant_id: 999, marks: [{ student: 'B-1', status: 'present' }] } });
  assert.equal(forgedStudent.status, 404, 'a student from another school is not in this roster');
  assert.equal(forgedStudent.json.code, 'NO_MATCHING_STUDENTS');

  const sql = await h.call('GET', "/api/v8/school/students?section=A'%20OR%20'1'='1", { headers: head });
  assert.ok([400, 404].includes(sql.status), `injection attempt is refused (${sql.status})`);
});

test('S6.7 after all of that, both schools’ audit chains still verify', async () => {
  const { verifyChain } = require('../../org/org-audit.cjs');
  for (const space of [S.A, S.B]) {
    await L.inTenant(space, async (c, tenantId) => {
      const v = await verifyChain({ query: (sql, p) => c.query(sql, p) }, tenantId);
      assert.equal(v.ok, true, `${space}: ${JSON.stringify(v)}`);
      assert.ok(v.count > 0);
    });
  }
});
