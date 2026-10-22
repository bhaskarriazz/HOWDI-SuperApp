'use strict';
// Organisation screens: GET /api/v8/org/roles and /api/v8/org/audit (read-only; Space-scoped; no ids; capability-gated).
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(5); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (path, who, space) => h.call('GET', path, { headers: L.asMember(who, space ? { 'x-howdi-space': space } : {}) });

test('R1 roles: an owner sees the store roles and their capabilities, no ids', async () => {
  const r = await get('/api/v8/org/roles', L.U.lakshmi, S.A);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.roles.map((x) => x.code), ['owner', 'manager', 'catalog', 'packing', 'delivery']);
  assert.ok(r.json.roles.find((x) => x.code === 'owner').capabilities.includes('audit.view'));
  assert.ok(r.json.you.includes('owner'));
  assert.ok(!/"id"|user_id|tenant/i.test(JSON.stringify(r.json)));
});
test('R2 roles: needs a Space, membership, and members.view', async () => {
  assert.equal((await get('/api/v8/org/roles', L.U.lakshmi)).status, 400);
  assert.equal((await get('/api/v8/org/roles', L.U.lakshmi, S.B)).status, 403);
  assert.equal((await get('/api/v8/org/roles', L.U.outsider, S.A)).status, 403);
  assert.equal((await h.call('GET', '/api/v8/org/roles', {})).status, 401);
});
test('A1 audit: the owner reads newest-first activity with handles, verified chain, no ids or detail', async () => {
  const r = await get('/api/v8/org/audit', L.U.lakshmi, S.A);
  assert.equal(r.status, 200);
  assert.equal(r.json.chain.ok, true);
  assert.ok(r.json.events.length > 0);
  const seqs = r.json.events.map((e) => Number(e.seq));
  assert.deepEqual(seqs, [...seqs].sort((a, b) => b - a));
  const raw = JSON.stringify(r.json);
  assert.ok(!/"(user_id|subject_user_id|tenant_id|detail)"/.test(raw));
  assert.ok(!/\b(1001|1002|1003|1006)\b/.test(raw), 'no numeric account ids');
});
test('A2 audit: paging with before and limit', async () => {
  const a = await get('/api/v8/org/audit?limit=1', L.U.lakshmi, S.A);
  assert.equal(a.json.events.length, 1);
  if (a.json.more) { const b = await get('/api/v8/org/audit?limit=1&before=' + a.json.events[0].seq, L.U.lakshmi, S.A); assert.ok(Number(b.json.events[0].seq) < Number(a.json.events[0].seq)); }
});
test('A3 audit: refused without audit.view, for other organisations and signed out', async () => {
  const mgr = await get('/api/v8/org/audit', L.U.ravi_catalog, S.A);
  assert.equal(mgr.status, 403);
  assert.equal((await get('/api/v8/org/audit', L.U.lakshmi, S.B)).status, 403);
  assert.equal((await get('/api/v8/org/audit', L.U.outsider, S.A)).status, 403);
  assert.equal((await h.call('GET', '/api/v8/org/audit', {})).status, 401);
  assert.equal((await h.call('POST', '/api/v8/org/audit', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': S.A }) })).status, 405);
});
