'use strict';
// SR-01 security remediation (founder-authorised 22 Oct 2026). Small, default-deny policies shared by server.js.
//
// DEP-012  Client-controlled value creation is closed. No browser request may credit a wallet balance, mint reward
//          points or issue a gift card. Debits of the caller's own balance are unchanged. There is no environment
//          switch: re-opening any of these needs a code change backed by an approved, verified server-side event.
// DEP-011  Legacy Learn course payments (Razorpay order/verify, provider session, payment-adapter events, dev confirm)
//          are closed independently of provider credentials. The only way to re-open them is a code change; no
//          environment variable can lift the closure.
// DEP-010  Account-status policy for protected requests. A user may act only when the account is explicitly ACTIVE
//          (case-insensitive) and the user row is active. A missing or unknown status is NOT active.

const CLIENT_CREDIT_CLOSED = Object.freeze({
  status: 'error',
  code: 'CLIENT_CREDIT_DISABLED',
  message: 'Balances, points and gift cards can only be created by verified HOWDI events. Nothing was credited.',
});

const LEGACY_LEARN_PAYMENTS_CLOSED = Object.freeze({
  status: 'error',
  code: 'LEGACY_PAYMENTS_CLOSED',
  message: 'Course payments are not available. Nothing was charged and no purchase was changed.',
});

// Legacy Learn payment write / activation paths (server.js V19.3I/J and the unmerged learn-payments-integrity webhook path).
// Matched on the normalised pathname for every request that is not a plain read. Read-only status endpoints are kept.
const LEGACY_LEARN_PAYMENT_WRITE_RE = [
  /^\/api\/learning\/course-purchases\/[^/]+\/razorpay-order$/,
  /^\/api\/learning\/course-purchases\/[^/]+\/razorpay-verify$/,
  /^\/api\/learning\/course-purchases\/[^/]+\/provider-session$/,
  /^\/api\/learning\/course-purchases\/[^/]+\/dev-confirm$/,
  /^\/api\/payments\/adapter\/events$/,
  /^\/api\/payments\/razorpay\/webhook$/,
];

function normalisePath(pathname) {
  let p = String(pathname || '');
  try { p = decodeURIComponent(p); } catch (_) { /* keep raw */ }
  p = p.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return p.toLowerCase() || '/';
}

function isLegacyLearnPaymentWrite(method, pathname, headers) {
  const m = String(method || 'GET').toUpperCase();
  const override = headers && (headers['x-http-method-override'] || headers['x-method-override']);
  const isRead = (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') && !override;
  if (isRead) return false;
  const p = normalisePath(pathname);
  return LEGACY_LEARN_PAYMENT_WRITE_RE.some((re) => re.test(p));
}

// Fixed, code-level switch. Deliberately not read from the environment.
const LEGACY_LEARN_PAYMENTS_OPEN = false;
function legacyLearnPaymentsOpen() { return LEGACY_LEARN_PAYMENTS_OPEN; }

const ACTIVE_ACCOUNT_STATUSES = Object.freeze(['ACTIVE']);
// Returns true only for a user row that is explicitly active. Anything missing, null, unknown, suspended, blocked,
// deleted or pending is refused.
function accountMayAct(user) {
  if (!user || typeof user !== 'object') return false;
  if (user.is_active !== true) return false;
  const s = typeof user.account_status === 'string' ? user.account_status.trim().toUpperCase() : '';
  return ACTIVE_ACCOUNT_STATUSES.includes(s);
}

const ACCOUNT_NOT_ACTIVE = Object.freeze({
  status: 'error',
  code: 'ACCOUNT_NOT_ACTIVE',
  message: 'This account cannot be used right now. Please contact HOWDI support.',
});

module.exports = {
  CLIENT_CREDIT_CLOSED,
  LEGACY_LEARN_PAYMENTS_CLOSED,
  isLegacyLearnPaymentWrite,
  legacyLearnPaymentsOpen,
  normalisePath,
  accountMayAct,
  ACTIVE_ACCOUNT_STATUSES,
  ACCOUNT_NOT_ACTIVE,
};
