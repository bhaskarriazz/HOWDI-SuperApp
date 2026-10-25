# ORG-005 Organisation profile — Zen V2 frontend handoff

**Status:** AUTHORISED by LOCK-013. Frontend capability is missing; UI ownership remains with Claude Main. This handoff describes the current backend contract only. It does not grant visual approval beyond LOCK-013 or prescribe a redesign.

## Contract correction

The path is **`/api/v8/org/domains/profile`**, not `/api/v8/org/profile`. The route is dispatched by the `/domains/` module in `backend/org/org-routes-v8.cjs`. The neighbouring public profile data model does not make this an anonymous/public HTTP endpoint: these member routes require a signed-in account and a resolved active organisation membership.

## Authentication, organisation context and permissions

- Use the signed-in HOWDI session. Select the organisation with the existing `X-HOWDI-Space: ORG-XXXXXX` header (or the existing stored-space selection). Never send a tenant database ID.
- The route resolves membership on every request. A suspended, ended, non-member, or inactive-organisation context is refused by the shared resolver.
- `GET /api/v8/org/domains/profile` requires `structure.view`.
- `POST /api/v8/org/domains/profile` requires `structure.manage`.
- The role's capabilities are server-defined. Do not infer edit access from a client-side role label; use the backend refusal as authority. Current seeded capabilities grant `structure.manage` to Owner; Manager has `structure.view` only.
- Responses contain the public organisation code and profile fields; do not add internal IDs or compliance-document fields to the UI response.

## Request and response shapes

GET (signed in, active selected organisation, `structure.view`):

```http
GET /api/v8/org/domains/profile
X-HOWDI-Space: ORG-ABC234
```

```json
{
  "space": "ORG-ABC234",
  "item": {
    "headline": "Community care in Warangal",
    "about": "...",
    "category_label": "Clinic",
    "city": "Warangal",
    "show_branches": false,
    "published": false,
    "updated_at": "2026-10-25T10:00:00.000Z"
  }
}
```

When there is no saved profile, `item` is `{ "published": false }`.

POST (signed in, active selected organisation, `structure.manage`):

```http
POST /api/v8/org/domains/profile
Content-Type: application/json
X-HOWDI-Space: ORG-ABC234
```

```json
{
  "headline": "Community care in Warangal",
  "about": "A short public description.",
  "category_label": "Clinic",
  "city": "Warangal",
  "show_branches": false,
  "published": false
}
```

Success is HTTP 201 with `{ "space": "ORG-ABC234", "item": <saved-profile> }`. Fields are optional at the service layer. `headline` is limited to 120 characters, `about` to 600; when supplied as non-empty text they must be 1 character or longer. `category_label` is truncated to 60 characters and `city` to 80. Boolean switches are enabled only by literal `true`; omitted/false values save as false for `show_branches` and `published`.

**Explicit clearing:** include a `clear_fields` array naming one or more of `headline`, `about`, `category_label`, and `city`, for example `{ "clear_fields": ["headline", "city"] }`. This clears only those text fields to `null`. A field cannot appear both in `clear_fields` and as a value in the same request; unknown or duplicate names are rejected with HTTP 400 `INVALID_INPUT`.

The semantics are backward-compatible: requests without `clear_fields` keep the old behavior (omitted/null/empty text values leave existing text unchanged, while omitted booleans are saved as false). Requests that include `clear_fields` use patch semantics: only supplied booleans change, omitted booleans and text fields stay unchanged, and omitted/null/empty text values remain no-ops unless named in `clear_fields`.

## Business and privacy rules

- Publishing a regulated organisation is refused with HTTP 409 `NOT_OPERATIONAL` until at least one active, verified operational branch exists. The UI should retain the draft and explain the refusal using the server message.
- The profile write and mandatory `profile.updated` audit append run inside the tenant-scoped transaction. Show success only after the POST succeeds; use the shared onboarding write lifecycle and do not automatically replay an unknown write result.
- This editor is for member-managed public profile data. Compliance evidence, licence numbers and internal IDs are not profile fields.
- The profile row is tenant-scoped by RLS. The table permits public SELECT only for rows marked `published`, while writes remain tenant-scoped. This route itself still requires member authentication and membership; it is not a consumer discovery route.

