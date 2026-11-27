'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorksV8Onboarding } = require('../works-v8-onboarding.cjs');

const applicationRef = 'WAP-A1B2C3D4E5F6';
const applicationRoute = '/api/v8/works/application';
const decisionRoute = '/api/admin/v8/works/applications/' + applicationRef + '/decide';
const application = {
  id: '7101', user_id: '4101', status: 'draft', full_name: 'Test applicant',
  dob_confirmed: true, city: 'Fixture City', pincode: '500001', kyc_document_type: 'pan',
  kyc_id_last4: '1234', kyc_document_file: 'private-id-fixture', live_selfie_file: 'private-selfie-fixture',
  services: ['fixture-service'], hours: [{ weekday: 1, start_min: 600, end_min: 660 }],
  expected_starting_price: 200, consent: true, declaration: true,
};
const approval = { decision: 'approve', checks: { identity: true, selfie: true, skill: true } };

function harness({
  initial = {}, fresh = {}, account = { is_active: true, account_status: 'ACTIVE' },
  selectedServices = [{ id: '17', service_code: 'fixture-service' }], auditError = false, editResult = [], roleAvailable = true,
  reviewerUserIds = [], reviewerUnavailable = false,
} = {}) {
  const calls = [];
  const committed = { ...application, ...initial };
  const locked = { ...committed, ...fresh };
  let writes = {};
  const transaction = {
    async query(sql, params) {
      calls.push({ type: 'transaction', sql, params });
      if (sql === 'BEGIN') return {};
      if (sql === 'COMMIT') { Object.assign(committed, writes); return {}; }
      if (sql === 'ROLLBACK') { writes = {}; return {}; }
      if (/SELECT (id|status) FROM works_worker_applications/.test(sql)) return { rows: [locked] };
      if (sql.includes('SELECT a.*')) return { rows: [locked] };
      if (sql.includes('SELECT phone, is_active')) return { rows: account ? [account] : [] };
      if (sql.includes('SELECT id, service_code FROM works_services')) return { rows: selectedServices };
      if (sql.includes('SELECT id, worker_code FROM works_workers')) return { rows: [] };
      if (sql.includes('INSERT INTO works_workers')) return { rows: [{ id: '9901', worker_code: 'WRK-TEST' }] };
      if (sql.includes("SET status='submitted'")) writes.status = 'submitted';
      if (sql.includes('SET status=$2')) writes.status = params[1];
      if (sql.includes('INSERT INTO user_roles')) return { rowCount: roleAvailable ? 1 : 0 };
      if (auditError && sql.includes('INSERT INTO howdi_v8_worker_app_events')) throw new Error('simulated event write failure');
      return { rowCount: 1, rows: [] };
    },
    release(error) { calls.push({ type: 'release', error }); },
  };
  const api = createWorksV8Onboarding({
    pool: {
      async query(sql, params) {
        calls.push({ type: 'pool', sql, params });
        if (sql.includes('SELECT public_username')) return { rows: [{ public_username: 'fixture-handle' }] };
        if (sql.includes('SELECT a.*')) return { rows: [committed] };
        if (sql.includes('FROM howdi_v8_worker_app_events')) return { rows: [] };
        if (sql.includes('SELECT u.phone')) return { rows: [] };
        if (sql.includes('SELECT service_code, name')) return { rows: [{ service_code: 'fixture-service', name: 'Fixture Service' }] };
        if (sql.includes('WITH edited AS') || sql.includes('WITH prior AS')) return { rowCount: editResult.length, rows: editResult };
        assert.fail('Unexpected pool query: ' + sql);
      },
      async connect() { return transaction; },
    },
    async getBody(req) { return req.body; },
    async notify(...args) { calls.push({ type: 'notify', args }); },
    async auditAdmin(...args) { calls.push({ type: 'admin-audit', args }); },
    async getReviewerIdentity() { if (reviewerUnavailable) throw new Error('identity lookup unavailable'); return { status: 'unverified', userIds: reviewerUserIds }; },
    helpers: {
      viewer: async () => ({ id: application.user_id }), limited: () => false,
      ok: (res, body) => Object.assign(res, { status: 200, body }),
      fail: (res, status, code) => Object.assign(res, { status, code }),
      savePrivate: () => ({ file: 'private-new-fixture' }),
      deletePrivate: (file) => calls.push({ type: 'deleted-file', file }),
      authorCols: () => '', authorJoins: () => '', authorDto: () => ({}),
    },
    messages: {
      issue: async () => new Map([[application.id, applicationRef]]), resolve: async () => application.id,
      line: (value) => String(value ?? ''), text: (value) => String(value ?? ''),
      iso: (value) => value ?? null, money: Number,
    },
  });
  async function request(path, method, body) {
    const res = {};
    const req = { method, body, adminSession: { id: 'fixture-staff-id', auth_method: 'staff' }, howdiAdminSession: { username: 'fixture-staff' } };
    assert.equal(await api.handle(req, res, new URL(path, 'http://fixture.invalid')), true);
    return res;
  }
  return { calls, committed, request };
}

test('a reviewer linked to the applicant is denied before a Works role decision begins', async () => {
  const h = harness({ initial: { status: 'submitted' }, reviewerUserIds: [application.user_id] });
  const res = await h.request(decisionRoute, 'POST', approval);
  assert.equal(res.status, 403);
  assert.equal(res.code, 'REVIEWER_CONFLICT');
  assert.equal(h.calls.some((call) => call.type === 'transaction'), false);
});

