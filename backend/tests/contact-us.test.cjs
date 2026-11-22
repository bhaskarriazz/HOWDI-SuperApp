'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ROUTE, contactUsConfigFromEnv, createContactUsRoutes } = require('../contact-us.cjs');

const config = Object.freeze({ enabled: true, origins: ['https://beta.howdi.in'], retentionDays: 90, maxPerHour: 3,
  rateLimitSecret: 'test-only-contact-rate-key-0123456789', privacyNoticeVersion: 'notice-v1', queueId: 'SUPPORT_INTAKE' });
const body = Object.freeze({ name: 'Test Person', email: 'test@example.test', category: 'account', subject: 'Account help',
  message: 'Please help with this synthetic test request.', consent: true, privacy_notice_version: 'notice-v1' });
const req = () => ({ method: 'POST', url: ROUTE, headers: { origin: 'https://beta.howdi.in', 'idempotency-key': 'contact-request-key-0001' }, socket: { remoteAddress: '192.0.2.20' } });
const response = () => ({ setHeader() {} });
function harness(overrides = {}) {
  const calls = { rate: [], submissions: [], audits: [], responses: [] };
  const routes = createContactUsRoutes({
    config,
    getBody: async () => body,
    sendJSON: (res, status, data) => { calls.responses.push({ status, data }); },
    getIdentity: async () => null,
    rateLimiter: { consume: async (request) => { calls.rate.push(request); return { allowed: true }; } },
    submitContact: async (submission) => { calls.submissions.push(submission); return { durable: true, status: 'RECEIVED', ticketReference: 'CT-89ABCDEF0123', acceptedAt: '2026-11-22T10:00:00.000Z', duplicate: false }; },
    audit: async (event) => { calls.audits.push(event); },
    now: () => new Date('2026-11-22T10:00:00.000Z'),
    ...overrides,
  });
  return { calls, routes };
}

test('Contact Us config stays disabled unless origin, approved notice, retention, queue, rate limit and secret are set', () => {
  assert.equal(contactUsConfigFromEnv({}).enabled, false);
  const ready = contactUsConfigFromEnv({
    HOWDI_CONTACT_ENABLED: 'true', HOWDI_CONTACT_ALLOWED_ORIGINS: 'https://beta.howdi.in',
    HOWDI_CONTACT_PRIVACY_NOTICE_VERSION: 'notice-v1', HOWDI_CONTACT_RETENTION_DAYS: '90',
    HOWDI_CONTACT_QUEUE_ID: 'SUPPORT_INTAKE', HOWDI_CONTACT_RATE_LIMIT_PER_HOUR: '3',
    HOWDI_CONTACT_RATE_LIMIT_SECRET: 'test-only-contact-rate-key-0123456789',
  });
  assert.equal(ready.enabled, true);
  assert.equal(contactUsConfigFromEnv({ HOWDI_CONTACT_ENABLED: 'true', HOWDI_CONTACT_ALLOWED_ORIGINS: '*' }).enabled, false);
  assert.equal(contactUsConfigFromEnv({ HOWDI_CONTACT_ENABLED: 'true', HOWDI_CONTACT_ALLOWED_ORIGINS: 'https://beta.howdi.in',
    HOWDI_CONTACT_PRIVACY_NOTICE_VERSION: 'notice-v1', HOWDI_CONTACT_RETENTION_DAYS: '0', HOWDI_CONTACT_QUEUE_ID: 'SUPPORT_INTAKE',
    HOWDI_CONTACT_RATE_LIMIT_PER_HOUR: '3', HOWDI_CONTACT_RATE_LIMIT_SECRET: 'test-only-contact-rate-key-0123456789' }).enabled, false);
});

test('production route fails closed without durable queue, audit and abuse-control adapters', async () => {
  const calls = [];
  const routes = createContactUsRoutes({ config, sendJSON: (_res, status, data) => calls.push({ status, data }) });
  assert.equal(await routes.handle(req(), response(), new URL('https://api.howdi.in/api/contact-us')), true);
  assert.equal(calls[0].status, 503);
  assert.equal(calls[0].data.code, 'CONTACT_UNAVAILABLE');
});

test('only allowlisted browser origins may submit contact requests', async () => {
  const h = harness();
  const request = req(); request.headers.origin = 'https://attacker.example';
  await h.routes.handle(request, response(), new URL('https://api.howdi.in/api/contact-us'));
  assert.equal(h.calls.responses[0].status, 403);
  assert.equal(h.calls.submissions.length, 0);
  assert.equal(h.calls.audits.length, 0);
});

