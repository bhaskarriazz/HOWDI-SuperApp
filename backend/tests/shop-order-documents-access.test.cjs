'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

test('order summary and tax document reads derive ownership from the active customer session', () => {
  assert.match(source, /async function customerOrderReadV153G\(client,orderId,userId\)\{\s*const order=\(await client\.query\(`SELECT \* FROM orders WHERE id=\$1 AND user_id=\$2 LIMIT 1`,\[orderId,userId\]\)\)/);
  assert.match(source, /const customerOrderSummaryPdfV153G[\s\S]{0,900}requireCustomerSessionV152X\(req\)[\s\S]{0,900}customerOrderReadV153G\(client,customerOrderSummaryPdfV153G\[1\],customer\.id\)/);
  assert.match(source, /async function customerTaxDocumentsV153Q\(client,orderId,userId\)\{\s*const own=\(await client\.query\(`SELECT coupon_discount_total,shipping_total FROM orders WHERE id=\$1 AND user_id=\$2`/);
});

test('payment receipt lookup requires an owned order and owner-bound, settled external transaction', () => {
  assert.match(source, /async function customerPaymentReceiptReadV153G\(client,orderId,userId\)\{\s*const order=\(await client\.query\(`SELECT id,order_number FROM orders WHERE id=\$1 AND user_id=\$2`/);
  assert.match(source, /FROM payment_transactions WHERE order_id=\$1 AND customer_user_id=\$2 AND source='CHECKOUT' AND provider<>'HOWDI'[\s\S]{0,220}AND status IN \('PAID','REFUND_PENDING','REFUNDED'\) AND paid_at IS NOT NULL AND NULLIF\(provider_payment_id,''\) IS NOT NULL/);
  assert.match(source, /customerPaymentReceiptPdfV153G[\s\S]{0,500}requireCustomerSessionV152X\(req\)[\s\S]{0,500}customerPaymentReceiptReadV153G\(client,customerPaymentReceiptPdfV153G\[1\],customer\.id\)/);
});

test('tax invoice and credit-note binary downloads reject void or unreconciled documents', () => {
  assert.match(source, /const taxDocumentPdfV153R[\s\S]{0,1400}customerTaxDocumentsV153Q\(client,taxDocumentPdfV153R\[1\],customer\.id\)[\s\S]{0,900}document\.download_available===false/);
  assert.match(source, /const printableDocumentV153R[\s\S]{0,900}doc\.download_available===false/);
});
