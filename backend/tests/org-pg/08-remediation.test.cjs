'use strict';
// PR #18 remediation (Codex Main review): K1–K3 store-only activation · X6–X8 audit API response allowlists.
// These run against the isolated harness (Organisation OS modules only, session doubles). Actual-server evidence is in
// tests/org-server/ and is reported separately.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');
const { appendAudit } = require('../../org/org-audit.cjs');
const { auditDetailFor, AUDIT_DETAIL_ALLOWLIST } = require('../../org/org-admin-api-v1.cjs');

let pool; let h; let S; let db;
const SUP = { username: 'test.sup', roles: ['org_supervisor'] };
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool(5);
  S = await L.seed(pool);
  db = createOrgDb(pool);
  h = await L.startHarness(pool);
});
test.after(async () => { await h.close(); await pool.end(); });

const idOf = (code) => db.asAdmin('test.lookup', async (q) => String((await q.query(
  `SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [code])).rows[0].id));
const eventCount = (id) => db.asAdmin('test.counter', async (q) => (await q.query(
  `SELECT count(*)::int n FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1`, [id])).rows[0].n);
// Bypasses the runtime check on purpose: proves the schema still accepts every kind for future slices.
const insertDirect = (kind, name, code) => db.asUser(L.U.outsider, async (q) => (await q.query(
  `INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, created_by_user_id)
   VALUES ($1, $2, $3, $4) RETURNING public_code`, [code, kind, name, L.U.outsider])).rows[0].public_code);

test('K1 only stores can apply; school, college, startup and other are refused at runtime with no row and no audit event', async () => {
  const before = await db.asAdmin('t', async (q) => (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_tenants`)).rows[0].n);
  for (const kind of ['school', 'college', 'startup', 'other']) {
    await assert.rejects(L.T.createTenantApplication(db, { userId: L.U.outsider, kind, displayName: `A ${kind} (example)` }),
      (e) => e.code === 'KIND_NOT_AVAILABLE' && e.http === 400, kind);
  }
  await assert.rejects(L.T.createTenantApplication(db, { userId: L.U.outsider, kind: 'hospital', displayName: 'Unknown kind' }), (e) => e.code === 'INVALID_KIND');
  const after = await db.asAdmin('t', async (q) => (await q.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_tenants`)).rows[0].n);
  assert.equal(after, before);
  const ok = await L.T.createTenantApplication(db, { userId: L.U.outsider, kind: 'store', displayName: 'Store still works (example)' });
  assert.equal(ok.status, 'applied');
});

test('K2 the schema still accepts all five kinds (preserved for future slices)', async () => {
  const def = await db.asAdmin('t', async (q) => (await q.query(
    `SELECT pg_get_constraintdef(c.oid) d FROM pg_constraint c JOIN pg_class r ON r.oid = c.conrelid
     WHERE r.relname = 'howdi_org_tenants' AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%kind%'`)).rows.map((r) => r.d).join(' '));
  for (const kind of ['store', 'school', 'college', 'startup', 'other']) assert.match(def, new RegExp(`'${kind}'`), kind);
});

