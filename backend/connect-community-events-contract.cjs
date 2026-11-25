'use strict';

// Source-level contract only. No routes or persistence are mounted until the
// separate Community Events schema, moderation and privilege gates pass review.
const EVENT_REF = /^evt_[A-Za-z0-9_-]{22}$/;
const EVENT_FIELDS = new Set(['title', 'description', 'starts_at', 'ends_at', 'time_zone']);
const RSVP_FIELDS = new Set(['response', 'attendee_list_consent']);
const RSVP_STATES = new Set(['GOING', 'NOT_GOING', 'CANCELLED']);
const MANAGER_ROLES = new Set(['OWNER', 'ADMIN', 'MODERATOR']);
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

class CommunityEventContractError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function exactObject(value, fields, code) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !fields.has(key))) {
    throw new CommunityEventContractError(code);
  }
  return value;
}

function instant(value) {
  if (typeof value !== 'string') return null;
  const match = ISO_INSTANT.exec(value);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss = '00', zone] = match;
  const year = Number(y), month = Number(m), day = Number(d), hour = Number(hh), minute = Number(mm), second = Number(ss);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31 ||
      new Date(Date.UTC(year, month - 1, day)).getUTCMonth() !== month - 1 ||
      new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day ||
      hour > 23 || minute > 59 || second > 59) return null;
  if (zone !== 'Z') {
    const offsetHour = Number(zone.slice(1, 3)), offsetMinute = Number(zone.slice(4, 6));
    if (offsetMinute > 59 || offsetHour > 14 || (offsetHour === 14 && offsetMinute !== 0)) return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function zone(value) {
  if (typeof value !== 'string' || value.length > 100 ||
      !/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(value)) return null;
  try { return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone; }
  catch { return null; }
}

function cleanText(value, { max, required = false }) {
  if (typeof value !== 'string') throw new CommunityEventContractError('INVALID_EVENT');
  const text = value.trim();
  if ((required && !text) || [...text].length > max || /[\p{Cc}\p{Cf}]/u.test(text)) {
    throw new CommunityEventContractError('INVALID_EVENT');
  }
  return text;
}

function normalizeEventWrite(input, now = new Date()) {
  const body = exactObject(input, EVENT_FIELDS, 'INVALID_EVENT');
  const title = cleanText(body.title, { max: 120, required: true });
  const description = body.description === undefined ? '' : cleanText(body.description, { max: 2000 });
  const starts = instant(body.starts_at), ends = instant(body.ends_at);
  const timeZone = zone(body.time_zone);
  if (starts === null || ends === null || ends <= starts || !timeZone ||
      !(now instanceof Date) || !Number.isFinite(now.getTime()) || starts <= now.getTime()) {
    throw new CommunityEventContractError('INVALID_EVENT_TIME');
  }
  return { title, description, starts_at: new Date(starts).toISOString(), ends_at: new Date(ends).toISOString(), time_zone: timeZone };
}

function normalizePage(searchParams) {
  const allowed = new Set(['limit', 'cursor']);
  if ([...searchParams.keys()].some((key) => !allowed.has(key)) ||
      ['limit', 'cursor'].some((key) => searchParams.getAll(key).length > 1)) {
    throw new CommunityEventContractError('INVALID_PAGE');
  }
  const rawLimit = searchParams.get('limit');
  const limit = rawLimit === null ? 20 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new CommunityEventContractError('INVALID_PAGE');
  const cursor = searchParams.get('cursor');
  if (cursor !== null && !/^[A-Za-z0-9_-]{32,512}$/.test(cursor)) throw new CommunityEventContractError('INVALID_CURSOR');
  return { limit, cursor };
}

function normalizeRsvp(input) {
  const body = exactObject(input, RSVP_FIELDS, 'INVALID_RSVP');
  if (!RSVP_STATES.has(body.response) ||
      (body.attendee_list_consent !== undefined && typeof body.attendee_list_consent !== 'boolean')) {
    throw new CommunityEventContractError('INVALID_RSVP');
  }
  const consent = body.attendee_list_consent === true;
  if (body.response !== 'GOING' && consent) throw new CommunityEventContractError('INVALID_RSVP');
  return { response: body.response, attendee_list_consent: consent };
}

function rsvpTransitionAllowed(current, next) {
  if (!RSVP_STATES.has(next)) return false;
  if (current == null) return next === 'GOING' || next === 'NOT_GOING';
  if (!RSVP_STATES.has(current)) return false;
  if (current === 'CANCELLED') return next === 'CANCELLED' || next === 'GOING' || next === 'NOT_GOING';
  return next === 'GOING' || next === 'NOT_GOING' || next === 'CANCELLED';
}

function eventEtag(version) {
  if (!Number.isSafeInteger(version) || version < 1) throw new CommunityEventContractError('EVENT_NOT_FOUND');
  return '"cev1-' + version + '"';
}

function rsvpEtag(version) {
  if (!Number.isSafeInteger(version) || version < 1) throw new CommunityEventContractError('INVALID_RSVP');
  return '"crv1-' + version + '"';
}

function requireEventIfMatch(value) {
  if (value == null || value === '') throw new CommunityEventContractError('ETAG_REQUIRED');
  const match = /^"cev1-([1-9][0-9]*)"$/.exec(String(value));
  if (!match || !Number.isSafeInteger(Number(match[1]))) throw new CommunityEventContractError('INVALID_ETAG');
  return Number(match[1]);
}

function requireRsvpIfMatch(value) {
  if (value == null || value === '') throw new CommunityEventContractError('ETAG_REQUIRED');
  const match = /^"crv1-([1-9][0-9]*)"$/.exec(String(value));
  if (!match || !Number.isSafeInteger(Number(match[1]))) throw new CommunityEventContractError('INVALID_ETAG');
  return Number(match[1]);
}

function assertEventVersion(value, currentVersion) {
  const supplied = requireEventIfMatch(value);
  if (!Number.isSafeInteger(currentVersion) || currentVersion < 1 || supplied !== currentVersion) {
    throw new CommunityEventContractError('ETAG_MISMATCH');
  }
  return supplied;
}

function assertRsvpVersion(value, currentVersion) {
  const supplied = requireRsvpIfMatch(value);
  if (!Number.isSafeInteger(currentVersion) || currentVersion < 1 || supplied !== currentVersion) {
    throw new CommunityEventContractError('RSVP_VERSION_MISMATCH');
  }
  return supplied;
}

function requireIdempotencyKey(value) {
  if (value == null || value === '') throw new CommunityEventContractError('IDEMPOTENCY_KEY_REQUIRED');
  if (!UUID_V4.test(String(value))) throw new CommunityEventContractError('INVALID_IDEMPOTENCY_KEY');
  return String(value).toLowerCase();
}

function activeAccount(actor) {
  return actor?.active === true && String(actor.account_status || '').toUpperCase() === 'ACTIVE' && /^[1-9]\d*$/.test(String(actor.id || ''));
}

function activeMember(membership) {
  return membership?.membership_status === 'ACTIVE';
}

function mayReadCommunity({ actor, community, membership, profileBlocked = null, communityBlocked = null }) {
  if (!activeAccount(actor) || community?.status !== 'ACTIVE' || community?.community_type !== 'GROUP' ||
      profileBlocked !== false || communityBlocked !== false) return false;
  const privacy = String(community.privacy || 'PUBLIC').toUpperCase();
  if (privacy === 'PUBLIC') return membership?.membership_status !== 'BANNED';
  if (privacy === 'PRIVATE' || privacy === 'INVITE_ONLY') return activeMember(membership) || String(community.owner_user_id) === String(actor.id);
  return false;
}

function mayCreateEvent({ actor, community, membership, profileBlocked = null, communityBlocked = null }) {
  if (!mayReadCommunity({ actor, community, membership, profileBlocked, communityBlocked })) return false;
  const isOwner = String(community.owner_user_id) === String(actor.id);
  return isOwner || (activeMember(membership) && MANAGER_ROLES.has(String(membership.member_role || '').toUpperCase()));
}

function mayManageEvent({ actor, community, event, membership, profileBlocked = null, communityBlocked = null, organizerBlocked = null, organizerActive = null }) {
  if (!mayReadCommunity({ actor, community, membership, profileBlocked, communityBlocked })) return false;
  if (organizerBlocked !== false || organizerActive !== true) return false;
  if (String(community.owner_user_id) === String(actor.id)) return true;
  return activeMember(membership) && (
    String(event?.organizer_user_id) === String(actor.id) ||
    MANAGER_ROLES.has(String(membership.member_role || '').toUpperCase())
  );
}

function mayEditEvent(input) {
  return input?.event?.status === 'DRAFT' && mayManageEvent(input);
}

function mayReadEvent({ actor, community, event, membership, profileBlocked = null, communityBlocked = null, organizerBlocked = null, organizerActive = null }) {
  if (!mayReadCommunity({ actor, community, membership, profileBlocked, communityBlocked })) return false;
  if (organizerBlocked !== false || organizerActive !== true) return false;
  if (event?.status === 'PUBLISHED' || event?.status === 'CANCELLED') return true;
  return mayManageEvent({ actor, community, event, membership, profileBlocked, communityBlocked, organizerBlocked, organizerActive });
}

function mayRsvp({ actor, community, event, membership, profileBlocked = null, communityBlocked = null, organizerBlocked = null, organizerActive = null, now = new Date() }) {
  return mayReadCommunity({ actor, community, membership, profileBlocked, communityBlocked }) && activeMember(membership) &&
    organizerBlocked === false && organizerActive === true &&
    event?.status === 'PUBLISHED' && instant(event.starts_at) !== null && now instanceof Date &&
    Number.isFinite(now.getTime()) && instant(event.starts_at) > now.getTime();
}

function mayListAttendee({ viewer, attendee, community, event, membership, attendeeMembership, response, attendeeListConsent, profileBlocked = null, communityBlocked = null, organizerBlocked = null, organizerActive = null, attendeeBlocked = null }) {
  return activeAccount(viewer) && activeAccount(attendee) && event?.status === 'PUBLISHED' && response === 'GOING' &&
    attendeeListConsent === true && activeMember(attendeeMembership) && organizerBlocked === false &&
    organizerActive === true && attendeeBlocked === false &&
    mayReadCommunity({ actor: viewer, community, membership, profileBlocked, communityBlocked });
}

function safeMyRsvpDto(value) {
  if (value == null) return null;
  const version = Number(value.version);
  return {
    response: RSVP_STATES.has(value.response) ? value.response : null,
    attendee_list_consent: value.attendee_list_consent === true,
    version: Number.isSafeInteger(version) && version > 0 ? version : null,
    version_etag: Number.isSafeInteger(version) && version > 0 ? rsvpEtag(version) : null,
  };
}

function eventDto(event, myRsvp = null, permissionFacts = {}) {
  if (!event || !EVENT_REF.test(event.public_ref || '') ||
      !['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'CANCELLED'].includes(event.status)) {
    throw new CommunityEventContractError('EVENT_NOT_FOUND');
  }
  const handle = String(event.organizer_handle || '').replace(/^@/, '');
  const version = Number(event.version);
  const serverTime = event.server_time instanceof Date ? event.server_time : new Date(event.server_time);
  if (!HANDLE.test(handle) || !Number.isSafeInteger(version) || version < 1 || !Number.isFinite(serverTime.getTime())) {
    throw new CommunityEventContractError('EVENT_NOT_FOUND');
  }
  myRsvp = safeMyRsvpDto(myRsvp);
  const dto = {
    ref: event.public_ref, title: event.title, description: event.description,
    starts_at: event.starts_at, ends_at: event.ends_at, time_zone: event.time_zone,
    server_time: serverTime.toISOString(),
    status: event.status, cancelled_at: event.cancelled_at ?? null,
    organizer: { handle: `@${handle}`, display_name: event.organizer_display_name },
    version, version_etag: `"cev1-${version}"`, my_rsvp: myRsvp,
  };
  dto.permissions = {
    can_edit: permissionFacts?.can_edit === true,
    can_rsvp: permissionFacts?.can_rsvp === true,
    can_cancel: permissionFacts?.can_cancel === true,
    can_view_attendees: permissionFacts?.can_view_attendees === true,
  };
  return dto;
}

function attendeeDto(attendee) {
  if (!attendee || attendee.show_in_attendee_list !== true || !activeAccount(attendee)) return null;
  const handle = String(attendee.public_handle || '').replace(/^@/, '');
  if (!HANDLE.test(handle)) return null;
  return { handle: `@${handle}`, display_name: attendee.display_name };
}

module.exports = {
  EVENT_REF, RSVP_STATES, CommunityEventContractError, normalizeEventWrite, normalizePage, normalizeRsvp,
  rsvpTransitionAllowed, eventEtag, rsvpEtag, requireEventIfMatch, requireRsvpIfMatch, assertEventVersion, assertRsvpVersion, requireIdempotencyKey,
  mayReadCommunity, mayReadEvent, mayCreateEvent, mayManageEvent, mayEditEvent, mayRsvp, mayListAttendee, eventDto, attendeeDto,
};
