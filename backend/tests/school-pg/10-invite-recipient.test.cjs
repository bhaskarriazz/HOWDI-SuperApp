'use strict';
// Founder security direction 25 Oct 2026, items 1 and 2 (School): a code alone never joins anyone, and a suspended member is never
// reactivated by claiming. Raw requests (raw: true) are used so the harness does not add the fresh code for us.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S; let head; let guardianCode; let expiredCode;
const B = '/api/v8/school';
const claim = (who, body, raw = true) => h.call('POST', B + '/invites/claim', { headers: L.as(who), body, raw });
const status = (sql, args) => L.inTenant(S.A, async (c) => (await c.query(sql, args)).rows);

test.before(async () => {
  await L.freshMigrated(); pool = L.appPool(); S = await L.seed(pool); h = await L.startHarness(pool);
  const set = await L.setUpSchool(h, S.A, { count: 3 }); head = set.head;
  guardianCode = set.applied.created.find((c) => c.admission_no === 'A-101').invite_code;
  expiredCode = set.applied.created.find((c) => c.admission_no === 'A-103').invite_code;
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('R1 the code alone does not join: no fresh code -> 401, nothing created, invitation stays open', async () => {
  const r = await claim(L.U.guardianA, { code: guardianCode });
  assert.equal(r.status, 401); assert.equal(r.json.code, 'CONTACT_CODE_REQUIRED');
  const bad = await claim(L.U.guardianA, { code: guardianCode, contact_code: '1111' });
  assert.equal(bad.status, 401); assert.equal(bad.json.code, 'CONTACT_CODE_INVALID');
  const open = await status(`SELECT count(*)::int n FROM howdi_org.howdi_school_invites WHERE status = 'sent' AND kind = 'guardian'`);
  assert.equal(open[0].n, 3, 'all three guardian invitations are still unclaimed');
  const m = await status(`SELECT count(*)::int n FROM howdi_org.howdi_org_memberships WHERE user_id = $1`, [L.U.guardianA]);
  assert.equal(m[0].n, 0, 'no membership');
});

test('R2 wrong recipient: another account with the code AND a valid fresh code is refused (mobile number mismatch); the real recipient succeeds', async () => {
  const wrong = await claim(L.U.guardianB, { code: guardianCode, contact_code: L.CONTACT_PROOF });
  assert.equal(wrong.status, 403); assert.equal(wrong.json.code, 'CONTACT_MISMATCH');
  const stranger = await claim(L.U.stranger, { code: guardianCode, contact_code: L.CONTACT_PROOF });
  assert.equal(stranger.json.code, 'CONTACT_MISMATCH', 'an account with no matching number is refused too');
  const ok = await claim(L.U.guardianA, { code: guardianCode, contact_code: L.CONTACT_PROOF, scopes: ['attendance'] });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal((await claim(L.U.guardianA, { code: guardianCode, contact_code: L.CONTACT_PROOF })).status, 404, 'replay: the code works once');
});

test('R3 an invitation with no mobile number on it cannot be claimed at all (fail closed); the school can attach one', async () => {
  const noNumber = await h.call('POST', `${B}/students/A-101/invite`, { headers: head, raw: true, body: {} });
  assert.equal(noNumber.status, 200); assert.equal(noNumber.json.contact_bound, false);
  const c = await claim(L.U.studentA, { code: noNumber.json.invite_code, contact_code: L.CONTACT_PROOF });
  assert.equal(c.status, 409); assert.equal(c.json.code, 'INVITE_NEEDS_CONTACT');
  const withNumber = await h.call('POST', `${B}/students/A-101/invite`, { headers: head, raw: true, body: { contact: '9000007201' } });
  assert.equal(withNumber.json.contact_bound, true);
  assert.equal((await claim(L.U.studentB, { code: withNumber.json.invite_code, contact_code: L.CONTACT_PROOF })).json.code, 'CONTACT_MISMATCH', 'only the student\'s own number');
  assert.equal((await claim(L.U.studentA, { code: noNumber.json.invite_code, contact_code: L.CONTACT_PROOF })).json.code, 'INVITE_NOT_VALID', 'issuing a new student invitation revoked the number-less one');
  const ok = await claim(L.U.studentA, { code: withNumber.json.invite_code, contact_code: L.CONTACT_PROOF });
  assert.equal(ok.status, 200, JSON.stringify(ok.json)); assert.equal(ok.json.as, 'student');
});

test('R4 expired invitation: cannot be claimed even by the right person with a fresh code', async () => {
  const { Client } = require('pg');
  const su = new Client({ connectionString: process.env.ORG_TEST_SUPERUSER_URL }); await su.connect();
  const moved = (await su.query(`UPDATE howdi_org.howdi_school_invites SET expires_at = now() - interval '1 hour' WHERE kind = 'guardian' AND status = 'sent'`)).rowCount; await su.end();
  assert.ok(moved >= 1, 'the clock was moved on the open invitations');
  L.PHONES.set(L.U.guardianB, '9876543213');
  const r = await claim(L.U.guardianB, { code: expiredCode, contact_code: L.CONTACT_PROOF });
  assert.equal(r.status, 404); assert.equal(r.json.code, 'INVITE_NOT_VALID');
});

test('R5 a suspended staff member is not reactivated by a new staff invitation (same or other role); the explicit route still lifts it', async () => {
  L.PHONES.set(L.U.stranger, '9876511111');
  const stage = async (role, phone) => { const j = await h.call('POST', B + '/imports', { headers: head, body: { kind: 'staff', rows: [{ full_name: 'Teacher One (example)', role, contact: phone }] } }); const a = await h.call('POST', `${B}/imports/${j.json.code}/apply`, { headers: head }); return a.json.created[0].invite_code; };
  const first = await stage('teacher', '9876511111');
  assert.equal((await claim(L.U.stranger, { code: first, contact_code: L.CONTACT_PROOF })).status, 200);
  const susp = await h.call('POST', '/api/v8/org/members/status', { headers: { ...L.as(L.U.correspondent, S.A) }, body: { handle: '@stranger', role: 'teacher', to: 'suspended' }, raw: true });
  assert.equal(susp.status, 200, JSON.stringify(susp.json));
  const again = await stage('teacher', '9876511111');
  const refused = await claim(L.U.stranger, { code: again, contact_code: L.CONTACT_PROOF });
  assert.equal(refused.status, 403); assert.equal(refused.json.code, 'MEMBERSHIP_SUSPENDED');
  const other = await stage('accountant', '9876511111');
  assert.equal((await claim(L.U.stranger, { code: other, contact_code: L.CONTACT_PROOF })).json.code, 'MEMBERSHIP_SUSPENDED', 'another role is not a way back in');
  const st = await status(`SELECT b.code, m.status FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id WHERE m.user_id = $1 ORDER BY b.code`, [L.U.stranger]);
  assert.deepEqual(st, [{ code: 'teacher', status: 'suspended' }], 'still suspended, and no accountant role was created');
  const lift = await h.call('POST', '/api/v8/org/members/status', { headers: { ...L.as(L.U.correspondent, S.A) }, body: { handle: '@stranger', role: 'teacher', to: 'active' }, raw: true });
  assert.equal(lift.status, 200);
});

test('R6 cross-school: a code from school A claimed with a Space header for school B joins only school A\'s own record, never B', async () => {
  L.PHONES.set(L.U.guardianB, '9876543213');
  const code = (await h.call('POST', B + '/imports', { headers: head, body: { kind: 'student', rows: [{ admission_no: 'A-150', full_name: 'Late Joiner (example)', class: 'Class 8', section: 'A', guardian_name: 'G (example)', guardian_relation: 'mother', guardian_contact: '9876543213' }] } }));
  const a = await h.call('POST', `${B}/imports/${code.json.code}/apply`, { headers: head });
  const inv = a.json.created[0].invite_code;
  const r = await h.call('POST', B + '/invites/claim', { headers: L.as(L.U.guardianB, S.B), body: { code: inv, contact_code: L.CONTACT_PROOF }, raw: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const inB = await L.inTenant(S.B, async (c) => (await c.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_memberships WHERE user_id = $1`, [L.U.guardianB])).rows);
  assert.equal(inB[0].n, 0, 'nothing in B');
});
