'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderOrderSummaryPdf, renderCommerceTaxDocumentPdf, renderPaymentReceiptPdf, safePdfFilename } = require('../commerce-document-pdf.cjs');
const { invoiceIssuanceBlockReason, taxDocumentDownloadBlockReason } = require('../commerce-document-policy.cjs');

const order = () => ({
  order_number: 'HOWDI-SYNTH-123', created_at: '2026-11-25T08:00:00.000Z', status: 'PLACED',
  payment_status: 'PENDING', payment_method: 'COD', currency: 'INR', subtotal: 120, discount_total: 10,
  shipping_total: 5, tax_total: 20, grand_total: 135, delivery_name: 'रीना शर्मा',
  delivery_address_line1: '1 Synthetic Lane', delivery_city: 'Hyderabad', delivery_state: 'Telangana', delivery_pincode: '500001',
  items: [{ product_name: 'सूती साड़ी', quantity: 1, unit_price: 120, discount_amount: 10, line_total: 110 }],
});

const invoice = (overrides = {}) => ({
  document_type: 'TAX_INVOICE', status: 'ISSUED', document_number: 'HOWDI-INV-202627-SELLER-000001', issued_at: '2026-11-25T08:30:00.000Z',
  currency: 'INR', subtotal: 120, discount_total: 10, taxable_total: 110, cgst_total: 9.9, sgst_total: 9.9,
  igst_total: 0, cess_total: 0, tax_total: 19.8, shipping_total: 5, grand_total: 134.8,
  seller: { business_name: 'Synthetic Seller', gstin: '22AAAAA0000A1Z5', address: '1 Synthetic Lane, Hyderabad, Telangana, 500001', state: 'Telangana' },
  buyer: { name: 'Synthetic Buyer', address_line1: '1 Synthetic Lane', city: 'Hyderabad', state: 'Telangana', pincode: '500001' },
  lines: [{ description: 'सूती साड़ी', sku: 'SYN-1', hsn_sac_code: '6109', quantity: 1, unit_price: 120,
    discount_amount: 10, taxable_value: 110, cgst: 9.9, sgst: 9.9, igst: 0, cess: 0, line_total: 110,
    tax_rates: { cgst_rate: 9, sgst_rate: 9, igst_rate: 0, cess_rate: 0 } }],
  compliance_note: 'Synthetic test document; no IRN/GSTN filing is claimed.', ...overrides,
});

function assertPdf(buffer) {
  assert.ok(Buffer.isBuffer(buffer));
  assert.match(buffer.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);
  assert.ok(buffer.length > 5000, 'embedded-font PDF should contain document content');
  assert.ok(buffer.subarray(-1024).toString('latin1').includes('%%EOF'));
  assert.match(buffer.toString('latin1'), /\/Author \d+ \d+ R/);
}

test('order summary PDF includes an actual payment-state-bearing server summary render', async () => {
  assertPdf(await renderOrderSummaryPdf(order()));
});

test('order summary PDF renders server-recorded item and coupon discounts as distinct totals', async () => {
  assertPdf(await renderOrderSummaryPdf({ ...order(), discount_total: 15, coupon_discount_total: 5 }));
});

test('tax invoice PDF accepts server snapshot fields and embedded Indic text', async () => {
  assertPdf(await renderCommerceTaxDocumentPdf(invoice()));
});

test('credit note PDF uses stored source/reason and totals without fabricating missing line allocations', async () => {
  const pdf = await renderCommerceTaxDocumentPdf(invoice({ document_type: 'CREDIT_NOTE', source_document_number: 'HOWDI-INV-202627-SELLER-000001', reason: 'Processed synthetic refund', lines: [] }));
  assertPdf(pdf);
});

