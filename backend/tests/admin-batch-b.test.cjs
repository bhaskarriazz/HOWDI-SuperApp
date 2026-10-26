'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminBatchB } = require('../admin-batch-b.cjs');

function response() { return { status: null, body: null, headersSent: false }; }
const sendJSON = (res, status, body) => { res.status = status; res.body = body; };
const staff = { auth_method: 'staff', id: 'a1b2c3d4-0000-4000-8000-000000000001', username: 'staff-1' };

test('Shop moderation requires an individual staff identity', async () => {
  let connected = false;
  const api = createAdminBatchB({ pool: { connect: async () => { connected = true; } }, sendJSON, getBody: async () => ({ status: 'APPROVED' }) });
  const res = response();
  await api.handle({ method: 'POST', url: '/api/admin/batch-b/shop/products/12/moderation', adminSession: { auth_method: 'shared' } }, res,
    new URL('http://local/api/admin/batch-b/shop/products/12/moderation'));
  assert.equal(res.status, 403); assert.equal(res.body.code, 'STAFF_IDENTITY_REQUIRED'); assert.equal(connected, false);
});

test('Shop product and support reads use privacy-limited projections', async () => {
  const queries = [];
  const pool = { query: async (sql) => { queries.push(sql); return { rows: [{ product_code: '12', name: 'Item', store_name: 'Store', category: 'Craft', catalogue_status: 'draft', moderation_status: null, reason: null, submitted_at: null }] }; } };
  const api = createAdminBatchB({ pool, sendJSON, getBody: async () => ({}) });
  const products = response();
  await api.handle({ method: 'GET', url: '/api/admin/batch-b/shop/products', adminSession: staff }, products, new URL('http://local/api/admin/batch-b/shop/products'));
  assert.equal(products.status, 200); assert.deepEqual(Object.keys(products.body.products[0]).sort(), ['catalogue_status', 'category', 'moderation_status', 'name', 'product_code', 'store_name', 'reason', 'submitted_at'].sort());
  assert.doesNotMatch(queries[0], /identity_uuid|user_id|email|phone|price|amount/i);
  const support = response();
  await api.handle({ method: 'GET', url: '/api/admin/batch-b/shop/support', adminSession: staff }, support, new URL('http://local/api/admin/batch-b/shop/support'));
  assert.equal(support.status, 200); assert.doesNotMatch(queries[1], /user_id|internal_notes/i);
  const orders = response();
  await api.handle({ method: 'GET', url: '/api/admin/batch-b/shop/orders', adminSession: staff }, orders, new URL('http://local/api/admin/batch-b/shop/orders'));
  assert.equal(orders.status, 200); assert.doesNotMatch(queries[2], /user_id|email|phone|address|amount|total|price|payment/i);
});

test('Work application list requires staff identity and returns a limited projection', async () => {
  let query;
  const api = createAdminBatchB({ pool: { query: async (sql) => { query = sql; return { rows: [{ id: '7', applicationCode: 'HOWDI-WA-7', fullName: 'Worker', claimedSkill: 'Repair', city: 'Pune', state: 'MH', experienceYears: 4, status: 'new', createdAt: '2026-01-01' }] }; } }, sendJSON, getBody: async () => ({}) });
  const shared = response();
  await api.handle({ method: 'GET', url: '/api/admin/batch-b/work/applications', adminSession: { auth_method: 'shared' } }, shared, new URL('http://local/api/admin/batch-b/work/applications'));
  assert.equal(shared.status, 403);
  const res = response();
  await api.handle({ method: 'GET', url: '/api/admin/batch-b/work/applications', adminSession: staff }, res, new URL('http://local/api/admin/batch-b/work/applications'));
  assert.equal(res.status, 200); assert.equal(res.body.applications[0].applicationCode, 'HOWDI-WA-7');
  assert.doesNotMatch(query, /phone|email|address|kyc|user_id|identity_uuid/i);
});

test('Work job oversight hides customer, location-detail and money fields', async () => {
  let query;
  const api = createAdminBatchB({ pool: { query: async (sql) => { query = sql; return { rows: [{ workCode: 'WK-1', title: 'Repair', serviceName: 'Plumbing', city: 'Pune', status: 'open', priority: 'normal', scheduleDate: null, createdAt: '2026-01-01' }] }; } }, sendJSON, getBody: async () => ({}) });
  const res = response();
  await api.handle({ method: 'GET', url: '/api/admin/batch-b/work/jobs', adminSession: staff }, res, new URL('http://local/api/admin/batch-b/work/jobs'));
  assert.equal(res.status, 200); assert.equal(res.body.jobs[0].workCode, 'WK-1');
  assert.doesNotMatch(query, /customer|phone|email|address|pincode|budget|amount|worker_id/i);
});

test('moderation rejects unsupported state before opening a database transaction', async () => {
  let connected = false;
  const api = createAdminBatchB({ pool: { connect: async () => { connected = true; } }, sendJSON, getBody: async () => ({ status: 'PENDING' }) });
  const res = response();
  await api.handle({ method: 'POST', url: '/api/admin/batch-b/shop/products/12/moderation', adminSession: staff }, res,
    new URL('http://local/api/admin/batch-b/shop/products/12/moderation'));
  assert.equal(res.status, 400); assert.equal(res.body.code, 'INVALID_STATUS'); assert.equal(connected, false);
});

test('moderation history and audit commit atomically', async () => {
  const statements = [];
  const client = { query: async (sql) => { statements.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
    if (sql.includes('SELECT u.identity_uuid')) return { rows: [{ identity_uuid: 'bbbbbbbb-0000-4000-8000-000000000001' }] };
    return { rows: [], rowCount: 1 };
  }, release() {} };
  const api = createAdminBatchB({ pool: { connect: async () => client }, sendJSON, getBody: async () => ({ status: 'APPROVED' }) });
  const res = response();
  await api.handle({ method: 'POST', url: '/api/admin/batch-b/shop/products/12/moderation', adminSession: staff, socket: {} }, res,
    new URL('http://local/api/admin/batch-b/shop/products/12/moderation'));
  assert.equal(res.status, 200); assert.equal(res.body.moderation.status, 'APPROVED');
  assert.match(statements[0], /^BEGIN$/); assert.ok(statements.some((s) => s.includes('INSERT INTO howdi_shop_product_moderation_v162c')));
  assert.ok(statements.some((s) => s.includes('INSERT INTO howdi_admin_security_audit'))); assert.equal(statements.at(-1), 'COMMIT');
});

test('failed mandatory audit rolls back the moderation write', async () => {
  const statements = [];
  const client = { query: async (sql) => { statements.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
    if (sql.includes('SELECT u.identity_uuid')) return { rows: [{ identity_uuid: 'bbbbbbbb-0000-4000-8000-000000000001' }] };
    if (sql.includes('INSERT INTO howdi_admin_security_audit')) throw new Error('audit unavailable');
    return { rows: [], rowCount: 1 };
  }, release() {} };
  const api = createAdminBatchB({ pool: { connect: async () => client }, sendJSON, getBody: async () => ({ status: 'APPROVED' }) });
  const res = response();
  await api.handle({ method: 'POST', url: '/api/admin/batch-b/shop/products/12/moderation', adminSession: staff, socket: {} }, res,
    new URL('http://local/api/admin/batch-b/shop/products/12/moderation'));
  assert.equal(res.status, 500); assert.ok(statements.some((s) => s === 'ROLLBACK')); assert.notEqual(statements.at(-1), 'COMMIT');
});
