'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const metrics = require('../vibe-commerce-attribution-metrics.cjs');

const source = fs.readFileSync(path.resolve(__dirname, '../server.js'), 'utf8');

test('purchase dashboard queries use creator-owned, order-item-unique verified attribution only', () => {
  for (const query of [metrics.SUMMARY_QUERY, metrics.BEST_VIBES_QUERY, metrics.BEST_PRODUCTS_QUERY]) {
    assert.match(query, /vibe_order_attribution/);
    assert.match(query, /creator_user_id::text=\$1/);
    assert.match(query, /order_item_id IS NOT NULL/);
    assert.match(query, /UPPER\(COALESCE\(a\.order_status,''\)\)<>'CANCELLED'/);
    assert.doesNotMatch(query, /vibe_commerce_conversion_events/);
  }
  assert.match(metrics.SUMMARY_QUERY, /SUM\(a\.gross_revenue\)/);
  assert.match(metrics.SUMMARY_QUERY, /SUM\(a\.net_revenue\)/);
  assert.match(metrics.SUMMARY_QUERY, /COUNT\(DISTINCT a\.customer_user_id\).*buyers/);
  assert.match(metrics.BEST_VIBES_QUERY, /a\.vibe_id=v\.id/);
  assert.match(metrics.BEST_PRODUCTS_QUERY, /a\.product_id IS NOT NULL/);
});

test('verified attribution policy includes paid/refunded states and excludes pending, failed, cancelled, mismatched and other-creator rows', () => {
  const fixture = [
    { order_item_id: 'i-paid', creator_user_id: 'creator-a', customer_user_id: 10, attribution_status: 'CONVERTED', payment_status: 'PAID', order_status: 'PLACED', gross_revenue: 100, net_revenue: 100 },
    { order_item_id: 'i-partial', creator_user_id: 'creator-a', customer_user_id: 11, attribution_status: 'PARTIALLY_REFUNDED', payment_status: 'PAID', order_status: 'PLACED', gross_revenue: 200, net_revenue: 150 },
    { order_item_id: 'i-refund', creator_user_id: 'creator-a', customer_user_id: 12, attribution_status: 'REFUNDED', payment_status: 'REFUNDED', order_status: 'PLACED', gross_revenue: 300, net_revenue: 0 },
    { order_item_id: 'i-pending', creator_user_id: 'creator-a', customer_user_id: 13, attribution_status: 'PENDING', payment_status: 'PENDING', order_status: 'PLACED', gross_revenue: 400, net_revenue: 400 },
    { order_item_id: 'i-failed', creator_user_id: 'creator-a', customer_user_id: 14, attribution_status: 'PAYMENT_FAILED', payment_status: 'FAILED', order_status: 'PLACED', gross_revenue: 500, net_revenue: 500 },
    { order_item_id: 'i-cancelled', creator_user_id: 'creator-a', customer_user_id: 15, attribution_status: 'CANCELLED', payment_status: 'PAID', order_status: 'CANCELLED', gross_revenue: 600, net_revenue: 0 },
    { order_item_id: 'i-mismatch', creator_user_id: 'creator-a', customer_user_id: 16, attribution_status: 'CONVERTED', payment_status: 'REFUNDED', order_status: 'PLACED', gross_revenue: 700, net_revenue: 0 },
    { order_item_id: 'i-other-creator', creator_user_id: 'creator-b', customer_user_id: 17, attribution_status: 'CONVERTED', payment_status: 'PAID', order_status: 'PLACED', gross_revenue: 800, net_revenue: 800 },
    { order_item_id: 'i-paid', creator_user_id: 'creator-a', customer_user_id: 10, attribution_status: 'CONVERTED', payment_status: 'PAID', order_status: 'PLACED', gross_revenue: 100, net_revenue: 100 },
  ];

  const summary = metrics.summarizeVerifiedAttributions(fixture, 'creator-a');
  assert.deepEqual(summary, { purchases: 3, buyers: 3, gross_revenue: 600, net_revenue: 250 });
  assert.equal(metrics.isVerifiedAttribution(fixture[3], 'creator-a'), false, 'pending is not a purchase');
  assert.equal(metrics.isVerifiedAttribution(fixture[4], 'creator-a'), false, 'failed is not a purchase');
  assert.equal(metrics.isVerifiedAttribution(fixture[5], 'creator-a'), false, 'cancelled orders are not purchases');
  assert.equal(metrics.isVerifiedAttribution(fixture[6], 'creator-a'), false, 'inconsistent order/payment state fails closed');
  assert.equal(metrics.isVerifiedAttribution(fixture[7], 'creator-a'), false, 'creator boundary excludes another account');
});

