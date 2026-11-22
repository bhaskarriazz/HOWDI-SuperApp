'use strict';

const crypto = require('node:crypto');

const ROUTE = '/api/contact-us';
const CATEGORIES = Object.freeze(['account', 'orders', 'safety', 'privacy', 'other']);
const fault = (status, code, message) => Object.assign(new Error(message), { status, code });
const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';

function contactUsConfigFromEnv(env = process.env) {
  const origins = String(env.HOWDI_CONTACT_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
  const retentionDays = Number(env.HOWDI_CONTACT_RETENTION_DAYS);
  const maxPerHour = Number(env.HOWDI_CONTACT_RATE_LIMIT_PER_HOUR);
  const privacyNoticeVersion = String(env.HOWDI_CONTACT_PRIVACY_NOTICE_VERSION || '').trim();
  const queueId = String(env.HOWDI_CONTACT_QUEUE_ID || '').trim();
  const rateLimitSecret = String(env.HOWDI_CONTACT_RATE_LIMIT_SECRET || '');
  const originsValid = origins.length > 0 && origins.every((origin) => {
    try { const parsed = new URL(origin); return parsed.origin === origin && ['http:', 'https:'].includes(parsed.protocol); }
    catch { return false; }
  });
  const valid = env.HOWDI_CONTACT_ENABLED === 'true' && originsValid &&
    Number.isSafeInteger(retentionDays) && retentionDays >= 1 && retentionDays <= 3650 &&
    Number.isSafeInteger(maxPerHour) && maxPerHour >= 1 && maxPerHour <= 100 &&
    /^[A-Za-z0-9._-]{1,40}$/.test(privacyNoticeVersion) && /^[A-Z][A-Z0-9_-]{2,39}$/.test(queueId) && rateLimitSecret.length >= 32;
  return Object.freeze({ enabled: valid, origins: Object.freeze(originsValid ? origins : []), retentionDays, maxPerHour,
    privacyNoticeVersion, queueId, rateLimitSecret });
}

function validateContactBody(body, config) {
  const allowed = new Set(['name', 'email', 'category', 'subject', 'message', 'consent', 'privacy_notice_version']);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !allowed.has(key))) {
    throw fault(400, 'CONTACT_INVALID_FIELDS', 'Remove unsupported fields and try again.');
  }
  const value = {
    name: clean(body.name, 80),
    email: clean(body.email, 254).toLowerCase(),
    category: clean(body.category, 24).toLowerCase(),
    subject: clean(body.subject, 120),
    message: clean(body.message, 3000),
  };
  if (!value.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || !CATEGORIES.includes(value.category) ||
      value.subject.length < 3 || value.message.length < 10 || body.consent !== true || body.privacy_notice_version !== config.privacyNoticeVersion) {
    throw fault(400, 'CONTACT_INVALID_INPUT', 'Check the contact details, category, message and current privacy acknowledgement.');
  }
  return value;
}

function createContactUsRoutes({ getBody, sendJSON, config, getIdentity, rateLimiter, submitContact, audit, now = () => new Date() }) {
  async function handle(req, res, url) {
    if ((url?.pathname || String(req.url || '').split('?', 1)[0]) !== ROUTE) return false;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'POST') {
      sendJSON(res, 405, { status: 'error', code: 'METHOD_NOT_ALLOWED', message: 'Use POST to submit a contact request.' });
      return true;
    }
    if (!config?.enabled || typeof getBody !== 'function' || typeof sendJSON !== 'function' || typeof getIdentity !== 'function' ||
        typeof rateLimiter?.consume !== 'function' || typeof submitContact !== 'function' || typeof audit !== 'function') {
      sendJSON(res, 503, { status: 'error', code: 'CONTACT_UNAVAILABLE', message: 'Contact submissions are not enabled because durable routing, abuse controls, retention and audit are not configured.' });
      return true;
    }

    try {
      const origin = String(req.headers?.origin || '');
      if (!config.origins.includes(origin)) throw fault(403, 'CONTACT_ORIGIN_DENIED', 'This origin cannot submit contact requests.');
      const key = String(req.headers?.['idempotency-key'] || '');
      if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) throw fault(400, 'CONTACT_IDEMPOTENCY_REQUIRED', 'A valid submission key is required.');
      const body = validateContactBody(await getBody(req), config);
      const identity = await getIdentity(req);
      const remoteAddress = String(req.socket?.remoteAddress || '');
      if (!remoteAddress) throw fault(503, 'CONTACT_RATE_LIMIT_UNAVAILABLE', 'Contact submissions are temporarily unavailable.');
      const principal = identity?.customerId ? `customer:${identity.customerId}` : `network:${remoteAddress}`;
      const rateKey = crypto.createHmac('sha256', config.rateLimitSecret).update(`contact-us\0${principal}`).digest('hex');
      const rate = await rateLimiter.consume({ key: rateKey, max: config.maxPerHour, windowSeconds: 3600 });
      if (!rate || rate.allowed !== true) throw fault(rate ? 429 : 503, rate ? 'CONTACT_RATE_LIMITED' : 'CONTACT_RATE_LIMIT_UNAVAILABLE', rate ? 'Too many contact requests. Try again later.' : 'Contact submissions are temporarily unavailable.');

      const instant = now();
      const retainUntil = new Date(instant.getTime() + config.retentionDays * 86400000).toISOString();
      const idempotencyHash = crypto.createHmac('sha256', config.rateLimitSecret).update(`contact-idempotency\0${key}`).digest('hex');
      const submission = await submitContact({
        queueId: config.queueId,
        idempotencyHash,
        identity: identity?.customerId ? { kind: 'customer', customerId: String(identity.customerId) } : { kind: 'guest', customerId: null },
        contact: body,
        retainUntil,
      });
      if (submission?.uncertain === true || submission?.durable !== true) {
        throw fault(503, 'CONTACT_SUBMISSION_UNCONFIRMED', 'Submission status could not be confirmed. Retry using the same submission key; no delivery is claimed.');
      }
      if (!/^CT-[A-Z0-9]{8,16}$/.test(String(submission.ticketReference || '')) ||
          !Number.isFinite(Date.parse(submission.acceptedAt)) || submission.status !== 'RECEIVED') {
        throw fault(503, 'CONTACT_ACK_INVALID', 'Submission status could not be confirmed. Retry using the same submission key; no delivery is claimed.');
      }
      const requestFingerprint = crypto.createHash('sha256').update(JSON.stringify([body.category, body.subject, body.message])).digest('hex');
      await audit({ event: 'CONTACT_US_DURABLY_RECEIVED', category: body.category, identityKind: identity?.customerId ? 'customer' : 'guest',
        ticketReference: submission.ticketReference, duplicate: submission.duplicate === true, requestFingerprint });
      sendJSON(res, 202, { status: 'success', acknowledgement: 'received', ticket_reference: submission.ticketReference, duplicate: submission.duplicate === true });
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 503;
      const code = typeof error?.code === 'string' ? error.code : 'CONTACT_SUBMISSION_UNAVAILABLE';
      const message = status === 503 && code === 'CONTACT_SUBMISSION_UNAVAILABLE'
        ? 'Submission status could not be confirmed. Retry using the same submission key; no delivery is claimed.'
        : String(error?.message || 'Contact submissions are temporarily unavailable.');
      sendJSON(res, status, { status: 'error', code, message });
    }
    return true;
  }

  return { handle };
}

module.exports = { ROUTE, CATEGORIES, contactUsConfigFromEnv, validateContactBody, createContactUsRoutes };
