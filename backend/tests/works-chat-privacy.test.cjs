"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const { containsContactDetails, messageForViewer } = require('../works-chat-privacy.cjs');
const { createWorksV8 } = require('../works-v8.cjs');

test('Works chat detects common phone, email, and external-link disclosures', () => {
  for (const text of [
    'Call me at +91 98765 43210',
    'Email me: worker@example.test',
    'Open https://example.test/contact',
    'Visit www.example.test/contact',
  ]) assert.equal(containsContactDetails(text), true, text);
});

test('Works chat preserves ordinary text and short numeric job details', () => {
  for (const text of ['I am at the gate', 'The job is on floor 3', 'I will arrive in 15 minutes']) {
    assert.equal(containsContactDetails(text), false, text);
    assert.equal(messageForViewer(text), text);
  }
});

test('historical contact-bearing messages are redacted before they reach either participant', () => {
  const masked = messageForViewer('Please call +91 98765 43210 after work');
  assert.equal(masked, '[Contact details hidden by HOWDI]');
  assert.doesNotMatch(masked, /98765|call/);
});

function worksHarness({ method, message = '', existing = [] }) {
  const queries = []; const sent = []; const notices = [];
  const booking = { work_order_id: 77, worker_id: 9, worker_uid: 202, customer_user_id: 101, state: 'CONFIRMED', starts_at: new Date(), method: 'LATER', pay_state: 'OFFLINE' };
  const pool = { query: async (sql, params) => {
    queries.push({ sql: String(sql), params });
    if (String(sql).includes('SELECT b.*, w.user_id worker_uid')) return { rows: [booking] };
    if (String(sql).includes('SELECT status FROM howdi_v8_works_consents')) return { rows: [{ status: 'GIVEN' }] };
    if (String(sql).includes('SELECT sender_user_id, body, at FROM howdi_v8_works_messages')) return { rows: existing };
    return { rows: [], rowCount: 1 };
  } };
  const helpers = {
    authorCols: () => '', authorJoins: () => '', authorDto: () => ({}), blockedSql: () => 'FALSE',
    viewer: async () => ({ id: 101 }), limited: () => false,
    ok: (res, body, status = 200) => { sent.push({ status, body }); },
    fail: (res, status, code, message) => { sent.push({ status, body: { code, message } }); },
  };
  const messages = {
    issue: async () => new Map(), resolve: async () => 77, checkPin: () => false,
    money: Number, line: (x) => String(x || ''), text: (x) => String(x || ''), iso: (x) => x == null ? null : new Date(x).toISOString(),
  };
  const api = createWorksV8({ pool, helpers, messages, getBody: async () => ({ text: message }), notify: async (...args) => notices.push(args), wallet: async () => null, sandboxEnabled: () => false });
  return { api, pool, queries, sent, notices, req: { method, actor: 101 } };
}

test('Works chat rejects contact details before persistence or notification', async () => {
  const h = worksHarness({ method: 'POST', message: 'Call me at 98765 43210' });
  const handled = await h.api.handle(h.req, {}, new URL('http://local/api/v8/works/bookings/BKG-ABCDEF123456/messages'));
  assert.equal(handled, true);
  assert.equal(h.sent[0].status, 400);
  assert.equal(h.sent[0].body.code, 'CONTACT_DETAILS_NOT_ALLOWED');
  assert.equal(h.queries.some((x) => x.sql.includes('INSERT INTO howdi_v8_works_messages')), false);
  assert.equal(h.notices.length, 0);
});

test('Works chat redacts historical contact details on reads', async () => {
  const h = worksHarness({ method: 'GET', existing: [{ sender_user_id: 101, body: 'Reach me at customer@example.test', at: new Date() }] });
  await h.api.handle(h.req, {}, new URL('http://local/api/v8/works/bookings/BKG-ABCDEF123456/messages'));
  assert.equal(h.sent[0].status, 200);
  assert.equal(h.sent[0].body.items[0].text, '[Contact details hidden by HOWDI]');
  assert.doesNotMatch(JSON.stringify(h.sent[0].body), /customer@example\.test/);
});
