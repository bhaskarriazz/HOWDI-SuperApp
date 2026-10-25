'use strict';
// Domain onboarding foundations (founder batch 24 Oct 2026, steps J–P): guardian relationships, teacher across institutes,
// vendor / showroom / pharmacy / ambulance through ONE kernel with explicit, expiring verification; nothing activates from a kind,
// a persona or a role; public profile separate from compliance documents; normal riders never eligible for emergencies.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0004,0005,0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0028,0029,0030,0031,0032';
process.env.HOWDI_ORG_ACTIVE_KINDS = 'school,coaching_institute,pharmacy,ambulance_provider,vehicle_showroom';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
let pool; let h; let S;
const O = '/api/v8/org';
const get = (p, who, space) => h.call('GET', p, { headers: { ...L.asMember(who), ...(space ? { 'x-howdi-space': space } : {}) } });
const post = (p, who, body, space) => h.call('POST', p, { headers: { ...L.asMember(who), ...(space ? { 'x-howdi-space': space } : {}) }, body });
const item = (r) => (r.json && r.json.item) || (r.json && r.json.rows) || r.json;
const SUP = (name = 'test.supervisor') => L.asAdmin(['org_supervisor'], name);
let k = 0;
const move = (code, to, from) => h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, { headers: { ...SUP(), 'idempotency-key': `dom-key-${String(++k).padStart(4, '0')}-xxxxxxxxxxxx` }, body: { to, reason_code: L.RC(to), expected_status: from, ...(L.NEEDS_DECL(to) ? { declaration: L.DECL } : {}) } });
const DETAILS = (n) => ({ legal_name: n, registration_type: 'gstin', registration_number: '36ABCDE1234F1Z5', address_line: '1 Main Road', city: 'Warangal', state: 'Telangana', pincode: '506002' });
const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% x\n').toString('base64');
const ALL = { details_ok: true, identity_ok: true, contact_ok: true, authority_ok: true };
// Register, verify and activate an organisation of a kind through the real review flow; the applicant becomes owner.
async function activate(who, kind, name) {
  const r = await post(O + '/applications', who, { kind, name, position_title: 'Owner', authority_declared: true, details: DETAILS(name.replace(' (example)', ' Private Limited')), contact_code: '2468' });
  assert.equal(r.status, 201, JSON.stringify(r.json)); const code = r.json.application.code;
  await post(O + '/applications/evidence', who, { code, evidence_type: 'registration_certificate', description: 'Registration', file: { name: 'reg.pdf', dataUrl: pdf } });
  for (const [to, from] of [['under_verification', 'applied'], ['approved', 'under_verification'], ['provisioned', 'approved'], ['handed_over', 'provisioned'], ['active', 'handed_over']]) {
    const m = await h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, { headers: { ...SUP(), 'idempotency-key': `dom-act-${String(++k).padStart(4, '0')}-xxxxxxxxxxxx` }, body: { to, reason_code: L.RC(to), expected_status: from, ...(to === 'approved' ? { checks: ALL } : {}), ...(L.NEEDS_DECL(to) ? { declaration: L.DECL } : {}) } });
    assert.equal(m.status, 200, `${kind} -> ${to}: ${JSON.stringify(m.json)}`);
  }
  return code;
}
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

