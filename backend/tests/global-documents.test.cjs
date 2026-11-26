'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { projectGlobalDocuments, buildPersonalDocumentCenterV1, buildOrganizationDocumentCenterV1, sendPrivatePdf } = require('../global-document-service.cjs');
const { createLearnV8 } = require('../learn-v8.cjs');
const { renderOrgHrTextDocumentPdf, renderOrgPosBillRecordPdf } = require('../commerce-document-pdf.cjs');
const { createOrgV8 } = require('../org/org-routes-v8.cjs');

test('global document projection is allowlisted and organization documents require an authorized tenant scope', () => {
  const documents = projectGlobalDocuments({
    personalDocuments: [{ document_ref: 'CERT-123456', source: 'LEARN', document_type: 'LEARN_CERTIFICATE_COPY', title: 'Certificate',
      issued_at: '2026-11-25T10:00:00.000Z', download_url: '/api/v8/learn/certificates/CERT-123456/pdf', user_id: 987, internal_id: 'hidden' }],
    organizationDocuments: [
      { document_ref: 'ORG-1', source: 'SCHOOL', document_type: 'SCHOOL_FEE_STATEMENT', title: 'Statement', scope_type: 'ORGANIZATION', organization_ref: 'ORG-A' },
      { document_ref: 'ORG-2', source: 'SCHOOL', document_type: 'SCHOOL_FEE_STATEMENT', title: 'Other tenant', scope_type: 'ORGANIZATION', organization_ref: 'ORG-B' },
    ],
    authorizedOrganizationRefs: ['ORG-A'],
  });
  assert.deepEqual(documents.map(d => d.document_ref), ['CERT-123456', 'ORG-1']);
  assert.equal(documents[0].scope.type, 'PERSONAL');
  assert.equal(documents[1].scope.organization_ref, 'ORG-A');
  assert.equal('user_id' in documents[0], false);
  assert.equal('internal_id' in documents[0], false);
  assert.equal(documents[0].download.format, 'PDF');
});

test('global document projection rejects unsafe refs, external download URLs and duplicate source records', () => {
  const documents = projectGlobalDocuments({ personalDocuments: [
    { document_ref: '../private', source: 'SHOP', document_type: 'ORDER_SUMMARY', title: 'Bad ref' },
    { document_ref: 'ORD-1', source: 'SHOP', document_type: 'ORDER_SUMMARY', title: 'Summary', download_url: 'https://attacker.example/doc.pdf' },
    { document_ref: 'ORD-1', source: 'SHOP', document_type: 'ORDER_SUMMARY', title: 'Summary copy', download_url: '/api/global-documents/shop/orders/ORD-1/summary.pdf' },
    { document_ref: 'ORD-1', source: 'SHOP', document_type: 'ORDER_SUMMARY', title: 'Duplicate', download_url: '/api/global-documents/shop/orders/ORD-1/summary.pdf' },
  ] });
  assert.equal(documents.length, 1);
  assert.equal(documents[0].download.href, '/api/global-documents/shop/orders/ORD-1/summary.pdf');
});

test('global document projection preserves a tax/document availability blocker without exposing internal fields', () => {
  const [doc] = projectGlobalDocuments({ personalDocuments: [{ document_ref: 'INV-1', source: 'SHOP', document_type: 'TAX_INVOICE', title: 'Invoice',
    status: 'DOWNLOAD_BLOCKED', availability_reason: 'SELLER_TAX_DETAILS_INCOMPLETE', user_id: 9, internal_document_id: 'uuid' }] });
  assert.equal(doc.status, 'DOWNLOAD_BLOCKED');
  assert.equal(doc.availability_reason, 'SELLER_TAX_DETAILS_INCOMPLETE');
  assert.equal(doc.download, null);
  assert.equal('user_id' in doc, false);
  assert.equal('internal_document_id' in doc, false);
});

