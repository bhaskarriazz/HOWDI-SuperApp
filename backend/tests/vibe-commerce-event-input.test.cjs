'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const {
  MAX_BODY_BYTES,
  MAX_BODY_READ_MS,
  MAX_METADATA_BYTES,
  getVibeCommerceBodyErrorResponse,
  parseVibeCommerceEvent,
  readBoundedJsonBody,
  sendVibeCommerceBodyError,
} = require('../vibe-commerce-event-input.cjs');

const vibeId = '3d000000-0000-4000-8000-000000000001';
const linkId = '3d000000-0000-4000-8000-000000000002';
const valid = (kind, patch = {}) => {
  const base = {
    bundle: { bundleId: linkId, vibeId, eventType: 'impression', cartValue: 120, metadata: { source: 'vibe' } },
    recommendation: { sessionId: 'session-a', vibeId, linkId, sourceProductId: '101', productId: '202', recommendationType: 'DISCOVERY', eventType: 'impression', rank: 1, score: 12, metadata: { placement: 'product-sheet' } },
    conversion: { vibeId, linkId, entityType: 'product', entityId: '101', conversionType: 'purchase', quantity: 1, grossAmount: 250, netAmount: 250, orderReference: 'order-a', metadata: { source: 'client' } },
    pin: { linkId, eventType: 'pin_open', playbackMs: 1200, metadata: { interaction: 'tap' } },
    commerce: { eventType: 'wishlist', linkId, entityType: 'product', entityId: '101', sessionId: 'session-a', quantity: 1, amount: 250, orderReference: null, playbackMs: null, metadata: { source: 'vibe' } },
  }[kind];
  return { ...base, ...patch };
};

test('accepts the five explicit event contracts and tags client supplied data', () => {
  for (const kind of ['bundle', 'recommendation', 'conversion', 'pin', 'commerce']) {
    const result = parseVibeCommerceEvent(kind, valid(kind), null);
    assert.equal(result.ok, true, kind);
    assert.equal(result.viewerUserId, null, kind);
    assert.equal(result.metadata._howdi.event_origin, 'anonymous_client', kind);
    assert.equal(result.metadata._howdi.identity_verified, false, kind);
    assert.equal(result.metadata._howdi.commerce_verified, false, kind);
  }
});

test('preserves the current customer client commerce and recommendation payload shapes', () => {
  const commerce = parseVibeCommerceEvent('commerce', {
    eventType: 'wishlist', linkId, entityType: 'product', entityId: '101', sessionId: 'client-session', amount: 250,
  }, null);
  assert.equal(commerce.ok, true);
  assert.equal(commerce.eventType, 'wishlist');
  assert.equal(commerce.amount, null, 'anonymous client price is not stored as revenue');
  const recommendation = parseVibeCommerceEvent('recommendation', {
    sessionId: 'client-session', vibeId, linkId, sourceProductId: 101, productId: 202,
    recommendationType: 'CREATOR_CROSS_SELL', eventType: 'impression', rank: 2, score: 72,
  }, null);
  assert.equal(recommendation.ok, true);
  assert.equal(recommendation.productId, '202', 'BIGSERIAL product IDs from the actual client normalize safely');
  assert.equal(recommendation.score, 72);
});

test('anonymous purchase-shaped events remain telemetry but lose account, order, quantity and money authority', () => {
  const conversion = parseVibeCommerceEvent('conversion', valid('conversion'), null);
  assert.equal(conversion.ok, true);
  assert.equal(conversion.conversionType, 'purchase_unverified');
  assert.equal(conversion.viewerUserId, null);
  assert.equal(conversion.quantity, null);
  assert.equal(conversion.grossAmount, null);
  assert.equal(conversion.netAmount, null);
  assert.equal(conversion.orderReference, null);

  const commerce = parseVibeCommerceEvent('commerce', valid('commerce', {
    eventType: 'purchase', quantity: 3, amount: 999, orderReference: 'forged-order',
    metadata: { source: 'client' },
  }), null);
  assert.equal(commerce.eventType, 'purchase_unverified');
  assert.equal(commerce.quantity, null);
  assert.equal(commerce.amount, null);
  assert.equal(commerce.orderReference, null);

  const bundle = parseVibeCommerceEvent('bundle', valid('bundle', { eventType: 'purchase', cartValue: 500 }), null);
  assert.equal(bundle.eventType, 'purchase_unverified');
  assert.equal(bundle.cartValue, null);
});

