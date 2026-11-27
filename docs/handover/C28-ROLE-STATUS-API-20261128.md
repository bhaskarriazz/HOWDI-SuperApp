# C28 Role Status and Application Reference API

Review branch: `codex/c28-role-status-references-20261128`
Base: `795283c99d3138153f6b6184c2f94e7f892830d0` (Antigravity C28 integration checkpoint)
Runtime status: source and hermetic tests only; no PostgreSQL or authenticated runtime acceptance was run.

## Changed files

- `backend/server.js`
- `backend/my-howdi-role-status.cjs`
- `backend/my-howdi-role-application-policy.cjs`
- `backend/admin-application-review-safety.cjs`
- `backend/admin-route-policy.cjs`
- `backend/works-v8-onboarding.cjs`
- `backend/learn-v8.cjs`
- `backend/tests/my-howdi-role-status.test.cjs`
- `backend/tests/admin-public-application-reference.test.cjs`
- `backend/tests/admin-application-review-safety.test.cjs`
- `backend/tests/admin-platform-scope.test.cjs`
- `backend/tests/works-v8-onboarding-state.test.cjs`
- `docs/handover/C28-ROLE-STATUS-API-20261128.md`

## Customer role-status endpoint

`GET /api/my-howdi/roles` requires an active HOWDI Customer session. The server resolves the account from the verified session; the request has no user/account selector. Anonymous requests return `401`. Backing-store failures return a fixed `503 ROLE_STATUS_UNAVAILABLE` response without exposing database diagnostics.

The established `roles` array remains present. Each matching role may now include an `application` summary. The additive top-level `applications`, `memberships`, and `applicationSources` fields provide application records and organisation spaces without exposing database IDs.

```json
{
  "status": "success",
  "roles": [{
    "code": "WORKER",
    "status": "NEEDS_INFORMATION",
    "application": {
      "role": "WORKER",
      "status": "needs_information",
      "sourceStatus": "info_requested",
      "publicReference": "WAP-A1B2C3D4E5F6",
      "referenceType": "application",
      "requestedAt": "2026-11-01T00:00:00.000Z",
      "updatedAt": "2026-11-02T00:00:00.000Z",
      "decidedAt": null,
      "reviewProgress": { "stage": "info_requested", "updatedAt": "2026-11-02T00:00:00.000Z" },
      "correctionRequired": true,
      "reviewerReason": "Please provide a clearer identity document.",
      "approved": false,
      "activated": false,
      "resubmissionEligible": true,
      "nextAction": { "code": "provide_corrections", "destination": { "area": "works", "view": "become" } }
    }
  }],
  "applications": [],
  "memberships": [{ "publicOrganisationCode": "ORG-EXAMPLE", "kind": "school", "role": "OWNER", "roleLabel": "Owner", "active": true }],
  "applicationSources": { "rider": "available", "learn": "available", "organisation": "available" },
  "publicIdentity": "example_handle",
  "internalIdentityExposed": false
}
```

Application `status` values are `draft`, `pending_review`, `under_review`, `needs_information`, `approved`, `active`, `rejected`, `suspended`, `revoked`, `expired`, `withdrawn`, or `unknown`. `approved` describes the application decision; `activated` is true only when the domain state and active role grant both support access. Unknown application state maps to the role-level `UNKNOWN` state, not `AVAILABLE`. A rejected/needs-information reason is returned only where the existing applicant contract marks it visible. Private reviewer notes and reviewer identity are not included.

`nextAction` is one of `continue_application`, `provide_corrections`, `resubmit_application`, `complete_verification`, `await_review`, `open_workspace`, or `null`. It is null for suspended/revoked grants, ineligible resubmission, unknown states, and sources without a verified destination. An expired application can only return `resubmit_application` when the existing domain source explicitly marks it resubmittable. The API does not create an appeal flow or infer permissions from the requested role.

`applicationSources` reports `available`, `schema_unavailable`, `reference_registry_unavailable`, or `not_configured` for Rider, Learn, Organisation, Vendor, Worker, and Teacher profile/reference sources. A missing optional table is surfaced as source state; connection, permission, or protocol failures fail closed with `503`.

## Existing reference families

| Domain | Persisted public reference | Operational ID treatment |
| --- | --- | --- |
| Vendor | Existing `howdi_vendor_applications.application_code` values (`HOWDI-VA-*`, and older stored `HOWDI-*`) | Vendor profile/code remains separate from the application reference. |
| Worker | Existing legacy `HOWDI-WA-##########`; V8 registry reference `WAP-12-hex` when present | Worker code/profile is separate from the application reference. |
| Teacher / Institute / Startup | Existing `RAP-12-hex` from `howdi_v8_refs2` for `howdi_v8_role_apps` | No new reference prefix or role grant is created. |
| Rider | Existing `howdi_ride_applications.code` (`RA-*`) | Driver operational status remains separate; `available` is not treated as an application reference. |
| Organisation / School | Existing tenant `public_code` is returned as `publicOrganisationCode` | This is a public organisation/tenant selector, not a distinct application reference or membership ID. No new application prefix is inferred. |

Admin compatibility is additive. New public-reference detail paths are `GET /api/admin/vendors/applications/{applicationCode}` and `GET /api/admin/works/applications/{HOWDI-WA-##########}`. Legacy Vendor/Worker status paths accept either their old numeric key or existing persisted public reference at `PUT .../{reference}/status`; numeric paths retain their prior response DTO, while public-reference responses omit internal application/profile IDs. These paths remain under existing Admin RBAC middleware and use bound database parameters. Absent references return `404 APPLICATION_NOT_FOUND`.

