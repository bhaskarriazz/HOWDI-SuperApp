'use strict';
const crypto = require('node:crypto');

function validateAuthConfig(env = process.env) {
  const production = String(env.NODE_ENV || '').toLowerCase() === 'production';
  if (production && !String(env.HOWDI_OTP_HASH_KEY || '').trim()) throw new Error('OTP_HASH_KEY_REQUIRED');
  if (env.HOWDI_OTP_HASH_KEY && Buffer.byteLength(String(env.HOWDI_OTP_HASH_KEY)) < 32) throw new Error('OTP_HASH_KEY_TOO_SHORT');
  return Object.freeze({
    nodeEnv: String(env.NODE_ENV || 'development'),
    otpHashKey: String(env.HOWDI_OTP_HASH_KEY || ''),
    googleClientId: String(env.HOWDI_GOOGLE_CLIENT_ID || ''),
    previewSandbox: env.HOWDI_PREVIEW_SANDBOX === '1'
  });
}

function createAuthRuntime({ repository, clock = () => Date.now(), randomBytes = n => crypto.randomBytes(n), provider = null, otpTransport = null }) {
  if (!repository || typeof repository.transaction !== 'function') throw new TypeError('AUTH_REPOSITORY_REQUIRED');
  const now = () => new Date(clock());
  const token = () => randomBytes(32).toString('base64url');
  return Object.freeze({
    async issueSession(account, metadata = {}) {
      if (!account || account.is_active !== true || account.account_status !== 'ACTIVE') throw new Error('ACCOUNT_UNAVAILABLE');
      const value = token();
      return repository.transaction(async tx => tx.createSession({ accountId: account.id, token: value, metadata, expiresAt: new Date(clock() + 30 * 86400000) }));
    },
    async revokeSession(tokenValue, reason = 'REVoked') { return repository.transaction(tx => tx.revokeSession(tokenValue, reason)); },
    async consumeChallenge(id, verifier) {
      return repository.transaction(async tx => {
        const challenge = await tx.lockChallenge(id);
        if (!challenge || challenge.consumedAt || challenge.expiresAt <= now()) throw new Error('CHALLENGE_INVALID');
        if (!(await verifier(challenge))) throw new Error('CHALLENGE_INVALID');
        await tx.consumeChallenge(id);
        return challenge;
      });
    },
    provider,
    otpTransport,
    clock: now
  });
}

module.exports = { validateAuthConfig, createAuthRuntime };