test('authenticated client purchase reports stay unverified and discard caller money, quantity and order references', () => {
  const reported = parseVibeCommerceEvent('conversion', valid('conversion', {
    quantity: 99, grossAmount: 999999, netAmount: 888888, orderReference: 'REAL-ORDER-CLAIM',
  }), 'session-user-42');
  assert.equal(reported.ok, true);
  assert.equal(reported.viewerUserId, 'session-user-42', 'identity remains derived from the authenticated session');
  assert.equal(reported.conversionType, 'purchase_unverified');
  assert.equal(reported.quantity, null);
  assert.equal(reported.grossAmount, null);
  assert.equal(reported.netAmount, null);
  assert.equal(reported.orderReference, null);
  assert.equal(reported.metadata._howdi.commerce_verified, false);
  assert.equal(parseVibeCommerceEvent('conversion', valid('conversion', { conversionType: 'purchase_unverified' }), 'session-user-42').ok, false,
    'clients cannot submit the server-side unverified classification as an input event type');
});

test('authenticated bundle and commerce purchase events cannot retain caller cart or money fields', () => {
  const bundle = parseVibeCommerceEvent('bundle', valid('bundle', { eventType: 'purchase', cartValue: 250 }), 'session-user-42');
  assert.equal(bundle.ok, true);
  assert.equal(bundle.eventType, 'purchase_unverified');
  assert.equal(bundle.cartValue, null);
  assert.equal(bundle.viewerUserId, 'session-user-42');

  const commerce = parseVibeCommerceEvent('commerce', valid('commerce', {
    eventType: 'purchase', quantity: 7, amount: 75000, orderReference: 'forged-order',
  }), 'session-user-42');
  assert.equal(commerce.ok, true);
  assert.equal(commerce.eventType, 'purchase_unverified');
  assert.equal(commerce.quantity, null);
  assert.equal(commerce.amount, null);
  assert.equal(commerce.orderReference, null);
  assert.equal(commerce.viewerUserId, 'session-user-42');
});

test('non-purchase conversion funnel events keep their existing event and identity behavior', () => {
  const lead = parseVibeCommerceEvent('conversion', valid('conversion', {
    conversionType: 'lead', quantity: 2, grossAmount: 30, netAmount: 25, orderReference: 'lead-ref',
  }), 'session-user-42');
  assert.equal(lead.ok, true);
  assert.equal(lead.conversionType, 'lead');
  assert.equal(lead.viewerUserId, 'session-user-42');
  assert.equal(lead.grossAmount, 30);
});

test('authenticated identity is always supplied by the session argument, never body metadata', () => {
  const result = parseVibeCommerceEvent('commerce', valid('commerce', {
    metadata: { source: 'client', viewer_user_id: 'attacker-chosen' },
  }), 'session-user-42');
  assert.equal(result.ok, false, 'reserved identity fields are rejected');

  const validResult = parseVibeCommerceEvent('commerce', valid('commerce'), 'session-user-42');
  assert.equal(validResult.ok, true);
  assert.equal(validResult.viewerUserId, 'session-user-42');
  assert.equal(validResult.metadata._howdi.identity_verified, true);
});

