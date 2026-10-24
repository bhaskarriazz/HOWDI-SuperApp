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
  body: { to, reason_code: L.RC(to), expected_status: from, ...(checks ? { checks } : {}), ...(L.NEEDS_DECL(to) ? { declaration: L.DECL } : {}) } });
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

const view = (extra, roles = ['org_supervisor'], code = APP) => h.call('GET', `/api/admin/v1/org/tenants/${code}`, { headers: ADMIN(roles, extra) });
const evidenceRef = async () => (await view({})).json.application.evidence[0].ref;
const openDoc = (code, ref, extra, roles = ['org_supervisor']) => h.call('GET', `/api/admin/v1/org/tenants/${code}/evidence/${ref}`, { headers: ADMIN(roles, extra) });

test('I9 before linking the record is read-only: no actions, no applicant personal data', async () => {
  for (const extra of [{ 'x-test-admin-link-status': 'unverified', 'x-test-admin-links': '' }, { 'x-test-admin-link-status': 'unavailable' }, { 'x-test-admin-link-status': 'cooling' }]) {
    const v = (await view(extra)).json;
    assert.equal(v.viewer.independent, false); assert.deepEqual(v.actions, [], 'nothing is offered');
    assert.deepEqual(v.application, { restricted: true }, 'details, representative and documents are withheld');
    assert.ok(v.tenant && Array.isArray(v.history), 'organisation status and lifecycle stay readable');
  }
});

