# C28 Admin Application Review Queues — Backend Handoff

**Branch:** `codex/c28-admin-review-queues-20261128`
**Base:** `0477fcc12a4534a9d56c43cb2b58a2cb07b5e7d8`
**Status:** isolated source candidate; not merged, deployed, or database-accepted.

This change extends existing Admin queue APIs using existing tables and public references. It adds no migration, column, public-ID prefix, role grant, or appeal workflow.

## Shared list-query behavior

The Vendor, legacy Worker, V8 Worker, Rider, and Organisation/School lists accept server-side filters and return bounded pages. Common query parameters are `q` (also `search`, at most 100 characters), `status`, `page`, `pageSize` (also `limit`), `sort`, and `order=asc|desc`. Numeric-page queues default to page 1 and 25 rows, and cap pages at 100. The Organisation queue retains its existing keyset `cursor` contract and 50-row maximum; its cursor is bound to status, kind, search, page size, and sort order.

Numeric-page response shape adds:

```json
{
  "status": "success",
  "selectedStatus": "submitted",
  "counts": { "submitted": 4, "info_requested": 2, "approved": 0, "rejected": 0 },
  "pagination": { "page": 1, "pageSize": 25, "total": 4, "totalPages": 1 },
  "items": []
}
```

Counts are computed over all statuses matching the other filters, not just the selected status. Query input is bound as parameters; sort identifiers come from fixed allowlists. Existing row details and decision routes remain authoritative.

## Endpoint contracts

### Legacy Vendor

- `GET /api/admin/vendors/applications`: filters `status=new|in_review|approved|rejected|all`; sort `createdAt|updatedAt|status|businessName`.
- `GET /api/admin/vendors/applications/{applicationCode}`: resolves the persisted HOWDI application reference. Numeric detail lookup remains available for legacy staff consumers, but the response uses the public-reference DTO and omits internal row and converted-vendor IDs.
- `PUT /api/admin/vendors/applications/{applicationCode|legacyNumericId}/status`: retains the existing status transition contract and numeric compatibility. The returned `roleGrantStatus` is separate from application `status`; legacy approval remains `PENDING`/verification until operational requirements pass. Rejection notes use the existing `review_note` field. A missing role-catalog row fails with `503 ROLE_CATALOG_UNAVAILABLE` and rolls the transaction back.
- `review_history` contains existing append-only staff audit decision action, status, and timestamp only; it does not expose staff identities.

### Legacy Worker

- `GET /api/admin/works/applications`: filters `status=new|in_review|approved|rejected|all`; sort `createdAt|updatedAt|status|name`.
- `GET /api/admin/works/applications/{applicationCode|legacyNumericId}` and the existing status PUT retain both reference and numeric lookup. Both return the public-reference DTO without internal Worker/application IDs.
- `roleGrantStatus` is distinct from application status. Rejection reason is stored in the existing `review_note`; absent Worker role catalog fails closed with `503 ROLE_CATALOG_UNAVAILABLE`.
- Existing V8 Worker document routes are the private evidence stream. The legacy table has file-name fields but no verified legacy public document endpoint; do not serve those names as document URLs.

### V8 Worker

- `GET /api/admin/v8/works/applications`: filters `draft|submitted|info_requested|approved|rejected|all`; default is `submitted`; sort `submittedAt|createdAt|updatedAt|status|name`.
- Results include public `public_key`, application `status`, independent `role_grant_status`, and `review_reason` only where the existing applicant-facing decision note is applicable.
- Detail retains its existing `history` and private ID/selfie evidence routes. The role grant is read from existing `roles`/`user_roles`; approval status is not conflated with activation or later suspension/revocation.
- Existing transaction lock, reviewer-independence check, resubmission, and duplicate-decision `409` behavior are unchanged.

### Rider

