'use strict';
// SR-03 policy unit tests (hermetic).
const test = require('node:test');
const assert = require('node:assert/strict');
const sr03 = require('../security-sr03.cjs');
const req = (peer, xff) => ({ socket: { remoteAddress: peer }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });

test('free means every price is exactly zero; anything else is paid (fail closed)', () => {
  assert.equal(sr03.isFreePrice(0), true);
  assert.equal(sr03.isFreePrice('0.00'), true);
  assert.equal(sr03.isFreePrice(0, '0'), true);
  for (const p of [199, '99.00', 0.01, -1, null, undefined, '', ' ', 'abc', NaN, Infinity, false, []]) assert.equal(sr03.isFreePrice(p), false, String(p));
  assert.equal(sr03.isFreePrice(0, 499), false);
  assert.equal(sr03.isFreePrice(), false);
});

test('no trusted proxies (missing configuration): forwarding headers are ignored', () => {
  const t = sr03.parseTrustedProxies('');
  assert.equal(sr03.clientAddress(req('10.1.2.3', '198.51.100.9'), t), '10.1.2.3');
  assert.equal(sr03.clientAddress(req('::ffff:127.0.0.1', '1.2.3.4'), t), '127.0.0.1');
  assert.equal(sr03.clientAddress(req(undefined, '1.2.3.4'), t), 'unknown');
});

test('forged header from an untrusted peer is ignored even when a trust list exists', () => {
  const t = sr03.parseTrustedProxies('10.0.0.0/8');
  assert.equal(sr03.clientAddress(req('203.0.113.5', '10.0.0.1, 198.51.100.9'), t), '203.0.113.5');
});

test('trusted peer: walk right-to-left over trusted proxies to the first client address', () => {
  const t = sr03.parseTrustedProxies('10.0.0.0/8, 192.168.1.10');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '198.51.100.9'), t), '198.51.100.9');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '6.6.6.6, 198.51.100.9, 192.168.1.10'), t), '198.51.100.9'); // left entry is client-forgeable
  assert.equal(sr03.clientAddress(req('10.0.0.2', ['6.6.6.6, 198.51.100.9', '10.4.4.4']), t), '198.51.100.9');
  assert.equal(sr03.clientAddress(req('10.0.0.2'), t), '10.0.0.2');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '10.1.1.1, 10.2.2.2'), t), '10.1.1.1'); // all trusted: leftmost seen
});

test('malformed values never become the client address', () => {
  const t = sr03.parseTrustedProxies('10.0.0.0/8');
  assert.equal(sr03.clientAddress(req('10.0.0.2', 'not-an-ip'), t), '10.0.0.2');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '198.51.100.9, <script>'), t), '10.0.0.2');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '999.1.1.1'), t), '10.0.0.2');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '198.51.100.9:443'), t), '198.51.100.9');
  assert.equal(sr03.clientAddress(req('10.0.0.2', '[2001:db8::1]:443'), t), '2001:db8::1');
  assert.equal(sr03.clientAddress(req('10.0.0.2', ' , ,198.51.100.9'), t), '198.51.100.9');
});

test('trust list parsing rejects invalid entries and supports IPv6', () => {
  const t = sr03.parseTrustedProxies('10.0.0.0/8, 300.1.1.1, 10.0.0.0/33, ::1, 2001:db8::/32, abc, 127.0.0.1/x');
  assert.deepEqual(t.accepted, ['10.0.0.0/8', '::1/128', '2001:db8::/32']);
  assert.deepEqual(t.rejected, ['300.1.1.1', '10.0.0.0/33', 'abc', '127.0.0.1/x']);
  assert.equal(sr03.clientAddress(req('::1', '2001:db8::9'), t), '2001:db8::9');
});

test('PAYMENT_REQUIRED never claims success', () => {
  assert.equal(sr03.PAYMENT_REQUIRED.status, 'error');
  assert.equal(sr03.PAYMENT_REQUIRED.code, 'PAYMENT_REQUIRED');
});
