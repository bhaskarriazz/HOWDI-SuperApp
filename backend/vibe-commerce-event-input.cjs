'use strict';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_METADATA_BYTES = 4 * 1024;
const MAX_EVENT_AMOUNT = 1_000_000;
const MAX_PLAYBACK_MS = 60 * 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_TYPES = Object.freeze({
  bundle: new Set(['impression', 'open', 'add_to_cart', 'checkout', 'purchase']),
  recommendation: new Set(['impression', 'open', 'wishlist', 'add_to_cart', 'dismiss']),
  conversion: new Set(['purchase', 'checkout', 'lead', 'booking']),
  pin: new Set(['pin_impression', 'pin_open', 'pin_dismiss', 'pin_auto_open']),
  commerce: new Set(['impression', 'open', 'wishlist', 'add_to_cart', 'checkout', 'purchase', 'share_product', 'buy_now']),
});
const BODY_KEYS = Object.freeze({
  bundle: new Set(['bundleId', 'vibeId', 'eventType', 'cartValue', 'metadata']),
  recommendation: new Set(['sessionId', 'vibeId', 'linkId', 'sourceProductId', 'productId', 'recommendationType', 'eventType', 'rank', 'score', 'metadata']),
  conversion: new Set(['vibeId', 'linkId', 'entityType', 'entityId', 'conversionType', 'quantity', 'grossAmount', 'netAmount', 'orderReference', 'metadata']),
  pin: new Set(['linkId', 'eventType', 'playbackMs', 'metadata']),
  commerce: new Set(['eventType', 'linkId', 'entityType', 'entityId', 'sessionId', 'quantity', 'amount', 'orderReference', 'playbackMs', 'metadata']),
});
const METADATA_SCHEMA = Object.freeze({
  bundle: Object.freeze({ source: 'text', placement: 'text', campaign: 'text', experiment: 'text' }),
  recommendation: Object.freeze({ source: 'text', placement: 'text', experiment: 'text', algorithm: 'text' }),
  conversion: Object.freeze({ source: 'text', campaign: 'text', channel: 'text', content: 'text' }),
  pin: Object.freeze({ source: 'text', placement: 'text', interaction: 'interaction', playback_ms: 'duration' }),
  commerce: Object.freeze({ source: 'text', placement: 'text', interaction: 'interaction', watch_ms: 'duration' }),
});
const INTERACTIONS = new Set(['tap', 'keyboard', 'swipe', 'auto']);

function invalid() {
  return { ok: false, code: 'INVALID_EVENT_PAYLOAD' };
}

function requestTooLargeError() {
  const error = new Error('Request too large');
  error.code = 'REQUEST_TOO_LARGE';
  error.statusCode = 413;
  return error;
}

// Route-scoped body reader for the five Vibes event endpoints. Unlike the
// legacy global reader, it drains an oversized request without destroying the
// socket so the route can return an HTTP 413 response. It never retains bytes
// after the configured limit is crossed.
function readBoundedJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError('maxBytes must be a positive safe integer');
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    let tooLarge = false;
    let settled = false;
    const chunks = [];

    req.on('data', (chunk) => {
      if (tooLarge) return;
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += bytes.length;
      if (totalBytes > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        settled = true;
        reject(requestTooLargeError());
        return;
      }
      chunks.push(bytes);
    });

    req.on('end', () => {
      if (tooLarge) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const error = new Error('Invalid JSON');
        error.code = 'INVALID_JSON';
        reject(error);
      }
    });

    req.on('error', (error) => {
      if (!settled) reject(error);
    });
  });
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function optionalString(value, max, { uuid = false, nonEmpty = false } = {}) {
  if (value == null) return { ok: true, value: null };
  if (typeof value !== 'string' || value.length > max || (nonEmpty && value.length === 0)) return { ok: false };
  if (uuid && !UUID_RE.test(value)) return { ok: false };
  return { ok: true, value };
}

