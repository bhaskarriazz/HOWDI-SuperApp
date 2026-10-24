'use strict';
// Reviewer conflict of interest: no self-approval; fail closed when independence cannot be established; an independent
// reviewer is required for conflicted cases; refusals are audited; the server decides whatever any screen shows.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0028,0029';
const os = require('os'); const fsx = require('fs'); const pathx = require('path');
process.env.HOWDI_ORG_EVIDENCE_DIR = fsx.mkdtempSync(pathx.join(os.tmpdir(), 'org-evidence-'));
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S; let APP;
const O = '/api/v8/org';
const post = (p, who, body) => h.call('POST', p, { headers: L.asMember(who), body });
const ADMIN = (roles, extra = {}) => ({ ...L.asAdmin(roles, 'test.supervisor.one'), ...extra });
let k = 0;
const move = (code, to, from, extra, checks) => h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, {
  headers: { ...ADMIN(['org_supervisor'], extra), 'idempotency-key': `ind-key-${String(++k).padStart(4, '0')}-xxxxxxxxxxxx` },
  body: { to, reason_code: L.RC(to), expected_status: from, ...(checks ? { checks } : {}) } });
const DETAILS = { legal_name: 'Applicant Shop Private Limited', registration_type: 'gstin', registration_number: '36ABCDE1234F1Z5', address_line: '1 Main Road', city: 'Warangal', state: 'Telangana', pincode: '506002' };
const ALL = { details_ok: true, identity_ok: true, contact_ok: true, authority_ok: true };
const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% x\n').toString('base64');
const status = async (code) => (await h.call('GET', `/api/admin/v1/org/tenants/${code}`, { headers: ADMIN(['org_supervisor']) })).json.tenant.status;
test.before(async () => {
  await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool);
  const r = await post(O + '/applications', L.U.applicant, { kind: 'store', name: 'Applicant Shop Two (example)', position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' });
  APP = r.json.application.code;
  await post(O + '/applications/evidence', L.U.applicant, { code: APP, evidence_type: 'registration_certificate', description: 'GST certificate', file: { name: 'gst.pdf', dataUrl: pdf } });
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('I1 a reviewer whose HOWDI account is not linked cannot decide (fail closed)', async () => {
  const r = await move(APP, 'under_verification', 'applied', { 'x-test-admin-link-status': 'unverified', 'x-test-admin-links': '' });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'REVIEWER_NOT_LINKED');
  assert.equal(await status(APP), 'applied', 'nothing changed');
});

test('I2 when independence cannot be checked, no decision is made (fail closed)', async () => {
  const r = await move(APP, 'under_verification', 'applied', { 'x-test-admin-link-status': 'unavailable' });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'REVIEWER_IDENTITY_UNAVAILABLE');
  assert.equal(await status(APP), 'applied');
});

test('I3 no self-approval: a reviewer linked to the applicant cannot start, approve, correct or reject', async () => {
  const self = { 'x-test-admin-links': L.U.applicant };
  for (const [to, from] of [['under_verification', 'applied']]) {
    const r = await move(APP, to, from, self); assert.equal(r.status, 409); assert.equal(r.json.code, 'REVIEWER_IS_APPLICANT');
  }
  assert.equal((await move(APP, 'under_verification', 'applied')).status, 200, 'an independent reviewer starts the review');
  for (const to of ['approved', 'correction_requested', 'rejected']) {
    const r = await move(APP, to, 'under_verification', self, ALL);
    assert.equal(r.status, 409, to); assert.equal(r.json.code, 'REVIEWER_IS_APPLICANT', to);
  }
  assert.equal(await status(APP), 'under_verification');
  // Also linked through a second account (e.g. the e-mail match): any tie is a conflict.
  const both = { 'x-test-admin-links': `424242,${L.U.applicant}` };
  assert.equal((await move(APP, 'approved', 'under_verification', both, ALL)).json.code, 'REVIEWER_IS_APPLICANT');
});

test('I4 the conflicted reviewer sees why, and an independent authorised reviewer can decide', async () => {
  const view = (await h.call('GET', `/api/admin/v1/org/tenants/${APP}`, { headers: ADMIN(['org_supervisor'], { 'x-test-admin-links': L.U.applicant }) })).json;
  assert.equal(view.viewer.independent, false); assert.equal(view.viewer.conflict_code, 'REVIEWER_IS_APPLICANT'); assert.ok(view.viewer.message);
  const ok = (await h.call('GET', `/api/admin/v1/org/tenants/${APP}`, { headers: ADMIN(['org_supervisor']) })).json;
  assert.equal(ok.viewer.independent, true);
  assert.deepEqual(ok.actions.map((a) => a.to).sort(), ['approved', 'correction_requested', 'rejected']);
  assert.equal((await move(APP, 'approved', 'under_verification', {}, ALL)).status, 200);
});

test('I5 a reviewer who is a member of an active organisation cannot change its lifecycle', async () => {
  const r = await move(S.A, 'suspended', 'active', { 'x-test-admin-links': L.U.swathi_mgr });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'REVIEWER_IS_MEMBER');
  assert.equal(await status(S.A), 'active');
});

test('I6 a reviewer role cannot approve even when independent (server role check, not the screen)', async () => {
  const r2 = (await post(O + '/applications', L.U.outsider, { kind: 'store', name: 'Outsider Two (example)', position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' })).json.application.code;
  await post(O + '/applications/evidence', L.U.outsider, { code: r2, evidence_type: 'other', description: 'Authority letter', file: { name: 'a.pdf', dataUrl: pdf } });
  await move(r2, 'under_verification', 'applied');
  const r = await h.call('POST', `/api/admin/v1/org/tenants/${r2}/transitions`, { headers: { ...L.asAdmin(['org_reviewer'], 'test.reviewer.two'), 'idempotency-key': 'ind-key-reviewer-approve-xxxxxxxx' }, body: { to: 'approved', reason_code: L.RC('approved'), expected_status: 'under_verification', checks: ALL } });
  assert.equal(r.status, 403);
  const view = (await h.call('GET', `/api/admin/v1/org/tenants/${r2}`, { headers: L.asAdmin(['org_reviewer'], 'test.reviewer.two') })).json;
  assert.ok(!view.actions.some((a) => a.to === 'approved'), 'the screen is not offered approval');
});

test('I7 every refused attempt is in the audit trail', async () => {
  const audit = (await h.call('GET', `/api/admin/v1/org/tenants/${APP}/audit`, { headers: ADMIN(['org_supervisor']) })).json;
  assert.ok(audit.verification.ok);
  const blocked = audit.events.filter((e) => e.action === 'review.blocked');
  assert.ok(blocked.length >= 6, `blocked events: ${blocked.length}`);
});

test('I8 no internal ids in any response', async () => { assert.deepEqual(L.findLeaks(h.responses), []); });
