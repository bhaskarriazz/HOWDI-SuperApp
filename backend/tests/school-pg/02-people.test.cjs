'use strict';
// S2 — people: roster import, one-time invitations, guardian links, consent, and the rule that a student cannot be
// activated until a guardian has claimed their link.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S; let head;
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
  head = L.as(L.U.correspondent, S.A);
  // structure only: each test below builds its own roster
  await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' } });
  await h.call('POST', '/api/v8/school/years/2027-28/activate', { headers: head });
  await h.call('POST', '/api/v8/school/classes', { headers: head, body: { label: 'Class 8' } });
  await h.call('POST', '/api/v8/school/sections', { headers: head, body: { class: 'Class 8', name: 'A', class_teacher: '@kavitha' } });
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

const studentRow = (n, over = {}) => ({ admission_no: `S-${n}`, full_name: `Student ${n} (example)`, class: 'Class 8', section: 'A',
  guardian_name: `Guardian ${n} (example)`, guardian_relation: 'mother', guardian_contact: `9876500${String(100 + n).slice(-3)}`, ...over });

test('S2.1 an import validates every row, and bad rows are reported rather than silently dropped', async () => {
  const rows = [studentRow(1), studentRow(2, { guardian_contact: '12345' }), studentRow(3, { section: 'Z' }), studentRow(4, { full_name: '' })];
  const r = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'student', rows } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.counts.total, 4);
  assert.equal(r.json.counts.ready, 1);
  assert.equal(r.json.counts.needs_fix, 3);

  const job = await h.call('GET', `/api/v8/school/imports/${r.json.code}`, { headers: head });
  const byRow = Object.fromEntries(job.json.rows.map((x) => [x.row_no, x]));
  assert.match(byRow[2].errors[0].message, /mobile number/i);
  assert.match(byRow[3].errors[0].message, /no section Z/i);
  assert.ok(byRow[4].errors.length);

  // the guardian's number is never kept in the job — only a hint and a hash
  const text = JSON.stringify(job.json);
  assert.ok(!text.includes('9876500101'), 'the uploaded contact number is not stored in the import');
  assert.match(byRow[1].data.guardian_contact_hint, /^•+\d{2}$/);
});

test('S2.2 a row can be corrected or skipped, and only ready rows are applied', async () => {
  const rows = [studentRow(11), studentRow(12, { guardian_contact: 'nonsense' }), studentRow(13, { section: 'Z' })];
  const r = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'student', rows } });
  const code = r.json.code;
  const fixed = await h.call('POST', `/api/v8/school/imports/${code}/rows/2`, { headers: head, body: { data: { guardian_contact: '9876500912' } } });
  assert.equal(fixed.status, 200);
  assert.deepEqual(fixed.json.errors, []);
  assert.equal(fixed.json.action, 'ok');
  await h.call('POST', `/api/v8/school/imports/${code}/rows/3`, { headers: head, body: { action: 'skip' } });

  const applied = await h.call('POST', `/api/v8/school/imports/${code}/apply`, { headers: head });
  assert.equal(applied.status, 200, JSON.stringify(applied.json));
  assert.equal(applied.json.created.length, 2);
  assert.equal(applied.json.status, 'applied');
  for (const c of applied.json.created) assert.match(c.invite_code, /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);

  const again = await h.call('POST', `/api/v8/school/imports/${code}/apply`, { headers: head });
  assert.equal(again.status, 409, 'an import cannot be applied twice');
});

test('S2.3 the one-time code is never stored, and a used or wrong code is refused', async () => {
  const r = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'student', rows: [studentRow(21)] } });
  const applied = await h.call('POST', `/api/v8/school/imports/${r.json.code}/apply`, { headers: head });
  const invite = applied.json.created[0].invite_code;

  await L.inTenant(S.A, async (c) => {
    const rows = (await c.query(`SELECT public_code, display_name, encode(token_hash, 'hex') AS token_hash FROM howdi_org.howdi_school_invites`)).rows;
    assert.ok(rows.length, 'the invitation row is there');
    const blob = JSON.stringify(rows);
    assert.ok(!blob.includes(invite) && !blob.includes(invite.replace(/-/g, '')), 'the code itself is stored nowhere — only its hash');
    for (const r of rows) assert.match(r.token_hash, /^[0-9a-f]{64}$/);
  });

  const wrong = await h.call('GET', '/api/v8/school/invites/preview?code=AAAA-BBBB-CCCC', { headers: L.as(L.U.guardianA) });
  assert.equal(wrong.status, 404);
  assert.equal(wrong.json.code, 'INVITE_NOT_VALID');

  const malformed = await h.call('GET', '/api/v8/school/invites/preview?code=short', { headers: L.as(L.U.guardianA) });
  assert.equal(malformed.status, 400);

  const guest = await h.call('GET', `/api/v8/school/invites/preview?code=${invite}`, {});
  assert.equal(guest.status, 401, 'an invitation can only be looked at by someone signed in');
});