let GRL;
test('J1 guardian is a relationship: one guardian -> many learners, one learner -> many guardians; the other side accepts; scopes come from the relationship', async () => {
  // Lakshmi (guardian) proposes to two learners: Cora and Arjun
  const p1 = await post(O + '/guardians', L.U.lakshmi, { handle: '@cora', as: 'guardian', relation: 'mother', scopes: ['view', 'pay'] });
  assert.equal(p1.status, 201, JSON.stringify(p1.json)); GRL = p1.json.relationship; assert.equal(p1.json.awaiting, 'learner');
  assert.equal((await post(O + '/guardians', L.U.lakshmi, { handle: '@arjun', as: 'guardian', relation: 'guardian' })).status, 201);
  assert.equal((await post(O + '/guardians', L.U.lakshmi, { handle: '@cora', as: 'guardian', relation: 'mother' })).json.code, 'ALREADY_PROPOSED');
  assert.equal((await post(O + '/guardians', L.U.lakshmi, { handle: '@lakshmi', as: 'guardian', relation: 'mother' })).status, 400, 'never with oneself');
  // the proposer cannot accept their own proposal; the learner accepts
  assert.equal((await post(O + '/guardians/respond', L.U.lakshmi, { relationship: GRL, accept: true })).json.code, 'OTHER_SIDE_ACCEPTS');
  const acc = await post(O + '/guardians/respond', L.U.cora, { relationship: GRL, accept: true });
  assert.equal(acc.status, 200); assert.equal(acc.json.status, 'active');
  // a second guardian for the same learner (Cora proposes Swathi as her guardian; Swathi accepts)
  const p3 = await post(O + '/guardians', L.U.cora, { handle: '@swathi', as: 'learner', relation: 'father' });
  assert.equal((await post(O + '/guardians/respond', L.U.swathi_mgr, { relationship: p3.json.relationship, accept: true })).json.status, 'active');
  const mine = await get(O + '/guardians', L.U.cora);
  assert.equal(mine.json.relationships.filter((r) => r.role === 'learner' && r.status === 'active').length, 2);
  assert.ok(mine.json.relationships.every((r) => r.other_handle && !('other_user_id' in r)), 'handles only');
  const g = await get(O + '/guardians', L.U.lakshmi);
  assert.deepEqual(g.json.relationships.find((r) => r.relationship === GRL).scopes, ['view', 'pay']);
  // an outsider sees nothing of it
  assert.equal((await get(O + '/guardians', L.U.outsider)).json.relationships.length, 0);
});

test('J2 ending a relationship ends the permission; rejection records it; a withdrawn pair can be proposed again', async () => {
  const p = await post(O + '/guardians', L.U.naresh_mgr, { handle: '@arjun', as: 'guardian', relation: 'guardian' });
  assert.equal((await post(O + '/guardians/respond', L.U.arjun, { relationship: p.json.relationship, accept: false })).json.status, 'rejected');
  assert.equal((await post(O + '/guardians/end', L.U.cora, { relationship: GRL })).json.status, 'withdrawn');
  assert.equal((await get(O + '/guardians', L.U.lakshmi)).json.relationships.find((r) => r.relationship === GRL).status, 'withdrawn');
  assert.equal((await post(O + '/guardians', L.U.lakshmi, { handle: '@cora', as: 'guardian', relation: 'mother' })).status, 201);
});

let INST1; let INST2;
test('K1 teacher linking: one identity, two institutes, two memberships; the institute invites by handle (never a second teacher account)', async () => {
  INST1 = await activate(L.U.naresh_mgr, 'coaching_institute', 'Naresh Coaching (example)');
  INST2 = await activate(L.U.arjun, 'coaching_institute', 'Arjun Academy (example)');
  for (const [inst, owner] of [[INST1, L.U.naresh_mgr], [INST2, L.U.arjun]]) {
    const inv = await post(O + '/people/invitations', owner, { kind: 'teacher', handle: '@swathi' }, inst);
    assert.equal(inv.status, 201, JSON.stringify(inv.json));
    assert.equal((await post(O + '/invites/respond', L.U.swathi_mgr, { invitation: inv.json.item.invitation, accept: true })).json.status, 'accepted');
  }
  const ctx = await get(O + '/contexts', L.U.swathi_mgr);
  assert.equal(ctx.json.contexts.filter((c) => c.role === 'teacher').length, 2, 'teacher at both institutes under one identity');
  assert.ok(ctx.json.contexts.some((c) => c.code === S.A && c.role === 'manager'), 'and still a manager at the store');
  // teaching capability where the institute requires verification: requested by the institute, decided by HOWDI
  const req = await post(O + '/domains/members/verifications', L.U.naresh_mgr, { handle: '@swathi', capability: 'teacher' }, INST1);
  assert.equal(req.status, 201, JSON.stringify(req.json));
  assert.equal((await post(O + '/domains/members/verifications', L.U.naresh_mgr, { handle: '@cora', capability: 'teacher' }, INST1)).json.code, 'ROLE_REQUIRED', 'no membership, no verification');
  const dec = await h.call('POST', `/api/admin/v1/org/tenants/${INST1}/members/verifications/decide`, { headers: SUP(), body: { handle: '@swathi', capability: 'teacher', decision: 'verified' } });
  assert.equal(dec.status, 200, JSON.stringify(dec.json));
  const list = await get(O + '/domains/members/verifications', L.U.naresh_mgr, INST1);
  assert.ok(item(list).some((v) => v.capability === 'teacher' && v.status === 'verified' && v.member_handle === '@swathi'));
  // INST2 did not verify: the record is per organisation
  assert.equal(item(await get(O + '/domains/members/verifications', L.U.arjun, INST2)).length, 0);
});

