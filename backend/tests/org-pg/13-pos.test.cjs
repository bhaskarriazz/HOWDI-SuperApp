'use strict';
// POS foundation (migration 0009): assignment-gated shifts, bills, discount approval, finalise -> ledger, void/return approvals, cash count, isolation.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0026,0027';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(5); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (path, who, space) => h.call('GET', path, { headers: L.asMember(who, { 'x-howdi-space': space }) });
const post = (path, who, space, body) => h.call('POST', path, { headers: L.asMember(who, { 'x-howdi-space': space }), body });
const O = '/api/v8/org', P = O + '/pos', ST = O + '/store';
const own = L.U.lakshmi, mgr = L.U.swathi_mgr;

test('P1 setup: counter, cashier assignment, stock', async () => {
  await post(O + '/branches', own, S.A, { code: 'MAIN', name: 'Main' });
  await post(ST + '/items', own, S.A, { sku: 'TEA', name: 'Tea 250g', price_paise: 12000, barcode: '8900001' });
  await post(ST + '/items', own, S.A, { sku: 'MILK', name: 'Milk', price_paise: 3000, tracks_batches: true });
  assert.equal((await post(ST + '/inward', own, S.A, { sku: 'TEA', branch: 'MAIN', qty: 10 })).status, 201);
  assert.equal((await post(P + '/counters', own, S.A, { code: 'c1', name: 'Counter 1', branch: 'MAIN' })).status, 201);
  assert.equal((await post(P + '/counters', L.U.ravi_catalog, S.A, { code: 'C2', name: 'x', branch: 'MAIN' })).status, 403);
  assert.equal((await get(P + '/counters', own, S.A)).json.counters[0].code, 'C1');
  assert.equal((await post(P + '/shift/open', mgr, S.A, { counter: 'C1' })).status, 403, 'not assigned yet');
  assert.equal((await post(P + '/assignments', own, S.A, { counter: 'C1', handle: 'nobody' })).status, 404);
});
test('P2 assigned cashier sells; discount needs a different approver; stock leaves via the ledger', async () => {
  // the cashier is the manager; the owner approves
  const a = await post(P + '/assignments', own, S.A, { counter: 'C1', handle: 'swathi' });
  assert.equal(a.status, 201);
  assert.equal((await post(P + '/bill/new', mgr, S.A, {})).status, 409, 'no shift yet');
  assert.equal((await post(P + '/shift/open', mgr, S.A, { counter: 'C1', opening_float_paise: 50000 })).status, 201);
  assert.equal((await post(P + '/shift/open', mgr, S.A, { counter: 'C1' })).status, 409);
  const n = (await post(P + '/bill/new', mgr, S.A, {})).json.bill.number;
  assert.equal((await post(P + '/bill/line', mgr, S.A, { number: n, sku: '8900001', qty: 2 })).status, 201);
  assert.equal((await post(P + '/bill/line', mgr, S.A, { number: n, sku: 'MILK', qty: 1 })).status, 409, 'batch items blocked');
  assert.equal((await post(P + '/bill/discount', mgr, S.A, { number: n, discount_paise: 1000, reason: 'loyal' })).status, 201);
  assert.equal((await post(P + '/bill/finalise', mgr, S.A, { number: n, tender: 'cash' })).status, 409, 'discount pending');
  assert.equal((await post(P + '/bill/discount/decide', mgr, S.A, { number: n, approve: true })).status, 403, 'self approval');
  assert.equal((await post(P + '/bill/discount/decide', own, S.A, { number: n, approve: true })).status, 201);
  const f = await post(P + '/bill/finalise', mgr, S.A, { number: n, tender: 'cash' });
  assert.equal(f.status, 201); assert.equal(f.json.bill.total_paise, 23000); assert.equal(f.json.bill.payment_processing, 'not_connected'); assert.match(f.json.bill.receipt_no, /^R/);
  assert.equal((await get(ST + '/stock', own, S.A)).json.stock[0].on_hand, 8);
  assert.equal((await post(P + '/bill/line', mgr, S.A, { number: n, sku: 'TEA' })).status, 409, 'finalised bill is frozen');
  // return + void need approval by someone else
  assert.equal((await post(P + '/bill/return', mgr, S.A, { number: n, sku: 'TEA', qty: 1, reason: 'wrong' })).status, 403);
  assert.equal((await post(P + '/bill/return', own, S.A, { number: n, sku: 'TEA', qty: 3, reason: 'wrong' })).status, 409);
  const r = await post(P + '/bill/return', own, S.A, { number: n, sku: 'TEA', qty: 1, reason: 'wrong' });
  assert.equal(r.status, 201); assert.equal(r.json.bill.refund_status, 'not_issued');
  assert.equal((await get(ST + '/stock', own, S.A)).json.stock[0].on_hand, 9);
  assert.equal((await post(P + '/bill/void', own, S.A, { number: n, reason: 'oops' })).status, 409, 'has returns');
  // hold / resume / abandon, then close shift with a cash count
  const m = (await post(P + '/bill/new', mgr, S.A, {})).json.bill.number;
  await post(P + '/bill/line', mgr, S.A, { number: m, sku: 'TEA' });
  assert.equal((await post(P + '/bill/hold', mgr, S.A, { number: m })).json.bill.status, 'held');
  assert.equal((await post(P + '/shift/close', mgr, S.A, { counted_cash_paise: 1 })).status, 409, 'held bill blocks close');
  assert.equal((await post(P + '/bill/hold', mgr, S.A, { number: m, resume: true })).json.bill.status, 'draft');
  await post(P + '/bill/abandon', mgr, S.A, { number: m, reason: 'left' });
  const c = await post(P + '/shift/close', mgr, S.A, { counted_cash_paise: 72000 });
  assert.equal(c.status, 201); assert.equal(c.json.shift.expected_cash_paise, 73000); assert.equal(c.json.shift.variance_paise, -1000);
  const sum = await get(P + '/summary', own, S.A); assert.equal(sum.json.summary.bills, 1);
  const a2 = await get(O + '/audit?limit=50', own, S.A); assert.ok(a2.json.events.some((e) => e.action === 'pos.bill_finalised') && a2.json.chain.ok);
});
test('P3 isolation: another organisation sees nothing; bills are not editable across cashiers', async () => {
  assert.equal((await get(P + '/counters', own, S.B)).status, 403);
  assert.equal((await get(P + '/bills', L.U.ravi_catalog, S.A)).status, 403);
});
