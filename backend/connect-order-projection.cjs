'use strict';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARD_KEYS = new Set(['kind', 'version', 'domain', 'record_type', 'reference', 'label', 'destination', 'visibility', 'requires_server_projection']);

function normalizeOrderReferenceCard(card) {
  if (!card || typeof card !== 'object' || Array.isArray(card) || Object.keys(card).some((key) => !CARD_KEYS.has(key))) {
    return { ok: false, code: 'INVALID_COMMERCE_CARD' };
  }
  const ref = typeof card.reference === 'string' ? card.reference.trim() : '';
  const destination = card.destination;
  const params = destination?.params;
  if (card.kind !== 'commerce-card' || card.version !== 1 || card.domain !== 'shop' ||
      card.record_type !== 'order_reference' || !UUID.test(ref) ||
      card.visibility !== 'recipient_projection_required' || card.requires_server_projection !== true ||
      !destination || destination.area !== 'shop' || destination.screen !== 'SH06' ||
      !params || typeof params !== 'object' || Array.isArray(params) || params.orderId !== ref ||
      Object.keys(destination).some((key) => !['area', 'screen', 'params'].includes(key)) ||
      Object.keys(params).some((key) => key !== 'orderId')) {
    return { ok: false, code: 'INVALID_COMMERCE_CARD' };
  }
  // Client label and navigation data are intentionally discarded. Only the
  // order reference survives, and every read is re-authorized server-side.
  return { ok: true, orderId: ref, metadata: Object.freeze({
    kind: 'commerce-card', version: 1, domain: 'shop', record_type: 'order_reference',
    visibility: 'recipient_projection_required', requires_server_projection: true, reference: ref,
  }) };
}

function isOrderReferenceMetadata(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
    value.kind === 'commerce-card' && value.version === 1 && value.domain === 'shop' &&
    value.record_type === 'order_reference' && UUID.test(String(value.reference || '')) &&
    value.visibility === 'recipient_projection_required' && value.requires_server_projection === true);
}

function publicCommerceMessageFields(row, viewerId) {
  if (String(row?.attachment_type || '').toUpperCase() !== 'COMMERCE_CARD') return null;
  const meta = row.attachment_meta && typeof row.attachment_meta === 'object' && !Array.isArray(row.attachment_meta)
    ? row.attachment_meta : {};
  const { reference: _privateOrderReference, ...safeMeta } = meta;
  return {
    attachment_data: null,
    attachment_meta: safeMeta,
    commerce_projection_available: Number(row.sender_user_id) !== Number(viewerId) && isOrderReferenceMetadata(meta),
  };
}

function projectRecipientOrder(order, items = []) {
  if (!order) return null;
  return {
    order_number: String(order.order_number || ''),
    status: String(order.status || ''),
    payment_status: String(order.payment_status || ''),
    placed_at: order.created_at || null,
    items: (Array.isArray(items) ? items : []).map((item) => ({
      name: String(item.product_name || ''),
    })).filter((item) => item.name),
  };
}

module.exports = { normalizeOrderReferenceCard, isOrderReferenceMetadata, publicCommerceMessageFields, projectRecipientOrder, UUID };
