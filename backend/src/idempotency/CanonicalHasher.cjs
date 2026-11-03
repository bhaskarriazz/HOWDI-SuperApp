'use strict';

const crypto = require('node:crypto');
const { DomainActionError } = require('./ActionRegistry.cjs');

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateEnvelopeHeaders(clientOpId, idempotencyKey, actionType) {
  if (typeof clientOpId !== 'string' || !UUID_V4_REGEX.test(clientOpId)) {
    throw new DomainActionError(400, 'INVALID_CLIENT_OP_ID', 'clientOpId must be a valid UUIDv4');
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    throw new DomainActionError(400, 'INVALID_IDEMPOTENCY_KEY', 'idempotencyKey length must be 8-128 characters');
  }
  if (typeof actionType !== 'string' || actionType.length === 0 || actionType.length > 64) {
    throw new DomainActionError(400, 'INVALID_ACTION_TYPE', 'actionType is missing or exceeds 64 characters');
  }
  return { clientOpId, idempotencyKey, actionType };
}

/**
 * HOWDI Canonical JSON v1.
 * This is an internal deterministic format, not a claim of full RFC 8785 compliance.
 */
function canonicalizeJsonStrict(data) {
  if (data === null) return 'null';

  const type = typeof data;
  if (type === 'number') {
    if (!Number.isFinite(data)) {
      throw new DomainActionError(400, 'INVALID_PAYLOAD_JSON', 'Non-finite numbers (NaN/Infinity) are strictly rejected');
    }
    return Object.is(data, -0) ? '0' : data.toString();
  }
  if (type === 'boolean') return data ? 'true' : 'false';
  if (type === 'string') return JSON.stringify(data);

  if (type === 'object') {
    if (Array.isArray(data)) {
      const items = data.map((item) => {
        const itemType = typeof item;
        if (item === undefined || itemType === 'function' || itemType === 'symbol' || itemType === 'bigint') {
          throw new DomainActionError(400, 'INVALID_PAYLOAD_JSON', `Illegal array element type: [${itemType}]`);
        }
        return canonicalizeJsonStrict(item);
      });
      return `[${items.join(',')}]`;
    }

    const obj = data;
    const sortedKeys = Object.keys(obj).sort();
    const members = [];

    for (const key of sortedKeys) {
      const val = obj[key];
      const valType = typeof val;
      if (val === undefined || valType === 'function' || valType === 'symbol' || valType === 'bigint') {
        throw new DomainActionError(400, 'INVALID_PAYLOAD_JSON', `Illegal property type [${valType}] under key '${key}'`);
      }
      members.push(`${JSON.stringify(key)}:${canonicalizeJsonStrict(val)}`);
    }
    return `{${members.join(',')}}`;
  }

  throw new DomainActionError(400, 'INVALID_PAYLOAD_JSON', `Illegal primitive type: ${type}`);
}

function computePayloadHash(actionType, canonicalJson) {
  return crypto.createHash('sha256').update(`${actionType}:${canonicalJson}`, 'utf8').digest('hex');
}

module.exports = {
  validateEnvelopeHeaders,
  canonicalizeJsonStrict,
  computePayloadHash,
};
