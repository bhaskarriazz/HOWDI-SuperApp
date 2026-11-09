'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { addEmployee, listEmployees, requestLeave } = require('../org/org-hr.cjs');

test('HR cannot create an employee record for a suspended or ended member', async () => {
  const attempted = [];
  const db = { async asTenant(_ctx, fn) {
    return fn({ async query(sql) {
      attempted.push(String(sql));
      if (String(sql).includes('FROM howdi_org.howdi_org_memberships')) return { rows: [] };
      throw new Error('no write should be attempted');
    } });
  } };
  const ctx = { tenantId: 7, userId: 1, can: (cap) => cap === 'hr.manage' };
  for (const userId of ['1005', '1004']) {
    await assert.rejects(addEmployee(db, ctx, { userId, title: 'Operator' }), (e) => e.http === 422 && e.code === 'NOT_A_MEMBER');
  }
  assert.equal(attempted.filter((sql) => sql.includes('INSERT INTO')).length, 0);
});

test('suspended membership is denied by the tenant scope before HR leave reads or writes', async () => {
  let called = false;
  const db = { async asTenant() { called = true; throw Object.assign(new Error('membership suspended'), { http: 403, code: 'NOT_ALLOWED' }); } };
  const ctx = { tenantId: 7, userId: 1005, can: (cap) => cap === 'self.work' };
  await assert.rejects(requestLeave(db, ctx, { kind: 'sick', starts_on: '2026-11-10', ends_on: '2026-11-10' }), (e) => e.http === 403 && e.code === 'NOT_ALLOWED');
  assert.equal(called, true);
});

test('HR employee reads require hr.view before opening a tenant scope', async () => {
  let called = false;
  const db = { async asTenant() { called = true; throw new Error('unexpected scope'); } };
  const ctx = { tenantId: 7, userId: 9, can: () => false };
  await assert.rejects(listEmployees(db, ctx), (e) => e.http === 403 && e.code === 'NOT_ALLOWED');
  assert.equal(called, false);
});