- New read-only `GET /api/admin/v8/rides/applications`: filters `draft|submitted|info_requested|approved|rejected|restricted|expired|all`; default is `submitted`; sort `createdAt|state|vehicleClass|zone|reference`.
- Returns existing opaque `RA-*` code, current application state/reason, bounded pagination/counts, and review-history action/reason/time from `howdi_ride_events`.
- Unlike the legacy overview GET, this list does not run expiry/reconciliation mutations. Document viewing and decisions continue through the existing detail/document endpoints and transaction protections.

### Organisation and School

- `GET /api/admin/v1/org/applications`: retains `status=applied|under_verification|correction_requested` default `applied`, existing `cursor`, and adds `status=all`, `q`, `kind`, `pageSize<=50`, `order=asc|desc`, and `sort=created_at`.
- Search is restricted to the existing public organisation code and display name. Queue records remain minimal metadata; no representative contact, internal tenant ID, or membership list is added. School applications use the existing Organisation tenant/application records filtered with `kind=school` (or the existing school kind).
- `counts` reflects all existing tenant lifecycle statuses for the selected search/kind. Cursor replay under different filters or order is rejected as `400 INVALID_CURSOR`.
- Existing tenant detail exposes stored evidence/reviews/history. Evidence bytes remain available only through its named-reviewer endpoint, which enforces reviewer independence and logs reads. Tenant transitions retain existing RBAC, expected-status, idempotency and audit rules.

## Authorization and error behavior

- Vendor applications require `vendors.review`, a named staff session, and platform scope.
- Legacy/V8 Worker applications require `works.read` for GET and `works.manage` for writes; application records are platform-scoped and named-staff-only.
- Rider application APIs require `rides.read`/`rides.manage`, a named staff session, and platform scope. Organisation-scoped grants cannot reach global Rider application data.
- Organisation review continues to require a named Admin session and existing `org_reviewer`, `org_supervisor`, or `org_auditor` roles. Only reviewer/supervisor roles see permitted application evidence; existing per-tenant independence and transition checks remain in force.
- Invalid filters/pagination: `400`; absent or malformed application reference: `404`; missing staff session: `401`; missing scope/permission or self-review: `403`; stale/duplicate/illegal decision: `409`; missing role catalogue/reviewer identity/Org readiness: `503` where the existing route contract defines it.
- No Manager grants were created. No database role, schema, grant, or data was changed.

## Lifecycle and known gaps

The contract deliberately keeps `application status` separate from role grant/operational status. V8 Worker, Rider, and Organisation have existing needs-information/correction states and applicant-visible reasons. Legacy Vendor/Worker tables only support their existing `new`, `in_review`, `approved`, and `rejected` decision states; no `needs_information` state or resubmission contract was introduced. Existing organization states include active and suspended; current role grant state is returned separately when the source has it.

Vendor application schema has no verified document/evidence storage or private document endpoint, so the Vendor queue cannot show review documents until that domain supplies an approved existing-schema contract. No synthetic document state is fabricated. Legacy Worker files are not given new public URLs. PostgreSQL integration, real Admin-session acceptance, cross-role deployment acceptance, and the current Admin frontend consumption remain pending.

## CW2 / Antigravity consumption

- Continue to identify every application by returned public reference; numeric legacy lookup remains for existing staff callers but responses are ID-redacted.
- Consume `counts` and `pagination` additively; do not treat `counts` as filtered to the selected status.
- Render `status` and `role_grant_status` as independent fields. `approved` does not imply active/verified workspace access.
- Render `review_reason`/existing detail reason only for the status returned. Do not display role grant state as an application decision.
- For School list rows, request the existing `ORG-*` tenant detail to display correction reason, evidence, and review history.
- Rides can use the new read-only `/applications` route without triggering legacy overview reconciliation.
- Do not add Vendor document buttons until a backend evidence storage/route contract exists.

## Verification scope

Focused Node source and mock tests exercise query normalization, SQL parameter binding, reference redaction, route permissions, Worker queue paging/status counts, Organisation queue filters/cursor metadata, and existing reviewer-safety decisions. These tests do not substitute for PostgreSQL-backed or authenticated Admin browser acceptance.
