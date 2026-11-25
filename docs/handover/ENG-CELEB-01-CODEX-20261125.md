# ENG-CELEB-01 — Codex owner API handoff

Source candidate: `codex/celebrate-events-backend-20261125` (isolated from the primary checkout). Policy reference: `backend/connect-celebrations.cjs`. CW2 contract inspected from frontend commit `09db537c364ca65b62838db9de293b2f53df8990`.

## Exact owner DTO and version bridge

`GET /api/v8/me/important-dates` returns `200 { "items": OwnedOccasion[] }`. Each item contains `ref`, `type`, `label`, `recurrence`, `month`, `day`, `year`, `time_zone`, `audience`, `share_consent`, `wishes_enabled`, `reminders_enabled`, numeric `version`, and strong `version_etag`. The version is scoped to that one item; internal account and row IDs are never returned.

Example: `{"ref":"oc_AAAAAAAAAAAAAAAAAAAAAA","type":"birthday","label":null,"recurrence":"annual","month":2,"day":29,"year":null,"time_zone":"Asia/Kolkata","audience":"only_me","share_consent":false,"wishes_enabled":false,"reminders_enabled":false,"version":1,"version_etag":"\"ocv1-1\""}`.

CW2 should retain a map from the raw list response: `Map(item.ref -> item.version_etag)`. Its `resolveOwnerVersion(ref)` callback returns that map entry. This is required because `CelebrateToday`'s `loadOccasions()` intentionally filters version fields from the editable display model, and its editor cannot derive a per-record `If-Match` token from the list-level response ETag. Create/update responses additionally set the HTTP `ETag` header; updates require the same strong value in `If-Match`.

Writes use the existing frontend DTO fields and UUIDv4 `Idempotency-Key`. POST returns `201 {occasion}`; PUT returns `200 {occasion}`; DELETE is a soft delete returning `204`. Exact retries replay the original result; key reuse for different input returns `409 IDEMPOTENCY_KEY_REUSED`. Missing If-Match is `428 ETAG_REQUIRED`, malformed/weak ETags are `400 INVALID_ETAG`, stale ETags are `412 ETAG_MISMATCH`, and another account's, deleted, or unknown reference is `404 OCCASION_NOT_FOUND`.

## Safe scope and current serving state

The candidate derives `owner_user_id` only from the verified active Customer Bearer session, fences the response against a changed/revoked session, validates the existing policy's five types/date/time-zone rules, and returns private-only data. It rejects non-private audience, positive share consent, wishes, and reminders. No sharing, wishes, reminders, notices, or notification dispatch are implemented by this owner slice.

The route is wired in `backend/server.js` but `enabled: () => false` is hard-coded. It therefore returns `503 IMPORTANT_DATES_UNAVAILABLE` after authentication and performs no database query in the serving configuration. Do not set an environment variable to enable it. SQL in `backend/schema-proposals/celebrate-owner-v1.sql` is review-only and unapplied. No live PostgreSQL/RLS/concurrency test has been run.

For browser integration, the server CORS response permits `If-Match` and exposes `ETag`. Keep the frontend `ownerApiReady` false until the approved schema exists, database acceptance passes, and the deployed/mounted API is verified. This source test does not constitute authenticated runtime acceptance.
