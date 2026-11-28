'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFinanceAdminPreviewService, sanitizeInput } = require('../finance-admin-preview-service.cjs');

const staff = { auth_method: 'staff', staff_id: 123, id: 'staff-session-a', mfa_verified_at: '2026-11-28T03:00:00Z' };
const preview = { state: 'PREVIEW_ONLY', payable: false, finalTotalPaise: null, taxStatus: 'LEGAL_TAX_PROFILE_REQUIRED', paymentState: 'NOT_STARTED', settlementState: 'NOT_EXECUTED' };
const policy = { id: 'FIN-POL-001', version: 1, domain: 'HOWDI_ACCOUNT', currency: 'INR', status: 'DRAFT', parties: { client: 'untrusted' } };
const context = { source: 'SERVER_SIMULATION_CONTEXT', scope: { countryCode: 'IN' }, parties: { payer: { kind: 'CUSTOMER', publicRef: 'CUST-001' } }, at: '2026-11-28T03:00:00Z' };
const run = (deps = {}, args = { sessionReference: 'session-ref', policyRef: 'FIN-POL-001', inputs: { billingPeriod: 'MONTHLY' } }) => {
  const base = {
    resolveStaffSession: async () => staff,
    authorizeStaff: async () => ({ allowed: true, reason: 'GLOBAL_GRANT' }),
    loadPolicySnapshot: async () => ({ source: 'SERVER_POLICY_SNAPSHOT', policy }),
    loadSimulationContext: async () => context,
    calculatePricingPreview: () => preview,
  };
  return createFinanceAdminPreviewService({ ...base, ...deps }).simulatePreview(args);
};
const rejected = (code, f) => assert.rejects(f, error => error?.code === code);

test('only non-money, non-authoritative simulation fields accepted', () => {
  assert.deepEqual(sanitizeInput({ units: 1, billingPeriod: 'YEARLY' }), { units: 1, billingPeriod: 'YEARLY' });
  for (const key of ['policy', 'parties', 'charges', 'regulatory', 'issuedObligation', 'trustedSignals', 'scope', 'gatewayCostBearer', 'serviceAmountPaise', 'customerPricePaise']) {
    assert.throws(() => sanitizeInput({ [key]: {} }), e => e.code === 'CLIENT_AUTHORITY_NOT_ALLOWED', key);
  }
});
test('item lines are canonicalized and must not include prices', () => {
  assert.deepEqual(sanitizeInput({ items: [{ itemRef: 'ITEM-001', quantity: 2 }] }).items, [{ itemRef: 'ITEM-001', quantity: 2 }]);
  assert.throws(() => sanitizeInput({ items: [{ itemRef: 'ITEM-001', quantity: 2, unitPricePaise: 1 }] }), e => e.code === 'INVALID_ITEM_LIST');
});
test('valid named MFA staff with global read grant gets nonpayable preview', async () => {
  const result = await run();
  assert.equal(result.state, 'PREVIEW_ONLY'); assert.equal(result.preview.payable, false);
});
test('anonymous, shared or non-MFA staff are refused', async () => {
  for (const s of [null, { ...staff, auth_method: 'shared' }, { ...staff, mfa_verified_at: null }]) {
    await rejected('NAMED_MFA_STAFF_REQUIRED', () => run({ resolveStaffSession: async () => s }));
  }
});
test('read-only global grant is required, org grant is insufficient', async () => {
  for (const grant of [{ allowed: false, reason: 'NO_GRANT' }, { allowed: true, reason: 'ORG_GRANT' }]) {
    await rejected('PLATFORM_FINANCE_GRANT_REQUIRED', () => run({ authorizeStaff: async () => grant }));
  }
});
test('client-supplied product prices, legal profile and beneficiary are rejected before loaders', async () => {
  await rejected('CLIENT_AUTHORITY_NOT_ALLOWED', () => run({}, { sessionReference: 'a', policyRef: 'FIN-POL-001', inputs: { parties: { fake: 1 } } }));
});
test('policy must be from server snapshot with matching reference', async () => {
  await rejected('POLICY_SOURCE_REQUIRED', () => run({ loadPolicySnapshot: async () => ({ source: 'CLIENT', policy }) }));
  await rejected('POLICY_SOURCE_REQUIRED', () => run({ loadPolicySnapshot: async () => ({ source: 'SERVER_POLICY_SNAPSHOT', policy: { ...policy, id: 'OTHER' } }) }));
});
test('server context must supply verified-origin scoped reference', async () => {
  await rejected('SERVER_CONTEXT_REQUIRED', () => run({ loadSimulationContext: async () => ({ source: 'CLIENT', scope: {}, parties: {}, at: '2026-01-01' }) }));
});
test('guard rejects payable total, tax declaration, active settlement and payment', async () => {
  for (const unsafe of [{ payable: true }, { finalTotalPaise: 1 }, { taxStatus: 'READY' }, { paymentState: 'SETTLED' }, { settlementState: 'EXECUTED' }]) {
    await rejected('UNSAFE_FINANCE_OUTPUT', () => run({ calculatePricingPreview: () => ({ ...preview, ...unsafe }) }));
  }
});
test('fences staff session changes after await', async () => {
  let n = 0;
  await rejected('STALE_STAFF_BOUNDARY', () => run({ resolveStaffSession: async () => (++n === 1 ? staff : { ...staff, id: 'session-b' }) }));
});
test('rechecks the grant after async sources to catch revocations', async () => {
  let n = 0;
  await rejected('PLATFORM_FINANCE_GRANT_REQUIRED', () => run({ authorizeStaff: async () => ({ allowed: ++n === 1, reason: n === 1 ? 'GLOBAL_GRANT' : 'NO_GRANT' }) }));
});
test('requests derive scope and party references from server rather than the client', async () => {
  let seen;
  await run({ calculatePricingPreview: (p, req) => { seen = { p, req }; return preview; } });
  assert.deepEqual(seen.p.parties, context.parties);
  assert.deepEqual(seen.req.scope, context.scope);
  assert.equal(seen.req.domain, policy.domain);
});
