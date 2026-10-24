'use strict';
// Organisation verification (0029): details, verified contact, evidence of authority, admin review with checklist and reviewer,
// correction -> resubmission, rejection, immutable records, tenant isolation and no privilege escalation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0028,0029';
const os = require('os'); const fsx = require('fs'); const pathx = require('path');
process.env.HOWDI_ORG_EVIDENCE_DIR = fsx.mkdtempSync(pathx.join(os.tmpdir(), 'org-evidence-'));
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const O = '/api/v8/org';
const get = (p, who) => h.call('GET', p, { headers: L.asMember(who) });
const post = (p, who, body) => h.call('POST', p, { headers: L.asMember(who), body });
const ADMIN = (roles) => L.asAdmin(roles, 'test.reviewer.one');
let k = 0;
const move = (code, to, from, checks, roles = ['org_supervisor']) => h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, {
  headers: { ...ADMIN(roles), 'idempotency-key': `ver-key-${String(++k).padStart(4, '0')}-xxxxxxxxxxxx` }, body: { to, reason_code: L.RC(to), expected_status: from, ...(checks ? { checks } : {}), ...(to === 'approved' ? { declaration: L.DECL } : {}) } });
const DETAILS = { legal_name: 'Meena Provisions Private Limited', registration_type: 'gstin', registration_number: '36ABCDE1234F1Z5', address_line: '12 Market Road', city: 'Warangal', state: 'Telangana', pincode: '506002' };
const APP = (name) => ({ kind: 'store', name, position_title: 'Director', authority_declared: true, details: DETAILS, contact_code: '2468' });
const pdf = (s = 'test') => 'data:application/pdf;base64,' + Buffer.from(`%PDF-1.4\n% ${s}\n`).toString('base64');
const ALL = { details_ok: true, identity_ok: true, contact_ok: true, authority_ok: true };
const appOf = async (who, code) => (await get(O + '/applications', who)).json.applications.find((a) => a.code === code);

test('V1 an application needs organisation details and a freshly verified contact', async () => {
  assert.equal((await post(O + '/applications', L.U.shared, { ...APP('No Details'), details: undefined })).json.code, 'DETAILS_REQUIRED');
  assert.equal((await post(O + '/applications', L.U.shared, { ...APP('No Code'), contact_code: undefined })).json.code, 'CONTACT_NOT_VERIFIED');
  const wrong = await post(O + '/applications', L.U.shared, { ...APP('Wrong Code'), contact_code: '1111' });
  assert.equal(wrong.status, 401); assert.equal(wrong.json.code, 'CONTACT_CODE_INVALID');
  assert.equal((await post(O + '/applications', L.U.shared, { ...APP('Bad PIN'), details: { ...DETAILS, pincode: '012345' } })).json.code, 'INVALID_PINCODE');
  assert.equal((await post(O + '/applications', L.U.shared, { ...APP('Bad Reg'), details: { ...DETAILS, registration_number: '' } })).json.code, 'INVALID_REGISTRATION_NUMBER');
  const r = await post(O + '/applications', L.U.shared, APP('Meena Provisions (example)'));
  assert.equal(r.status, 201);
  const a = await appOf(L.U.shared, r.json.application.code);
  assert.equal(a.details.legal_name, DETAILS.legal_name); assert.equal(a.details.revision, 1); assert.equal(a.representative.contact_verified, true);
  assert.equal(a.evidence.length, 0); assert.equal(a.can_add_evidence, true);
});

