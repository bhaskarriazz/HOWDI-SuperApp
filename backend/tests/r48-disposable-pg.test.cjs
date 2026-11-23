'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { fixtureTargets, verifyFixtureConnection, withDisposableTransaction } = require('./r48-disposable-pg.cjs');

const url = 'postgres://test_user:synthetic@127.0.0.1:54330/cw2_r48_review_preview';
const identity = { database: 'cw2_r48_review_preview', host: '127.0.0.1', port: 54330, login_role: 'test_user', effective_role: 'test_user', restricted: true };

test('the four PG fixture suites reject protected, preserved, remote and ambiguous destinations', () => {
  for (const candidate of [
    url.replace('cw2_r48_review_preview', 'howdi_b0_preview'),
    url.replace('cw2_r48_review_preview', 'cw2_q004_wave5_20261115_preview'),
    url.replace('cw2_r48_review_preview', 'cw2_q004_wave5_org_20261115_preview'),
    url.replace('127.0.0.1', '192.0.2.4'),
    url.replace('test_user:synthetic@', ''),
    `${url}?dbname=unverified`,
  ]) assert.throws(() => fixtureTargets(candidate));
  assert.throws(() => fixtureTargets(url, url.replace(':54330', ':55433')), /same database/);
  const [target] = fixtureTargets(url);
  assert.deepEqual([target.database, target.host, target.port], [identity.database, identity.host, identity.port]);
});

function fakeClient(found) {
  const calls = [];
  class Client {
    async connect() { calls.push('connect'); }
    async query(sql) {
      if (sql.includes('current_database()')) {
        calls.push('verify');
        return { rows: [found] };
      }
      calls.push(sql);
    }
    async end() { calls.push('end'); }
  }
  return { Client, calls };
}

test('an unexpected connected identity closes before starting a transaction or touching fixtures', async () => {
  const { Client, calls } = fakeClient({ ...identity, database: 'howdi_b0_preview' });
  await assert.rejects(withDisposableTransaction(Client, url, () => assert.fail('fixture started')), /does not match/);
  assert.deepEqual(calls, ['connect', 'verify', 'end']);
});

test('Shop Reviews verifies the connected role before accepting restricted runtime evidence', async () => {
  const [target] = fixtureTargets(url);
  const owner = { query: async () => ({ rows: [{ ...identity, restricted: false }] }) };
  await assert.rejects(verifyFixtureConnection(owner, target, { restricted: true }), /restricted fixture runtime role/);
  const runtime = { query: async () => ({ rows: [identity] }) };
  await verifyFixtureConnection(runtime, target, { restricted: true });
});

test('a failed fixture rolls back and closes its verified disposable connection', async () => {
  const { Client, calls } = fakeClient(identity);
  await assert.rejects(withDisposableTransaction(Client, url, async (client) => {
    await client.query('fixture work');
    throw new Error('synthetic failure');
  }), /synthetic failure/);
  assert.deepEqual(calls, ['connect', 'verify', 'BEGIN', 'fixture work', 'ROLLBACK', 'end']);
});
