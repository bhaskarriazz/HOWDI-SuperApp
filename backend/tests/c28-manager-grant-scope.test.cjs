'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminAuthz } = require('../admin-authz.cjs');

function fixture(grants = []) {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      assert.match(sql, /FROM howdi_staff_grants/);
      assert.match(sql, /g\.revoked_at IS NULL AND s\.status='active'/);
      const [staffId, action, requestedOrg] = values;
      return { rows: grants.filter((g) => g.staff_id === staffId && g.action === action && !g.revoked_at && g.staff_active !== false)
        .filter((g) => g.organization_id == null || (requestedOrg != null && g.organization_id === requestedOrg))
        .map((g) => ({ organization_id: g.organization_id })) };
    },
  };
  const orgPool = { async query(_sql, [id]) { return { rows: id === 11 || id === 12 ? [{ status: 'active' }] : [] }; } };
  return { authz: createAdminAuthz({ pool, env: { NODE_ENV: 'production', MONEY_DISABLED: 'true' }, getOrgPool: () => orgPool }), calls };
}

test('Manager and Operations labels confer no permissions without a stored explicit grant', async () => {
  const { authz, calls } = fixture();
  for (const staff_role of ['manager', 'operations', 'finance', 'support', 'reviewer', 'super_admin']) {
    const session = { id: `session-${staff_role}`, auth_method: 'staff', staff_id: 31, staff_role };
    for (const action of ['catalog.read', 'roles.review', 'works.manage']) {
      assert.deepEqual(await authz.can(session, action), { allowed: false, reason: 'NO_GRANT' }, `${staff_role} must not imply ${action}`);
    }
  }
  assert.equal(calls.length, 18);
});

test('a Manager acts only inside the explicitly granted active organisation scope', async () => {
  const { authz } = fixture([{ staff_id: 31, action: 'support.case.read', organization_id: 11 }]);
  const manager = { id: 'manager-session', auth_method: 'staff', staff_id: 31, staff_role: 'manager' };
  assert.deepEqual(await authz.can(manager, 'support.case.read', { organizationId: 11 }), { allowed: true, reason: 'ORG_GRANT' });
  assert.deepEqual(await authz.can(manager, 'support.case.read', { organizationId: 12 }), { allowed: false, reason: 'NO_GRANT' });
  assert.deepEqual(await authz.can(manager, 'support.case.read'), { allowed: false, reason: 'NO_GRANT' });
});

test('revoked staff grants do not restore a Manager permission', async () => {
  const { authz } = fixture([{ staff_id: 31, action: 'works.manage', organization_id: null, revoked_at: '2026-11-28T10:00:00.000Z' }]);
  const manager = { id: 'manager-session', auth_method: 'staff', staff_id: 31, staff_role: 'manager' };
  assert.deepEqual(await authz.can(manager, 'works.manage'), { allowed: false, reason: 'NO_GRANT' });
});
