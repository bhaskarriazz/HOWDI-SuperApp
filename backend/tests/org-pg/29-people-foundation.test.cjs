'use strict';
// Shared identity / membership foundation (founder batch 24 Oct 2026, steps C–I): kinds catalogue (0030), active context,
// shared invitations with identity linking, employee provisioning, bulk import with per-row outcomes, offboarding, isolation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0004,0005,0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0028,0029,0030,0031';
process.env.HOWDI_ORG_ACTIVE_KINDS = 'company,school,pharmacy';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
const O = '/api/v8/org';
const get = (p, who, space) => h.call('GET', p, { headers: { ...L.asMember(who), ...(space ? { 'x-howdi-space': space } : {}) } });
const post = (p, who, body, space) => h.call('POST', p, { headers: { ...L.asMember(who), ...(space ? { 'x-howdi-space': space } : {}) }, body });
// /people/* answers come through the module envelope: POST -> 201 { space, item }, GET -> 200 { space, rows | item }
const pp = async (p, who, body, space) => { const r = await post(p, who, body, space); return { status: r.status === 201 ? 200 : r.status, json: r.json && r.json.item ? { ...r.json.item, status: r.json.item.status ?? r.json.status } : r.json }; };
const pg = async (p, who, space) => { const r = await get(p, who, space); return { status: r.status, json: r.json && r.json.rows ? r.json.rows : r.json && r.json.item ? r.json.item : r.json }; };
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });
const lastCode = (filter) => { const d = h.delivered.filter(filter || (() => true)); return d.length ? d[d.length - 1].code : null; };

test('K1 the kinds catalogue drives the kernel: 19 kinds, families, unit labels; availability still gated per deployment', async () => {
  const r = await get(O + '/kinds', L.U.lakshmi);
  assert.equal(r.status, 200); assert.ok(r.json.kinds.length >= 19);
  const by = Object.fromEntries(r.json.kinds.map((k) => [k.kind, k]));
  assert.equal(by.school.unit_label, 'Campus'); assert.equal(by.vehicle_showroom.unit_label, 'Showroom'); assert.equal(by.pharmacy.regulated, true); assert.equal(by.ambulance_provider.regulated, true);
  assert.deepEqual(r.json.kinds.filter((k) => k.available).map((k) => k.kind).sort(), ['company', 'pharmacy', 'school', 'store']);
  // every kind has an owner bundle (copied from its family template) so memberships and handover work for all of them
  const owners = (await pool.query(`SELECT count(DISTINCT tenant_kind)::int n FROM howdi_org.howdi_org_role_bundles WHERE code = 'owner'`)).rows[0].n;
  assert.equal(owners, r.json.kinds.length);
  // a kind outside the catalogue is refused at the database, not only in code
  await assert.rejects(pool.query(`INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, created_by_user_id) VALUES ('ORG-ZZZZZ2', 'casino', 'x', 1)`));
});

test('K2 applying for a catalogued kind that is switched on works; a switched-off kind is refused with the list of available ones', async () => {
  const on = await post(O + '/applications', L.U.cora, { kind: 'company', name: 'Cora Software Private Limited (example)', position_title: 'Director', authority_declared: true, contact_code: '2468',
    details: { legal_name: 'Cora Software Private Limited', registration_type: 'cin', registration_number: 'U72900TG2020PTC123456', address_line: '5 Tech Park', city: 'Hyderabad', state: 'Telangana', pincode: '500081' } });
  assert.equal(on.status, 201, JSON.stringify(on.json));
  const off = await post(O + '/applications', L.U.cora, { kind: 'university', name: 'Off University (example)', position_title: 'Registrar', authority_declared: true, contact_code: '2468' });
  assert.equal(off.status, 400); assert.equal(off.json.code, 'KIND_NOT_AVAILABLE');
});

test('C1 contexts: personal + one per active membership; switching is server-side, restored on any device, refused for non-members', async () => {
  const c = await get(O + '/contexts', L.U.swathi_mgr);
  assert.equal(c.status, 200); assert.equal(c.json.contexts[0].kind, 'personal'); assert.ok(c.json.contexts.some((x) => x.code === S.A && x.role === 'manager'));
  assert.deepEqual(c.json.active, { organisation: null, branch: null });
  const set = await post(O + '/contexts', L.U.swathi_mgr, { organisation: S.A });
  assert.equal(set.status, 200); assert.equal(set.json.active.organisation, S.A);
  // "another device": a fresh request with no header reaches the organisation through the stored context
  const members = await get(O + '/members', L.U.swathi_mgr);
  assert.equal(members.status, 200, 'stored context stands in for the X-HOWDI-Space header');
  // a non-member cannot select the organisation; an ended member neither
  assert.equal((await post(O + '/contexts', L.U.outsider, { organisation: S.A })).status, 403);
  assert.equal((await post(O + '/contexts', L.U.ended, { organisation: S.A })).status, 403);
  // the stored context never leaks another organisation: Naresh (manager at B only) selecting B sees B's members, not A's
  await post(O + '/contexts', L.U.naresh_mgr, { organisation: S.B });
  const mb = await get(O + '/members', L.U.naresh_mgr);
  assert.ok(mb.json.members.every((m) => m.handle !== '@ravi'), 'no member of A in B\'s list');
  // back to personal
  assert.deepEqual((await post(O + '/contexts', L.U.swathi_mgr, { organisation: null })).json.active, { organisation: null, branch: null });
  assert.equal((await get(O + '/members', L.U.swathi_mgr)).status, 400, 'no context, no header -> SPACE_REQUIRED');
});