test('K3 a non-store organisation cannot be moved into approval or any later status; review steps are still allowed', async () => {
  const code = await insertDirect('school', 'Legacy School Row (example)', 'ORG-SKQAAA');
  const id = await idOf(code);
  const move = (to, expectedStatus, key) => L.T.transitionTenant(db, { admin: SUP, code, to, reasonCode: to === 'rejected' ? 'ineligible_business' : L.RC(to), expectedStatus, idempotencyKey: key });
  await move('under_verification', 'applied', 'k3-start-review-000001');
  const before = await eventCount(id);
  await assert.rejects(move('approved', 'under_verification', 'k3-approve-000000001'), (e) => e.code === 'KIND_NOT_AVAILABLE' && e.http === 422);
  assert.equal(await eventCount(id), before, 'a refused activation writes no audit event');
  const st = await db.asAdmin('t', async (q) => (await q.query(`SELECT status FROM howdi_org.howdi_org_tenants WHERE id = $1`, [id])).rows[0].status);
  assert.equal(st, 'under_verification');
  // Rejection or a correction request (not activation) remain possible so a stray record can be closed out.
  await move('rejected', 'under_verification', 'k3-reject-0000000001');
  // Through the real Admin API route as well.
  const code2 = await insertDirect('college', 'Legacy College Row (example)', 'ORG-CKQAAA');
  const post = (body, key) => h.call('POST', `/api/admin/v1/org/tenants/${code2}/transitions`, { headers: { ...L.asAdmin(['org_supervisor'], 'test.sup'), 'idempotency-key': key }, body: body && body.to === 'approved' && !('declaration' in body) ? { ...body, declaration: L.DECL } : body });
  assert.equal((await post({ to: 'under_verification', reason_code: 'review_started', expected_status: 'applied' }, 'k3-http-start-000001')).status, 200);
  const r = await post({ to: 'approved', reason_code: 'documents_verified', expected_status: 'under_verification' }, 'k3-http-approve-00001');
  assert.equal(r.status, 422); assert.equal(r.json.code, 'KIND_NOT_AVAILABLE');
});

// ---------- audit API allowlists ----------
const MARKERS = ['+919800000001', 'leak@example.invalid', 'PLANTED-WALLET', 'PLANTED-AADHAAR', 'planted-idem-key-000001',
  '+919800000002', 'PLANTED-NESTED-TO', '+919800000003', '+919800000004', 'PLANTED-NOTE', 'PLANTED-ARRAY', 'PLANTED-SUBJECT',
  'PLANTED-PROTO', 'PLANTED-ROLE-OBJ'];

async function plant(tenantId) {
  const put = (action, detail, subjectType = 'tenant') => db.asTenant({ tenantId, userId: L.U.lakshmi }, (q) => appendAudit(q, {
    tenantId, actorKind: 'member', actorUserId: L.U.lakshmi, action, subjectType, subjectRef: 'planted', detail }));
  await put('tenant.transition', { from: 'active', to: 'suspended', reason: 'planted reason', idempotency_key: 'planted-idem-key-000001',
    phone: '+919800000001', email: 'leak@example.invalid', wallet: { balance: 'PLANTED-WALLET' }, nested: { deep: { aadhaar: 'PLANTED-AADHAAR' } } });
  await put('tenant.transition', { from: 'active', to: { nested: 'PLANTED-NESTED-TO' }, reason: { text: 'x', phone: '+919800000002' } });
  await put('membership.invited', { role: 'packing', subject_user_id: L.U.outsider, user_id: L.U.outsider, contact: { phone: '+919800000003' } }, 'membership');
  await put('membership.invited', { role: { code: 'PLANTED-ROLE-OBJ' }, subject_user_id: 'PLANTED-SUBJECT' }, 'membership');
  await put('custom.planted', { phone: '+919800000004', note: 'PLANTED-NOTE' });
  await put('tenant.applied', { kind: 'store', history: ['PLANTED-ARRAY'] });
  await put('audit.read', JSON.parse('{"from_seq":"1","__proto__":{"polluted":"PLANTED-PROTO"},"constructor":"PLANTED-PROTO"}'));
}