test('global personal document center queries each source with the authenticated account scope and emits no raw order id', async () => {
  const calls = [];
  const client = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes('FROM orders WHERE user_id=$1')) return { rows: [{ id: 'internal-order-uuid', order_number: 'HOWDI-ORD-1', created_at: '2026-11-25T10:00:00.000Z', currency: 'INR', grand_total: '150.00' }] };
    if (sql.includes('FROM orders o JOIN payment_transactions p')) return { rows: [{ order_id: 'internal-order-uuid', order_number: 'HOWDI-ORD-1', transaction_code: 'TX-SYNTH-1', status: 'PAID', amount: '150.00', currency: 'INR', paid_at: '2026-11-25T10:05:00.000Z' }] };
    if (sql.includes('FROM user_learning_certificates')) return { rows: [
      { certificate_code: 'CERT-ACTIVE-123', status: 'ACTIVE', issued_at: '2026-11-26T08:00:00.000Z', issued_by: 'HOWDI', title: 'Safe synthetic course' },
      { certificate_code: 'CERT-REVOKED-1', status: 'REVOKED', revoked_at: '2026-11-26T09:00:00.000Z', issued_at: '2026-11-24T08:00:00.000Z', title: 'Revoked synthetic course' },
    ] };
    if (sql.includes('FROM user_course_enrollments')) return { rows: [{ course_code: 'CRS-012345ABCDEF', title: 'Synthetic enrollment', status: 'IN_PROGRESS', enrolled_at: '2026-11-25T09:00:00.000Z', provider_name: 'HOWDI Learn' }] };
    throw new Error(`Unexpected query: ${sql}`);
  } };
  const shopDocuments = [{ document_number: 'HOWDI-INV-1', document_type: 'TAX_INVOICE', status: 'ISSUED', order_id: 'internal-order-uuid',
    order_number: 'HOWDI-ORD-1', seller: { business_name: 'Synthetic seller' }, grand_total: 150, currency: 'INR', issued_at: '2026-11-25T10:02:00.000Z' }];
  const docs = await buildPersonalDocumentCenterV1({ client, userId: 41, shopDocuments, includeLearn: true });
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => call.params?.[0] === 41));
  assert.ok(calls.every(call => /WHERE (?:o\.)?user_id=\$1|WHERE cert\.user_id=\$1|WHERE e\.user_id=\$1/.test(call.sql)));
  assert.deepEqual(docs.map(d => d.document_type).sort(), ['ENROLLMENT_CONFIRMATION', 'LEARN_CERTIFICATE_COPY', 'LEARN_CERTIFICATE_COPY', 'ORDER_SUMMARY', 'PAYMENT_RECEIPT', 'TAX_INVOICE']);
  assert.equal(docs.find(d => d.document_ref === 'CERT-REVOKED-1').download, null);
  const summary = docs.find(d => d.document_type === 'ORDER_SUMMARY');
  assert.equal(summary.document_ref, 'HOWDI-ORD-1');
  assert.equal(summary.download.href, '/api/global-documents/shop/orders/HOWDI-ORD-1/summary.pdf');
  assert.ok(docs.every(doc => !JSON.stringify(doc).includes('internal-order-uuid')));
  assert.ok(docs.every(doc => !('user_id' in doc) && !('order_id' in doc) && !('id' in doc)));
  calls.length = 0;
  const shopOnly = await buildPersonalDocumentCenterV1({ client, userId: 41, shopDocuments });
  assert.equal(calls.length, 2);
  assert.ok(shopOnly.length > 0 && shopOnly.every(doc => doc.source === 'SHOP'));
});

test('organization document center only queries domain sources allowed by the resolved active Space capabilities', async () => {
  const calls = [];
  const ctx = { code: 'ORG-ALPHA', can: cap => ['self.work', 'pos.sell'].includes(cap) };
  const hr2 = { listDocuments: async (_db, received) => { calls.push(['hr', received]); return [
    { code: 'DC73', title: 'Staff handbook', category: 'policy', scope: 'company', created_at: '2026-11-25T10:00:00Z', about_user_id: 'secret-uid' },
  ]; } };
  const pos = { listBills: async (_db, received, input) => { calls.push(['pos', received, input]); return [
    { number: 'B81', status: 'finalised', total_paise: 12500, created_at: '2026-11-25T10:10:00Z', finalised_at: '2026-11-25T10:11:00Z' },
    { number: 'B82', status: 'draft', total_paise: 400, created_at: '2026-11-25T10:12:00Z' },
  ]; } };
  const docs = await buildOrganizationDocumentCenterV1({ db: {}, ctx, hr2, pos });
  assert.deepEqual(calls.map(c => c[0]), ['hr', 'pos']);
  assert.ok(calls.every(c => c[1] === ctx));
  assert.deepEqual(docs.map(d => d.document_type).sort(), ['HR_DOCUMENT_COPY', 'POS_BILL_RECORD']);
  const bill = docs.find(d => d.document_type === 'POS_BILL_RECORD');
  assert.equal(bill.scope.organization_ref, 'ORG-ALPHA');
  assert.equal(bill.amount, 125);
  assert.equal(bill.download.href, '/api/v8/org/pos/bill-record.pdf?number=B81');
  assert.ok(docs.every(d => !JSON.stringify(d).includes('secret-uid')));
});

