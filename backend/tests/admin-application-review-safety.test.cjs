'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { checkReviewerIndependence, isLegacyApplicationReviewable } = require('../admin-application-review-safety.cjs');

test('linked applicant identities cannot decide their own application', async () => {
  const result = await checkReviewerIndependence(async () => ({ status: 'verified', userIds: ['910001'] }), { id: 'staff-1' }, 910001);
  assert.deepEqual(result, { ok: false, status: 403, code: 'REVIEWER_CONFLICT' });
});

test('independent reviewer is permitted only after identity resolution succeeds', async () => {
  const result = await checkReviewerIndependence(async () => ({ status: 'unverified', userIds: ['910002'] }), { id: 'staff-1' }, '910001');
  assert.deepEqual(result, { ok: true });
});

test('missing or failed reviewer identity fails closed without exposing lookup errors', async () => {
  const missing = await checkReviewerIndependence(null, { id: 'staff-1' }, '910001');
  assert.deepEqual(missing, { ok: false, status: 503, code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE' });
  const failed = await checkReviewerIndependence(async () => { throw new Error('private DB detail'); }, { id: 'staff-1' }, '910001');
  assert.deepEqual(failed, { ok: false, status: 503, code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE' });
});

test('legacy role review permits queue states only and rejects repeat/terminal decisions', () => {
  assert.equal(isLegacyApplicationReviewable('new'), true);
  assert.equal(isLegacyApplicationReviewable('in_review'), true);
  for (const terminal of ['approved', 'rejected', 'suspended', 'revoked', 'expired', 'unknown', '']) {
    assert.equal(isLegacyApplicationReviewable(terminal), false, terminal);
  }
});

test('Learn, Works and legacy Vendor/Worker review paths use the identity resolver before decisions', () => {
  const learn = fs.readFileSync(path.join(__dirname, '../learn-v8.cjs'), 'utf8');
  const works = fs.readFileSync(path.join(__dirname, '../works-v8-onboarding.cjs'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(learn, /checkReviewerIndependence\(getReviewerIdentity, req\.adminSession, a\.user_id\)/);
  assert.match(works, /checkReviewerIndependence\(getReviewerIdentity, req\.adminSession, a\.user_id\)/);
  assert.match(server, /checkReviewerIndependence\(\(session\)=>adminReviewerLinkInst\?adminReviewerLinkInst\.reviewerIdentity\(session\)/);
  assert.match(server, /teacherReviewerIndependence=await require\('\.\/admin-application-review-safety\.cjs'\)/);
  assert.match(server, /HOWDI-WA-\[0-9\]\{10\}/, 'legacy Worker decisions accept the existing public code');
  assert.match(server, /HOWDI-\[A-Z0-9-\]\{1,72\}/, 'legacy Vendor decisions accept the existing public code');
  assert.match(server, /'WORKER_APPLICATION_DECISION'/);
  assert.match(server, /'VENDOR_APPLICATION_DECISION'/);
  assert.match(server, /'TEACHER_APPLICATION_DECISION'/);
  assert.match(server, /WHERE application_code=\$1 FOR UPDATE/);
});