let PHARM;
test('N1 pharmacy: an active organisation of kind pharmacy is NOT operational until HOWDI verifies a branch licence; expiry reverses it; profile cannot be published before', async () => {
  PHARM = await activate(L.U.cora, 'pharmacy', 'Cora Medicals (example)');
  const st0 = item(await get(O + '/domains/state', L.U.cora, PHARM));
  assert.equal(st0.regulated, true); assert.equal(st0.operational, false); assert.deepEqual(st0.required_licences_per_branch, ['drug_licence']);
  const br = await post(O + '/branches', L.U.cora, { code: 'MAIN', name: 'Main pharmacy' }, PHARM); assert.equal(br.status, 201, JSON.stringify(br.json));
  assert.equal((await post(O + '/domains/profile', L.U.cora, { headline: 'Open 24x7', published: true }, PHARM)).json.code, 'NOT_OPERATIONAL');
  const lic = await post(O + '/domains/licences', L.U.cora, { branch: 'MAIN', licence_type: 'drug_licence_20b', licence_number: 'TG/WGL/2026/12345', issued_by: 'Drugs Control Administration, Telangana', valid_from: '2026-01-01', valid_to: '2027-12-31' }, PHARM);
  assert.equal(lic.status, 201, JSON.stringify(lic.json));
  const rows = item(await get(O + '/domains/licences', L.U.cora, PHARM));
  assert.ok(rows.every((r) => !JSON.stringify(r).includes('12345')), 'the licence number is never returned');
  assert.equal(item(await get(O + '/domains/state', L.U.cora, PHARM)).operational, false, 'submitted is not verified');
  const dec = await h.call('POST', `/api/admin/v1/org/tenants/${PHARM}/licences/${lic.json.item.licence}/decide`, { headers: SUP(), body: { decision: 'verified' } });
  assert.equal(dec.status, 200, JSON.stringify(dec.json)); assert.equal(dec.json.branch_status, 'verified');
  const st1 = item(await get(O + '/domains/state', L.U.cora, PHARM)); assert.equal(st1.operational, true); assert.deepEqual(st1.operational_branches, ['MAIN']);
  assert.equal((await post(O + '/domains/profile', L.U.cora, { headline: 'Open 24x7', published: true }, PHARM)).status, 201);
  // the organisation can never set its own operational state
  assert.equal((await h.call('POST', `/api/admin/v1/org/tenants/${PHARM}/licences/${lic.json.item.licence}/decide`, { headers: L.asAdmin(['org_reviewer'], 'test.rev'), body: { decision: 'verified' } })).status, 403);
  // expiry: move the licence into the past under admin scope and sweep
  await L.withMigrator(async (c) => { await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.clock', false)`); await c.query(`UPDATE howdi_org.howdi_org_branch_licences SET valid_to = CURRENT_DATE - 1`); });
  const sweep = await h.call('POST', '/api/admin/v1/org/verification/expiry-sweep', { headers: SUP() });
  assert.equal(sweep.json.licences_expired, 1);
  assert.equal(item(await get(O + '/domains/state', L.U.cora, PHARM)).operational, false, 'an expired licence takes the branch out of operation');
  // the pharmacy module itself is still the non-dispensing foundation (no prescription commerce)
  assert.equal((await get(O + '/pharmacy/products', L.U.cora, PHARM)).status, 200);
});

test('P1 ambulance provider: eligibility needs an operational branch and verified drivers; medical categories need verified medical staff; a normal rider is never eligible', async () => {
  const AMB = await activate(L.U.lakshmi, 'ambulance_provider', 'Lakshmi Emergency Services (example)');
  const el0 = item(await get(O + '/domains/emergency/eligibility', L.U.lakshmi, AMB));
  assert.equal(el0.eligible, false); assert.deepEqual(el0.categories, []); assert.match(el0.fallback, /108/);
  await post(O + '/branches', L.U.lakshmi, { code: 'WGL', name: 'Warangal service area' }, AMB);
  for (const t of ['ambulance_permit', 'vehicle_fitness']) {
    const l = await post(O + '/domains/licences', L.U.lakshmi, { branch: 'WGL', licence_type: t, licence_number: `${t}-001`, issued_by: 'RTA Warangal', valid_from: '2026-01-01', valid_to: '2027-12-31' }, AMB);
    await h.call('POST', `/api/admin/v1/org/tenants/${AMB}/licences/${l.json.item.licence}/decide`, { headers: SUP(), body: { decision: 'verified' } });
  }
  assert.equal(item(await get(O + '/domains/state', L.U.lakshmi, AMB)).operational, true);
  assert.equal(item(await get(O + '/domains/emergency/eligibility', L.U.lakshmi, AMB)).eligible, false, 'no verified driver yet');
  const inv = await post(O + '/people/invitations', L.U.lakshmi, { kind: 'member', role: 'driver', handle: '@outsider' }, AMB);
  await post(O + '/invites/respond', L.U.outsider, { invitation: inv.json.item.invitation, accept: true });
  assert.equal(item(await get(O + '/domains/emergency/eligibility', L.U.lakshmi, AMB)).eligible, false, 'the driver role alone is not the capability');
  await post(O + '/domains/members/verifications', L.U.lakshmi, { handle: '@outsider', capability: 'emergency_driver' }, AMB);
  await h.call('POST', `/api/admin/v1/org/tenants/${AMB}/members/verifications/decide`, { headers: SUP(), body: { handle: '@outsider', capability: 'emergency_driver', decision: 'verified', valid_to: '2027-06-30' } });
  const el1 = item(await get(O + '/domains/emergency/eligibility', L.U.lakshmi, AMB));
  assert.equal(el1.eligible, true); assert.deepEqual(el1.categories, ['basic', 'patient_transport'], 'no medical staff: no ALS / ICU / neonatal');
  // a normal rider (not a verified provider member) has no path here: the store has no emergency eligibility at all
  const store = item(await get(O + '/domains/emergency/eligibility', L.U.lakshmi, S.A)); assert.equal(store.eligible, false);
  // suspension of the capability removes eligibility
  await h.call('POST', `/api/admin/v1/org/tenants/${AMB}/members/verifications/decide`, { headers: SUP(), body: { handle: '@outsider', capability: 'emergency_driver', decision: 'suspended' } });
  assert.equal(item(await get(O + '/domains/emergency/eligibility', L.U.lakshmi, AMB)).eligible, false);
});

test('M1 vehicle showroom: shared business kernel, showroom branches, dealer authorisation per branch, sales staff membership, public profile separate from documents', async () => {
  const SHOW = await activate(L.U.arjun, 'vehicle_showroom', 'Arjun Motors (example)');
  const br = await post(O + '/branches', L.U.arjun, { code: 'HNK', name: 'Hanamkonda showroom' }, SHOW); assert.equal(br.status, 201);
  const l = await post(O + '/domains/licences', L.U.arjun, { branch: 'HNK', licence_type: 'dealer_authorisation', licence_number: 'DLR-77', issued_by: 'OEM India', valid_from: '2026-01-01', valid_to: '2028-01-01' }, SHOW);
  await h.call('POST', `/api/admin/v1/org/tenants/${SHOW}/licences/${l.json.item.licence}/decide`, { headers: SUP(), body: { decision: 'verified' } });
  const inv = await post(O + '/people/invitations', L.U.arjun, { kind: 'member', role: 'sales', handle: '@naresh', branch: 'HNK' }, SHOW);
  assert.equal(inv.status, 201); assert.equal((await post(O + '/invites/respond', L.U.naresh_mgr, { invitation: inv.json.item.invitation, accept: true })).json.status, 'accepted');
  const managerInvite = await post(O + '/people/invitations', L.U.arjun, { kind: 'member', role: 'manager', handle: '@swathi' }, SHOW);
  assert.equal(managerInvite.status, 201);
  const managerAccepted = await post(O + '/invites/respond', L.U.swathi_mgr, { invitation: managerInvite.json.item.invitation, accept: true });
  assert.equal(managerAccepted.json.status, 'accepted', JSON.stringify(managerAccepted.json));
  const savedProfile = await post(O + '/domains/profile', L.U.arjun, { headline: 'Two-wheelers and cars', about: 'Local vehicle showroom', category_label: 'Showroom', city: 'Warangal', show_branches: true, published: true }, SHOW);
  assert.equal(savedProfile.status, 201);
  assert.equal(savedProfile.json.item.headline, 'Two-wheelers and cars', 'write response reflects the row saved in its transaction');
  assert.equal(savedProfile.json.item.published, true);
  const prof = item(await get(O + '/domains/profile', L.U.arjun, SHOW)); assert.equal(prof.published, true); assert.ok(!('licence_number_hash' in prof));
  assert.equal((await get(O + '/domains/profile', L.U.swathi_mgr, SHOW)).status, 200, 'manager can read with structure.view');
  assert.equal((await post(O + '/domains/profile', L.U.swathi_mgr, { headline: 'unauthorised edit' }, SHOW)).status, 403, 'manager cannot edit without structure.manage');
  assert.equal((await get(O + '/domains/profile', L.U.naresh_mgr, SHOW)).status, 403, 'sales role has no structure.view');
  assert.equal((await get(O + '/domains/profile', L.U.lakshmi, SHOW)).status, 403, 'another tenant owner cannot read this profile, even when published');
  const profileDb = createOrgDb(pool);
  const tenantId = await profileDb.asAdmin('test.profile', async (q) => (await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code=$1`, [SHOW])).rows[0].id);
  const anonymousPublished = await profileDb.asUser(L.U.outsider, (q) => q.query(`SELECT headline FROM howdi_org.howdi_org_public_profiles WHERE tenant_id=$1`, [tenantId]));
  assert.equal(anonymousPublished.rowCount, 1, 'public RLS exposes the published profile');
  const cleared = await post(O + '/domains/profile', L.U.arjun, { clear_fields: ['headline', 'city'] }, SHOW);
  assert.equal(cleared.status, 201);
  assert.equal(cleared.json.item.headline, null); assert.equal(cleared.json.item.city, null);
  assert.equal(cleared.json.item.about, 'Local vehicle showroom'); assert.equal(cleared.json.item.category_label, 'Showroom');
  assert.equal(cleared.json.item.show_branches, true); assert.equal(cleared.json.item.published, true, 'clear-only patch leaves omitted switches unchanged');
  const legacy = await post(O + '/domains/profile', L.U.arjun, { headline: '', about: null, category_label: '', city: null }, SHOW);
  assert.equal(legacy.status, 201);
  assert.equal(legacy.json.item.about, 'Local vehicle showroom'); assert.equal(legacy.json.item.category_label, 'Showroom');
  assert.equal(legacy.json.item.show_branches, false); assert.equal(legacy.json.item.published, false, 'legacy POST keeps omitted booleans false');
  const anonymousUnpublished = await profileDb.asUser(L.U.outsider, (q) => q.query(`SELECT headline FROM howdi_org.howdi_org_public_profiles WHERE tenant_id=$1`, [tenantId]));
  assert.equal(anonymousUnpublished.rowCount, 0, 'public RLS hides the unpublished profile');
  const beforeAuditFailure = item(await get(O + '/domains/profile', L.U.arjun, SHOW));
  await L.withMigrator(async (c) => {
    await c.query(`CREATE FUNCTION howdi_org.test_fail_profile_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='profile.updated' THEN RAISE EXCEPTION 'deliberate profile audit failure'; END IF; RETURN NEW; END $$`);
    await c.query(`CREATE TRIGGER test_fail_profile_audit BEFORE INSERT ON howdi_org.howdi_org_audit_events FOR EACH ROW EXECUTE FUNCTION howdi_org.test_fail_profile_audit()`);
  });
  try {
    const failedSave = await post(O + '/domains/profile', L.U.arjun, { headline: 'must roll back' }, SHOW);
    assert.equal(failedSave.status, 500);
    assert.deepEqual(item(await get(O + '/domains/profile', L.U.arjun, SHOW)), beforeAuditFailure, 'required audit failure rolls back profile state');
  } finally {
    await L.withMigrator(async (c) => {
      await c.query(`DROP TRIGGER IF EXISTS test_fail_profile_audit ON howdi_org.howdi_org_audit_events`);
      await c.query(`DROP FUNCTION IF EXISTS howdi_org.test_fail_profile_audit()`);
    });
  }
  // sales staff cannot see licences (structure.view) but can work
  assert.equal((await get(O + '/domains/licences', L.U.naresh_mgr, SHOW)).status, 403);
});

test('L1 vendor / seller: the SELLER persona grants nothing; VENDOR comes only from an approved application (unchanged legacy rule), store = organisation kind store', async () => {
  // the legacy VENDOR grant path is outside the org kernel (server.js); here: an organisation of kind store is the business, memberships are its staff
  const roles = await get(O + '/roles', L.U.lakshmi, S.A);
  assert.ok(roles.json.roles.some((r) => r.code === 'employee') && roles.json.roles.some((r) => r.code === 'catalog'), 'store staff bundles include the shared employee bundle');
});

test('X1 no internal ids in any response', async () => { assert.deepEqual(L.findLeaks(h.responses), []); });
