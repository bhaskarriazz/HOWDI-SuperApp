'use strict';
// Organisation OS — ACTUAL-SERVER gate (PR #18 remediation, Codex Main review item 2).
//
// Boots the real backend/server.js (no session doubles, no harness) against a DISPOSABLE configuration and checks the
// real middleware → route dispatch, named Admin-session provenance, unauthorised requests, shared-token denial,
// development-role mapping, production fail-closed behaviour and the CORS allowances.
//
// Not part of the isolated suite (tests/org-pg/run.cjs only runs top-level NN-*.test.cjs files). Run it explicitly:
//   ORG_SERVER_LEGACY_DB_URL=postgresql://<owner>@host/<disposable_db>        legacy backend pool (creates its tables)
//   ORG_SERVER_ORG_DB_URL=postgresql://howdi_app@host/<same disposable_db>    restricted Organisation OS pool (migrated)
//   node --test backend/tests/org-pg/server/actual-server.test.cjs
// Both URLs must name a database whose name ends in "_disposable_preview"; anything else is refused.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Pool } = require('pg');

const LEGACY = process.env.ORG_SERVER_LEGACY_DB_URL || '';
const ORGURL = process.env.ORG_SERVER_ORG_DB_URL || '';
const SERVER = path.join(__dirname, '..', '..', '..', 'server.js');
const dbName = (u) => { try { return new URL(u).pathname.slice(1); } catch { return ''; } };
const SKIP = !LEGACY || !ORGURL ? 'ORG_SERVER_LEGACY_DB_URL and ORG_SERVER_ORG_DB_URL are required' : false;
// In CI (ORG_SERVER_REQUIRED=1) missing configuration is a failure, never a silent skip.
if (SKIP && process.env.ORG_SERVER_REQUIRED === '1') throw new Error(`actual-server gate is required but not configured: ${SKIP}`);
if (!SKIP) {
  for (const u of [LEGACY, ORGURL]) if (!/_disposable_preview$/.test(dbName(u))) throw new Error('refusing: database name must end in _disposable_preview');
  if (dbName(LEGACY) !== dbName(ORGURL)) throw new Error('refusing: both URLs must name the same disposable database');
}

const rand = (n = 18) => crypto.randomBytes(n).toString('hex');
const SHARED_TOKEN = `shared-${rand()}`;
const LEAD = 'test.org.lead';
const REVIEWER = 'test.org.reviewer';
const IDENTITIES = `${LEAD}=org_supervisor|org_auditor;${REVIEWER}=org_reviewer`;
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });

const BASE_ENV = (() => {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (/^(HOWDI_ORG_|ADMIN_|HOWDI_ADMIN_TOKEN$|NODE_ENV$)/.test(k)) delete e[k];
  return e;
})();

async function boot(extra) {
  const port = await freePort();
  const env = { ...BASE_ENV, DATABASE_URL: LEGACY, PORT: String(port), HOST: '127.0.0.1', JWT_SECRET: `jwt-${rand()}`,
    HOWDI_CONNECT_REF_SECRET: `ref-${rand()}`, HOWDI_HOME_CURSOR_KEY: `cur-${rand()}`,
    HOWDI_OTP_SECRET: rand(32) /* SR-05 N-2: production-mode boots need a valid OTP secret (synthetic) */, ...extra };
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
  const child = spawn(process.execPath, [SERVER], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 600; i += 1) {
    if (child.exitCode !== null) throw new Error(`server exited during boot:\n${log.slice(-2000)}`);
    try { const r = await fetch(`${base}/api/health`); if (r.status === 200) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
    if (i === 599) throw new Error('server did not become ready');
  }
  return { base, log: () => log, stop: () => new Promise((r) => { child.once('exit', r); child.kill('SIGTERM'); }) };
}

async function call(base, method, p, { headers = {}, body } = {}) {
  const h = { ...headers }; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; }
  return { status: r.status, json, headers: r.headers };
}
async function adminLogin(base, username, password) {
  const r = await call(base, 'POST', '/api/admin/login', { body: { username, password } });
  assert.equal(r.status, 200, `admin login for ${username}: ${JSON.stringify(r.json)}`);
  assert.equal(r.json.session.username, username);
  return r.json.token;
}

