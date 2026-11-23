'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSchoolHots, AGE_BANDS } = require('../school/school-hots.cjs');
const { createSchoolV8 } = require('../school/school-routes-v8.cjs');

const staff = (caps = []) => ({ kind: 'school', tenantId: '10', code: 'ORG-AAAAAA', userId: '40', can: (c) => caps.includes(c) });
const readyPool = (ready = true) => ({ query: async () => ({ rows: [{ ready }] }) });
const noDb = { asTenant: async () => { throw new Error('database must not be reached'); } };

test('HOTS requires a complete schema before scoped queries', async () => {
  const svc = createSchoolHots({ pool: readyPool(false), db: noDb });
  await assert.rejects(svc.list(staff(['hots.media.read'])), { code: 'HOTS_SCHEMA_UNAVAILABLE', http: 503 });
});
test('capability denial happens before schema probe or database access', async () => {
  let probes = 0;
  const svc = createSchoolHots({ pool: { query: async () => { probes += 1; return { rows: [{ ready: true }] }; } }, db: noDb });
  await assert.rejects(svc.create(staff([]), {}), { code: 'NOT_ALLOWED', http: 403 });
  assert.equal(probes, 0);
});

test('original upload and generation provider dependencies fail closed before tenant writes', async () => {
  let calls = 0;
  const db = { asTenant: async () => { calls += 1; } };
  const svc = createSchoolHots({ pool: readyPool(), db });
  const input = { topic: 'Fractions', objective: 'Compare halves', age_band: '6-9', idempotency_key: 'synthetic-key-0001',
    original_asset_ref: 'asset:library/one', year: '2026-27', class: '4', section: 'A', subject: 'MATH' };
  await assert.rejects(svc.create(staff(['hots.media.request']), input), { code: 'HOTS_PRIVATE_MEDIA_UNAVAILABLE', http: 503 });
  await assert.rejects(svc.generate(staff(['hots.media.generate']), 'HVT-ABCDEF'), { code: 'HOTS_PROVIDER_UNAVAILABLE', http: 503 });
  assert.equal(calls, 0);
});

test('provider transport uncertainty is persisted and cannot be retried as a confirmed failure', async () => {
  let providerCalls = 0;
  let row = { id: '1', tenant_id: '10', public_code: 'HVT-ABCDEF', requested_by_user_id: '41', section_id: '3',
    topic: 'Fractions', objective: 'Compare halves', age_band: '6-9', generation_state: 'queued', provider_outcome: 'none',
    provider_attempts: 0, review_state: 'pending', approval_state: 'pending', original_asset_ref: 'artifact:school/original',
    original_asset_sha256: Buffer.alloc(32), original_asset_mime_type: 'video/mp4', original_asset_size_bytes: 100 };
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('FROM howdi_org.howdi_school_hots_media_jobs j WHERE')) return { rows: [row] };
    if (sql.includes("SET generation_state='running'")) {
      row = { ...row, generation_state: 'running', provider_outcome: 'started', provider_attempts: 1,
        provider_request_key: 'a'.repeat(64) };
      return { rows: [{ public_code: row.public_code, topic: row.topic, objective: row.objective, age_band: row.age_band,
        original_asset_ref: row.original_asset_ref, original_asset_sha256: row.original_asset_sha256,
        original_asset_mime_type: row.original_asset_mime_type, original_asset_size_bytes: row.original_asset_size_bytes,
        provider_attempts: row.provider_attempts, provider_request_key: row.provider_request_key }] };
    }
    if (sql.includes("SET provider_outcome='uncertain'")) { row.provider_outcome = 'uncertain'; return { rows: [] }; }
    return { rows: [] };
  } }) };
  const provider = { start: async () => { providerCalls += 1; throw new Error('private transport details'); } };
  const svc = createSchoolHots({ pool: readyPool(), db, provider });
  const ctx = staff(['hots.media.generate','hots.media.retry','hots.media.manage_all']);
  await assert.rejects(svc.generate(ctx, 'HVT-ABCDEF'), { code: 'PROVIDER_OUTCOME_UNCERTAIN', http: 503 });
  assert.equal(row.provider_outcome, 'uncertain');
  await assert.rejects(svc.generate(ctx, 'HVT-ABCDEF', { retry: true }), { code: 'RETRY_NOT_ALLOWED', http: 409 });
  assert.equal(providerCalls, 1);
});

test('provider failure details are not reflected to clients', async () => {
  let row = { id: '1', public_code: 'HVT-ABCDEF', requested_by_user_id: '41', section_id: '3', topic: 'Fractions',
    objective: 'Compare halves', age_band: '6-9', generation_state: 'queued', provider_outcome: 'none', provider_attempts: 0,
    original_asset_ref: 'artifact:school/original', original_asset_sha256: Buffer.alloc(32),
    original_asset_mime_type: 'video/mp4', original_asset_size_bytes: 100 };
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('FROM howdi_org.howdi_school_hots_media_jobs j WHERE')) return { rows: [row] };
    if (sql.includes("SET generation_state='running'")) {
      row = { ...row, generation_state: 'running', provider_attempts: 1, provider_request_key: 'b'.repeat(64) };
      return { rows: [{ ...row }] };
    }
    if (sql.includes("SET generation_state='failed'")) return { rows: [] };
    return { rows: [] };
  } }) };
  const svc = createSchoolHots({ pool: readyPool(), db, provider: { start: async () => ({ definitiveFailure: true, failureCode: 'raw-secret-password' }) } });
  await assert.rejects(svc.generate(staff(['hots.media.generate','hots.media.manage_all']), 'HVT-ABCDEF'), (e) => {
    assert.equal(e.code, 'PROVIDER_REJECTED');
    assert.doesNotMatch(e.message, /raw-secret-password/);
    return true;
  });
});

