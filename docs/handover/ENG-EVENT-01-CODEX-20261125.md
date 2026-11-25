# ENG-EVENT-01 — Community Events backend contract handoff

Status: **source-level policy and storage proposal only; no routes or persistence are mounted**.

This increment is separate from Celebrate Today. It does not repurpose Organisation Events, Vibe Live RSVP, or the Vibe creator-event audit log. The reviewed source contains Connect communities and membership contracts but no native Community Events table or authenticated event/RSVP lifecycle. The existing global staff `moderation.manage` flow in `backend/admin-moderation.cjs` is a report-queue workflow; it does not approve or publish event content.

## Source added

- `backend/connect-community-events-contract.cjs`: input validation and pure authorization/DTO helpers; not imported by `backend/server.js`.
- `backend/tests/connect-community-events-contract.test.cjs`: hermetic source-level checks only.
- `backend/schema-proposals/community-events-v1.sql`: unapplied review proposal with RLS/FORCE RLS and narrow runtime grants. It has no migration number and has not been run or validated against a live database. Do not execute it until the DB owner reconciles exact community, user, block, profile, role, inherited ACL and PostgreSQL-version definitions against an explicitly approved disposable database.

`howdi_connect_communities` and `howdi_connect_community_members` are the existing scope and membership sources. Existing Community routes use the existing community path identifier; event references in the proposed DTO are opaque `evt_` references. Account identity comes from the verified active Customer session, never a request body/query user ID. The API must reload current account status, community status/privacy, membership, role, bilateral profile blocks and community blocks for every request.

## Proposed API contract for CW2 / Antigravity

These paths are a contract proposal, not implemented routes. Use the existing community route identifier in the path. Do not expose database event IDs or organizer IDs.

| Request | Proposed behavior |
| --- | --- |
| `GET /api/v8/communities/:communityId/events?limit=20&cursor=...` | Authenticated list, 1–50 items (default 20), bounded stable ordering by start time plus opaque reference. Only published/cancelled events visible to community readers; drafts/rejected/pending review only to authorized owner/organizer/moderator. Response `{items, next_cursor}`. |
| `GET /api/v8/communities/:communityId/events/:eventRef` | Authenticated detail after the same community, status, block and account checks. Response `{event}`. |
| `POST /api/v8/communities/:communityId/events` | Manager/owner-only creation; creates **DRAFT only**. A client cannot request status, organizer, publication timestamp, or internal IDs. Response `201 {event}` plus strong `ETag`. |
| `PUT /api/v8/communities/:communityId/events/:eventRef` | Owner, current organizer, or active community manager; DRAFT only; strong `If-Match: "cev1-N"` and UUIDv4 `Idempotency-Key`; edits DRAFT event fields only. Stale version `412 ETAG_MISMATCH`. Published-event edits remain unavailable until revision review behavior is approved; publication-state changes are forbidden here. |
| `PUT /api/v8/communities/:communityId/events/:eventRef/rsvp` | Active member of an active GROUP community and active account; event must be published, not cancelled, and not started. Body `{response:"GOING"|"NOT_GOING"|"CANCELLED", attendee_list_consent:boolean}`; UUIDv4 idempotency key. Initial RSVP uses atomic unique `(event,user)` insert; changes use RSVP version ETag `"crv1-N"`. Cancel is a retained RSVP state, not row deletion. Consent is permitted only while `GOING`; defaults false. Response `{rsvp}`. |
| `GET /api/v8/communities/:communityId/events/:eventRef/attendees` | Active event/community/member checks. Return only active members with `GOING` and explicit attendee-list consent, after bilateral block checks. DTO `{items:[{handle,display_name}]}`; no internal IDs, emails, or non-consenting attendee indication. |

Event DTO:

```json
{
  "ref": "evt_<22 base64url characters>",
  "title": "Community walk",
  "description": "",
  "starts_at": "2026-11-26T04:30:00.000Z",
  "ends_at": "2026-11-26T05:30:00.000Z",
  "time_zone": "Asia/Kolkata",
  "server_time": "2026-11-25T10:00:00.000Z",
  "status": "PUBLISHED",
  "cancelled_at": null,
  "organizer": {"handle": "@organizer", "display_name": "Organizer"},
  "version": 3,
  "version_etag": "\"cev1-3\"",
  "my_rsvp": null,
  "permissions": {
    "can_edit": false,
    "can_rsvp": true,
    "can_cancel": false,
    "can_view_attendees": false
  }
}
```

