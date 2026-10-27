'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { createAdminAuthz } = require('../admin-authz.cjs');
const { createAdminCases } = require('../admin-cases.cjs');

const connectionString = process.env.HOWDI_ADMIN_CASES_PG_URL;
test('Admin support case lifecycle uses PostgreSQL locks and mandatory audit writes', { skip: !connectionString }, async (t) => {
  const schema = `admin_cases_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const raw = new Pool({ connectionString, max: 5 });
  await raw.query(`CREATE SCHEMA "${schema}"`);
  const query = async (sql, values) => {
    const c = await raw.connect();
    try { await c.query(`SET search_path TO "${schema}",public`); return await c.query(sql, values); }
    finally { c.release(); }
  };
  const pool = {
    query,
    async connect() { const c = await raw.connect(); await c.query(`SET search_path TO "${schema}",public`); return c; },
  };
  try {
    await query(`CREATE TABLE howdi_staff (id BIGINT PRIMARY KEY,staff_code VARCHAR(20) UNIQUE,display_name VARCHAR(120),role VARCHAR(30),status VARCHAR(12) NOT NULL DEFAULT 'active')`);
    await query(`CREATE TABLE howdi_admin_sessions (id UUID PRIMARY KEY)`);
    await query(`CREATE TABLE howdi_admin_security_audit (id BIGSERIAL PRIMARY KEY,session_id UUID,staff_id BIGINT,username VARCHAR(120),action VARCHAR(100) NOT NULL,method VARCHAR(12),path TEXT,ip_address VARCHAR(100),metadata JSONB NOT NULL DEFAULT '{}'::jsonb,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await query(`CREATE TABLE howdi_admin_support_queue_v165c (id BIGSERIAL PRIMARY KEY,module VARCHAR(30) NOT NULL,user_id UUID,reference_type VARCHAR(50),reference_id VARCHAR(180),subject VARCHAR(220),priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL',status VARCHAR(24) NOT NULL DEFAULT 'OPEN',assigned_admin_user_id UUID,sla_due_at TIMESTAMPTZ,internal_notes TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await query(`INSERT INTO howdi_staff(id,staff_code,display_name,role,status) VALUES(7,'STF-7','Seven','support','active'),(8,'STF-8','Eight','support','active')`);
    await query(`INSERT INTO howdi_admin_sessions(id) VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222')`);
    await query(`INSERT INTO howdi_admin_support_queue_v165c(module,subject,user_id) VALUES('PLATFORM','Account help','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')`);

    const authz = createAdminAuthz({ pool });
    await authz.ensureSchema();
    for (const staffId of [7, 8]) for (const action of ['support.case.read', 'support.case.update']) {
      await query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`, [staffId, action]);
    }
    const api = createAdminCases({ pool, authz, getBody: async (req) => req.body,
      sendJSON(_res, status, body) { _res.code = status; _res.body = body; } });
    await api.ensureSchema();

    async function call(staffId, sessionId, method, path, body = {}) {
      const req = { method, url: path, headers: {}, body,
        adminSession: { auth_method: 'staff', staff_id: staffId, staff_code: `STF-${staffId}`, id: sessionId }, socket: {} };
      const res = {};
      await api.handle(req, res, new URL(`http://local${path}`));
      return res;
    }

    const list = await call(7, '11111111-1111-4111-8111-111111111111', 'GET', '/api/admin/v165c/support?status=OPEN');
    assert.equal(list.code, 200); assert.equal(list.body.count, 1);
    assert.equal('user_id' in list.body.cases[0], false);

    const created = await call(7, '11111111-1111-4111-8111-111111111111', 'POST', '/api/admin/v165c/support', {
      module: 'SHOP', subject: 'Order help', referenceType: 'ORDER', referenceId: 'ORD-1',
      userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });
    assert.equal(created.code, 201);
    assert.equal(created.body.case_status, 'OPEN');
    const createdRow = (await query(`SELECT user_id,module,subject FROM howdi_admin_support_queue_v165c WHERE id=$1`, [created.body.case_id])).rows[0];
    assert.equal(createdRow.user_id, null);
    assert.equal(createdRow.module, 'SHOP');
    assert.equal(Number((await query(`SELECT count(*)::int AS n FROM howdi_admin_support_events_v165c WHERE support_case_id=$1 AND action='CASE_CREATED'`, [created.body.case_id])).rows[0].n), 1);
    assert.equal(Number((await query(`SELECT count(*)::int AS n FROM howdi_admin_security_audit WHERE action='ADMIN_SUPPORT_CASE_CREATED' AND metadata->>'resource_id'=$1`, [created.body.case_id])).rows[0].n), 1);

    const claim = await call(7, '11111111-1111-4111-8111-111111111111', 'PATCH', '/api/admin/v165c/support/1', { action: 'claim' });
    assert.equal(claim.code, 200); assert.equal(claim.body.action, 'CLAIMED');
    assert.equal(Number((await query(`SELECT assigned_staff_id FROM howdi_admin_support_queue_v165c WHERE id=1`)).rows[0].assigned_staff_id), 7);

    const competitor = await call(8, '22222222-2222-4222-8222-222222222222', 'PATCH', '/api/admin/v165c/support/1', { action: 'note', note: 'Unauthorized change' });
    assert.equal(competitor.code, 409); assert.equal(competitor.body.code, 'NOT_CASE_OWNER');

    const transition = await call(7, '11111111-1111-4111-8111-111111111111', 'PATCH', '/api/admin/v165c/support/1', { action: 'status', status: 'IN_PROGRESS' });
    assert.equal(transition.code, 200); assert.equal(transition.body.case_status, 'IN_PROGRESS');
    const note = await call(7, '11111111-1111-4111-8111-111111111111', 'PATCH', '/api/admin/v165c/support/1', { action: 'note', note: 'Checked with the account team.' });
    assert.equal(note.code, 200);
    const escalation = await call(7, '11111111-1111-4111-8111-111111111111', 'PATCH', '/api/admin/v165c/support/1', { action: 'escalate', note: 'Needs supervisor review.' });
    assert.equal(escalation.code, 200);

    const detail = await call(7, '11111111-1111-4111-8111-111111111111', 'GET', '/api/admin/v165c/support/1');
    assert.equal(detail.code, 200); assert.equal(detail.body.events.length, 4);
    assert.match(detail.body.item.internal_notes, /Checked with the account team\./);
    assert.equal(detail.body.events.some((e) => e.action === 'ESCALATION_RECORDED'), true);

    await query(`INSERT INTO howdi_admin_support_queue_v165c(module,subject,user_id) VALUES('PLATFORM','Concurrent claim','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')`);
    const [claimSeven, claimEight] = await Promise.all([
      call(7, '11111111-1111-4111-8111-111111111111', 'PATCH', '/api/admin/v165c/support/2', { action: 'claim' }),
      call(8, '22222222-2222-4222-8222-222222222222', 'PATCH', '/api/admin/v165c/support/2', { action: 'claim' }),
    ]);
    assert.deepEqual([claimSeven.code, claimEight.code].sort(), [200, 409]);
    assert.equal(Number((await query(`SELECT assigned_staff_id FROM howdi_admin_support_queue_v165c WHERE id=2`)).rows[0].assigned_staff_id) === 7 || Number((await query(`SELECT assigned_staff_id FROM howdi_admin_support_queue_v165c WHERE id=2`)).rows[0].assigned_staff_id) === 8, true);
    assert.equal(Number((await query(`SELECT count(*)::int AS n FROM howdi_admin_support_events_v165c WHERE support_case_id=2`)).rows[0].n), 1);

    await query(`DROP TABLE howdi_admin_security_audit`);
    const failedAudit = await call(7, '11111111-1111-4111-8111-111111111111', 'PATCH', '/api/admin/v165c/support/1', { action: 'release' });
    assert.equal(failedAudit.code, 500);
    assert.equal((await query(`SELECT assigned_staff_id FROM howdi_admin_support_queue_v165c WHERE id=1`)).rows[0].assigned_staff_id, '7');
    assert.equal(Number((await query(`SELECT count(*)::int AS n FROM howdi_admin_support_events_v165c WHERE support_case_id=1`)).rows[0].n), 4);
  } finally {
    await raw.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await raw.end();
  }
});