test('organization POS documents require an authorized resolved organization scope and omit POS when capability is absent', async () => {
  const ctx = { code: 'ORG-A', can: () => false };
  const docs = await buildOrganizationDocumentCenterV1({ db: {}, ctx,
    hr2: { listDocuments: async () => { throw new Error('must not call'); } },
    pos: { listBills: async () => { throw new Error('must not call'); } } });
  assert.deepEqual(docs, []);
  await assert.rejects(() => buildOrganizationDocumentCenterV1({ db: {}, ctx: { code: '../db', can: () => true }, hr2: {}, pos: {} }), { name: 'TypeError' });
});

test('HR document list enforces tenant and owner filters without returning internal account IDs', async () => {
  const calls = [];
  const context = { tenantId: 31, userId: 7, can: cap => cap === 'self.work' };
  const db = { asTenant: async (ctx, work) => work({ query: async (sql, params) => {
    calls.push({ sql, params });
    return { rows: [{ code: 'DC73', title: 'Personal training plan', category: 'plan', scope: 'personal', created_at: '2026-11-25T10:00:00Z' }] };
  } }) };
  const rows = await require('../org/org-hr2.cjs').listDocuments(db, context);
  assert.match(calls[0].sql, /tenant_id = \$1 AND \(\$2 OR scope = 'company' OR \(scope = 'personal' AND about_user_id = \$3\)\)/);
  assert.deepEqual(calls[0].params, [31, false, '7']);
  assert.deepEqual(rows, [{ code: 'DC73', title: 'Personal training plan', category: 'plan', scope: 'personal', created_at: '2026-11-25T10:00:00Z' }]);
  assert.equal('about_user_id' in rows[0], false);
});

test('organization HR and POS PDFs are honest copies and reject non-finalised POS bills', async () => {
  const hr = await renderOrgHrTextDocumentPdf({ document_code: 'DC73', organization_ref: 'ORG-ALPHA', title: 'Handbook', category: 'policy',
    scope: 'company', created_at: '2026-11-25T10:00:00Z', body: 'Current staff rules' });
  assert.match(hr.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);
  const pos = await renderOrgPosBillRecordPdf({ number: 'B81', organization_ref: 'ORG-ALPHA', status: 'finalised', total_paise: 12500,
    discount_paise: 0, tender: 'cash', finalised_at: '2026-11-25T10:11:00Z', lines: [{ name: 'Desk item', qty: 1, price_paise: 12500, line_paise: 12500 }] });
  assert.match(pos.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);
  await assert.rejects(() => renderOrgPosBillRecordPdf({ number: 'B82', organization_ref: 'ORG-ALPHA', status: 'draft', total_paise: 0, lines: [] }), { code: 'ORG_POS_BILL_UNAVAILABLE' });
});

