'use strict';
// Branches, departments, employee records, leave and attendance (migration 0007): isolation, capability gates, self-only, consent, audit.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
const T = require('../../org/org-tenants.cjs');
const H = require('../../org/org-hr.cjs');

let pool; let h; let S; let db;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(5); S = await L.seed(pool); db = createOrgDb(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (path, who, space) => h.call('GET', path, { headers: L.asMember(who, space ? { 'x-howdi-space': space } : {}) });
const post = (path, who, space, body) => h.call('POST', path, { headers: L.asMember(who, space ? { 'x-howdi-space': space } : {}), body });

test('B1 owner creates, lists and closes a branch; manager can see but not change; audited', async () => {
  assert.equal((await post('/api/v8/org/branches', L.U.lakshmi, S.A, { code: 'kzp', name: 'Kazipet' })).status, 201);
  assert.equal((await post('/api/v8/org/branches', L.U.lakshmi, S.A, { code: 'KZP', name: 'Again' })).status, 409);
  assert.equal((await post('/api/v8/org/branches', L.U.swathi_mgr, S.A, { code: 'HNK', name: 'Hanamkonda' })).status, 403);
  const owner = await get('/api/v8/org/branches', L.U.lakshmi, S.A);
  assert.equal(owner.status, 200); assert.equal(owner.json.can_manage, true); assert.deepEqual(owner.json.branches.map((b) => b.code), ['KZP']);
  const l = await get('/api/v8/org/branches', L.U.swathi_mgr, S.A);
  assert.equal(l.status, 200); assert.equal(l.json.can_manage, false); assert.deepEqual(l.json.branches.map((b) => b.code), ['KZP']);
  const catalog = await get('/api/v8/org/branches', L.U.ravi_catalog, S.A);
  assert.equal(catalog.status, 403); assert.equal(Object.hasOwn(catalog.json, 'can_manage'), false);
  assert.equal((await post('/api/v8/org/branches', L.U.ravi_catalog, S.A, { code: 'CAT', name: 'No access' })).status, 403);
  const crossTenant = await get('/api/v8/org/branches', L.U.lakshmi, S.B);
  assert.equal(crossTenant.status, 403); assert.equal(Object.hasOwn(crossTenant.json, 'can_manage'), false);
  const ownerB = await get('/api/v8/org/branches', L.U.arjun, S.B);
  assert.equal(ownerB.status, 200); assert.equal(ownerB.json.can_manage, true); assert.deepEqual(ownerB.json.branches, []);
  assert.equal((await post('/api/v8/org/branches/close', L.U.lakshmi, S.A, { code: 'KZP' })).status, 200);
  assert.equal((await post('/api/v8/org/branches/close', L.U.lakshmi, S.A, { code: 'KZP' })).status, 404);
  const a = await get('/api/v8/org/audit?limit=5', L.U.lakshmi, S.A);
  assert.ok(a.json.events.some((e) => e.action === 'branch.closed') && a.json.chain.ok);
});
test('B2 another organisation never sees or reaches these branches', async () => {
  const other = await get('/api/v8/org/branches', L.U.lakshmi, S.B); assert.equal(other.status, 403);
  const own = await get('/api/v8/org/branches', L.U.arjun, S.B).catch(() => null);
  if (own && own.status === 200) assert.deepEqual(own.json.branches, [], 'no rows from organisation A');
});
test('D1 departments, with an optional open branch', async () => {
  await post('/api/v8/org/branches', L.U.lakshmi, S.A, { code: 'MAIN', name: 'Main shop' });
  assert.equal((await post('/api/v8/org/departments', L.U.lakshmi, S.A, { name: 'Billing', branch: 'MAIN' })).status, 201);
  assert.equal((await post('/api/v8/org/departments', L.U.lakshmi, S.A, { name: 'Billing' })).status, 409);
  assert.equal((await post('/api/v8/org/departments', L.U.lakshmi, S.A, { name: 'Stock', branch: 'NOPE' })).status, 404);
  assert.equal((await get('/api/v8/org/departments', L.U.swathi_mgr, S.A)).json.departments[0].branch, 'MAIN');
});
test('E1 employee records only for active members; HR reads; staff cannot', async () => {
  assert.equal((await post('/api/v8/org/employees', L.U.lakshmi, S.A, { handle: '@ravi', title: 'Catalogue', branch: 'MAIN', department: 'Billing' })).status, 201);
  assert.equal((await post('/api/v8/org/employees', L.U.lakshmi, S.A, { handle: '@ravi', title: 'Again' })).status, 409);
  assert.equal((await post('/api/v8/org/employees', L.U.lakshmi, S.A, { handle: '@newbie', title: 'Packing' })).status, 422, 'an invited person is not yet a member');
  assert.equal((await post('/api/v8/org/employees', L.U.lakshmi, S.A, { handle: '@arjun', title: 'Outsider' })).status, 422, 'a member of another organisation');
  assert.equal((await post('/api/v8/org/employees', L.U.ravi_catalog, S.A, { handle: '@swathi', title: 'x' })).status, 403);
  const l = await get('/api/v8/org/employees', L.U.swathi_mgr, S.A); assert.equal(l.status, 200);
  assert.deepEqual(l.json.employees.map((e) => e.handle), ['@ravi']);
  assert.ok(!/user_id|"id"/.test(JSON.stringify(l.json)));
  assert.equal((await get('/api/v8/org/employees', L.U.ravi_catalog, S.A)).status, 403);
  const mine = await get('/api/v8/org/employment', L.U.ravi_catalog, S.A); assert.equal(mine.json.employment.job_title, 'Catalogue');
  assert.equal((await get('/api/v8/org/employment', L.U.swathi_mgr, S.A)).json.employment, null);
});
test('L1 leave: request, overlap, self-only view, decision by HR, never your own, audited', async () => {
  const r = await post('/api/v8/org/leave', L.U.ravi_catalog, S.A, { kind: 'casual', starts_on: '2026-11-10', ends_on: '2026-11-11', reason: 'Family function' });
  assert.equal(r.status, 201); const code = r.json.leave.code; assert.match(code, /^[0-9A-F]{8}$/);
  assert.equal((await post('/api/v8/org/leave', L.U.ravi_catalog, S.A, { kind: 'sick', starts_on: '2026-11-11', ends_on: '2026-11-12' })).status, 409);
  assert.equal((await post('/api/v8/org/leave', L.U.ravi_catalog, S.A, { kind: 'sick', starts_on: '2026-11-20', ends_on: '2026-11-19' })).status, 400);
  assert.equal((await post('/api/v8/org/leave', L.U.ravi_catalog, S.A, { kind: 'x', starts_on: '2026-11-20', ends_on: '2026-11-21' })).status, 400);
  assert.deepEqual((await get('/api/v8/org/leave', L.U.swathi_mgr, S.A)).json.leave, [], 'my leave list is only mine');
  assert.equal((await get('/api/v8/org/leave/review', L.U.ravi_catalog, S.A)).status, 403);
  const rev = await get('/api/v8/org/leave/review', L.U.swathi_mgr, S.A); assert.equal(rev.json.leave[0].handle, '@ravi');
  assert.equal((await post('/api/v8/org/leave/decide', L.U.swathi_mgr, S.A, { code, decision: 'approve' })).status, 403, 'a manager can view but not decide');
  assert.equal((await post('/api/v8/org/leave/decide', L.U.ravi_catalog, S.A, { code, decision: 'approve' })).status, 403);
  assert.equal((await post('/api/v8/org/leave/decide', L.U.lakshmi, S.A, { code, decision: 'approve' })).status, 200);
  assert.equal((await post('/api/v8/org/leave/decide', L.U.lakshmi, S.A, { code, decision: 'decline' })).status, 422);
  assert.equal((await post('/api/v8/org/leave/decide', L.U.lakshmi, S.B, { code, decision: 'approve' })).status, 403);
  const own = await post('/api/v8/org/leave', L.U.lakshmi, S.A, { kind: 'casual', starts_on: '2026-12-01', ends_on: '2026-12-01' });
  assert.equal((await post('/api/v8/org/leave/decide', L.U.lakshmi, S.A, { code: own.json.leave.code, decision: 'approve' })).status, 422, 'not your own');
  const c = await post('/api/v8/org/leave/cancel', L.U.lakshmi, S.A, { code: own.json.leave.code }); assert.equal(c.status, 200);
  const a = await get('/api/v8/org/audit?limit=10', L.U.lakshmi, S.A); assert.ok(a.json.events.some((e) => e.action === 'leave.approved'));
});
test('P1 attendance: punch in once a day, punch out once, own days only, HR reads a day', async () => {
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.ravi_catalog, S.A, { direction: 'out' })).status, 409);
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.ravi_catalog, S.A, { direction: 'in' })).status, 200);
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.ravi_catalog, S.A, { direction: 'in' })).status, 409);
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.ravi_catalog, S.A, { direction: 'out' })).status, 200);
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.ravi_catalog, S.A, { direction: 'out' })).status, 409);
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.ravi_catalog, S.A, { direction: 'sideways' })).status, 400);
  assert.equal((await get('/api/v8/org/attendance', L.U.ravi_catalog, S.A)).json.days.length, 1);
  assert.equal((await get('/api/v8/org/attendance', L.U.swathi_mgr, S.A)).json.days.length, 0);
  assert.equal((await get('/api/v8/org/attendance/day', L.U.ravi_catalog, S.A)).status, 403);
  const d = await get('/api/v8/org/attendance/day', L.U.swathi_mgr, S.A); assert.equal(d.status, 200); assert.deepEqual(d.json.rows.map((x) => x.handle), ['@ravi']);
  assert.equal((await post('/api/v8/org/attendance/punch', L.U.suspended, S.A, { direction: 'in' })).status, 403, 'a paused member has no workspace');
  assert.equal((await h.call('POST', '/api/v8/org/attendance/punch', { body: { direction: 'in' } })).status, 401);
});
test('P2 the day is the IST calendar day', () => {
  assert.equal(H.istDay(Date.parse('2026-10-22T19:00:00Z')), '2026-10-23');
  assert.equal(H.istDay(Date.parse('2026-10-22T18:29:00Z')), '2026-10-22');
});
test('X1 row-level security alone isolates HR tables between organisations', async () => {
  const idA = (await db.asAdmin('t', async (q) => (await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [S.A])).rows[0].id));
  const rows = await db.asTenant({ tenantId: idA, userId: L.U.lakshmi }, async (q) => (await q.query(`SELECT DISTINCT tenant_id FROM howdi_org.howdi_org_employees UNION SELECT DISTINCT tenant_id FROM howdi_org.howdi_org_leave_requests`)).rows);
  assert.ok(rows.every((r) => String(r.tenant_id) === String(idA)));
  await assert.rejects(db.asTenant({ tenantId: idA, userId: L.U.lakshmi }, (q) => q.query(`DELETE FROM howdi_org.howdi_org_employees`)), /permission denied/);
});
