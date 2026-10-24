'use strict';
// Organisation registration (0028): a signed-in person applies for an organisation and declares that they represent it.
// The declaration is verified only by a named admin's approval; the first Owner is created only at handover, for that person.
// Also: owner guards on membership changes and the "ids come only from @handles" rule for module routes.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0016,0028';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const O = '/api/v8/org';
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, sp ? { 'x-howdi-space': sp } : {}), body });
const SUP = L.asAdmin(['org_supervisor'], 'test.supervisor');
let k = 0;
const move = (code, to, from) => h.call('POST', `/api/admin/v1/org/tenants/${code}/transitions`, {
  headers: { ...SUP, 'idempotency-key': `reg-key-${String(++k).padStart(4, '0')}-xxxxxxxxxxxx` },
  body: { to, reason_code: L.RC(to), expected_status: from, ...(to === 'approved' ? { declaration: L.DECL } : {}) } });
const good = { kind: 'store', name: 'Meena Provisions (example)', position_title: 'Proprietor', authority_declared: true };

test('R1 apply: sign-in required, declaration and position required, applicant comes from the session only', async () => {
  assert.equal((await h.call('POST', O + '/applications', { body: good })).status, 401);
  const noDecl = await post(O + '/applications', L.U.shared, null, { ...good, authority_declared: false });
  assert.equal(noDecl.status, 400); assert.equal(noDecl.json.code, 'AUTHORITY_DECLARATION_REQUIRED');
  assert.equal((await post(O + '/applications', L.U.shared, null, { ...good, authority_declared: 'yes' })).json.code, 'AUTHORITY_DECLARATION_REQUIRED', 'only literal true');
  assert.equal((await post(O + '/applications', L.U.shared, null, { ...good, position_title: 'x' })).json.code, 'INVALID_POSITION');
  assert.equal((await post(O + '/applications', L.U.shared, null, { ...good, name: 'A' })).json.code, 'INVALID_NAME');
  assert.equal((await post(O + '/applications', L.U.shared, null, { ...good, kind: 'galaxy' })).json.code, 'INVALID_KIND');
  const r = await post(O + '/applications', L.U.shared, null, { ...good, user_id: L.U.outsider, created_by_user_id: L.U.outsider });
  assert.equal(r.status, 201);
  assert.equal(r.json.application.status, 'applied');
  assert.deepEqual(r.json.application.representative, { position_title: 'Proprietor', verification_status: 'pending' });
  const mine = (await get(O + '/applications', L.U.shared)).json;
  assert.ok(mine.applications.some((a) => a.code === r.json.application.code));
  assert.ok(mine.kinds.includes('store'));
  assert.equal((await get(O + '/applications', L.U.outsider)).json.applications.length, 0, 'the body never names the applicant');
});

test('R2 open applications are limited per person', async () => {
  const who = L.U.naresh_mgr;
  for (let i = 0; i < 3; i += 1) assert.equal((await post(O + '/applications', who, null, { ...good, name: `Naresh Shop ${i} (example)` })).status, 201);
  const fourth = await post(O + '/applications', who, null, { ...good, name: 'Naresh Shop 3 (example)' });
  assert.equal(fourth.status, 409); assert.equal(fourth.json.code, 'TOO_MANY_OPEN_APPLICATIONS');
});

test('R3 row-level security: a declaration is visible to its applicant only, and cannot be written for someone else\'s application', async () => {
  const code = (await post(O + '/applications', L.U.ravi_catalog, null, { ...good, name: 'Ravi Tailors (example)' })).json.application.code;
  const db = S.db;
  const seen = await db.asUser(L.U.outsider, async (q) => (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_tenant_representatives r JOIN howdi_org.howdi_org_tenants t ON t.id = r.tenant_id WHERE t.public_code = $1`, [code])).rows[0].n);
  assert.equal(seen, 0, 'another account sees nothing');
  const own = await db.asUser(L.U.ravi_catalog, async (q) => (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_tenant_representatives WHERE user_id = $1`, [L.U.ravi_catalog])).rows[0].n);
  assert.equal(own, 1);
  // Seeded application D belongs to U.applicant and has no declaration: another account cannot attach one.
  const tid = await db.asAdmin('test.supervisor', async (q) => (await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [S.D])).rows[0].id);
  await assert.rejects(db.asUser(L.U.outsider, (q) => q.query(
    `INSERT INTO howdi_org.howdi_org_tenant_representatives (tenant_id, user_id, position_title, authority_declared) VALUES ($1, $2, 'Owner', TRUE)`, [tid, L.U.outsider])), /row-level security/);
  // An applicant cannot mark their own declaration verified.
  await assert.rejects(db.asUser(L.U.ravi_catalog, (q) => q.query(
    `UPDATE howdi_org.howdi_org_tenant_representatives SET verification_status = 'verified' WHERE user_id = $1`, [L.U.ravi_catalog])).then((r) => { if (r.rowCount === 0) throw new Error('row-level security: no row updated'); }), /row-level security|permission denied/);
});

