'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSchoolV8 } = require('../school/school-routes-v8.cjs');

const tenantId = '71';
const schoolCode = 'ORG-AAAAAA';
const sectionInput = '?year=2026-27&class=Class%208&section=A';

function createHarness({ userId, manage }) {
  const queries = [];
  const rows = [
    { public_code: 'NT-AAAAAA', title: 'Owner note', body: 'Text', kind: 'notes', created_at: new Date('2026-01-01T00:00:00Z'), subject: 'MATH', subject_name: 'Mathematics', created_by_user_id: '1001' },
    { public_code: 'NT-BBBBBB', title: 'Other note', body: 'Text', kind: 'exam', created_at: new Date('2026-01-02T00:00:00Z'), subject: 'SCI', subject_name: 'Science', created_by_user_id: '2002' },
  ];
  const db = {
    async asUser(actorId, fn) {
      return fn({
        async query(sql, params = []) {
          queries.push({ text: String(sql), params, userScope: String(actorId) });
          if (String(sql).includes('FROM howdi_org.howdi_org_memberships')) {
            if (!['1001', '2002'].includes(String(actorId)) || params[1] !== schoolCode) return { rows: [] };
            return { rows: [
              { tenant_id: tenantId, public_code: schoolCode, kind: 'school', bundle: 'teacher', capability: 'homework.view' },
              ...(manage && String(actorId) === String(userId) ? [{ tenant_id: tenantId, public_code: schoolCode, kind: 'school', bundle: 'teacher', capability: 'homework.manage' }] : []),
            ] };
          }
          throw new Error(`Unexpected user-scope query: ${sql}`);
        },
      });
    },
    async asTenant(ctx, fn) {
      return fn({
        async query(sql, params = []) {
          const text = String(sql);
          queries.push({ text, params });
          if (text.includes('FROM howdi_org.howdi_school_years')) return { rows: [{ id: '1', name: '2026-27', status: 'active' }] };
          if (text.includes('FROM howdi_org.howdi_school_classes')) return { rows: [{ id: '2', label: 'Class 8' }] };
          if (text.includes('FROM howdi_org.howdi_school_sections')) return { rows: [{ id: '3', name: 'A', class_teacher_user_id: '1001' }] };
          if (text.includes('FROM howdi_org.howdi_school_notes')) return { rows: rows.map((row) => ({
            ...row,
            can_withdraw: row.created_by_user_id === String(params[2]) && params[3] === true,
          })) };
          throw new Error(`Unexpected School query: ${text}`);
        },
      });
    },
  };
  const api = createSchoolV8({
    pool: { async query() { return { rows: [] }; } },
    db,
    ready: async () => ({ ok: true }),
    viewer: async () => ({ id: String(userId) }),
  });
  return { api, queries };
}

async function getNotes(api) {
  let response;
  const res = {
    headersSent: false,
    writeHead(status) { this.statusCode = status; this.headersSent = true; },
    end(body) { response = { status: this.statusCode, json: JSON.parse(body) }; },
  };
  const req = { method: 'GET', headers: { 'x-howdi-space': schoolCode } };
  await api.handle(req, res, new URL(`http://localhost/api/v8/school/notes${sectionInput}`));
  return response;
}

test('School notes expose only author-scoped, capability-backed withdrawal eligibility', async () => {
  const owner = createHarness({ userId: '1001', manage: true });
  const ownerResult = await getNotes(owner.api);
  assert.equal(ownerResult.status, 200);
  assert.deepEqual(ownerResult.json.notes.map((note) => [note.code, note.can_withdraw]), [
    ['NT-AAAAAA', true], ['NT-BBBBBB', false],
  ]);

  const reader = createHarness({ userId: '1001', manage: false });
  const readerResult = await getNotes(reader.api);
  assert.equal(readerResult.status, 200);
  assert.ok(readerResult.json.notes.every((note) => note.can_withdraw === false));

  const secondAuthor = createHarness({ userId: '2002', manage: true });
  const secondAuthorResult = await getNotes(secondAuthor.api);
  assert.deepEqual(secondAuthorResult.json.notes.map((note) => [note.code, note.can_withdraw]), [
    ['NT-AAAAAA', false], ['NT-BBBBBB', true],
  ]);

  for (const result of [ownerResult, readerResult, secondAuthorResult]) {
    const serialized = JSON.stringify(result.json);
    assert.doesNotMatch(serialized, /created_by_user_id|tenant_id|user_id/);
  }
  const noteQuery = owner.queries.find(({ text }) => text.includes('FROM howdi_org.howdi_school_notes'));
  assert.match(noteQuery.text, /n\.created_by_user_id = \$3::bigint AND \$4::boolean AND n\.status = 'published'/);
  assert.deepEqual(noteQuery.params.slice(0, 2), [tenantId, '3']);
  assert.deepEqual(noteQuery.params.slice(2), ['1001', true]);
});
