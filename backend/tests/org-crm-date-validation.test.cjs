'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { logActivity, scheduleFollowup } = require('../org/org-crm.cjs');

function fixture() {
  let scopes = 0;
  return {
    db: { async asTenant(_ctx, _fn) { scopes += 1; throw new Error('database scope reached'); } },
    scopes: () => scopes,
  };
}

const ctx = { userId: 42, tenantId: 7, can: (cap) => cap === 'crm.manage' };

test('CRM activity rejects impossible Gregorian dates before opening a tenant database scope', async () => {
  for (const on of ['2025-02-29', '2026-02-31', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '0000-01-01', '2026-1-01']) {
    const f = fixture();
    await assert.rejects(logActivity(f.db, ctx, { number: 'L1', kind: 'note', summary: 'A customer call', on }),
      (e) => e.http === 400 && e.code === 'INVALID_INPUT', on);
    assert.equal(f.scopes(), 0, `${on} must fail before tenant database access`);
  }
});

test('CRM follow-up rejects impossible due dates before opening a tenant database scope', async () => {
  for (const due_on of ['2025-02-29', '2026-02-31', '2026-04-31', '2026-13-01', '0000-01-01']) {
    const f = fixture();
    await assert.rejects(scheduleFollowup(f.db, ctx, { number: 'L1', due_on, kind: 'call' }),
      (e) => e.http === 400 && e.code === 'INVALID_INPUT', due_on);
    assert.equal(f.scopes(), 0, `${due_on} must fail before tenant database access`);
  }
});

test('CRM accepts valid leap dates and ordinary month ends at the validation boundary', async () => {
  for (const [date, invoke] of [
    ['2000-02-29', (db) => logActivity(db, ctx, { number: 'L1', kind: 'note', summary: 'A customer call', on: '2000-02-29' })],
    ['2096-02-29', (db) => scheduleFollowup(db, ctx, { number: 'L1', due_on: '2096-02-29', kind: 'call' })],
    ['2096-04-30', (db) => scheduleFollowup(db, ctx, { number: 'L1', due_on: '2096-04-30', kind: 'call' })],
  ]) {
    const f = fixture();
    await assert.rejects(invoke(f.db), /database scope reached/, date);
    assert.equal(f.scopes(), 1, `${date} should pass calendar validation`);
  }
});