test('R4 approval verifies the representative; handover makes that person the first Owner; the Space appears once active', async () => {
  const code = (await post(O + '/applications', L.U.outsider, null, { ...good, name: 'Outsider Mart (example)' })).json.application.code;
  for (const [to, from] of [['under_verification', 'applied'], ['approved', 'under_verification']]) assert.equal((await move(code, to, from)).status, 200, to);
  assert.equal((await get(O + '/applications', L.U.outsider)).json.applications.find((a) => a.code === code).representative.verification_status, 'verified');
  assert.equal((await get(O + '/spaces', L.U.outsider)).json.spaces.some((s) => s.code === code), false, 'not a Space before activation');
  for (const [to, from] of [['provisioned', 'approved'], ['handed_over', 'provisioned'], ['active', 'handed_over']]) assert.equal((await move(code, to, from)).status, 200, to);
  const sp = (await get(O + '/spaces', L.U.outsider)).json.spaces.find((s) => s.code === code);
  assert.ok(sp && sp.role === 'owner', 'the verified representative is the Owner');
  const audit = (await get(O + '/audit?limit=100', L.U.outsider, code)).json;
  assert.ok(audit.chain.ok); assert.ok(audit.events.some((e) => e.action === 'tenant.applied'));
});

test('R5 rejection marks the declaration rejected; handover is refused while a declaration is not verified', async () => {
  const code = (await post(O + '/applications', L.U.ended, null, { ...good, name: 'Former Goods (example)' })).json.application.code;
  await move(code, 'under_verification', 'applied');
  assert.equal((await move(code, 'rejected', 'under_verification')).status, 200);
  assert.equal((await get(O + '/applications', L.U.ended)).json.applications.find((a) => a.code === code).representative.verification_status, 'rejected');
  if (!L.SUPER_URL) return; // the next step needs a superuser to put a declaration back to pending
  const code2 = (await post(O + '/applications', L.U.ended, null, { ...good, name: 'Former Goods Two (example)' })).json.application.code;
  for (const [to, from] of [['under_verification', 'applied'], ['approved', 'under_verification'], ['provisioned', 'approved']]) await move(code2, to, from);
  const c = new Client({ connectionString: L.SUPER_URL }); await c.connect();
  try { await c.query(`UPDATE howdi_org.howdi_org_tenant_representatives r SET verification_status = 'pending' FROM howdi_org.howdi_org_tenants t WHERE t.id = r.tenant_id AND t.public_code = $1`, [code2]); } finally { await c.end(); }
  const r = await move(code2, 'handed_over', 'provisioned');
  assert.equal(r.status, 409); assert.equal(r.json.code, 'REPRESENTATIVE_NOT_VERIFIED');
});

test('R6 owner guards: only an owner can invite or change an owner; the last owner cannot be suspended or ended', async () => {
  const db = S.db;
  const ctxA = await L.T.resolveSpace(db, L.U.lakshmi, S.A);
  const notOwner = { ...ctxA, bundles: ['manager'], can: () => true }; // a non-owner role that can manage members (e.g. a school admin)
  await assert.rejects(L.T.addMembership(db, notOwner, { userId: L.U.outsider, role: 'owner' }), (e) => e.code === 'OWNER_ONLY');
  await assert.rejects(L.T.setMembershipStatus(db, notOwner, { userId: L.U.lakshmi, role: 'owner', to: 'suspended' }), (e) => e.code === 'OWNER_ONLY');
  await assert.rejects(L.T.setMembershipStatus(db, ctxA, { userId: L.U.lakshmi, role: 'owner', to: 'ended' }), (e) => e.code === 'LAST_OWNER');
  await assert.rejects(L.T.setMembershipStatus(db, ctxA, { userId: L.U.lakshmi, role: 'owner', to: 'suspended' }), (e) => e.code === 'LAST_OWNER');
  assert.ok((await get(O + '/spaces', L.U.lakshmi)).json.spaces.some((s) => s.code === S.A && s.role === 'owner'), 'still the owner');
});

test('R7 module routes take people from @handles only; an id in the body is ignored', async () => {
  const before = (await get(O + '/members', L.U.lakshmi, S.A)).json.members.find((m) => m.handle === '@ravi');
  const r = await post(O + '/membership/role', L.U.lakshmi, S.A, { userId: L.U.ravi_catalog, user_id: L.U.ravi_catalog, from: 'catalog', to: 'packing' });
  assert.notEqual(r.status, 201, 'no change from a raw id');
  const after = (await get(O + '/members', L.U.lakshmi, S.A)).json.members.find((m) => m.handle === '@ravi');
  assert.equal(after.role, before.role);
  assert.equal((await post(O + '/membership/role', L.U.lakshmi, S.A, { handle: '@ravi', from: 'catalog', to: 'packing' })).status, 201, 'the same change by @handle works');
});

test('R8 no internal ids in any response', async () => {
  assert.deepEqual(L.findLeaks(h.responses), []);
});
