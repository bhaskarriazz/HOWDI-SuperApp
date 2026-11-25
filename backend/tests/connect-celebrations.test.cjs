'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeOccasion, eligibleOccurrence, projectOwnedOccasion, projectSharedOccasion,
  evaluateWish, quietHoursPermitDelivery, reminderOccurrence,
} = require('../connect-celebrations.cjs');

const now = new Date('2026-11-24T20:00:00Z');
const owner = { accountId: '7', active: true, socialSharingEligible: true, publicHandle: 'sample.creator' };
const viewer = { accountId: '11', active: true, socialSharingEligible: true, wishRateAllowed: true };
const birthday = { type: 'birthday', month: 11, day: 25, time_zone: 'Asia/Kolkata' };
const occasion = {
  ...normalizeOccasion({ ...birthday, audience: 'followers', share_consent: true,
    wishes_enabled: true, reminders_enabled: true }).value,
  owner_user_id: '7', public_ref: 'oc_sample_occasion_i3msf1', deleted_at: null, sharing_state: 'approved',
};
const pair = {
  blocked: false, muted: false, hiddenByPrivateProfile: false, viewerFollowsOwner: true,
  ownerFollowsViewer: false, viewerInOwnerCloseFriends: false, ownerAllowsContact: true, wishContactEligible: true,
};
const context = { viewer, owner, occasion, pair, now };

test('defaults to private with wishes and reminders off; sharing requires explicit consent', () => {
  const result = normalizeOccasion(birthday);
  assert.equal(result.ok, true);
  assert.equal(result.value.audience, 'only_me');
  assert.equal(result.value.share_consent, false);
  assert.equal(result.value.wishes_enabled, false);
  assert.equal(result.value.reminders_enabled, false);
  assert.equal(normalizeOccasion({ ...birthday, audience: 'public' }).code, 'OCCASION_SHARE_CONSENT_REQUIRED');
  assert.equal(normalizeOccasion({ ...birthday, audience: 'all' }).code, 'INVALID_OCCASION_AUDIENCE');
  assert.equal(normalizeOccasion({ ...birthday, wishes_enabled: true }).code, 'OCCASION_WISHES_REQUIRE_SHARED_AUDIENCE');
  assert.equal(normalizeOccasion({ ...birthday, owner_user_id: '7' }).code, 'INVALID_OCCASION');
});

test('rejects invalid dates, zones and birth years and resolves an annual occasion on the owner local date', () => {
  assert.equal(normalizeOccasion({ ...birthday, year: 1990 }).code, 'INVALID_OCCASION_DATE');
  assert.equal(normalizeOccasion({ ...birthday, recurrence: 'once', year: 1990 }).code, 'INVALID_OCCASION_DATE');
  assert.equal(normalizeOccasion({ ...birthday, month: 2, day: 30 }).code, 'INVALID_OCCASION_DATE');
  assert.equal(normalizeOccasion({ ...birthday, time_zone: '+05:30' }).code, 'INVALID_OCCASION_TIME_ZONE');
  assert.equal(normalizeOccasion({ ...birthday, time_zone: 'Etc/Imaginary' }).code, 'INVALID_OCCASION_TIME_ZONE');
  assert.equal(eligibleOccurrence(occasion, now), '2026-11-25');
  assert.equal(eligibleOccurrence({ ...occasion, time_zone: 'America/New_York' }, now), null);
  const leapDay = { ...occasion, month: 2, day: 29, time_zone: 'UTC' };
  assert.equal(eligibleOccurrence(leapDay, new Date('2028-02-29T17:00:00Z')), '2028-02-29');
  assert.equal(eligibleOccurrence(leapDay, new Date('2027-02-28T17:00:00Z')), null);
  const oneTime = { ...occasion, type: 'graduation', recurrence: 'once', year: 2025 };
  assert.equal(eligibleOccurrence(oneTime, now), null);
});

test('distinguishes followers, following, mutual and owner-defined close friends', () => {
  const show = (audience, relations) => projectSharedOccasion({
    ...context, occasion: { ...occasion, audience }, pair: { ...pair, ...relations },
  });
  assert.ok(show('followers', {}));
  assert.equal(show('following', {}), null);
  assert.ok(show('following', { ownerFollowsViewer: true, viewerFollowsOwner: false }));
  assert.equal(show('followers', { ownerFollowsViewer: true, viewerFollowsOwner: false }), null);
  assert.equal(show('mutual', {}), null);
  assert.ok(show('mutual', { ownerFollowsViewer: true }));
  assert.equal(show('close_friends', {}), null);
  assert.ok(show('close_friends', { viewerInOwnerCloseFriends: true }));
  assert.equal(show('only_me', {}), null);
  assert.ok(show('public', { viewerFollowsOwner: false }));
});

