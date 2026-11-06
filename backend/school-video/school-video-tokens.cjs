'use strict';
// School video — short-lived signed tokens for uploads and private media playback.
// Format: base64url(JSON payload) + '.' + base64url(HMAC-SHA256(payload part)). Payload fields:
//   k  kind ('upload' | 'video' | 'caption')   v  version id   t  tenant id   m  membership id
//   u  account id (must match the session)     e  expiry (unix seconds)        p  preview flag (0/1)
// Tokens carry no storage path and grant nothing on their own: every use re-checks the membership and the lesson.
const crypto = require('crypto');

function createTokens(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('SCHOOL_VIDEO_TOKEN_SECRET must be set and at least 32 characters');
  }
  const mac = (body) => crypto.createHmac('sha256', secret).update(body).digest('base64url');

  function sign(payload) {
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    return `${body}.${mac(body)}`;
  }

  // Returns the payload if the signature is valid, the kind matches one of `kinds`, and the token has not expired.
  function verify(token, kinds, nowSec = Math.floor(Date.now() / 1000)) {
    if (typeof token !== 'string' || token.length > 2048) return null;
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const expected = Buffer.from(mac(parts[0]));
    const given = Buffer.from(parts[1]);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    let p;
    try { p = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch { return null; }
    if (!p || typeof p !== 'object' || !kinds.includes(p.k)) return null;
    if (typeof p.e !== 'number' || p.e <= nowSec) return null;
    return p;
  }

  return { sign, verify };
}

module.exports = { createTokens };
