'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { myClasses } = require('../school/school-structure.cjs');
const { createNote, listNotes } = require('../school/school-academics.cjs');

const ctx = { tenantId: '4', userId: '12', can: () => true };
const note = { class: 'Class 8', section: 'A', subject: 'MATH', title: 'Revision', body: 'Use the workbook.' };

function fakeDb(steps) {
  let index = 0;
  return {
    asTenant: async (context, run) => {
      assert.equal(context.tenantId, ctx.tenantId);
      assert.equal(context.userId, ctx.userId);
      return run({ query: async (sql, args) => {
        const step = steps[index++];
        assert.ok(step, 'unexpected database call');
        assert.match(sql, step.sql);
        step.check?.(sql, args);
        return { rows: step.rows || [] };
      } });
    },
    complete: () => assert.equal(index, steps.length, 'expected database calls completed'),
  };
}

function sectionQueries(yearName, yearId, classId, sectionId, { active = false } = {}) {
  return [
    {
      sql: active ? /status = 'active'/ : /name = \$2/,
      rows: [{ name: yearName, id: yearId, status: active ? 'active' : 'closed' }],
      check: (sql, args) => assert.deepEqual(args, active ? ['4'] : ['4', yearName]),
    },
    {
      sql: /FROM howdi_org\.howdi_school_classes WHERE tenant_id = \$1 AND year_id = \$2 AND label = \$3/,
      rows: [{ id: classId, label: 'Class 8' }],
      check: (sql, args) => assert.deepEqual(args, ['4', yearId, 'Class 8']),
    },
    {
      sql: /FROM howdi_org\.howdi_school_sections WHERE tenant_id = \$1 AND class_id = \$2 AND name = \$3/,
      rows: [{ id: sectionId, name: 'A' }],
      check: (sql, args) => assert.deepEqual(args, ['4', classId, 'A']),
    },
  ];
}

function yearConflict(yearId, rows = []) {
  return {
    sql: /c\.year_id <> \$4/,
    rows,
    check: (sql, args) => {
      assert.match(sql, /c\.tenant_id = sec\.tenant_id/);
      assert.deepEqual(args, ['4', 'Class 8', 'A', yearId]);
    },
  };
}

function noteQueries(yearId, sectionId, subjectId, accepted) {
  return [
    {
      sql: /FROM howdi_org\.howdi_school_subjects WHERE tenant_id = \$1 AND year_id = \$2 AND code = \$3/,
      rows: [{ id: subjectId, code: 'MATH', name: 'Mathematics' }],
      check: (sql, args) => assert.deepEqual(args, ['4', yearId, 'MATH']),
    },
    {
      sql: /INSERT INTO howdi_org\.howdi_school_notes/,
      rows: accepted ? [{ public_code: 'NT-ABCDEF' }] : [],
      check: (sql, args) => {
        assert.match(sql, /ss\.tenant_id = sec\.tenant_id AND ss\.section_id = sec\.id/);
        assert.match(sql, /sec\.tenant_id = \$1 AND sec\.id = \$3 AND ss\.subject_id = \$4/);
        assert.match(sql, /sec\.class_teacher_user_id = \$8 OR ss\.teacher_user_id = \$8/);
        assert.match(args[1], /^NT-[A-Z2-7]{6}$/);
        assert.deepEqual(args.slice(2), [sectionId, subjectId, 'Revision', 'Use the workbook.', 'notes', '12']);
        assert.equal(args[0], '4');
      },
    },
  ];
}

function auditQueries(yearName) {
  return [
    { sql: /pg_advisory_xact_lock/ },
    { sql: /SELECT seq, hash FROM howdi_org\.howdi_org_audit_events/ },
    {
      sql: /INSERT INTO howdi_org\.howdi_org_audit_events/,
      check: (sql, args) => assert.deepEqual(args.slice(5, 8), ['school.note_published', 'section', `${yearName}/Class 8/A/MATH`]),
    },
  ];
}

test('my classes retains academic year on assignments with the same section and subject labels', async () => {
  const subjects = ['2026-27', '2025-26'].map((year) => ({ year, class: 'Class 8', section: 'A', subject: 'MATH' }));
  const classes = subjects.map(({ subject, ...scope }) => ({ ...scope, is_class_teacher: false, students: 2 }));
  const db = fakeDb([
    {
      sql: /SELECT c\.label AS class, sec\.name AS section, y\.name AS year/,
      rows: classes,
      check: (sql, args) => {
        assert.match(sql, /s\.year_id = y\.id/);
        assert.match(sql, /ss\.teacher_user_id = \$2/);
        assert.deepEqual(args, ['4', '12']);
      },
    },
    {
      sql: /s\.code AS subject, y\.name AS year/,
      rows: subjects,
      check: (sql, args) => {
        assert.match(sql, /s\.tenant_id = ss\.tenant_id AND s\.year_id = y\.id/);
        assert.match(sql, /ss\.tenant_id = \$1 AND ss\.teacher_user_id = \$2/);
        assert.deepEqual(args, ['4', '12']);
      },
    },
  ]);
  assert.deepEqual(await myClasses(db, ctx), { classes, subjects });
  db.complete();
});

test('explicit year binds note publication and its audit to the same section and subject', async () => {
  const db = fakeDb([
    ...sectionQueries('2025-26', '20', '200', '201'),
    ...noteQueries('20', '201', '202', true),
    ...auditQueries('2025-26'),
  ]);
  assert.deepEqual(await createNote(db, ctx, { ...note, year: '2025-26' }), {
    code: 'NT-ABCDEF', year: '2025-26', class: 'Class 8', section: 'A', subject: 'MATH', title: 'Revision', kind: 'notes',
  });
  db.complete();
});

test('an unmatched exact subject assignment does not publish or append an audit event', async () => {
  const db = fakeDb([
    ...sectionQueries('2026-27', '30', '300', '301'),
    ...noteQueries('30', '301', '302', false),
  ]);
  await assert.rejects(createNote(db, ctx, { ...note, year: '2026-27' }), { http: 403, code: 'NOT_YOUR_CLASS' });
  db.complete();
});

test('ambiguous yearless note reads and writes stop before accessing note rows', async () => {
  const steps = [...sectionQueries('2026-27', '30', '300', '301', { active: true }), yearConflict('30', [{}])];
  for (const action of [createNote, listNotes]) {
    const db = fakeDb(steps);
    await assert.rejects(action(db, ctx, note), { http: 409, code: 'ACADEMIC_YEAR_REQUIRED' });
    db.complete();
  }
});

test('legacy callers keep the active-year default for an unambiguous section', async () => {
  const db = fakeDb([
    ...sectionQueries('2026-27', '30', '300', '301', { active: true }),
    yearConflict('30'),
    ...noteQueries('30', '301', '302', true),
    ...auditQueries('2026-27'),
  ]);
  assert.equal((await createNote(db, ctx, note)).year, '2026-27');
  db.complete();
});

test('publication keeps its role requirement and refuses invalid year input before resolution', async () => {
  const db = fakeDb([]);
  await assert.rejects(createNote(db, { ...ctx, can: () => false }, note), { http: 403, code: 'NOT_ALLOWED' });
  await assert.rejects(createNote(db, ctx, { ...note, year: '' }), { http: 400, code: 'INVALID_INPUT' });
  await assert.rejects(createNote(db, ctx, { ...note, year: ['2026-27'] }), { http: 400, code: 'INVALID_INPUT' });
  db.complete();
});