test('external projection fails closed on blocks, mutes, hidden profiles, missing age eligibility or withdrawn consent', () => {
  for (const blocked of [true, undefined]) {
    assert.equal(projectSharedOccasion({ ...context, pair: { ...pair, blocked } }), null);
  }
  assert.equal(projectSharedOccasion({ ...context, pair: { ...pair, muted: true } }), null);
  assert.equal(projectSharedOccasion({ ...context, pair: { ...pair, hiddenByPrivateProfile: true } }), null);
  assert.equal(projectSharedOccasion({ ...context, owner: { ...owner, socialSharingEligible: false } }), null);
  assert.equal(projectSharedOccasion({ ...context, viewer: { ...viewer, socialSharingEligible: undefined } }), null);
  assert.equal(projectSharedOccasion({ ...context, viewer: null }), null);
  assert.equal(projectSharedOccasion({ ...context, viewer: { ...viewer, active: false } }), null);
  for (const change of [{ share_consent: false }, { sharing_state: 'pending' }, { deleted_at: now }]) {
    assert.equal(projectSharedOccasion({ ...context, occasion: { ...occasion, ...change } }), null);
  }
  assert.equal(projectSharedOccasion({ ...context, owner: { ...owner, accountId: '22' } }), null);
});

test('safe projection has no birth year, account IDs, consent or relationship list', () => {
  assert.deepEqual(projectSharedOccasion(context), {
    ref: 'oc_sample_occasion_i3msf1', handle: '@sample.creator', type: 'birthday', label: null,
    month: 11, day: 25, is_mine: false,
  });
  assert.equal(projectOwnedOccasion(viewer, occasion), null);
  assert.equal(projectSharedOccasion({ ...context, occasion: { ...occasion, public_ref: '773924802684310123' } }), null);
  assert.equal(projectOwnedOccasion(owner, occasion).audience, 'followers');
  assert.equal(projectOwnedOccasion(owner, { ...occasion, deleted_at: now }), null);
});

test('wishes require current access, additional contact policy, opt-in and rate availability', () => {
  assert.deepEqual(evaluateWish(context), { ok: true, occurrence_date: '2026-11-25' });
  assert.equal(evaluateWish({ ...context, viewer: null }).status, 401);
  assert.equal(evaluateWish({ ...context, pair: { ...pair, blocked: true } }).status, 404);
  assert.equal(evaluateWish({ ...context, pair: { ...pair, wishContactEligible: undefined } }).status, 403);
  assert.equal(evaluateWish({ ...context, pair: { ...pair, ownerAllowsContact: false } }).status, 403);
  assert.equal(evaluateWish({ ...context, occasion: { ...occasion, wishes_enabled: false } }).status, 403);
  assert.equal(evaluateWish({ ...context, viewer: { ...viewer, wishRateAllowed: false } }).status, 429);
  assert.equal(evaluateWish({ ...context, viewer: { ...viewer, wishRateAllowed: undefined } }).status, 503);
});

test('reminder eligibility observes recipient timezone and overnight/same-day quiet windows', () => {
  const prefs = {
    time_zone: 'Asia/Kolkata', quiet_hours_enabled: true, quiet_hours_start: '22:00',
    quiet_hours_end: '07:00', occasion_notices_enabled: true,
  };
  const morning = new Date('2026-11-25T01:30:00Z');
  assert.equal(quietHoursPermitDelivery(now, prefs), false);
  assert.equal(quietHoursPermitDelivery(morning, prefs), true, 'end boundary is deliverable');
  assert.equal(quietHoursPermitDelivery(new Date('2026-11-25T16:30:00Z'), prefs), false, 'start boundary is quiet');
  assert.equal(quietHoursPermitDelivery(now, { ...prefs, time_zone: 'America/New_York' }), true);
  assert.equal(quietHoursPermitDelivery(now, { ...prefs, quiet_hours_end: '00:00', quiet_hours_start: '00:00' }), false);
  assert.equal(quietHoursPermitDelivery(morning, { ...prefs, quiet_hours_start: '06:00', quiet_hours_end: '08:00' }), false);
  assert.equal(reminderOccurrence(context, prefs), null);
  assert.equal(reminderOccurrence({ ...context, now: morning }, prefs), '2026-11-25');
  assert.equal(reminderOccurrence({ ...context, now: morning }, { ...prefs, occasion_notices_enabled: false }), null);
  assert.equal(reminderOccurrence({ ...context, now: morning, pair: { ...pair, muted: true } }, prefs), null);
  const privateOccasion = { ...occasion, audience: 'only_me', share_consent: false };
  assert.equal(reminderOccurrence({ ...context, now: morning, occasion: privateOccasion }, prefs), null);
  assert.equal(reminderOccurrence({ ...context, viewer: owner, now: morning, occasion: privateOccasion }, prefs), '2026-11-25');
});