test('requester cannot review their own generated media', async () => {
  let updates = 0;
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('FROM howdi_org.howdi_school_hots_media_jobs j WHERE')) return { rows: [{ id: '1', public_code: 'HVT-ABCDEF', requested_by_user_id: '40', section_id: '3',
      generation_state: 'ready', review_state: 'pending', approval_state: 'pending' }] };
    if (sql.startsWith('UPDATE')) updates += 1;
    return { rows: [] };
  } }) };
  const svc = createSchoolHots({ pool: readyPool(), db });
  await assert.rejects(svc.review(staff(['hots.media.review','hots.media.manage_all']), 'HVT-ABCDEF',
    { outcome: 'reviewed', corrections: 'Checked captions' }), { code: 'SECOND_PERSON_REQUIRED', http: 403 });
  assert.equal(updates, 0);
});

test('approver cannot be requester or teacher reviewer and no state write occurs', async () => {
  let updates = 0;
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('FROM howdi_org.howdi_school_hots_media_jobs j WHERE')) return { rows: [{ id: '1', public_code: 'HVT-ABCDEF', requested_by_user_id: '40',
      reviewed_by_user_id: '41', section_id: '3', generation_state: 'ready', review_state: 'reviewed', approval_state: 'pending' }] };
    if (sql.startsWith('UPDATE')) updates += 1;
    return { rows: [] };
  } }) };
  const svc = createSchoolHots({ pool: readyPool(), db });
  await assert.rejects(svc.approve(staff(['hots.media.approve','hots.media.manage_all']), 'HVT-ABCDEF',
    { decision: 'approve', reason_code: 'age_band_verified' }), { code: 'SECOND_PERSON_REQUIRED', http: 403 });
  assert.equal(updates, 0);
});

test('assignment persists the independently verified learner-policy decision reference', async () => {
  const S = require('../school/school-structure.cjs');
  const originalResolveSection = S.resolveSection;
  let insertedValues;
  let insertedSql;
  S.resolveSection = async () => ({
    year: { name: '2026-27' }, cls: { label: '4' }, section: { id: '3', name: 'A' },
  });
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql, values) => {
    if (sql.includes('FROM howdi_org.howdi_school_hots_media_jobs j WHERE')) return { rows: [{
      id: '1', public_code: 'HVT-ABCDEF', requested_by_user_id: '41', section_id: '3', age_band: '6-9',
      generation_state: 'ready', review_state: 'reviewed', approval_state: 'approved',
    }] };
    if (sql.includes('FROM howdi_org.howdi_school_students WHERE')) return { rows: [{ id: '99', section_id: '3', status: 'active' }] };
    if (sql.includes('INSERT INTO howdi_org.howdi_school_hots_assignments')) {
      insertedSql = sql;
      insertedValues = values;
      return { rows: [{ public_code: 'HVA-ABCDEF', status: 'active' }] };
    }
    return { rows: [] };
  } }) };
  try {
    const svc = createSchoolHots({ pool: readyPool(), db, learnerPolicy: { validateAssignment: async () => ({
      accepted: true, ageBand: '6-9', tenantCode: 'ORG-AAAAAA', decisionRef: 'policy:trusted-decision-0001',
    }) } });
    const ctx = { ...staff(['hots.media.assign','hots.media.manage_all']), can: (cap) => ['hots.media.assign','hots.media.manage_all','school.structure'].includes(cap) };
    const result = await svc.assign(ctx, 'HVT-ABCDEF', { year: '2026-27', class: '4', section: 'A', student: 'ADM-99' });
    assert.equal(result.assignment.code, 'HVA-ABCDEF');
    assert.ok(insertedValues);
    assert.match(insertedSql, /assigned_by_user_id,policy_decision_ref\)/);
    assert.equal(insertedValues[6], 'policy:trusted-decision-0001');
  } finally {
    S.resolveSection = originalResolveSection;
  }
});

test('learner media remains unavailable without verified learner-age and consent policy adapter', async () => {
  let tenantCalls = 0;
  const db = { asTenant: async () => { tenantCalls += 1; } };
  const svc = createSchoolHots({ pool: readyPool(), db, mediaStore: { createPlaybackSession: async () => ({}) } });
  await assert.rejects(svc.learnerContent(staff(['self.view']), 'HVA-ABCDEF'), { code: 'HOTS_LEARNER_POLICY_UNAVAILABLE', http: 503 });
  assert.equal(tenantCalls, 0);
  assert.deepEqual(AGE_BANDS, ['2-5','6-9','10-14']);
});

