'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listItems, stockInward, stockTransfer, stockAdjust } = require('../org/org-store.cjs');

function scopedDb({ branchStatus = 'active', onHand = 0 } = {}) {
  const calls = [];
  const db = { async asTenant(_ctx, fn) {
    return fn({ async query(sql, params = []) {
      const text = String(sql).trim(); calls.push({ text, params });
      if (text.includes('FROM howdi_org.howdi_org_items WHERE')) return { rows: [{ id: 10, sku: 'ITEM1', name: 'Item', unit: 'pcs', tracks_batches: false, status: 'active' }] };
      if (text.includes('FROM howdi_org.howdi_org_branches WHERE')) return { rows: [{ id: 20, code: params[1], status: branchStatus }] };
      if (text.includes('SELECT COALESCE(SUM(qty)')) return { rows: [{ n: onHand }] };
      if (text.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
      if (text.startsWith('INSERT INTO howdi_org.howdi_org_stock_movements')) return { rows: [] };
      throw new Error(`unexpected query: ${text}`);
    } });
  } };
  return { db, calls };
}

test('Store reads require stock.view before opening a tenant scope', async () => {
  let opened = false;
  const db = { async asTenant() { opened = true; } };
  await assert.rejects(listItems(db, { tenantId: 7, userId: 9, can: () => false }), (e) => e.http === 403 && e.code === 'NOT_ALLOWED');
  assert.equal(opened, false);
});

test('Store inward rejects a closed branch without appending a movement', async () => {
  const f = scopedDb({ branchStatus: 'closed' });
  const ctx = { tenantId: 7, userId: 9, can: (cap) => cap === 'stock.manage' };
  await assert.rejects(stockInward(f.db, ctx, { sku: 'ITEM1', branch: 'MAIN', qty: 2 }), (e) => e.http === 409 && e.code === 'BRANCH_CLOSED');
  assert.equal(f.calls.some((x) => x.text.startsWith('INSERT INTO howdi_org.howdi_org_stock_movements')), false);
});

test('Store adjustment cannot drive a tenant branch below zero', async () => {
  const f = scopedDb({ onHand: 0 });
  const ctx = { tenantId: 7, userId: 9, can: (cap) => cap === 'stock.manage' };
  await assert.rejects(stockAdjust(f.db, ctx, { sku: 'ITEM1', branch: 'MAIN', delta: -1, reason: 'correction' }), (e) => e.http === 409 && e.code === 'NOT_ENOUGH_STOCK');
  assert.equal(f.calls.some((x) => x.text.startsWith('INSERT INTO howdi_org.howdi_org_stock_movements')), false);
});

test('Store transfer rejects same-branch moves before database access', async () => {
  const f = scopedDb();
  const ctx = { tenantId: 7, userId: 9, can: (cap) => cap === 'stock.manage' };
  await assert.rejects(stockTransfer(f.db, ctx, { sku: 'ITEM1', from: 'MAIN', to: 'MAIN', qty: 1 }), (e) => e.http === 400 && e.code === 'INVALID_INPUT');
  assert.equal(f.calls.length, 0);
});