let INV1; let INV2;
test('E1 invitations: existing identity by handle (linked at creation) and by contact (bound to the number, proven at claim); one open per person+role; isolation', async () => {
  const r1 = await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'employee', handle: '@cora', designation: 'Analyst', employee_code: 'E-001' }, S.A);
  assert.equal(r1.status, 200, JSON.stringify(r1.json)); INV1 = r1.json.invitation; assert.equal(r1.json.linked_identity, true);
  const dup = await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'employee', handle: '@cora' }, S.A);
  assert.equal(dup.status, 409); assert.equal(dup.json.code, 'DUPLICATE_INVITATION');
  const r2 = await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'employee', phone: '9000009001', display_name: 'Out Sider', designation: 'Clerk' }, S.A);
  assert.equal(r2.status, 200); INV2 = r2.json.invitation; assert.equal(r2.json.linked_identity, false, 'a phone is never linked at creation (an account\'s phone may be unverified); the owner of the number proves it at claim');
  const r3 = await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'employee', phone: '9000005555', display_name: 'New Person' }, S.A);
  assert.equal(r3.status, 200); assert.equal(r3.json.linked_identity, false, 'unknown contact: matched at claim time');
  assert.ok(h.delivered.some((d) => d.contactValue === '9000005555' && d.code && d.invitation === r3.json.invitation), 'the one-time code went out through delivery, not the API');
  assert.ok(!JSON.stringify(r3.json).includes(lastCode((d) => d.invitation === r3.json.invitation)), 'the code never appears in a response');
  // a non-manager cannot invite; organisation B cannot see A's invitations
  assert.equal((await pp(O + '/people/invitations', L.U.ravi_catalog, { kind: 'employee', handle: '@cora' }, S.A)).status, 403);
  const listA = await pg(O + '/people/invitations', L.U.lakshmi, S.A); assert.ok(listA.json.length >= 3);
  const listB = await pg(O + '/people/invitations', L.U.naresh_mgr, S.B); assert.equal(listB.json.filter((i) => [INV1, INV2].includes(i.invitation)).length, 0);
  // owner invitations never go through here
  assert.equal((await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'member', role: 'owner', handle: '@cora' }, S.A)).status, 403);
});

test('E2 the person accepts (by code or by invitation): membership becomes active, employee record exists, audit written; claim by the wrong account is refused', async () => {
  const mine = await get(O + '/invites', L.U.cora);
  assert.ok(mine.json.invitations.some((i) => i.invitation === INV1 && i.organisation === S.A && i.role === 'employee'));
  const acc = await post(O + '/invites/respond', L.U.cora, { invitation: INV1, accept: true });
  assert.equal(acc.status, 200); assert.equal(acc.json.status, 'accepted');
  const ctx = await get(O + '/contexts', L.U.cora); assert.ok(ctx.json.contexts.some((c) => c.code === S.A && c.role === 'employee'));
  const emp = await pg(O + '/people/employees', L.U.lakshmi, S.A); assert.ok(emp.json.some((e) => e.employee_code === 'E-001' && e.designation === 'Analyst' && e.status === 'active'));
  // the contact-based invitation: the wrong account cannot claim it; the right contact claims and is linked
  const code2 = lastCode((d) => d.invitation === INV2);
  const wrong = await post(O + '/invites/respond', L.U.arjun, { code: code2, accept: true });
  assert.equal(wrong.status, 403, 'a different account (not the invited one) is refused');
  const noProof = await post(O + '/invites/respond', L.U.outsider, { code: code2, accept: true });
  assert.equal(noProof.status, 401); assert.equal(noProof.json.code, 'CONTACT_CODE_REQUIRED', 'the right number but no fresh code: still refused');
  assert.equal((await post(O + '/invites/respond', L.U.outsider, { code: code2, accept: true, contact_code: '0000' })).status, 401, 'a wrong code is refused');
  const right = await post(O + '/invites/respond', L.U.outsider, { code: code2, accept: true, contact_code: '2468' });
  assert.equal(right.status, 200, JSON.stringify(right.json));
  assert.equal((await post(O + '/invites/respond', L.U.outsider, { code: code2, accept: true })).status, 404, 'a claim code works once');
  const audit = (await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(['org_auditor'], 'test.auditor') })).json.events.map((e) => e.action);
  for (const a of ['invitation.created', 'invitation.accepted', 'membership.created']) assert.ok(audit.includes(a), a);
});

