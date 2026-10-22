// Pure test of notify-gate.cjs: preferences are honoured per category; a missing row or an unavailable table means "on". Run: node backend/tests/notify-gate/run.cjs
const assert = require('node:assert/strict'); const { createNotifyGate } = require('../../notify-gate.cjs');
(async () => {
  const sent = []; const notify = async (...a) => { sent.push(a); };
  const prefs = { 1: { orders_enabled: false, account_enabled: true }, 2: { orders_enabled: true, account_enabled: false } };
  const pool = { query: async (sql, [uid]) => { if (uid === 9) throw new Error('relation does not exist'); const p = prefs[uid]; const col = /orders_enabled/.test(sql) ? 'orders_enabled' : 'account_enabled'; return { rows: p ? [{ on_: p[col] }] : [] }; } };
  const g = createNotifyGate({ pool, notify });
  assert.equal(await g(1, 'GROCERY_ORDER', 't', null, '/r', null), false, 'orders switched off');
  assert.equal(await g(1, 'EVENT_INVITE', 't', null, '/r', null), true, 'account updates still on');
  assert.equal(await g(2, 'LEARN_DOUBT', 't', null, '/r', null), false, 'account switched off');
  assert.equal(await g(2, 'GROCERY_ORDER', 't', null, '/r', null), true);
  assert.equal(await g(5, 'ORG_JOIN', 't', null, '/r', null), true, 'no row = on');
  assert.equal(await g(9, 'ORG_JOIN', 't', null, '/r', null), true, 'table unavailable = default on');
  assert.equal(await g(0, 'ORG_JOIN', 't', null, '/r', null), false, 'no recipient');
  assert.equal(sent.length, 4); console.log('notify-gate: 7 passed, 0 failed');
})().catch((e) => { console.error(e); process.exit(1); });