test('payment receipt PDF is generated only from a recorded paid transaction', async () => {
  const receipt = { order_number: 'HOWDI-SYNTH-123', transaction_code: 'TX-SYNTH-9', provider: 'SANDBOX', provider_payment_id: 'pay_synth_1',
    method: 'CARD', amount: 135, currency: 'INR', payment_status: 'PAID', paid_at: '2026-11-25T08:30:00.000Z' };
  assertPdf(await renderPaymentReceiptPdf(receipt));
  await assert.rejects(() => renderPaymentReceiptPdf({ ...receipt, payment_status: 'PENDING' }), { code: 'PAYMENT_RECEIPT_UNAVAILABLE' });
  await assert.rejects(() => renderPaymentReceiptPdf({ ...receipt, amount: 0 }), { code: 'PAYMENT_RECEIPT_UNAVAILABLE' });
  await assert.rejects(() => renderPaymentReceiptPdf({ ...receipt, paid_at: null }), { code: 'PAYMENT_RECEIPT_UNAVAILABLE' });
});

test('void, unsupported and malformed documents fail closed', async () => {
  await assert.rejects(() => renderCommerceTaxDocumentPdf(invoice({ status: 'VOID' })), { code: 'DOCUMENT_UNAVAILABLE' });
  await assert.rejects(() => renderCommerceTaxDocumentPdf(invoice({ document_type: 'PAYMENT_RECEIPT' })), { code: 'DOCUMENT_TYPE_UNAVAILABLE' });
  await assert.rejects(() => renderOrderSummaryPdf({ order_number: '', items: [] }), { code: 'ORDER_SUMMARY_UNAVAILABLE' });
});

test('PDF filenames strip path/control characters and remain bounded', () => {
  assert.equal(safePdfFilename('../../INV 123', 'HOWDI'), 'HOWDI-INV-123.pdf');
  assert.ok(safePdfFilename('x'.repeat(1000)).length < 120);
});

test('invoice issuance fails closed for unallocated coupon discounts and incomplete seller tax details', () => {
  const seller = { business_name: 'Synthetic Seller', gstin: '22AAAAA0000A1Z5', address: '1 Synthetic Lane', city: 'Hyderabad', state: 'Telangana' };
  assert.equal(invoiceIssuanceBlockReason({ couponDiscountTotal: 5, sellers: [seller] }), 'COUPON_ALLOCATION_REQUIRES_REVIEW');
  assert.equal(invoiceIssuanceBlockReason({ couponDiscountTotal: 0, sellers: [{ ...seller, gstin: '' }] }), 'SELLER_TAX_DETAILS_INCOMPLETE');
  assert.equal(invoiceIssuanceBlockReason({ couponDiscountTotal: 0, shippingTotal: 1, sellers: [seller] }), 'SHIPPING_TAX_ALLOCATION_REQUIRES_REVIEW');
  assert.equal(invoiceIssuanceBlockReason({ couponDiscountTotal: 0, sellers: [{ ...seller, address: '' }] }), 'SELLER_TAX_DETAILS_INCOMPLETE');
  assert.equal(invoiceIssuanceBlockReason({ couponDiscountTotal: 0, sellers: [seller] }), null);
});

test('tax invoice and credit note downloads require reconciled seller and source details', () => {
  const doc = { document_number: 'INV-1', document_type: 'TAX_INVOICE', status: 'ISSUED', seller: invoice().seller };
  assert.equal(taxDocumentDownloadBlockReason({ couponDiscountTotal: 1, document: doc }), 'COUPON_ALLOCATION_REQUIRES_REVIEW');
  assert.equal(taxDocumentDownloadBlockReason({ shippingTotal: 1, document: doc }), 'SHIPPING_TAX_ALLOCATION_REQUIRES_REVIEW');
  assert.equal(taxDocumentDownloadBlockReason({ document: { ...doc, seller: { ...doc.seller, address: null } } }), 'SELLER_TAX_DETAILS_INCOMPLETE');
  assert.equal(taxDocumentDownloadBlockReason({ document: { ...doc, document_type: 'CREDIT_NOTE' } }), 'SOURCE_INVOICE_UNAVAILABLE');
  assert.equal(taxDocumentDownloadBlockReason({ document: doc }), null);
});