No event route should return a draft to a non-manager. `my_rsvp` is allowlisted to response, consent and RSVP version fields. Event and RSVP ETags are separate version spaces. Cursors must be authenticated, scope-bound to community, filter and viewer, and use a protected key; the current source helper validates shape only and is not cursor authentication.

Errors use `{status:"error",code,message}` with no SQL or internal identifiers: `401 SIGN_IN_REQUIRED`/`SESSION_REVOKED`, `403 COMMUNITY_ACCESS_DENIED`/`EVENT_MANAGE_FORBIDDEN`, indistinguishable `404 COMMUNITY_OR_EVENT_NOT_FOUND`, `400 INVALID_EVENT`/`INVALID_EVENT_TIME`/`INVALID_RSVP`/`INVALID_CURSOR`/`INVALID_ETAG`, `409 IDEMPOTENCY_KEY_REUSED`, `412 ETAG_MISMATCH`, `428 ETAG_REQUIRED`, `429 RATE_LIMITED`, and `503 COMMUNITY_EVENTS_UNAVAILABLE`. Exact status mapping and mounted route behavior remain unimplemented.

The candidate helpers additionally distinguish `IDEMPOTENCY_KEY_REQUIRED`, `INVALID_IDEMPOTENCY_KEY` and `RSVP_VERSION_MISMATCH`. Proposed HTTP mappings: malformed/missing keys and RSVP validation are 400, stale event or RSVP ETags are 412, missing required If-Match is 428, conflicting reuse is 409, and an idempotent receipt whose result has since changed is 409 `IDEMPOTENCY_RESULT_SUPERSEDED`. The route/transaction layer must implement those mappings; the pure module does not perform persistence or replay.

Event DTO fields `server_time` and `permissions` are taken from a database clock and current server-side authorization checks; permission flags default false and never replace authorization on a mutation. RSVP data is allowlisted to response, consent and RSVP version only. The source helper checks cursor shape only: the route must authenticate/sign each cursor and bind it to the community, filters and account scope.

## Publication and moderation blocker

The proposal deliberately gives the Customer runtime only draft insert and content-column update rights. It cannot set `status`, `submitted_at`, `published_at`, or `cancelled_at`; status changes need a separately reviewed transition procedure. New events remain DRAFT. The existing staff `moderation.manage` grants do not establish event-publication authority. Before implementing submission/review/publish/cancel routes, Founder and RBAC owner must identify:

1. Which existing named staff permission/role can submit and approve or reject an event.
2. Whether author-self-review is forbidden (recommended), how revocation is recorded, and which immutable audit source is authoritative.
3. Which existing owner/organizer/community moderator may cancel a published event, and whether cancellation requires a reason/audit record.
4. Whether edits to a published event return it to pending review or remain published with an audited revision.

No new role or authority is inferred here. Until this decision and the approved staff authorization source exist, no publish, submit, approve, reject, cancel-event, notification or reminder operation is implemented.

## Storage, ACL and acceptance gates

The proposal creates events, RSVP and idempotency-operation tables only. It assumes existing public community/user/block tables and role names, which must be verified against the exact disposable schema before execution. Runtime reads/writes must use transaction-local actor scope derived by the server from the session; that custom PostgreSQL setting is defense in depth, not a replacement for route authorization. DB-owner preflight must also prove the runtime role has no inherited broader privileges, and has only the needed SELECT access to existing community and safety source tables. Do not add grants to those source tables as part of this proposal.

Before any route is mounted, an authorized disposable-DB test must prove:

- Runtime cannot insert an event as PUBLISHED or set publication/cancellation state, cannot edit another account's event, and cannot bypass community manager/member rules.
- Concurrent duplicate idempotency claims produce one mutation; same key/different request conflicts; exact replay does not disclose a newer or inaccessible record.
- Account A/B list/detail/RSVP/attendee isolation, private/invite-only membership, both directions of profile blocks, community blocks, inactive/suspended accounts and removed membership.
- RSVP transitions, concurrent upsert, revoked consent, stale ETags, cancelled/started/ended event denial and no RSVP deletion.
- Attendee rows visible only with current active membership, GOING, explicit consent, and block-clear pair; raw user IDs are absent.
- RLS/FORCE RLS, direct table privileges, sequences and function ownership are checked under the actual runtime role.

No live PostgreSQL test, DDL, grant, persistent migration, route dispatch or authenticated runtime acceptance has been performed. There is no disposable Community Events target authorization in this assignment. The proposal contains no collaborative-moment storage or worker.

Attendee-only collaborative moments with a 30-day maximum lifetime, calendar invites, reminders, media sharing, delivery workers, moderation UI, and expiry cleanup remain separately blocked pending privacy/media/retention, staff-authority and schema approval.
