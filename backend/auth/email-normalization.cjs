'use strict';

const EMAIL_RE = /^[^\s@<>(),;:\\[\]]+@[^\s@<>(),;:\\[\]]+\.[^\s@<>(),;:\\[\]]+$/u;

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().normalize('NFC');
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || domain.length > 253 || domain.split('.').some(x => !x || x.length > 63)) return null;
  // HOWDI treats mailbox identifiers case-insensitively for ownership. This
  // deliberately performs no provider-specific alias folding (dots/+tags).
  return `${local.toLowerCase()}@${domain.toLowerCase()}`;
}

module.exports = { normalizeEmail };
