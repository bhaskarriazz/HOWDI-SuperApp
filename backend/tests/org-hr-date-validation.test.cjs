'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { requestLeave } = require('../org/org-hr.cjs');

function fixture() {
  let scopes = 0;
  return {
    db: { async asTenant(_ctx, _fn) { scopes += 1; throw new Error('database scope reached'); } },
    scopes: () => scopes,
  };
}

const ctx = { userId: 42, tenantId: 7, can: (cap) => cap === 'self.work' };
const leave = (starts_on, ends_on = starts_on) => ({ kind: 'sick', starts_on, ends_on });

test('leave dates reject impossible Gregorian dates before opening a tenant database scope', async () => {
  for (const value of ['2025-02-29', '2026-02-31', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '2026-01-32', '0000-01-01', '2026-1-01', '2026-01-1']) {
    const f = fixture();
    await assert.rejects(requestLeave(f.db, ctx, leave(value)), (e) => e.http === 400 && e.code === 'INVALID_INPUT', value);
    assert.equal(f.scopes(), 0, `${value} must fail before tenant database access`);
  }
});

test('leave date validator accepts Gregorian leap days and ordinary month ends', async () => {
  for (const value of ['2024-02-29', '2000-02-29', '2026-04-30', '2026-12-31']) {
    const f = fixture();
    await assert.rejects(requestLeave(f.db, ctx, leave(value)), /database scope reached/, value);
    assert.equal(f.scopes(), 1, `${value} should pass calendar validation`);
  }
});

test('leave interval rejects reversed valid calendar dates before database access', async () => {
  const f = fixture();
  await assert.rejects(requestLeave(f.db, ctx, leave('2026-11-04', '2026-11-03')), (e) => e.http === 400 && e.code === 'INVALID_INPUT');
  assert.equal(f.scopes(), 0);
});
