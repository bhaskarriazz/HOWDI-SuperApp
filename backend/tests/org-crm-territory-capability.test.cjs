'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { routeLead } = require('../org/org-crm2.cjs');

function fixture({ sellerCanSell }) {
  const statements = [];
  const assigned = [];
  const q = {
    async query(sql, values = []) {
      statements.push({ sql, values });
      if (sql.includes('FROM howdi_org.howdi_org_crm_territories')) {
        return { rows: [{ id: 14, code: 'TR14', status: 'active' }] };
      }
      if (sql.includes('FROM howdi_org.howdi_org_crm_leads WHERE')) {
        return { rows: [{ id: 21, code: 'LD21', assigned_user_id: null, stage: 'open' }] };
      }
      if (sql.includes('SELECT s.user_id FROM howdi_org.howdi_org_crm_territory_sellers')) {
        return { rows: sellerCanSell ? [{ user_id: 87 }] : [] };
      }
      if (sql.includes('UPDATE howdi_org.howdi_org_crm_leads SET territory_id')) {
        assigned.push(values[3]);
      }
      return { rows: [] };
    },
  };
  return {
    db: { async asTenant(ctx, fn) { return fn(q); } },
    statements,
    assigned,
  };
}

const manager = { userId: 5, tenantId: 701, can: (cap) => cap === 'crm.manage' };

test('CRM auto-assignment selects an active territory seller only through the live crm.sell role capability', async () => {
  const f = fixture({ sellerCanSell: true });
  const result = await routeLead(f.db, manager, { territory: 'TR14', number: 'LD21' });
  const selector = f.statements.find(({ sql }) => sql.includes('SELECT s.user_id FROM howdi_org.howdi_org_crm_territory_sellers'));

  assert.equal(result.assigned_user_id, '87');
  assert.deepEqual(f.assigned, [87]);
  assert.match(selector.sql, /JOIN howdi_org\.howdi_org_memberships m/);
  assert.match(selector.sql, /m\.status = 'active'/);
  assert.match(selector.sql, /JOIN howdi_org\.howdi_org_role_bundles b/);
  assert.match(selector.sql, /JOIN howdi_org\.howdi_org_bundle_capabilities c/);
  assert.match(selector.sql, /c\.capability = 'crm\.sell'/);
  assert.match(selector.sql, /s\.tenant_id = \$2 AND s\.territory_id = \$1/);
  assert.deepEqual(selector.values, [14, 701]);
});

test('CRM auto-assignment leaves a territory lead unassigned after the seller capability is revoked', async () => {
  const f = fixture({ sellerCanSell: false });
  const result = await routeLead(f.db, manager, { territory: 'TR14', number: 'LD21' });

  assert.equal(result.assigned_user_id, null);
  assert.deepEqual(f.assigned, [null]);
  assert.equal(f.statements.some(({ sql }) => sql.includes('JOIN howdi_org.howdi_org_bundle_capabilities c')), true);
});

test('CRM seller selection remains scoped to the manager\'s active organisation tenant', async () => {
  const f = fixture({ sellerCanSell: true });
  await routeLead(f.db, manager, { territory: 'TR14', number: 'LD21' });
  const selector = f.statements.find(({ sql }) => sql.includes('SELECT s.user_id FROM howdi_org.howdi_org_crm_territory_sellers'));

  assert.match(selector.sql, /m\.tenant_id = s\.tenant_id/);
  assert.match(selector.sql, /s\.tenant_id = \$2/);
  assert.deepEqual(selector.values, [14, manager.tenantId]);
});
