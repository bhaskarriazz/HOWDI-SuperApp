'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorksV8Onboarding } = require('../works-v8-onboarding.cjs');
const { createOrgAdminApiV1 } = require('../org/org-admin-api-v1.cjs');

test('V8 Worker queue applies bound search, status, allowlisted sort and pagination; returns all-status counts', async () => {
  const calls = [];
  const pool = { async query(sql, args = []) {
    calls.push({ sql, args });
    if (sql.includes('GROUP BY 1')) return { rows: [{ s: 'submitted', n: 4 }, { s: 'info_requested', n: 2 }] };
    if (sql.includes('SELECT COUNT(*)::int AS n')) return { rows: [{ n: 2 }] };
    if (sql.includes('SELECT a.*')) return { rows: [] };
    assert.fail(`Unexpected query ${sql}`);
  } };
  const res = {};
  const ok = (out, body) => Object.assign(out, { status: 200, body: { status: 'success', ...body } });
  const fail = (out, status, code, message) => Object.assign(out, { status, body: { code, message } });
  const module = createWorksV8Onboarding({ pool, getBody: async () => ({}), notify: async () => {}, auditAdmin: async () => {},
    helpers: { ok, fail }, messages: {} });
  await module.handle({ method: 'GET', howdiAdminSession: { username: 'reviewer' } }, res,
    new URL('http://local/api/admin/v8/works/applications?status=info_requested&q=worker&page=3&pageSize=10&sort=name&order=desc'));
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'success');
  assert.equal(res.body.selectedStatus, 'info_requested');
  assert.equal(res.body.counts.submitted, 4);
  assert.equal(res.body.counts.info_requested, 2);
  assert.deepEqual(res.body.pagination, { page: 3, pageSize: 10, total: 2, totalPages: 1 });
  const list = calls.find((x) => x.sql.includes('SELECT a.*'));
  assert.deepEqual(list.args, ['%worker%', 'info_requested', 10, 20]);
  assert.match(list.sql, /ORDER BY LOWER\(a\.full_name\) DESC,a\.id DESC LIMIT \$3 OFFSET \$4/);
  assert.equal(calls.some((x) => x.sql.includes('%worker%')), false, 'search input is bound, not interpolated');
});

test('Organisation/School queue keeps public metadata only and composes status, search, kind and cursor-safe order filters', async () => {
  const calls = [];
  const query = async (sql, args = []) => {
    calls.push({ sql, args });
    if (sql.includes('GROUP BY t.status')) return { rows: [{ s: 'applied', n: 3 }, { s: 'correction_requested', n: 1 }] };
    if (sql.includes('to_char(t.created_at')) return { rows: [] };
    if (sql.includes('COUNT(*)::int AS n')) return { rows: [{ n: 4 }] };
    assert.fail(`Unexpected query ${sql}`);
  };
  const out = {};
  const db = { asAdmin: async (_username, fn) => fn({ query }) };
  const api = createOrgAdminApiV1({ pool: { query }, db, ready: async () => ({ ok: true }),
    getAdminSession: async (req) => req.session, adminRoles: async () => ['org_reviewer'], resolveHandles: async () => new Map() });
  const res = { writeHead(status) { this.status = status; }, end(body) { this.body = JSON.parse(body); } };
  await api.handle({ method: 'GET', session: { username: 'reviewer' } }, res,
    new URL('http://local/api/admin/v1/org/applications?status=all&q=school&kind=school&pageSize=7&order=desc'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.counts, { ...Object.fromEntries(['applied', 'under_verification', 'correction_requested', 'approved', 'rejected', 'provisioned', 'handed_over', 'active', 'suspended', 'closing', 'closed'].map((s) => [s, 0])), applied: 3, correction_requested: 1 });
  assert.deepEqual(res.body.pagination, { pageSize: 7, total: 4, hasMore: false });
  assert.equal(res.body.applications.length, 0);
  const list = calls.find((x) => x.sql.includes('to_char(t.created_at'));
  assert.deepEqual(list.args, ['%school%', 'school', null, null, null, 8]);
  assert.match(list.sql, /t\.created_at DESC,t\.public_code DESC LIMIT \$6/);
  assert.equal(list.sql.includes('user_id'), false, 'queue query does not fetch applicant identity');
});
