'use strict';
// Audit trail (hash chain intact and covering the lifecycle) and the AI contract refusal.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const W = require('./world.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
const { verifyChain } = require('../../org/org-audit.cjs');

describe('school video (rev 2): audit and AI contract', { skip: L.skipReason }, () => {
  let h; let pool; let w; let lesson; let tenantA;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    w = await W.seedWorld(h, pool);
    lesson = await W.publishedLesson(h, w);
    await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) });
    const probe = await W.createLesson(h, W.persona.author(w), { title: 'Audit probe' });
    const bad = await W.upload(h, W.persona.author(w), probe, { kind: 'video', mime: 'video/mp4', buf: L.webm(64) });
    assert.equal(bad.put.status, 422);
    tenantA = (await createOrgDb(pool).asUser(L.U.principal, (q) => q.query(
      `SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [w.A]))).rows[0].id;
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  test('the AI draft endpoint is a contract only: it refuses before any generation or spend', async () => {
    const teacher = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/ai-jobs', ...W.persona.author(w), json: { capability: 'script' } });
    assert.equal(teacher.status, 503);
    assert.equal(teacher.json.code, 'AI_PROVIDER_NOT_CONFIGURED');
    const student = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/ai-jobs', ...W.persona.student(w), json: { capability: 'script' } });
    assert.equal(student.status, 403);
  });

  test('lifecycle steps leave audit events, and the school\'s chain verifies', async () => {
    const db = createOrgDb(pool);
    const actions = (await db.asTenant({ tenantId: tenantA, userId: L.U.principal },
      (q) => q.query(`SELECT action FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 ORDER BY seq`, [tenantA]))).rows.map((r) => r.action);
    for (const a of ['school.video.lesson_created', 'school.video.upload_started', 'school.video.version_ready',
      'school.video.upload_rejected', 'school.video.submitted', 'school.video.review_approved', 'school.video.published',
      'school.video.assigned', 'school.video.playback_issued']) {
      assert.ok(actions.includes(a), `missing audit action ${a}`);
    }
    const result = await db.asTenant({ tenantId: tenantA, userId: L.U.principal }, (q) => verifyChain(q, tenantA));
    assert.equal(result.ok, true, JSON.stringify(result));
  });

  test('audit detail carries public codes, not storage paths or internal storage keys', async () => {
    const rows = (await createOrgDb(pool).asTenant({ tenantId: tenantA, userId: L.U.principal },
      (q) => q.query(`SELECT subject_ref, detail::text AS d FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1`, [tenantA]))).rows;
    for (const r of rows) {
      assert.equal(r.d.includes('storage_key'), false);
      assert.equal(r.d.includes(h.storageDir), false);
    }
    assert.ok(rows.some((r) => r.subject_ref === lesson));
  });
});
