'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSchoolLifecycle } = require('../school/school-lifecycle.cjs');
const S = require('../school/school-structure.cjs');

const ctx = (caps = []) => ({ kind: 'school', tenantId: '10', code: 'ORG-AAAAAA', userId: '40', can: (c) => caps.includes(c) });
const authorized = ['admission.decide', 'school.structure'];
const row = { id: '5', admission_no: 'ADM-5', user_id: '55', status: 'active', section_id: '20', section_name: 'A', class_label: '4', year_id: '2', year_name: '2025-26', year_status: 'closed' };

test('student lifecycle rejects unrelated role labels and roles before tenant queries', async () => {
  let queries = 0;
  const svc = createSchoolLifecycle({ db: { asTenant: async () => { queries += 1; } } });
  await assert.rejects(svc.transition(ctx(['school.structure']), 'ADM-5', {}), { code: 'NOT_ALLOWED', http: 403 });
  assert.equal(queries, 0);
});

test('promotion requires a closed source year and active target year, then uses compare-and-set source section', async () => {
  const S0 = S.resolveSection; const audit0 = S.audit; let studentUpdate;
  S.resolveSection = async () => ({ year: { id: '3', name: '2026-27', status: 'active' }, cls: { label: '5' }, section: { id: '30', name: 'B' } });
  S.audit = async (_q, _ctx, action, _type, _ref, data) => { assert.equal(action, 'school.student_promoted'); assert.equal(data.from, '2025-26/4/A'); };
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql, values) => {
    if (sql.includes('FROM howdi_org.howdi_school_students st')) return { rows: [row] };
    if (sql.includes('UPDATE howdi_org.howdi_school_students SET section_id')) { studentUpdate = values; return { rows: [{ admission_no: 'ADM-5', status: 'active' }] }; }
    return { rows: [] };
  } }) };
  try {
    const result = await createSchoolLifecycle({ db }).transition(ctx(authorized), 'ADM-5', {
      action: 'promote', expected_section: '2025-26/4/A', target_year: '2026-27', target_class: '5', target_section: 'B', reason_code: 'year_completed',
    });
    assert.deepEqual(result.student, { admission_no: 'ADM-5', status: 'active', section: { year: '2026-27', class: '5', name: 'B' } });
    assert.deepEqual(studentUpdate, ['10', '5', '20', '30']);
  } finally { S.resolveSection = S0; S.audit = audit0; }
});

test('stale source section denies lifecycle mutation', async () => {
  let updates = 0;
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('FROM howdi_org.howdi_school_students st')) return { rows: [row] };
    if (sql.startsWith('UPDATE')) updates += 1;
    return { rows: [] };
  } }) };
  await assert.rejects(createSchoolLifecycle({ db }).transition(ctx(authorized), 'ADM-5', {
    action: 'leave', expected_section: '2024-25/3/A', reason_code: 'withdrawal',
  }), { code: 'SOURCE_SECTION_CHANGED', http: 409 });
  assert.equal(updates, 0);
});

test('leaving atomically ends only the school student membership and records an audit event', async () => {
  const calls = []; let audit;
  const S0 = S.audit; S.audit = async (_q, _ctx, action, _type, _ref, data) => { audit = { action, data }; };
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes('FROM howdi_org.howdi_school_students st')) return { rows: [row] };
    if (sql.includes('UPDATE howdi_org.howdi_org_memberships')) return { rowCount: 1, rows: [{ id: '8' }] };
    if (sql.includes("SET status='left'")) return { rows: [{ admission_no: 'ADM-5', status: 'left' }] };
    return { rows: [] };
  } }) };
  try {
    const result = await createSchoolLifecycle({ db }).transition(ctx(authorized), 'ADM-5', {
      action: 'leave', expected_section: '2025-26/4/A', reason_code: 'school_transfer',
    });
    assert.equal(result.student.status, 'left');
    assert.equal(calls.filter((x) => x.sql.includes('UPDATE howdi_org.howdi_org_memberships')).length, 1);
    assert.match(calls.find((x) => x.sql.includes('UPDATE howdi_org.howdi_org_memberships')).sql, /b\.code='student'/);
    assert.equal(audit.action, 'school.student_left');
  } finally { S.audit = S0; }
});

test('leaving fails closed when linked student membership cannot be ended', async () => {
  let studentWrites = 0;
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('FROM howdi_org.howdi_school_students st')) return { rows: [row] };
    if (sql.includes('UPDATE howdi_org.howdi_org_memberships')) return { rowCount: 0, rows: [] };
    if (sql.includes('UPDATE howdi_org.howdi_school_students')) studentWrites += 1;
    return { rows: [] };
  } }) };
  await assert.rejects(createSchoolLifecycle({ db }).transition(ctx(authorized), 'ADM-5', {
    action: 'leave', expected_section: '2025-26/4/A', reason_code: 'withdrawal',
  }), { code: 'STUDENT_MEMBERSHIP_NOT_ACTIVE', http: 409 });
  assert.equal(studentWrites, 0);
});

test('school router mounts the lifecycle operation under the authenticated space API', () => {
  const { createSchoolV8 } = require('../school/school-routes-v8.cjs');
  const routes = createSchoolV8({ pool: null, viewer: async () => null, ready: async () => ({ ok: false }), db: null,
    resolveHandleToUserId: async () => null });
  assert.ok(routes._routes.includes('POST /api/v8/school/students/:no/lifecycle'));
});
