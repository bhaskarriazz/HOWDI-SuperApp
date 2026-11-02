'use strict';

const path = require('node:path');

function reject(code) { const e = new Error(`C4_OTP_TARGET_REJECTED:${code}`); e.code = code; throw e; }
function canonical(value, key) {
  if (typeof value !== 'string' || !value.trim() || !path.isAbsolute(value)) reject(`INVALID_${key}`);
  return path.resolve(value);
}
function same(a, b) { return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; }
function within(child, parent) {
  let rel = path.relative(parent, child);
  if (process.platform === 'win32') rel = rel.toLowerCase();
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// `otpExists`/`otpIsSymlink` are supplied by the entrypoint using read-only lstat.
// The helper never opens, writes, removes, or truncates an OTP artifact.
function validateOtpCheckout({ sourceRoot, checkoutRoot, backendRoot, otpPath, otpExists, otpIsSymlink,
  otpIsRegularFile, otpSize = 0, otpAliasesSource = false, allowExistingEvidence = false }) {
  const source = canonical(sourceRoot, 'SOURCE_ROOT');
  const checkout = canonical(checkoutRoot, 'CHECKOUT_ROOT');
  const backend = canonical(backendRoot, 'BACKEND_ROOT');
  const otp = canonical(otpPath, 'OTP_PATH');
  if (within(source, checkout) || within(checkout, source)) reject('CHECKOUT_NOT_SEPARATE');
  if (!same(backend, path.join(checkout, 'backend'))) reject('BACKEND_ROOT_MISMATCH');
  if (!same(otp, path.join(backend, '.dev-otp-log.jsonl'))) reject('OTP_PATH_MISMATCH');
  if (otpIsSymlink) reject('OTP_SYMLINK');
  if (otpAliasesSource) reject('OTP_SOURCE_HARDLINK');
  if (otpExists && !allowExistingEvidence) reject('OTP_EVIDENCE_EXISTS');
  if (otpExists && allowExistingEvidence && !otpIsRegularFile) reject('OTP_NOT_REGULAR_FILE');
  if (allowExistingEvidence && (!otpExists || !Number.isSafeInteger(otpSize) || otpSize <= 0)) reject('OTP_EVIDENCE_REQUIRED');
  return Object.freeze({ checkoutRoot: checkout, backendRoot: backend, otpPath: otp });
}

module.exports = { validateOtpCheckout };
