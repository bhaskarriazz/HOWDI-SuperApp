'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const policy = require('../commerce-document-policy.cjs');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
function between(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, 'Expected route or helper markers in server.js');
  return source.slice(first, last);
}
const helpers = [
  between('function sendJSON(', '// REQUEST BODY'),
  between('function safeTaxDocumentV153Q(', 'async function issueCreditNoteV153Q('),
  between('function printableTaxDocumentV153R(', '/* HOWDI V15.3S'),
].join('\n');
const route = between('const taxDocumentsV153Q=pathname.match(', 'const taxDocumentPdfV153R=pathname.match(');
const handler = new vm.Script(helpers + '\n(async () => {' + route + '})()');

const own = '00000000-0000-4000-8000-000000009101';
const foreign = '00000000-0000-4000-8000-000000009102';
const absent = '00000000-0000-4000-8000-000000009199';
const seller = {
  business_name: 'SYNTHETIC TEST SELLER A - NOT FOR TAX',
  gstin: 'TESTGSTIN000001',
  address: '1 Synthetic Lane',
  state: 'Telangana',
};
const invoice = {
  id: 'synthetic-stored-row', order_id: own, document_number: 'DOC-TEST-INV-A',
  document_type: 'TAX_INVOICE', status: 'ISSUED', currency: 'INR', seller_snapshot: seller,
};
const confirmed = { confirmation_state: 'CONFIRMED_PAID', payment_status: 'PAID', coupon_discount_total: 0, shipping_total: 0 };
const missingRelation = Error('relation "private_schema.internal_source" does not exist');
missingRelation.code = '42P01';