test('age band 2-5 is never served by a learner self-session route', async () => {
  let tenantCalls = 0;
  const db = { asTenant: async () => { tenantCalls += 1; } };
  const svc = createSchoolHots({ pool: readyPool(), db,
    mediaStore: { createPlaybackSession: async () => ({ accepted: true, sessionId: 'a'.repeat(32), expiresAt: new Date(Date.now() + 60_000).toISOString() }) },
    learnerPolicy: { resolveLearner: async () => ({ accepted: true, permissionVerified: true, tenantCode: 'ORG-AAAAAA', ageBand: '2-5' }) } });
  await assert.rejects(svc.learnerContent(staff(['self.view']), 'HVA-ABCDEF'), { code: 'GUARDIAN_OR_TEACHER_REQUIRED', http: 403 });
  assert.equal(tenantCalls, 0);
});

test('private playback returns only a bounded session identifier, never asset references or public URLs', async () => {
  const db = { asTenant: async (_ctx, fn) => fn({
    query: async (sql) => {
      if (sql.includes('SELECT a.public_code')) return { rows: [{
        public_code: 'HVA-ABCDEF', student_id: '99', section_id: '3', job_code: 'HVT-ABCDEF', topic: 'Fractions',
        objective: 'Compare halves', age_band: '6-9', generated_asset_ref: 'artifact:school/private-video',
        captions: [{ code: 'c1', text: 'A half' }], checkpoints: [{ code: 'p1', text: 'Choose a half' }],
      }] };
      return { rows: [] };
    },
  }) };
  const store = { createPlaybackSession: async () => ({ accepted: true, sessionId: 'a'.repeat(32), expiresAt: new Date(Date.now() + 60_000).toISOString() }) };
  const learnerPolicy = { resolveLearner: async () => ({ accepted: true, permissionVerified: true, tenantCode: 'ORG-AAAAAA', ageBand: '6-9', studentId: '99' }) };
  const svc = createSchoolHots({ pool: readyPool(), db, mediaStore: store, learnerPolicy });
  const result = await svc.learnerContent(staff(['self.view']), 'HVA-ABCDEF');
  const json = JSON.stringify(result);
  assert.equal(result.playback.session_id, 'a'.repeat(32));
  assert.doesNotMatch(json, /artifact:|https?:|student_id|tenant_id|99/);
});

test('school routes expose the tenant-bound HOTS contract with no-store responses', () => {
  const routes = createSchoolV8({ pool: readyPool(false), viewer: async () => ({ id: '40' }), ready: async () => ({ ok: true }),
    db: { asUser: async (_user, fn) => fn({ query: async () => ({ rows: [{ tenant_id: '10', public_code: 'ORG-AAAAAA', kind: 'school', bundle: 'principal', capability: 'hots.media.read' }] }) }),
      asTenant: async () => { throw new Error('HOTS schema remains unavailable in the fixture'); } },
    resolveHandleToUserId: async () => null });
  for (const route of [
    'POST /api/v8/school/hots/media-jobs','GET /api/v8/school/hots/media-jobs','GET /api/v8/school/hots/media-jobs/:code',
    'GET /api/v8/school/hots/media-jobs/:code/preview','POST /api/v8/school/hots/media-jobs/:code/generate',
    'POST /api/v8/school/hots/media-jobs/:code/retry','POST /api/v8/school/hots/media-jobs/:code/refresh',
    'POST /api/v8/school/hots/media-jobs/:code/cancel','POST /api/v8/school/hots/media-jobs/:code/review',
    'POST /api/v8/school/hots/media-jobs/:code/approval','POST /api/v8/school/hots/media-jobs/:code/assignments',
    'GET /api/v8/school/hots/assignments/:code/content','POST /api/v8/school/hots/assignments/:code/progress',
  ]) assert.ok(routes._routes.includes(route), route);
});

test('HOTS proposal retains tenant RLS, internal state guards and runtime delete denial', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(path.join(__dirname, '../schema-proposals/school-hots-media-v1.sql'), 'utf8');
  assert.equal((sql.match(/FORCE ROW LEVEL SECURITY/g) || []).length, 3);
  assert.match(sql, /howdi_org\.ctx_tenant\(\)/);
  assert.match(sql, /HOTS request capability required/);
  assert.match(sql, /HOTS approval requires a distinct authority/);
  assert.match(sql, /HOTS progress learner\/assignment mismatch/);
  assert.doesNotMatch(sql, /GRANT\s+(?:ALL|DELETE)[^;]*TO\s+howdi_app/i);
  assert.match(sql, /0036 remains HOLD/);
  assert.equal((sql.match(/^ALTER TABLE howdi_org\.howdi_school_consents\b/gm) || []).length, 0, 'HOTS proposal leaves existing consent schema unchanged');
  assert.match(sql, /request_fingerprint CHAR\(64\) NOT NULL/);
  assert.match(sql, /policy_decision_ref VARCHAR\(190\) NOT NULL/);
});
