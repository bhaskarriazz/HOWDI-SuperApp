'use strict';
// X1–X5 Admin API v1.0: authentication, permission matrix, idempotency and audit.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const { createOrgDb } = require('../../org/org-db.cjs');

let pool; let h; let S; let db;
const R = { reviewer: ['org_reviewer'], supervisor: ['org_supervisor'], auditor: ['org_auditor'], none: [] };
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool(5);
  S = await L.seed(pool);
  db = createOrgDb(pool);
  for (let i = 0; i < 52; i += 1) {
    await L.T.createTenantApplication(db, { userId: String(6000 + i), kind: 'store', displayName: `Queue Store ${String(i).padStart(2, '0')} (example)` });
  }
  h = await L.startHarness(pool);
});
test.after(async () => { await h.close(); await pool.end(); });

const auditCount = (code) => db.asAdmin('t', async (q) => (await q.query(
  `SELECT count(*)::int n FROM howdi_org.howdi_org_audit_events e JOIN howdi_org.howdi_org_tenants t ON t.id = e.tenant_id WHERE t.public_code = $1`, [code])).rows[0].n);

test('X1 authentication: named admin sessions only; the shared token, member sessions and role-less admins are refused', async () => {
  const p = '/api/admin/v1/org/health/contract';
  assert.equal((await h.call('GET', p)).status, 401);
  assert.equal((await h.call('GET', p, { headers: { 'x-howdi-admin-token': 'shared' } })).status, 401);
  assert.equal((await h.call('GET', p, { headers: L.asMember(L.U.lakshmi) })).status, 401);
  const none = await h.call('GET', p, { headers: L.asAdmin(R.none) });
  assert.equal(none.status, 403); assert.equal(none.json.code, 'ADMIN_ROLE_REQUIRED');
  for (const roles of [R.reviewer, R.supervisor, R.auditor]) {
    const r = await h.call('GET', p, { headers: L.asAdmin(roles) });
    assert.equal(r.status, 200); assert.deepEqual(r.json, { status: 'success', contract: '1.1' });
  }
});

test('X2 GET /applications: reviewer, supervisor and auditor (organisation-level metadata only); status filter and cursor pagination', async () => {
  // Founder review 24 Oct 2026: audit.read is the auditor capability; the queue carries no personal data.
  const aq = await h.call('GET', '/api/admin/v1/org/applications', { headers: L.asAdmin(R.auditor) });
  assert.equal(aq.status, 200);
  for (const a of aq.json.applications) assert.deepEqual(Object.keys(a).filter((k) => !['code', 'kind', 'name', 'status', 'submitted_at', 'waiting_hours', 'revision', 'resubmitted', 'documents'].includes(k)), []);
  assert.equal((await h.call('GET', '/api/admin/v1/org/applications', { headers: L.asAdmin([]) })).status, 403);
  const p1 = await h.call('GET', '/api/admin/v1/org/applications', { headers: L.asAdmin(R.reviewer) });
  assert.equal(p1.status, 200); assert.equal(p1.json.applications.length, 50); assert.ok(p1.json.next_cursor);
  assert.ok(p1.json.applications.every((a) => a.status === 'applied' && /^ORG-[A-Z2-7]{6}$/.test(a.code)));
  const p2 = await h.call('GET', `/api/admin/v1/org/applications?cursor=${p1.json.next_cursor}`, { headers: L.asAdmin(R.supervisor) });
  assert.equal(p2.json.applications.length, 53 - 50); assert.equal(p2.json.next_cursor, null);
  const codes = new Set([...p1.json.applications, ...p2.json.applications].map((a) => a.code));
  assert.equal(codes.size, 53); assert.ok(codes.has(S.D));
  assert.equal((await h.call('GET', '/api/admin/v1/org/applications?status=active', { headers: L.asAdmin(R.reviewer) })).status, 400);
  assert.equal((await h.call('GET', '/api/admin/v1/org/applications?cursor=bogus', { headers: L.asAdmin(R.reviewer) })).status, 400);
  const badTs = Buffer.from(JSON.stringify({ t: 'not-a-time', c: S.D })).toString('base64url');
  const bad = await h.call('GET', `/api/admin/v1/org/applications?cursor=${badTs}`, { headers: L.asAdmin(R.reviewer) });
  assert.equal(bad.status, 400); assert.equal(bad.json.code, 'INVALID_CURSOR');
});

test('X3 GET /tenants/{code}: all three roles; counts by role only; unknown codes are 404', async () => {
  for (const roles of [R.reviewer, R.supervisor, R.auditor]) {
    const r = await h.call('GET', `/api/admin/v1/org/tenants/${S.A}`, { headers: L.asAdmin(roles) });
    assert.equal(r.status, 200);
    assert.equal(r.json.tenant.code, S.A); assert.equal(r.json.tenant.status, 'active');
    assert.deepEqual(r.json.member_counts, { catalog: 1, manager: 2, owner: 1 });
    assert.deepEqual(r.json.history.map((x) => x.to), ['applied', 'under_verification', 'approved', 'provisioned', 'handed_over', 'active']);
    assert.equal(r.json.members, undefined, 'no member list, names or contact details');
  }
  const before = await auditCount(S.B);
  await h.call('GET', `/api/admin/v1/org/tenants/${S.B}`, { headers: L.asAdmin(R.auditor, 'auditor.two') });
  assert.equal(await auditCount(S.B), before + 1, 'reading an organisation record is audited');
  assert.equal((await h.call('GET', '/api/admin/v1/org/tenants/ORG-AAAAAA', { headers: L.asAdmin(R.auditor) })).status, 404);
  assert.equal((await h.call('GET', '/api/admin/v1/org/tenants/1', { headers: L.asAdmin(R.auditor) })).status, 404);
});

