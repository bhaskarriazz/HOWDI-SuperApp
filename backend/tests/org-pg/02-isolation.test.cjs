'use strict';
// I1–I10 tenant isolation · C1–C3 missing tenant context.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const { createOrgDb, setScope } = require('../../org/org-db.cjs');

let pool; let h; let S; let db;
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool(5);
  S = await L.seed(pool);
  db = createOrgDb(pool);
  h = await L.startHarness(pool);
});
test.after(async () => { await h.close(); await pool.end(); });

const handles = (r) => r.json.members.map((m) => m.handle).sort();
const tenantIdOf = async (code) => (await db.asAdmin('test.lookup', async (q) => (await q.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [code])).rows[0].id));

test('I1 an owner lists only their own organisation\'s current members, by @handle', async () => {
  const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': S.A }) });
  assert.equal(r.status, 200);
  assert.equal(r.json.space, S.A);
  assert.deepEqual(handles(r), ['@lakshmi', '@meena', '@newbie', '@paused', '@ravi', '@swathi']);
  assert.ok(!handles(r).includes('@former'), 'ended members are not listed');
  assert.ok(!handles(r).includes('@arjun') && !handles(r).includes('@naresh'), 'no members of another organisation');
});

test('I2 an owner gets 403 for any organisation they do not belong to, and only sees their own Spaces', async () => {
  for (const code of [S.B, S.C, S.D, 'ORG-AAAAAA']) {
    const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': code }) });
    assert.equal(r.status, 403); assert.equal(r.json.code, 'NOT_A_MEMBER'); assert.equal(r.json.members, undefined);
  }
  const s = await h.call('GET', '/api/v8/org/spaces', { headers: L.asMember(L.U.lakshmi) });
  assert.deepEqual(s.json.spaces.map((x) => x.code), [S.A]);
});

test('I3 row-level security alone returns only the scoped organisation\'s rows (application filter removed)', async () => {
  const idA = await tenantIdOf(S.A);
  const r = await db.asTenant({ tenantId: idA, userId: L.U.lakshmi }, async (q) => ({
    tenants: (await q.query(`SELECT DISTINCT id FROM howdi_org.howdi_org_tenants`)).rows.map((x) => String(x.id)),
    members: (await q.query(`SELECT DISTINCT tenant_id FROM howdi_org.howdi_org_memberships`)).rows.map((x) => String(x.tenant_id)),
    audit: (await q.query(`SELECT DISTINCT tenant_id FROM howdi_org.howdi_org_audit_events`)).rows.map((x) => String(x.tenant_id)),
  }));
  assert.deepEqual(r, { tenants: [String(idA)], members: [String(idA)], audit: [String(idA)] });
});

test('I4 with no context set, every organisation table returns zero rows', async () => {
  const c = await pool.connect();
  try {
    for (const t of ['howdi_org_tenants', 'howdi_org_memberships', 'howdi_org_audit_events']) {
      assert.equal((await c.query(`SELECT count(*)::int AS n FROM howdi_org.${t}`)).rows[0].n, 0, t);
    }
    await c.query('BEGIN');
    await c.query(`SELECT set_config('howdi_org.scope', 'tenant', true)`);
    assert.equal((await c.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_memberships`)).rows[0].n, 0, 'tenant scope without a tenant id');
    await c.query(`SELECT set_config('howdi_org.scope', 'admin', true)`);
    assert.equal((await c.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_tenants`)).rows[0].n, 0, 'admin scope without a verified admin name');
    await c.query('ROLLBACK');
  } finally { c.release(); }
});

test('I5 a person in two organisations sees each one only through the Space currently checked', async () => {
  const s = await h.call('GET', '/api/v8/org/spaces', { headers: L.asMember(L.U.shared) });
  assert.deepEqual(s.json.spaces.map((x) => x.code).sort(), [S.A, S.B].sort());
  const a = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.shared, { 'x-howdi-space': S.A }) });
  const b = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.shared, { 'x-howdi-space': S.B }) });
  assert.ok(handles(a).includes('@lakshmi') && !handles(a).includes('@arjun'));
  assert.ok(handles(b).includes('@arjun') && !handles(b).includes('@lakshmi'));
});

