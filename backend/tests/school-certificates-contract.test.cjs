'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSchoolCertificates } = require('../school/school-certificates.cjs');
const { createSchoolV8 } = require('../school/school-routes-v8.cjs');

const staff = (caps = []) => ({ kind: 'school', tenantId: '10', code: 'ORG-AAAAAA', userId: '40', can: (c) => caps.includes(c) });
const readyPool = (ready = true) => ({ query: async () => ({ rows: [{ ready }] }) });

test('missing or incomplete schema fails closed before tenant queries', async () => {
  let tenantCalls = 0;
  const svc = createSchoolCertificates({ pool: readyPool(false), db: { asTenant: async () => { tenantCalls += 1; } } });
  await assert.rejects(svc.list(staff(['certificates.read'])), { code: 'CERTIFICATE_WORKFLOW_UNAVAILABLE', http: 503 });
  assert.equal(tenantCalls, 0);
});

test('certificate endpoints require school kind and capability before database access', async () => {
  let poolCalls = 0;
  let tenantCalls = 0;
  const svc = createSchoolCertificates({ pool: { query: async () => { poolCalls += 1; return { rows: [{ ready: true }] }; } },
    db: { asTenant: async () => { tenantCalls += 1; } } });
  await assert.rejects(svc.list({ ...staff(['certificates.read']), kind: 'college' }), { code: 'NOT_FOUND', http: 404 });
  await assert.rejects(svc.list(staff([])), { code: 'NOT_ALLOWED', http: 403 });
  assert.equal(poolCalls, 0);
  assert.equal(tenantCalls, 0);
});

test('certificate DTO omits internal ids, student account ids and artifact references', async () => {
  const db = { asTenant: async (_ctx, fn) => fn({ query: async () => ({ rows: [{
    id: '4321', tenant_id: '10', public_code: 'CER-ABCDEF', certificate_type: 'completion', state: 'issued',
    admission_no: 'S-101', requested_at: '2026-01-01T00:00:00Z', issued_at: '2026-01-02T00:00:00Z',
    student_id: '88', student_user_id: '999', artifact_storage_ref: 'artifact:private/secret', artifact_sha256: Buffer.alloc(32),
  }] }) }) };
  const svc = createSchoolCertificates({ pool: readyPool(), db });
  const result = await svc.list(staff(['certificates.read']));
  assert.deepEqual(result.certificates[0], {
    code: 'CER-ABCDEF', type: 'completion', state: 'issued', admission_no: 'S-101',
    requested_at: '2026-01-01T00:00:00Z', reviewed_at: null, decided_at: null,
    issued_at: '2026-01-02T00:00:00Z', revoked_at: null, replaces: null,
  });
  assert.doesNotMatch(JSON.stringify(result), /4321|999|artifact:|student_id|tenant_id/);
});

test('malformed verification codes are rejected without querying tenant data', async () => {
  let tenantCalls = 0;
  const svc = createSchoolCertificates({ pool: readyPool(), db: { asTenant: async () => { tenantCalls += 1; } } });
  await assert.rejects(svc.verify(staff(['certificates.verify']), 'CER-../../'), { code: 'INVALID_INPUT', http: 400 });
  assert.equal(tenantCalls, 0);
});

test('issuer does not claim a certificate without the private artifact adapter', async () => {
  let tenantCalls = 0;
  const svc = createSchoolCertificates({ pool: readyPool(), db: { asTenant: async () => { tenantCalls += 1; } } });
  await assert.rejects(svc.issue(staff(['certificates.issue']), 'CER-ABCDEF'), { code: 'CERTIFICATE_ARTIFACT_UNAVAILABLE', http: 503 });
  assert.equal(tenantCalls, 0);
});

test('requester and eligibility reviewer cannot approve their own certificate request', async () => {
  let updates = 0;
  const db = { asTenant: async (_ctx, fn) => fn({ query: async (sql) => {
    if (sql.includes('SELECT c.*, st.admission_no')) return { rows: [{ id: '7', public_code: 'CER-ABCDEF', state: 'eligible',
      requested_by_user_id: '40', reviewed_by_user_id: '41', student_id: '88' }] };
    if (sql.startsWith('UPDATE')) updates += 1;
    return { rows: [] };
  } }) };
  const svc = createSchoolCertificates({ pool: readyPool(), db });
  await assert.rejects(svc.decide(staff(['certificates.approve']), 'CER-ABCDEF', { decision: 'approve', reason_code: 'records_complete' }),
    { code: 'SECOND_PERSON_REQUIRED', http: 403 });
  assert.equal(updates, 0);
});

