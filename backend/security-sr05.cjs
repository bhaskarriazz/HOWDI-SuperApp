'use strict';
// SR-05 P1 corrections (founder-authorised 23 Oct 2026, local only).
//
// N-1  One password policy for every customer password that is SET: registration and password change. Minimum 10, maximum
//      128 characters; not a common or trivially guessable password; must not contain the person's email name (4+ characters),
//      the last 6 digits of their phone number, or any alphabetic part of their name of 5+ letters. Existing passwords are not re-checked (they keep working); the policy applies the next time one is set.
//      Vendor registration does not set a password (it authenticates an existing HOWDI account), so it only bounds the input.

const PASSWORD_POLICY = Object.freeze({ MIN: 10, MAX: 128 });
const WEAK_PASSWORD = Object.freeze({
  status: 'error', code: 'WEAK_PASSWORD',
  message: 'Use 10 to 128 characters. Avoid common passwords, and do not use your name, email or mobile number.',
});

// Common or trivially guessable passwords of at least the minimum length (compared lower-case, spaces removed).
const COMMON = new Set([
  'password12', 'password123', 'password1234', 'password12345', 'passw0rd123', 'p@ssw0rd123', 'p@ssword123', 'password@123', 'password!123',
  '1234567890', '0123456789', '9876543210', '0987654321', '12345678910', '123456789012', '1111111111', '0000000000', '1234512345',
  'qwertyuiop', 'qwerty12345', 'qwerty123456', 'qwertyuiop1', '1q2w3e4r5t', '1qaz2wsx3edc', 'zaq12wsxcde', 'asdfghjkl1', 'asdfghjkl;',
  'iloveyou123', 'iloveyou12', 'welcome123', 'welcome@123', 'welcome1234', 'letmein123', 'football123', 'baseball123', 'sunshine123',
  'princess123', 'superman123', 'starwars123', 'monkey12345', 'dragon12345', 'master12345', 'abc1234567', 'abcdefghij', 'abcd123456',
  'administrator', 'admin12345', 'admin@1234', 'admin@12345', 'changeme123', 'changeme12', 'test@12345', 'test123456', 'pass@12345',
  'india@1234', 'india12345', 'india@12345', 'bharat1234', 'mumbai1234', 'delhi12345', 'bangalore1', 'cricket123', 'krishna123',
  'howdi12345', 'howdi@1234', 'howdiadmin', 'howdi123456', 'secret1234', 'trustno1234', 'computer123', 'internet123',
]);

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
function isSequence(s) {
  if (s.length < 4) return false;
  let up = true, down = true;
  for (let i = 1; i < s.length; i++) { const d = s.charCodeAt(i) - s.charCodeAt(i - 1); if (d !== 1) up = false; if (d !== -1) down = false; }
  return up || down;
}

// Returns { ok:true } or { ok:false, reason } — reason is for tests and logs only; callers answer with WEAK_PASSWORD.
function checkNewPassword(password, { email = '', phone = '', name = '' } = {}) {
  if (typeof password !== 'string') return { ok: false, reason: 'type' };
  const len = Array.from(password).length;
  if (len < PASSWORD_POLICY.MIN) return { ok: false, reason: 'short' };
  if (len > PASSWORD_POLICY.MAX) return { ok: false, reason: 'long' };
  if (!password.trim()) return { ok: false, reason: 'blank' };
  const p = norm(password);
  if (new Set(p).size <= 2) return { ok: false, reason: 'repetitive' };
  if (isSequence(p)) return { ok: false, reason: 'sequence' };
  if (COMMON.has(p)) return { ok: false, reason: 'common' };
  const local = norm(String(email).split('@')[0]);
  if (local.length >= 4 && p.includes(local)) return { ok: false, reason: 'contains_email' };
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 6 && password.replace(/\D/g, '').includes(digits.slice(-6))) return { ok: false, reason: 'contains_phone' };
  for (const part of String(name || '').toLowerCase().split(/[^a-z]+/)) { // alphabetic name parts of 5+ letters (e.g. "priya")
    if (part.length >= 5 && p.includes(part)) return { ok: false, reason: 'contains_name' };
  }
  return { ok: true };
}

// Authentication input bound (vendor registration verifies an existing password; it never sets one).
const AUTH_PASSWORD_MAX = 1024;
function plausibleLoginPassword(password) { return typeof password === 'string' && password.length > 0 && password.length <= AUTH_PASSWORD_MAX; }

module.exports = { PASSWORD_POLICY, WEAK_PASSWORD, checkNewPassword, plausibleLoginPassword, AUTH_PASSWORD_MAX };

// N-2  HOWDI_OTP_SECRET at start-up. Valid = at least 32 characters (after trimming) with at least 10 distinct characters
//      (rejects blanks, placeholders and repeated characters). In production a missing or invalid secret stops the server
//      before it serves anything (fail closed). Elsewhere the SR-04 per-process key and the start-up warning still apply.
function otpSecretValid(value) { const v = String(value || '').trim(); return v.length >= 32 && new Set(v).size >= 10; }
function otpSecretStartupCheck(env = process.env) {
  const production = String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
  const raw = env.HOWDI_OTP_SECRET;
  if (otpSecretValid(raw)) return { ok: true, production, state: 'valid' };
  const state = raw === undefined || String(raw).trim() === '' ? 'missing' : 'invalid';
  if (!production) return { ok: true, production, state };
  return { ok: false, production, state, message: `HOWDI_OTP_SECRET is ${state} (production requires at least 32 characters with at least 10 distinct characters, the same value on every instance). The server will not start.` };
}
module.exports.otpSecretValid = otpSecretValid;
module.exports.otpSecretStartupCheck = otpSecretStartupCheck;