test('I6 suspended, ended and invited members are refused', async () => {
  for (const u of [L.U.suspended, L.U.ended, L.U.invited]) {
    const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(u, { 'x-howdi-space': S.A }) });
    assert.equal(r.status, 403, `user ${u}`); assert.equal(r.json.code, 'NOT_A_MEMBER');
  }
});

test('I7 members of a suspended organisation are refused; HOWDI Admin can still read it', async () => {
  const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.cora, { 'x-howdi-space': S.C }) });
  assert.equal(r.status, 403);
  const s = await h.call('GET', '/api/v8/org/spaces', { headers: L.asMember(L.U.cora) });
  assert.deepEqual(s.json.spaces, []);
  const a = await h.call('GET', `/api/admin/v1/org/tenants/${S.C}`, { headers: L.asAdmin(['org_auditor']) });
  assert.equal(a.status, 200); assert.equal(a.json.tenant.status, 'suspended');
});

test('I8 1,000 interleaved requests on a 5-connection pool never leak context between organisations', async () => {
  const results = [];
  // Keep enough HTTP concurrency to contend for the five-connection DB pool,
  // without overflowing the local server's listen backlog with 1,000 sockets.
  const batchSize = 50;
  for (let start = 0; start < 1000; start += batchSize) {
    const batch = [];
    for (let i = start; i < Math.min(start + batchSize, 1000); i += 1) {
      const inA = i % 2 === 0;
      batch.push(h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.shared, { 'x-howdi-space': inA ? S.A : S.B }) })
        .then((r) => ({ inA, r })));
    }
    results.push(...await Promise.all(batch));
  }
  for (const { inA, r } of results) {
    assert.equal(r.status, 200);
    const hs = handles(r);
    if (inA) assert.ok(hs.includes('@lakshmi') && !hs.includes('@arjun'));
    else assert.ok(hs.includes('@arjun') && !hs.includes('@lakshmi'));
  }
  const clients = await Promise.all([1, 2, 3, 4, 5].map(() => pool.connect()));
  try {
    for (const c of clients) {
      const v = (await c.query(`SELECT coalesce(current_setting('howdi_org.scope', true), '') AS s, coalesce(current_setting('howdi_org.tenant_id', true), '') AS t`)).rows[0];
      assert.deepEqual(v, { s: '', t: '' }, 'no organisation context survives on a pooled connection');
    }
  } finally { clients.forEach((c) => c.release()); }
});

