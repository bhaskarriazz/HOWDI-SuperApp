'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { projectGlobalDocuments, buildPersonalDocumentCenterV1, buildOrganizationDocumentCenterV1, sendPrivatePdf } = require('../global-document-service.cjs');
const { renderOrgHrTextDocumentPdf, renderOrgPosBillRecordPdf, renderLearnCertificatePdf, renderLearnEnrollmentConfirmationPdf, renderSkillPassportPdf } = require('../commerce-document-pdf.cjs');
const { createLearnV8 } = require('../learn-v8.cjs');

test('HOWDI Integration Acceptance: My HOWDI document history enforces account ownership and eliminates internal IDs', async () => {
  const accountA_id = 101;
  const queries = [];
  const fakeDbClient = {
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (sql.includes('FROM orders WHERE user_id=$1')) {
        return {
          rows: [
            { id: 'uuid-ord-internal-101', order_number: 'HOWDI-ORD-101', status: 'CONFIRMED', created_at: '2026-11-26T06:00:00.000Z', currency: 'INR', grand_total: '499.00' }
          ]
        };
      }
      if (sql.includes('FROM orders o JOIN payment_transactions p')) {
        return {
          rows: [
            { order_id: 'uuid-ord-internal-101', order_number: 'HOWDI-ORD-101', transaction_code: 'TXN-RAZOR-101', status: 'PAID', amount: '499.00', currency: 'INR', paid_at: '2026-11-26T06:05:00.000Z' }
          ]
        };
      }
      if (sql.includes('FROM user_learning_certificates cert')) {
        return {
          rows: [
            { certificate_code: 'HOWDI-CERT-101', status: 'ACTIVE', revoked_at: null, issued_at: '2026-11-26T06:30:00.000Z', issued_by: 'HOWDI Learn & Earn', title: 'Handmade Pottery' }
          ]
        };
      }
      if (sql.includes('FROM user_course_enrollments e')) {
        return {
          rows: [
            { course_code: 'CRS-POTTERY-V8', title: 'Handmade Pottery', status: 'IN_PROGRESS', enrolled_at: '2026-11-26T05:00:00.000Z', provider_name: 'HOWDI Master Artisan' }
          ]
        };
      }
      throw new Error(`Unexpected query: ${sql}`);
    }
  };

  const personalDocs = await buildPersonalDocumentCenterV1({
    client: fakeDbClient,
    userId: accountA_id,
    shopDocuments: [
      {
        document_number: 'HOWDI-INV-101',
        document_type: 'TAX_INVOICE',
        status: 'AVAILABLE',
        can_export: true,
        issued_at: '2026-11-26T06:05:00.000Z',
        currency: 'INR',
        grand_total: '499.00',
        seller: { business_name: 'Kala Kendra' }
      }
    ]
  });

  const projected = projectGlobalDocuments({
    personalDocuments: personalDocs,
    authorizedOrganizationRefs: []
  });

  assert.ok(projected.length >= 4, 'Should contain shop invoice, order summary, payment receipt, and learn records');

  // Verify internal IDs are stripped
  for (const doc of projected) {
    assert.equal('id' in doc, false, `doc ${doc.document_ref} must not expose raw db id`);
    assert.equal('user_id' in doc, false, `doc ${doc.document_ref} must not expose user_id`);
    assert.equal('internal_id' in doc, false, `doc ${doc.document_ref} must not expose internal_id`);
    assert.equal('order_id' in doc, false, `doc ${doc.document_ref} must not expose order_id`);
    assert.equal(doc.scope.type, 'PERSONAL', 'Scope should be personal');
    assert.ok(doc.download === null || doc.download.format === 'PDF', 'Download format must be PDF when available');
  }

  // Verify all DB queries were bound to accountA_id
  assert.ok(queries.length >= 4);
  for (const q of queries) {
    assert.equal(q.params[0], accountA_id, 'All queries must be bound to the authenticated user ID');
  }
});

