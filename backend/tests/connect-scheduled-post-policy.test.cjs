'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeScheduleCommand, checkNewScheduleTime, checkScheduledRelease } = require('../connect-scheduled-post-policy.cjs');

const request = {
  action: 'schedule',
  postRef: 'PST-TESTPOST1234',
  body: { expected_revision: 3, scheduled_for: '2026-12-01T10:30:00+05:30' },
  idempotencyKey: 'synthetic-operation-v1',
  now: new Date('2026-11-25T09:00:00Z'),
};
const changeDate = (value) => normalizeScheduleCommand({ ...request, body: { ...request.body, scheduled_for: value } });

test('requires a version and stable key, and accepts only an explicit valid instant', () => {
  assert.equal(normalizeScheduleCommand(request).value.scheduled_for, '2026-12-01T05:00:00.000Z');
  for (const time of ['2026-12-01T10:30:00', '2026-02-30T10:30:00Z', '2026-12-01T24:00:00Z',
    '2026-12-01T10:30:00+14:30', '2026-12-01T10:30:00-00:00']) {
    assert.equal(changeDate(time).code, 'INVALID_SCHEDULE_TIME', time);
  }
  assert.equal(normalizeScheduleCommand({ ...request, idempotencyKey: undefined }).status, 428);
  assert.equal(normalizeScheduleCommand({ ...request, idempotencyKey: ['duplicate', 'headers'] }).status, 400);
  assert.equal(normalizeScheduleCommand({ ...request, body: { ...request.body, expected_revision: '3' } }).status, 400);
  assert.equal(normalizeScheduleCommand({ ...request, body: { ...request.body, author_id: 9 } }).status, 400);
  assert.equal(normalizeScheduleCommand({ ...request, postRef: '9' }).status, 404);
});

test('new writes require a future instant while a replay can still be normalized after it is due', () => {
  const command = normalizeScheduleCommand(request);
  assert.equal(checkNewScheduleTime(command.value, request.now).ok, true);
  assert.equal(checkNewScheduleTime(command.value, new Date('2026-12-01T05:00:00Z')).code, 'INVALID_SCHEDULE_TIME');
  assert.equal(checkNewScheduleTime(command.value, null).code, 'SCHEDULE_CLOCK_UNAVAILABLE');
  assert.equal(normalizeScheduleCommand({ ...request, now: new Date('2026-12-02') }).payload_sha256, command.payload_sha256);
});

test('fingerprints normalize equal timestamp offsets and bind action, target and revision', () => {
  const expected = normalizeScheduleCommand(request).payload_sha256;
  assert.equal(changeDate('2026-12-01T05:00:00Z').payload_sha256, expected);
  assert.notEqual(changeDate('2026-12-01T06:00:00Z').payload_sha256, expected);
  assert.notEqual(normalizeScheduleCommand({ ...request, postRef: 'PST-TESTPOST1235' }).payload_sha256, expected);
  assert.notEqual(normalizeScheduleCommand({ ...request, action: 'reschedule' }).payload_sha256, expected);
  assert.notEqual(normalizeScheduleCommand({ ...request, body: { ...request.body, expected_revision: 4 } }).payload_sha256, expected);
  assert.equal(normalizeScheduleCommand({ ...request, action: 'cancel', body: { expected_revision: 3 } }).value.scheduled_for, null);
  assert.equal(normalizeScheduleCommand({ ...request, action: 'cancel' }).status, 400);
});

const release = {
  now: new Date('2026-12-01T05:10:00Z'),
  post: { public_key: request.postRef, revision: 3, post_type: 'POST', post_status: 'SCHEDULED', publication_committed: false,
    is_plain_text_post: true, scheduled_for: new Date('2026-12-01T05:00:00Z'), audience_scope: 'FOLLOWERS', owner_account_id: '7' },
  author: { account_id: '7', account_status: 'ACTIVE', is_active: true, current_publish_authority: true },
  eligibility: { post_ref: request.postRef, revision: 3, moderation_status: 'APPROVED', audience_allowed: true, safety_allowed: true },
};

test('a due, still-pending post conservatively requires its own active author and supported type', () => {
  assert.deepEqual(checkScheduledRelease(release), { eligible: true });
  assert.equal(checkScheduledRelease({ ...release, now: new Date('2026-12-01T04:00:00Z') }).code, 'NOT_DUE');
  for (const denied of [{ post_status: 'DRAFT' }, { post_status: 'PUBLISHED' }, { publication_committed: undefined }]) {
    assert.equal(checkScheduledRelease({ ...release, post: { ...release.post, ...denied } }).code, 'NOT_PENDING_PUBLICATION');
  }
  for (const denied of [{ post_type: 'ARTICLE' }, { post_type: 'STORY' }, { is_plain_text_post: false }, { audience_scope: 'UNKNOWN' }]) {
    assert.equal(checkScheduledRelease({ ...release, post: { ...release.post, ...denied } }).code, 'UNSUPPORTED_POST_SCOPE');
  }
  for (const denied of [{ account_id: '8' }, { account_status: 'SUSPENDED' }, { is_active: false }, { current_publish_authority: undefined }]) {
    assert.equal(checkScheduledRelease({ ...release, author: { ...release.author, ...denied } }).code, 'AUTHOR_UNAVAILABLE');
  }
  assert.equal(checkScheduledRelease({ ...release, post: { ...release.post, owner_account_id: undefined },
    author: { ...release.author, account_id: undefined } }).code, 'AUTHOR_UNAVAILABLE');
});

test('re-evaluation after a content edit or policy change requires fresh revision-bound approval', () => {
  assert.equal(checkScheduledRelease({ ...release, eligibility: undefined }).code, 'PUBLICATION_ELIGIBILITY_UNVERIFIED');
  for (const denied of [{ revision: 2 }, { post_ref: 'PST-TESTPOST1235' }, { moderation_status: 'REVOKED' },
    { audience_allowed: false }, { safety_allowed: undefined }]) {
    assert.equal(checkScheduledRelease({ ...release, eligibility: { ...release.eligibility, ...denied } }).code, 'PUBLICATION_ELIGIBILITY_UNVERIFIED');
  }
});