test('V2 evidence: allowed types only, the file must match its type, size limit, owner only, never changed or removed', async () => {
  const code = (await post(O + '/applications', L.U.ravi_catalog, APP('Ravi Tailors (example)'))).json.application.code;
  const ev = (body) => post(O + '/applications/evidence', L.U.ravi_catalog, { code, evidence_type: 'authorisation_letter', description: 'Letter signed by the board', ...body });
  assert.equal((await ev({ file: { name: 'a.txt', dataUrl: 'data:text/plain;base64,aGVsbG8=' } })).json.code, 'FILE_TYPE');
  assert.equal((await ev({ file: { name: 'fake.png', dataUrl: 'data:image/png;base64,' + Buffer.from('%PDF-1.4').toString('base64') } })).json.code, 'FILE_CONTENT');
  assert.equal((await ev({ evidence_type: 'selfie', file: { name: 'a.pdf', dataUrl: pdf() } })).json.code, 'INVALID_EVIDENCE_TYPE');
  const big = 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(4 * 1024 * 1024)]).toString('base64');
  assert.equal((await ev({ file: { name: 'big.pdf', dataUrl: big } })).json.code, 'FILE_SIZE', 'over 4 MB is refused');
  const okr = await ev({ file: { name: 'board-letter.pdf', dataUrl: pdf('board') } });
  assert.equal(okr.status, 201); assert.match(okr.json.evidence.ref, /^EVD-[A-Z2-7]{6}$/);
  assert.equal((await post(O + '/applications/evidence', L.U.outsider, { code, evidence_type: 'other', description: 'Not mine', file: { name: 'x.pdf', dataUrl: pdf() } })).status, 404, 'another account cannot add to it');
  await assert.rejects(S.db.asUser(L.U.ravi_catalog, (q) => q.query(`UPDATE howdi_org.howdi_org_authority_evidence SET description = 'changed'`)), /permission denied/);
  await assert.rejects(S.db.asUser(L.U.ravi_catalog, (q) => q.query(`DELETE FROM howdi_org.howdi_org_authority_evidence`)), /permission denied/);
  const seen = await S.db.asUser(L.U.outsider, async (q) => (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_authority_evidence`)).rows[0].n);
  assert.equal(seen, 0, 'another account sees no evidence rows');
  const det = await S.db.asUser(L.U.outsider, async (q) => (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_application_details`)).rows[0].n);
  assert.equal(det, 0, 'another account sees no details rows');
});

