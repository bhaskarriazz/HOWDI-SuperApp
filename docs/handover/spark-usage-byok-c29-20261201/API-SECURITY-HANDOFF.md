# Spark Usage and Connected AI — Backend / Security Handoff

**Status:** Frontend implementation proposal; backend capability unavailable. No backend changes or provider calls were made.

**Source base:** `2c762288e69a5c562cc65edbd83403ae17252240`
**Scope:** Codex Main, Spark API owner, identity/security owner, PostgreSQL/RLS owner, provider-cost owner.

## Verified current contract

`GET /api/v8/spark/status` is authenticated from the bearer session. The source returns provider mode (`provider`, `available`, `real_ai`, `mock`, `label`, `reason`), a quota object (`daily_limit`, `used`, `remaining`, `resets_at`), and existing feature flags. The current quota is a count of messages reserved by `howdi_spark_usage`; the default is 30 messages per Asia/Kolkata day, with a reset instant supplied by the server. The configured daily limit can differ from 30.

`backend/spark-gateway.cjs` currently uses:

- `howdi_spark_usage`: daily message count, input/output characters, failures and cancellations.
- `howdi_spark_conversations` and `howdi_spark_messages`: persistent conversation/message history.
- Atomic message reservation with a transaction-bound PostgreSQL client and a separate rolling per-minute request limit.
- Mock provider by default and an explicitly enabled server-owned Gemini adapter. This Gemini adapter is not a user's personal API account.

The current status contract has no weighted-credit balance, provider token counts, monthly usage report, threshold enforcement, connected-provider state, adult/age eligibility, School Student policy, billing-consent record or BYOK route. The frontend displays the current message quota and marks these other capabilities unavailable. No personal key is collected or transmitted.

## Decisions required before backend or API implementation

1. **Canonical identity and eligibility.** Define the authenticated account identity used for connection ownership. Enforce adult/age verification, School Student exclusion, confirmed-minor exclusion, account status, and explicit billing consent on the server. Unknown age must fail closed. Do not rely on client roles or a client-supplied user ID.

2. **Message quota and weighted-credit versioning.** Decide whether the existing message quota remains separate from a future weighted-credit allowance. Version action weights and multipliers on the server; never derive charges from screen IDs. The proposed 20 weighted credits/day is not active and must not replace the current 30-message API.

3. **Day boundary migration.** The current usage key is an Asia/Kolkata date with midnight IST reset. A future 00:00 UTC policy must define an explicit version/cutover, historical reporting, daylight/timezone semantics and reset DTO. Do not silently change the active day key.

4. **Atomic reservations, idempotency and concurrency.** Specify reservation keys, duplicate-request behavior, transaction boundaries, concurrent requests across tabs/devices, and authoritative remaining balance. Prevent retry races and over-consumption; do not double-count a replay.

5. **Failure, cancellation, partial output and reversal.** Define when reservations are charged for provider failure, timeout, cancellation before/after partial output, client disconnect, moderation block and safe retry. Preserve an audit trail for reversals. A retry must be a distinct user-authorized operation.

6. **Shared provider limits.** Set server-owned global and per-provider daily/monthly rate/cost budgets separately from per-user credits. Define behavior when a shared provider limit is reached without presenting it as user quota exhaustion.

7. **BYOK secret vault and lifecycle.** Approve envelope encryption/key management, server-only secret access, account-scoped ownership, rotation, revocation, deletion, backup/restore handling, retention and incident response. Never return full keys. A masked hint may appear only after authenticated server confirmation.

8. **Provider call boundary.** Require server-only provider calls, fixed provider/host allowlists, redirect policy, bounded timeouts/output sizes, SSRF controls, no arbitrary URL/model passthrough, rate limiting and sanitized provider failures. Provider activation must be explicit; never silently reroute a request.

9. **Usage normalization.** Define a provider-neutral usage record covering input/output/total *reported* tokens and provider/model/period, with explicit treatment for cached, reasoning/thinking, tool, image/audio/video and multimodal classifications. Keep absent usage unknown; do not infer `prompt_tokens + completion_tokens` or display zero when no report exists.

10. **Monthly reporting and threshold semantics.** Define HOWDI-routed usage versus calls made directly by the user. Distinguish advisory warnings from server-enforced hard stops. A true hard stop requires atomic reservations, concurrency control, output limits and authoritative accounting. A frontend-only threshold is not invoice protection.

11. **Billing consent and audit events.** Define exact disclosures and affirmative consent before verification, activation or provider switching. Audit connect, verify, activate, switch, disconnect, revoke, consent change and administrative recovery without logging secrets or prompts.

12. **PostgreSQL ownership and RLS.** Preserve the existing usage/conversation/message tables. If a separate additive weighted ledger is approved, review `howdi_spark_usage_ledger` ownership, non-superuser grants, RLS, constraints, indexes, idempotency keys, migration order, rollback, retention and audit. This proposed table is not present or authorized.

13. **Canonical API and error DTOs.** The API owner must publish versioned DTOs for capability discovery, connection state, verify/activate/switch/disconnect, session usage, monthly usage and threshold policy before the frontend enables those operations. Define authorization, eligibility, consent, provider capability, masked hint, stale version, rate-limit and unavailable errors. No frontend endpoint paths or request fields are assumed here.

14. **Pricing and cost risk.** Identify verified provider/model price sources, currency, effective dates, token classification, cached/tool/multimodal pricing and uncertainty. Show no price prediction without this data. Explain that external API billing is independent of HOWDI and that ChatGPT subscriptions do not provide OpenAI API billing.

## Questions to return to Codex Main / owners

- Is weighted-credit accounting approved as a separate system from message quota? If so, approve its versioning, time boundary and DTO.
- Which age/role/consent authority can securely mark an account eligible? How are School Students and age-unverified accounts handled server-side?
- What secure provider-key vault and server-side request lifecycle are approved?
- Which normalized token-usage DTO and reporting period are canonical?
- Is a threshold advisory only, or is a backend-enforced stop approved? What reservations and output caps support it?
- Which API owner will publish the versioned routes, DTOs, authorization matrix and error contract?
- Which database/security owner reviews grants, RLS, audit, retention and migration sequence?

Until these are resolved and authenticated backend acceptance passes, Connected AI remains disabled, provider usage remains unavailable, and the current daily message quota remains authoritative.
