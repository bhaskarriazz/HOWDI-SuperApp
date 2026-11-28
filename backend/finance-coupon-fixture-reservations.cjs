'use strict';

// Ephemeral acceptance model only. It is not imported by server.js and cannot
// reserve or redeem real coupons, orders, balances, or payment obligations.
const crypto = require('node:crypto');

class FixtureReservationError extends Error {
  constructor(code, status = 409) { super(code); this.name = 'FixtureReservationError'; this.code = code; this.status = status; }
}
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const requiredRef = (value, name) => {
  if (typeof value !== 'string' || !/^fixture:[a-z0-9:_-]{3,100}$/i.test(value)) throw new FixtureReservationError(`FIXTURE_${name}_REQUIRED`, 400);
};
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

function createFinanceCouponReservationFixture({ targetVerified = false, fixtureMode = false, moneyDisabled = false, runRef, couponRef, ownerRef, tenantRef, budgetPaise, totalLimit, perAccountLimit, perOrderLimit } = {}) {
  if (targetVerified !== true || fixtureMode !== true || moneyDisabled !== true) throw new FixtureReservationError('FIXTURE_RESERVATION_TARGET_BLOCKED', 503);
  for (const [value, name] of [[runRef,'RUN'],[couponRef,'COUPON'],[ownerRef,'ACCOUNT'],[tenantRef,'TENANT']]) requiredRef(value, name);
  for (const [value, name] of [[budgetPaise,'BUDGET'],[totalLimit,'TOTAL_LIMIT'],[perAccountLimit,'ACCOUNT_LIMIT'],[perOrderLimit,'ORDER_LIMIT']]) {
    if (!Number.isSafeInteger(value) || value < 1) throw new FixtureReservationError(`FIXTURE_${name}_INVALID`, 400);
  }
  const reservations = new Map();
  const keys = new Map();
  let reservedBudget = 0;

  function reserve(input) {
    if (!plain(input) || input.source !== 'SYNTHETIC_NON_MONETARY_FIXTURE') throw new FixtureReservationError('SYNTHETIC_FIXTURE_ONLY', 400);
    if (input.couponRef !== couponRef || input.ownerRef !== ownerRef || input.tenantRef !== tenantRef) throw new FixtureReservationError('FIXTURE_SCOPE_MISMATCH', 403);
    requiredRef(input.accountRef, 'ACCOUNT'); requiredRef(input.orderRef, 'ORDER');
    if (!Number.isSafeInteger(input.discountPaise) || input.discountPaise < 1 || typeof input.idempotencyKey !== 'string' || !/^[A-Za-z0-9:_-]{12,100}$/.test(input.idempotencyKey)) throw new FixtureReservationError('INVALID_FIXTURE_RESERVATION', 400);
    const fingerprint = digest({ runRef, couponRef, ownerRef, tenantRef, accountRef: input.accountRef, orderRef: input.orderRef, discountPaise: input.discountPaise });
    const key = `${input.accountRef}\0${input.idempotencyKey}`;
    const previous = keys.get(key);
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new FixtureReservationError('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
      return Object.freeze({ ...reservations.get(previous.reservationRef), replayed: true });
    }
    const active = [...reservations.values()].filter(row => row.state === 'FIXTURE_RESERVED' || row.state === 'FIXTURE_REDEEMED');
    if (active.length >= totalLimit) throw new FixtureReservationError('FIXTURE_REDEMPTION_LIMIT_REACHED');
    if (active.filter(row => row.accountRef === input.accountRef).length >= perAccountLimit) throw new FixtureReservationError('FIXTURE_ACCOUNT_LIMIT_REACHED');
    if (active.filter(row => row.orderRef === input.orderRef).length >= perOrderLimit) throw new FixtureReservationError('FIXTURE_ORDER_LIMIT_REACHED');
    if (reservedBudget + input.discountPaise > budgetPaise) throw new FixtureReservationError('FIXTURE_BUDGET_EXHAUSTED');
    const reservationRef = `fixture:reservation:${crypto.randomBytes(12).toString('hex')}`;
    const row = Object.freeze({ reservationRef, runRef, couponRef, accountRef: input.accountRef, tenantRef, orderRef: input.orderRef,
      reservedPaise: input.discountPaise, state: 'FIXTURE_RESERVED', payable: false, moneyOperation: false });
    reservations.set(reservationRef, row); keys.set(key, { fingerprint, reservationRef }); reservedBudget += input.discountPaise;
    return Object.freeze({ ...row, replayed: false });
  }

  function simulateRedeem({ reservationRef, accountRef, tenantRef: requestedTenant }) {
    const prior = reservations.get(reservationRef);
    if (!prior || prior.accountRef !== accountRef || requestedTenant !== tenantRef) throw new FixtureReservationError('FIXTURE_RESERVATION_NOT_FOUND', 404);
    if (prior.state === 'FIXTURE_REDEEMED') return Object.freeze({ ...prior, replayed: true, payable: false, moneyOperation: false });
    if (prior.state !== 'FIXTURE_RESERVED') throw new FixtureReservationError('FIXTURE_RESERVATION_NOT_REDEEMABLE');
    const next = Object.freeze({ ...prior, state: 'FIXTURE_REDEEMED', payable: false, moneyOperation: false });
    reservations.set(reservationRef, next);
    return Object.freeze({ ...next, replayed: false });
  }

  return Object.freeze({ reserve, simulateRedeem, inspect: () => Object.freeze({ count: reservations.size, reservedBudgetPaise: reservedBudget, state: 'FIXTURE_ONLY', payable: false, moneyOperation: false }) });
}

module.exports = { createFinanceCouponReservationFixture, FixtureReservationError };