test('uncertain artifact issue is marked unresolved and is never automatically retried', async () => {
  const seen = [];
  let rowState = 'approved';
  let rowOutcome = null;
  let providerCalls = 0;
  const db = { asTenant: async (ctx, fn) => fn({ query: async (sql, args = []) => {
    seen.push(sql);
    if (sql.includes('SELECT c.*, st.admission_no')) return { rows: [{ id: '7', tenant_id: '10', public_code: 'CER-ABCDEF',
      certificate_type: 'completion', state: rowState, requested_by_user_id: '41', reviewed_by_user_id: '42',
      decided_by_user_id: '40', student_id: '88', student_name: 'Synthetic Student', admission_no: 'S-101' }] };
    if (sql.includes("SET state='issuance_pending'")) {
      rowState = 'issuance_pending'; rowOutcome = args[2] ? 'started' : null;
      return { rows: [{ id: '7', public_code: 'CER-ABCDEF', certificate_type: 'completion', student_id: '88' }] };
    }
    if (sql.includes('SET issuance_outcome=\'uncertain\'')) {
      rowOutcome = 'uncertain'; return { rows: [{ public_code: 'CER-ABCDEF' }] };
    }
    if (sql.includes('SELECT seq, hash FROM howdi_org.howdi_org_audit_events')) return { rows: [] };
    return { rows: [] };
  } }) };
  const svc = createSchoolCertificates({ pool: readyPool(), db, artifacts: { issue: async () => { providerCalls += 1; throw new Error('transport details must not escape'); } } });
  await assert.rejects(svc.issue(staff(['certificates.issue']), 'CER-ABCDEF'), { code: 'ISSUANCE_RECONCILIATION_REQUIRED', http: 503 });
  assert.equal(rowState, 'issuance_pending');
  assert.equal(rowOutcome, 'uncertain');
  assert.ok(seen.some((s) => s.includes('school.certificate_issuance_uncertain')) || seen.some((s) => s.includes('INSERT INTO howdi_org.howdi_org_audit_events')));
  await assert.rejects(svc.issue(staff(['certificates.issue']), 'CER-ABCDEF'), { code: 'ILLEGAL_TRANSITION', http: 409 });
  assert.equal(providerCalls, 1);
});

test('school routes are space-bound, no-store and have no public verification route', () => {
  const routes = createSchoolV8({ pool: readyPool(false), viewer: async () => ({ id: '40' }), ready: async () => ({ ok: true }),
    db: { asUser: async (_user, fn) => fn({ query: async () => ({ rows: [{ tenant_id: '10', public_code: 'ORG-AAAAAA', kind: 'school', bundle: 'principal', capability: 'certificates.read' }] }) }),
      asTenant: async () => { throw new Error('schema must fail before tenant call'); } },
    resolveHandleToUserId: async () => null });
  assert.ok(routes._routes.includes('GET /api/v8/school/certificates/:code/verify'));
  assert.ok(!routes._routes.some((r) => r.includes('/public/certificates')));
  assert.ok(routes._routes.every((r) => !r.includes('/api/v8/school/public')));
});

test('owner-review SQL proposal encodes tenant RLS, column-level insert, legal transitions and no runtime delete', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../schema-proposals/school-issued-certificates-v1.sql'), 'utf8');
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /requested_by_user_id = howdi_org\.ctx_user\(\) AND state = 'requested'/);
  assert.match(sql, /GRANT INSERT \(tenant_id,public_code,student_id,certificate_type,requested_by_user_id,replaces_certificate_id,reissue_reason_code\)/);
  assert.doesNotMatch(sql, /GRANT\s+(?:ALL|DELETE)[^;]*TO\s+howdi_app/i);
  assert.match(sql, /CREATE TRIGGER howdi_school_certificate_guard/);
  assert.match(sql, /illegal certificate transition/);
  assert.match(sql, /certificate student is outside tenant/);
  assert.match(sql, /howdi_school_issued_certificates/);
});

test('HTTP certificate route returns no-store and fails closed until the schema is installed', async () => {
  const routes = createSchoolV8({ pool: readyPool(false), viewer: async () => ({ id: '40' }), ready: async () => ({ ok: true }),
    db: { asUser: async (_user, fn) => fn({ query: async () => ({ rows: [{ tenant_id: '10', public_code: 'ORG-AAAAAA', kind: 'school', bundle: 'principal', capability: 'certificates.read' }] }) }),
      asTenant: async () => { throw new Error('must remain fail-closed before tenant query'); } },
    resolveHandleToUserId: async () => null });
  const headers = {};
  let statusCode;
  let body = '';
  const req = { method: 'GET', headers: { 'x-howdi-space': 'ORG-AAAAAA' } };
  const res = { headersSent: false, setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
    writeHead: (status) => { statusCode = status; }, end: (chunk) => { body = String(chunk || ''); } };
  const handled = await routes.handle(req, res, new URL('http://127.0.0.1/api/v8/school/certificates'));
  assert.equal(handled, true);
  assert.equal(statusCode, 503);
  assert.equal(headers['cache-control'], 'no-store');
  assert.match(body, /CERTIFICATE_WORKFLOW_UNAVAILABLE/);
});