test('X4 POST /transitions: role matrix, idempotency, stale status, reason and legality', async () => {
  const path = `/api/admin/v1/org/tenants/${S.D}/transitions`;
  const withDecl = (b) => (b && b.to === 'approved' && !('declaration' in b) ? { ...b, declaration: L.DECL } : b);
  const post = (roles, body, key) => h.call('POST', path, { headers: { ...L.asAdmin(roles, 'named.admin'), ...(key ? { 'idempotency-key': key } : {}) }, body: withDecl(body) });

  assert.equal((await post(R.reviewer, { to: 'under_verification', reason_code: 'review_started', expected_status: 'applied' })).json.code, 'IDEMPOTENCY_KEY_REQUIRED');
  assert.equal((await post(R.auditor, { to: 'under_verification', reason_code: 'review_started', expected_status: 'applied' }, 'x4-key-auditor-000001')).status, 403);
  const start = await post(R.reviewer, { to: 'under_verification', reason_code: 'review_started', expected_status: 'applied' }, 'x4-key-start-00000001');
  assert.equal(start.status, 200); assert.equal(start.json.status, 'success'); assert.equal(start.json.tenant_status, 'under_verification');

  const approveByReviewer = await post(R.reviewer, { to: 'approved', reason_code: 'documents_verified', expected_status: 'under_verification' }, 'x4-key-rev-approve-01');
  assert.equal(approveByReviewer.status, 403); assert.equal(approveByReviewer.json.code, 'ADMIN_ROLE_REQUIRED');

  assert.equal((await post(R.supervisor, { to: 'approved', expected_status: 'under_verification' }, 'x4-key-noreason-0001')).json.code, 'REASON_REQUIRED');
  assert.equal((await post(R.supervisor, { to: 'approved', reason_code: 'documents_verified', expected_status: 'applied' }, 'x4-key-stale-0000001')).json.code, 'STALE_STATUS');
  assert.equal((await post(R.supervisor, { to: 'active', reason_code: 'activation_confirmed', expected_status: 'under_verification' }, 'x4-key-illegal-00001')).json.code, 'ILLEGAL_TRANSITION');

  const before = await auditCount(S.D);
  const a1 = await post(R.supervisor, { to: 'approved', reason_code: 'documents_verified', expected_status: 'under_verification' }, 'x4-key-approve-000001');
  const a2 = await post(R.supervisor, { to: 'approved', reason_code: 'documents_verified', expected_status: 'under_verification' }, 'x4-key-approve-000001');
  assert.equal(a1.status, 200); assert.equal(a1.json.replayed, false);
  assert.equal(a2.status, 200); assert.equal(a2.json.replayed, true); assert.equal(a2.json.audit_seq, a1.json.audit_seq);
  assert.equal(a2.json.status, 'success'); assert.equal(a2.json.tenant_status, 'approved', 'a replay reports the same lifecycle state');
  // the approval writes its conflict-of-interest declaration and the decision; the replay writes nothing
  assert.equal(await auditCount(S.D), before + 2, 'a replayed request writes no second event');
  const reuse = await post(R.supervisor, { to: 'provisioned', reason_code: 'workspace_provisioned', expected_status: 'approved' }, 'x4-key-approve-000001');
  assert.equal(reuse.status, 409); assert.equal(reuse.json.code, 'IDEMPOTENCY_CONFLICT');
  const otherAdmin = await h.call('POST', path, { headers: { ...L.asAdmin(R.supervisor, 'someone.else'), 'idempotency-key': 'x4-key-approve-000001' },
    body: { to: 'approved', reason_code: 'documents_verified', expected_status: 'under_verification', declaration: L.DECL } });
  assert.equal(otherAdmin.status, 409, 'a key can only be replayed by the admin who used it');

  const audit = await h.call('GET', `/api/admin/v1/org/tenants/${S.D}/audit`, { headers: L.asAdmin(R.auditor) });
  const approval = audit.json.events.find((e) => e.action === 'tenant.transition' && e.detail.to === 'approved');
  assert.deepEqual(approval.actor, { kind: 'howdi_admin', name: 'named.admin' });
  assert.equal(approval.detail.idempotency_key, undefined, 'idempotency keys are not exposed');
});

test('X5 GET /tenants/{code}/audit: supervisor and auditor only; verified chain; the read itself is audited', async () => {
  assert.equal((await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(R.reviewer) })).status, 403);
  const before = await auditCount(S.A);
  const r = await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(R.auditor, 'auditor.one') });
  assert.equal(r.status, 200);
  assert.equal(r.json.verification.ok, true); assert.match(r.json.verification.head.hash, /^[0-9a-f]{64}$/);
  assert.ok(r.json.events.some((e) => e.action === 'membership.invited' && e.detail.subject === '@ravi'));
  assert.equal(await auditCount(S.A), before + 1);
  const again = await h.call('GET', `/api/admin/v1/org/tenants/${S.A}/audit`, { headers: L.asAdmin(R.supervisor) });
  const read = again.json.events.find((e) => e.action === 'audit.read');
  assert.deepEqual(read.actor, { kind: 'howdi_admin', name: 'auditor.one' });
  assert.deepEqual(L.findLeaks(h.responses), []);
});
