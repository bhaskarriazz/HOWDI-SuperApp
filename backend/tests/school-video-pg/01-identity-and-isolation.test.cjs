'use strict';
// Identity, role selection, cross-school isolation, teaching-subject identity, and no internal identifiers in responses.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const W = require('./world.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');

describe('school video (rev 2): identity and tenant isolation', { skip: L.skipReason }, () => {
  let h; let pool; let w; let lessonA;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    w = await W.seedWorld(h, pool);
    lessonA = await W.createLesson(h, W.persona.author(w));
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  test('requests need a signed-in session and a school selector', async () => {
    const none = await L.call(h.port, { path: '/api/v8/school/video/me', space: w.A });
    assert.equal(none.status, 401);
    const noSpace = await L.call(h.port, { path: '/api/v8/school/video/me', session: L.U.kavitha });
    assert.equal(noSpace.status, 400);
    assert.equal(noSpace.json.code, 'SPACE_REQUIRED');
  });

  test('an account with no membership is refused, and so is a member of the other school', async () => {
    const outsider = await L.call(h.port, { path: '/api/v8/school/video/lessons', ...W.persona.outsider(w) });
    assert.equal(outsider.status, 403);
    assert.equal(outsider.json.code, 'NOT_A_MEMBER');
    const crossA = await L.call(h.port, { path: '/api/v8/school/video/lessons', session: L.U.principal, space: w.B });
    assert.equal(crossA.status, 403);
    const crossB = await L.call(h.port, { path: '/api/v8/school/video/lessons', session: L.U.otherOwner, space: w.A });
    assert.equal(crossB.status, 403);
  });

  test('lessons of school A are invisible in school B; a direct code lookup is not found', async () => {
    const list = await L.call(h.port, { path: '/api/v8/school/video/lessons', ...W.persona.otherOwner(w) });
    assert.equal(list.status, 200);
    assert.equal(list.json.lessons.some((l) => l.code === lessonA), false);
    const direct = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lessonA}`, ...W.persona.otherOwner(w) });
    assert.equal(direct.status, 404);
    assert.equal(direct.json.code, 'NOT_FOUND');
  });

  test('the database enforces tenant isolation without the application filter', async () => {
    const db = createOrgDb(pool);
    const tenantA = (await db.asUser(L.U.principal, (q) => q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [w.A]))).rows[0].id;
    const tenantB = (await db.asUser(L.U.otherOwner, (q) => q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [w.B]))).rows[0].id;
    const seenFromB = await db.asTenant({ tenantId: tenantB, userId: L.U.otherOwner },
      (q) => q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_school_video_lessons WHERE tenant_id = $1`, [tenantA]));
    assert.equal(seenFromB.rows[0].n, 0);
    const noScope = await db.asUser(L.U.otherOwner, (q) => q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_school_video_lessons`));
    assert.equal(noScope.rows[0].n, 0);
  });

  test('a forged tenant, author or code in the body is ignored', async () => {
    const r = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/lessons', ...W.persona.author(w),
      json: { ...W.lessonBody({ title: 'Forged owner attempt' }), tenant_id: 999999, author_user_id: 1, public_code: 'LSN-AAAAAA' } });
    assert.equal(r.status, 201);
    assert.notEqual(r.json.lesson.code, 'LSN-AAAAAA');
    const inB = await L.call(h.port, { path: '/api/v8/school/video/lessons', ...W.persona.otherOwner(w) });
    assert.equal(inB.json.lessons.some((l) => l.title === 'Forged owner attempt'), false);
  });

  test('responses expose public codes and School-core names, never internal ids or storage paths', async () => {
    const r = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lessonA}`, ...W.persona.author(w) });
    const text = r.buf.toString('utf8');
    for (const forbidden of ['"id"', '"tenant_id"', '"author_user_id"', '"year_id"', '"subject_id"', '"storage_key"',
      '"current_version_id"', '"published_version_id"', 't/1/v', 'howdi_org']) {
      assert.equal(text.includes(forbidden), false, `leaks ${forbidden}`);
    }
    assert.match(r.json.lesson.code, /^LSN-[A-Z2-7]{6}$/);
    assert.equal(r.json.lesson.subject.code, 'MATH');
    assert.equal(r.json.lesson.year, W.YEAR);
  });

  test('a role the caller does not hold cannot be selected; an unknown role is refused', async () => {
    const notHeld = await L.call(h.port, { path: '/api/v8/school/video/me', ...W.persona.author(w), role: 'principal' });
    assert.equal(notHeld.status, 403);
    assert.equal(notHeld.json.code, 'ROLE_NOT_HELD');
    const bad = await L.call(h.port, { path: '/api/v8/school/video/me', ...W.persona.author(w), role: 'parent' });
    assert.equal(bad.status, 400);
  });

  test('capabilities come from the acting role only, mapped from the existing School-core bundles', async () => {
    const teacher = await L.call(h.port, { path: '/api/v8/school/video/me', ...W.persona.author(w) });
    assert.equal(teacher.json.role, 'teacher');
    assert.ok(teacher.json.capabilities.includes('school.video.author'));
    assert.equal(teacher.json.capabilities.includes('school.video.progress'), false);
    const student = await L.call(h.port, { path: '/api/v8/school/video/me', ...W.persona.student(w) });
    assert.equal(student.json.role, 'student');
    assert.ok(student.json.capabilities.includes('school.video.progress'));
    assert.equal(student.json.capabilities.includes('school.video.author'), false);
    const owner = await L.call(h.port, { path: '/api/v8/school/video/me', ...W.persona.owner(w) });
    assert.deepEqual(owner.json.capabilities.filter((c) => c.startsWith('school.video.')), [], 'the owner holds no video capability');
  });

  test('a teacher creates lessons only for a subject they teach in that year', async () => {
    const r = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/lessons', ...W.persona.author(w),
      json: W.lessonBody({ subject: 'SCI', title: 'Science not mine' }) });
    assert.equal(r.status, 403);
    assert.equal(r.json.code, 'NOT_TEACHER_OF_SUBJECT');
    const unknown = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/lessons', ...W.persona.author(w),
      json: W.lessonBody({ subject: 'NOPE' }) });
    assert.equal(unknown.status, 404);
  });
});
