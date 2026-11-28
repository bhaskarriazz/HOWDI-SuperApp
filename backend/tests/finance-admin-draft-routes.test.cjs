'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFinanceAdminDraftRoutes } = require('../finance-admin-draft-routes.cjs');
const { classify } = require('../admin-route-policy.cjs');

const now = Date.parse('2026-11-28T10:00:00.000Z');
const session = { id: 'd5055d2a-8b92-4f46-92a8-e0b35566c1a7', staff_id: 42, auth_method: 'staff', mfa_verified_at: new Date(now - 30_000).toISOString() };
function dependencies(overrides = {}) {
  const sent = [];
  const headers = {};
  const route = createFinanceAdminDraftRoutes({
    store: {
      getDraft: async () => null,
      listDrafts: async () => ({ rows: [{ public_ref: 'FPR-00000000000000000000000000000000', kind: 'pricing', status: 'DRAFT', activation_state: 'INACTIVE', version: 1, revision: 1, payload: { code: 'SAFE' }, maker_staff_id: 42, reviewer_staff_id: null, approver_staff_id: null, created_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() }], nextCursor: null }),
      mutate: async () => { throw new Error('unexpected mutation'); },
    },
    authz: { can: async (actor, action, scope) => ({ allowed: scope.organizationId === null && actor.staff_id === 42 && action === 'finance.pricing.read', reason: 'GLOBAL_GRANT' }) },
    getBody: async () => ({}),
    sendJSON: (res, status, body) => { sent.push({ status, body }); return true; },
    resolveStaffSession: async () => session,
    verifyDisposableTarget: async () => true,
    env: { MONEY_DISABLED: 'true', NODE_ENV: 'test', HOWDI_FINANCE_DRAFT_API_ENABLED: '1' },
    now: () => now,
    ...overrides,
  });
  const res = { setHeader: (key, value) => { headers[key] = value; } };
  return { route, sent, headers, res };
}

test('Finance draft route policy uses exact method/action and platform scope', () => {
  const cases = [
    ['GET', '/api/admin/finance/pricing/drafts', 'finance.pricing.read'],
    ['POST', '/api/admin/finance/pricing/drafts', 'finance.pricing.draft'],
    ['PUT', '/api/admin/finance/pricing/drafts/FPR-123', 'finance.pricing.draft'],
    ['POST', '/api/admin/finance/pricing/drafts/FPR-123/review', 'finance.pricing.review'],
    ['POST', '/api/admin/finance/pricing/drafts/FPR-123/approve', 'finance.pricing.approve'],
    ['POST', '/api/admin/finance/pricing/drafts/FPR-123/resubmit', 'finance.pricing.draft'],
    ['GET', '/api/admin/finance/coupons/drafts', 'finance.coupon.read'],
    ['POST', '/api/admin/finance/coupons/drafts', 'finance.coupon.create'],
    ['PUT', '/api/admin/finance/coupons/drafts/FCP-123', 'finance.coupon.edit'],
    ['POST', '/api/admin/finance/coupons/drafts/FCP-123/submit', 'finance.coupon.create'],
    ['POST', '/api/admin/finance/coupons/drafts/FCP-123/resubmit', 'finance.coupon.edit'],
    ['POST', '/api/admin/finance/coupons/drafts/FCP-123/pause', 'finance.coupon.pause'],
  ];
  for (const [method, path, action] of cases) {
    const result = classify(method, path);
    assert.equal(result.kind, 'action', `${method} ${path}`);
    assert.equal(result.action, action, `${method} ${path}`);
    assert.equal(result.staffOnly, true);
    assert.equal(result.platformOnly, true);
  }
  assert.deepEqual(classify('POST', '/api/admin/finance/coupons/drafts/FCP-123/submit').anyOf, ['finance.coupon.create', 'finance.coupon.edit']);
  assert.equal(classify('PATCH', '/api/admin/finance/coupons/drafts/FCP-123').kind, 'unclassified');
});