test('E3 revoke and expiry: a revoked invitation cannot be accepted; an expired one is reported as expired', async () => {
  const r = await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'employee', handle: '@arjun' }, S.A);
  assert.equal((await pp(O + '/people/invitations/revoke', L.U.lakshmi, { invitation: r.json.invitation }, S.A)).status, 200);
  assert.equal((await post(O + '/invites/respond', L.U.arjun, { invitation: r.json.invitation, accept: true })).status, 404);
  const r2 = await pp(O + '/people/invitations', L.U.lakshmi, { kind: 'employee', handle: '@arjun' }, S.A);
  // FORCE RLS binds the owner too: the clock is moved under admin scope (the only scope that may touch any row)
  await L.withMigrator(async (c) => { await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.clock', false)`); const u = await c.query(`UPDATE howdi_org.howdi_org_invitations SET expires_at = now() - interval '1 minute' WHERE public_code = $1`, [r2.json.invitation]); assert.equal(u.rowCount, 1); });
  const ex = await post(O + '/invites/respond', L.U.arjun, { invitation: r2.json.invitation, accept: true });
  assert.ok(ex.status === 410 || ex.status === 404, JSON.stringify(ex.json));
  const st = await pg(O + '/people/invitations?status=expired', L.U.lakshmi, S.A);
  assert.ok(st.json.some((i) => i.invitation === r2.json.invitation), 'the invitation is now recorded as expired');
});

