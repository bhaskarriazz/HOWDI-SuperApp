'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createVendorAdminLifecycle } = require('../vendor-admin-lifecycle.cjs');
const { classify } = require('../admin-route-policy.cjs');

const REF = 'HOWDI-VA-0123456789ABCDEF01234567';
const APP = { id: 1, user_id: 9001, application_code: REF, status: 'approved', converted_vendor_id: 7001 };
const staff = () => ({ auth_method: 'staff', staff_id: 88, id: 'staff-session', mfa_verified_at: new Date().toISOString() });

function fixture(over = {}) {
  const state = {
    app: { ...APP }, profile: { id: 11, status: 'active', kyc_status: 'submitted' },
    kyc: { id: 21, status: 'submitted', document_file: 'vendor_doc.pdf', document_type: 'PAN Card', pan_last4: '4321' },
    business: { id: 7001, status: 'pending', kyc_status: 'submitted', active: true, catalogue_access: false },
    user: { id: 9001, is_active: true, account_status: 'ACTIVE' },
    role: { id: 4 }, grant: { role_status: 'PENDING' }, ...over,
  };
  const queries = [];
  async function query(sql, values = []) {
    queries.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), values });
    if (/^BEGIN|^COMMIT|^ROLLBACK/.test(sql)) return { rows: [], rowCount: 0 };
    if (sql.includes('FROM howdi_vendor_applications')) return { rows: state.app ? [{ ...state.app }] : [], rowCount: state.app ? 1 : 0 };
    if (sql.includes('FROM vendor_profiles WHERE user_id')) return { rows: state.profile ? [{ ...state.profile }] : [], rowCount: state.profile ? 1 : 0 };
    if (sql.includes('FROM vendor_kyc WHERE vendor_profile_id')) return { rows: state.kyc ? [{ ...state.kyc }] : [], rowCount: state.kyc ? 1 : 0 };
    if (sql.includes('FROM users WHERE id')) return { rows: state.user ? [{ ...state.user }] : [], rowCount: state.user ? 1 : 0 };
    if (sql.includes('FROM howdi_vendors WHERE id')) return { rows: state.business ? [{ ...state.business }] : [], rowCount: state.business ? 1 : 0 };
    if (sql.includes("FROM roles WHERE code='VENDOR'")) return { rows: state.role ? [{ ...state.role }] : [], rowCount: state.role ? 1 : 0 };
    if (sql.includes('FROM user_roles WHERE user_id')) return { rows: state.grant ? [{ ...state.grant }] : [], rowCount: state.grant ? 1 : 0 };
    if (sql.startsWith('UPDATE vendor_kyc')) { state.kyc.status = values[1]; return { rows: [], rowCount: 1 }; }
    if (sql.startsWith('UPDATE vendor_profiles')) { state.profile.kyc_status = values[1]; return { rows: [], rowCount: 1 }; }
    if (sql.startsWith('UPDATE howdi_vendors SET kyc_status')) { state.business.kyc_status = values[1]; return { rows: [], rowCount: 1 }; }
    if (sql.startsWith('UPDATE howdi_vendors SET status')) { state.business.status = 'active'; state.business.catalogue_access = true; return { rows: [], rowCount: 1 }; }
    if (sql.startsWith('UPDATE user_roles SET role_status')) { state.grant.role_status = 'ACTIVE'; return { rows: [], rowCount: 1 }; }
    if (sql.startsWith('INSERT INTO howdi_staff_audit')) return { rows: [], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  }
  const client = { query, release() { state.released = true; } };
  const pool = { query, connect: async () => client };
  const output = [];
  const response = { setHeader(name, value) { (this.headers ||= {})[name.toLowerCase()] = value; }, end(bytes) { this.bytes = bytes; } };
  const api = createVendorAdminLifecycle({ pool, sendJSON: (_res, status, data) => { output.push({ status, data }); return output.at(-1); },
    getBody: async (req) => req.body || {}, uploadDir: () => '',
    authorize: async () => ({ allowed: true, reason: 'GLOBAL_GRANT' }),
    getReviewerIdentity: async () => ({ userIds: ['9999'] }),
    audit: async (db, req, action, metadata) => { queries.push({ sql: 'AUDIT', values: [action, metadata] }); },
  });
  return { api, state, queries, output, response, pool };
}