test('strict public payload rejects forged identity, unsupported fields, consent mismatch and category injection', async () => {
  for (const invalid of [
    { ...body, user_id: 'victim-id' },
    { ...body, category: 'payments' },
    { ...body, privacy_notice_version: 'unapproved' },
    { ...body, consent: false },
  ]) {
    const h = harness({ getBody: async () => invalid });
    await h.routes.handle(req(), response(), new URL('https://api.howdi.in/api/contact-us'));
    assert.equal(h.calls.responses[0].status, 400);
    assert.equal(h.calls.submissions.length, 0);
  }
});

test('durable acknowledgement binds server identity, hashed idempotency and retention while response/audit omit PII', async () => {
  const h = harness({ getIdentity: async () => ({ customerId: 'server-session-user-17' }) });
  await h.routes.handle(req(), response(), new URL('https://api.howdi.in/api/contact-us'));
  assert.equal(h.calls.responses[0].status, 202);
  assert.deepEqual(h.calls.responses[0].data, { status: 'success', acknowledgement: 'received', ticket_reference: 'CT-89ABCDEF0123', duplicate: false });
  assert.deepEqual(h.calls.submissions[0].identity, { kind: 'customer', customerId: 'server-session-user-17' });
  assert.equal(h.calls.submissions[0].queueId, 'SUPPORT_INTAKE');
  assert.equal(h.calls.submissions[0].retainUntil, '2027-02-20T10:00:00.000Z');
  assert.match(h.calls.submissions[0].idempotencyHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(h.calls.audits[0], { event: 'CONTACT_US_DURABLY_RECEIVED', category: 'account', identityKind: 'customer', ticketReference: 'CT-89ABCDEF0123', duplicate: false,
    requestFingerprint: h.calls.audits[0].requestFingerprint });
  for (const secret of [body.email, body.name, body.message, req().socket.remoteAddress]) {
    assert.equal(JSON.stringify(h.calls.responses).includes(secret), false);
    assert.equal(JSON.stringify(h.calls.audits).includes(secret), false);
  }
  assert.equal(JSON.stringify(h.calls.rate).includes(req().socket.remoteAddress), false);
});

test('guest is explicitly distinct from authenticated identity and has no caller-supplied account binding', async () => {
  const h = harness();
  await h.routes.handle(req(), response(), new URL('https://api.howdi.in/api/contact-us'));
  assert.deepEqual(h.calls.submissions[0].identity, { kind: 'guest', customerId: null });
  assert.equal(h.calls.audits[0].identityKind, 'guest');
});

test('uncertain storage, invalid acknowledgement and audit failure never claim successful delivery', async () => {
  const cases = [
    { submitContact: async () => ({ uncertain: true, durable: false }) },
    { submitContact: async () => ({ durable: true, status: 'RECEIVED', ticketReference: 'not-opaque', acceptedAt: '2026-11-22T10:00:00Z' }) },
    { audit: async () => { throw new Error('audit down'); } },
  ];
  for (const override of cases) {
    const h = harness(override);
    await h.routes.handle(req(), response(), new URL('https://api.howdi.in/api/contact-us'));
    assert.equal(h.calls.responses[0].status, 503);
    assert.notEqual(h.calls.responses[0].data.acknowledgement, 'received');
    assert.equal(h.calls.responses[0].data.code === 'CONTACT_SUBMISSION_UNCONFIRMED' || h.calls.responses[0].data.code === 'CONTACT_ACK_INVALID' || h.calls.responses[0].data.code === 'CONTACT_SUBMISSION_UNAVAILABLE', true);
  }
});

test('rate limiting and missing idempotency key fail before durable intake', async () => {
  const limited = harness({ rateLimiter: { consume: async () => ({ allowed: false }) } });
  await limited.routes.handle(req(), response(), new URL('https://api.howdi.in/api/contact-us'));
  assert.equal(limited.calls.responses[0].status, 429);
  assert.equal(limited.calls.submissions.length, 0);
  const noKeyReq = req(); delete noKeyReq.headers['idempotency-key'];
  const missing = harness();
  await missing.routes.handle(noKeyReq, response(), new URL('https://api.howdi.in/api/contact-us'));
  assert.equal(missing.calls.responses[0].status, 400);
  assert.equal(missing.calls.responses[0].data.code, 'CONTACT_IDEMPOTENCY_REQUIRED');
  assert.equal(missing.calls.submissions.length, 0);
});