test('organization document routes require the selected active member Space and serve scoped PDFs', async () => {
  const HR2 = require('../org/org-hr2.cjs'), POS = require('../org/org-pos.cjs');
  const originalListDocuments = HR2.listDocuments, originalViewDocument = HR2.viewDocument;
  const originalListBills = POS.listBills, originalGetBill = POS.getBill;
  const calls = [];
  const ctx = { code: 'ORG-ALPHA', tenantId: 31, userId: '7', can: cap => ['self.work', 'pos.sell'].includes(cap) };
  HR2.listDocuments = async (_db, received) => { calls.push(['hr-list', received]); return [
    { code: 'DC73', title: 'Handbook', category: 'policy', scope: 'company', created_at: '2026-11-25T10:00:00Z' },
  ]; };
  HR2.viewDocument = async (_db, received, input) => { calls.push(['hr-view', received, input]); return {
    code: input.code, title: 'Handbook', category: 'policy', scope: 'company', created_at: '2026-11-25T10:00:00Z', body: 'Authorized policy text',
  }; };
  POS.listBills = async (_db, received, input) => { calls.push(['pos-list', received, input]); return [
    { number: 'B81', status: 'finalised', total_paise: 12500, created_at: '2026-11-25T10:10:00Z', finalised_at: '2026-11-25T10:11:00Z' },
  ]; };
  POS.getBill = async (_db, received, input) => { calls.push(['pos-get', received, input]); return {
    number: input.number, status: 'finalised', total_paise: 12500, discount_paise: 0, tender: 'cash',
    finalised_at: '2026-11-25T10:11:00Z', lines: [{ name: 'Desk item', qty: 1, price_paise: 12500, line_paise: 12500 }],
  }; };
  try {
    const org = createOrgV8({ pool: { query: async () => ({ rows: [] }) }, db: {}, ready: async () => ({ ok: true }),
      viewer: async req => req.viewer || null, resolveSpace: async (_db, userId, space) => userId === '7' && space === 'ORG-ALPHA' ? ctx : null,
      resolveHandles: async () => new Map() });
    const request = (pathname, viewer = { id: 7 }) => ({ method: 'GET', headers: { 'x-howdi-space': 'ORG-ALPHA' }, viewer, on() {} });
    const center = response();
    await org.handle(request('/api/v8/org/documents/me'), center, new URL('https://howdi.test/api/v8/org/documents/me'));
    assert.equal(center.status, 200);
    const centerBody = JSON.parse(center.body);
    assert.equal(centerBody.version, 'GLOBAL-DOCS-1');
    assert.equal(centerBody.documents.length, 2);
    assert.ok(centerBody.documents.every(doc => doc.scope.organization_ref === 'ORG-ALPHA'));
    assert.ok(!JSON.stringify(centerBody).includes('tenantId'));

    const pdf = response();
    await org.handle(request('/api/v8/org/hr2/documents/DC73.pdf'), pdf, new URL('https://howdi.test/api/v8/org/hr2/documents/DC73.pdf'));
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers['Cache-Control'], 'private, no-store');
    assert.match(pdf.body.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);

    const foreign = response();
    await org.handle(request('/api/v8/org/documents/me', { id: 8 }), foreign, new URL('https://howdi.test/api/v8/org/documents/me'));
    assert.equal(foreign.status, 403);
    assert.equal(calls.filter(c => c[0] === 'hr-list').length, 1);
  } finally {
    HR2.listDocuments = originalListDocuments; HR2.viewDocument = originalViewDocument;
    POS.listBills = originalListBills; POS.getBill = originalGetBill;
  }
});

test('shared private PDF writer validates bytes and sets non-cacheable download headers', () => {
  const response = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(buffer) { this.body = buffer; return buffer; } };
  const pdf = Buffer.from('%PDF-1.4\nsynthetic');
  sendPrivatePdf(response, pdf, 'HOWDI-test.pdf');
  assert.equal(response.status, 200);
  assert.equal(response.headers['Cache-Control'], 'private, no-store');
  assert.equal(response.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(response.headers['Content-Disposition'], 'attachment; filename="HOWDI-test.pdf"');
  assert.equal(response.headers['Access-Control-Expose-Headers'], 'Content-Disposition');
  assert.equal(response.body, pdf);
  assert.throws(() => sendPrivatePdf(response, Buffer.from('not a pdf'), 'bad.pdf'), { code: 'PDF_RENDER_INVALID' });
});

function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); },
    end(body) { this.body = body; return body; } };
}
function learnHarness(pool) {
  const learn = createLearnV8({ pool, getBody: async () => ({}), notify: async () => {}, auditAdmin: async () => {}, wallet: async () => false,
    helpers: { viewer: async req => req.viewer || null, authorCols: () => '', authorJoins: () => '', authorDto: row => ({ name: row.learner_name, public_username: row.public_username }),
      ok: (res, data, status = 200) => { res.status = status; res.body = data; return res.end?.(data); },
      fail: (res, status, code, message) => { res.status = status; res.body = { error: code, message }; return res.end?.(res.body); } },
    messages: { issue: async (_type, keys) => new Map(keys.map(k => [String(k), String(k)])), checkPin: async () => ({ error: [403, 'PIN', 'no'] }), transfer: async () => ({}),
      line: (value, max = 200) => String(value == null ? '' : value).trim().slice(0, max), text: (value, max = 1000) => String(value == null ? '' : value).slice(0, max),
      iso: value => value ? new Date(value).toISOString() : null, money: value => Number(value || 0).toFixed(2) },
  });
  return learn;
}

