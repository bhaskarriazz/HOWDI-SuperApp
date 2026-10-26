"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const { legacyWorksBooking, legacyWorksJourney, legacyWorksLifecycle } = require('../admin-works-privacy.cjs');

const forbidden = /"(?:customer_user_id|customer_phone|customer_email|address|pincode|budget|amount|worker_id|user_id|phone|email|id|payment|review)"\s*:/i;

test('legacy Works booking projection exposes only operational non-financial fields', () => {
  const dto = legacyWorksBooking({
    id: '7001', work_order_id: '7001', customer_user_id: '11', customer_name: 'Customer Secret', customer_phone: '9876543210', customer_email: 'customer@example.test',
    preferred_worker_id: '22', worker_id: '22', address_line: '1 Private Road', pincode: '411001', budget: '5000', payment_amount: '5000', review: 'private review',
    work_code: 'HOWDI-WORK-7001', title: 'Tap repair', service_name: 'Plumbing', city: 'Pune', work_status: 'accepted',
  });
  assert.deepEqual(dto, {
    workCode: 'HOWDI-WORK-7001', title: 'Tap repair', serviceName: 'Plumbing', city: 'Pune', scheduleDate: '', scheduleTime: '', status: 'accepted', workStatus: 'accepted', pinVerified: false,
    timestamps: { acceptedAt: null, enRouteAt: null, arrivedAt: null, workStartedAt: null, completedAt: null, customerConfirmedAt: null },
    completion: { status: '' }, openCaseCount: 0, createdAt: null, updatedAt: null,
  });
  assert.doesNotMatch(JSON.stringify(dto), forbidden);
  assert.doesNotMatch(JSON.stringify(dto), /Customer Secret|9876543210|customer@example\.test|Private Road|5000/);
});

test('legacy Works journey and lifecycle projections omit identities, location and financial values', () => {
  const journey = legacyWorksJourney({ id: '3', worker_id: '22', customer_user_id: '11', work_code: 'HOWDI-WORK-7001', stage: 'arrived', pincode: '411001', last_latitude: 18.5, last_longitude: 73.8, eta_minutes: '8' });
  const lifecycle = legacyWorksLifecycle({ payment_event_count: 1, has_review: true, has_completion: true, case_count: 1 });
  assert.equal(journey.stage, 'arrived'); assert.equal(journey.etaMinutes, 8);
  assert.deepEqual(lifecycle, { paymentEventCount: 1, hasReview: true, hasCompletion: true, caseCount: 1 });
  assert.doesNotMatch(JSON.stringify({ journey, lifecycle }), forbidden);
  assert.doesNotMatch(JSON.stringify({ journey, lifecycle }), /411001|18\.5|73\.8|5000|9876543210|private/);
});
