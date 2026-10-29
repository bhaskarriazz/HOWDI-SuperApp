// INT-CRASH-01: the professional-verification module must tell the server's dispatcher when it has answered.
// The server's sendJSON returns undefined. The module returned sendJSON's result, so every answered request looked
// unhandled; dispatch continued into the Organisation OS wrapper, whose header write threw outside any try block and
// stopped the whole server (one signed-in POST /api/connect/profile-verification was enough). Synthetic data only.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createProfessionalVerification } = require('../connect-professional-verification.cjs');

// Same contract as server.js sendJSON: writes the response and returns undefined.
const serverLikeSendJSON = (res, status, body) => { res.status = status; res.body = body; res.sent = (res.sent || 0) + 1; };
const fakeClient = () => ({ query: async (sql) => (/RETURNING public_code/.test(sql) ? { rows: [{ public_code: 'PV-0000000000000001', verification_type: 'PROFESSIONAL', status: 'PENDING', created_at: new Date().toISOString() }] } : { rows: [] }), release() {} });
const svc = (over = {}) => createProfessionalVerification({
  pool: { connect: async () => fakeClient(), query: async () => ({ rows: [] }) },
  sendJSON: serverLikeSendJSON,
  getBody: async (req) => req.body || {},
  getSessionUserFromRequest: async (req) => req.user || null,
  getReviewerIdentity: async () => ({ userIds: [] }),
  ...over,
});
const run = async (req) => { const res = {}; const handled = await svc().handle(req, res, req.pathname); return { handled, res }; };

test('INT-CRASH-01 1: every answered member request reports handled=true (exactly one response)', async () => {
  const cases = [
    { method: 'POST', pathname: '/api/connect/profile-verification', expect: 401 },
    { method: 'POST', pathname: '/api/connect/profile-verification', user: { id: 7 }, body: { verificationType: 'NOPE', evidenceText: 'x' }, expect: 400 },
    { method: 'POST', pathname: '/api/connect/profile-verification', user: { id: 7 }, body: { evidenceText: '' }, expect: 400 },
    { method: 'POST', pathname: '/api/connect/profile-verification', user: { id: 7 }, body: { evidenceText: 'licence on file', credentialExpiresAt: '2026-02-30' }, expect: 400 },
    { method: 'POST', pathname: '/api/connect/profile-verification', user: { id: 7 }, body: { evidenceText: 'licence on file' }, expect: 201 },
  ];
  for (const c of cases) {
    const { handled, res } = await run(c);
    assert.equal(res.status, c.expect, JSON.stringify(c));
    assert.equal(handled, true, 'answered request must report handled: ' + JSON.stringify(c));
    assert.equal(res.sent, 1, 'exactly one response');
  }
});

test('INT-CRASH-01 2: every answered reviewer request reports handled=true', async () => {
  const staleMfa = { auth_method: 'staff', staff_id: 3, mfa_verified_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() };
  const cases = [
    { method: 'GET', pathname: '/api/admin/connect/profile-verifications', expect: 401 },
    { method: 'GET', pathname: '/api/admin/connect/profile-verifications', adminSession: staleMfa, expect: 403 },
    { method: 'PATCH', pathname: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', expect: 401 },
    { method: 'PATCH', pathname: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: staleMfa, expect: 403 },
    { method: 'PATCH', pathname: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF', adminSession: { ...staleMfa, mfa_verified_at: new Date().toISOString() }, body: { status: 'MAYBE' }, expect: 400 },
  ];
  for (const c of cases) {
    const { handled, res } = await run(c);
    assert.equal(res.status, c.expect, JSON.stringify(c));
    assert.equal(handled, true, 'answered request must report handled: ' + JSON.stringify(c));
  }
});

test('INT-CRASH-01 3: unrelated requests are left to the rest of the dispatcher', async () => {
  for (const c of [{ method: 'GET', pathname: '/api/connect/profile-verification' }, { method: 'POST', pathname: '/api/connect/posts' }, { method: 'DELETE', pathname: '/api/admin/connect/profile-verifications/PV-0123456789ABCDEF' }]) {
    const { handled, res } = await run(c);
    assert.equal(handled, false, JSON.stringify(c));
    assert.equal(res.sent, undefined, 'nothing written');
  }
});

test('INT-CRASH-01 4: the server dispatch stops once a response has been sent', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const i = src.indexOf('const orgSafeHandle = async (mod, req, res, url) => {');
  assert.ok(i > 0, 'orgSafeHandle present');
  const head = src.slice(i, src.indexOf('try { return await mod.handle(req, res, url); }', i));
  assert.match(head, /if \(res\.headersSent \|\| res\.writableEnded\) return true;/);
  assert.ok(head.indexOf('res.headersSent') < head.indexOf('res.setHeader('), 'guard comes before any header write');
  assert.match(src, /if \(professionalVerificationInst && await professionalVerificationInst\.handle\(req, res, url\.pathname\)\) return;/);
});