test('V3 approval needs evidence and every reviewer check; each decision is an immutable review record with reviewer and time', async () => {
  const bare = (await post(O + '/applications', L.U.arjun, APP('Arjun Crafts Two (example)'))).json.application.code;
  await move(bare, 'under_verification', 'applied');
  const r1 = await move(bare, 'approved', 'under_verification', ALL);
  assert.equal(r1.status, 422); assert.match(r1.json.message, /evidence_of_authority/);
  assert.equal((await post(O + '/applications/evidence', L.U.arjun, { code: bare, evidence_type: 'other', description: 'Too late', file: { name: 'x.pdf', dataUrl: pdf() } })).json.code, 'NOT_EDITABLE', 'no documents while HOWDI is reviewing');
  const noEv = (await post(O + '/applications', L.U.outsider, APP('Outsider Mart (example)'))).json.application.code;
  assert.equal((await post(O + '/applications/evidence', L.U.outsider, { code: noEv, evidence_type: 'registration_certificate', description: 'GST registration certificate', file: { name: 'gst.pdf', dataUrl: pdf('gst') } })).status, 201);
  await move(noEv, 'under_verification', 'applied');
  const r2 = await move(noEv, 'approved', 'under_verification', { ...ALL, authority_ok: false });
  assert.equal(r2.status, 422); assert.match(r2.json.message, /check:authority_ok/);
  assert.equal((await move(noEv, 'approved', 'under_verification', ALL, ['org_reviewer'])).status, 403, 'a reviewer cannot approve; only a supervisor');
  assert.equal((await move(noEv, 'approved', 'under_verification', ALL)).status, 200);
  const a = await appOf(L.U.outsider, noEv);
  assert.equal(a.representative.verification_status, 'verified'); assert.equal(a.decision.decision, 'approved');
  const adm = (await h.call('GET', `/api/admin/v1/org/tenants/${noEv}`, { headers: ADMIN(['org_reviewer']) })).json.application;
  assert.deepEqual(adm.reviews.map((x) => x.decision), ['under_verification', 'approved']);
  assert.equal(adm.reviews[1].reviewer, 'test.reviewer.one'); assert.deepEqual(adm.reviews[1].checks, ALL); assert.ok(adm.reviews[1].decided_at);
  assert.equal(adm.representative.handle, '@outsider'); assert.ok(adm.representative.contact_verified_at);
  assert.equal(adm.evidence.length, 1); assert.match(adm.evidence[0].sha256, /^[0-9a-f]{64}$/);
  await assert.rejects(S.db.asAdmin('test.reviewer.one', (q) => q.query(`UPDATE howdi_org.howdi_org_reviews SET decision = 'rejected'`)), /permission denied/);
  await assert.rejects(S.db.asUser(L.U.outsider, (q) => q.query(`INSERT INTO howdi_org.howdi_org_reviews (tenant_id, revision, decision, reason_code, reviewer_admin) SELECT id, 1, 'approved', 'documents_verified', 'me' FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [noEv])), /row-level security/);
  // Approval grants no role: no membership until the handover, and then only the verified representative becomes Owner.
  assert.equal((await get(O + '/spaces', L.U.outsider)).json.spaces.some((s) => s.code === noEv), false);
  for (const [to, from] of [['provisioned', 'approved'], ['handed_over', 'provisioned'], ['active', 'handed_over']]) assert.equal((await move(noEv, to, from)).status, 200, to);
  assert.equal((await get(O + '/spaces', L.U.outsider)).json.spaces.find((s) => s.code === noEv).role, 'owner');
});

test('V4 correction requested -> the applicant sees why, adds evidence, re-verifies and resubmits; nothing else changes', async () => {
  const code = (await post(O + '/applications', L.U.naresh_mgr, APP('Naresh Foods (example)'))).json.application.code;
  await post(O + '/applications/evidence', L.U.naresh_mgr, { code, evidence_type: 'authorisation_letter', description: 'First letter', file: { name: 'l1.pdf', dataUrl: pdf('one') } });
  await move(code, 'under_verification', 'applied');
  assert.equal((await move(code, 'correction_requested', 'under_verification')).status, 200);
  const a = await appOf(L.U.naresh_mgr, code);
  assert.equal(a.decision.decision, 'correction_requested'); assert.ok(a.decision.reason); assert.equal(a.can_resubmit, true);
  assert.equal(a.decision.reviewer, undefined, 'the reviewer identity is not shown to the applicant');
  const e2 = await post(O + '/applications/evidence', L.U.naresh_mgr, { code, evidence_type: 'board_resolution', description: 'Board resolution', file: { name: 'r.pdf', dataUrl: pdf('two') } });
  assert.equal(e2.json.evidence.revision, 2);
  const fixed = { ...DETAILS, legal_name: 'Naresh Foods Private Limited' };
  assert.equal((await post(O + '/applications/resubmit', L.U.naresh_mgr, { code, details: fixed, position_title: 'Managing Director', contact_code: '0000' })).status, 401, 'contact must be verified again');
  const rs = await post(O + '/applications/resubmit', L.U.naresh_mgr, { code, details: fixed, position_title: 'Managing Director', contact_code: '2468' });
  assert.equal(rs.status, 200); assert.equal(rs.json.application.status, 'applied'); assert.equal(rs.json.application.revision, 2);
  const b = await appOf(L.U.naresh_mgr, code);
  assert.equal(b.details.legal_name, 'Naresh Foods Private Limited'); assert.equal(b.representative.position_title, 'Managing Director');
  assert.equal(b.kind, 'store', 'kind unchanged');
  assert.equal((await post(O + '/applications/resubmit', L.U.naresh_mgr, { code, details: fixed, position_title: 'MD', contact_code: '2468' })).json.code, 'NOT_EDITABLE', 'only after a correction request');
  const audit = (await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit`, { headers: ADMIN(['org_supervisor']) })).json;
  assert.ok(audit.verification.ok); assert.ok(audit.events.some((e) => e.action === 'tenant.resubmitted')); assert.ok(audit.events.some((e) => e.action === 'evidence.added'));
});

test('V5 an applicant can never change the status, kind or owner of a tenant directly', async () => {
  const code = (await post(O + '/applications', L.U.swathi_mgr, APP('Swathi Stores (example)'))).json.application.code;
  const n = await S.db.asUser(L.U.swathi_mgr, async (q) => (await q.query(`UPDATE howdi_org.howdi_org_tenants SET status = 'approved' WHERE public_code = $1`, [code])).rowCount);
  assert.equal(n, 0, 'an applied application cannot be moved by its applicant');
  await move(code, 'under_verification', 'applied'); await move(code, 'correction_requested', 'under_verification');
  await assert.rejects(S.db.asUser(L.U.swathi_mgr, (q) => q.query(`UPDATE howdi_org.howdi_org_tenants SET status = 'approved' WHERE public_code = $1`, [code])), /row-level security|resubmit/);
  await assert.rejects(S.db.asUser(L.U.swathi_mgr, (q) => q.query(`UPDATE howdi_org.howdi_org_tenants SET kind = 'school' WHERE public_code = $1`, [code])), /permission denied/);
  await assert.rejects(S.db.asUser(L.U.swathi_mgr, (q) => q.query(`UPDATE howdi_org.howdi_org_tenant_representatives SET verification_status = 'verified' WHERE user_id = $1`, [L.U.swathi_mgr])), /row-level security|permission denied/);
});

test('V6 rejection is final for that application; the applicant sees why and may apply again', async () => {
  const code = (await post(O + '/applications', L.U.ended, APP('Former Goods (example)'))).json.application.code;
  await move(code, 'under_verification', 'applied');
  assert.equal((await move(code, 'rejected', 'under_verification')).status, 200);
  const a = await appOf(L.U.ended, code);
  assert.equal(a.decision.decision, 'rejected'); assert.ok(a.decision.reason); assert.equal(a.can_resubmit, false); assert.equal(a.representative.verification_status, 'rejected');
  assert.equal((await post(O + '/applications/evidence', L.U.ended, { code, evidence_type: 'other', description: 'Late document', file: { name: 'x.pdf', dataUrl: pdf() } })).json.code, 'NOT_EDITABLE');
  assert.equal((await post(O + '/applications', L.U.ended, APP('Former Goods Again (example)'))).status, 201, 'a new application is possible');
});

test('V7 evidence files: only a named reviewer or supervisor can open them, intact, and every opening is audited', async () => {
  const code = (await post(O + '/applications', L.U.cora, APP('Cora Bakes Two (example)'))).json.application.code;
  const ref = (await post(O + '/applications/evidence', L.U.cora, { code, evidence_type: 'gst_certificate', description: 'GST certificate', file: { name: 'gst.pdf', dataUrl: pdf('cora') } })).json.evidence.ref;
  const url = `/api/admin/v1/org/tenants/${code}/evidence/${ref}`;
  const base = await h.call('GET', '/api/admin/v1/org/health/contract', { headers: ADMIN(['org_reviewer']) }); void base;
  assert.equal((await h.call('GET', url, { headers: ADMIN(['org_auditor']) })).status, 403, 'an auditor cannot open documents');
  assert.equal((await h.call('GET', url, { headers: { 'x-test-session': L.U.cora } })).status, 401, 'members cannot use the admin route');
  assert.equal((await h.call('GET', url, { headers: ADMIN(['org_reviewer']) })).status, 200);
  assert.equal((await h.call('GET', `/api/admin/v1/org/tenants/${code}/evidence/EVD-AAAAAA`, { headers: ADMIN(['org_reviewer']) })).status, 404);
  const audit = (await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit`, { headers: ADMIN(['org_supervisor']) })).json;
  assert.ok(audit.events.some((e) => e.action === 'evidence.read'));
});

test('V8 no internal ids in any member or admin response', async () => {
  assert.deepEqual(L.findLeaks(h.responses), []);
});
