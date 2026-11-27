# C28 Worker application lifecycle increment

Base: `f30b81a3527710acd1ffe87b1c9a9850345ad1cd`. This covers the V8 Worker application part of C28-03 and C28-06. The Stage 3 endpoints and legacy routes coexist and need separate acceptance.

## CW2 API contract

| Route | Authority and behavior | Expected refusal |
| --- | --- | --- |
| `GET /api/v8/works/application` | Active applicant session. Returns the caller's application, completeness, editability, status, masked/limited identity fields, and review history. | `401 SIGN_IN_REQUIRED` |
| `PUT /api/v8/works/application` and `POST /api/v8/works/application/document` | Own editable draft with public handle. Draft fields and metadata update together. Private documents cannot change once submission has won the row lock. | `409 NEED_HANDLE`, `409 LOCKED`, `400 VALIDATION` or media error |
| `POST /api/v8/works/application/submit` | Active applicant session. An owned, complete draft or information request becomes `submitted`. The pending Worker role, application timestamp and history are stored in the same transaction. | `400 INCOMPLETE`, `409 INVALID_STATE`, `503 ROLE_CATALOG_UNAVAILABLE` |
| `POST /api/admin/v8/works/applications/{WAP}/decide` | Protected Admin permission. `approve` requires identity, selfie and skill checkboxes, a complete locked application, an active applicant and valid selected services. The worker, services, hours, active role and application decision history commit together. `reject` and `request_info` need a reason. | `400 CHECKS_REQUIRED`, `400 REASON_REQUIRED`, `409 CHANGED`, `409 APPLICATION_INCOMPLETE`, `409 APPLICANT_UNAVAILABLE`, `409 SERVICE_UNAVAILABLE`, `503 ROLE_CATALOG_UNAVAILABLE` |

Sample illustrative response fields after accepting a submission:

```json
{
  "application": {
    "public_key": "WAP-A1B2C3D4E5F6",
    "status": "submitted",
    "editable": false,
    "missing": []
  }
}
```

Read the returned application again after any conflict. Do not show a submitted Worker as active. Keep the application reference `WAP-…`, approved worker reference `WRK-…` and public `@handle` separate. Only the Admin decision's successful approval response includes `worker: { "ref": "WRK-…" }`. Never use a reference or handle to select a session owner.

## Remaining packets and integration

- **C28-03 partial.** This closes V8 Worker submit/approval atomicity for an existing application. Independent initial draft creation, broader application transition policy, expiry, appeal, and legacy route reconciliation need separate ownership-aware work.
- **C28-04 partial.** `works-v8-support.cjs` already has typed public references. Stage 3 applicant acknowledgements project a public application code and status. The legacy Vendor Admin serializer still returns database IDs and direct contact details and changes status through a numeric route. Replace that pair with an opaque reference contract and reviewed DTO together with CW2. The Vendor progressive route uses a time-derived code and must be reconciled with canonical issuance before claiming collision-safe coverage.
- **C28-05 partial.** Stage 3 Vendor draft and transactional submit exist. `vendor-activation.cjs` can supply the approved seller workspace profile idempotently with KYC pending, payout unconnected and storefront offline. Corrections, owner-visible history, reference replacement and live review acceptance remain open.
- **C28-07 partial.** `rides-v8.cjs` already handles driver application data, private evidence review, time-limited documents, decision audit, driver restriction and preview matching. Review privileged route scope and run the restricted pilot acceptance before any dispatch or deployment claim.

Integrate only the Worker module, focused regression suite and this handoff. Require platform-scoped staff grants for the platform-wide Worker queue and private document family before admitting those routes to Admin ingress. Fixture tests simulate row state and transaction failure; verify real row contention, PostgreSQL privileges for the application/account/service locks, case and file access, and independent staff/applicant journeys on an explicitly approved disposable database. Existing money, migration and release holds remain.
