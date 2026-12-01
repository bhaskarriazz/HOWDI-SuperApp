'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listAssessments, assessmentMarks } = require('../school/school-academics.cjs');

const TENANT_ID = 'school-41';
const assessments = [
  { id: 71, public_code: 'ASM-AAAAAA', year: '2027-28', name: 'Previous-year test', max_marks: '25', state: 'published',
    published_at: null, subject: 'MATH', section: 'A', class: 'Class 8' },
  { id: 82, public_code: 'ASM-BBBBBB', year: '2028-29', name: 'Current-year test', max_marks: '30', state: 'draft',
    published_at: null, subject: 'SCI', section: 'B', class: 'Class 9' },
];

function fixtureDb() {
  const calls = [];
  return {
    calls,
    async asTenant(ctx, callback) {
      return callback({
        async query(sql, params = []) {
          const text = String(sql).replace(/\s+/g, ' ');
          calls.push({ text, params });
          if (text.includes('FROM howdi_org.howdi_school_assessments a') && text.includes('public_code = $2')) {
            return { rows: assessments.filter((row) => row.public_code === params[1]).map((row) => ({
              id: row.id, public_code: row.public_code, section_id: 4, year: row.year, name: row.name,
              max_marks: row.max_marks, state: row.state, entered_by_user_id: '7005', reviewed_by_user_id: null, approved_by_user_id: null,
            })) };
          }
          if (text.includes('FROM howdi_org.howdi_school_assessments a')) {
            return { rows: assessments };
          }
          if (text.includes('FROM howdi_org.howdi_school_marks m')) {
            return { rows: params[1] === 71 ? [{ admission_no: 'A-101', full_name: 'Synthetic learner', score: '22', version: 1 }] : [] };
          }
          throw new Error(`Unexpected query: ${text}`);
        },
      });
    },
  };
}

const schoolContext = (capabilities = ['members.view', 'marks.enter']) => ({
  tenantId: TENANT_ID,
  can: (capability) => capabilities.includes(capability),
});

test('SC03 result contracts return the year stored on each assessment for current and historical years', async () => {
  const db = fixtureDb();
  const ctx = schoolContext();

  const listed = await listAssessments(db, ctx);
  assert.deepEqual(listed.assessments.map(({ code, year }) => ({ code, year })), [
    { code: 'ASM-AAAAAA', year: '2027-28' },
    { code: 'ASM-BBBBBB', year: '2028-29' },
  ]);

  const previous = await assessmentMarks(db, ctx, 'ASM-AAAAAA');
  const current = await assessmentMarks(db, ctx, 'ASM-BBBBBB');
  assert.equal(previous.year, '2027-28');
  assert.equal(previous.marks.length, 1);
  assert.equal(current.year, '2028-29');
  assert.equal(current.marks.length, 0);

  for (const result of [...listed.assessments, previous, current]) {
    for (const internalField of ['id', 'tenant_id', 'year_id', 'section_id', 'subject_id']) {
      assert.equal(Object.hasOwn(result, internalField), false, `${internalField} must not enter public result DTOs`);
    }
  }

  assert.ok(db.calls.length >= 5);
  for (const call of db.calls) assert.equal(call.params[0], TENANT_ID, 'every query remains scoped to the verified tenant');
  const assessmentQueries = db.calls.filter((call) => call.text.includes('FROM howdi_org.howdi_school_assessments a'));
  assert.equal(assessmentQueries.length, 3);
  for (const call of assessmentQueries) {
    assert.match(call.text, /JOIN howdi_org\.howdi_school_years y ON y\.id = a\.year_id AND y\.tenant_id = a\.tenant_id/);
  }
  assert.match(assessmentQueries.find((call) => call.text.includes('public_code = $2')).text,
    /WHERE a\.tenant_id = \$1 AND a\.public_code = \$2/);
});

test('SC03 result reads still require the existing capabilities before querying', async () => {
  const db = fixtureDb();
  const noRead = schoolContext([]);
  await assert.rejects(listAssessments(db, noRead), /cannot do this/i);
  await assert.rejects(assessmentMarks(db, noRead, 'ASM-AAAAAA'), /cannot do this/i);
  assert.equal(db.calls.length, 0, 'a denied request must not query result data');
});