function optionalIdentifier(value, max, { nonEmpty = false } = {}) {
  if (value == null) return { ok: true, value: null };
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) return { ok: false };
    value = String(value);
  }
  return optionalString(value, max, { nonEmpty });
}

function optionalNumber(value, min, max, { integer = false } = {}) {
  if (value == null) return { ok: true, value: null };
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) return { ok: false };
  return { ok: true, value };
}

function metadataFor(kind, raw, viewerId) {
  if (raw == null) raw = {};
  if (!isRecord(raw)) return null;
  const schema = METADATA_SCHEMA[kind];
  const safe = {};
  for (const [key, value] of Object.entries(raw)) {
    const type = schema[key];
    if (!type) return null;
    if (type === 'interaction') {
      if (typeof value !== 'string' || !INTERACTIONS.has(value)) return null;
      safe[key] = value;
    } else if (type === 'duration') {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_PLAYBACK_MS) return null;
      safe[key] = value;
    } else if (type === 'text' && typeof value === 'string' && value.length <= 160) {
      safe[key] = value;
    } else {
      return null;
    }
  }
  const metadata = {
    ...safe,
    _howdi: {
      schema_version: 1,
      event_origin: viewerId ? 'authenticated_client' : 'anonymous_client',
      identity_verified: Boolean(viewerId),
      commerce_verified: false,
    },
  };
  if (Buffer.byteLength(JSON.stringify(metadata), 'utf8') > MAX_METADATA_BYTES) return null;
  return metadata;
}