test('S2.4 a guardian claims the link with their own account; a student can only activate afterwards', async () => {
  L.PHONES.set(L.U.guardianA, '9876500131'); // the number the school typed for student 31's guardian (see studentRow)
  const r = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'student', rows: [studentRow(31)] } });
  const applied = await h.call('POST', `/api/v8/school/imports/${r.json.code}/apply`, { headers: head });
  const { invite_code: guardianCode } = applied.json.created[0];

  // the school issues the student's own invitation only after the roster exists
  const studentInvite = await issueStudentInvite(h, head, 'S-31');

  const tooEarly = await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.studentA), body: { code: studentInvite } });
  assert.equal(tooEarly.status, 409);
  assert.equal(tooEarly.json.code, 'GUARDIAN_REQUIRED');

  const preview = await h.call('GET', `/api/v8/school/invites/preview?code=${guardianCode}`, { headers: L.as(L.U.guardianA) });
  assert.equal(preview.status, 200);
  assert.equal(preview.json.kind, 'guardian');
  assert.equal(preview.json.school.code, S.A);

  const claim = await h.call('POST', '/api/v8/school/invites/claim', {
    headers: L.as(L.U.guardianA), body: { code: guardianCode, scopes: ['attendance', 'homework'] } });
  assert.equal(claim.status, 200, JSON.stringify(claim.json));
  assert.equal(claim.json.as, 'guardian');
  assert.deepEqual(claim.json.consented, ['attendance', 'homework']);

  const reuse = await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.guardianB), body: { code: guardianCode } });
  assert.equal(reuse.status, 404, 'a claimed code cannot be used again');

  const now = await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.studentA), body: { code: studentInvite } });
  assert.equal(now.status, 200, JSON.stringify(now.json));
  assert.equal(now.json.as, 'student');

  const me = await h.call('GET', '/api/v8/school/me/today', { headers: L.as(L.U.studentA, S.A) });
  assert.equal(me.status, 200);
  assert.equal(me.json.student.admission_no, 'S-31');
});

test('S2.5 consent is per scope, append-only and can be withdrawn; the school sees the link, never the number', async () => {
  const children = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(children.status, 200, JSON.stringify(children.json));
  const child = children.json.children.find((c) => c.admission_no === 'S-31');
  assert.ok(child, 'the guardian sees their own child');
  assert.equal(child.consent.attendance, true);
  assert.equal(child.consent.marks, false, 'a scope that was not agreed to stays off');

  const grant = await h.call('POST', `/api/v8/school/guardian-links/${child.link}/consent`, {
    headers: L.as(L.U.guardianA, S.A), body: { scope: 'marks', granted: true } });
  assert.equal(grant.status, 200);
  const withdraw = await h.call('POST', `/api/v8/school/guardian-links/${child.link}/consent`, {
    headers: L.as(L.U.guardianA, S.A), body: { scope: 'attendance', granted: false } });
  assert.equal(withdraw.status, 200);

  const after = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  const c2 = after.json.children.find((c) => c.admission_no === 'S-31');
  assert.equal(c2.consent.marks, true);
  assert.equal(c2.consent.attendance, false);

  // If two append-only consent rows share a timestamp, the later inserted answer still wins deterministically.
  await L.inTenant(S.A, async (c, tenantId) => {
    const link = (await c.query(`SELECT id FROM howdi_org.howdi_school_guardian_links WHERE public_code = $1`, [child.link])).rows[0];
    const sameTime = '2026-10-25T00:00:00Z';
    await c.query(`INSERT INTO howdi_org.howdi_school_consents
      (tenant_id, link_id, scope, granted, text_version, method, decided_by_user_id, decided_at)
      VALUES ($1, $2, 'messaging', true, '2026-10-20', 'in_app', $3, $4),
             ($1, $2, 'messaging', false, '2026-10-20', 'in_app', $3, $4)`, [tenantId, link.id, L.U.guardianA, sameTime]);
  });
  const tied = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(tied.json.children.find((c) => c.admission_no === 'S-31').consent.messaging, false,
    'the later inserted answer wins when decision timestamps are equal');

  // history is kept: four scopes at claim time + two decisions
  await L.inTenant(S.A, async (c) => {
    const n = (await c.query(`SELECT count(*)::int n FROM howdi_org.howdi_school_consents`)).rows[0].n;
    assert.ok(n >= 7, `consent history is append-only (${n} rows)`);
    await assert.rejects(c.query(`UPDATE howdi_org.howdi_school_consents SET granted = TRUE`), /append-only|permission denied/i);
    await assert.rejects(c.query(`DELETE FROM howdi_org.howdi_school_consents`), /append-only|permission denied/i);
  });

  const other = await h.call('POST', `/api/v8/school/guardian-links/${child.link}/consent`, {
    headers: L.as(L.U.guardianB, S.A), body: { scope: 'marks', granted: true } });
  assert.equal(other.status, 403, 'only this school’s members reach the route at all');

  const student = await h.call('GET', '/api/v8/school/students/S-31', { headers: head });
  assert.equal(student.status, 200);
  assert.equal(student.json.guardians.length, 1);
  assert.equal(student.json.guardians[0].status, 'active');
  assert.ok(!JSON.stringify(student.json).includes('98765'), 'the school record shows no contact number');
});

