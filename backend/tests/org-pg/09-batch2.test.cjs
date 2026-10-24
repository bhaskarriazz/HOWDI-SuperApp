'use strict';
// PR #18 remediation batch 2 (Codex Main REQUEST CHANGES):
//   RP1–RP5 audit reason privacy policy (controlled reason codes; free text never accepted, stored or returned)
//   RR1–RR5 runtime-role readiness rejects CREATEDB, CREATEROLE and REPLICATION (direct or via membership)
// Isolated harness (session doubles). Actual-server evidence is tests/org-pg/server/actual-server.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const L = require('./lib.cjs');
const { createOrgDb, createReadiness } = require('../../org/org-db.cjs');
const { appendAudit } = require('../../org/org-audit.cjs');
const { REASON_CODES, TRANSITIONS } = require('../../org/org-tenants.cjs');
const { publicReasonCode, CONTRACT } = require('../../org/org-admin-api-v1.cjs');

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
const auditText = (id) => db.asAdmin('test.read', async (q) => (await q.query(
  `SELECT coalesce(string_agg(detail::text, ' '), '') AS t, count(*)::int AS n FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1`, [id])).rows[0]);
const PERSONAL = ['ravi.kumar@example.com', '+91 98765 43210', '9876543210', 'Ravi Kumar', 'Aadhaar 1234 5678 9012', '12 MG Road, Bengaluru'];

test('RP1 free-text reasons are refused (module and HTTP) and nothing is stored, including e-mail, phone and name text', async () => {
  const fresh = await L.T.createTenantApplication(db, { userId: L.U.applicant, kind: 'store', displayName: 'Reason Policy Store (example)' });
  const id = await idOf(fresh.code);
  const before = await auditText(id);
  for (const text of [...PERSONAL, 'documents verified', '']) {
    await assert.rejects(L.T.transitionTenant(db, { admin: SUP, code: fresh.code, to: 'under_verification', reason: text, reasonCode: 'review_started', expectedStatus: 'applied', idempotencyKey: `rp1-${Buffer.from(text).toString('hex').slice(0, 20).padEnd(20, '0')}` }),
      (e) => e.code === 'FREE_TEXT_REASON_NOT_ACCEPTED' && e.http === 400, text);
    const r = await h.call('POST', `/api/admin/v1/org/tenants/${fresh.code}/transitions`, { headers: { ...L.asAdmin(['org_supervisor'], 'test.sup'), 'idempotency-key': `rp1-http-${String(text.length).padStart(10, '0')}` },
      body: { to: 'under_verification', reason: text, reason_code: 'review_started', expected_status: 'applied' } });
    assert.equal(r.status, 400); assert.equal(r.json.code, 'FREE_TEXT_REASON_NOT_ACCEPTED');
  }
  const after = await auditText(id);
  assert.equal(after.n, before.n, 'a refused transition writes no audit event');
  for (const p of PERSONAL) assert.ok(!after.t.includes(p), `nothing stored contains ${p}`);
  const t = await db.asAdmin('t', async (q) => (await q.query(`SELECT status FROM howdi_org.howdi_org_tenants WHERE id = $1`, [id])).rows[0].status);
  assert.equal(t, 'applied');
});

test('RP2 reason_code must be a listed code for that target status; codes carrying personal data or for another status are refused', async () => {
  const fresh = await L.T.createTenantApplication(db, { userId: L.U.applicant, kind: 'store', displayName: 'Reason Code Store (example)' });
  const move = (to, reasonCode, expectedStatus, key) => L.T.transitionTenant(db, { admin: SUP, code: fresh.code, to, reasonCode, expectedStatus, idempotencyKey: key });
  for (const bad of [...PERSONAL, 'documents_verified' /* wrong target */, 'REVIEW_STARTED', 'review_started ', 'review_started;ravi.kumar@example.com', 42, { code: 'review_started' }, ['review_started'], true]) {
    await assert.rejects(move('under_verification', bad, 'applied', 'rp2-bad-code-00000001'), (e) => e.code === 'INVALID_REASON_CODE' && e.http === 400, JSON.stringify(bad));
  }
  await assert.rejects(move('under_verification', undefined, 'applied', 'rp2-missing-0000000001'), (e) => e.code === 'REASON_REQUIRED');
  await assert.rejects(move('under_verification', null, 'applied', 'rp2-null-00000000001'), (e) => e.code === 'REASON_REQUIRED');
  const ok = await move('under_verification', 'review_started', 'applied', 'rp2-good-00000000001');
  assert.equal(ok.tenant_status, 'under_verification');
  // Idempotent replay must carry the same reason code; a different code with the same key is a conflict.
  await assert.rejects(move('under_verification', 'correction_received', 'applied', 'rp2-good-00000000001'), (e) => e.code === 'IDEMPOTENCY_CONFLICT');
  const http = await h.call('POST', `/api/admin/v1/org/tenants/${fresh.code}/transitions`, { headers: { ...L.asAdmin(['org_supervisor'], 'test.sup'), 'idempotency-key': 'rp2-http-bad-0000001' },
    body: { to: 'approved', reason_code: 'ravi.kumar@example.com', expected_status: 'under_verification', declaration: L.DECL } });
  assert.equal(http.status, 400); assert.equal(http.json.code, 'INVALID_REASON_CODE');
  assert.ok(!JSON.stringify(http.json).includes('ravi.kumar'), 'the refused value is not echoed back');
});

