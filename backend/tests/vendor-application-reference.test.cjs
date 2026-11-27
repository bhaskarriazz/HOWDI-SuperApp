'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const start = source.indexOf('if(req.method==="POST"&&(pathname==="/api/vendors/applications"');
const end = source.indexOf('if(req.method==="GET"&&pathname==="/api/admin/vendors/applications")', start);
assert.ok(start >= 0 && end > start, 'cannot locate the mounted Vendor submission route');
const project = source.split('\n').find((line) => line.trimStart().startsWith('function onboardingApplicationAckRow('));
assert.ok(project, 'cannot locate the production applicant DTO');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction('req', 'res', 'pathname', 'pool', 'sendJSON', 'getBody', 'getSessionUserFromRequest',
  'clean', 'onboardingSubmissionError', 'crypto', 'console', project + '\n' + source.slice(start, end));

const details = {
  businessName: 'Example Foods', ownerName: 'Test Applicant', phone: '9000000000', email: 'example@example.test',
  city: 'Fixture City', category: 'Crafts', gstin: 'fixture-only', consent: true,
  user_id: 'body-cannot-select-owner', applicationCode: 'body-cannot-select-reference',
};

function harness({ user = { id: 41 }, collisions = 0, constraintError } = {}) {
  const calls = [];
  let refSequence = 0;
  const query = async (through, sql, params) => {
    calls.push({ through, sql, params });
    if (!sql.includes('INSERT INTO howdi_vendor_applications')) return { rowCount: 1, rows: [] };
    if (constraintError) throw constraintError;
    if (collisions-- > 0) return { rowCount: 0, rows: [] };
    return { rowCount: 1, rows: [{ application_code: params[1], status: 'new', created_at: '2026-11-28T00:00:00Z',
      id: 'internal-1', user_id: 41, converted_vendor_id: 'internal-2', ...details }] };
  };
  const client = {
    query: (sql, params) => query('client', sql, params),
    release: () => calls.push({ through: 'client', sql: 'RELEASE' }),
  };
  const pool = { query: (sql, params) => query('pool', sql, params), connect: async () => client };
  const submit = async (pathname, body = details) => {
    const res = {};
    await run({ method: 'POST' }, res, pathname, pool,
      (r, status, response) => Object.assign(r, { status, response }),
      async () => body, async () => user,
      (value) => String(value ?? '').trim(), () => null,
      { randomBytes: (length) => Buffer.alloc(length, ++refSequence) }, { error: () => {} });
    return res;
  };
  return { submit, calls };
}

test('all applicant aliases only return the public reference, status and date', async () => {
  for (const route of ['/api/onboarding/vendor/submit', '/api/vendors/applications', '/api/vendor/applications', '/api/vendors/apply']) {
    const h = harness();
    const response = await h.submit(route);
    assert.equal(response.status, 201);
    assert.deepEqual(Object.keys(response.response.application).sort(), ['applicationCode', 'status', 'submittedAt']);
    assert.match(response.response.application.applicationCode, /^HOWDI-VA-[0-9A-F]{24}$/);
    assert.equal(response.response.application.status, 'new');
    const insert = h.calls.find((call) => call.sql.includes('INSERT INTO howdi_vendor_applications'));
    assert.match(insert.sql, /ON CONFLICT \(application_code\) DO NOTHING RETURNING application_code, status, created_at/);
    assert.equal(insert.params[0], 41, 'the applicant identity derives only from the session');
    assert.ok(!insert.params.includes(details.user_id) && !insert.params.includes(details.applicationCode));
  }
});

test('an application code collision retries on the same progressive transaction', async () => {
  const h = harness({ collisions: 2 });
  const reply = await h.submit('/api/onboarding/vendor/submit');
  assert.equal(reply.status, 201);
  const inserts = h.calls.filter((call) => call.sql.includes('INSERT INTO howdi_vendor_applications'));
  assert.equal(inserts.length, 3);
  assert.equal(new Set(inserts.map((call) => call.params[1])).size, 3);
  assert.ok(h.calls.every((call) => call.through === 'client'));
  assert.equal(h.calls[0].sql, 'BEGIN');
  assert.match(h.calls.at(-4).sql, /INSERT INTO user_roles/);
  assert.match(h.calls.at(-3).sql, /DELETE FROM howdi_onboarding_drafts/);
  assert.deepEqual(h.calls.slice(-2).map((call) => call.sql), ['COMMIT', 'RELEASE']);
});

test('exhausted reference attempts roll back while retaining the draft', async () => {
  const h = harness({ collisions: 3 });
  const result = await h.submit('/api/onboarding/vendor/submit');
  assert.equal(result.status, 503);
  assert.equal(result.response.code, 'APPLICATION_REFERENCE_UNAVAILABLE');
  assert.deepEqual(h.calls.slice(-2).map((call) => call.sql), ['ROLLBACK', 'RELEASE']);
  assert.ok(!h.calls.some((call) => /INSERT INTO user_roles|DELETE FROM howdi_onboarding_drafts/.test(call.sql)));
});

test('other constraints are not mistaken for reference conflicts', async () => {
  const error = Object.assign(new Error('fixture constraint violation'), { code: '23514' });
  const h = harness({ constraintError: error });
  await assert.rejects(h.submit('/api/onboarding/vendor/submit'), (cause) => cause === error);
  assert.equal(h.calls.filter((call) => call.sql.includes('INSERT INTO howdi_vendor_applications')).length, 1);
  assert.deepEqual(h.calls.slice(-2).map((call) => call.sql), ['ROLLBACK', 'RELEASE']);
});

test('progressive session and consent checks run before DB access', async () => {
  const guest = harness({ user: null });
  assert.equal((await guest.submit('/api/onboarding/vendor/submit')).status, 401);
  assert.deepEqual(guest.calls, []);
  const denied = harness();
  assert.equal((await denied.submit('/api/onboarding/vendor/submit', { ...details, consent: false })).status, 400);
  assert.deepEqual(denied.calls, []);
});
