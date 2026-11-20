'use strict';

const crypto = require('crypto');

const OPERATION_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

function normalizeChatPaymentRequest(body = {}) {
  const conversationId = String(body.conversation_id ?? body.conversationId ?? '').trim();
  if (!/^\d{1,18}$/.test(conversationId) || Number(conversationId) <= 0) return { ok: false, status: 400, code: 'INVALID_CONVERSATION', message: 'Choose a valid conversation.' };
  const operationId = String(body.client_operation_id ?? body.clientOperationId ?? '').trim();
  if (!OPERATION_KEY_RE.test(operationId)) return { ok: false, status: 400, code: 'INVALID_OPERATION_ID', message: 'A valid retry identity is required.' };
  const amountMinor = body.amount_minor ?? body.amountMinor;
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return { ok: false, status: 400, code: 'INVALID_AMOUNT', message: 'Enter a positive whole amount in minor currency units.' };
  const note = String(body.note ?? '').trim();
  if (note.length > 300) return { ok: false, status: 400, code: 'INVALID_NOTE', message: 'The note is too long.' };
  const currency = String(body.currency ?? 'INR').toUpperCase();
  if (currency !== 'INR') return { ok: false, status: 400, code: 'UNSUPPORTED_CURRENCY', message: 'Only INR payment requests are supported.' };
  const normalized = { conversationId, operationId, amountMinor, note, currency };
  normalized.fingerprint = crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  return { ok: true, ...normalized };
}

function requestPublicDto(row, viewerUserId) {
  const requesterId = Number(row.requester_user_id);
  const payerId = Number(row.payer_user_id);
  const viewer = Number(viewerUserId);
  const requester = viewer === requesterId;
  const payer = viewer === payerId;
  if (!requester && !payer) return null;
  const expired = String(row.status).toUpperCase() === 'PENDING' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now();
  const status = expired ? 'EXPIRED' : String(row.status).toUpperCase();
  const actions = status !== 'PENDING' ? [] : requester ? ['cancel'] : ['decline'];
  return {
    request_id: row.request_id,
    state: status,
    amount_minor: Number(row.amount_minor),
    currency: row.currency || 'INR',
    note: row.note || '',
    expires_at: row.expires_at,
    direction: requester ? 'OUTGOING' : 'INCOMING',
    peer: { public_username: row.peer_public_username || null },
    allowed_actions: actions,
    money_movement: false,
  };
}

module.exports = { normalizeChatPaymentRequest, requestPublicDto, OPERATION_KEY_RE };