test('I10 a newly relinked account in its waiting period cannot decide (fail closed)', async () => {
  const r2 = (await post(O + '/applications', L.U.cora, { kind: 'store', name: 'Cooling Check (example)', position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' })).json.application.code;
  const r = await move(r2, 'under_verification', 'applied', { 'x-test-admin-link-status': 'cooling' });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'REVIEWER_LINK_COOLING'); assert.equal(await status(r2), 'applied');
});

test('I11 a former member (ended membership) is still conflicted', async () => {
  const r = await move(S.A, 'suspended', 'active', { 'x-test-admin-links': L.U.ended });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'REVIEWER_IS_MEMBER');
});

test('D1 documents need a verified reviewer link; refusals are audited', async () => {
  const ref = await evidenceRef();
  for (const extra of [{ 'x-test-admin-link-status': 'unverified', 'x-test-admin-links': '' }, { 'x-test-admin-link-status': 'unavailable' }, { 'x-test-admin-link-status': 'cooling' }]) {
    const r = await openDoc(APP, ref, extra); assert.equal(r.status, 409, JSON.stringify(extra)); assert.ok(!r.text || !r.text.startsWith('%PDF'));
  }
  const ok = await openDoc(APP, ref, {}); assert.equal(ok.status, 200);
  const ev = (await h.call('GET', `/api/admin/v1/org/tenants/${APP}/audit`, { headers: ADMIN(['org_auditor']) })).json.events;
  assert.equal(ev.filter((e) => e.action === 'evidence.blocked').length, 3);
  assert.ok(ev.filter((e) => e.action === 'evidence.blocked').every((e) => /^reviewer_/.test(e.detail.conflict_code)));
  assert.ok(ev.some((e) => e.action === 'evidence.read'), 'every opening is recorded');
});

test('D2 cross-case: a document cannot be reached through another organisation\'s code, or with a guessed reference', async () => {
  const ref = await evidenceRef();
  const other = (await post(O + '/applications', L.U.arjun, { kind: 'store', name: 'Cross Case (example)', position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' })).json.application.code;
  assert.equal((await openDoc(other, ref, {})).status, 404, 'right reference, wrong organisation');
  assert.equal((await openDoc(S.A, ref, {})).status, 404);
  const guessed = ref.slice(0, -1) + (ref.slice(-1) === 'a' ? 'b' : 'a');
  assert.equal((await openDoc(APP, guessed, {})).status, 404, 'guessed reference');
  assert.equal((await openDoc(APP, '..%2F..%2Fetc%2Fpasswd', {})).status, 404, 'path traversal');
});

test('D3 only reviewers and supervisors open documents; auditors and unauthenticated callers cannot', async () => {
  const ref = await evidenceRef();
  assert.equal((await openDoc(APP, ref, {}, ['org_auditor'])).status, 403);
  assert.equal((await h.call('GET', `/api/admin/v1/org/tenants/${APP}/evidence/${ref}`, {})).status, 401);
  const r = await openDoc(APP, ref, {});
  assert.match(r.headers['cache-control'] || '', /no-store/);
});

test('A1 an auditor reads the record and audit trail but is offered no decision', async () => {
  const v = (await view({}, ['org_auditor'])).json;
  assert.deepEqual(v.actions, []);
  const r = await h.call('POST', `/api/admin/v1/org/tenants/${APP}/transitions`, { headers: { ...L.asAdmin(['org_auditor'], 'test.auditor.one'), 'idempotency-key': 'ind-key-auditor-xxxxxxxxxxxxxxxx' }, body: { to: 'rejected', reason_code: 'documents_invalid', expected_status: 'approved' } });
  assert.equal(r.status, 403);
});

test('C1 every approval needs the conflict-of-interest declaration; it is recorded with the decision', async () => {
  const code = (await post(O + '/applications', L.U.lakshmi, { kind: 'store', name: 'Declaration Check (example)', position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' })).json.application.code;
  await post(O + '/applications/evidence', L.U.lakshmi, { code, evidence_type: 'other', description: 'Authority letter', file: { name: 'a.pdf', dataUrl: pdf } });
  await move(code, 'under_verification', 'applied');
  const raw = (body, key) => h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, { headers: { ...ADMIN(['org_supervisor']), 'idempotency-key': key }, body });
  const base = { to: 'approved', reason_code: L.RC('approved'), expected_status: 'under_verification', checks: ALL };
  for (const [decl, key] of [[undefined, 'decl-key-missing-xxxxxxxxx'], [{ no_conflict: false, version: L.DECL.version }, 'decl-key-false-xxxxxxxxxxx'], [{ no_conflict: true, version: 'coi-1999-01' }, 'decl-key-oldver-xxxxxxxxxx'], ['yes', 'decl-key-string-xxxxxxxxxx']]) {
    const r = await raw({ ...base, ...(decl === undefined ? {} : { declaration: decl }) }, key);
    assert.equal(r.status, 400, JSON.stringify(decl)); assert.equal(r.json.code, 'COI_DECLARATION_REQUIRED');
  }
  assert.equal(await status(code), 'under_verification', 'nothing changed without the declaration');
  const v = (await view({})).json; assert.equal(v.declaration.version, L.DECL.version); assert.ok(v.declaration.text.length > 40, 'the screen gets the declaration text');
  assert.equal((await raw({ ...base, declaration: L.DECL }, 'decl-key-ok-xxxxxxxxxxxxxx')).status, 200);
  const ev = (await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit`, { headers: ADMIN(['org_auditor']) })).json.events;
  const d = ev.filter((e) => e.action === 'review.declared'); const t = ev.findIndex((e) => e.action === 'tenant.transition' && e.detail.to === 'approved');
  assert.equal(d.length, 1); assert.equal(d[0].detail.version, L.DECL.version); assert.ok(ev.indexOf(d[0]) < t, 'declared in the same transaction, before the decision');
  // a refused decision (conflict) records no declaration
  assert.equal(ev.filter((e) => e.action === 'review.declared').length, 1);
});

test('C2 identity not manager-verified, link awaiting approval, or account no longer matching the verified identity: no decision, no documents', async () => {
  const code = (await post(O + '/applications', L.U.naresh_mgr, { kind: 'store', name: 'Identity States (example)', position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' })).json.application.code;
  await post(O + '/applications/evidence', L.U.naresh_mgr, { code, evidence_type: 'other', description: 'Authority letter', file: { name: 'a.pdf', dataUrl: pdf } });
  const ref = (await view({}, ['org_supervisor'], code)).json.application.evidence[0].ref;
  for (const [st, want] of [['pending_approval', 'REVIEWER_LINK_PENDING'], ['identity_unverified', 'REVIEWER_IDENTITY_UNVERIFIED'], ['identity_mismatch', 'REVIEWER_IDENTITY_MISMATCH'], ['something_new', 'REVIEWER_NOT_LINKED']]) {
    const x = { 'x-test-admin-link-status': st };
    const r = await move(code, 'under_verification', 'applied', x); assert.equal(r.status, 409, st); assert.equal(r.json.code, want, st);
    const v = (await view(x, ['org_supervisor'], code)).json; assert.deepEqual(v.actions, []); assert.deepEqual(v.application, { restricted: true });
    assert.equal((await openDoc(code, ref, x)).status, 409, st);
  }
  assert.equal(await status(code), 'applied');
});

test('C3 reject and request corrections also need the declaration; recorded once with the decision; refusals and replays record nothing', async () => {
  const mk = async (who, name) => { const c = (await post(O + '/applications', who, { kind: 'store', name, position_title: 'Owner', authority_declared: true, details: DETAILS, contact_code: '2468' })).json.application.code;
    await move(c, 'under_verification', 'applied'); return c; };
  const cr = await mk(L.U.ravi_catalog, 'Correction Declared (example)'); const rj = await mk(L.U.swathi_mgr, 'Reject Declared (example)');
  const raw = (code, body, key, extra = {}) => h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, { headers: { ...ADMIN(['org_supervisor'], extra), 'idempotency-key': key }, body });
  for (const [code, to] of [[cr, 'correction_requested'], [rj, 'rejected']]) {
    const base = { to, reason_code: L.RC(to), expected_status: 'under_verification' };
    const no = await raw(code, base, `c3-none-${to}`.padEnd(24, 'x'));
    assert.equal(no.status, 400, to); assert.equal(no.json.code, 'COI_DECLARATION_REQUIRED', to);
    const conflicted = await raw(code, { ...base, declaration: L.DECL }, `c3-coi-${to}`.padEnd(24, 'x'), { 'x-test-admin-links': String(to === 'rejected' ? L.U.swathi_mgr : L.U.ravi_catalog) });
    assert.equal(conflicted.status, 409, 'a conflicted reviewer is refused even with a declaration');
    const key = `c3-ok-${to}`.padEnd(24, 'x');
    assert.equal((await raw(code, { ...base, declaration: L.DECL }, key)).status, 200, to);
    const again = await raw(code, { ...base, declaration: L.DECL }, key);
    assert.equal(again.status, 200); assert.equal(again.json.replayed, true);
    const ev = (await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit`, { headers: ADMIN(['org_auditor']) })).json.events;
    const d = ev.filter((e) => e.action === 'review.declared');
    assert.equal(d.length, 1, `${to}: exactly one declaration (not for the refusal, not for the replay)`); assert.equal(d[0].detail.to, to);
  }
  const v = (await view({})).json; assert.deepEqual(v.declaration.required_for.sort(), ['approved', 'correction_requested', 'rejected']);
});

test('I8 no internal ids in any response', async () => { assert.deepEqual(L.findLeaks(h.responses), []); });
