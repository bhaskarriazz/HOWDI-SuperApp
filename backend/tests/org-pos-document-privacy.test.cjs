'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrgV8 } = require('../org/org-routes-v8.cjs');

const contexts = {
  Owner: { code: 'ORG-ALPHA', tenantId: 31, userId: '701', can: cap => cap === 'pos.view' },
  Catalogue: { code: 'ORG-ALPHA', tenantId: 31, userId: '702', can: () => false },
  Cashier: { code: 'ORG-ALPHA', tenantId: 31, userId: '703', can: cap => cap === 'pos.sell' },
};
const bills = [
  { number: 'B101', tenantId: 31, cashier_id: '701' },
  { number: 'B102', tenantId: 31, cashier_id: '702' },
  { number: 'B103', tenantId: 31, cashier_id: '703' },
  { number: 'B104', tenantId: 32, cashier_id: '703' },
];
const absent = 'B999';
const errors = {
  forbidden: { status: 'error', code: 'NOT_ALLOWED', message: 'Your role cannot do this.' },
  missing: { status: 'error', code: 'NOT_FOUND', message: 'There is no bill with that number.' },
};

function makeServer(role, transactions) {
  const context = contexts[role];
  const db = { asTenant: async (ctx, work) => {
    assert.equal(ctx, context);
    const statements = [];
    transactions.push(statements);
    return work({ query: async (sql, params) => {
      statements.push(params);
      if (sql.includes('FROM howdi_org.howdi_org_pos_bills b')) {
        assert.match(sql, /JOIN howdi_org\.howdi_org_pos_shifts s ON s\.id = b\.shift_id/);
        assert.match(sql, /b\.tenant_id = \$1 AND b\.number = \$2/);
        const cashierOnly = /AND s\.user_id = \$3/.test(sql);
        assert.equal(cashierOnly, role === 'Cashier');
        assert.equal(params.length, cashierOnly ? 3 : 2);
        if (cashierOnly) assert.equal(params[2], ctx.userId);
        const rows = bills.filter(b => b.tenantId === params[0] && b.number === params[1]
          && (!cashierOnly || b.cashier_id === params[2]));
        return { rows: rows.map(b => ({
          ...b, id: 99, status: 'finalised', discount_paise: 0, total_paise: 12500,
          tender: 'cash', finalised_at: '2026-11-25T10:11:00Z',
        })) };
      }
      assert.match(sql, /FROM howdi_org\.howdi_org_pos_bill_lines/);
      assert.deepEqual(params, [31, 99]);
      return { rows: [{ sku: 'ITEM', name: 'Desk item', qty: 1, price_paise: 12500, line_paise: 12500 }] };
    } });
  } };
  return createOrgV8({
    db,
    pool: { query: async () => ({ rows: [] }) },
    ready: async () => ({ ok: true }),
    viewer: async () => ({ id: context.userId }),
    resolveSpace: async (_db, userId, space) => (
      userId === context.userId && space === context.code ? context : null
    ),
  });
}

async function readBill(server, endpoint, number) {
  const url = new URL(endpoint, 'https://howdi.test');
  url.searchParams.set('number', number);
  const req = { method: 'GET', headers: { 'x-howdi-space': 'ORG-ALPHA' } };
  const res = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); },
    end(body) { this.body = body; },
  };
  assert.equal(await server.handle(req, res, url), true);
  return { status: res.status, headers: res.headers, body: res.body };
}

function assertReadable(response, number, pdf) {
  assert.equal(response.status, 200);
  if (pdf) {
    assert.match(response.body.toString('ascii', 0, 8), /^%PDF-1\.3/);
    assert.equal(response.headers['Content-Type'], 'application/pdf');
    assert.equal(response.headers['Cache-Control'], 'private, no-store');
    assert.equal(response.headers['Content-Disposition'], 'attachment; filename="HOWDI-ORG-POS-' + number + '.pdf"');
  } else {
    const body = JSON.parse(response.body);
    assert.equal(body.bill.number, number);
    assert.equal('cashier_id' in body.bill, false);
  }
}

function assertDenied(response, status, body) {
  assert.equal(response.status, status);
  assert.deepEqual(JSON.parse(response.body), body);
  assert.equal(response.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal('Content-Disposition' in response.headers, false);
}

for (const endpoint of ['/api/v8/org/pos/bill', '/api/v8/org/pos/bill-record.pdf']) {
  const pdf = endpoint.endsWith('.pdf');
  const format = pdf ? 'POS document PDF' : 'POS bill JSON';

  test(format + ': Owner can read own and other tenant-local bills without discovering foreign tenant bills', async () => {
    const transactions = [];
    const server = makeServer('Owner', transactions);
    assertReadable(await readBill(server, endpoint, 'B101'), 'B101', pdf);
    assertReadable(await readBill(server, endpoint, 'B103'), 'B103', pdf);
    const notFound = await readBill(server, endpoint, absent);
    assertDenied(notFound, 404, errors.missing);
    assert.deepEqual(await readBill(server, endpoint, 'B104'), notFound);
    assert.deepEqual(transactions, [
      [[31, 'B101'], [31, 99]], [[31, 'B103'], [31, 99]], [[31, absent]], [[31, 'B104']],
    ]);
  });

  test(format + ': Catalogue receives the same denial for all references before any bill transaction', async () => {
    const transactions = [];
    const server = makeServer('Catalogue', transactions);
    const denied = await readBill(server, endpoint, absent);
    assertDenied(denied, 403, errors.forbidden);
    for (const number of ['B101', 'B102', 'B103', 'B104']) {
      assert.deepEqual(await readBill(server, endpoint, number), denied);
    }
    assert.deepEqual(transactions, []);
  });

  test(format + ': Cashier can read their own bill and cannot distinguish another cashier or tenant from absent', async () => {
    const transactions = [];
    const server = makeServer('Cashier', transactions);
    assertReadable(await readBill(server, endpoint, 'B103'), 'B103', pdf);
    const notFound = await readBill(server, endpoint, absent);
    assertDenied(notFound, 404, errors.missing);
    assert.deepEqual(await readBill(server, endpoint, 'B101'), notFound);
    assert.deepEqual(await readBill(server, endpoint, 'B104'), notFound);
    assert.deepEqual(transactions, [
      [[31, 'B103', '703'], [31, 99]], [[31, absent, '703']], [[31, 'B101', '703']], [[31, 'B104', '703']],
    ]);
  });
}