## Screen state expectations

1. No signed-in account: existing sign-in flow.
2. No selected organisation: use the existing organisation selector; do not guess a tenant.
3. Loading and retryable read failure for GET.
4. No existing row: initialise blank text/category/city, `show_branches=false`, `published=false`.
5. Read-only viewer with `structure.view` but no `structure.manage`: display saved fields and publication state without editable controls.
6. Editable Owner/authorized manager with `structure.manage`: edit, save, and publish/unpublish controls. Preserve draft values on 403/409/5xx/network uncertainty.
7. `NOT_OPERATIONAL` on publish: explain that a regulated organisation needs a verified operational branch; do not claim publication.
8. Save success: render the returned `item`; do not optimistically claim an audit or publish write succeeded.

## Regression and acceptance coverage

Frontend/component tests should cover:

- exact route path, `X-HOWDI-Space` selection, GET hydration, and the no-row default;
- read-only versus editable rendering based on server capability/refusal, not role-name assumptions;
- field limits, legacy boolean defaults, explicit text clearing, and clear-only patch requests preserving omitted fields;
- POST success renders returned server data; timeout/unknown result does not auto-resend or show false success;
- 403 permission refusal and 409 `NOT_OPERATIONAL` preserve the draft and give an actionable message;
- no internal ID or compliance evidence is rendered.

Backend acceptance remains separately required against an isolated PostgreSQL database:

- GET without auth, without membership, with suspended membership, and with a membership lacking `structure.view` is refused;
- POST without `structure.manage` or across another tenant is refused, with no write/audit leakage;
- authorized POST writes only the selected tenant and appends `profile.updated` atomically;
- regulated publish is blocked before branch verification and allowed after an eligible branch is verified;
- another tenant cannot read an unpublished profile through tenant scope, and the public-profile RLS policy exposes only published data;
- failures in required audit persistence roll back profile changes.

Existing backend references: `backend/org/org-domains.cjs` (`getPublicProfile`, `setPublicProfile`); `backend/org/org-routes-v8.cjs` (`/domains/` module dispatch); migration `0032_org_relationships_verification.up.sql` (profile table/RLS); `backend/tests/org-public-profile.test.cjs` (clear semantics) and `backend/tests/org-pg/30-domain-foundations.test.cjs` (regulated publishing, response freshness, permissions, tenant isolation, public RLS and audit rollback).

**Current backend evidence (2026-10-25):** local branch `codex/onboarding-batch-a-audit`, commit `136167fc12101ff588df39680ca827911666afc3`; the full Organisation PostgreSQL suite passed 213 tests, failed 0, and skipped 5 CI-dependent tests. The showroom profile permissions/RLS/audit-rollback test passed separately (1/1). The full School PostgreSQL suite passed 53/53. These results do not provide ORG-005 browser evidence.

**Visual reference:** No screen-specific ORG-005 approved frame or accessible proof image was found in the current source/tracker. Follow the existing Zen V2 primitives in `apps/customer/src/v8/zen/ZenKit.jsx` (`ZPage`, `ZCard`, `ZField`, `ZInput`, `ZBtn`, `ZNote`) and the organisation selection/loading shell in `apps/customer/src/v8/zen/home/extra/org.jsx` (`Frame`). `apps/customer/src/v8/zen/home/extra/orgRegister.jsx` is a useful implementation reference for the existing organisation lifecycle and write-status patterns. It is not an approved ORG-005 visual. Do not copy its approval status or the unapproved proposal labels in adjacent organisation screens as ORG-005 authority.

Frontend implementation and browser verification remain with Claude Temporary. This handoff grants no permission to change backend contracts, redesign screens, or close the outstanding S1/S2 acceptance gates.
