'use strict';
// Commerce foundation (founder batch 24 Oct 2026, steps Q–S): payer ≠ beneficiary through the guardian relationship, entitlement
// states, item-level cancel / partial refund / batch transfer / replacement as RECORDS with no money movement; the order stays valid.
// Guardian scopes come from the organisation database (HOWDI_ORG_DATABASE_URL: when unset, buying for another person is refused).
const K = require('./lib.cjs');
const { check, pool } = K;
const { Client } = require('pg');
K.run('v8c 16 commerce foundation', async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const parent = await K.member('Priya Parent', 'priya_p'), child1 = await K.member('Child One', 'child_one'), child2 = await K.member('Child Two', 'child_two'), child3 = await K.member('Child Three', 'child_three'), stranger = await K.member('Some Stranger', 'stranger_s');
  // gate: closed outside preview is covered by 01; signed-out refused here
  check('signed out refused', (await K.api('GET', '/api/v8/commerce/orders', {})).status === 401);
  // guardian relationships for child1..3 (active, scope pay) seeded in the organisation database under admin scope; none for the stranger
  const ORG = process.env.HOWDI_ORG_DATABASE_URL || process.env.ORG_TEST_SUPERUSER_URL;
  let orgOk = false;
  if (ORG) {
    const c = new Client({ connectionString: ORG.replace(/\/\/[^@]+@/, '//postgres@') }); await c.connect();
    try {
      await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.seed', false)`);
      for (const [i, ch] of [child1, child2, child3].entries()) await c.query(`INSERT INTO howdi_org.howdi_guardian_relationships (public_code, guardian_user_id, learner_user_id, relation, status, proposed_by, verified_method, scopes, activated_at) VALUES ($1, $2, $3, 'mother', 'active', 'guardian', 'learner_accept', '["view","pay"]'::jsonb, now()) ON CONFLICT DO NOTHING`, [`GRL-TESTSEE${"ABC"[i]}`, parent.id, ch.id]);
      orgOk = true;
    } catch (e) { console.log('  (guardian seed skipped:', e.message.slice(0, 80) + ')'); } finally { await c.end(); }
  }
  // one order, three beneficiaries (payer = parent), one course each; child3's course is free
  const items = [{ kind: 'course', product_ref: 'course:A', title: 'Course A', beneficiary_handle: '@child_one', amount_minor: 150000 }, { kind: 'course', product_ref: 'course:B', title: 'Course B', beneficiary_handle: '@child_two', amount_minor: 120000 }, { kind: 'course', product_ref: 'course:C', title: 'Course C', beneficiary_handle: '@child_three', amount_minor: 0 }];
  let r = await K.api('POST', '/api/v8/commerce/orders', { token: parent.token, body: { items } });
  if (!orgOk) { check('without the organisation database, buying for another person is refused (NOT_GUARDIAN)', r.status === 403 && r.json.code === 'NOT_GUARDIAN', r.text.slice(0, 200)); return; }
  check('order with three beneficiaries created (payer ≠ learner)', r.status === 201 && r.json.items.length === 3 && r.json.total_minor === 270000 && r.json.items.every((i) => i.entitlement && i.beneficiary_handle), r.text.slice(0, 300));
  const ORDN = r.json.order; const byRef = Object.fromEntries(r.json.items.map((i) => [i.product_ref, i]));
  const strangerTry = await K.api('POST', '/api/v8/commerce/orders', { token: parent.token, body: { items: [{ kind: 'course', product_ref: 'course:X', title: 'Course X', beneficiary_handle: '@stranger_s', amount_minor: 100 }] } });
  check('a stranger as beneficiary is refused (no guardian relationship with pay scope)', strangerTry.json.code === 'NOT_GUARDIAN', strangerTry.text.slice(0, 200));
  check('an adjustment before confirmation is refused', (await K.api('POST', '/api/v8/commerce/adjustments', { token: parent.token, body: { order: ORDN, kind: 'cancel', reason_code: 'customer_request' } })).json.code === 'ORDER_NOT_CONFIRMED');
  r = await K.api('POST', `/api/v8/commerce/orders/${ORDN}/confirm`, { token: parent.token });
  check('confirm records the order; only the free item activates; priced ones wait (no money moves)', r.status === 200 && r.json.activated_free === 1 && r.json.pending_activation === 2 && r.json.money_movement === 'none', r.text.slice(0, 300));
  // each beneficiary sees only their own item; the payer sees all
  const c1 = await K.api('GET', `/api/v8/commerce/orders/${ORDN}`, { token: child1.token });
  check('child 1 sees only their own item, as beneficiary', c1.status === 200 && c1.json.you_are === 'beneficiary' && c1.json.items.length === 1 && c1.json.items[0].product_ref === 'course:A', c1.text.slice(0, 200));
  check('a stranger cannot see the order', (await K.api('GET', `/api/v8/commerce/orders/${ORDN}`, { token: stranger.token })).status === 404);
  const pv = await K.api('GET', `/api/v8/commerce/orders/${ORDN}`, { token: parent.token }); check('the payer sees all three', pv.json.you_are === 'payer' && pv.json.items.length === 3);
  const e3 = await K.api('GET', '/api/v8/commerce/entitlements', { token: child3.token });
  check('child 3 holds an active (free) entitlement; the course is an entitlement record, not a field on the profile', e3.json.entitlements.length === 1 && e3.json.entitlements[0].state === 'active' && e3.json.entitlements[0].activation_basis === 'free' && e3.json.entitlements[0].you_are === 'beneficiary');
  // Child 1 continues. Child 2 cancels with a refund request. Child 3 moves to another batch. The order stays valid.
  // a priced item that was never activated (no recorded payment) cannot be "refunded": it is cancelled, and the settlement step is named
  const badRefund = await K.api('POST', '/api/v8/commerce/adjustments', { token: parent.token, body: { order: ORDN, item: byRef['course:B'].item, kind: 'refund_full', reason_code: 'schedule_change' } });
  check('a refund on a never-activated entitlement is refused (refund presumes a recorded payment)', badRefund.json.code === 'ILLEGAL_ENTITLEMENT_TRANSITION', badRefund.text.slice(0, 160));
  r = await K.api('POST', '/api/v8/commerce/adjustments', { token: parent.token, body: { order: ORDN, item: byRef['course:B'].item, kind: 'cancel', reason_code: 'schedule_change' } });
  check('child 2: cancellation RECORDED (money_movement none; settlement step named and gated), entitlement cancelled', r.status === 201 && r.json.money_movement === 'none' && /finance\.refund\.initiate/.test(r.json.settlement_step) && r.json.results[0].state === 'cancelled', r.text.slice(0, 300));
  // a partial refund on an ACTIVE (free, activated) entitlement is recorded as a state, not as money
  const pr = await K.api('POST', '/api/v8/commerce/adjustments', { token: parent.token, body: { order: ORDN, item: byRef['course:C'].item, kind: 'refund_partial', amount_minor: 1, reason_code: 'other' } });
  check('partial refund on an active entitlement -> partially_refunded, no money moved', pr.status === 201 && pr.json.results[0].state === 'partially_refunded' && pr.json.money_movement === 'none', pr.text.slice(0, 200));
  r = await K.api('POST', '/api/v8/commerce/adjustments', { token: parent.token, body: { order: ORDN, item: byRef['course:C'].item, kind: 'transfer_batch', reason_code: 'customer_request', to_ref: 'course:C/batch:evening' } });
  check('child 3: batch transfer ends the old entitlement as transferred and starts a new active one', r.status === 201 && r.json.results[0].state === 'active' && r.json.results[0].from && r.json.results[0].to && r.json.settlement_step === null, r.text.slice(0, 300));
  const after = await K.api('GET', `/api/v8/commerce/orders/${ORDN}`, { token: parent.token });
  const st = Object.fromEntries(after.json.items.map((i) => [i.product_ref, i.entitlement_state]));
  check('the order stays valid: A pending, B cancelled, C active on the new batch', after.json.state === 'confirmed' && st['course:A'] === 'pending_activation' && st['course:B'] === 'cancelled' && st['course:C'] === 'active', JSON.stringify(st));
  const e3b = await K.api('GET', '/api/v8/commerce/entitlements', { token: child3.token });
  check('child 3 now holds exactly one current entitlement, on the new batch', e3b.json.entitlements.length === 1 && e3b.json.entitlements[0].product_ref === 'course:C/batch:evening' && e3b.json.entitlements[0].activation_basis === 'transfer');
  check('a cancelled entitlement cannot be adjusted again (illegal transition)', (await K.api('POST', '/api/v8/commerce/adjustments', { token: parent.token, body: { order: ORDN, item: byRef['course:B'].item, kind: 'cancel', reason_code: 'other' } })).json.code === 'ILLEGAL_ENTITLEMENT_TRANSITION');
  check('only the payer adjusts an order', (await K.api('POST', '/api/v8/commerce/adjustments', { token: child1.token, body: { order: ORDN, kind: 'cancel', reason_code: 'customer_request' } })).status === 404);
  const adj = await K.api('GET', `/api/v8/commerce/adjustments?order=${ORDN}`, { token: parent.token });
  check('adjustments are listed as records with money_movement none', adj.json.adjustments.length === 3 && adj.json.adjustments.every((a) => a.money_movement === 'none' && a.state === 'applied'), String(adj.json.adjustments.length));
  const ev = (await pool.query(`SELECT count(*)::int n FROM commerce_entitlement_events`)).rows[0].n;
  let imm = false; try { await pool.query(`DELETE FROM commerce_entitlement_events`); } catch { imm = true; }
  check('entitlement events are append-only and present', ev >= 6 && imm, String(ev));
  const noMoney = !(await K.tableExists('commerce_payments')) && !(await K.tableExists('commerce_ledger'));
  check('no money table was created by the foundation', noMoney);
  const leak = [parent, child1, child2, child3].some((u) => JSON.stringify(after.json).includes(String(u.id)) || JSON.stringify(e3b.json).includes(String(u.id)));
  check('no internal user ids in responses', !leak);
});