test('draft route fails closed without named staff session', async () => {
  const f = dependencies();
  await f.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts', headers: {} }, f.res, '/api/admin/finance/pricing/drafts', null);
  assert.equal(f.sent.at(-1).status, 401);
  assert.equal(f.sent.at(-1).body.code, 'ADMIN_SESSION_REQUIRED');
  assert.equal(f.headers['Cache-Control'], 'private, no-store');
});

test('draft route remains unavailable until explicitly enabled on verified disposable target', async () => {
  const f = dependencies({ env: { MONEY_DISABLED: 'true', NODE_ENV: 'test', HOWDI_FINANCE_DRAFT_API_ENABLED: '0' } });
  await f.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts', headers: {} }, f.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(f.sent.at(-1).status, 503);
  assert.equal(f.sent.at(-1).body.code, 'FINANCE_RUNTIME_BLOCKED');
  const moneyEnabled = dependencies({ env: { MONEY_DISABLED: 'false', NODE_ENV: 'test', HOWDI_FINANCE_DRAFT_API_ENABLED: '1' } });
  await moneyEnabled.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts', headers: {} }, moneyEnabled.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(moneyEnabled.sent.at(-1).status, 503);
  const production = dependencies({ env: { MONEY_DISABLED: 'true', NODE_ENV: 'production', HOWDI_FINANCE_DRAFT_API_ENABLED: '1' } });
  await production.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts', headers: {} }, production.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(production.sent.at(-1).body.code, 'FINANCE_RUNTIME_BLOCKED');
});

test('draft read requires fresh MFA and a current global permission grant', async () => {
  const oldMfa = dependencies();
  const stale = { ...session, mfa_verified_at: new Date(now - 6 * 60 * 1000).toISOString() };
  const staleMfa = dependencies({ resolveStaffSession: async () => stale });
  await staleMfa.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts', headers: {} }, staleMfa.res, '/api/admin/finance/pricing/drafts', stale);
  assert.equal(staleMfa.sent.at(-1).status, 403);
  assert.equal(staleMfa.sent.at(-1).body.code, 'FRESH_MFA_REQUIRED');
});

test('draft list requires explicit grant, rejects tenant scope, and strips staff identifiers', async () => {
  const f = dependencies();
  const req = { method: 'GET', url: '/api/admin/finance/pricing/drafts?limit=20', headers: {} };
  await f.route.handle(req, f.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(f.sent.at(-1).status, 200, JSON.stringify(f.sent.at(-1)));
  assert.equal(f.sent.at(-1).body.items[0].publicRef, 'FPR-00000000000000000000000000000000');
  assert.equal(Object.hasOwn(f.sent.at(-1).body.items[0], 'maker_staff_id'), false);
  assert.equal(f.headers['Cache-Control'], 'private, no-store');

  const scoped = dependencies();
  await scoped.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts?tenant_id=2', headers: {} }, scoped.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(scoped.sent.at(-1).status, 400);
  assert.equal(scoped.sent.at(-1).body.code, 'PLATFORM_SCOPE_ONLY');
  const camelCaseScope = dependencies();
  await camelCaseScope.route.handle({ method: 'GET', url: '/api/admin/finance/pricing/drafts?organisationId=2', headers: {} }, camelCaseScope.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(camelCaseScope.sent.at(-1).status, 400);
  assert.equal(camelCaseScope.sent.at(-1).body.code, 'PLATFORM_SCOPE_ONLY');

  const denied = dependencies({ authz: { can: async () => ({ allowed: false, reason: 'NO_GRANT' }) } });
  await denied.route.handle(req, denied.res, '/api/admin/finance/pricing/drafts', session);
  assert.equal(denied.sent.at(-1).status, 403);
  assert.equal(denied.sent.at(-1).body.code, 'PLATFORM_FINANCE_GRANT_REQUIRED');
});
