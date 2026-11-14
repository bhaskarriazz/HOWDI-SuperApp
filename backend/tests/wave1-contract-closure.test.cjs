'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeProductImageUrls, PRODUCT_GALLERY_LIMIT } = require('../shop-product-input.cjs');
const { normalizeHoursPayload } = require('../works-hours-contract.cjs');

test('Shop create and update share the 12-image normalized gallery contract', () => {
  assert.equal(PRODUCT_GALLERY_LIMIT, 12);
  const input = ['bad-url', ...Array.from({ length: 13 }, (_, i) => `https://img.example/${i}.webp`), 'https://img.example/0.webp'];
  const output = normalizeProductImageUrls(input);
  assert.equal(output.length, 12);
  assert.deepEqual(output, Array.from({ length: 12 }, (_, i) => `https://img.example/${i}.webp`));
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(source, /imageUrls=productInput\.normalizeProductImageUrls\(body\.imageUrls\)/);
  assert.match(source, /normalizeProductImageUrls\(body\.imageUrls\)/);
});

test('Work hours normalize to stable weekday order and deduplicate time off', () => {
  const value = normalizeHoursPayload({
    hours: [{ weekday: 5, start_min: 540, end_min: 1020 }, { weekday: 1, start_min: 600, end_min: 1080 }],
    timeoff: ['2026-12-03', '2026-12-01', '2026-12-03', '2026-02-30'],
  });
  assert.equal(value.error, undefined);
  assert.deepEqual(value.hours.map((h) => h.weekday), [1, 5]);
  assert.deepEqual(value.timeoff, ['2026-12-01', '2026-12-03']);
});

test('Work schedule contract rejects duplicate weekday rows and invalid ranges', () => {
  assert.match(normalizeHoursPayload({ hours: [
    { weekday: 2, start_min: 540, end_min: 900 }, { weekday: 2, start_min: 960, end_min: 1200 },
  ] }).error, /one working interval/);
  assert.match(normalizeHoursPayload({ hours: [{ weekday: 0, start_min: 1440, end_min: 1440 }] }).error, /valid interval/);
});

test('Work schedule persistence is a serialized transaction with safe rollback', () => {
  const source = fs.readFileSync(path.join(__dirname, '../works-v8.cjs'), 'utf8');
  const start = source.indexOf("if (p === '/api/v8/works/worker/hours')");
  const end = source.indexOf("if (p === '/api/v8/works/worker/jobs'", start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /await client\.query\('BEGIN'\)/);
  assert.match(route, /pg_advisory_xact_lock/);
  assert.match(route, /await client\.query\('COMMIT'\)/);
  assert.match(route, /await client\.query\('ROLLBACK'\)/);
});

test('paid creator membership grant is rejected before any activation write while money is disabled', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const start = source.indexOf('if(req.method==="POST"&&/^\\/api\\/connect\\/creator-subscriptions\\/\\d+\\/grant');
  assert.ok(start >= 0, 'manual creator grant route exists');
  const end = source.indexOf('if(req.method==="GET"&&pathname==="/api/connect/creator-dashboard")', start);
  assert.ok(end > start);
  const route = source.slice(start, end);
  const guard = route.indexOf('howdiMoneyDisabled()&&!sr03.isFreePrice(plan.price)');
  const write = route.indexOf("INSERT INTO howdi_connect_creator_subscriptions");
  assert.ok(guard >= 0 && write > guard, 'paid activation guard precedes subscription write');
  assert.match(route, /code:"MONEY_DISABLED"/);
  assert.match(route, /Nothing was activated/);
});
