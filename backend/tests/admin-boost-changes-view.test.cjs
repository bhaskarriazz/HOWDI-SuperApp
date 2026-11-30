'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminServices } = require('../admin-services.cjs');

test('Admin Changes asked view returns only the changes_requested rows with their review reason', async () => {
  const queries = [];
  const row = {
    code: 'BST-42', name: 'Winter blankets', owner_label: 'Asha Creator', boost_type: 'Post',
    flags: ['Claims'], creative: { headline: 'Warm hand-woven blankets', sub: 'Made in Warangal' },
    status: 'changes_requested', submitted_at: '2026-11-30T10:00:00.000Z', decided_at: '2026-11-30T11:00:00.000Z',
    decided_by: 'staff:STF-12345678#abcdef12', decision_reason: 'Remove the unsupported guaranteed claim.',
  };
  const pool = { async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    queries.push({ text, values });
    if (text.includes('SELECT * FROM howdi_boost_requests WHERE status=ANY')) return { rows: [row] };
    if (text.includes('SELECT status, COUNT(*)::int n FROM howdi_boost_requests')) return { rows: [
      { status: 'pending', n: 0 }, { status: 'changes_requested', n: 1 },
    ] };
    if (text.includes("status='pending' AND cardinality(flags)>0")) return { rows: [{ n: 0 }] };
    throw new Error(`Unexpected query: ${text}`);
  } };
  const responses = [];
  const service = createAdminServices({
    pool,
    sendJSON: (_res, status, body) => responses.push({ status, body }),
    getBody: async () => ({}),
    audit: async () => {},
    actorOf: () => 'staff:STF-12345678#abcdef12',
    authz: {},
  });
  const handled = await service.handle({ method: 'GET', url: '/api/admin/boosts?view=changes' }, {}, '/api/admin/boosts', { auth_method: 'staff' });

  assert.equal(handled, true);
  assert.equal(responses[0].status, 200);
  assert.equal(responses[0].body.view, 'changes');
  assert.equal(responses[0].body.counts.changes, 1);
  assert.equal(responses[0].body.items.length, 1);
  assert.deepEqual(responses[0].body.items[0], {
    code: 'BST-42', name: 'Winter blankets', owner: 'Asha Creator', type: 'Post', flags: ['Claims'],
    creative: row.creative, status: 'changes_requested', submitted_at: row.submitted_at, decided_at: row.decided_at,
    decided_by: row.decided_by, reason: row.decision_reason, budget: '[PRICE TBD]',
  });
  assert.deepEqual(queries[0].values, [['changes_requested']]);
  assert.match(queries[0].text, /ORDER BY decided_at DESC NULLS LAST, submitted_at DESC LIMIT 200/);
});

test('Admin Changes asked view refuses shared sessions before querying data', async () => {
  let reads = 0;
  const service = createAdminServices({
    pool: { async query() { reads += 1; throw new Error('must not query'); } },
    sendJSON: () => {}, getBody: async () => ({}), audit: async () => {}, actorOf: () => 'shared', authz: {},
  });
  const handled = await service.handle({ method: 'GET', url: '/api/admin/boosts?view=changes' }, {}, '/api/admin/boosts', { auth_method: 'shared' });
  assert.equal(handled, false);
  assert.equal(reads, 0);
});
