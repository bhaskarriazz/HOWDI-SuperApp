'use strict';
// F1–F7 forged role / organisation / identity rejection and leak scan.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S;
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool(5);
  S = await L.seed(pool);
  h = await L.startHarness(pool);
});
test.after(async () => { await h.close(); await pool.end(); });

const members = (r) => (r.json.members || []).map((m) => m.handle).sort();

test('F1 a forged role in the query string, headers or body is ignored', async () => {
  const forged = { 'x-howdi-space': S.A, 'x-howdi-role': 'owner', 'x-role': 'owner', 'x-org-capabilities': 'members.view' };
  const r = await h.call('GET', '/api/v8/org/members?role=owner&capability=members.view', { headers: L.asMember(L.U.ravi_catalog, forged) });
  assert.equal(r.status, 403); assert.equal(r.json.code, 'NOT_ALLOWED', 'catalog staff still lacks members.view');
  const p = await h.call('POST', '/api/v8/org/members', { headers: L.asMember(L.U.ravi_catalog, forged), body: { handle: '@cora', role: 'owner' } });
  assert.equal(p.status, 403, 'writing members needs members.manage; a forged role header does not grant it'); assert.equal(p.json.code, 'NOT_ALLOWED');
});

test('F2 a forged organisation id or code outside the checked Space is ignored', async () => {
  const r = await h.call('GET', `/api/v8/org/members?tenant_id=2&space=${S.B}&tenant=${S.B}`, {
    headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': S.A, 'x-howdi-tenant': S.B, 'x-tenant-id': '2' }) });
  assert.equal(r.status, 200); assert.equal(r.json.space, S.A);
  assert.ok(members(r).includes('@lakshmi') && !members(r).includes('@arjun'));
});

test('F3 a forged user id is ignored; identity comes only from the session', async () => {
  const r = await h.call('GET', `/api/v8/org/spaces?user_id=${L.U.arjun}`, { headers: L.asMember(L.U.lakshmi, { 'x-user-id': L.U.arjun }) });
  assert.deepEqual(r.json.spaces.map((s) => s.code), [S.A]);
  const o = await h.call('GET', '/api/v8/org/spaces', { headers: L.asMember(L.U.outsider, { 'x-user-id': L.U.lakshmi }) });
  assert.deepEqual(o.json.spaces, []);
});

test('F4 a valid session with a forged Space for an organisation the person does not belong to gets 403', async () => {
  const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.arjun, { 'x-howdi-space': S.A }) });
  assert.equal(r.status, 403); assert.equal(r.json.code, 'NOT_A_MEMBER');
});

test('F5 admin credentials are refused on member routes, and member or shared-token credentials on Admin routes', async () => {
  const m = await h.call('GET', '/api/v8/org/spaces', { headers: { 'x-howdi-admin-token': 'shared', ...L.asAdmin(['org_supervisor']) } });
  assert.equal(m.status, 401);
  const a1 = await h.call('GET', '/api/admin/v1/org/health/contract', { headers: L.asMember(L.U.lakshmi) });
  assert.equal(a1.status, 401); assert.equal(a1.json.code, 'ADMIN_SESSION_REQUIRED');
  const a2 = await h.call('GET', '/api/admin/v1/org/health/contract', { headers: { 'x-howdi-admin-token': 'the-shared-token' } });
  assert.equal(a2.status, 401); assert.equal(a2.json.code, 'ADMIN_SESSION_REQUIRED');
});

test('F6 no response anywhere contains internal ids', async () => {
  await h.call('GET', '/api/v8/org/spaces', { headers: L.asMember(L.U.shared) });
  await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': S.A }) });
  await h.call('GET', '/api/admin/v1/org/applications', { headers: L.asAdmin(['org_reviewer']) });
  await h.call('GET', `/api/admin/v1/org/tenants/${S.A}`, { headers: L.asAdmin(['org_auditor']) });
  await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(['org_auditor']) });
  const leaks = L.findLeaks(h.responses);
  assert.deepEqual(leaks, []);
  assert.ok(h.responses.length >= 5);
});

test('F7 an absent, revoked or malformed session is refused', async () => {
  for (const headers of [{}, { 'x-test-session': 'revoked' }, { 'x-test-session': '0' }, { 'x-test-session': '-5' }]) {
    const r = await h.call('GET', '/api/v8/org/spaces', { headers });
    assert.equal(r.status, 401);
  }
});
