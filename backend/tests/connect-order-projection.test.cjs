'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeOrderReferenceCard, isOrderReferenceMetadata, publicCommerceMessageFields, projectRecipientOrder } = require('../connect-order-projection.cjs');

const id = '123e4567-e89b-42d3-a456-426614174000';
const card = { kind: 'commerce-card', version: 1, domain: 'shop', record_type: 'order_reference', reference: id,
  label: 'My order', destination: { area: 'shop', screen: 'SH06', params: { orderId: id } },
  visibility: 'recipient_projection_required', requires_server_projection: true };

test('Shop order card stores only a validated opaque reference and server-projection flags', () => {
  const parsed = normalizeOrderReferenceCard(card);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.orderId, id);
  assert.deepEqual(parsed.metadata, { kind: 'commerce-card', version: 1, domain: 'shop', record_type: 'order_reference',
    visibility: 'recipient_projection_required', requires_server_projection: true, reference: id });
  assert.equal(normalizeOrderReferenceCard({ ...card, reference: '42' }).ok, false);
  assert.equal(normalizeOrderReferenceCard({ ...card, unexpected: 'PII' }).ok, false);
  assert.equal(isOrderReferenceMetadata(parsed.metadata), true);
});

test('recipient projection is allowlisted and does not expose internal order or customer fields', () => {
  const dto = projectRecipientOrder({ id, user_id: 7, order_number: 'HD-100', status: 'PLACED', payment_status: 'PAID',
    delivery_address_line1: 'private', delivery_phone: 'private', created_at: '2026-11-20T00:00:00Z' }, [{ product_name: 'Tote', quantity: 99, id }]);
  assert.deepEqual(dto, { order_number: 'HD-100', status: 'PLACED', payment_status: 'PAID', placed_at: '2026-11-20T00:00:00Z', items: [{ name: 'Tote' }] });
  assert.doesNotMatch(JSON.stringify(dto), new RegExp(id));
  assert.doesNotMatch(JSON.stringify(dto), /delivery|user_id|quantity|private/);
});

test('public message card redacts its stored order UUID for both sender and recipient', () => {
  const fields = publicCommerceMessageFields({ attachment_type: 'COMMERCE_CARD', attachment_data: id,
    attachment_meta: normalizeOrderReferenceCard(card).metadata, sender_user_id: 5 }, 9);
  assert.equal(fields.attachment_data, null);
  assert.equal(fields.commerce_projection_available, true);
  assert.equal(Object.hasOwn(fields.attachment_meta, 'reference'), false);
  assert.doesNotMatch(JSON.stringify(fields), new RegExp(id));
  assert.equal(publicCommerceMessageFields({ attachment_type: 'COMMERCE_CARD', attachment_meta: normalizeOrderReferenceCard(card).metadata, sender_user_id: 5 }, 5).commerce_projection_available, false);
});

test('message send and read routes require server authorization and strip the order UUID from message DTOs', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /function publicConnectMessage\(row, viewerId\)[\s\S]*?publicCommerceMessageFields\(row,viewerId\)/);
  assert.match(source, /normalizeOrderReferenceCard\(cardInput\)/);
  assert.match(source, /SELECT 1 FROM orders WHERE id=\$1::uuid AND user_id=\$2/);
  assert.match(source, /Shop order cards are available only in a direct conversation/);
  assert.match(source, /commerce-projection[\s\S]{0,300}getSessionUserFromRequest\(req\)/);
  assert.match(source, /recipient_projection_required[\s\S]*?COUNT\(\*\).*conversation_id=c\.id/s);
  assert.match(source, /NOT EXISTS\(SELECT 1 FROM howdi_connect_profile_blocks/);
  assert.match(source, /orders o ON o\.id::text=m\.attachment_meta->>'reference' AND o\.user_id=m\.sender_user_id/);
});