test('RP3 audit detail and organisation history apply the same policy: stored free text, personal data and invalid codes are never returned', async () => {
  const code = S.B; const id = await idOf(code);
  const put = (detail) => db.asTenant({ tenantId: id, userId: L.U.arjun }, (q) => appendAudit(q, {
    tenantId: id, actorKind: 'howdi_admin', actorAdmin: 'test.planted', action: 'tenant.transition', subjectType: 'tenant', subjectRef: code, detail }));
  // Legacy-shape and hostile events written straight to the trail (the app role can append; Slice 0.5 F3 covers that).
  await put({ from: 'active', to: 'suspended', reason: 'Called Ravi Kumar on +91 98765 43210, ravi.kumar@example.com' });
  await put({ from: 'suspended', to: 'active', reason_code: 'ravi.kumar@example.com' });
  await put({ from: 'active', to: 'suspended', reason_code: 'documents_verified' /* valid code, wrong target */ });
  await put({ from: 'suspended', to: 'active', reason_code: 'suspension_resolved', reason: 'Aadhaar 1234 5678 9012', note: '12 MG Road, Bengaluru' });
  await put({ from: 'active', to: 'suspended', reason_code: { text: '9876543210' } });

  const audit = await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit?cursor=${Buffer.from(JSON.stringify({ s: '0' })).toString('base64url')}`, { headers: L.asAdmin(['org_auditor'], 'test.auditor') });
  let events = audit.json.events; let cur = audit.json.next_cursor;
  while (cur) { const n = await h.call('GET', `/api/admin/v1/org/tenants/${code}/audit?cursor=${cur}`, { headers: L.asAdmin(['org_auditor'], 'test.auditor') }); events = events.concat(n.json.events); cur = n.json.next_cursor; }
  const record = await h.call('GET', `/api/admin/v1/org/tenants/${code}`, { headers: L.asAdmin(['org_auditor'], 'test.auditor') });
  for (const body of [JSON.stringify(events), JSON.stringify(record.json)]) {
    for (const p of [...PERSONAL, 'Called', '"reason"', '"note"']) assert.ok(!body.includes(p), `${p} must not appear`);
  }
  const planted = events.filter((e) => e.actor.name === 'test.planted');
  assert.equal(planted.length, 5);
  assert.deepEqual(planted.map((e) => e.detail.reason_code ?? null), [null, null, null, 'suspension_resolved', null]);
  // Same seq, same answer in both endpoints.
  const hist = new Map(record.json.history.map((x) => [x.seq, x.reason_code]));
  for (const e of events.filter((x) => x.action === 'tenant.transition')) assert.equal(hist.get(e.seq), e.detail.reason_code ?? null, `seq ${e.seq}`);
  assert.ok(record.json.history.every((x) => !('reason' in x)), 'history has no free-text reason field');
});

test('RP4 the reason-code list is a closed, non-personal vocabulary that covers every legal transition target', () => {
  const targets = new Set(Object.values(TRANSITIONS).flat());
  for (const t of targets) assert.ok(Array.isArray(REASON_CODES[t]) && REASON_CODES[t].length > 0, `codes for ${t}`);
  for (const [t, list] of Object.entries(REASON_CODES)) {
    assert.ok(targets.has(t), `${t} is a real target`);
    for (const c of list) assert.match(c, /^[a-z][a-z_]{2,39}$/, `${t}: ${c} is a short snake_case code (no digits, @, spaces)`);
  }
  assert.ok(Object.isFrozen(REASON_CODES));
  assert.equal(publicReasonCode({ to: 'approved', reason_code: 'documents_verified' }), 'documents_verified');
  assert.equal(publicReasonCode({ to: 'approved', reason: 'documents_verified' }), null, 'legacy free-text field is never used');
  assert.equal(publicReasonCode({ to: 'toString', reason_code: 'documents_verified' }), null);
  assert.equal(publicReasonCode(null), null);
  assert.equal(CONTRACT, '1.1');
});

test('RP5 the contract endpoint advertises 1.1 (reason_code)', async () => {
  const r = await h.call('GET', '/api/admin/v1/org/health/contract', { headers: L.asAdmin(['org_reviewer']) });
  assert.deepEqual(r.json, { status: 'success', contract: '1.1' });
});

test('RP6 contract 1.1 (D1): a successful transition keeps status "success" and reports the lifecycle state as tenant_status, including on replay', async () => {
  const fresh = await L.T.createTenantApplication(db, { userId: L.U.applicant, kind: 'store', displayName: 'Envelope Store (example)' });
  const post = (body, key) => h.call('POST', `/api/admin/v1/org/tenants/${fresh.code}/transitions`, { headers: { ...L.asAdmin(['org_supervisor'], 'test.sup'), 'idempotency-key': key }, body: body && body.to === 'approved' && !('declaration' in body) ? { ...body, declaration: L.DECL } : body });
  const first = await post({ to: 'under_verification', reason_code: 'review_started', expected_status: 'applied' }, 'rp6-envelope-0000001');
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.json).sort(), ['audit_seq', 'code', 'replayed', 'status', 'tenant_status']);
  assert.equal(first.json.status, 'success'); assert.equal(first.json.tenant_status, 'under_verification');
  assert.equal(first.json.code, fresh.code); assert.match(first.json.audit_seq, /^\d+$/); assert.equal(first.json.replayed, false);
  const replay = await post({ to: 'under_verification', reason_code: 'review_started', expected_status: 'applied' }, 'rp6-envelope-0000001');
  assert.deepEqual(replay.json, { ...first.json, replayed: true });
  // Errors keep the error envelope.
  const stale = await post({ to: 'approved', reason_code: 'documents_verified', expected_status: 'applied' }, 'rp6-envelope-0000002');
  assert.equal(stale.status, 409); assert.deepEqual(Object.keys(stale.json).sort(), ['code', 'message', 'status']); assert.equal(stale.json.status, 'error');
});

// ---------- readiness: runtime-role privileges ----------
const SKIP_SU = !L.SUPER_URL && 'ORG_TEST_SUPERUSER_URL not provided';
async function readinessWith(alter, undo) {
  const s = new Client({ connectionString: L.SUPER_URL }); await s.connect();
  try {
    for (const q of [].concat(alter)) await s.query(q);
    const c = new Client({ connectionString: L.APP_URL }); await c.connect();
    try { return await createReadiness({ query: (q, p) => c.query(q, p) }, { ttlMs: 0 })(); } finally { await c.end(); }
  } finally { for (const q of [].concat(undo)) await s.query(q).catch(() => {}); await s.end(); }
}
const NOT_READY_ATTR = { ok: false, reason: 'runtime database role has CREATEDB, CREATEROLE or REPLICATION' };
const NOT_READY_MEMBER = { ok: false, reason: 'runtime role is a member of the owner or a privileged role' };

test('RR1 readiness refuses a runtime role with CREATEDB', { skip: SKIP_SU }, async () => {
  assert.deepEqual(await readinessWith('ALTER ROLE howdi_app CREATEDB', 'ALTER ROLE howdi_app NOCREATEDB'), NOT_READY_ATTR);
});
test('RR2 readiness refuses a runtime role with CREATEROLE', { skip: SKIP_SU }, async () => {
  assert.deepEqual(await readinessWith('ALTER ROLE howdi_app CREATEROLE', 'ALTER ROLE howdi_app NOCREATEROLE'), NOT_READY_ATTR);
});
test('RR3 readiness refuses a runtime role with REPLICATION', { skip: SKIP_SU }, async () => {
  assert.deepEqual(await readinessWith('ALTER ROLE howdi_app REPLICATION', 'ALTER ROLE howdi_app NOREPLICATION'), NOT_READY_ATTR);
});
test('RR4 readiness refuses a runtime role that is a member of a CREATEDB, CREATEROLE or REPLICATION role', { skip: SKIP_SU }, async () => {
  for (const attr of ['CREATEDB', 'CREATEROLE', 'REPLICATION']) {
    const role = `org_rr4_${attr.toLowerCase()}`;
    assert.deepEqual(await readinessWith([`CREATE ROLE ${role} NOLOGIN ${attr}`, `GRANT ${role} TO howdi_app`], [`REVOKE ${role} FROM howdi_app`, `DROP ROLE ${role}`]), NOT_READY_MEMBER, attr);
  }
});
test('RR5 with the restricted architecture restored, readiness is OK again and the roles are back to NOCREATEDB/NOCREATEROLE/NOREPLICATION', { skip: SKIP_SU }, async () => {
  assert.deepEqual(await readinessWith([], []), { ok: true });
  const s = new Client({ connectionString: L.SUPER_URL }); await s.connect();
  try {
    const r = (await s.query(`SELECT rolname, rolcreatedb, rolcreaterole, rolreplication FROM pg_roles WHERE rolname IN ('howdi_app','howdi_migrator','howdi_org_owner') ORDER BY 1`)).rows;
    assert.equal(r.length, 3);
    for (const x of r) assert.deepEqual([x.rolcreatedb, x.rolcreaterole, x.rolreplication], [false, false, false], x.rolname);
    assert.equal((await s.query(`SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'org_rr4_%'`)).rows[0].n, 0, 'temporary roles removed');
  } finally { await s.end(); }
});
