'use strict';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_BODY_READ_MS = 15 * 1000;
const MAX_METADATA_BYTES = 4 * 1024;
const MAX_EVENT_AMOUNT = 1_000_000;
const MAX_PLAYBACK_MS = 60 * 60 * 1000;
const BODY_ERROR_MARKER = Symbol('vibe-commerce-body-error');
const BODY_ERROR_RESPONSES = Object.freeze({
  REQUEST_TOO_LARGE: { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the 16 KiB limit.' },
  REQUEST_BODY_TIMEOUT: { status: 408, code: 'REQUEST_BODY_TIMEOUT', message: 'Request body timed out.' },
  INVALID_JSON: { status: 400, code: 'INVALID_JSON', message: 'Invalid request body.' },
  REQUEST_BODY_READ_ERROR: { status: 400, code: 'REQUEST_BODY_ERROR', message: 'Invalid request body.' },
});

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

function requestBodyError(code, message, statusCode) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  Object.defineProperty(error, BODY_ERROR_MARKER, { value: true });
  return error;
}

function getVibeCommerceBodyErrorResponse(error) {
  if (!error || error[BODY_ERROR_MARKER] !== true) return null;
  if (error.code === 'REQUEST_ABORTED' && error.statusCode === 400) return { aborted: true };
  const response = BODY_ERROR_RESPONSES[error.code];
  if (!response || error.statusCode !== response.status) return null;
  return response;
}

function sendVibeCommerceBodyError(req, res, error, sendJSON) {
  const response = getVibeCommerceBodyErrorResponse(error);
  if (!response) throw error;
  if (response.aborted) return { ok: false };

  const socket = req.socket || res.socket;
  if (!socket || socket.destroyed || res.destroyed || res.writableEnded) return { ok: false };
  if (res.headersSent) {
    socket.destroy();
    return { ok: false };
  }

  let closeTimer;
  const closeAfterResponse = () => {
    clearTimeout(closeTimer);
    if (!socket.destroyed) socket.destroy();
  };
  res.shouldKeepAlive = false;
  res.setHeader('Connection', 'close');
  res.once('finish', closeAfterResponse);
  res.once('close', closeAfterResponse);
  closeTimer = setTimeout(closeAfterResponse, 1000);
  try {
    sendJSON(res, response.status, { status: 'error', code: response.code, message: response.message });
  } catch {
    closeAfterResponse();
  }
  return { ok: false };
}

// Route-scoped body reader for the five Vibes event endpoints. It has a fixed
// absolute deadline and stops reading immediately on overflow; the route then
// sends the appropriate error response and closes the connection.
function readBoundedJsonBody(req, maxBytes = MAX_BODY_BYTES, { timeoutMs = MAX_BODY_READ_MS } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError('maxBytes must be a positive safe integer');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new TypeError('timeoutMs must be a positive safe integer');
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    let settled = false;
    let ended = false;
    let timer;
    const chunks = [];

    const onData = (chunk) => {
      if (settled) return;
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += bytes.length;
      if (totalBytes > maxBytes) {
        finish(requestBodyError('REQUEST_TOO_LARGE', 'Request too large', 413));
        return;
      }
      chunks.push(bytes);
    };

    const onEnd = () => {
      ended = true;
      if (settled) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        finish(null, raw ? JSON.parse(raw) : {});
      } catch {
        finish(requestBodyError('INVALID_JSON', 'Invalid JSON', 400));
      }
    };

    const lateErrorGuard = () => {};
    const removeLateErrorGuard = () => req.removeListener('error', lateErrorGuard);
    const onError = () => finish(requestBodyError('REQUEST_BODY_READ_ERROR', 'Unable to read request body', 400));
    const onAborted = () => finish(requestBodyError('REQUEST_ABORTED', 'Request aborted', 400));
    const onClose = () => {
      if (!ended) onAborted();
      removeLateErrorGuard();
    };
    function cleanupReaderListeners() {
      clearTimeout(timer);
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
      req.removeListener('close', onClose);
    }
    function finish(error, value) {
      if (settled) return;
      settled = true;
      cleanupReaderListeners();
      chunks.length = 0;
      if (error) {
        if (typeof req.pause === 'function') req.pause();
        // A failed read is followed by a route response and socket close. Keep
        // one temporary error sink until that close so late socket errors are
        // consumed after the body listeners have been removed.
        if (typeof req.once === 'function') {
          req.once('error', lateErrorGuard);
          req.once('close', removeLateErrorGuard);
        }
        reject(error);
      } else {
        resolve(value);
      }
    }

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
    req.on('close', onClose);
    timer = setTimeout(() => finish(requestBodyError('REQUEST_BODY_TIMEOUT', 'Request body timed out', 408)), timeoutMs);
    if (typeof req.resume === 'function') req.resume();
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
    const clientReportedPurchase = result.eventType === 'purchase';
    if (clientReportedPurchase) result.eventType = 'purchase_unverified';
    result.cartValue = viewerUserId && !clientReportedPurchase ? cartValue.value : null;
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
    const clientReportedPurchase = conversionType === 'purchase';
    result.conversionType = clientReportedPurchase ? 'purchase_unverified' : conversionType;
    result.quantity = viewerUserId && !clientReportedPurchase ? quantity.value : null;
    result.grossAmount = viewerUserId && !clientReportedPurchase ? grossAmount.value : null;
    result.netAmount = viewerUserId && !clientReportedPurchase ? netAmount.value : null;
    result.orderReference = viewerUserId && !clientReportedPurchase ? orderReference.value : null;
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
    const clientReportedPurchase = result.eventType === 'purchase';
    if (clientReportedPurchase) result.eventType = 'purchase_unverified';
    result.entityType = entityType;
    result.entityId = entityId.value || '';
    result.sessionId = sessionId.value;
    result.quantity = viewerUserId && !clientReportedPurchase ? quantity.value : null;
    result.amount = viewerUserId && !clientReportedPurchase ? amount.value : null;
    result.orderReference = viewerUserId && !clientReportedPurchase ? orderReference.value : null;
  }

  return result;
}

module.exports = {
  MAX_BODY_BYTES,
  MAX_BODY_READ_MS,
  MAX_METADATA_BYTES,
  getVibeCommerceBodyErrorResponse,
  parseVibeCommerceEvent,
  readBoundedJsonBody,
  sendVibeCommerceBodyError,
};