test('dashboard route keeps its response contract but sources purchases, buyers and revenue only from attribution queries', () => {
  const start = source.indexOf("if(req.method==='GET' && pathname==='/api/v1/vibes/commerce/conversion-dashboard')");
  assert.notEqual(start, -1);
  const end = source.indexOf("const vibeTimelineMatch=", start);
  assert.ok(end > start);
  const route = source.slice(start, end);
  assert.match(route, /vibeCommerceAttributionMetrics\.SUMMARY_QUERY/);
  assert.match(route, /vibeCommerceAttributionMetrics\.BEST_VIBES_QUERY/);
  assert.match(route, /vibeCommerceAttributionMetrics\.BEST_PRODUCTS_QUERY/);
  assert.match(route, /const creator=String\(viewer\.id\)/);
  assert.match(route, /summary:\{\.\.\.summary,gross_revenue:Number\(summary\.gross_revenue\|\|0\),net_revenue:Number\(summary\.net_revenue\|\|0\),storefront_visits:Number\(traffic\.storefront_visits\|\|0\)\}/);
  assert.doesNotMatch(route, /vibe_commerce_conversion_events/);
});

test('creator analytics labels client purchase claims as unverified and obtains purchase values from attribution', () => {
  const start = source.indexOf("if(req.method==='GET' && pathname==='/api/v1/vibes/commerce/creator-analytics')");
  assert.notEqual(start, -1);
  const end = source.indexOf('// HOWDI V16.6K1', start);
  const route = source.slice(start, end);
  assert.match(route, /CASE WHEN event_type='purchase' THEN 'purchase_unverified'/);
  assert.match(route, /0::numeric AS amount/);
  assert.match(route, /vibeCommerceAttributionMetrics\.SUMMARY_QUERY/);
  assert.match(route, /event_type:'purchase',count:Number\(verified\.purchases\|\|0\),amount:Number\(verified\.net_revenue\|\|0\)/);
});

test('recommendation purchase ranking uses server-verified order attribution while event funnel signals remain', () => {
  const start = source.indexOf('async function getVibeCommerceRecommendationsV150G');
  const end = source.indexOf('async function ensureVibeCommerceV150HSchema', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /COUNT\(DISTINCT a\.order_item_id\)::numeric AS purchases[\s\S]*?FROM vibe_order_attribution a/);
  assert.match(route, /vibeCommerceAttributionMetrics\.VERIFIED_ORDER_STATE_SQL/);
  assert.match(route, /event_type='add_to_cart'/);
  assert.match(route, /verified_sales\.purchases/);
  assert.doesNotMatch(route, /COUNT\(\*\) FILTER\(WHERE event_type='purchase'\)/);
});

test('existing order-item uniqueness and server settlement source remain present; no historical conversion-event cleanup was added', () => {
  const schemaStart = source.indexOf('CREATE TABLE IF NOT EXISTS vibe_order_attribution(');
  const schema = source.slice(schemaStart, schemaStart + 1800);
  assert.match(schema, /order_item_id UUID NOT NULL REFERENCES order_items\(id\)/);
  assert.match(schema, /UNIQUE\(order_item_id\)/);
  assert.match(source, /async function reconcileVibeOrderAttributionV150E/);
  assert.match(source, /FROM orders WHERE id=\$1/);
  assert.match(source, /r\.status='PROCESSED'/);
  assert.match(source, /SELECT \* FROM vibe_order_attribution WHERE order_id=\$1 FOR UPDATE/);
  assert.match(source, /INSERT INTO vibe_commerce_conversion_events\([\s\S]*?metadata\)/,
    'the server settlement writer remains available for historical/non-dashboard compatibility');
  assert.doesNotMatch(source, /DELETE FROM vibe_commerce_conversion_events/);
  assert.doesNotMatch(source, /UPDATE vibe_commerce_conversion_events/);
});
