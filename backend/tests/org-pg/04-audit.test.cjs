'use strict';
// A1–A7 tamper-evident audit trail.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
const { appendAudit, verifyChain, chainHead } = require('../../org/org-audit.cjs');

let pool; let S; let db; let idA; let idB;
const countA = () => db.asAdmin('test.counter', async (q) => (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1`, [idA])).rows[0].n);
const verify = (id) => db.asAdmin('test.verifier', (q) => verifyChain(q, id));

test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool(10);
  S = await L.seed(pool);
  db = createOrgDb(pool);
  const ids = await db.asAdmin('test.lookup', async (q) => (await q.query(`SELECT public_code, id FROM howdi_org.howdi_org_tenants`)).rows);
  idA = String(ids.find((r) => r.public_code === S.A).id); idB = String(ids.find((r) => r.public_code === S.B).id);
});
test.after(async () => { await pool.end(); });

test('A1 every organisation write produces exactly one audit event in the same transaction', async () => {
  const ctx = await L.T.resolveSpace(db, L.U.lakshmi, S.A);
  let before = await countA();
  await L.T.addMembership(db, ctx, { userId: L.U.outsider, role: 'packing' });
  assert.equal(await countA(), before + 1);
  before = await countA();
  await L.T.setMembershipStatus(db, ctx, { userId: L.U.outsider, role: 'packing', to: 'active' });
  assert.equal(await countA(), before + 1);
  before = await countA();
  await L.T.transitionTenant(db, { admin: { username: 'test.sup', roles: ['org_supervisor'] }, code: S.A, to: 'suspended', reasonCode: L.RC('suspended'), expectedStatus: 'active', idempotencyKey: 'a1-suspend-key-000001' });
  assert.equal(await countA(), before + 1);
  await L.T.transitionTenant(db, { admin: { username: 'test.sup', roles: ['org_supervisor'] }, code: S.A, to: 'active', reasonCode: 'suspension_resolved', expectedStatus: 'suspended', idempotencyKey: 'a1-restore-key-000001' });
});

test('A2 a write that fails part-way leaves no audit event and no partial data', async () => {
  const before = await countA();
  const ctx = await L.T.resolveSpace(db, L.U.lakshmi, S.A);
  await assert.rejects(db.asTenant(ctx, async (q) => {
    await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: L.U.lakshmi, action: 'test.partial', subjectType: 'tenant', subjectRef: S.A });
    throw new Error('simulated failure after the audit insert');
  }), /simulated failure/);
  await assert.rejects(L.T.transitionTenant(db, { admin: { username: 'test.sup', roles: ['org_supervisor'] }, code: S.A, to: 'closed', reasonCode: L.RC('closed'), expectedStatus: 'active', idempotencyKey: 'a2-illegal-key-00001' }), /cannot move from active to closed/);
  assert.equal(await countA(), before);
  const t = await db.asAdmin('test.check', async (q) => (await q.query(`SELECT status FROM howdi_org.howdi_org_tenants WHERE id = $1`, [idA])).rows[0]);
  assert.equal(t.status, 'active');
});

test('A3 the hash chain verifies end-to-end for every organisation', async () => {
  for (const id of [idA, idB]) {
    const v = await verify(id);
    assert.equal(v.ok, true, JSON.stringify(v)); assert.ok(v.count > 3); assert.match(v.head.hash, /^[0-9a-f]{64}$/);
  }
});

test('A4 a privileged edit, deletion or reordering of a stored audit row is detected at that row', async () => {
  await L.withMigrator(async (c) => {
    // Privileged database access (the owner) can switch the append-only trigger off — the threat the chain detects.
    await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'tamper-test', false)`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events NO FORCE ROW LEVEL SECURITY`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events DISABLE TRIGGER howdi_org_audit_no_update_delete`);
    await c.query(`UPDATE howdi_org.howdi_org_audit_events SET detail = jsonb_set(detail, '{reason_code}', '"rewritten"') WHERE tenant_id = $1 AND seq = 2`, [idA]);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events ENABLE TRIGGER howdi_org_audit_no_update_delete`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events FORCE ROW LEVEL SECURITY`);
  });
  let v = await verify(idA);
  assert.equal(v.ok, false); assert.equal(v.brokenAt, '2'); assert.equal(v.problem, 'content hash mismatch');

  await L.withMigrator(async (c) => {
    await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'tamper-test', false)`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events NO FORCE ROW LEVEL SECURITY`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events DISABLE TRIGGER howdi_org_audit_no_update_delete`);
    await c.query(`DELETE FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 AND seq = 3`, [idB]);
    await c.query(`UPDATE howdi_org.howdi_org_audit_events SET seq = seq + 1000 WHERE tenant_id = $1 AND seq = 5`, [idB]);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events ENABLE TRIGGER howdi_org_audit_no_update_delete`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events FORCE ROW LEVEL SECURITY`);
  });
  v = await verify(idB);
  assert.equal(v.ok, false); assert.equal(v.brokenAt, '4'); assert.match(v.problem, /sequence gap/);
});

test('A5 the app role cannot UPDATE, DELETE or TRUNCATE audit events; the owner is stopped by the trigger unless it deliberately disables it (that privileged path is what A4 detects)', async () => {
  const ctx = await L.T.resolveSpace(db, L.U.arjun, S.B);
  await assert.rejects(db.asTenant(ctx, (q) => q.query(`UPDATE howdi_org.howdi_org_audit_events SET action = 'x.y' WHERE tenant_id = $1`, [ctx.tenantId])), /permission denied/);
  await assert.rejects(db.asTenant(ctx, (q) => q.query(`DELETE FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1`, [ctx.tenantId])), /permission denied/);
  await assert.rejects(db.asTenant(ctx, (q) => q.query(`TRUNCATE howdi_org.howdi_org_audit_events`)), /permission denied/);
  await L.withMigrator(async (c) => {
    // Even with row-level security relaxed for the owner, the append-only trigger still refuses every change.
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events NO FORCE ROW LEVEL SECURITY`);
    try {
      await assert.rejects(c.query(`UPDATE howdi_org.howdi_org_audit_events SET action = 'x.y' WHERE tenant_id = $1`, [idA]), /append-only/);
      await assert.rejects(c.query(`DELETE FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1`, [idA]), /append-only/);
      await assert.rejects(c.query(`TRUNCATE howdi_org.howdi_org_audit_events`), /append-only/);
    } finally { await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events FORCE ROW LEVEL SECURITY`); }
  });
});

test('A6 100 concurrent writes to one organisation keep the chain continuous and in order', async () => {
  const fresh = await L.T.createTenantApplication(db, { userId: L.U.outsider, kind: 'store', displayName: 'Concurrency Store (example)' });
  const id = await db.asAdmin('test.lookup', async (q) => String((await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [fresh.code])).rows[0].id));
  await Promise.all(Array.from({ length: 100 }, (_, i) => db.asTenant({ tenantId: id, userId: L.U.outsider }, (q) =>
    appendAudit(q, { tenantId: id, actorKind: 'member', actorUserId: L.U.outsider, action: 'test.concurrent', subjectType: 'tenant', subjectRef: fresh.code, detail: { i } }))));
  const v = await verify(id);
  assert.equal(v.ok, true, JSON.stringify(v)); assert.equal(v.count, 101); assert.equal(v.head.seq, '101');
});

test('A7 deleting the newest events is caught by comparing with an exported chain head', async () => {
  const fresh = await L.T.createTenantApplication(db, { userId: L.U.outsider, kind: 'store', displayName: 'Anchor Store (example)' });
  const id = await db.asAdmin('test.lookup', async (q) => String((await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [fresh.code])).rows[0].id));
  for (let i = 0; i < 3; i += 1) await db.asTenant({ tenantId: id, userId: L.U.outsider }, (q) => appendAudit(q, { tenantId: id, actorKind: 'member', actorUserId: L.U.outsider, action: 'test.anchor', subjectType: 'tenant', subjectRef: fresh.code }));
  const exported = await db.asAdmin('test.anchor', (q) => chainHead(q, id)); // stored outside the database in operations
  await L.withMigrator(async (c) => {
    await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'tamper-test', false)`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events NO FORCE ROW LEVEL SECURITY`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events DISABLE TRIGGER howdi_org_audit_no_update_delete`);
    await c.query(`DELETE FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 AND seq = (SELECT max(seq) FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1)`, [id]);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events ENABLE TRIGGER howdi_org_audit_no_update_delete`);
    await c.query(`ALTER TABLE howdi_org.howdi_org_audit_events FORCE ROW LEVEL SECURITY`);
  });
  const v = await verify(id);
  assert.equal(v.ok, true, 'the remaining chain is internally consistent');
  assert.notDeepEqual(v.head, exported, 'but it no longer matches the exported head, so the truncation is detected');
});