test('S2.6 the school can end a guardian link, which stops the guardian seeing the child', async () => {
  const children = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  const link = children.json.children[0].link;
  const revoke = await h.call('POST', `/api/v8/school/guardian-links/${link}/revoke`, { headers: head });
  assert.equal(revoke.status, 200);
  assert.equal(revoke.json.status, 'withdrawn');

  const after = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(after.json.children.length, 0);
  const view = await h.call('GET', `/api/v8/school/me/children/${link}`, { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(view.status, 404);
});

test('S2.7 staff are invited with a role, and the role they claim is the role the school chose', async () => {
  L.PHONES.set(L.U.stranger, '9876511111'); // the number the school typed for Teacher One
  const r = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'staff', rows: [
    { full_name: 'Teacher One (example)', role: 'teacher', contact: '9876511111' },
    { full_name: 'Nobody (example)', role: 'superuser', contact: '9876511112' },
  ] } });
  assert.equal(r.json.counts.ready, 1);
  assert.equal(r.json.counts.needs_fix, 1);
  const applied = await h.call('POST', `/api/v8/school/imports/${r.json.code}/apply`, { headers: head });
  const code = applied.json.created[0].invite_code;

  const claim = await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.stranger), body: { code } });
  assert.equal(claim.status, 200);
  assert.equal(claim.json.as, 'teacher');

  const mine = await h.call('GET', '/api/v8/school/me/classes', { headers: L.as(L.U.stranger, S.A) });
  assert.equal(mine.status, 200, 'the new teacher is now a member and sees their own classes');
  const console_ = await h.call('GET', '/api/v8/school/overview', { headers: L.as(L.U.stranger, S.A) });
  assert.equal(console_.status, 403);
  assert.equal(console_.json.code, 'NOT_ALLOWED', 'a member of the school, but not a manager of it');
  const structure = await h.call('POST', '/api/v8/school/classes', { headers: L.as(L.U.stranger, S.A), body: { label: 'Class 1' } });
  assert.equal(structure.status, 403, 'and cannot change the school structure');
});

test('S2.8 an import can be purged, which removes the uploaded personal details', async () => {
  const r = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'student', rows: [studentRow(41)] } });
  const purge = await h.call('POST', `/api/v8/school/imports/${r.json.code}/purge`, { headers: head });
  assert.equal(purge.status, 200);
  const gone = await h.call('GET', `/api/v8/school/imports/${r.json.code}`, { headers: head });
  assert.equal(gone.status, 404);
});

// The school issues a student's own invitation from the roster record (the same route the console uses).
async function issueStudentInvite(harness, headers, admissionNo) {
  const r = await harness.call('POST', `/api/v8/school/students/${admissionNo}/invite`, { headers });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.invite_code;
}
