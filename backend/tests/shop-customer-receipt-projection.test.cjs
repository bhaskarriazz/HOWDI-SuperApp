'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('fresh owner-scoped order reads project persisted customer receipt events into the fulfillment timeline', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const receipt = fs.readFileSync(path.join(__dirname, '..', 'shop-customer-receipt.cjs'), 'utf8');
  const readModel = source.slice(source.indexOf('async function customerFulfillmentTimelineV153T'), source.indexOf('async function transitionShipmentV153T'));
  const orderReader = source.slice(source.indexOf('async function customerOrderReadV153G'), source.indexOf('async function customerPaymentReceiptReadV153G'));
  assert.match(readModel, /SELECT 1 FROM orders WHERE id=\$1 AND user_id=\$2/);
  assert.match(readModel, /SELECT event_type,from_status,to_status,note,created_at FROM commerce_fulfillment_events WHERE shipment_id=\$1 AND customer_visible=TRUE/);
  assert.match(readModel, /events:events\.map\(e=>\(\{type:e\.event_type/);
  assert.match(orderReader, /safe\.fulfillment=await customerFulfillmentTimelineV153T\(client,order\.id,userId\)/);
  assert.match(receipt, /event_type='CUSTOMER_RECEIPT_CONFIRMED'[\s\S]{0,400}actor_type='customer'/);
});
