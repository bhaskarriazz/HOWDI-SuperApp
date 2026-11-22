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
const ack = (submission, duplicate = false) => ({
  durable: true, status: 'RECEIVED', ticketReference: 'CT-89ABCDEF0123', acceptedAt: '2026-11-22T10:00:00.000Z',
  requestFingerprint: submission.requestFingerprint, duplicate,
});
function harness(overrides = {}) {
  const calls = { rate: [], submissions: [], audits: [], responses: [] };
  const routes = createContactUsRoutes({
    config,
    getBody: async () => body,
    sendJSON: (res, status, data) => { calls.responses.push({ status, data }); },
    getIdentity: async () => null,
    rateLimiter: { consume: async (request) => { calls.rate.push(request); return { allowed: true }; } },
    submitContact: async (submission) => { calls.submissions.push(submission); return ack(submission); },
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
    { ...body, name: 'x'.repeat(81) },
    { ...body, email: `${'x'.repeat(244)}@example.test` },
    { ...body, subject: 'x'.repeat(121) },
    { ...body, message: 'x'.repeat(3001) },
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
  assert.match(h.calls.submissions[0].requestFingerprint, /^[a-f0-9]{64}$/);
  assert.equal(h.calls.submissions[0].privacyNoticeVersion, 'notice-v1');
  assert.deepEqual(h.calls.audits[0], { event: 'CONTACT_US_DURABLY_RECEIVED', category: 'account', identityKind: 'customer', ticketReference: 'CT-89ABCDEF0123', duplicate: false });
  for (const secret of [body.email, body.name, body.message, req().socket.remoteAddress, h.calls.submissions[0].requestFingerprint]) {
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
    { submitContact: async (submission) => ({ ...ack(submission), requestFingerprint: undefined }) },
    { submitContact: async (submission) => ({ ...ack(submission), requestFingerprint: 'f'.repeat(64) }) },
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

test('idempotency scope separates customers, guest networks and support queues', async () => {
  const hashes = [];
  for (const [customerId, network, queueId] of [
    ['account-a', '192.0.2.20', 'SUPPORT_INTAKE'],
    ['account-b', '192.0.2.20', 'SUPPORT_INTAKE'],
    [null, '192.0.2.20', 'SUPPORT_INTAKE'],
    [null, '192.0.2.21', 'SUPPORT_INTAKE'],
    ['account-a', '192.0.2.20', 'OTHER_QUEUE'],
  ]) {
    const h = harness({ config: { ...config, queueId }, getIdentity: async () => customerId ? { customerId } : null });
    const request = req();
    request.socket.remoteAddress = network;
    for (let i = 0; i < 2; i++) await h.routes.handle(request, response());
    const [first, retry] = h.calls.submissions;
    assert.equal(first.idempotencyHash, retry.idempotencyHash);
    assert.equal(first.requestFingerprint, retry.requestFingerprint);
    hashes.push(first.idempotencyHash);
  }
  assert.equal(new Set(hashes).size, hashes.length);
});

test('durable duplicate acknowledges the original payload and rejects changed content under the same key', async () => {
  const receipts = new Map();
  let payload = body;
  const h = harness({
    getBody: async () => payload,
    submitContact: async (submission) => {
      if (receipts.has(submission.idempotencyHash)) return { ...receipts.get(submission.idempotencyHash), duplicate: true };
      const receipt = ack(submission);
      receipts.set(submission.idempotencyHash, receipt);
      return receipt;
    },
  });
  await h.routes.handle(req(), response());
  await h.routes.handle(req(), response());
  payload = { ...body, email: 'different@example.test' };
  await h.routes.handle(req(), response());
  assert.deepEqual(h.calls.responses.map(({ status }) => status), [202, 202, 409]);
  assert.equal(h.calls.responses[1].data.duplicate, true);
  assert.equal(h.calls.responses[2].data.code, 'CONTACT_IDEMPOTENCY_CONFLICT');
  assert.equal('ticket_reference' in h.calls.responses[2].data, false);
  assert.equal(receipts.size, 1);
  assert.equal(h.calls.audits.length, 2);
});

test('an unexpected adapter exception cannot forward a response code, PII or a raw error', async () => {
  const h = harness({ submitContact: async () => {
    throw Object.assign(new Error(body.email), { status: 403, code: 'PRIVATE_DB_OBJECT' });
  } });
  await h.routes.handle(req(), response());
  assert.equal(h.calls.responses[0].status, 503);
  assert.equal(h.calls.responses[0].data.code, 'CONTACT_SUBMISSION_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(h.calls.responses), /example\.test|PRIVATE_DB_OBJECT/);
  assert.equal(h.calls.audits.length, 0);
});

test('unavailable identity or rate-limit authority cannot fall back to a guest intake', async () => {
  for (const overrides of [
    { getIdentity: async () => ({}) },
    { rateLimiter: { consume: async () => ({}) } },
  ]) {
    const h = harness(overrides);
    await h.routes.handle(req(), response());
    assert.equal(h.calls.responses[0].status, 503);
    assert.equal(h.calls.submissions.length, 0);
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