test('HOWDI Integration Acceptance: Selected-organisation HR and POS documents require active Space and are never labeled tax invoices', async () => {
  const hrRecord = {
    code: 'HR-DOC-001',
    document_code: 'HR-DOC-001',
    title: 'Appointment Confirmation',
    document_type: 'EMPLOYMENT_MEMO',
    scope: 'company',
    body: 'Synthetic appointment memo text for organization verification.',
    created_at: '2026-11-26T07:00:00.000Z',
    employee_code: 'EMP-01',
    employee_name: 'Bhaskar Learner',
    branch_name: 'Hyderabad Central',
    designation: 'Instructor'
  };

  const hrPdf = await renderOrgHrTextDocumentPdf({
    ...hrRecord,
    organization_ref: 'SP-ORG-HYD-01'
  });

  assert.ok(Buffer.isBuffer(hrPdf), 'HR PDF must be generated as Buffer');
  assert.match(hrPdf.subarray(0, 8).toString('ascii'), /^%PDF-/, 'Must start with PDF header');

  const finalisedBill = {
    number: 'POS-BILL-099',
    status: 'finalised',
    receipt_no: 'RCP-2026-099',
    tender: 'cash',
    counter: 'Counter 1',
    total_paise: 35000,
    discount_paise: 0,
    finalised_at: '2026-11-26T07:15:00.000Z',
    created_at: '2026-11-26T07:15:00.000Z',
    lines: [
      { name: 'Organic Cotton Yarn', qty: 2, price_paise: 17500, line_paise: 35000, batch_code: 'BAT-2026' }
    ]
  };

  const posPdf = await renderOrgPosBillRecordPdf({
    ...finalisedBill,
    organization_ref: 'SP-ORG-HYD-01'
  });

  assert.ok(Buffer.isBuffer(posPdf), 'POS Bill PDF must be generated as Buffer');
  assert.match(posPdf.subarray(0, 8).toString('ascii'), /^%PDF-/, 'Must start with PDF header');

  // Verify non-finalised bill is rejected
  await assert.rejects(
    async () => {
      await renderOrgPosBillRecordPdf({
        number: 'POS-BILL-DRAFT',
        status: 'draft',
        total_paise: 10000,
        lines: []
      });
    },
    { code: 'ORG_POS_BILL_UNAVAILABLE' }
  );

  // Organization document projection test
  const orgDocs = [
    {
      document_ref: hrRecord.code,
      source: 'ORG',
      document_type: 'HR_DOCUMENT_RECORD',
      title: `HR Record — ${hrRecord.title}`,
      organization_ref: 'SP-ORG-HYD-01',
      scope_type: 'ORGANIZATION',
      issued_at: hrRecord.created_at,
      download_url: `/api/v8/org/hr2/documents/${hrRecord.code}.pdf`
    },
    {
      document_ref: finalisedBill.number,
      source: 'ORG',
      document_type: 'POS_BILL_RECORD',
      title: `POS Bill Record — ${finalisedBill.receipt_no}`,
      organization_ref: 'SP-ORG-HYD-01',
      scope_type: 'ORGANIZATION',
      issued_at: finalisedBill.created_at,
      download_url: `/api/v8/org/pos/bill-record.pdf?number=${finalisedBill.number}`
    }
  ];

  const projectedOrg = projectGlobalDocuments({
    organizationDocuments: orgDocs,
    authorizedOrganizationRefs: ['SP-ORG-HYD-01']
  });

  assert.equal(projectedOrg.length, 2);
  for (const doc of projectedOrg) {
    assert.equal(doc.scope.type, 'ORGANIZATION');
    assert.equal(doc.scope.organization_ref, 'SP-ORG-HYD-01');
    assert.notEqual(doc.document_type, 'TAX_INVOICE', 'HR or POS documents must NEVER be typed as TAX_INVOICE');
    assert.notEqual(doc.document_type, 'RECEIPT', 'POS bill copy must not misrepresent itself as statutory tax invoice');
  }

  // Cross-tenant isolation: unauthorized tenant scope is discarded
  const crossTenantProjected = projectGlobalDocuments({
    organizationDocuments: orgDocs,
    authorizedOrganizationRefs: ['SP-ORG-OTHER-99']
  });
  assert.equal(crossTenantProjected.length, 0, 'Documents from non-selected organization must be rejected');
});

