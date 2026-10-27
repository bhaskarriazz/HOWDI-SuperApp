'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { createAdminAuthz } = require('../admin-authz.cjs');
const { createAdminAuditActivity } = require('../admin-audit-activity.cjs');

const connectionString = process.env.HOWDI_ADMIN_CASES_PG_URL;
test('Admin audit activity filters tenant events and requires a global grant in PostgreSQL', { skip: !connectionString }, async () => {
  const schema = `admin_audit_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const raw = new Pool({ connectionString, max: 3 });
  await raw.query(`CREATE SCHEMA "${schema}"`);
  const query = async (sql, values) => {
    const c = await raw.connect();
    try { await c.query(`SET search_path TO "${schema}",public`); return await c.query(sql, values); }
    finally { c.release(); }
  };
  const pool = { query, async connect() { const c = await raw.connect(); await c.query(`SET search_path TO "${schema}",public`); return c; } };
  try {
    await query(`CREATE TABLE howdi_staff (id BIGINT PRIMARY KEY,staff_code VARCHAR(20) UNIQUE,organization_id BIGINT,status VARCHAR(12) NOT NULL DEFAULT 'active')`);
    await query(`CREATE TABLE howdi_staff_audit (id BIGSERIAL PRIMARY KEY,at TIMESTAMPTZ NOT NULL DEFAULT NOW(),actor_staff_id BIGINT,actor_label VARCHAR(80) NOT NULL,session_id UUID,action VARCHAR(60) NOT NULL,target_staff_id BIGINT,organization_id BIGINT,ip_address VARCHAR(100),metadata JSONB NOT NULL DEFAULT '{}'::jsonb)`);
    await query(`CREATE TABLE howdi_admin_security_audit (id BIGSERIAL PRIMARY KEY,session_id UUID,staff_id BIGINT,username VARCHAR(120),action VARCHAR(100) NOT NULL,method VARCHAR(12),path TEXT,ip_address VARCHAR(100),metadata JSONB NOT NULL DEFAULT '{}'::jsonb,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await query(`INSERT INTO howdi_staff(id,staff_code,organization_id) VALUES(4,'STF-4',NULL),(5,'STF-5',17),(6,'STF-6',NULL),(7,'STF-7',17),(8,'STF-8',17)`);
    const authz = createAdminAuthz({ pool });
    await authz.ensureSchema();
    await query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES(4,'audit.read',NULL),(8,'audit.read',17)`);
    await query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,action,target_staff_id,organization_id,metadata) VALUES
      (4,'staff:STF-4#abcdef12','STAFF_LOGIN_FAILED',NULL,NULL,'{"reason":"password"}'),
      (5,'staff:STF-5#abcdef12','TENANT_STAFF_ACTION',NULL,17,'{}'),
      (4,'staff:STF-4#abcdef12','TENANT_METADATA_ACTION',NULL,NULL,'{"nested":{"organization_id":17}}'),
      (4,'staff:STF-4#abcdef12','TENANT_TARGET_ACTION',7,NULL,'{}')`);
    await query(`INSERT INTO howdi_admin_security_audit(staff_id,username,action,metadata) VALUES
      (4,'STF-4','ADMIN_SUPPORT_CASE_CLAIMED','{"resource_type":"support_case","resource_id":"internal-case-44","outcome":"success"}'),
      (4,'STF-4','ADMIN_SUPPORT_CASE_NOTE_ADDED','{"resource_type":"support_case","organization_id":17,"outcome":"success"}')`);

    const api = createAdminAuditActivity({ pool, authz, sendJSON(_res, status, body) { _res.code = status; _res.body = body; } });
    const call = async (staffId, staffCode) => {
      const req = { method: 'GET', url: '/api/admin/security/activity?limit=50&offset=0', adminSession: {
        auth_method: 'staff', staff_id: staffId, staff_code: staffCode, id: '44444444-4444-4444-8444-444444444444',
      } };
      const res = {};
      await api.handle(req, res, '/api/admin/security/activity', req.adminSession);
      return res;
    };

    const platform = await call(4, 'STF-4');
    assert.equal(platform.code, 200);
    assert.equal(platform.body.scope, 'platform_only');
    assert.equal(platform.body.count, 2);
    assert.deepEqual(Object.keys(platform.body.events[0]).sort(), ['action', 'actor', 'at', 'outcome', 'target']);
    assert.equal(platform.body.events.some((x) => x.actor === 'Staff · STF-4' && x.outcome === 'FAILED' && x.action === 'STAFF_LOGIN_FAILED'), true);
    assert.equal(platform.body.events.some((x) => x.action === 'ADMIN_SUPPORT_CASE_CLAIMED' && x.target === 'Support case'), true);
    assert.equal(JSON.stringify(platform.body.events).includes('internal-case-44'), false);
    assert.equal(Number((await query(`SELECT COUNT(*)::int AS count FROM howdi_staff_audit WHERE action='STAFF_AUDIT_ACTIVITY_READ' AND actor_staff_id=4`)).rows[0].count), 1);

    const tenantOnly = await call(8, 'STF-8');
    assert.equal(tenantOnly.code, 403);
    assert.equal(tenantOnly.body.code, 'FORBIDDEN');
  } finally {
    await raw.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await raw.end();
  }
});
