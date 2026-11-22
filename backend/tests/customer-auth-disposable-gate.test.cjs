'use strict';

const assert = require('node:assert/strict');
const { customerAuthFixtureTarget } = require('./r48-disposable-pg.cjs');

const accepted = 'postgres://howdi_b0_runtime:fixture-only@127.0.0.1:55433/cw2_q004_r48_customer_auth_20261122_preview';
const target = customerAuthFixtureTarget(accepted);
assert.equal(target.database, 'cw2_q004_r48_customer_auth_20261122_preview');
assert.equal(target.host, '127.0.0.1');
assert.equal(target.port, 55433);
assert.equal(target.user, 'howdi_b0_runtime');

for (const blocked of [
  accepted.replace('cw2_q004_r48_customer_auth_20261122_preview', 'howdi_b0_preview'),
  accepted.replace('cw2_q004_r48_customer_auth_20261122_preview', 'cw2_q004_wave5_20261115_preview'),
  accepted.replace('cw2_q004_r48_customer_auth_20261122_preview', 'cw2_q004_wave5_org_20261115_preview'),
  accepted.replace('127.0.0.1:55433', 'example.com:55433'),
  accepted.replace('127.0.0.1:55433', '127.0.0.1:55434'),
  accepted.replace('howdi_b0_runtime', 'howdi_b0_dba'),
]) {
  assert.throws(() => customerAuthFixtureTarget(blocked), /exact approved loopback disposable database/);
}

console.log('customer-auth-disposable-gate: 7 guard scenarios passed');
