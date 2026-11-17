'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { environmentAllowed, databaseAllowed } = require('../phase3-preview-gate.cjs');
const { createSandboxCheckout, normalizeOrder } = require('../sandbox-checkout.cjs');
const { createMoveMaps, coordinate, validateEndpoints, normalizeRoute } = require('../move-maps.cjs');
const financial = require('../security-sr02.cjs');
const gate = { NODE_ENV: 'test', MONEY_DISABLED: 'true', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_SANDBOX_CHECKOUT: '1', HOWDI_MOVE_MAPS: '1' };
const body = { synthetic_preview: true, payment_method: 'test_wallet', test_outcome: 'success', items: [{ sku: 'TEST-TOTE', quantity: 1 }] };
const from = [80.15,17.24], to = [80.17,17.26];
const route = () => ({ code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: [from,to] }, distance: 3500, duration: 600, legs: [{ steps: [{ name: 'Test Road', distance: 3500, duration: 600, maneuver: { type: 'depart', location: from } }, { distance: 0, duration: 0, maneuver: { type: 'arrive', location: to } }] }] }] });

test('preview requires every flag, an explicit non-production mode and a HOWDI preview database', () => {
  assert.equal(environmentAllowed(gate, 'HOWDI_SANDBOX_CHECKOUT'), true);
  for (const patch of [{ NODE_ENV:'production' }, { NODE_ENV:undefined }, { MONEY_DISABLED:'false' }, { HOWDI_PREVIEW_SANDBOX:'0' }, { HOWDI_SANDBOX_CHECKOUT:'0' }]) assert.equal(environmentAllowed({ ...gate, ...patch }, 'HOWDI_SANDBOX_CHECKOUT'), false);
  for (const name of ['postgres','howdi_prod','howdi_preview','external_preview','howdi_x_preview;DROP']) assert.equal(databaseAllowed(name), false);
  assert.equal(databaseAllowed('howdi_cw2_phase3_preview'), true);
});
test('both optional services are inert by default, including no schema/database reads', async () => {
  const pool = { query: () => { throw Error('must not query'); } };
  for (const make of [createSandboxCheckout,createMoveMaps]) assert.equal(await make({ pool, env:{} }).initialize(), false);
});
test('sandbox normalizes server-priced items and ignores client amounts and owner fields', () => {
  const payload = normalizeOrder({ ...body, user_id:999, total_paise:1, balance:999999, items:[{ sku:'TEST-TOTE', quantity:2, unit_paise:1 }] });
  assert.equal(payload.total_paise,90000); assert.equal(payload.items[0].unit_paise,45000);
  assert.equal(payload.user_id,undefined); assert.equal(payload.balance,undefined);
});
test('sandbox rejects real products, real payment methods, missing confirmation and invalid quantities', () => {
  for (const patch of [{ synthetic_preview:false }, { payment_method:'upi' }, { test_outcome:'paid' }, { items:[] }, { items:[{sku:'REAL-PRODUCT',quantity:1}] }, { items:[{sku:'TEST-TOTE',quantity:'1'}] }, { items:[{sku:'TEST-TOTE',quantity:0}] }, { items:[{sku:'TEST-TOTE',quantity:11}] }, { items:[{sku:'TEST-TOTE',quantity:1},{sku:'TEST-TOTE',quantity:1}] }]) assert.throws(() => normalizeOrder({ ...body, ...patch }), e => e.status===400);
});
test('only the exact synthetic order POST is exempt from the financial hold', () => {
  assert.equal(financial.financialWriteDecision('POST','/api/v8/sandbox/checkout/orders'),null);
  for (const p of ['/api/v8/sandbox/checkout/orders/SCX-abc','/api/v8/sandbox/checkout/refund','/api/v8/sandbox/checkout/orders/activate','/api/v8/sandbox/checkout']) assert.equal(financial.financialWriteDecision('POST',p)?.body.code,'MONEY_WRITES_HELD');
  assert.equal(financial.financialWriteDecision('DELETE','/api/v8/sandbox/checkout/orders')?.body.code,'MONEY_WRITES_HELD');
});
test('routing requires explicit endpoint-sharing consent and finite bounded coordinates', () => {
  assert.deepEqual(validateEndpoints({from,to,share_coordinates:true}),[from,to]);
  for (const p of [[NaN,17],['80',17],[80,90],[Infinity,0],null,[1],[1,2,3]]) assert.equal(coordinate(p),false);
  for (const b of [{from,to}, {from,to:from,share_coordinates:true}, {from,to:[0,0],share_coordinates:true}]) assert.throws(() => validateEndpoints(b),e=>e.status===400);
});
test('routing filters provider payloads to geometry and safe turn directions', () => {
  const raw=route(); raw.private_account='not returned'; raw.routes[0].legs[0].steps[0].user_id=999;
  const normalized=normalizeRoute(raw,from,to);
  assert.equal(normalized.planned_route,true); assert.equal(normalized.live_gps,false);
  assert.equal(normalized.steps.length,2); assert.equal(normalized.steps[0].name,'Test Road');
  assert.doesNotMatch(JSON.stringify(normalized),/user_id|private_account/);
});
test('no-route, bad geometry, mismatched endpoints and unusable directions fail closed', () => {
  for (const mutate of [r=>r.code='NoRoute',r=>r.routes[0].geometry.coordinates=[[0,0],[1,1]],r=>r.routes[0].geometry.coordinates.push([80,100]),r=>r.routes[0].distance=-1,r=>r.routes[0].duration=Infinity,r=>r.routes[0].legs=[],r=>r.routes[0].legs[0].steps[0].maneuver.location=null]) {
    const raw=route(); mutate(raw); assert.throws(()=>normalizeRoute(raw,from,to),e=>e.code==='ROUTE_UNAVAILABLE');
  }
});