let legacyPool; let orgPool; const T = {}; let S; // tokens and the final server
const stamp = `${Date.now()}${process.pid}`;
const members = { owner: { name: 'Server Gate Owner (example)', email: `org-gate-owner-${stamp}@example.test`, phone: `7${stamp.slice(-9)}` },
  other: { name: 'Server Gate Other (example)', email: `org-gate-other-${stamp}@example.test`, phone: `6${stamp.slice(-9)}` } };
const PW = `Gate${rand(6)}Aa1`;

test.before(async () => {
  if (SKIP) return;
  legacyPool = new Pool({ connectionString: LEGACY, max: 2 });
  orgPool = new Pool({ connectionString: ORGURL, max: 2 });
  // Boot 1-3 collect real named admin sessions through the real login endpoint (one admin account per boot); the
  // sessions persist in howdi_admin_sessions. Boot 1 also has no Organisation OS database configured.
  for (const [key, username] of [['lead', LEAD], ['reviewer', REVIEWER], ['unmapped', 'admin']]) {
    const password = `pw-${rand()}`;
    const s = await boot({ HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: username, ADMIN_PASSWORD: password });
    try {
      T[key] = await adminLogin(s.base, username, password);
      if (key === 'lead') {
        T.noOrgDb = await call(s.base, 'GET', '/api/admin/v1/org/health/contract', { headers: { 'x-howdi-admin-token': T.lead } });
        T.noOrgDbMember = await call(s.base, 'GET', '/api/v8/org/spaces');
      }
    } finally { await s.stop(); }
  }
  // Final configuration: development roles for the two configured test identities only, shared token configured.
  S = await boot({ NODE_ENV: 'test', HOWDI_ORG_DATABASE_URL: ORGURL, HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: IDENTITIES,
    HOWDI_ADMIN_TOKEN: SHARED_TOKEN });
  for (const m of Object.values(members)) {
    const r = await call(S.base, 'POST', '/api/auth/register', { body: { full_name: m.name, email: m.email, phone: m.phone, password: PW, role: 'customer' } });
    assert.equal(r.status, 201, `register: ${JSON.stringify(r.json)}`);
    m.token = r.json.token;
    m.handle = `orggate${m === members.owner ? 'o' : 'x'}${stamp}`.toLowerCase().slice(0, 28);
    const ob = await call(S.base, 'POST', '/api/v8/onboarding/profile', { headers: { authorization: `Bearer ${m.token}` },
      body: { displayName: m.name, publicUsername: m.handle, interests: ['Learning'], acceptTerms: true } });
    assert.equal(ob.status, 200, `onboarding: ${JSON.stringify(ob.json)}`);
    m.id = String((await legacyPool.query('SELECT id FROM users WHERE email = $1', [m.email])).rows[0].id);
  }
});
test.after(async () => { if (S) await S.stop(); if (legacyPool) await legacyPool.end(); if (orgPool) await orgPool.end(); });

const admin = (token, extra = {}) => ({ 'x-howdi-admin-token': token, ...extra });
const RCODE = { under_verification: 'review_started', approved: 'documents_verified', provisioned: 'workspace_provisioned', handed_over: 'handover_completed', active: 'activation_confirmed' };

test('S1 with no Organisation OS database configured, the real server answers 503 for both route families', { skip: SKIP }, () => {
  assert.equal(T.noOrgDb.status, 503); assert.equal(T.noOrgDb.json.code, 'ORG_NOT_READY');
  assert.equal(T.noOrgDbMember.status, 503); assert.equal(T.noOrgDbMember.json.code, 'ORG_NOT_READY');
});