function req(method, path, body, adminSession = staff()) { return { method, body, adminSession, url: path }; }

test('Admin vendor review routes are covered by existing staff-only platform vendors.review RBAC', () => {
  for (const method of ['GET', 'POST']) {
    const c = classify(method, `/api/admin/vendors/applications/${REF}/kyc`);
    assert.equal(c.kind, 'action'); assert.equal(c.action, 'vendors.review'); assert.equal(c.staffOnly, true); assert.equal(c.platformOnly, true);
  }
  assert.equal(classify('POST', `/api/admin/vendors/applications/${REF}/activate`).action, 'vendors.review');
});

test('KYC decision requires staff MFA, an authorized reviewer, and a non-self applicant', async () => {
  const f = fixture();
  const shared = req('POST', `/api/admin/vendors/applications/${REF}/kyc/decision`, { decision: 'verified' }, { auth_method: 'shared', staff_id: 88, mfa_verified_at: new Date().toISOString() });
  await f.api.handle(shared, {}, new URL(shared.url, 'http://x').pathname);
  assert.equal(f.output.at(-1).status, 401); assert.equal(f.queries.some(x => x.sql === 'BEGIN'), false);
  const self = fixture();
  self.api = createVendorAdminLifecycle({ pool: self.pool, sendJSON: (_r, status, data) => { self.output.push({ status, data }); }, getBody: async r => r.body, uploadDir: () => '',
    authorize: async () => ({ allowed: true }), getReviewerIdentity: async () => ({ userIds: [String(APP.user_id)] }), audit: async () => {} });
  const r = req('POST', `/api/admin/vendors/applications/${REF}/kyc/decision`, { decision: 'verified' });
  await self.api.handle(r, {}, new URL(r.url, 'http://x').pathname);
  assert.equal(self.output.at(-1).status, 403); assert.equal(self.queries.some(x => x.sql.startsWith('UPDATE ')), false);
});

test('KYC rejection requires a reason and invalid decisions do not open a transaction', async () => {
  for (const body of [{ decision: 'rejected' }, { decision: 'pending', reason: 'x' }]) {
    const f = fixture(); const r = req('POST', `/api/admin/vendors/applications/${REF}/kyc/decision`, body);
    await f.api.handle(r, {}, new URL(r.url, 'http://x').pathname);
    assert.equal(f.output.at(-1).status, 400); assert.equal(f.queries.some(x => x.sql === 'BEGIN'), false);
  }
});

test('KYC approval updates only the three existing verification records and leaves capability pending', async () => {
  const f = fixture(); const r = req('POST', `/api/admin/vendors/applications/${REF}/kyc/decision`, { decision: 'verified' });
  await f.api.handle(r, {}, new URL(r.url, 'http://x').pathname);
  assert.equal(f.output.at(-1).status, 200);
  assert.equal(f.state.kyc.status, 'verified'); assert.equal(f.state.profile.kyc_status, 'verified'); assert.equal(f.state.business.kyc_status, 'verified');
  assert.equal(f.state.grant.role_status, 'PENDING'); assert.equal(f.state.business.catalogue_access, false);
  assert.ok(f.queries.some(x => x.sql === 'AUDIT' && x.values[0] === 'VENDOR_KYC_DECISION'));
});

test('duplicate or unapproved KYC decisions fail without overwriting terminal state', async () => {
  const f = fixture({ kyc: { id: 21, status: 'verified' } }); const r = req('POST', `/api/admin/vendors/applications/${REF}/kyc/decision`, { decision: 'rejected', reason: 'duplicate' });
  await f.api.handle(r, {}, new URL(r.url, 'http://x').pathname);
  assert.equal(f.output.at(-1).status, 409); assert.equal(f.state.kyc.status, 'verified');
});