test('I9 cross-organisation INSERTs are refused by the database', async () => {
  const idA = await tenantIdOf(S.A); const idB = await tenantIdOf(S.B);
  const ctxA = { tenantId: idA, userId: L.U.lakshmi };
  const forgedMembership = `INSERT INTO howdi_org.howdi_org_memberships (tenant_id, user_id, bundle_id, status)
     SELECT $1, 9001, id, 'invited' FROM howdi_org.howdi_org_role_bundles WHERE code = 'catalog'`;
  // Refused for the app role. (The bundle-kind trigger runs first and also cannot see organisation B.)
  await assert.rejects(db.asTenant(ctxA, (q) => q.query(forgedMembership, [idB])), /row-level security|does not match organisation kind/);
  // The row-level security policy refuses it on its own: same insert with the trigger switched off (owner, FORCEd RLS).
  await L.withMigrator(async (c) => {
    await c.query(`ALTER TABLE howdi_org.howdi_org_memberships DISABLE TRIGGER howdi_org_memberships_bundle_kind`);
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('howdi_org.scope', 'tenant', true), set_config('howdi_org.tenant_id', $1, true)`, [String(idA)]);
      await assert.rejects(c.query(forgedMembership, [idB]), /new row violates row-level security policy/);
      await c.query('ROLLBACK');
    } finally { await c.query(`ALTER TABLE howdi_org.howdi_org_memberships ENABLE TRIGGER howdi_org_memberships_bundle_kind`); }
  });
  await assert.rejects(db.asTenant(ctxA, (q) => q.query(
    `INSERT INTO howdi_org.howdi_org_audit_events (tenant_id, seq, actor_kind, action, subject_type, subject_ref, created_at, content_hash, prev_hash, hash)
     VALUES ($1, 999, 'system', 'x.forged', 'tenant', 'x', now(), decode(repeat('00',32),'hex'), decode(repeat('00',32),'hex'), decode(repeat('00',32),'hex'))`, [idB])), /row-level security/);
  await assert.rejects(db.asTenant(ctxA, (q) => q.query(
    `INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, created_by_user_id) VALUES ('ORG-ZZZZZZ', 'store', 'Forged', 1001)`)), /row-level security/);
  await assert.rejects(db.asUser(L.U.lakshmi, (q) => q.query(
    `INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, created_by_user_id) VALUES ('ORG-ZZZZZY', 'store', 'Forged for someone else', 2001)`)), /row-level security/);
});

test('I10 cross-organisation UPDATEs change nothing and DELETEs are not permitted at all', async () => {
  const idA = await tenantIdOf(S.A); const idB = await tenantIdOf(S.B);
  const ctxA = { tenantId: idA, userId: L.U.lakshmi };
  const upd = await db.asTenant(ctxA, (q) => q.query(`UPDATE howdi_org.howdi_org_memberships SET status = 'suspended' WHERE tenant_id = $1`, [idB]));
  assert.equal(upd.rowCount, 0);
  const updT = await db.asTenant(ctxA, (q) => q.query(`UPDATE howdi_org.howdi_org_tenants SET status = 'closed' WHERE id = $1 OR id = $2`, [idA, idB]));
  assert.equal(updT.rowCount, 0, 'members cannot change organisation status, not even their own');
  await assert.rejects(db.asTenant(ctxA, (q) => q.query(`UPDATE howdi_org.howdi_org_memberships SET tenant_id = $1 WHERE tenant_id = $2`, [idB, idA])), /permission denied/);
  await assert.rejects(db.asTenant(ctxA, (q) => q.query(`DELETE FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1`, [idB])), /permission denied/);
  await assert.rejects(db.asTenant(ctxA, (q) => q.query(`DELETE FROM howdi_org.howdi_org_tenants WHERE id = $1`, [idB])), /permission denied/);
  const b = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.arjun, { 'x-howdi-space': S.B }) });
  assert.ok(b.json.members.every((m) => m.status === 'active'), 'organisation B unchanged');
});

test('C1 the scoped query wrapper refuses to run without a verified context', async () => {
  const c = await pool.connect();
  try {
    await assert.rejects(setScope(c, 'tenant', {}), /tenant scope requires a verified tenant id/);
    await assert.rejects(setScope(c, 'user', {}), /user scope requires a verified user id/);
    await assert.rejects(setScope(c, 'admin', {}), /admin scope requires a verified admin username/);
    await assert.rejects(setScope(c, 'superuser', { tenantId: 1 }), /invalid org scope/);
    await assert.rejects(setScope(c, 'tenant', { tenantId: "1; SELECT 1" }), /tenant scope requires a verified tenant id/);
  } finally { c.release(); }
});

test('C2 the members route requires a Space and a signed-in account', async () => {
  const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi) });
  assert.equal(r.status, 400); assert.equal(r.json.code, 'SPACE_REQUIRED');
  const n = await h.call('GET', '/api/v8/org/members', { headers: { 'x-howdi-space': S.A } });
  assert.equal(n.status, 401); assert.equal(n.json.code, 'SIGN_IN_REQUIRED');
});

test('C3 a malformed or injected Space value is refused', async () => {
  for (const v of ['org-abcdef', "ORG-AAAAAA' OR '1'='1", '1', 'ORG-AAAAAAA', '../ORG-AAAAAA']) {
    const r = await h.call('GET', '/api/v8/org/members', { headers: L.asMember(L.U.lakshmi, { 'x-howdi-space': v }) });
    assert.equal(r.status, 403, v);
  }
});
