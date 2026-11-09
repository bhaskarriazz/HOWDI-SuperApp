# Q-012-E secure Contact inquiry contract

## Existing API assessment

No existing public API is suitable. Organisation contact-code endpoints are verification flows, School invite contact endpoints are invitation flows, and Connect contact routes are messaging permissions—not support inquiry intake. Reusing any of them would mix authorization, retention and abuse semantics.

## Proposed endpoint (not implemented)

`POST /api/v8/support/inquiries`, with guest and signed-in requests accepted. Identity is derived from the HOWDI session when present; the body never accepts a user ID, account ID or staff ID. A guest receives a generic request reference only after the operational destination is configured.

Body: `category` from `account|safety|privacy|technical|feedback`, `subject` 1–120 characters, `message` 1–2000 characters, optional `reply_email` validated and normalized, and `consent` exactly `true`. No attachments, credentials, OTPs, payment data or confidential financial information.

The endpoint needs an owner-approved destination, privacy notice, retention/deletion policy, CSRF/Origin policy, abuse rate limits (`429` plus bounded `Retry-After`), request timeout, idempotency key/hash behavior, and an append-only audit/reference record. Status lookup must be authenticated, account-scoped and separately authorized; references must not reveal tenant or sequential IDs. Logs must redact message, email and tokens.

Because destination ownership and retention are unresolved in Issue #73, no route, table, migration or provider integration was added. The current UI remains honest and does not claim delivery. Implementation requires a separate exact-file and operational approval.
