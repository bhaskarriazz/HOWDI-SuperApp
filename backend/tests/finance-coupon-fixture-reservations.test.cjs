'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFinanceCouponReservationFixture } = require('../finance-coupon-fixture-reservations.cjs');

const config = { targetVerified: true, fixtureMode: true, moneyDisabled: true, runRef: 'fixture:finctrl02:run1', couponRef: 'fixture:coupon:welcome', ownerRef: 'fixture:owner:howdi', tenantRef: 'fixture:tenant:platform', budgetPaise: 1000, totalLimit: 2, perAccountLimit: 1, perOrderLimit: 1 };
function reserveInput(overrides = {}) { return { source: 'SYNTHETIC_NON_MONETARY_FIXTURE', couponRef: config.couponRef, ownerRef: config.ownerRef, tenantRef: config.tenantRef, accountRef: 'fixture:account:a', orderRef: 'fixture:order:a1', discountPaise: 600, idempotencyKey: 'fixture-key-a-0001', ...overrides }; }

test('fixture reservation requires explicit verified disposable target and money-off state', () => {
  assert.throws(() => createFinanceCouponReservationFixture({ ...config, targetVerified: false }), /FIXTURE_RESERVATION_TARGET_BLOCKED/);
  assert.throws(() => createFinanceCouponReservationFixture({ ...config, fixtureMode: false }), /FIXTURE_RESERVATION_TARGET_BLOCKED/);
  assert.throws(() => createFinanceCouponReservationFixture({ ...config, moneyDisabled: false }), /FIXTURE_RESERVATION_TARGET_BLOCKED/);
});

test('non-monetary fixture reserves budget once and identical idempotent replay returns same record', () => {
  const engine = createFinanceCouponReservationFixture(config);
  const first = engine.reserve(reserveInput());
  const replay = engine.reserve(reserveInput());
  assert.equal(first.reservationRef, replay.reservationRef);
  assert.equal(replay.replayed, true);
  assert.equal(engine.inspect().count, 1);
  assert.equal(engine.inspect().reservedBudgetPaise, 600);
  assert.equal(first.payable, false);
  assert.equal(first.moneyOperation, false);
});

test('fixture rejects changed-key replay, cross-account/tenant scope, and reservation beyond budget or limits', () => {
  const engine = createFinanceCouponReservationFixture(config);
  engine.reserve(reserveInput());
  assert.throws(() => engine.reserve(reserveInput({ discountPaise: 500 })), /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
  assert.throws(() => engine.reserve(reserveInput({ accountRef: 'fixture:account:b' })), /FIXTURE_ORDER_LIMIT_REACHED/);
  assert.throws(() => engine.reserve(reserveInput({ accountRef: 'fixture:account:c', orderRef: 'fixture:order:c1', discountPaise: 500 })), /FIXTURE_BUDGET_EXHAUSTED/);
  assert.throws(() => engine.reserve(reserveInput({ tenantRef: 'fixture:tenant:other', accountRef: 'fixture:account:d', orderRef: 'fixture:order:d1' })), /FIXTURE_SCOPE_MISMATCH/);
  assert.equal(engine.inspect().count, 1);
});

test('fixture redemption is owner/tenant bound, one-way, and never indicates payment', () => {
  const engine = createFinanceCouponReservationFixture(config);
  const reservation = engine.reserve(reserveInput());
  assert.throws(() => engine.simulateRedeem({ reservationRef: reservation.reservationRef, accountRef: 'fixture:account:b', tenantRef: config.tenantRef }), /FIXTURE_RESERVATION_NOT_FOUND/);
  const redeemed = engine.simulateRedeem({ reservationRef: reservation.reservationRef, accountRef: reservation.accountRef, tenantRef: config.tenantRef });
  const replay = engine.simulateRedeem({ reservationRef: reservation.reservationRef, accountRef: reservation.accountRef, tenantRef: config.tenantRef });
  assert.equal(redeemed.state, 'FIXTURE_REDEEMED');
  assert.equal(redeemed.payable, false);
  assert.equal(redeemed.moneyOperation, false);
  assert.equal(replay.replayed, true);
});

test('concurrent fixture submissions respect one-per-order atomic limit', async () => {
  const engine = createFinanceCouponReservationFixture({ ...config, totalLimit: 10, perAccountLimit: 10, perOrderLimit: 1, budgetPaise: 10000 });
  const attempts = await Promise.all(Array.from({ length: 8 }, (_, n) => Promise.resolve().then(() => {
    try { return engine.reserve(reserveInput({ accountRef: `fixture:account:${n}`, orderRef: 'fixture:order:shared', idempotencyKey: `fixture-key-${String(n).padStart(4, '0')}`, discountPaise: 100 })); }
    catch (error) { return error.code; }
  })));
  assert.equal(attempts.filter(value => typeof value === 'object' && value.state === 'FIXTURE_RESERVED').length, 1);
  assert.equal(engine.inspect().count, 1);
  assert.equal(engine.inspect().reservedBudgetPaise, 100);
});
