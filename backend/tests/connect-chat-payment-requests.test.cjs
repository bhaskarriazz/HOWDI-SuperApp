'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeChatPaymentRequest, requestPublicDto } = require('../connect-chat-payment-requests.cjs');

test('chat request requires a conversation, safe operation key and integer minor-unit amount', () => {
  const valid = normalizeChatPaymentRequest({ conversation_id: 15, client_operation_id: 'client-op-0001', amount_minor: 1250, note: 'Lunch', currency: 'inr' });
  assert.equal(valid.ok, true);
  assert.equal(valid.conversationId, '15');
  assert.equal(valid.amountMinor, 1250);
  assert.equal(valid.currency, 'INR');
  assert.match(valid.fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(normalizeChatPaymentRequest({ conversation_id: 15, client_operation_id: 'bad', amount_minor: 100 }).code, 'INVALID_OPERATION_ID');
  assert.equal(normalizeChatPaymentRequest({ conversation_id: 15, client_operation_id: 'client-op-0001', amount_minor: 1.2 }).code, 'INVALID_AMOUNT');
  assert.equal(normalizeChatPaymentRequest({ conversation_id: 15, client_operation_id: 'client-op-0001', amount_minor: 100, currency: 'USD' }).code, 'UNSUPPORTED_CURRENCY');
});

test('request DTO exposes only peer handle, recipient-specific actions and no transfer claim', () => {
  const row = { request_id: 'HPREQ-12345678', amount_minor: '2500', currency: 'INR', note: 'Shared lunch', status: 'PENDING', expires_at: new Date(Date.now() + 60_000), requester_user_id: '1', payer_user_id: '2', peer_public_username: 'friend' };
  const outgoing = requestPublicDto(row, 1);
  const incoming = requestPublicDto(row, 2);
  assert.deepEqual(outgoing.allowed_actions, ['cancel']);
  assert.deepEqual(incoming.allowed_actions, ['decline']);
  assert.equal(outgoing.money_movement, false);
  assert.equal(outgoing.amount_minor, 2500);
  assert.equal(outgoing.peer.public_username, 'friend');
  assert.equal(Object.hasOwn(outgoing, 'requester_user_id'), false);
  assert.equal(requestPublicDto(row, 99), null);
});

test('expired and resolved requests have no actions', () => {
  const expired = requestPublicDto({ request_id: 'HPREQ-12345678', amount_minor: 100, status: 'PENDING', expires_at: new Date(Date.now() - 1000), requester_user_id: 1, payer_user_id: 2 }, 2);
  assert.equal(expired.state, 'EXPIRED');
  assert.deepEqual(expired.allowed_actions, []);
  const declined = requestPublicDto({ request_id: 'HPREQ-12345678', amount_minor: 100, status: 'DECLINED', expires_at: new Date(Date.now() + 60_000), requester_user_id: 1, payer_user_id: 2 }, 2);
  assert.deepEqual(declined.allowed_actions, []);
});

test('server contract resolves peer from a direct conversation and has cancel/decline-only mutations', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('if (req.method === "POST" && pathname === "/api/hpay/requests")');
  const end = source.indexOf('// HOWDI WORKS LIVE V1', start);
  const route = source.slice(start, end);
  assert.match(route, /c\.conversation_type='DIRECT'/);
  assert.match(route, /peer\.user_id/);
  assert.match(route, /howdi_connect_profile_blocks/);
  assert.match(route, /connectCanContact/);
  assert.match(route, /ON CONFLICT\(requester_account_id,client_operation_id\)/);
  assert.match(route, /'HPAY_REQUEST'/);
  assert.match(route, /amount_minor,note,expires_at/);
  assert.match(route, /const amount=amountMinor\/100/);
  assert.match(route, /\(cancel\|decline\)/);
  assert.doesNotMatch(route, /TRANSFER_COMPLETED|PAYMENT_SETTLED|provider_capture/);
});