test('S2 real middleware → route dispatch: a real named admin session reaches the Admin API v1 handler', { skip: SKIP }, async () => {
  const r = await call(S.base, 'GET', '/api/admin/v1/org/health/contract', { headers: admin(T.lead) });
  assert.equal(r.status, 200); assert.deepEqual(r.json, { status: 'success', contract: '1.1' });
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('S3 unauthorised requests are stopped by the existing admin guard before the Organisation OS handler', { skip: SKIP }, async () => {
  for (const headers of [{}, admin('not-a-real-session-token'), admin(''), { authorization: `Bearer ${members.owner.token}` }]) {
    const r = await call(S.base, 'GET', '/api/admin/v1/org/health/contract', { headers });
    assert.equal(r.status, 401, JSON.stringify(headers)); assert.equal(r.json.code, 'ADMIN_SESSION_REQUIRED');
    assert.equal(r.json.message, 'HOWDI admin sign-in required.', 'answered by v8AdminGuard (server.js), not the org module');
  }
  const post = await call(S.base, 'POST', '/api/admin/v1/org/tenants/ORG-AAAAAA/transitions', { headers: { 'idempotency-key': 'unauth-key-0000000001' }, body: { to: 'approved' } });
  assert.equal(post.status, 401);
});

test('S4 the configured shared HOWDI_ADMIN_TOKEN passes the legacy guard but is refused by the Organisation OS Admin API', { skip: SKIP }, async () => {
  for (const p of ['/api/admin/v1/org/health/contract', '/api/admin/v1/org/applications', '/api/admin/v1/org/tenants/ORG-AAAAAA/audit']) {
    const r = await call(S.base, 'GET', p, { headers: admin(SHARED_TOKEN) });
    assert.equal(r.status, 401, p); assert.equal(r.json.code, 'ADMIN_SESSION_REQUIRED');
    assert.equal(r.json.message, 'Sign in with your own HOWDI admin account.', 'answered by the org module: the guard let the shared token through');
  }
  const w = await call(S.base, 'POST', '/api/admin/v1/org/tenants/ORG-AAAAAA/transitions', { headers: admin(SHARED_TOKEN, { 'idempotency-key': 'shared-token-key-00001' }), body: { to: 'approved', reason: 'x', expected_status: 'under_verification' } });
  assert.equal(w.status, 401);
});

test('S5 a real named admin session that is not a configured test identity gets no organisation role (403)', { skip: SKIP }, async () => {
  const r = await call(S.base, 'GET', '/api/admin/v1/org/health/contract', { headers: admin(T.unmapped) });
  assert.equal(r.status, 403); assert.equal(r.json.code, 'ADMIN_ROLE_REQUIRED');
});

test('S6 named Admin-session provenance: roles and the audited actor come from the real session row, never from request headers', { skip: SKIP }, async () => {
  // Spoof attempts: harness header names, role headers and a forged username header are all ignored.
  const spoof = { 'x-test-admin': LEAD, 'x-test-admin-roles': 'org_supervisor', 'x-howdi-admin-user': LEAD, 'x-howdi-admin-roles': 'org_supervisor' };
  assert.equal((await call(S.base, 'GET', '/api/admin/v1/org/health/contract', { headers: spoof })).status, 401);
  assert.equal((await call(S.base, 'GET', '/api/admin/v1/org/health/contract', { headers: admin(T.unmapped, spoof) })).status, 403);
  assert.equal((await call(S.base, 'GET', '/api/admin/v1/org/applications', { headers: admin(T.reviewer, spoof) })).status, 200);
  assert.equal((await call(S.base, 'GET', '/api/admin/v1/org/tenants/ORG-AAAAAA/audit', { headers: admin(T.reviewer, spoof) })).status, 403, 'reviewer stays reviewer');

  // A store application for the registered owner (Slice 0 has no public application route; created through the module
  // on the restricted org connection), then the lifecycle through the REAL Admin API with real sessions.
  const { createOrgDb } = require('../../../org/org-db.cjs');
  const { createTenantApplication } = require('../../../org/org-tenants.cjs');
  const app = await createTenantApplication(createOrgDb(orgPool), { userId: members.owner.id, kind: 'store', displayName: 'Server Gate Store (example)' });
  T.code = app.code;
  const move = (token, to, expected, key) => call(S.base, 'POST', `/api/admin/v1/org/tenants/${app.code}/transitions`,
    { headers: admin(token, { ...spoof, 'idempotency-key': key }), body: { to, reason_code: RCODE[to], expected_status: expected, ...(['approved', 'rejected', 'correction_requested'].includes(to) ? { declaration: { no_conflict: true, version: 'coi-2026-10' } } : {}) } });
  // Audit reason privacy on the real server: free text (here with an e-mail address and phone number) is refused.
  const freeText = await call(S.base, 'POST', `/api/admin/v1/org/tenants/${app.code}/transitions`, { headers: admin(T.reviewer, { 'idempotency-key': `s6-free-${stamp}` }),
    body: { to: 'under_verification', reason: 'Spoke to owner at owner@example.com / +91 98765 43210', expected_status: 'applied' } });
  assert.equal(freeText.status, 400); assert.equal(freeText.json.code, 'FREE_TEXT_REASON_NOT_ACCEPTED');
  assert.equal((await move(T.reviewer, 'under_verification', 'applied', `s6-start-${stamp}`)).status, 200);
  const deny = await move(T.reviewer, 'approved', 'under_verification', `s6-rev-approve-${stamp}`);
  assert.equal(deny.status, 403);
  for (const [to, expected] of [['approved', 'under_verification'], ['provisioned', 'approved'], ['handed_over', 'provisioned'], ['active', 'handed_over']]) {
    const r = await move(T.lead, to, expected, `s6-${to}-${stamp}`);
    assert.equal(r.status, 200, `${to}: ${JSON.stringify(r.json)}`);
    assert.equal(r.json.status, 'success'); assert.equal(r.json.tenant_status, to, 'contract 1.1 (D1): lifecycle state in tenant_status');
  }
  const audit = await call(S.base, 'GET', `/api/admin/v1/org/tenants/${app.code}/audit`, { headers: admin(T.lead) });
  assert.equal(audit.status, 200); assert.equal(audit.json.verification.ok, true);
  const transitions = audit.json.events.filter((e) => e.action === 'tenant.transition');
  assert.deepEqual(transitions.map((e) => e.actor), [{ kind: 'howdi_admin', name: REVIEWER }, ...Array(4).fill({ kind: 'howdi_admin', name: LEAD })]);
  assert.deepEqual(transitions.map((e) => e.detail.reason_code), ['under_verification', 'approved', 'provisioned', 'handed_over', 'active'].map((t) => RCODE[t]));
  const rec = await call(S.base, 'GET', `/api/admin/v1/org/tenants/${app.code}`, { headers: admin(T.lead) });
  assert.deepEqual(rec.json.history.slice(1).map((x) => x.reason_code), transitions.map((e) => e.detail.reason_code), 'history and audit apply the same reason policy');
  assert.ok(!JSON.stringify([audit.json, rec.json]).includes('owner@example.com'));
  const owner = audit.json.events.find((e) => e.action === 'membership.created');
  assert.equal(owner.detail.subject, `@${members.owner.handle}`, 'handles resolve through the real legacy pool');
  const applied = audit.json.events.find((e) => e.action === 'tenant.applied');
  assert.deepEqual(applied.actor, { kind: 'member', handle: `@${members.owner.handle}` });
  const text = JSON.stringify(audit.json);
  // No internal identifiers: no id-style keys anywhere, and no user-id value outside the sequence-number fields
  // (on a fresh database user ids are small integers that can coincide with seq values).
  const ids = new Set([members.owner.id, members.other.id]);
  const SEQ_KEYS = new Set(['seq', 'from_seq', 'count']);
  const BAD_KEYS = /^(id|user_id|tenant_id|bundle_id|actor_user_id|subject_user_id|created_by_user_id|invited_by_user_id)$/;
  const leaks = [];
  const walk = (v, where, key) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where}[${i}]`, key)); return; }
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { if (BAD_KEYS.test(k)) leaks.push(`${where}.${k}`); walk(x, `${where}.${k}`, k); } return; }
    if (!SEQ_KEYS.has(key) && ids.has(String(v))) leaks.push(`${where}=${v}`);
  };
  walk(audit.json, 'audit', '');
  assert.deepEqual(leaks, [], 'no internal user ids');
  assert.ok(!text.includes('idempotency'), 'no idempotency keys');
});

test('S7 member routes on the real server: session-derived identity, Space membership re-checked, 401 without a session', { skip: SKIP }, async () => {
  assert.equal((await call(S.base, 'GET', '/api/v8/org/spaces')).status, 401);
  assert.equal((await call(S.base, 'GET', '/api/v8/org/spaces', { headers: { authorization: 'Bearer not-a-session' } })).status, 401);
  const mine = await call(S.base, 'GET', '/api/v8/org/spaces', { headers: { authorization: `Bearer ${members.owner.token}` } });
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.json.spaces.map((s) => [s.code, s.kind, s.role]), [[T.code, 'store', 'owner']]);
  const theirs = await call(S.base, 'GET', '/api/v8/org/spaces', { headers: { authorization: `Bearer ${members.other.token}` } });
  assert.deepEqual(theirs.json.spaces, []);
  const list = await call(S.base, 'GET', '/api/v8/org/members', { headers: { authorization: `Bearer ${members.owner.token}`, 'x-howdi-space': T.code } });
  assert.equal(list.status, 200); assert.deepEqual(list.json.members.map((m) => [m.handle, m.role]), [[`@${members.owner.handle}`, 'owner']]);
  const outsider = await call(S.base, 'GET', `/api/v8/org/members?userId=${members.owner.id}`, { headers: { authorization: `Bearer ${members.other.token}`, 'x-howdi-space': T.code } });
  assert.equal(outsider.status, 403); assert.equal(outsider.json.code, 'NOT_A_MEMBER');
});

test('S8 CORS: the real server allows X-HOWDI-Space and Idempotency-Key in preflight, and nothing else was added', { skip: SKIP }, async () => {
  for (const [p, h] of [['/api/v8/org/members', 'x-howdi-space'], ['/api/admin/v1/org/tenants/ORG-AAAAAA/transitions', 'idempotency-key,x-howdi-admin-token,content-type']]) {
    const r = await fetch(S.base + p, { method: 'OPTIONS', headers: { origin: 'http://127.0.0.1:5173', 'access-control-request-method': 'POST', 'access-control-request-headers': h } });
    assert.equal(r.status, 204);
    const allow = r.headers.get('access-control-allow-headers').split(',').map((s) => s.trim().toLowerCase());
    assert.deepEqual(allow, ['content-type', 'authorization', 'x-howdi-admin-token', 'x-howdi-worker-id', 'x-howdi-space', 'idempotency-key']);
  }
  const src = fs.readFileSync(SERVER, 'utf8');
  assert.equal((src.match(/x-howdi-worker-id, X-HOWDI-Space, Idempotency-Key"/g) || []).length, 3, 'all three existing CORS header lists carry the two additions');
  assert.equal((src.match(/x-howdi-admin-token, x-howdi-worker-id"/g) || []).length, 0, 'no CORS header list was left without them');
});

test('S9 production fails closed: the same configured identities get no organisation role when NODE_ENV=production', { skip: SKIP }, async () => {
  await S.stop(); S = null;
  const prod = await boot({ NODE_ENV: 'production', ADMIN_USERNAME: `prod-${rand(4)}`, ADMIN_PASSWORD: `pw-${rand()}`, HOWDI_ORG_DATABASE_URL: ORGURL,
    HOWDI_ORG_ADMIN_DEV: '1', HOWDI_ORG_ADMIN_DEV_IDENTITIES: IDENTITIES, HOWDI_ADMIN_TOKEN: SHARED_TOKEN });
  try {
    for (const token of [T.lead, T.reviewer]) {
      const r = await call(prod.base, 'GET', '/api/admin/v1/org/health/contract', { headers: admin(token) });
      assert.equal(r.status, 403); assert.equal(r.json.code, 'ADMIN_ROLE_REQUIRED');
    }
    assert.equal((await call(prod.base, 'GET', '/api/admin/v1/org/health/contract', { headers: admin(SHARED_TOKEN) })).status, 401);
    assert.equal((await call(prod.base, 'GET', '/api/admin/v1/org/health/contract')).status, 401);
  } finally { await prod.stop(); }
});
