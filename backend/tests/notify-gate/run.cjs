// Pure test of notify-gate.cjs with a fake pool. Run: node backend/tests/notify-gate/run.cjs
const assert = require('node:assert/strict'); const { createNotifyGate } = require('../../notify-gate.cjs');
(async () => {
  const v8 = []; const centre = []; const notify = async (...a) => { v8.push(a); };
  const prefs = { 1: { orders_enabled: false, account_enabled: true }, 2: { orders_enabled: true, account_enabled: false } };
  const pool = { query: async (sql, args) => {
    if (/user_notification_preferences/.test(sql)) { if (args[0] === 9) throw new Error('relation does not exist'); const p = prefs[args[0]]; const col = /orders_enabled/.test(sql) ? 'orders_enabled' : 'account_enabled'; return { rows: p ? [{ on_: p[col] }] : [] }; }
    if (/^SELECT 1 FROM user_notifications/.test(sql)) return { rows: centre.some((c) => c[0] === args[0] && c[1] === args[1] && c[3] === args[2]) ? [{}] : [] };
    if (/^INSERT INTO user_notifications/.test(sql)) { centre.push(args); return { rows: [] }; } throw new Error('unexpected ' + sql); } };
  const g = createNotifyGate({ pool, notify });
  assert.equal(await g(1, 'GROCERY_ORDER', 't', null, '/r', null), false, 'orders switched off'); assert.equal(centre.length, 0);
  assert.equal(await g(1, 'EVENT_INVITE', 'inv', null, '/r', null), true, 'account updates still on'); assert.equal(centre.length, 1);
  assert.equal(centre[0][1], 'account'); assert.equal(centre[0][2], '📅');
  assert.equal(await g(2, 'LEARN_DOUBT', 't', null, '/r', null), false, 'account switched off');
  assert.equal(await g(2, 'GROCERY_ORDER', 'o1', null, '/r', null), true); assert.equal(centre[1][1], 'orders');
  await g(2, 'GROCERY_ORDER', 'o1', null, '/r', null); assert.equal(centre.length, 2, 'an unread notice with the same title is not repeated');
  assert.equal(await g(5, 'ORG_JOIN', 'j', null, '/r', null), true, 'no row = on');
  assert.equal(await g(9, 'ORG_JOIN', 'j2', null, '/r', null), true, 'preferences table unavailable = on');
  assert.equal(await g(0, 'ORG_JOIN', 't', null, '/r', null), false, 'no recipient');
  const bad = createNotifyGate({ pool, notify: async () => { throw new Error('no v8 table'); } }); assert.equal(await bad(5, 'ORG_JOIN', 'j3', null, '/r', null), true, 'works without the V8 table');
  console.log('notify-gate: 12 passed, 0 failed');
})().catch((e) => { console.error(e); process.exit(1); });
