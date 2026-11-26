'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const globalDocumentServiceV1 = require('../global-document-service.cjs');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
function between(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, 'Expected route or helper markers in server.js');
  return source.slice(first, last);
}

const helpers = [
  between('function sendJSON(', '// REQUEST BODY'),
  between('function printableTaxDocumentV153R(', '/* HOWDI V15.3S'),
].join('\n');
const route = between('const taxDocumentPdfV153R=pathname.match(', 'const printableDocumentV153R=pathname.match(');
const handler = new vm.Script(helpers + '\n(async () => {' + route + '})()');

const ownedOrder = '00000000-0000-4000-8000-000000009101';
const foreignOrder = '00000000-0000-4000-8000-000000009102';
const absentOrder = '00000000-0000-4000-8000-000000009199';
const invoiceRef = 'DOC-TEST-INV-A';
const eligibleInvoice = {
  id: 'synthetic-stored-row', order_id: ownedOrder, document_number: invoiceRef,
  document_type: 'TAX_INVOICE', status: 'ISSUED', currency: 'INR',
  download_available: true, seller_snapshot: {}, buyer_snapshot: {},
};
const pdfBytes = Buffer.from('%PDF-1.4\nsynthetic route fixture\n');

function noStore(value) {
  return /(^|,\s*)private(,|$)/i.test(value || '') && /(^|,\s*)no-store(,|$)/i.test(value || '');
}

async function requestPdf({
  orderId = ownedOrder, documentRef = invoiceRef, viewer = { id: 910001 }, documents = [eligibleInvoice],
} = {}) {
  const headers = {};
  let status;
  let body;
  let bytes;
  let releases = 0;
  const client = { release() { releases++; } };
  await handler.runInNewContext({
    pathname: `/api/orders/${orderId}/tax-documents/${documentRef}/pdf`,
    req: { method: 'GET' },
    res: {
      setHeader(key, value) { headers[String(key).toLowerCase()] = value; },
      writeHead(code, extra = {}) {
        status = code;
        for (const [key, value] of Object.entries(extra)) this.setHeader(key, value);
      },
      end(value) {
        if (Buffer.isBuffer(value)) bytes = Buffer.from(value);
        else if (typeof value === 'string') body = JSON.parse(value);
        else if (value != null) bytes = Buffer.from(value);
      },
    },
    requireCustomerSessionV152X: async () => viewer,
    pool: { async connect() { return client; } },
    customerTaxDocumentsV153Q: async (_client, requestedOrderId, userId) => {
      assert.equal(userId, viewer?.id);
      return requestedOrderId === ownedOrder ? documents : null;
    },
    renderCommerceTaxDocumentPdf: async () => pdfBytes,
    safePdfFilename: name => `${name}.pdf`,
    globalDocumentServiceV1,
  });
  return { status, body, bytes, headers, releases };
}

test('unauthenticated PDF refusal is private and non-cacheable', async () => {
  const response = await requestPdf({ viewer: null });
  assert.equal(response.status, 401);
  assert.deepEqual(response.body, { status: 'error', message: 'Customer session required' });
  assert.equal(noStore(response.headers['cache-control']), true);
  assert.equal(response.bytes, undefined);
  assert.equal(response.releases, 0);
});

test('owned ineligible invoice preserves 409 reason, returns no PDF bytes, and is private', async () => {
  const response = await requestPdf({ documents: [{
    ...eligibleInvoice, download_available: false, download_block_reason: 'SELLER_TAX_DETAILS_INCOMPLETE',
  }] });
  assert.equal(response.status, 409);
  assert.deepEqual(response.body, {
    status: 'error', code: 'SELLER_TAX_DETAILS_INCOMPLETE',
    message: 'Tax document is unavailable pending reconciliation',
  });
  assert.equal(noStore(response.headers['cache-control']), true);
  assert.equal(response.bytes, undefined);
  assert.equal(response.releases, 1);
});

test('foreign and absent orders remain indistinguishable private 404 responses', async () => {
  const [foreign, absent] = await Promise.all([
    requestPdf({ orderId: foreignOrder }), requestPdf({ orderId: absentOrder }),
  ]);
  for (const response of [foreign, absent]) {
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { status: 'error', message: 'Order not found' });
    assert.equal(noStore(response.headers['cache-control']), true);
    assert.equal(response.bytes, undefined);
    assert.equal(response.releases, 1);
  }
  assert.deepEqual(foreign.body, absent.body);
  assert.deepEqual(foreign.headers, absent.headers);
});

test('missing invoice reference remains a private 404 without PDF bytes', async () => {
  const response = await requestPdf({ documentRef: 'DOC-NOT-FOUND' });
  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { status: 'error', message: 'Document not found' });
  assert.equal(noStore(response.headers['cache-control']), true);
  assert.equal(response.bytes, undefined);
  assert.equal(response.releases, 1);
});

test('malformed invoice reference retains sanitized 500 response and private policy', async () => {
  const response = await requestPdf({ documentRef: 'bad%ZZ' });
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, {
    status: 'error', code: 'TAX_DOCUMENT_PDF_UNAVAILABLE', message: 'Unable to prepare document PDF',
  });
  assert.equal(noStore(response.headers['cache-control']), true);
  assert.equal(response.bytes, undefined);
  assert.equal(response.releases, 1);
});

test('eligible invoice PDF retains its existing security and content headers', async () => {
  const response = await requestPdf();
  assert.equal(response.status, 200);
  assert.equal(response.body, undefined);
  assert.deepEqual(response.bytes, pdfBytes);
  assert.equal(response.headers['content-type'], 'application/pdf');
  assert.equal(response.headers['content-disposition'], 'attachment; filename="DOC-TEST-INV-A.pdf"');
  assert.equal(response.headers['content-length'], String(pdfBytes.length));
  assert.equal(response.headers['cache-control'], 'private, no-store');
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['referrer-policy'], 'no-referrer');
  assert.equal(response.releases, 1);
});
