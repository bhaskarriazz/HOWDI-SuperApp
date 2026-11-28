'use strict';

// FIN-CTRL-01: unmounted, non-money staff preview adapter.
// Sources are injected; no client-supplied policy, beneficiary, legal profile, price or staff grant is trusted.
// This does NOT authorize a route or establish a legitimate DB/merchant/guardian relationship.

const READ_ACTION = 'finance.pricing.read';
const USER_FIELDS = new Set([
  'units', 'rentalUnits', 'distanceMeters', 'durationMinutes', 'waitingMinutes',
  'cargoWeightGrams', 'participantCount', 'seatCount', 'billingPeriod',
  'items', 'proposedBudgetPaise',
]);
const NUMERIC_FIELDS = new Set([
  'units', 'rentalUnits', 'distanceMeters', 'durationMinutes', 'waitingMinutes',
  'cargoWeightGrams', 'participantCount', 'seatCount', 'proposedBudgetPaise',
]);

class FinancePreviewDenied extends Error {
  constructor(code) { super(code); this.name = 'FinancePreviewDenied'; this.code = code; }
}
function deny(code) { throw new FinancePreviewDenied(code); }
function plain(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype; }
function sanitizeInput(value) {
  if (!plain(value)) deny('INVALID_SIMULATION_INPUT');
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!USER_FIELDS.has(key)) deny('CLIENT_AUTHORITY_NOT_ALLOWED');
    if (NUMERIC_FIELDS.has(key)) {
      if (!Number.isSafeInteger(entry) || entry < 0 || entry > 100000000) deny('INVALID_SIMULATION_QUANTITY');
      clean[key] = entry;
    } else if (key === 'billingPeriod') {
      if (entry !== 'MONTHLY' && entry !== 'YEARLY') deny('INVALID_BILLING_PERIOD');
      clean[key] = entry;
    } else if (key === 'items') {
      if (!Array.isArray(entry) || entry.length === 0 || entry.length > 50) deny('INVALID_ITEM_LIST');
      clean.items = entry.map(line => {
        if (!plain(line) || Object.keys(line).length !== 2 || !Object.hasOwn(line, 'itemRef') || !Object.hasOwn(line, 'quantity') ||
          typeof line.itemRef !== 'string' || !/^[A-Za-z0-9._:-]{3,80}$/.test(line.itemRef) ||
          !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 1000) deny('INVALID_ITEM_LIST');
        return { itemRef: line.itemRef, quantity: line.quantity };
      });
    }
  }
  return clean;
}
function validStaff(s) {
  return plain(s) && s.auth_method === 'staff' && Number.isSafeInteger(s.staff_id) && s.staff_id > 0 &&
    typeof s.id === 'string' && s.id.length > 0 && s.mfa_verified_at != null &&
    Number.isFinite(Date.parse(s.mfa_verified_at));
}
function sameStaff(a, b) {
  return validStaff(b) && a.id === b.id && a.staff_id === b.staff_id &&
    Date.parse(a.mfa_verified_at) === Date.parse(b.mfa_verified_at);
}
function requireDeps(deps) {
  for (const k of ['resolveStaffSession', 'authorizeStaff', 'loadPolicySnapshot', 'loadSimulationContext', 'calculatePricingPreview']) {
    if (typeof deps?.[k] !== 'function') throw new TypeError(`Missing protected dependency ${k}`);
  }
}

function createFinanceAdminPreviewService(deps) {
  requireDeps(deps);
  const { resolveStaffSession, authorizeStaff, loadPolicySnapshot, loadSimulationContext, calculatePricingPreview } = deps;
  const requireAccess = async (s) => {
    if (!validStaff(s)) deny('NAMED_MFA_STAFF_REQUIRED');
    const grant = await authorizeStaff(s, READ_ACTION, { organizationId: null });
    if (grant?.allowed !== true || grant.reason !== 'GLOBAL_GRANT') deny('PLATFORM_FINANCE_GRANT_REQUIRED');
  };
  async function simulatePreview({ sessionReference, policyRef, inputs } = {}) {
    if (typeof policyRef !== 'string' || !/^[A-Za-z0-9._:-]{3,80}$/.test(policyRef)) deny('INVALID_POLICY_REFERENCE');
    const safe = sanitizeInput(inputs || {});
    const first = await resolveStaffSession(sessionReference);
    await requireAccess(first);
    const record = await loadPolicySnapshot({ policyRef, staffId: first.staff_id });
    if (record?.source !== 'SERVER_POLICY_SNAPSHOT' || !plain(record.policy) || record.policy.id !== policyRef) deny('POLICY_SOURCE_REQUIRED');
    const ctx = await loadSimulationContext({ policy: record.policy, staffId: first.staff_id, inputs: safe });
    if (ctx?.source !== 'SERVER_SIMULATION_CONTEXT' || !plain(ctx.scope) || !plain(ctx.parties) || typeof ctx.at !== 'string') deny('SERVER_CONTEXT_REQUIRED');
    // Only the injected server loaders can supply regulatory/party/price/obligation/trusted-trigger authority.
    const policy = { ...record.policy, parties: ctx.parties };
    const request = {
      ...(plain(ctx.serverInputs) ? ctx.serverInputs : {}),
      ...safe,
      domain: policy.domain,
      currency: policy.currency,
      scope: ctx.scope,
      at: ctx.at,
      conditions: ctx.conditions,
      trustedSignals: ctx.trustedSignals === true,
      regulatory: ctx.regulatory,
      issuedObligation: ctx.issuedObligation,
    };
    const preview = calculatePricingPreview(policy, request);
    if (preview?.state !== 'PREVIEW_ONLY' || preview.payable !== false || preview.finalTotalPaise !== null ||
      preview.taxStatus !== 'LEGAL_TAX_PROFILE_REQUIRED' ||
      (preview.paymentState != null && preview.paymentState !== 'NOT_STARTED') ||
      (preview.settlementState != null && preview.settlementState !== 'NOT_EXECUTED')) deny('UNSAFE_FINANCE_OUTPUT');
    // Re-resolve the named session and grant after async loaders to fence logout, revocation and account change.
    const latest = await resolveStaffSession(sessionReference);
    if (!sameStaff(first, latest)) deny('STALE_STAFF_BOUNDARY');
    await requireAccess(latest);
    return Object.freeze({ state: 'PREVIEW_ONLY', source: 'STAFF_FINANCE_SIMULATION', preview });
  }
  return Object.freeze({ simulatePreview });
}

module.exports = { createFinanceAdminPreviewService, FinancePreviewDenied, sanitizeInput, READ_ACTION };
