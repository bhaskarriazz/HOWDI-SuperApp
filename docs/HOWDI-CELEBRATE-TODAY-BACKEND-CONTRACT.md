# Celebrate Today backend contract

CELEB-01 has a tested backend policy in `backend/connect-celebrations.cjs`. The routes below are reserved for review. Storage, dispatch and authenticated acceptance remain blocked.

## Source and authorization

Use the active Customer session for the actor and read current relation facts from trusted server-side queries. The follow table `howdi_connect_follows` identifies follower → following. Close friends are owner → member in `howdi_connect_close_friends`. Reuse bilateral profile blocks, private-profile visibility and the contact permission logic in `backend/server.js` (`K5E_BLOCKED_BETWEEN_SQL`, `k5ePrivateProfileOkSql`, and `connectCanContact`). Read both account statuses from `users` and the public handle from `howdi_connect_profiles.public_username`.

`howdi_connect_profile_disclosures` and migration `0041` cover profile-specific birthday display. Existing visibility on that record grants no CELEB-01 consent. CELEB-01 accepts a separately opted-in month/day for birthdays and does not collect birth year. Imported or self-reported birthdays are unsuitable for deciding age eligibility. Never use a browser-supplied actor ID, reachability decision, age or rate assertion.

| Policy input | Trusted source |
| --- | --- |
| `viewer`, `owner` | Active Customer session plus active owner record. Internal bigint IDs are strings. `socialSharingEligible` for both participants must come from approved account safety policy. |
| `occasion` | Owner-bound canonical record, with unique random `oc_` reference (16 random bytes encoded as 22 Base64url characters), `deleted_at`, and explicit `sharing_state`. Only approved, actively consented sharing is externally visible. |
| `pair` | Bilateral block and mute checks, owner private-profile visibility, directional accepted follows, owner's close friends, owner's contact permission and separate wish contact eligibility. A missing safety decision denies access. |
| `now`, `recipientPreferences` | Trusted server time, recipient's canonical timezone and consent, existing notification quiet-hour fields. Normalize SQL TIME to `HH:mm`. Invalid or missing quiet-hour details deny dispatch. |

`followers` means the viewer follows the owner. `following` means the owner follows the viewer. `mutual` requires both edges. `public` currently means any eligible signed-in viewer. Guest discovery requires a separately reviewed policy covering account and minor restrictions. All audiences remain bounded by private-profile rules. Missing, inaccessible and deleted references use the same response.

## Proposed v1 HTTP operations

All responses containing occasion data use `Cache-Control: private, no-store`. An authenticated private editor sees only that session's records.

| Operation | Request | Successful response |
| --- | --- | --- |
| GET `/api/v8/me/important-dates` | Session only | `{items: OwnedOccasion[]}` |
| POST `/api/v8/me/important-dates` | Write DTO and `Idempotency-Key` | HTTP 201 `{occasion: OwnedOccasion}` |
| PUT `/api/v8/me/important-dates/:ref` | Full replacement, `If-Match`, `Idempotency-Key` | HTTP 200 `{occasion: OwnedOccasion}` |
| DELETE `/api/v8/me/important-dates/:ref` | `If-Match`, `Idempotency-Key` | HTTP 204 |
| GET `/api/connect/celebrate-today` | Session and server-controlled cursor | `{items: SharedOccasion[], next_cursor}` |
| POST `/api/connect/celebrate-today/:ref/wishes` | Allowlisted greeting key only and `Idempotency-Key` | HTTP 201 `{status: "recorded"}` after durable acceptance only |
| PUT `/api/v8/me/important-dates/preferences` | `{occasion_notices_enabled: boolean}` | HTTP 200 with durable preference and existing quiet-hours behavior |

Write DTO fields are `type`, `label` (custom milestone only), `recurrence` (`annual` or `once`), integer `month` and `day`, `year` (one-time only), IANA `time_zone`, `audience`, `share_consent`, `wishes_enabled`, and `reminders_enabled`. Supported types are `birthday`, `anniversary`, `graduation`, `certification`, and `milestone`. Defaults are private, annual and opt-outs. A timezone determines the owner's day for the occurrence. February 29 matches only in leap years. Store labels as text. Sharing custom milestone text requires an approved moderation decision.

`OwnedOccasion` adds the opaque `ref` to the normalized fields. `SharedOccasion` contains only `ref`, `handle`, `type`, `label`, `month`, `day`, and `is_mine`. Expose the version as the editor's ETag. Keep timezone, year, underlying identifiers and audience membership out of shared cards. Handle invalid writes as 400, `SIGN_IN_REQUIRED` as 401, `OCCASION_NOT_FOUND` as 404, `WISH_NOT_ALLOWED` as 403, stale version or conflicting replay as 409, `WISH_RATE_LIMIT` as 429 and unavailable dependencies as 503. UI states remain unavailable until the mounted API is verified.

## Storage and dispatch gates

- Review an unapplied schema with owner FK, opaque reference uniqueness, version, explicit consent/privacy, removal status and an occurrence component constraint. The app role requires only the operations established by the reviewed design. No request should create schema automatically.
- Persist a scoped command key with a canonical request hash and completed mutation result atomically. Compare body/method/target/version on replay. Recheck current account authorization before returning any replay. Treat a different request under the same key as a conflict.
- Store wish and notice reservations under unique keys for the actor/recipient, occasion and local occurrence date. Rate limiting needs atomic durable counters. A wish must recheck the current audience, blocks, mutes, active status, contact settings and minor restrictions before insert and delivery. Public share consent does not grant contact permission. Until supported, no wishes or notices leave the system.
- The current general account safety sources do not establish two required facts here. The owner and viewer need authoritative eligibility for minor-safe sharing, and a server-side pair mute/message eligibility contract must cover this feature. Existing DM/contact permission is one necessary input. A Vibe-specific mute table does not alone settle Connect-wide semantics. Until those are provided, the module denies external projection or contact when any required fact is unknown.
- Use a reviewed notification outbox. Claim pending unique reservations transactionally, recheck opt-in and local quiet hours immediately before dispatch, and suppress work after opt-out, deletion, visibility changes or occurrence closure. Owner reminders and notices to eligible viewers honor the recipient's timezone. The source policy sends no notifications. A deduplication key must survive worker restart or timezone changes for the same local occurrence date.
- Removal makes the record invisible immediately and cancels pending wishes/notices. Audit operation, actor, time and result in access-restricted storage. Omit date, label, wish text and audience members from logs and general audit responses. Before mounting, approve retention for audit, abuse counters and idempotency, plus purge behavior for occasion and derived records.

Focused checks use `node --test backend/tests/connect-celebrations.test.cjs`. PostgreSQL acceptance requires a verified disposable target, approved schema, resolved age/mute/eligibility sources and concurrent wish/notice/deduplication tests. This contract creates neither database objects nor scheduled work.