let JOB;
test('G1 bulk employee import: create -> validate (invalid / duplicate / existing user / conflict) -> apply (pending invitations, never active memberships); idempotent; auditable', async () => {
  const rows = [
    { employee_code: 'B-01', name: 'Valid One', phone: '9000007001', designation: 'Clerk', work_type: 'full_time', joining_date: '2026-11-01' },
    { employee_code: 'B-02', name: 'Existing Arjun', phone: '9000002001' },                  // a HOWDI account holds this phone -> reported as existing, bound to the number
    { employee_code: 'B-03', name: 'No Contact' },                                            // invalid
    { employee_code: 'B-01', name: 'Dup Code', phone: '9000007002' },                         // duplicate of row 1 (code)
    { employee_code: 'B-05', name: 'Dup Phone', phone: '9000007001' },                        // duplicate of row 1 (phone)
    { employee_code: 'E-001', name: 'Conflict', phone: '9000007003' },                        // E-001 already exists (Cora)
    { employee_code: 'B-07', name: 'Bad Branch', phone: '9000007004', branch: 'NOPE' },       // invalid branch
    { employee_code: 'B-08', name: 'Bad Type', phone: '9000007005', work_type: 'gig' },       // invalid work type
  ];
  const c = await pp(O + '/people/imports', L.U.lakshmi, { kind: 'employee', rows, idempotency_key: 'emp-import-2026-10-24-001' }, S.A);
  assert.equal(c.status, 200, JSON.stringify(c.json)); JOB = c.json.job;
  const again = await pp(O + '/people/imports', L.U.lakshmi, { kind: 'employee', rows, idempotency_key: 'emp-import-2026-10-24-001' }, S.A);
  assert.equal(again.json.replayed, true); assert.equal(again.json.job, JOB);
  assert.equal((await pp(O + '/people/imports/apply', L.U.lakshmi, { job: JOB }, S.A)).json.code, 'VALIDATE_FIRST');
  const v = await pp(O + '/people/imports/validate', L.U.lakshmi, { job: JOB }, S.A);
  assert.deepEqual(v.json.counts, { valid: 1, invalid: 3, duplicate: 2, existing_user: 1, conflict: 1 }, JSON.stringify(v.json));
  // wrong organisation and unauthorised importer
  const other = await pp(O + '/people/imports/apply', L.U.naresh_mgr, { job: JOB }, S.B);
  assert.ok(other.status === 404 || other.status === 403, 'another organisation cannot touch the job');
  const ownerB = await pp(O + '/people/imports/apply', L.U.arjun, { job: JOB }, S.B);
  assert.equal(ownerB.status, 404, 'even the owner of another organisation cannot see the job');
  assert.equal((await pp(O + '/people/imports/apply', L.U.ravi_catalog, { job: JOB }, S.A)).status, 403, 'members.manage is required');
  const a = await pp(O + '/people/imports/apply', L.U.lakshmi, { job: JOB }, S.A);
  assert.equal(a.status, 200); assert.deepEqual(a.json.counts, { success: 2, failed: 0 });
  assert.equal((await pp(O + '/people/imports/apply', L.U.lakshmi, { job: JOB }, S.A)).json.replayed, true, 'apply is idempotent');
  const st = await pg(O + '/people/import?job=' + JOB, L.U.lakshmi, S.A);
  assert.equal(st.json.status, 'applied');
  const outcomes = Object.fromEntries(st.json.rows.map((r) => [r.row_no, r.outcome]));
  assert.deepEqual(outcomes, { 1: 'success', 2: 'success', 3: 'invalid', 4: 'duplicate', 5: 'duplicate', 6: 'conflict', 7: 'invalid', 8: 'invalid' });
  // nothing became an active membership: only pending invitations exist for the two successful rows
  const inv = (await L.withMigrator(async (c) => { await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.read', false)`); return c.query(`SELECT status, user_id FROM howdi_org.howdi_org_invitations WHERE import_ref = $1`, [JOB]); })).rows;
  assert.equal(inv.length, 2); assert.ok(inv.every((i) => i.status === 'pending'));
  assert.ok(inv.every((i) => i.user_id === null), 'phone rows stay bound to the number; the account holding it proves ownership at claim, nobody is linked by an unverified phone');
  const audit = (await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(['org_auditor'], 'test.auditor') })).json.events.map((e) => e.action);
  for (const x of ['import.created', 'import.validated', 'import.applied']) assert.ok(audit.includes(x), x);
});

test('F1 employee record: update id / designation / manager / branch / work type; manager must be a member; duplicate employee id refused', async () => {
  const up = await pp(O + '/people/employees/update', L.U.lakshmi, { handle: '@cora', designation: 'Senior Analyst', work_type: 'full_time', manager_handle: '@swathi' }, S.A);
  assert.equal(up.status, 200, JSON.stringify(up.json)); assert.equal(up.json.designation, 'Senior Analyst');
  assert.equal((await pp(O + '/people/employees/update', L.U.lakshmi, { handle: '@cora', manager_handle: '@naresh' }, S.A)).json.code, 'MANAGER_NOT_MEMBER');
  const other = await pp(O + '/people/employees/update', L.U.lakshmi, { handle: '@outsider', employee_code: 'E-001' }, S.A);
  assert.equal(other.json.code, 'DUPLICATE_EMPLOYEE_CODE');
});

test('O1 offboarding: ending the membership closes the employee record, clears the stored context, revokes open invitations, keeps the identity and other memberships', async () => {
  await post(O + '/contexts', L.U.cora, { organisation: S.A });
  const end = await post(O + '/members/status', L.U.lakshmi, { handle: '@cora', role: 'employee', to: 'ended' }, S.A);
  assert.equal(end.status, 200, JSON.stringify(end.json));
  const empRows = await pg(O + '/people/employees', L.U.lakshmi, S.A);
  const emp = empRows.json.find((e) => e.employee_code === 'E-001');
  assert.ok(emp, JSON.stringify(empRows.json).slice(0, 200));
  assert.equal(emp.status, 'ended'); assert.ok(emp.ended_on);
  assert.equal((await get(O + '/members', L.U.cora)).status, 400, 'the stored context is gone: nothing is reachable without choosing again');
  assert.equal((await post(O + '/contexts', L.U.cora, { organisation: S.A })).status, 403, 'and it cannot be chosen again');
  const ctx = await get(O + '/contexts', L.U.cora); assert.equal(ctx.status, 200, 'the identity itself is untouched');
  const audit = (await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(['org_auditor'], 'test.auditor') })).json.events;
  assert.ok(audit.some((e) => e.action === 'membership.offboarded'));
});

test('S1 membership suspension is separate from the account: a suspended member keeps the identity and other organisations', async () => {
  // swathi is a manager at A; suspend her there — she can still act as herself and anywhere else
  const r = await post(O + '/members/status', L.U.lakshmi, { handle: '@swathi', role: 'manager', to: 'suspended' }, S.A);
  assert.equal(r.status, 200);
  assert.equal((await get(O + '/members', L.U.swathi_mgr, S.A)).status, 403);
  assert.equal((await get(O + '/contexts', L.U.swathi_mgr)).status, 200);
  assert.equal((await post(O + '/members/status', L.U.lakshmi, { handle: '@swathi', role: 'manager', to: 'active' }, S.A)).status, 200);
});

test('X1 no internal ids in any response', async () => { assert.deepEqual(L.findLeaks(h.responses), []); });
