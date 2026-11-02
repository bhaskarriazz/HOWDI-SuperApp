# Q-012-C6 Website Studio theme-submission API

This addition extends the existing Organisation Website Studio routes and tenant/RLS context. It does not replace the existing draft, catalogue, version or restore APIs.

## Routes

All routes require a signed-in member and an `X-HOWDI-Space` selecting an Organisation in which the session user has the existing capability. A body/query `tenantId`, `userId` or author identity is ignored by the dispatcher; actor and tenant come from the verified session and `resolveSpace` result.

| Method and path | Capability | Result |
|---|---|---|
| `POST /api/v8/org/web/studio/theme-submissions` | `web.edit` | Creates immutable revision 1, `201 {item:{submission,idempotent}}`; requestKey required |
| `GET /api/v8/org/web/studio/theme-submissions` | `web.view` | Lists the caller's own tenant submissions, newest first |
| `POST /api/v8/org/web/studio/theme-submissions/revise` | `web.edit` | Appends an immutable revision from the latest caller-owned revision |
| `GET /api/v8/org/web/studio/theme-submission/versions?code=THM-…` | `web.view` | Lists caller-owned versions in that series |
| `POST /api/v8/org/web/studio/theme-submissions/withdraw` | `web.edit` | Appends a one-time withdrawal record; does not delete history |

Submission fields: `name` (1–80), `category` (the existing eight Website Studio categories), `summary` (20–1000), `licenseBasis` (`original` or `licensed`), `rightsDeclaration: true`, and optional `rightsHolder` (≤120) / `sourceReference` (HTTPS only, ≤300). Licensed submissions require both holder and HTTPS reference. `requestKey` is 8–80 characters from `[A-Za-z0-9._:-]`; revisions also require the latest `code`.

Every response marks `review_state: pending_review`, `price_paise: 0`, `payment: not_available`, and `verified_by_howdi: false`. This endpoint accepts text metadata only: no HTML, CSS, scripts, asset uploads, downloadable theme package, catalogue publication, approval, checkout, award, site publication, domain, DNS or hosting operation exists here. Staff review/approval remains a separate Admin contract and gate.

Errors use the existing Organisation envelope: `400 INVALID_INPUT` / `RIGHTS_DECLARATION_REQUIRED` / `RIGHTS_DETAILS_REQUIRED`, `403 NOT_ALLOWED`, `404 NOT_FOUND`, `409 IDEMPOTENCY_KEY_REUSED` / `REVISION_CONFLICT` / `SUBMISSION_WITHDRAWN` / `ALREADY_WITHDRAWN`, and common `401 SIGN_IN_REQUIRED` / `403 NOT_A_MEMBER`.

## Runtime gate

Migration `0035_org_web_theme_submissions.up.sql` adds append-only submission and withdrawal tables with tenant RLS. `howdi_app` receives SELECT/INSERT and sequence USAGE only; no UPDATE/DELETE grant is added. PostgreSQL migration application, RLS/cross-tenant HTTP checks, race/idempotency verification, and schema-owner/runtime privilege verification remain **NOT RUN** until the approved disposable PG16 environment is available. Node tests cover input and route-contract validation only and are not database acceptance.

Frontend handoff: Claude Code (#67) owns Website Studio integration. The independent source review should verify migration ordering/ownership and API response shape before integration. No other agent handoff or global merge is implied.