test('vendor capability activation is separately gated on approved application, verified KYC, active account and existing role grant', async () => {
  const blocked = fixture(); const br = req('POST', `/api/admin/vendors/applications/${REF}/activate`);
  await blocked.api.handle(br, {}, new URL(br.url, 'http://x').pathname);
  assert.equal(blocked.output.at(-1).status, 409); assert.equal(blocked.state.grant.role_status, 'PENDING');
  const ready = fixture({ profile: { id: 11, status: 'active', kyc_status: 'verified' }, kyc: { id: 21, status: 'verified' },
    business: { id: 7001, status: 'pending', kyc_status: 'verified', active: true, catalogue_access: false } });
  const ar = req('POST', `/api/admin/vendors/applications/${REF}/activate`);
  await ready.api.handle(ar, {}, new URL(ar.url, 'http://x').pathname);
  assert.equal(ready.output.at(-1).status, 200); assert.equal(ready.state.grant.role_status, 'ACTIVE');
  assert.equal(ready.state.business.status, 'active'); assert.equal(ready.state.business.catalogue_access, true);
  assert.equal(ready.output.at(-1).data.payout.status, 'unchanged');
});

test('activation refuses suspended grants and inactive accounts without reactivating them', async () => {
  for (const overrides of [{ grant: { role_status: 'SUSPENDED' } }, { user: { id: 9001, is_active: false, account_status: 'SUSPENDED' } }]) {
    const f = fixture({ profile: { id: 11, status: 'active', kyc_status: 'verified' }, kyc: { id: 21, status: 'verified' },
      business: { id: 7001, status: 'pending', kyc_status: 'verified', active: true, catalogue_access: false }, ...overrides });
    const r = req('POST', `/api/admin/vendors/applications/${REF}/activate`);
    await f.api.handle(r, {}, new URL(r.url, 'http://x').pathname);
    assert.equal(f.output.at(-1).status, 409); assert.notEqual(f.state.grant.role_status, 'ACTIVE');
  }
});

test('KYC document endpoint serves a private file with no-store headers and never returns a filesystem path', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'howdi-vendor-kyc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'vendor_doc.pdf'), Buffer.from('%PDF-synthetic'));
  const f = fixture();
  const api = createVendorAdminLifecycle({ pool: { query: async () => ({ rows: [{ application_code: REF, application_status: 'approved',
    document_type: 'PAN Card', document_file: 'vendor_doc.pdf', kyc_status: 'submitted' }] }) },
    sendJSON: (_r, status, data) => { f.output.push({ status, data }); }, getBody: async () => {}, uploadDir: () => dir, authorize: async () => ({ allowed: true }),
    audit: async (_db, _req, action) => { assert.equal(action, 'VENDOR_KYC_DOCUMENT_VIEWED'); } });
  const r = req('GET', `/api/admin/vendors/applications/${REF}/kyc/document`);
  await api.handle(r, f.response, new URL(r.url, 'http://x').pathname);
  assert.equal(f.response.statusCode, 200); assert.equal(f.response.headers['cache-control'], 'private, no-store');
  assert.equal(f.response.headers['x-content-type-options'], 'nosniff'); assert.equal(String(f.response.bytes), '%PDF-synthetic');
  assert.equal(JSON.stringify(f.response.headers).includes(dir), false);
});

test('activation is idempotent for an already active capability and catalogue', async () => {
  const f = fixture({ profile: { id: 11, status: 'active', kyc_status: 'verified' }, kyc: { id: 21, status: 'verified' },
    business: { id: 7001, status: 'active', kyc_status: 'verified', active: true, catalogue_access: true }, grant: { role_status: 'ACTIVE' } });
  const r = req('POST', `/api/admin/vendors/applications/${REF}/activate`);
  await f.api.handle(r, {}, new URL(r.url, 'http://x').pathname);
  assert.equal(f.output.at(-1).status, 200); assert.equal(f.output.at(-1).data.alreadyActive, true);
  assert.equal(f.queries.some(x => x.sql.startsWith('UPDATE ')), false);
});