function parseVibeCommerceEvent(kind, body, viewerId = null) {
  const allowedBodyKeys = BODY_KEYS[kind];
  if (!allowedBodyKeys || !isRecord(body)) return invalid();
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) return invalid();
  if (Object.keys(body).some((key) => !allowedBodyKeys.has(key))) return invalid();

  const metadata = metadataFor(kind, body.metadata, viewerId);
  if (!metadata) return invalid();
  const viewerUserId = viewerId == null || String(viewerId) === '' ? null : String(viewerId);
  const eventType = body.eventType == null ? null : String(body.eventType);
  if (eventType != null && !EVENT_TYPES[kind].has(eventType)) return invalid();
  const result = { ok: true, viewerUserId, metadata };

  if (kind === 'bundle') {
    const bundleId = optionalString(body.bundleId, 36, { uuid: true });
    const vibeId = optionalString(body.vibeId, 36, { uuid: true });
    const cartValue = optionalNumber(body.cartValue, 0, MAX_EVENT_AMOUNT);
    if (!bundleId.ok || !vibeId.ok || !cartValue.ok) return invalid();
    result.bundleId = bundleId.value;
    result.vibeId = vibeId.value;
    result.eventType = eventType || 'impression';
    result.cartValue = viewerUserId ? cartValue.value : null;
    if (!viewerUserId && result.eventType === 'purchase') result.eventType = 'purchase_unverified';
  } else if (kind === 'recommendation') {
    const sessionId = optionalString(body.sessionId, 180);
    const vibeId = optionalString(body.vibeId, 36, { uuid: true });
    const linkId = optionalString(body.linkId, 36, { uuid: true });
    const sourceProductId = optionalIdentifier(body.sourceProductId, 120);
    const productId = optionalIdentifier(body.productId, 120, { nonEmpty: true });
    const rank = optionalNumber(body.rank, 1, 1000, { integer: true });
    const score = optionalNumber(body.score, 0, 1000);
    const recommendationType = body.recommendationType == null ? { ok: true, value: 'DISCOVERY' } :
      (['SIMILAR_STYLE', 'CREATOR_CROSS_SELL', 'DISCOVERY'].includes(body.recommendationType) ? { ok: true, value: body.recommendationType } : { ok: false });
    if (!sessionId.ok || !vibeId.ok || !linkId.ok || !sourceProductId.ok || !productId.ok || !rank.ok || !score.ok || !recommendationType.ok || !productId.value) return invalid();
    result.sessionId = sessionId.value;
    result.vibeId = vibeId.value;
    result.linkId = linkId.value;
    result.sourceProductId = sourceProductId.value;
    result.productId = productId.value;
    result.recommendationType = recommendationType.value;
    result.eventType = eventType || 'impression';
    result.rank = rank.value;
    result.score = score.value;
  } else if (kind === 'conversion') {
    const vibeId = optionalString(body.vibeId, 36, { uuid: true });
    const linkId = optionalString(body.linkId, 36, { uuid: true });
    const entityType = body.entityType == null ? 'product' : body.entityType;
    const entityId = optionalIdentifier(body.entityId, 120);
    const conversionType = body.conversionType == null ? 'purchase' : body.conversionType;
    const quantity = optionalNumber(body.quantity, 1, 1000, { integer: true });
    const grossAmount = optionalNumber(body.grossAmount, 0, MAX_EVENT_AMOUNT);
    const netAmount = optionalNumber(body.netAmount, 0, MAX_EVENT_AMOUNT);
    const orderReference = optionalString(body.orderReference, 180);
    if (!vibeId.ok || !linkId.ok || !['product', 'service', 'course', 'event', 'booking'].includes(entityType) || !entityId.ok ||
      !EVENT_TYPES.conversion.has(conversionType) || !quantity.ok || !grossAmount.ok || !netAmount.ok || !orderReference.ok) return invalid();
    result.vibeId = vibeId.value;
    result.linkId = linkId.value;
    result.entityType = entityType;
    result.entityId = entityId.value || '';
    result.conversionType = !viewerUserId && conversionType === 'purchase' ? 'purchase_unverified' : conversionType;
    result.quantity = viewerUserId ? quantity.value : null;
    result.grossAmount = viewerUserId ? grossAmount.value : null;
    result.netAmount = viewerUserId ? netAmount.value : null;
    result.orderReference = viewerUserId ? orderReference.value : null;
  } else if (kind === 'pin') {
    const linkId = optionalString(body.linkId, 36, { uuid: true });
    const playbackMs = optionalNumber(body.playbackMs, 0, MAX_PLAYBACK_MS, { integer: true });
    if (!linkId.ok || !playbackMs.ok) return invalid();
    result.linkId = linkId.value;
    result.eventType = eventType || 'pin_open';
    result.playbackMs = playbackMs.value;
  } else if (kind === 'commerce') {
    const linkId = optionalString(body.linkId, 36, { uuid: true });
    const entityType = body.entityType == null ? 'product' : body.entityType;
    const entityId = optionalIdentifier(body.entityId, 120);
    const sessionId = optionalString(body.sessionId, 160);
    const quantity = optionalNumber(body.quantity, 1, 1000, { integer: true });
    const amount = optionalNumber(body.amount, 0, MAX_EVENT_AMOUNT);
    const orderReference = optionalString(body.orderReference, 180);
    const playbackMs = optionalNumber(body.playbackMs, 0, MAX_PLAYBACK_MS, { integer: true });
    if (!linkId.ok || !['product', 'service', 'course', 'event'].includes(entityType) || !entityId.ok || !sessionId.ok ||
      !quantity.ok || !amount.ok || !orderReference.ok || !playbackMs.ok) return invalid();
    result.linkId = linkId.value;
    result.eventType = eventType === 'buy_now' ? 'open' : (eventType || 'open');
    if (!viewerUserId && result.eventType === 'purchase') result.eventType = 'purchase_unverified';
    result.entityType = entityType;
    result.entityId = entityId.value || '';
    result.sessionId = sessionId.value;
    result.quantity = !viewerUserId && result.eventType === 'purchase_unverified' ? null : quantity.value;
    result.amount = viewerUserId ? amount.value : null;
    result.orderReference = viewerUserId ? orderReference.value : null;
  }

  return result;
}

module.exports = { MAX_BODY_BYTES, MAX_METADATA_BYTES, parseVibeCommerceEvent, readBoundedJsonBody };
