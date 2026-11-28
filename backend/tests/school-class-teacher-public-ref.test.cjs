'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listClasses, setClassTeacher } = require('../school/school-structure.cjs');

const INTERNAL_TEACHER_ID = '987654321';
const baseContext = (capability = 'members.view') => ({
  tenantId: 'tenant-a',
  code: 'ORG-SCHOOL-A',
  userId: '123456789',
  can: (name) => name === capability,
});

test('school class list returns the teacher public handle and never the internal account id', async () => {
  const ctx = baseContext();
  let queryText = '';
  const q = { async query(sql) {
    queryText = sql;
    if (sql.includes('howdi_school_years')) return { rows: [{ id: 1, name: '2026-27', status: 'active' }] };
    if (sql.includes('howdi_school_classes')) return { rows: [
      { label: 'Class 8', sort_order: 8, section: 'A', students: 24, class_teacher_user_id: INTERNAL_TEACHER_ID, class_teacher_assigned: true },
      { label: 'Class 8', sort_order: 8, section: 'B', students: 19, class_teacher_user_id: null, class_teacher_assigned: true },
    ] };
    throw new Error(`Unexpected query: ${sql}`);
  } };
  const result = await listClasses({ asTenant: (_ctx, run) => run(q) }, ctx, { resolveHandles: async (ids) => {
    assert.deepEqual(ids, [INTERNAL_TEACHER_ID]);
    return new Map([[INTERNAL_TEACHER_ID, '@kavitha']]);
  } });
  assert.deepEqual(result.classes[0].sections, [
    { name: 'A', students: 24, class_teacher: '@kavitha', class_teacher_assigned: true },
    { name: 'B', students: 19, class_teacher: null, class_teacher_assigned: true },
  ]);
  assert.doesNotMatch(JSON.stringify(result), new RegExp(INTERNAL_TEACHER_ID));
  assert.doesNotMatch(JSON.stringify(result), /class_teacher_user_id/);
  assert.doesNotMatch(queryText, /howdi_connect_profiles/);
});

test('assigning and clearing a class teacher returns only the public handle and assignment state', async () => {
  const ctx = { ...baseContext('school.structure'), resolveHandle: async () => INTERNAL_TEACHER_ID };
  const q = { async query(sql) {
    if (sql.includes('howdi_school_years')) return { rows: [{ id: 1, name: '2026-27', status: 'active' }] };
    if (sql.includes('howdi_school_classes')) return { rows: [{ id: 2, label: 'Class 8' }] };
    if (sql.includes('howdi_school_sections')) return { rows: [{ id: 3, name: 'A', class_teacher_user_id: null }] };
    if (sql.includes('howdi_org_memberships')) return { rows: [{}] };
    if (sql.includes('UPDATE howdi_org.howdi_school_sections')) return { rows: [] };
    if (sql.includes('pg_advisory_xact_lock') || sql.includes('SELECT seq, hash') || sql.includes('INSERT INTO howdi_org.howdi_org_audit_events')) return { rows: [] };
    throw new Error(`Unexpected query: ${sql}`);
  } };
  const db = { asTenant: (_ctx, run) => run(q) };
  const assigned = await setClassTeacher(db, ctx, { year: '2026-27', class: 'Class 8', section: 'A', teacher: ' @Kavitha ' });
  assert.deepEqual(assigned, { year: '2026-27', class: 'Class 8', section: 'A', class_teacher: '@kavitha', class_teacher_assigned: true });
  assert.doesNotMatch(JSON.stringify(assigned), new RegExp(INTERNAL_TEACHER_ID));

  const cleared = await setClassTeacher(db, ctx, { year: '2026-27', class: 'Class 8', section: 'A', teacher: null });
  assert.deepEqual(cleared, { year: '2026-27', class: 'Class 8', section: 'A', class_teacher: null, class_teacher_assigned: false });
});
