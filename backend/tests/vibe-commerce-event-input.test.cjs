'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { MAX_BODY_BYTES, MAX_METADATA_BYTES, parseVibeCommerceEvent, readBoundedJsonBody } = require('../vibe-commerce-event-input.cjs');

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

test('route-scoped JSON reader accepts the byte limit and valid JSON', async () => {
  const request = new EventEmitter();
  const body = `{"x":"${'x'.repeat(MAX_BODY_BYTES - 8)}"}`;
  assert.equal(Buffer.byteLength(body), MAX_BODY_BYTES);
  const result = readBoundedJsonBody(request, MAX_BODY_BYTES);
  request.emit('data', Buffer.from(body));
  request.emit('end');
  assert.equal((await result).x.length, MAX_BODY_BYTES - 8);
});

test('route-scoped JSON reader rejects over-limit bodies as 413 without destroying the request', async () => {
  const request = new EventEmitter();
  let destroyed = false;
  request.destroy = () => { destroyed = true; };
  const result = readBoundedJsonBody(request, MAX_BODY_BYTES);
  const drained = new Promise(resolve => request.once('end', resolve));
  const rejected = assert.rejects(result, error => error.code === 'REQUEST_TOO_LARGE' && error.statusCode === 413);
  request.emit('data', Buffer.from(`{"x":"${'x'.repeat(MAX_BODY_BYTES - 8)}"}`));
  request.emit('data', Buffer.from('!'));
  request.emit('data', Buffer.from('additional bytes are discarded'));
  request.emit('end');
  await rejected;
  await drained;
  assert.equal(destroyed, false, 'request remains available for the route to send its 413 response');
});

test('route-scoped JSON reader keeps malformed JSON distinct from an oversized body', async () => {
  const request = new EventEmitter();
  const result = readBoundedJsonBody(request, 64);
  request.emit('data', Buffer.from('{broken'));
  request.emit('end');
  await assert.rejects(result, error => error.code === 'INVALID_JSON' && error.code !== 'REQUEST_TOO_LARGE');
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
    const validate = snippet.indexOf(parser);
    const insert = snippet.indexOf('INSERT INTO');
    assert.ok(boundedRead >= 0 && validate > boundedRead && insert > validate, `bounded validation precedes insert: ${route}`);
    assert.ok(snippet.indexOf('INVALID_EVENT_PAYLOAD', validate) < insert, `invalid payload is rejected before insert: ${route}`);
  }
  const routeReader = source.slice(source.indexOf('async function readVibeCommerceEventBody'), source.indexOf('async function readVibeCommerceEventBody') + 1200);
  assert.match(routeReader, /error\.code==='REQUEST_TOO_LARGE'[\s\S]*?sendJSON\(res,413/);
  assert.match(routeReader, /readBoundedJsonBody\(req,vibeCommerceEventInput\.MAX_BODY_BYTES\)/);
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