async function allAuditEvents(code, roles = ['org_auditor']) {
  const events = []; let cursor = null; const bodies = [];
  do {
    const r = await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit${cursor ? `?cursor=${cursor}` : ''}`, { headers: L.asAdmin(roles, 'test.auditor') });
    assert.equal(r.status, 200); bodies.push(JSON.stringify(r.json));
    events.push(...r.json.events); cursor = r.json.next_cursor;
  } while (cursor);
  return { events, text: bodies.join('\n') };
}

test('X6 unexpected sensitive fields stored in audit detail — top-level, nested, in arrays, or under unknown event types — are never returned', async () => {
  const idA = await idOf(S.A);
  await plant(idA);
  const { events, text } = await allAuditEvents(S.A);
  for (const m of MARKERS) assert.ok(!text.includes(m), `planted value ${m} must not appear in the audit response`);
  for (const k of ['"phone"', '"email"', '"wallet"', '"nested"', '"contact"', '"history"', '"note"', '"idempotency_key"', '"subject_user_id"', '"user_id"', '"polluted"']) {
    assert.ok(!text.includes(k), `key ${k} must not appear`);
  }
  const planted = events.filter((e) => e.subject === 'planted');
  assert.equal(planted.length, 7);
  assert.deepEqual(planted[0].detail, { from: 'active', to: 'suspended' }, 'free-text reason is never returned (batch 2 policy)');
  assert.deepEqual(planted[1].detail, { from: 'active' }, 'non-scalar to/reason are dropped');
  assert.deepEqual(planted[2].detail, { role: 'packing', subject: '@outsider' });
  assert.deepEqual(planted[3].detail, { subject: 'member' }, 'object role and non-numeric subject id are dropped');
  assert.deepEqual(planted[4].detail, {}, 'unknown event types return no detail');
  assert.equal(planted[4].action, 'custom.planted');
  assert.deepEqual(planted[5].detail, { kind: 'store' });
  assert.deepEqual(planted[6].detail, { from_seq: '1' });
  assert.equal(Object.getPrototypeOf(planted[6].detail), Object.prototype);
  assert.deepEqual(L.findLeaks(h.responses), []);
});

test('X7 every returned audit event matches its event-specific allowlist exactly (all seeded organisations)', async () => {
  for (const code of [S.A, S.B]) {
    const { events } = await allAuditEvents(code, ['org_supervisor']);
    assert.ok(events.length > 3);
    for (const e of events) {
      assert.deepEqual(Object.keys(e).sort(), ['action', 'actor', 'at', 'detail', 'hash', 'seq', 'subject', 'subject_type']);
      const rule = AUDIT_DETAIL_ALLOWLIST[e.action];
      const allowed = rule ? [...Object.keys(rule), ...(Object.getOwnPropertySymbols(rule).length ? ['subject'] : [])] : [];
      for (const k of Object.keys(e.detail)) assert.ok(allowed.includes(k), `${e.action}: ${k} is not allowlisted`);
      for (const v of Object.values(e.detail)) assert.ok(['string', 'number', 'boolean'].includes(typeof v), `${e.action}: values are scalars`);
      assert.ok(['howdi_admin', 'member', 'system'].includes(e.actor.kind));
    }
  }
});

test('X8 allowlist unit checks: unknown actions, inherited keys, arrays and oversized reasons', () => {
  const handles = new Map([['1001', '@lakshmi']]);
  assert.deepEqual(auditDetailFor('toString', { a: 1 }, handles), {}, 'inherited object keys are not event types');
  assert.deepEqual(auditDetailFor('__proto__', { a: 1 }, handles), {});
  assert.deepEqual(auditDetailFor('tenant.transition', ['from'], handles), {});
  assert.deepEqual(auditDetailFor('tenant.transition', null, handles), {});
  assert.deepEqual(auditDetailFor('tenant.transition', { from: 'active', to: 'closing', reason: 'x'.repeat(601) }, handles), { from: 'active', to: 'closing' });
  assert.deepEqual(auditDetailFor('tenant.transition', { from: 'active', to: 'closing', reason_code: 'owner_request' }, handles), { from: 'active', to: 'closing', reason_code: 'owner_request' });
  assert.deepEqual(auditDetailFor('tenant.transition', { from: 'active', to: 'closing', reason_code: 'documents_verified' }, handles), { from: 'active', to: 'closing' }, 'code for another target is dropped');
  assert.deepEqual(auditDetailFor('tenant.transition', { from: 'nope', to: 'closing' }, handles), { to: 'closing' });
  assert.deepEqual(auditDetailFor('membership.created', { role: 'owner', via: 'handover', subject_user_id: '1001' }, handles), { role: 'owner', via: 'handover', subject: '@lakshmi' });
  assert.deepEqual(auditDetailFor('membership.created', { role: 'owner', via: 'import', subject_user_id: 1001 }, handles), { role: 'owner', subject: 'member' });
});