test('Learn certificate PDF is owner-only, revoked certificates fail closed, and output is private PDF', async () => {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql, params });
    assert.match(sql, /cert\.certificate_code=\$1 AND cert\.user_id=\$2/);
    return { rows: params[1] === 7 ? [{ certificate_code: 'CERT-OWNER-1', status: 'ACTIVE', revoked_at: null, issued_at: '2026-11-25T12:00:00Z',
      issued_by: 'HOWDI Learn', course_title: 'Synthetic course', learner_name: 'Synthetic Learner', public_username: 'learner' }] : [] };
  } };
  const learn = learnHarness(pool);
  const req = { method: 'GET', viewer: { id: 7 } }, url = new URL('https://howdi.test/api/v8/learn/certificates/CERT-OWNER-1/pdf');
  const res = response();
  assert.equal(await learn.handle(req, res, url), true);
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'application/pdf');
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.match(res.body.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);
  assert.deepEqual(calls[0].params, ['CERT-OWNER-1', 7]);

  const other = response();
  await learn.handle({ ...req, viewer: { id: 8 } }, other, url);
  assert.equal(other.status, 404);
  const signedOut = response();
  await learn.handle({ method: 'GET' }, signedOut, url);
  assert.equal(signedOut.status, 401);
});

test('Learn enrollment confirmation is account-bound and uses enrollment/access status without calling it a receipt', async () => {
  const queries = [];
  const pool = { query: async (sql, params) => {
    queries.push({ sql, params });
    if (sql.includes('FROM howdi_v8_refs2')) return { rows: [{ entity_key: 'course-uuid' }] };
    if (sql.includes('FROM user_course_enrollments e')) {
      assert.match(sql, /e\.user_id=\$1 AND e\.course_id=\$2 AND ent\.entitlement_status='ACTIVE'/);
      return { rows: params[0] === 7 ? [{ course_code: 'CRS-012345ABCDEF', course_title: 'Synthetic enrollment', status: 'IN_PROGRESS', enrolled_at: '2026-11-25T12:00:00Z',
        access_type: 'PURCHASE', learner_name: 'Synthetic Learner', public_username: 'learner', provider_name: 'HOWDI Learn' }] : [] };
    }
    throw new Error('Unexpected query');
  } };
  const learn = learnHarness(pool), url = new URL('https://howdi.test/api/v8/learn/courses/CRS-012345ABCDEF/enrollment-confirmation.pdf');
  const own = response(); await learn.handle({ method: 'GET', viewer: { id: 7 } }, own, url);
  assert.equal(own.status, 200); assert.match(own.body.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);
  assert.deepEqual(queries[1].params, [7, 'course-uuid']);
  const other = response(); await learn.handle({ method: 'GET', viewer: { id: 8 } }, other, url);
  assert.equal(other.status, 404);
});

test('Skill Passport PDF uses only signed-in owner records from active certificates and verified teacher evidence', async () => {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes('SELECT u.full_name,cp.public_username')) return { rows: params[0] === 12 ? [{ full_name: 'Synthetic Learner', public_username: 'learner' }] : [] };
    if (sql.includes('FROM user_learning_certificates cert')) { assert.match(sql, /cert\.status='ACTIVE' AND cert\.revoked_at IS NULL/); return { rows: [{ title: 'Verified synthetic course', issued_at: '2026-11-25T12:00:00Z', issued_by: 'HOWDI' }] }; }
    if (sql.includes('FROM learning_skill_passport_evidence')) { assert.match(sql, /e\.verification_status='VERIFIED' AND e\.verified_by IS NOT NULL/); return { rows: [{ course: 'Synthetic course', evidence_type: 'PROJECT', label: 'Project evidence', level: 'L1', n: 1, at: '2026-11-25T12:30:00Z' }] }; }
    if (sql.includes('FROM user_course_enrollments e')) { assert.match(sql, /ent\.entitlement_status='ACTIVE'/); return { rows: [{ title: 'Progress only', progress: 55, status: 'IN_PROGRESS' }] }; }
    throw new Error('Unexpected query');
  } };
  const learn = learnHarness(pool), res = response();
  await learn.handle({ method: 'GET', viewer: { id: 12 } }, res, new URL('https://howdi.test/api/v8/me/skills/verified/passport.pdf'));
  assert.equal(res.status, 200);
  assert.match(res.body.subarray(0, 8).toString('ascii'), /^%PDF-1\.3/);
  assert.ok(calls.every(call => call.params?.[0] === 12));
});
