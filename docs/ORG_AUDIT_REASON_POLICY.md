# Organisation OS — audit reason privacy policy (Admin API contract 1.1)

Applies to organisation lifecycle transitions (`POST /api/admin/v1/org/tenants/{code}/transitions`) and to every place
a transition reason is returned (`GET /tenants/{code}` history and `GET /tenants/{code}/audit` events).

## Policy

1. **Controlled reason codes only.** A transition must carry `reason_code`, one of the codes listed for its target
   status (below). Each code is only valid for its own target.
2. **No free text.** A request that sends `reason` (free text) is refused with `400 FREE_TEXT_REASON_NOT_ACCEPTED`,
   even if it also sends a valid code. Nothing is written: no status change, no audit event.
   Reason: the audit trail is append-only and cannot be edited or erased, and free text cannot be reliably screened for
   names, phone numbers, e-mail addresses, ID numbers or addresses.
3. **Validation.** A missing code gives `400 REASON_REQUIRED`; an unknown code, a code for another target, or a
   non-string value gives `400 INVALID_REASON_CODE`. The refused value is not echoed back.
4. **Same output rule everywhere.** Both the organisation history and the audit trail return only `reason_code`, and
   only when it is a listed code valid for that event's target status (`publicReasonCode`). Stored free text — legacy
   `reason` fields or anything else written into an event's detail — is never returned. Invalid codes return `null` /
   are omitted.
5. **Idempotent replays** must repeat the same `reason_code`; a different code with the same Idempotency-Key is
   `409 IDEMPOTENCY_CONFLICT`.

## Codes by target status

| Target status | Codes |
|---|---|
| under_verification | `review_started`, `correction_received` |
| correction_requested | `documents_incomplete`, `documents_unreadable`, `details_mismatch` |
| approved | `documents_verified` |
| rejected | `ineligible_business`, `documents_invalid`, `duplicate_application`, `applicant_withdrew` |
| provisioned | `workspace_provisioned` |
| handed_over | `handover_completed` |
| active | `activation_confirmed`, `suspension_resolved` |
| suspended | `policy_violation`, `owner_request`, `security_concern` |
| closing | `owner_request`, `policy_violation`, `inactivity` |
| closed | `closure_completed` |

The list lives in `backend/org/org-tenants.cjs` (`REASON_CODES`, frozen). Adding a code is a code change reviewed like
any other; codes are short snake_case words and may never contain personal data.

## Contract change

Admin API contract moves from `1.0` to `1.1`: `reason` → `reason_code` in the transition body and in history entries.

Contract 1.1 also fixes the transition success shape (founder decision D1): the response is
`{ "status": "success", "code": "ORG-…", "tenant_status": "<lifecycle status>", "audit_seq": "<n>", "replayed": <bool> }`.
`status` is always the response envelope (`success` or, on errors, `error`); the organisation's lifecycle state is
`tenant_status`. An idempotent replay returns the same body with `replayed: true`.

The central HOWDI Admin application (Codex Main) must send `reason_code` and display codes with its own labels.

## Tests

RP1–RP6 (`backend/tests/org-pg/09-batch2.test.cjs`; RP6 = the D1 success shape), X6–X8 (`08-remediation.test.cjs`) and S6 on the actual server
(`server/actual-server.test.cjs`): free text with e-mail, phone, name, Aadhaar-style and address text is refused and
never stored; planted stored free text and invalid codes are never returned by history or audit; both endpoints agree
for every event.

## Known limitation

The organisation display name and the applicant's chosen organisation name are business names shown to reviewers; they
are not covered by this policy.