async function list({
  viewer = { id: 910001 }, orderId = own, docs = [invoice], order = confirmed,
  liveSeller = seller, failSource, connectionError,
} = {}) {
  const calls = [];
  const headers = {};
  let releaseCount = 0;
  let connectionCount = 0;
  let status;
  let body;
  const client = {
    async query(sql, params) {
      const type = sql.includes('vendor_profiles') ? 'live-seller'
        : sql.includes('commerce_tax_document_lines') ? 'lines'
        : sql.includes('FROM commerce_tax_documents') ? 'documents'
        : sql.includes('confirmation_state') ? 'issuance-order'
        : 'ownership';
      calls.push({ type, sql, params: Array.from(params) });
      if (type === failSource) throw missingRelation;
      switch (type) {
        case 'ownership':
        case 'issuance-order': {
          const owner = params[0] === own ? 910001 : params[0] === foreign ? 910002 : null;
          return { rows: owner !== null && params[1] === owner ? [order] : [] };
        }
        case 'documents': return { rows: docs };
        case 'live-seller': return { rows: [liveSeller] };
        case 'lines': return { rows: [] };
      }
    },
    release() { releaseCount++; },
  };
  await handler.runInNewContext({
    ...policy,
    pathname: '/api/orders/' + orderId + '/tax-documents',
    req: { method: 'GET' },
    res: {
      setHeader(key, value) { headers[key.toLowerCase()] = value; },
      writeHead(code, extra) {
        status = code;
        for (const [key, value] of Object.entries(extra)) this.setHeader(key, value);
      },
      end(json) { body = JSON.parse(json); },
    },
    requireCustomerSessionV152X: async () => viewer,
    pool: {
      async connect() {
        connectionCount++;
        if (connectionError) throw connectionError;
        return client;
      },
    },
  });
  assert.equal(headers['cache-control'], 'private, no-store');
  assert.equal(headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(releaseCount, viewer && !connectionError ? 1 : 0);
  return { status, body, headers, calls, connectionCount };
}

test('signed-out caller cannot open a document database connection', async () => {
  const response = await list({ viewer: null });
  assert.equal(response.status, 401);
  assert.equal(response.connectionCount, 0);
  assert.deepEqual(response.calls, []);
});

test('owned issued snapshot is listed even if the live seller relation is unavailable', async () => {
  const response = await list({ failSource: 'live-seller' });
  assert.equal(response.status, 200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.invoice_block_reason, null);
  const [doc] = response.body.documents;
  assert.equal(doc.document_number, invoice.document_number);
  assert.equal(doc.download_available, true);
  assert.equal(doc.print_ready, true);
  assert.equal(doc.pdf_available, true);
  assert.equal(Object.hasOwn(doc, 'id'), false);
  assert.equal(Object.hasOwn(doc, 'order_id'), false);
  assert.deepEqual(response.calls.map(x => x.type), ['ownership', 'documents', 'lines']);
  assert.deepEqual(response.calls[0].params, [own, 910001]);
  assert.match(response.calls[0].sql, /WHERE id=\$1 AND user_id=\$2/);
  assert.deepEqual(response.calls[1].params, [own]);
  assert.deepEqual(response.calls[2].params, [invoice.id]);
});

test('foreign and absent orders have identical private 404 responses and no document lookups', async () => {
  const results = await Promise.all([foreign, absent].map(orderId => list({ orderId })));
  for (const [i, response] of results.entries()) {
    assert.equal(response.status, 404);
    assert.deepEqual(response.calls.map(x => x.type), ['ownership']);
    assert.deepEqual(response.calls[0].params, [[foreign, absent][i], 910001]);
  }
  assert.deepEqual(results[0].body, results[1].body);
  assert.deepEqual(results[0].headers, results[1].headers);
});

test('stored invoice with an incomplete seller stays listed but ineligible for print and PDF', async () => {
  const response = await list({
    docs: [{ ...invoice, seller_snapshot: { ...seller, gstin: undefined } }],
    failSource: 'live-seller',
  });
  assert.equal(response.status, 200);
  const [doc] = response.body.documents;
  assert.equal(doc.download_available, false);
  assert.equal(doc.download_block_reason, 'SELLER_TAX_DETAILS_INCOMPLETE');
  assert.equal(doc.print_ready, false);
  assert.equal(doc.pdf_available, false);
  assert.deepEqual(response.calls.map(x => x.type), ['ownership', 'documents', 'lines']);
});

test('owned empty confirmed order still checks existing seller issuance policy', async () => {
  const response = await list({ docs: [], liveSeller: { ...seller, gstin: '' } });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.documents, []);
  assert.equal(response.body.invoice_block_reason, 'SELLER_TAX_DETAILS_INCOMPLETE');
  assert.deepEqual(response.calls.map(x => x.type), ['ownership', 'documents', 'issuance-order', 'live-seller']);
  assert.deepEqual(response.calls[2].params, [own, 910001]);
  assert.deepEqual(response.calls[3].params, [own]);
});

test('owned empty unconfirmed order remains ineligible without consulting live seller data', async () => {
  const response = await list({ docs: [], order: { ...confirmed, confirmation_state: 'PENDING', payment_status: 'PENDING' } });
  assert.equal(response.status, 200);
  assert.equal(response.body.invoice_block_reason, 'ORDER_NOT_CONFIRMED');
  assert.deepEqual(response.calls.map(x => x.type), ['ownership', 'documents', 'issuance-order']);
});

test('unavailable required document or issuance source returns a private, sanitized 503', async () => {
  const document = await list({ failSource: 'documents' });
  const issuance = await list({ docs: [], failSource: 'live-seller' });
  assert.deepEqual(document.calls.map(x => x.type), ['ownership', 'documents']);
  assert.deepEqual(issuance.calls.map(x => x.type), ['ownership', 'documents', 'issuance-order', 'live-seller']);
  for (const response of [document, issuance]) {
    assert.equal(response.status, 503);
    assert.deepEqual(response.body, {
      status: 'error', code: 'DOCUMENT_SOURCE_UNAVAILABLE', message: 'Tax document records are temporarily unavailable',
    });
  }
});

test('failed connection is sanitized and stays private', async () => {
  const response = await list({ connectionError: Error('private connection details') });
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { status: 'error', message: 'Unable to load tax documents' });
  assert.deepEqual(response.calls, []);
});
