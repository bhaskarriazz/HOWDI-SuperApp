'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listLeads, leadDetail } = require('../org/org-crm.cjs');

function dbFixture() {
  const queries = [];
  const db = {
    async asTenant(ctx, fn) {
      const q = {
        async query(sql, params = []) {
          const text = String(sql).trim();
          queries.push({ text, params });
          if (text.includes('FROM howdi_org.howdi_org_crm_leads WHERE')) {
            return { rows: [{ id: 11, code: 'L11', tenant_id: ctx.tenantId, assigned_user_id: 7, customer_id: 91, stage: 'new' }] };
          }
          if (text.includes('LEFT JOIN howdi_org.howdi_org_crm_customers')) {
            // A deliberately malformed cross-tenant customer_id must not hydrate PII.
            const tenantSafe = text.includes('c.tenant_id = l.tenant_id');
            return { rows: [{ code: 'L11', name: 'Lead A', customer: tenantSafe ? null : 'C91' }] };
          }
          if (text.includes('crm_activities')) return { rows: [] };
          if (text.includes('crm_followups')) return { rows: [] };
          if (text.includes('crm_quotes')) return { rows: [] };
          throw new Error(`unexpected query: ${text}`);
        },
      };
      return fn(q);
    },
  };
  return { db, queries };
}

test('CRM listLeads constrains customer hydration to the lead tenant', async () => {
  const f = dbFixture();
  const rows = await listLeads(f.db, { tenantId: 101, userId: 7, can: (cap) => cap === 'crm.view' }, {});
  assert.equal(rows[0].customer, null);
  const sql = f.queries.find((q) => q.text.includes('LEFT JOIN howdi_org.howdi_org_crm_customers')).text;
  assert.match(sql, /c\.id\s*=\s*l\.customer_id\s+AND\s+c\.tenant_id\s*=\s*l\.tenant_id/);
});

test('CRM leadDetail does not expose a mismatched-tenant customer association', async () => {
  const f = dbFixture();
  const row = await leadDetail(f.db, { tenantId: 202, userId: 7, can: (cap) => cap === 'crm.view' }, { number: 'L11' });
  assert.equal(row.customer, null);
  const sql = f.queries.find((q) => q.text.includes('LEFT JOIN howdi_org.howdi_org_crm_customers')).text;
  assert.match(sql, /c\.id\s*=\s*l\.customer_id\s+AND\s+c\.tenant_id\s*=\s*l\.tenant_id/);
});

test('CRM denies unauthorised context before tenant queries', async () => {
  const f = dbFixture();
  const ctx = { tenantId: 101, userId: 9, can: () => false };
  await assert.rejects(listLeads(f.db, ctx, {}), (e) => e.http === 403 && e.code === 'NOT_ALLOWED');
  assert.equal(f.queries.length, 0);
});