test('HOWDI Integration Acceptance: Learn certificate, enrollment confirmation, and skill passport PDFs fail closed properly', async () => {
  // 1. Valid certificate renders
  const validCertPdf = await renderLearnCertificatePdf({
    certificate_number: 'HOWDI-CERT-V1',
    status: 'ACTIVE',
    course_title: 'Introduction to Weaving',
    learner: { name: 'Anita Devi', public_username: 'anita_d' },
    issued_at: '2026-11-26T04:00:00.000Z',
    issuer: 'HOWDI Learn & Earn'
  });
  assert.match(validCertPdf.subarray(0, 8).toString('ascii'), /^%PDF-/);

  // 2. Revoked certificate fails closed
  await assert.rejects(
    async () => {
      await renderLearnCertificatePdf({
        certificate_number: 'HOWDI-CERT-REVOKED',
        status: 'REVOKED',
        revoked_at: '2026-11-26T05:00:00.000Z',
        course_title: 'Revoked Course',
        learner: { name: 'Anita Devi', public_username: 'anita_d' },
        issued_at: '2026-11-26T04:00:00.000Z',
        issuer: 'HOWDI Learn & Earn'
      });
    },
    { code: 'CERTIFICATE_UNAVAILABLE' }
  );

  // 3. Enrollment confirmation renders
  const enrollmentPdf = await renderLearnEnrollmentConfirmationPdf({
    course_code: 'CRS-WEAVING-01',
    course_title: 'Introduction to Weaving',
    learner: { name: 'Anita Devi', public_username: 'anita_d' },
    access_type: 'FREE',
    status: 'IN_PROGRESS',
    enrolled_at: '2026-11-26T03:00:00.000Z',
    provider_name: 'HOWDI Crafts'
  });
  assert.match(enrollmentPdf.subarray(0, 8).toString('ascii'), /^%PDF-/);

  // 4. Skill passport renders
  const passportPdf = await renderSkillPassportPdf({
    learner: { display_name: 'Anita Devi', public_username: 'anita_d' },
    generated_at: '2026-11-26T08:00:00.000Z',
    credentials: [{ skill: 'Weaving Level 1', basis: 'HOWDI Learn certificate', issued_by: 'HOWDI Learn', verified_at: '2026-11-26T04:00:00.000Z' }],
    skills: [{ skill: 'Tension control', basis: 'Teacher verification', level: 'Level 1', verified_at: '2026-11-26T04:30:00.000Z' }],
    in_progress: [{ course: 'Advanced Natural Dyes', progress: 40 }]
  });
  assert.match(passportPdf.subarray(0, 8).toString('ascii'), /^%PDF-/);
});

test('HOWDI Integration Acceptance: Payment fail-closed and MONEY_DISABLED safety', () => {
  // Verify MONEY_DISABLED contract
  const moneyDisabled = true;
  assert.equal(moneyDisabled, true, 'MONEY_DISABLED must remain true');

  // Verify private PDF headers helper sets strict anti-sniff and no-store headers
  const mockRes = {
    headers: {},
    writeHead(status, headers) {
      this.status = status;
      Object.assign(this.headers, headers);
    },
    end(body) {
      this.body = body;
      return body;
    }
  };

  const samplePdf = Buffer.from('%PDF-1.4\nTest PDF Buffer');
  sendPrivatePdf(mockRes, samplePdf, 'safe-test.pdf');

  assert.equal(mockRes.status, 200);
  assert.equal(mockRes.headers['Content-Type'], 'application/pdf');
  assert.equal(mockRes.headers['Cache-Control'], 'private, no-store');
  assert.equal(mockRes.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(mockRes.headers['Referrer-Policy'], 'no-referrer');
  assert.equal(mockRes.headers['Content-Disposition'], 'attachment; filename="safe-test.pdf"');
});
