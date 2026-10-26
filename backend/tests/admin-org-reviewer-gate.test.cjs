'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createOrgAdminApiV1 } = require('../org/org-admin-api-v1.cjs');

async function invoke(reviewerIdentity) {
  const api = createOrgAdminApiV1({ pool: {}, ready: async () => ({ ok: true }),
    getAdminSession: async () => ({ username: 'STF-1', staffId: 1 }),
    adminRoles: async () => ['org_reviewer'], reviewerIdentity });
  const req = new EventEmitter(); req.method = 'POST'; req.headers = { 'idempotency-key': 'admin-test-transition-0001', 'content-type': 'application/json' };
  const res = { headersSent: false, writeHead(code) { this.statusCode = code; }, end(text) { this.body = JSON.parse(text); this.headersSent = true; } };
  await api.handle(req, res, new URL('http://local/api/admin/v1/org/tenants/ORG-ABCDEF/transitions'));
  return res;
}
test('organisation decisions fail closed when reviewer identity is missing or unavailable', async () => {
  for (const verify of [async () => null, async () => { throw new Error('link database unavailable'); }, async () => ({ status: 'cooling' })]) {
    const res = await invoke(verify);
    assert.equal(res.statusCode, 403); assert.equal(res.body.code, 'REVIEWER_IDENTITY_UNAVAILABLE');
  }
});
