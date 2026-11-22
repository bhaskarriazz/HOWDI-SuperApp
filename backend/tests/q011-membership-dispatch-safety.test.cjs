'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createQ004PrivateContracts } = require('../q004-private-contracts.cjs');

function makeContracts() {
  const calls = [];
  let bodyReads = 0;
  const pool = { async query(sql, params) {
    calls.push({ sql, params });
    if (/SELECT s\.status,s\.started_at/.test(sql)) return { rows: [{ status: 'ACTIVE', started_at: '2026-11-01', ends_at: null, auto_renew: false, cancelled_at: null, created_at: '2026-11-01', updated_at: '2026-11-01', plan_code: 'HOWDI_MEMBER', plan_name: 'HOWDI Member', billing_cycle: 'MONTHLY', benefits: ['Member benefit'] }] };
    if (/SELECT h\.plan_code,h\.billing_cycle,h\.action,h\.created_at/.test(sql)) return { rows: [{ plan_code: 'HOWDI_MEMBER', billing_cycle: 'MONTHLY', action: 'IMPORTED_TEST', created_at: '2026-11-01' }] };
    throw new Error(`Unexpected membership query: ${sql}`);
  } };
  const contract = createQ004PrivateContracts({
    pool,
    requireSelf: async () => 71,
    getBody: async () => { bodyReads++; throw new Error('Disabled membership routes must not parse a write body.'); },
    sendJSON: (res, status, body) => { res.status = status; res.body = body; },
  });
  const call = async (method, route) => {
    const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
    const handled = await contract.handle({ method, url: route }, res, new URL(route, 'http://howdi.test'));
    return { handled, res };
  };
  return { calls, call, bodyReads: () => bodyReads };
}

test('self subscription history excludes internal database identifiers and stored price fields', async () => {
  const h = makeContracts();
  const { res } = await h.call('GET', '/api/subscription/user/me');
  assert.equal(res.status, 200);
  assert.equal(res.body.subscription.plan_code, 'HOWDI_MEMBER');
  assert.equal(res.body.history[0].action, 'IMPORTED_TEST');
  for (const obj of [res.body.subscription, res.body.history[0]]) {
    assert.ok(!('id' in obj));
    assert.ok(!('user_id' in obj));
    assert.ok(!('price' in obj));
    assert.ok(!('amount' in obj));
  }
  assert.ok(h.calls.every(({ sql }) => !/SELECT\s+(?:s\.)?id|user_id\s*,|\.price|\.amount/i.test(sql)));
});

test('legacy and canonical subscription write paths fail closed before body parsing or SQL', async () => {
  const h = makeContracts();
  for (const [method, route] of [
    ['PUT', '/api/subscription/user/me'],
    ['POST', '/api/memberships/subscribe'],
    ['POST', '/api/membership/subscribe'],
    ['POST', '/api/subscription/subscribe'],
  ]) {
    const { handled, res } = await h.call(method, route);
    assert.equal(handled, true);
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'MONEY_DISABLED');
  }
  assert.equal(h.bodyReads(), 0);
  assert.equal(h.calls.length, 0);
});

test('server dispatch sends legacy subscription routes through the canonical contract before old handlers', () => {
  const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  const gate = source.indexOf('if (/^\\/api\\/(?:memberships|membership|subscription)(?:\\/|$)/.test(url.pathname))');
  const legacy = source.indexOf('pathname==="/api/subscription/user/me"');
  assert.ok(gate >= 0 && legacy > gate, 'canonical membership dispatch must precede legacy route handlers');
  assert.match(source.slice(gate, source.indexOf('HOWDI_Q004_PRIVATE_CONTRACTS === "1"', gate)), /createQ004PrivateContracts/);
});
