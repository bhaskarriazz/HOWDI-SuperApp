'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const events = require('../connect-community-events-contract.cjs');

const now = new Date('2026-11-25T10:00:00Z');
const actor = { id: '10', active: true, account_status: 'ACTIVE' };
const community = { id: '44', owner_user_id: '10', community_type: 'GROUP', privacy: 'PRIVATE', status: 'ACTIVE' };
const member = { member_role: 'OWNER', membership_status: 'ACTIVE' };

test('event writes accept bounded text and valid future timezone-aware instants only', () => {
  const value = events.normalizeEventWrite({ title: 'Community walk', description: '',
    starts_at: '2026-11-26T10:00:00+05:30', ends_at: '2026-11-26T11:00:00+05:30', time_zone: 'Asia/Kolkata' }, now);
  assert.equal(value.starts_at, '2026-11-26T04:30:00.000Z');
  for (const input of [
    { title: '', starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-27T00:00:00Z', time_zone: 'UTC' },
    { title: 'Too long', starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-27T00:00:00Z', time_zone: 'UTC', owner_user_id: 3 },
    { title: 'Past', starts_at: '2026-11-24T00:00:00Z', ends_at: '2026-11-27T00:00:00Z', time_zone: 'UTC' },
    { title: 'Bad offset', starts_at: '2026-11-26T00:00:00+15:00', ends_at: '2026-11-27T00:00:00Z', time_zone: 'UTC' },
    { title: 'Bad date', starts_at: '2026-02-30T00:00:00Z', ends_at: '2026-03-01T00:00:00Z', time_zone: 'UTC' },
    { title: 'No zone', starts_at: '2026-11-26T00:00:00', ends_at: '2026-11-27T00:00:00Z', time_zone: 'UTC' },
  ]) assert.throws(() => events.normalizeEventWrite(input, now), events.CommunityEventContractError);
});

test('pagination is bounded, opaque and rejects duplicate or unknown parameters', () => {
  assert.deepEqual(events.normalizePage(new URLSearchParams('limit=50&cursor=abcdefghijklmnopqrstuvwxyz012345')), { limit: 50, cursor: 'abcdefghijklmnopqrstuvwxyz012345' });
  for (const query of ['limit=0', 'limit=51', 'limit=2&limit=3', 'cursor=123', 'offset=4']) {
    assert.throws(() => events.normalizePage(new URLSearchParams(query)), events.CommunityEventContractError);
  }
});

test('RSVP has only explicit Going/Not Going/Cancel states and legal transitions', () => {
  assert.deepEqual(events.normalizeRsvp({ response: 'GOING' }), { response: 'GOING', attendee_list_consent: false });
  assert.deepEqual(events.normalizeRsvp({ response: 'NOT_GOING' }), { response: 'NOT_GOING', attendee_list_consent: false });
  assert.throws(() => events.normalizeRsvp({ response: 'NOT_GOING', attendee_list_consent: true }), events.CommunityEventContractError);
  assert.throws(() => events.normalizeRsvp({ response: 'CANCELLED', attendee_list_consent: true }), events.CommunityEventContractError);
  assert.equal(events.rsvpTransitionAllowed(null, 'CANCELLED'), false);
  assert.equal(events.rsvpTransitionAllowed(null, 'GOING'), true);
  assert.equal(events.rsvpTransitionAllowed('GOING', 'CANCELLED'), true);
  assert.equal(events.rsvpTransitionAllowed('CANCELLED', 'NOT_GOING'), true);
  assert.equal(events.rsvpTransitionAllowed('BAD', 'GOING'), false);
});

test('event ETags are strong, item-scoped and reject missing, weak, malformed or stale versions', () => {
  assert.equal(events.eventEtag(3), '"cev1-3"');
  assert.equal(events.requireEventIfMatch('"cev1-3"'), 3);
  assert.equal(events.rsvpEtag(2), '"crv1-2"');
  assert.equal(events.requireRsvpIfMatch('"crv1-2"'), 2);
  assert.equal(events.assertRsvpVersion('"crv1-2"', 2), 2);
  assert.equal(events.assertEventVersion('"cev1-3"', 3), 3);
  for (const [value, code] of [[null, 'ETAG_REQUIRED'], ['W/"cev1-3"', 'INVALID_ETAG'], ['*', 'INVALID_ETAG'], ['"cev1-0"', 'INVALID_ETAG']]) {
    assert.throws(() => events.requireEventIfMatch(value), (error) => error.code === code);
  }
  assert.throws(() => events.requireRsvpIfMatch('"cev1-2"'), (error) => error.code === 'INVALID_ETAG');
  assert.throws(() => events.assertEventVersion('"cev1-2"', 3), (error) => error.code === 'ETAG_MISMATCH');
  assert.throws(() => events.assertRsvpVersion('"crv1-1"', 2), (error) => error.code === 'RSVP_VERSION_MISMATCH');
});

test('mutations require an idempotency UUIDv4 and normalize its casing', () => {
  assert.equal(events.requireIdempotencyKey('2F1C6F51-5AB2-4CA4-96BB-6AC885F1F0C8'), '2f1c6f51-5ab2-4ca4-96bb-6ac885f1f0c8');
  assert.throws(() => events.requireIdempotencyKey(null), (error) => error.code === 'IDEMPOTENCY_KEY_REQUIRED');
  assert.throws(() => events.requireIdempotencyKey('not-a-key'), (error) => error.code === 'INVALID_IDEMPOTENCY_KEY');
});

test('community reads, event creation, management and RSVP fail closed on privacy, membership, status or blocks', () => {
  assert.equal(events.mayReadCommunity({ actor, community, membership: member, profileBlocked: false, communityBlocked: false }), true);
  assert.equal(events.mayReadCommunity({ actor, community: { ...community, privacy: 'PUBLIC' }, membership: null, profileBlocked: false, communityBlocked: false }), true);
  assert.equal(events.mayReadCommunity({ actor: { ...actor, id: '11' }, community, membership: null, profileBlocked: false, communityBlocked: false }), false);
  assert.equal(events.mayReadCommunity({ actor, community, membership: member, profileBlocked: true, communityBlocked: false }), false);
  assert.equal(events.mayCreateEvent({ actor, community, membership: member, profileBlocked: false, communityBlocked: false }), true);
  assert.equal(events.mayCreateEvent({ actor: { ...actor, id: '11' }, community, membership: { ...member, member_role: 'MEMBER' }, profileBlocked: false, communityBlocked: false }), false);
  const event = { organizer_user_id: '20', status: 'PUBLISHED', starts_at: '2026-11-26T00:00:00Z' };
  const safeEventContext = { organizerBlocked: false, organizerActive: true };
  assert.equal(events.mayManageEvent({ actor, community, event, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext }), true);
  assert.equal(events.mayEditEvent({ actor, community, event: { ...event, status: 'DRAFT' }, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext }), true);
  assert.equal(events.mayEditEvent({ actor, community, event, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext }), false);
  assert.equal(events.mayManageEvent({ actor, community, event, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext, organizerBlocked: true }), false);
  assert.equal(events.mayReadEvent({ actor, community, event: { ...event, status: 'DRAFT' }, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext }), true);
  assert.equal(events.mayReadEvent({ actor: { ...actor, id: '11' }, community, event: { ...event, status: 'DRAFT' }, membership: null, profileBlocked: false, communityBlocked: false, ...safeEventContext }), false);
  assert.equal(events.mayReadEvent({ actor, community, event: { ...event, status: 'PUBLISHED' }, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext }), true);
  assert.equal(events.mayReadEvent({ actor, community, event: { ...event, status: 'PUBLISHED' }, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext, organizerBlocked: true }), false);
  assert.equal(events.mayReadEvent({ actor, community, event: { ...event, status: 'PUBLISHED' }, membership: member, profileBlocked: false, communityBlocked: false, organizerBlocked: false, organizerActive: false }), false);
  assert.equal(events.mayRsvp({ actor, community, event, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext, now }), true);
  assert.equal(events.mayRsvp({ actor, community, event, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext, organizerBlocked: true, now }), false);
  assert.equal(events.mayRsvp({ actor, community, event: { ...event, status: 'PENDING_REVIEW' }, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext, now }), false);
  assert.equal(events.mayRsvp({ actor: { ...actor, account_status: 'SUSPENDED' }, community, event, membership: member, profileBlocked: false, communityBlocked: false, ...safeEventContext, now }), false);
});

test('attendee listing requires explicit consent, active membership and block-clear viewer pair', () => {
  const attendee = { id: '20', active: true, account_status: 'ACTIVE' };
  const input = { viewer: actor, attendee, community: { ...community, privacy: 'PUBLIC' },
    event: { status: 'PUBLISHED' }, membership: { membership_status: 'ACTIVE' },
    attendeeMembership: { membership_status: 'ACTIVE' }, response: 'GOING', attendeeListConsent: true,
    profileBlocked: false, communityBlocked: false, organizerBlocked: false, organizerActive: true, attendeeBlocked: false };
  assert.equal(events.mayListAttendee(input), true);
  assert.equal(events.mayListAttendee({ ...input, attendeeListConsent: false }), false);
  assert.equal(events.mayListAttendee({ ...input, attendeeMembership: { membership_status: 'LEFT' } }), false);
  assert.equal(events.mayListAttendee({ ...input, profileBlocked: true }), false);
  assert.equal(events.mayListAttendee({ ...input, attendeeBlocked: true }), false);
  assert.equal(events.mayListAttendee({ ...input, organizerBlocked: true }), false);
  assert.equal(events.mayListAttendee({ ...input, viewer: { ...actor, id: '11' }, community: { ...community, privacy: 'PRIVATE' }, membership: null }), false);
  assert.equal(events.mayListAttendee({ ...input, event: { status: 'CANCELLED' } }), false);
  assert.equal(events.attendeeDto({ ...attendee, public_handle: 'alice', display_name: 'Alice', show_in_attendee_list: true }).handle, '@alice');
  assert.equal(events.attendeeDto({ ...attendee, public_handle: 'alice', show_in_attendee_list: false }), null);
});

test('event DTO uses opaque event reference, public organizer handle and version, never internal IDs', () => {
  const dto = events.eventDto({ public_ref: 'evt_abcdefghijklmnopqrstuv', title: 'Walk', description: '',
    starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-26T01:00:00Z', time_zone: 'UTC', status: 'PUBLISHED',
    server_time: '2026-11-25T10:00:00Z', cancelled_at: null, organizer_handle: 'host', organizer_display_name: 'Host',
    version: 3, community_id: 44, organizer_user_id: 10 }, { response: 'GOING' });
  assert.equal(dto.version_etag, '"cev1-3"');
  assert.equal(dto.organizer.handle, '@host');
  assert.equal(dto.server_time, '2026-11-25T10:00:00.000Z');
  assert.deepEqual(dto.permissions, { can_edit: false, can_rsvp: false, can_cancel: false, can_view_attendees: false });
  const denied = events.eventDto({ public_ref: 'evt_abcdefghijklmnopqrstuv', title: 'Walk', description: '',
    starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-26T01:00:00Z', time_zone: 'UTC', status: 'PUBLISHED',
    server_time: '2026-11-25T10:00:00Z', organizer_handle: 'host', version: 3 }, null, null);
  assert.deepEqual(denied.permissions, { can_edit: false, can_rsvp: false, can_cancel: false, can_view_attendees: false });
  assert.equal('community_id' in dto, false);
  assert.equal('organizer_user_id' in dto, false);
  assert.deepEqual(dto.my_rsvp, { response: 'GOING', attendee_list_consent: false, version: null, version_etag: null });
  const safe = events.eventDto({ public_ref: 'evt_abcdefghijklmnopqrstuv', title: 'Walk', description: '',
    starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-26T01:00:00Z', time_zone: 'UTC', status: 'PUBLISHED',
    server_time: '2026-11-25T10:00:00Z', cancelled_at: null, organizer_handle: 'host', organizer_display_name: 'Host', version: 3 },
    { response: 'GOING', attendee_list_consent: true, version: 7, user_id: 55, internal: 'secret' },
    { can_edit: true, can_rsvp: true, can_view_attendees: true, unexpected: 'secret' });
  assert.deepEqual(safe.my_rsvp, { response: 'GOING', attendee_list_consent: true, version: 7, version_etag: '"crv1-7"' });
  assert.deepEqual(safe.permissions, { can_edit: true, can_rsvp: true, can_cancel: false, can_view_attendees: true });
  assert.equal(events.EVENT_REF.test(dto.ref), true);
});

test('review SQL leaves event publication fields outside Customer runtime write grants', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schema-proposals', 'community-events-v1.sql'), 'utf8');
  assert.match(sql, /CREATE POLICY events_actor_create ON howdi_connect_events\.events FOR INSERT TO howdi_b0_runtime WITH CHECK \(\s*status='DRAFT'/);
  assert.match(sql, /GRANT INSERT \(public_ref,community_id,organizer_user_id,title,description,starts_at,ends_at,time_zone\)/);
  assert.doesNotMatch(sql, /GRANT INSERT \([^)]*\b(status|published_at|cancelled_at|submitted_at)\b/);
  assert.doesNotMatch(sql, /GRANT UPDATE \([^)]*\b(status|published_at|cancelled_at|submitted_at)\b/);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
});
