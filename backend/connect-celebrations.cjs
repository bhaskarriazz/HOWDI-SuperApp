'use strict';

// CELEB-01 policy. Session, occasion and relationship facts must be supplied
// by the backend from current trusted records. This module mounts no routes.
const TYPES = new Set(['birthday', 'anniversary', 'graduation', 'certification', 'milestone']);
const AUDIENCES = new Set(['only_me', 'close_friends', 'mutual', 'followers', 'following', 'public']);
const WRITE_FIELDS = new Set([
  'type', 'label', 'recurrence', 'month', 'day', 'year', 'time_zone', 'audience',
  'share_consent', 'wishes_enabled', 'reminders_enabled',
]);
const PUBLIC_REF = /^oc_[A-Za-z0-9_-]{22}$/;
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function normalizedZone(value) {
  if (typeof value !== 'string' || value.length > 100 ||
      !/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

function validDate(year, month, day) {
  if (![year, month, day].every(Number.isInteger) || year < 1900 || year > 9999 ||
      month < 1 || month > 12 || day < 1 || day > 31) return false;
  return new Date(Date.UTC(year, month - 1, day)).getUTCMonth() === month - 1;
}

function normalizeOccasion(input) {
  const invalid = (code = 'INVALID_OCCASION') => ({ ok: false, code });
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !WRITE_FIELDS.has(key))) return invalid();
  const { type, month, day, year = null } = input;
  const recurrence = input.recurrence ?? 'annual';
  const audience = input.audience ?? 'only_me';
  if (!TYPES.has(type)) return invalid('UNSUPPORTED_OCCASION_TYPE');
  if (!AUDIENCES.has(audience)) return invalid('INVALID_OCCASION_AUDIENCE');
  const timeZone = normalizedZone(input.time_zone);
  if (!timeZone) return invalid('INVALID_OCCASION_TIME_ZONE');
  // An annual occasion stores month/day only. Birthdays never collect a birth year here.
  if (!['annual', 'once'].includes(recurrence) ||
      (type === 'birthday' && recurrence !== 'annual') ||
      (recurrence === 'annual' ? year !== null : !Number.isInteger(year)) ||
      !validDate(year ?? 2000, month, day)) return invalid('INVALID_OCCASION_DATE');
  const label = input.label ?? null;
  if (label !== null && (type !== 'milestone' || typeof label !== 'string' ||
      !label.trim() || [...label].length > 80 || /[\p{Cc}\p{Cf}]/u.test(label))) return invalid('INVALID_OCCASION_LABEL');
  for (const key of ['share_consent', 'wishes_enabled', 'reminders_enabled']) {
    if (Object.hasOwn(input, key) && typeof input[key] !== 'boolean') return invalid();
  }
  if (audience !== 'only_me' && input.share_consent !== true) return invalid('OCCASION_SHARE_CONSENT_REQUIRED');
  if (audience === 'only_me' && input.wishes_enabled === true) return invalid('OCCASION_WISHES_REQUIRE_SHARED_AUDIENCE');
  return { ok: true, value: {
    type, label: label?.trim() ?? null, recurrence, month, day, year, time_zone: timeZone, audience,
    share_consent: audience !== 'only_me',
    wishes_enabled: input.wishes_enabled === true,
    reminders_enabled: input.reminders_enabled === true,
  } };
}