test('Works role decisions fail closed when reviewer identity cannot be verified', async () => {
  const h = harness({ initial: { status: 'submitted' }, reviewerUnavailable: true });
  const res = await h.request(decisionRoute, 'POST', approval);
  assert.equal(res.status, 503);
  assert.equal(res.code, 'REVIEWER_INDEPENDENCE_UNAVAILABLE');
  assert.equal(h.calls.some((call) => call.type === 'transaction'), false);
});

test('submit commits status, timestamp, pending grant and applicant history together', async () => {
  const h = harness({ initial: { status: 'info_requested' } });
  const res = await h.request(applicationRoute + '/submit', 'POST');
  assert.equal(res.status, 200);
  assert.equal(res.body.application.public_key, applicationRef);
  assert.equal(res.body.application.status, 'submitted');
  assert.ok(!Object.hasOwn(res.body.application, 'user_id') && !Object.hasOwn(res.body.application, 'id'));
  const writes = h.calls.filter((call) => call.type === 'transaction');
  assert.match(writes[1].sql, /user_id=\$2 FOR UPDATE/);
  assert.ok(writes.some((call) => /submitted_at=NOW/.test(call.sql)));
  assert.ok(writes.some((call) => /INSERT INTO user_roles.*PENDING/.test(call.sql)));
  assert.ok(writes.some((call) => call.params?.includes('resubmitted')));
  assert.equal(writes.at(-1).sql, 'COMMIT');
  assert.ok(h.calls.findIndex((call) => call.sql === 'COMMIT') < h.calls.findIndex((call) => call.type === 'notify'));
});

test('an overlapping submission sees the locked state and writes nothing', async () => {
  const h = harness({ fresh: { status: 'submitted' } });
  assert.deepEqual(await h.request(applicationRoute + '/submit', 'POST'), { status: 409, code: 'INVALID_STATE' });
  assert.ok(h.calls.some((call) => call.sql === 'ROLLBACK'));
  assert.ok(!h.calls.some((call) => /INSERT INTO user_roles|SET status='submitted'/.test(call.sql || '') || call.type === 'notify'));
});

test('a history insert failure rolls back the submission and suppresses notification', async () => {
  const h = harness({ auditError: true });
  await assert.rejects(h.request(applicationRoute + '/submit', 'POST'), /event write failure/);
  assert.ok(h.calls.some((call) => call.sql === 'ROLLBACK'));
  assert.equal(h.committed.status, 'draft');
  assert.ok(!h.calls.some((call) => call.sql === 'COMMIT' || call.type === 'notify'));
});

test('overlapping draft edit and document upload do not change a frozen application', async () => {
  const h = harness();
  assert.deepEqual(await h.request(applicationRoute, 'PUT', {}), { status: 409, code: 'LOCKED' });
  assert.deepEqual(await h.request(applicationRoute + '/document', 'POST', { kind: 'id' }), { status: 409, code: 'LOCKED' });
  assert.ok(h.calls.some((call) => /WITH edited AS/.test(call.sql || '') && call.params.at(-1) === application.user_id));
  assert.ok(h.calls.some((call) => /WITH prior AS/.test(call.sql || '') && call.params.at(-1) === application.user_id));
  assert.deepEqual(h.calls.filter((call) => call.type === 'deleted-file').map((call) => call.file), ['private-new-fixture']);
});

for (const [name, options, code] of [
  ['suspended account', { account: { is_active: true, account_status: 'SUSPENDED' } }, 'APPLICANT_UNAVAILABLE'],
  ['missing account', { account: null }, 'APPLICANT_UNAVAILABLE'],
  ['retired or missing service', { selectedServices: [] }, 'SERVICE_UNAVAILABLE'],
  ['incomplete reviewed application', { fresh: { live_selfie_file: null } }, 'APPLICATION_INCOMPLETE'],
]) {
  test('approval fails closed for ' + name, async () => {
    const h = harness({ initial: { status: 'submitted' }, ...options });
    assert.deepEqual(await h.request(decisionRoute, 'POST', approval), { status: 409, code });
    assert.ok(h.calls.some((call) => call.sql === 'ROLLBACK'));
    assert.ok(!h.calls.some((call) => /INSERT INTO works_workers|INSERT INTO user_roles|COMMIT/.test(call.sql || '') || call.type === 'notify'));
    assert.equal(h.committed.status, 'submitted');
  });
}

test('eligible approval activates the worker using the locked application snapshot', async () => {
  const h = harness({ initial: { status: 'submitted' }, fresh: { full_name: 'Reviewed fixture' } });
  const res = await h.request(decisionRoute, 'POST', approval);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.worker, { ref: 'WRK-TEST' });
  const worker = h.calls.find((call) => /INSERT INTO works_workers/.test(call.sql || ''));
  assert.equal(worker.params[1], 'Reviewed fixture');
  assert.ok(h.calls.some((call) => /INSERT INTO user_roles.*ACTIVE/.test(call.sql || '')));
  assert.ok(h.calls.some((call) => call.type === 'admin-audit'));
});

test('a missing or disabled Worker role leaves submit and approval unchanged', async () => {
  const submit = harness({ roleAvailable: false });
  const decide = harness({ initial: { status: 'submitted' }, roleAvailable: false });
  assert.deepEqual(await submit.request(applicationRoute + '/submit', 'POST'), { status: 503, code: 'ROLE_CATALOG_UNAVAILABLE' });
  assert.deepEqual(await decide.request(decisionRoute, 'POST', approval), { status: 503, code: 'ROLE_CATALOG_UNAVAILABLE' });
  for (const h of [submit, decide]) {
    assert.ok(h.calls.some((call) => call.sql === 'ROLLBACK'));
    assert.ok(!h.calls.some((call) => call.sql === 'COMMIT' || call.type === 'notify'));
  }
  assert.equal(submit.committed.status, 'draft');
  assert.equal(decide.committed.status, 'submitted');
});
