'use strict';

/**
 * HOWDI offline idempotency action registry.
 * Server-only. Internal users.id remains the authoritative principal.
 */

const SIDE_EFFECT_POLICIES = Object.freeze({
  DATABASE_ONLY: 'DATABASE_ONLY',
  TRANSACTIONAL_OUTBOX: 'TRANSACTIONAL_OUTBOX',
  NOT_OFFLINE_QUEUEABLE: 'NOT_OFFLINE_QUEUEABLE',
});

class DomainActionError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'DomainActionError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  toResponsePayload() {
    return {
      code: this.code,
      message: this.message,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

const ActionRegistry = new Map();

function registerActionPolicy(policy) {
  if (!policy || typeof policy !== 'object') throw new TypeError('Action policy is required.');
  if (typeof policy.actionType !== 'string' || !policy.actionType) throw new TypeError('actionType is required.');
  if (!Object.values(SIDE_EFFECT_POLICIES).includes(policy.sideEffectPolicy)) {
    throw new TypeError('Invalid sideEffectPolicy.');
  }
  if (!Number.isFinite(policy.ttlHours) || policy.ttlHours <= 0) throw new TypeError('ttlHours must be > 0.');
  if (!Number.isInteger(policy.maxPayloadBytes) || policy.maxPayloadBytes <= 0) throw new TypeError('maxPayloadBytes must be > 0.');
  if (!Number.isInteger(policy.maxResponseBytes) || policy.maxResponseBytes <= 0 || policy.maxResponseBytes > 32768) {
    throw new TypeError('maxResponseBytes must be between 1 and 32768.');
  }
  if (!Array.isArray(policy.cacheableFailureCodes)) throw new TypeError('cacheableFailureCodes must be an array.');
  if (typeof policy.canonicalizePayload !== 'function') throw new TypeError('canonicalizePayload must be a function.');
  ActionRegistry.set(policy.actionType, Object.freeze({ ...policy }));
}

function clearActionPoliciesForTests() {
  ActionRegistry.clear();
}

module.exports = {
  SIDE_EFFECT_POLICIES,
  DomainActionError,
  ActionRegistry,
  registerActionPolicy,
  clearActionPoliciesForTests,
};