test('rejects unknown payload and metadata keys, nested metadata and arrays', () => {
  assert.equal(parseVibeCommerceEvent('commerce', { ...valid('commerce'), ownerId: 'forged' }).ok, false);
  assert.equal(parseVibeCommerceEvent('commerce', valid('commerce', { metadata: { viewer_user_id: 'victim' } })).ok, false);
  assert.equal(parseVibeCommerceEvent('commerce', valid('commerce', { metadata: { order_reference: 'real?' } })).ok, false);
  assert.equal(parseVibeCommerceEvent('commerce', valid('commerce', { metadata: { arbitrary: 'unbounded' } })).ok, false);
  assert.equal(parseVibeCommerceEvent('commerce', valid('commerce', { metadata: { source: { nested: true } } })).ok, false);
  assert.equal(parseVibeCommerceEvent('commerce', [], null).ok, false);
  assert.equal(parseVibeCommerceEvent('unknown-route', {}, null).ok, false);
});

test('enforces metadata and whole-request size limits', () => {
  assert.ok(MAX_METADATA_BYTES <= 4096);
  assert.ok(MAX_BODY_BYTES <= 16 * 1024);
  assert.equal(parseVibeCommerceEvent('commerce', valid('commerce', { metadata: { source: 'x'.repeat(5000) } }), null).ok, false);
  assert.equal(parseVibeCommerceEvent('commerce', valid('commerce', { entityId: 'x'.repeat(MAX_BODY_BYTES) }), null).ok, false);
});

function mockRequest() {
  const request = new EventEmitter();
  request.paused = false;
  request.resumed = false;
  request.destroyedByReader = false;
  request.pause = () => { request.paused = true; };
  request.resume = () => { request.resumed = true; };
  request.destroy = () => { request.destroyedByReader = true; };
  return request;
}

function assertReaderListenersRemoved(request) {
  for (const event of ['data', 'end', 'aborted']) assert.equal(request.listenerCount(event), 0, `${event} reader listener removed`);
}

test('route-scoped JSON reader accepts exact-limit JSON and removes stream listeners', async () => {
  const request = mockRequest();
  const body = `{"x":"${'x'.repeat(MAX_BODY_BYTES - 8)}"}`;
  assert.equal(Buffer.byteLength(body), MAX_BODY_BYTES);
  const result = readBoundedJsonBody(request, MAX_BODY_BYTES);
  assert.equal(request.resumed, true);
  request.emit('data', Buffer.from(body));
  request.emit('end');
  assert.equal((await result).x.length, MAX_BODY_BYTES - 8);
  assertReaderListenersRemoved(request);
  assert.equal(request.listenerCount('error'), 0);
  assert.equal(request.listenerCount('close'), 0);
});

test('oversized chunked body stops at the boundary, pauses input, releases listeners and never destroys the socket in the reader', async () => {
  const request = mockRequest();
  const result = readBoundedJsonBody(request, MAX_BODY_BYTES);
  const rejected = assert.rejects(result, error => error.code === 'REQUEST_TOO_LARGE' && error.statusCode === 413);
  request.emit('data', Buffer.from(`{"x":"${'x'.repeat(MAX_BODY_BYTES - 8)}"}`));
  request.emit('data', Buffer.from('!'));
  await rejected;
  request.emit('data', Buffer.from('must not be processed'));
  assertReaderListenersRemoved(request);
  assert.equal(request.paused, true);
  assert.equal(request.destroyedByReader, false, 'the HTTP layer closes after writing the 413 response');
  assert.equal(request.listenerCount('error'), 1, 'a temporary sink consumes late stream errors until close');
  request.emit('error', new Error('late socket error'));
  request.emit('close');
  assert.equal(request.listenerCount('error'), 0);
  assert.equal(request.listenerCount('close'), 0);
});

test('never-ending and slow request streams terminate at the fixed absolute deadline', async () => {
  const request = mockRequest();
  const started = Date.now();
  const result = readBoundedJsonBody(request, MAX_BODY_BYTES, { timeoutMs: 30 });
  const rejected = assert.rejects(result, error => error.code === 'REQUEST_BODY_TIMEOUT' && error.statusCode === 408);
  setTimeout(() => request.emit('data', Buffer.from('{"partial":')), 10);
  await rejected;
  assert.ok(Date.now() - started < 250, 'the deadline is absolute and not extended by incoming chunks');
  assert.equal(request.paused, true);
  assertReaderListenersRemoved(request);
  assert.equal(request.listenerCount('error'), 1);
  request.emit('close');
  assert.equal(request.listenerCount('error'), 0);
});