The legacy queue endpoints `GET /api/admin/vendors/applications` and `GET /api/admin/works/applications` still return the pre-existing numeric `id` in list rows, and their decision endpoints still accept numeric IDs for existing consumers. This batch preserves that compatibility. Admin consumers should migrate to public-reference detail/decision routes before the legacy numeric contract can be retired; that retirement is not included here. V8 Works/Learn queues and detail/decision routes already use `WAP-*` / `RAP-*`. Organisation review uses its tenant `public_code` with existing tenant-scoped authorization. Rider Admin review has a separate existing route/contract; no new route or prefix was added. Teacher legacy profile decisions still key on the internal UUID, while V8 Teacher role applications use `RAP-*`; the contracts remain distinct.

Existing V8 Admin routes remain authoritative for `WAP-*` and `RAP-*` decisions. Legacy numeric Teacher profile actions still use a UUID profile key; the profile UUID is not rebranded as an application reference. The public application reference and the legacy operational Teacher profile key remain distinct.

Legacy Vendor/Worker status transitions now accept decisions only while the locked source row is `new` or `in_review`; terminal/unknown states return `409 APPLICATION_ALREADY_DECIDED`. This prevents repeat decisions through those legacy paths. Their `howdi_staff_audit` decision records are inserted in the same transaction as the status change, keyed by the existing public application reference. Legacy Teacher profile decisions also add a same-transaction staff audit event keyed by the existing operational Teacher reference. Domain-specific resubmission remains in the existing application flows rather than reopening a decided record.

## Review independence and transitions

The existing `admin-reviewer-link.cjs` identity resolver is now used before Vendor, Worker and Teacher legacy decisions, and before V8 Learn and Works application decisions. It compares the authenticated Admin session against the applicant’s current and historical linked Customer identities. A match returns `403 REVIEWER_CONFLICT`; an unavailable identity lookup returns `503 REVIEWER_INDEPENDENCE_UNAVAILABLE`. The identity must be verified server-side; request-body actor/user IDs are ignored.

Existing V8 Learn/Works decisions retain their row locks and state guards; invalid/repeated decisions return `409`. Existing Organisation review uses its own reviewer-independence check and RLS-scoped applicant projection. Existing Rider review uses its own staff identity check. Their domain policies are unchanged.

The new checks do not add grants, tables, or migrations. No generic appeal route is introduced. The legacy vendor/worker admin APIs still support the domain’s existing `new`, `in_review`, `approved`, and `rejected` vocabulary; the V8 Worker/Learn and Rider APIs own their existing correction/resubmission paths.

## CW2 consumption notes

- Keep `state.capabilities` limited to active capabilities. Use `applications` for pending or needs-information workflows.
- Do not infer activation from `approved`; require `activated === true` before opening an active workspace.
- Preserve `publicReference` as an opaque string. Never use public username, operational profile code, `publicOrganisationCode`, or a client-supplied ID as an account key.
- If `correctionRequired`, display the applicant-visible `reviewerReason` when non-null and route using `nextAction.destination`; do not generate a new status or appeal action.
- Treat `applicationSources` unavailable states as “not available in this runtime”, not “no application exists”.
- Organisation applications have no distinct application reference in the verified existing source. Display `publicOrganisationCode` separately; do not use it as a membership identifier.

## Remaining C28 decisions and acceptance blockers

- `howdi_staff_grants` stores revocation but has no grant `expires_at` column. Automatic expiry for individual Manager/Operations grants cannot be represented by the current source schema. Any expiry field/policy requires database-owner and Founder review; no migration was added.
- Manager/Operations authorization continues to be explicit action-and-scope grants. No new Manager template or grant was created.
- Light/Dark preference persistence remains client preference behavior in the inspected source; no authoritative personal theme column/API was found. Server persistence needs a separate approved schema/contract; no frontend or migration change was made.
- Organisation/School has a public tenant code but no distinct application reference in the verified contract.
- Legacy Admin Teacher profile operations continue to use the operational profile UUID. V8 role applications use `RAP-*` references. No mapping from a profile UUID to an application reference was invented.
- Legacy Admin decision paths retain older DTO/status conventions distinct from V8 event history. This batch adds reviewer-conflict protection and transaction-bound staff audit rows; it does not unify all domain audit/RBAC models.
- No restricted PostgreSQL credentials/target were provided for this round. Account A/B, tenant A/B, grants, RLS, database-unavailable ACL behavior, and actual authenticated Admin decision acceptance remain pending approved disposable-PostgreSQL execution.
- Protected migrations `0036` and `0045` remain held; `MONEY_DISABLED=true` is unchanged.

## Focused source test command

```powershell
node --test --test-timeout=30000 `
  backend/tests/my-howdi-role-status.test.cjs `
  backend/tests/admin-public-application-reference.test.cjs `
  backend/tests/admin-application-review-safety.test.cjs `
  backend/tests/admin-platform-scope.test.cjs `
  backend/tests/my-howdi-role-application-policy.test.cjs `
  backend/tests/vendor-application-reference.test.cjs `
  backend/tests/works-v8-onboarding-state.test.cjs `
  backend/tests/admin-approval-integrity.test.cjs `
  backend/tests/org-membership-security.test.cjs
```

These are hermetic source/unit/fixture tests, not database or external authenticated acceptance.

Final focused verification: six `node --check` commands passed, `git diff --check` passed, and the focused Node suite completed **72/72 passing** (0 failed, 0 skipped).
