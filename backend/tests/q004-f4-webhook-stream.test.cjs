const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

const source = fs.readFileSync(require.resolve('../server.js'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('const HOWDI_PAYMENT_WEBHOOK_MAX_BYTES');
const end = source.indexOf('\n    function sendVibeCommerceBodyError', start);
assert.notEqual(start, -1);
assert.notEqual(end, -1);
const context = { Buffer, Promise, setTimeout, clearTimeout, process: { env: {} }, k5eNormaliseBody: (_req, body) => body };
vm.runInNewContext(source.slice(start, end), context);

function request() {
  const req = new EventEmitter();
  req.destroyCount = 0;
  req.destroy = () => { req.destroyCount += 1; };
  return req;
}

function listeners(req) {
  return ['data', 'end', 'error', 'aborted', 'close'].reduce((n, event) => n + req.listenerCount(event), 0);
}

test('normal signed-body fixture parses and removes all stream listeners', async () => {
  const req = request();
  const pending = context.getBodyRaw(req, 64, 1000);
  req.emit('data', Buffer.from('{"providerEventId":"evt-1"}'));
  req.emit('end');
  const parsed = await pending;
  assert.equal(parsed.providerEventId, 'evt-1');
  assert.equal(req.destroyCount, 0);
  assert.equal(listeners(req), 0);
});

test('single oversized chunk is rejected before it is appended and safely destroyed', async () => {
  const req = request();
  const pending = context.getBodyRaw(req, 64, 1000);
  req.emit('data', Buffer.alloc(65, 'x'));
  await assert.rejects(pending, (error) => error.code === 'REQUEST_TOO_LARGE');
  assert.equal(req.destroyCount, 1);
  assert.equal(listeners(req), 0);
});

test('multi-chunk overflow is rejected without retaining the overflowing chunk', async () => {
  const req = request();
  const pending = context.getBodyRaw(req, 64, 1000);
  req.emit('data', Buffer.alloc(32, 'x'));
  req.emit('data', Buffer.alloc(33, 'y'));
  await assert.rejects(pending, (error) => error.code === 'REQUEST_TOO_LARGE');
  assert.equal(req.destroyCount, 1);
  assert.equal(listeners(req), 0);
});

test('malformed JSON and truncated streams fail distinctly without exposing payloads', async () => {
  const malformed = request();
  const malformedPending = context.getBodyRaw(malformed, 64, 1000);
  malformed.emit('data', Buffer.from('{bad'));
  malformed.emit('end');
  await assert.rejects(malformedPending, (error) => error.code === 'INVALID_JSON');
  assert.equal(malformed.destroyCount, 0);
  assert.equal(listeners(malformed), 0);

  const truncated = request();
  const truncatedPending = context.getBodyRaw(truncated, 64, 1000);
  truncated.emit('data', Buffer.from('{"a":'));
  truncated.emit('error', Object.assign(new Error('socket reset'), { code: 'ECONNRESET' }));
  await assert.rejects(truncatedPending, (error) => error.code === 'ECONNRESET');
  assert.equal(truncated.destroyCount, 0);
  assert.equal(listeners(truncated), 0);
});

test('slow and never-ending streams time out, destroy the request and clean up listeners', async () => {
  const req = request();
  const pending = context.getBodyRaw(req, 64, 20);
  await assert.rejects(pending, (error) => error.code === 'REQUEST_TIMEOUT');
  assert.equal(req.destroyCount, 1);
  assert.equal(listeners(req), 0);
});

test('aborted connections reject once and duplicate completion signals are ignored', async () => {
  const aborted = request();
  const abortedPending = context.getBodyRaw(aborted, 64, 1000);
  aborted.emit('aborted');
  aborted.emit('end');
  await assert.rejects(abortedPending, (error) => error.code === 'REQUEST_ABORTED');
  assert.equal(aborted.destroyCount, 0);
  assert.equal(listeners(aborted), 0);

  const duplicate = request();
  const duplicatePending = context.getBodyRaw(duplicate, 64, 1000);
  duplicate.emit('data', Buffer.from('{}'));
  duplicate.emit('end');
  duplicate.emit('data', Buffer.from('{"late":true}'));
  duplicate.emit('end');
  assert.deepEqual(Object.keys(await duplicatePending), []);
  assert.equal(duplicate.destroyCount, 0);
  assert.equal(listeners(duplicate), 0);
});

test('payment routes retain the configured route-specific limit and timeout', () => {
  assert.equal(context.howdiRouteBodyLimitR2('/api/hpay/v164b/webhooks/cashfree'), 256 * 1024);
  assert.equal(context.howdiRouteBodyLimitR2('/api/payments/adapter/events'), 256 * 1024);
  assert.equal(context.howdiRouteBodyTimeoutR2('/api/orders/payment-provider-event'), 10000);
  assert.equal(context.howdiRouteBodyLimitR2('/api/profile'), 12 * 1024 * 1024);
  assert.equal(context.howdiRouteBodyTimeoutR2('/api/profile'), 0);
  assert.match(source, /e\.code === 'REQUEST_TOO_LARGE' \? 413/);
  assert.match(source, /e\.code === 'REQUEST_TIMEOUT' \? 408/);
  assert.match(source, /Invalid request body/);
});