test('malformed JSON is a scoped 400 error and reader listeners are removed', async () => {
  const request = mockRequest();
  const result = readBoundedJsonBody(request, 64);
  request.emit('data', Buffer.from('{broken'));
  request.emit('end');
  await assert.rejects(result, error => error.code === 'INVALID_JSON' && error.statusCode === 400);
  assertReaderListenersRemoved(request);
  assert.equal(request.listenerCount('error'), 1, 'late error sink remains until the request closes');
  request.emit('close');
  assert.equal(request.listenerCount('error'), 0);
  assert.equal(request.listenerCount('close'), 0);
});

test('request stream errors are caught and late errors are consumed until close', async () => {
  const request = mockRequest();
  const result = readBoundedJsonBody(request, MAX_BODY_BYTES);
  const rejected = assert.rejects(result, error => error.code === 'REQUEST_BODY_READ_ERROR' && error.statusCode === 400);
  request.emit('error', new Error('synthetic stream failure'));
  await rejected;
  assertReaderListenersRemoved(request);
  assert.equal(request.listenerCount('error'), 1);
  request.emit('error', new Error('late stream failure'));
  request.emit('close');
  assert.equal(request.listenerCount('error'), 0);
  assert.equal(request.listenerCount('close'), 0);
});

test('rejects invalid event types, IDs, strings and numeric ranges before persistence', () => {
  const invalidCases = [
    ['bundle', { eventType: 'admin_override' }],
    ['bundle', { bundleId: 'not-a-uuid' }],
    ['bundle', { cartValue: -1 }],
    ['recommendation', { rank: 0 }],
    ['recommendation', { score: Infinity }],
    ['recommendation', { productId: '' }],
    ['recommendation', { productId: Number.MAX_SAFE_INTEGER + 1 }],
    ['conversion', { conversionType: 'refund' }],
    ['conversion', { grossAmount: 1000001 }],
    ['conversion', { quantity: 1.5 }],
    ['pin', { playbackMs: -1 }],
    ['pin', { eventType: 'purchase' }],
    ['commerce', { eventType: 'purchase_verified' }],
    ['commerce', { amount: '999' }],
    ['commerce', { orderReference: 'x'.repeat(181) }],
  ];
  for (const [kind, patch] of invalidCases) assert.equal(parseVibeCommerceEvent(kind, valid(kind, patch), null).ok, false, `${kind}: ${JSON.stringify(patch)}`);
});

test('preserves the legacy buy_now-to-open behavior and event defaults', () => {
  const buyNow = parseVibeCommerceEvent('commerce', valid('commerce', { eventType: 'buy_now' }), null);
  assert.equal(buyNow.ok, true);
  assert.equal(buyNow.eventType, 'open');
  assert.equal(parseVibeCommerceEvent('bundle', valid('bundle', { eventType: undefined }), null).eventType, 'impression');
  assert.equal(parseVibeCommerceEvent('pin', valid('pin', { eventType: undefined }), null).eventType, 'pin_open');
});

