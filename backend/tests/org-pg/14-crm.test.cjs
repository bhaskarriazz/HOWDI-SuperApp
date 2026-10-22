'use strict';
// CRM (migration 0010): sellers see only their leads, strict stage and quote transitions, append-only history, orders, isolation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const T = require('../../org/org-tenants.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(5); S = await L.seed(pool); const db = createOrgDb(pool); const cx = await T.resolveSpace(db, L.U.lakshmi, S.A); await T.addMembership(db, cx, { userId: L.U.outsider, role: 'sales' }); await T.setMembershipStatus(db, cx, { userId: L.U.outsider, role: 'sales', to: 'active' }); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, { 'x-howdi-space': sp }) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, { 'x-howdi-space': sp }), body });
const C = '/api/v8/org/crm', own = L.U.lakshmi, sell = L.U.outsider;

test('C1 leads: create, import, assign; catalog role is refused', async () => {
  assert.equal((await post(C + '/leads', L.U.ravi_catalog, S.A, { name: 'X' })).status, 403);
  const a = await post(C + '/leads', own, S.A, { name: 'Ramesh Traders', phone: '98765 43210', source: 'referral' }); assert.equal(a.status, 201);
  const b = await post(C + '/leads', own, S.A, { name: 'Other Co' });
  assert.equal((await post(C + '/leads', own, S.A, { name: 'Bad', phone: 'abc' })).status, 400);
  const imp = await post(C + '/leads/import', own, S.A, { rows: [{ name: 'A1', phone: '9000000001' }, { name: '', phone: '1' }, { name: 'A3' }] });
  assert.deepEqual([imp.json.item.added, imp.json.item.skipped.length], [2, 1]);
  assert.equal((await post(C + '/leads/assign', own, S.A, { number: a.json.item.code, handle: 'outsider' })).status, 201);
  assert.equal((await post(C + '/leads/assign', own, S.A, { number: a.json.item.code, handle: 'former' })).status, 409, 'ended member');
  S.leadA = a.json.item.code; S.leadB = b.json.item.code;
});
test('C2 a seller sees and edits only assigned leads; others look nonexistent', async () => {
  const mine = (await get(C + '/leads', sell, S.A)).json.rows; assert.deepEqual(mine.map((l) => l.code), [S.leadA]); assert.equal(mine[0].assigned_handle, '@outsider');
  assert.equal((await get(C + `/lead?number=${S.leadB}`, sell, S.A)).status, 404);
  assert.equal((await post(C + '/leads/stage', sell, S.A, { number: S.leadB, stage: 'contacted' })).status, 404);
  assert.equal((await get(C + '/customers', sell, S.A)).status, 403, 'sellers do not see the customer book');
  assert.equal((await get(C + '/report', sell, S.A)).status, 403);
  assert.equal((await get(C + '/leads', own, S.B)).status, 403);
});
test('C3 stages, activities, follow-ups, history', async () => {
  assert.equal((await post(C + '/leads/stage', sell, S.A, { number: S.leadA, stage: 'won' })).status, 409);
  assert.equal((await post(C + '/leads/stage', sell, S.A, { number: S.leadA, stage: 'contacted' })).status, 201);
  assert.equal((await post(C + '/leads/activity', sell, S.A, { number: S.leadA, kind: 'call', summary: 'Called, wants prices' })).status, 201);
  assert.equal((await post(C + '/leads/activity', sell, S.A, { number: S.leadA, kind: 'call', summary: 'later', on: '2999-01-01' })).status, 400);
  const f = await post(C + '/followups', sell, S.A, { number: S.leadA, due_on: '2999-01-01', kind: 'visit', note: 'shop visit' }); assert.equal(f.status, 201);
  assert.equal((await post(C + '/followups', sell, S.A, { number: S.leadA, due_on: '2000-01-01' })).status, 400);
  assert.equal((await get(C + '/followups', sell, S.A)).json.rows.length, 1);
  assert.equal((await post(C + '/followups/close', sell, S.A, { code: f.json.item.code, summary: 'visited' })).status, 201);
  assert.equal((await post(C + '/followups/close', sell, S.A, { code: f.json.item.code })).status, 404);
  const d = (await get(C + `/lead?number=${S.leadA}`, sell, S.A)).json.item; assert.ok(d.activities.length >= 4 && d.activities.some((x) => x.kind === 'visit'));
  await assert.rejects(() => pool.query('UPDATE howdi_org.howdi_org_crm_activities SET summary = $1', ['x']));
});
test('C4 quotation -> accepted -> sales order; lead won; no payment', async () => {
  await post('/api/v8/org/store/items', own, S.A, { sku: 'WIDGET', name: 'Widget', price_paise: 2500 });
  await post(C + '/leads/stage', sell, S.A, { number: S.leadA, stage: 'qualified' }); await post(C + '/leads/stage', sell, S.A, { number: S.leadA, stage: 'proposal' });
  assert.equal((await post(C + '/quotes', sell, S.A, { number: S.leadA, lines: [{ sku: 'NOPE', qty: 1 }] })).status, 404);
  const q = await post(C + '/quotes', sell, S.A, { number: S.leadA, lines: [{ sku: 'widget', qty: 4 }] }); assert.equal(q.status, 201); assert.equal(q.json.item.total_paise, 10000);
  const qc = q.json.item.code;
  assert.equal((await post(C + '/orders', own, S.A, { code: qc })).status, 409, 'not accepted');
  assert.equal((await post(C + '/quotes/status', sell, S.A, { code: qc, status: 'accepted' })).status, 409, 'must be sent first');
  await post(C + '/quotes/status', sell, S.A, { code: qc, status: 'sent' }); await post(C + '/quotes/status', sell, S.A, { code: qc, status: 'accepted' });
  assert.equal((await post(C + '/orders', sell, S.A, { code: qc })).status, 403, 'sellers cannot confirm');
  assert.equal((await post(C + '/orders', own, S.A, { code: qc })).status, 201);
  assert.equal((await post(C + '/orders', own, S.A, { code: qc })).status, 409, 'once only');
  assert.equal((await get(C + `/lead?number=${S.leadA}`, sell, S.A)).json.item.stage, 'won');
  const r = (await get(C + '/report', own, S.A)).json.item; assert.equal(r.orders.n, 1); assert.equal(r.orders.total_paise, 10000); assert.ok(r.stages.some((s) => s.stage === 'won'));
  const cv = await post(C + '/leads/convert', own, S.A, { number: S.leadA }); assert.equal(cv.status, 201);
  assert.equal((await post(C + '/leads/convert', own, S.A, { number: S.leadA })).status, 409);
  assert.equal((await post(C + '/customers', own, S.A, { name: 'Dup', phone: '98765 43210' })).status, 409);
  const a = await get('/api/v8/org/audit?limit=60', own, S.A); assert.ok(a.json.events.some((e) => e.action === 'crm.order_confirmed') && a.json.chain.ok);
});