function localParts(now, timeZone) {
  const zone = normalizedZone(timeZone);
  if (!zone || !(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function eligibleOccurrence(occasion, now) {
  if (!occasion || occasion.deleted_at !== null || !TYPES.has(occasion.type)) return null;
  const local = localParts(now, occasion.time_zone);
  if (!local || local.month !== occasion.month || local.day !== occasion.day) return null;
  if (occasion.recurrence === 'annual' && occasion.year === null) return local.date;
  if (occasion.type !== 'birthday' && occasion.recurrence === 'once' && occasion.year === local.year) return local.date;
  return null;
}

function activeUser(user) {
  return user?.active === true && typeof user.accountId === 'string' && /^[1-9]\d*$/.test(user.accountId);
}

function isOwner(viewer, occasion) {
  return activeUser(viewer) && viewer.accountId === occasion?.owner_user_id;
}

function canViewSharedOccasion({ viewer, owner, occasion, pair, now }) {
  if (!activeUser(viewer) || !activeUser(owner) || owner.accountId !== occasion?.owner_user_id ||
      !eligibleOccurrence(occasion, now)) return false;
  if (isOwner(viewer, occasion)) return true;
  if (occasion.share_consent !== true || occasion.sharing_state !== 'approved' ||
      viewer.socialSharingEligible !== true || owner.socialSharingEligible !== true ||
      pair?.blocked !== false || pair?.muted !== false ||
      pair?.hiddenByPrivateProfile !== false) return false;
  switch (occasion.audience) {
    case 'close_friends': return pair.viewerInOwnerCloseFriends === true;
    case 'mutual': return pair.viewerFollowsOwner === true && pair.ownerFollowsViewer === true;
    case 'followers': return pair.viewerFollowsOwner === true;
    case 'following': return pair.ownerFollowsViewer === true;
    case 'public': return true;
    default: return false;
  }
}

function projectSharedOccasion(context) {
  const { viewer, owner, occasion } = context;
  if (!canViewSharedOccasion(context) || !PUBLIC_REF.test(occasion.public_ref ?? '') ||
      !HANDLE.test(owner.publicHandle ?? '')) return null;
  return {
    ref: occasion.public_ref,
    handle: `@${owner.publicHandle}`,
    type: occasion.type,
    label: occasion.type === 'milestone' && typeof occasion.label === 'string' ? occasion.label : null,
    month: occasion.month,
    day: occasion.day,
    is_mine: isOwner(viewer, occasion),
  };
}

function projectOwnedOccasion(viewer, occasion) {
  if (!isOwner(viewer, occasion) || occasion.deleted_at !== null ||
      !PUBLIC_REF.test(occasion.public_ref ?? '')) return null;
  const { type, label, recurrence, month, day, year, time_zone, audience, share_consent,
    wishes_enabled, reminders_enabled } = occasion;
  return {
    ref: occasion.public_ref, type, label, recurrence, month, day, year, time_zone, audience,
    share_consent, wishes_enabled, reminders_enabled,
  };
}

function evaluateWish(context) {
  const { viewer, occasion, pair } = context;
  if (!activeUser(viewer)) return { ok: false, status: 401, code: 'SIGN_IN_REQUIRED' };
  if (!canViewSharedOccasion(context)) return { ok: false, status: 404, code: 'OCCASION_NOT_FOUND' };
  if (isOwner(viewer, occasion) || occasion.wishes_enabled !== true ||
      pair?.ownerAllowsContact !== true || pair?.wishContactEligible !== true) {
    return { ok: false, status: 403, code: 'WISH_NOT_ALLOWED' };
  }
  if (viewer.wishRateAllowed !== true) return viewer.wishRateAllowed === false
    ? { ok: false, status: 429, code: 'WISH_RATE_LIMIT' }
    : { ok: false, status: 503, code: 'WISH_UNAVAILABLE' };
  return { ok: true, occurrence_date: eligibleOccurrence(occasion, context.now) };
}

function quietHoursPermitDelivery(now, preferences) {
  const local = localParts(now, preferences?.time_zone);
  if (!local || typeof preferences.quiet_hours_enabled !== 'boolean') return false;
  if (!preferences.quiet_hours_enabled) return true;
  const minute = (time) => {
    if (typeof time !== 'string') return null;
    const result = TIME.exec(time);
    return result ? Number(result[1]) * 60 + Number(result[2]) : null;
  };
  const start = minute(preferences.quiet_hours_start);
  const end = minute(preferences.quiet_hours_end);
  if (start === null || end === null || start === end) return false;
  const value = local.minuteOfDay;
  const quiet = start < end ? start <= value && value < end : value >= start || value < end;
  return !quiet;
}

function reminderOccurrence(context, recipientPreferences) {
  const { viewer, occasion, now } = context;
  if (!occasion || occasion.reminders_enabled !== true ||
      recipientPreferences?.occasion_notices_enabled !== true ||
      !quietHoursPermitDelivery(now, recipientPreferences)) return null;
  // Only the owner can receive a private record's reminder.
  if (!isOwner(viewer, occasion) && !canViewSharedOccasion(context)) return null;
  return eligibleOccurrence(occasion, now);
}

module.exports = {
  normalizeOccasion, eligibleOccurrence, projectOwnedOccasion, projectSharedOccasion,
  evaluateWish, quietHoursPermitDelivery, reminderOccurrence,
};