test('all five server writers use the bounded parser before their INSERT', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../server.js'), 'utf8');
  const routes = [
    ["pathname==='/api/v1/vibes/commerce/bundle-event'", "parseVibeCommerceEvent('bundle'"],
    ["pathname==='/api/v1/vibes/commerce/recommendation-event'", "parseVibeCommerceEvent('recommendation'"],
    ["pathname==='/api/v1/vibes/commerce/conversion'", "parseVibeCommerceEvent('conversion'"],
    ["pinEventMatch)", "parseVibeCommerceEvent('pin'"],
    ["vibeCommerceEventMatch)", "parseVibeCommerceEvent('commerce'"],
  ];
  for (const [route, parser] of routes) {
    const routeAt = source.indexOf(route);
    assert.notEqual(routeAt, -1, `route marker exists: ${route}`);
    const snippet = source.slice(routeAt, routeAt + 1800);
    const boundedRead = snippet.indexOf('readVibeCommerceEventBody(req,res)');
    const stopOnReadError = snippet.indexOf('if(!bodyRead.ok)return');
    const validate = snippet.indexOf(parser);
    const insert = snippet.indexOf('INSERT INTO');
    assert.ok(boundedRead >= 0 && stopOnReadError > boundedRead && validate > stopOnReadError && insert > validate, `bounded read failure stops before validation and insert: ${route}`);
    assert.ok(snippet.indexOf('INVALID_EVENT_PAYLOAD', validate) < insert, `invalid payload is rejected before insert: ${route}`);
  }
  const routeReader = source.slice(source.indexOf('async function readVibeCommerceEventBody'), source.indexOf('async function readVibeCommerceEventBody') + 900);
  assert.match(source, /function sendVibeCommerceBodyError[\s\S]*?vibeCommerceEventInput\.sendVibeCommerceBodyError\(req,res,error,sendJSON\)/);
  assert.match(routeReader, /error\);/);
  assert.match(routeReader, /readBoundedJsonBody\(req,vibeCommerceEventInput\.MAX_BODY_BYTES\)/);
  const boundedReader = fs.readFileSync(path.resolve(__dirname, '../vibe-commerce-event-input.cjs'), 'utf8');
  assert.match(boundedReader, /REQUEST_TOO_LARGE: \{ status: 413/);
  assert.match(boundedReader, /REQUEST_BODY_TIMEOUT: \{ status: 408/);
  assert.match(boundedReader, /INVALID_JSON: \{ status: 400/);
  assert.match(boundedReader, /if \(!response\) throw error/);
  assert.match(boundedReader, /if \(!error \|\| error\[BODY_ERROR_MARKER\] !== true\) return null/);
  assert.match(boundedReader, /res\.setHeader\('Connection', 'close'\)/);
  assert.match(boundedReader, /res\.once\('finish', closeAfterResponse\)/);
  assert.equal(MAX_BODY_READ_MS, 15_000);
  assert.match(boundedReader, /MAX_BODY_READ_MS = 15 \* 1000/);
  assert.match(boundedReader, /totalBytes > maxBytes[\s\S]*?finish\(requestBodyError\('REQUEST_TOO_LARGE'/);
  assert.match(boundedReader, /setTimeout\(\(\) => finish\(requestBodyError\('REQUEST_BODY_TIMEOUT'/);
  assert.match(boundedReader, /chunks\.length = 0/);
  assert.doesNotMatch(boundedReader, /req\.destroy\(/);
});

test('the five legacy Vibes event paths do not enter the R2 default body reader first', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../server.js'), 'utf8');
  const registeredPaths = [...source.matchAll(/app\.(?:get|post|put|patch|delete)\(\s*['"]([^'"]+)/g)].map(match => match[1]);
  const eventPaths = [
    '/api/v1/vibes/commerce/bundle-event',
    '/api/v1/vibes/commerce/recommendation-event',
    '/api/v1/vibes/commerce/conversion',
    '/api/v1/vibes/:vibeId/commerce-pin-event',
    '/api/v1/vibes/:vibeId/commerce-event',
  ];
  for (const route of eventPaths) assert.equal(registeredPaths.includes(route), false, `no R2 app registration shadows ${route}`);
  const dispatcher = source.slice(source.indexOf('async function howdiDispatchAppRouteR2'), source.indexOf('// CORS', source.indexOf('async function howdiDispatchAppRouteR2')));
  assert.match(dispatcher, /if\(!route\) return false/);
  assert.match(dispatcher, /req\.body=await getBody\(req\)/);
});

function sendTestJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function startBodyErrorTestServer(t, { timeoutMs = 35 } = {}) {
  let markRequestStarted;
  const requestStarted = new Promise(resolve => { markRequestStarted = resolve; });
  let lastRequest = null;
  let processed = false;
  const server = http.createServer(async (req, res) => {
    lastRequest = req;
    markRequestStarted(req);
    try {
      if (req.url === '/unexpected') {
        throw Object.assign(new Error('internal failure'), { code: 'INVALID_JSON', statusCode: 400 });
      } else {
        await readBoundedJsonBody(req, MAX_BODY_BYTES, { timeoutMs });
        processed = true;
        sendTestJson(res, 200, { ok: true });
      }
    } catch (error) {
      try {
        sendVibeCommerceBodyError(req, res, error, sendTestJson);
      } catch {
        if (!res.headersSent && !res.writableEnded) sendTestJson(res, 500, { status: 'error', code: 'SERVER_ERROR' });
      }
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { server, requestStarted, getLastRequest: () => lastRequest, wasProcessed: () => processed };
}

function issueTestRequest(server, pathname, { body, end = true } = {}) {
  const address = server.address();
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port: address.port, method: 'POST', path: pathname }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    request.once('error', error => reject(error));
    if (body !== undefined) request.write(body);
    if (end) request.end();
  });
}

test('in-process HTTP returns 413 for oversized chunked body and closes without waiting for end', async t => {
  const fixture = await startBodyErrorTestServer(t);
  const result = await issueTestRequest(fixture.server, '/oversize', { body: Buffer.alloc(MAX_BODY_BYTES + 1, 0x61), end: false });
  assert.equal(result.status, 413);
  assert.equal(result.headers.connection, 'close');
  assert.match(result.body, /PAYLOAD_TOO_LARGE/);
  assert.equal(fixture.wasProcessed(), false);
});

test('in-process HTTP returns 408 and disconnects a request that never finishes', async t => {
  const fixture = await startBodyErrorTestServer(t, { timeoutMs: 35 });
  const result = await issueTestRequest(fixture.server, '/never-end', { body: Buffer.from('{"partial":'), end: false });
  assert.equal(result.status, 408);
  assert.equal(result.headers.connection, 'close');
  assert.match(result.body, /REQUEST_BODY_TIMEOUT/);
  assert.equal(fixture.wasProcessed(), false);
});

test('in-process HTTP maps malformed JSON to 400 but does not map unmarked internal errors to 400', async t => {
  const fixture = await startBodyErrorTestServer(t);
  const malformed = await issueTestRequest(fixture.server, '/malformed', { body: Buffer.from('{broken') });
  assert.equal(malformed.status, 400);
  assert.match(malformed.body, /INVALID_JSON/);
  const internal = await issueTestRequest(fixture.server, '/unexpected', { body: Buffer.from('{}') });
  assert.equal(internal.status, 500);
  assert.match(internal.body, /SERVER_ERROR/);
  assert.equal(getVibeCommerceBodyErrorResponse(Object.assign(new Error('untrusted'), { code: 'INVALID_JSON', statusCode: 400 })), null);
});

test('client disconnect removes body listeners and never reaches route processing', async t => {
  const fixture = await startBodyErrorTestServer(t, { timeoutMs: 1000 });
  const started = fixture.requestStarted;
  const address = fixture.server.address();
  const client = http.request({ host: '127.0.0.1', port: address.port, method: 'POST', path: '/disconnect' });
  client.on('error', () => {});
  client.write('partial');
  const serverRequest = await started;
  const closed = new Promise(resolve => serverRequest.once('close', resolve));
  client.destroy();
  await closed;
  assert.equal(fixture.wasProcessed(), false);
  for (const event of ['data', 'end', 'error', 'aborted', 'close']) {
    assert.equal(serverRequest.listenerCount(event), 0, `${event} body reader listener removed on disconnect`);
  }
});
