# FIN-CTRL-02 Finance Runtime Candidate — 28 November 2026

Base: `e1bb203193c8b97161610e057d2c560fcf39df1a`
Candidate branch: `codex/fin-ctrl-02-runtime-20261128`
Money control: `MONEY_DISABLED=true` is required; this candidate never creates a payable, activates a rate/coupon, posts a ledger entry, or calls a provider.

## Status

The source candidate adds an unmounted Admin draft API module, a PostgreSQL persistence adapter, a review-only storage/privilege proposal, and a process-local coupon reservation fixture model. The route remains blocked unless all of the following hold: non-production, `MONEY_DISABLED=true`, `HOWDI_FINANCE_DRAFT_API_ENABLED=1`, and an injected exact-disposable-target verifier returns true. No server route wiring or SQL execution was performed. Admin MFA Issue #140 and database-owner/Customer DB Issue #142 remain release gates; Finance runtime acceptance is therefore **BLOCKED**.

The existing F01–F08 UI is preserved. In particular, current F07/F08 controls and records remain local-only in the React UI. No UI changes were made because the runtime authorization and database gates have not passed.

## Draft API contract (unmounted)

All endpoints require a named Admin staff session, fresh MFA (five-minute step-up), explicit active global action grant, and no tenant/organisation scope. `admin-staff.cjs` route gating must run before the handler. The route module re-resolves the session and grant across async work. Responses are `Cache-Control: private, no-store`; internal numeric staff IDs/session IDs are not included in API DTOs.

### Pricing policies — F08

Base: `/api/admin/finance/pricing/drafts`

| Method/path | Required action | Request/behavior |
|---|---|---|
| `GET` base or `GET /:publicRef` | `finance.pricing.read` | Bounded list/detail; list supports `status`, `limit` (1–100), opaque cursor. |
| `POST` base | `finance.pricing.draft` | Body is the existing `toChargePolicyDraftDto()` shape; requires `Idempotency-Key`. Creates `DRAFT`, version/revision 1. |
| `PUT /:publicRef` | `finance.pricing.draft` | Full replacement candidate; requires current `If-Match` and `Idempotency-Key`; maker-only while `DRAFT`. |
| `POST /:publicRef/submit` | `finance.pricing.draft` | Empty body; maker submits to review. |
| `POST /:publicRef/review` | `finance.pricing.review` | `{ decision: "PASS_TO_APPROVER" }` or `{ decision: "REQUEST_CHANGES", reason }`. Maker cannot review. |
| `POST /:publicRef/resubmit` | `finance.pricing.draft` | Maker resubmits a corrected payload after a reviewer requests changes; requires the current ETag and idempotency key. |
| `POST /:publicRef/approve` | `finance.pricing.approve` | `{ decision: "APPROVE_INACTIVE" }` or `{ decision: "REJECT", reason }`. Maker and reviewer cannot approve. Approval remains inactive. |

### Coupons — F07

Base: `/api/admin/finance/coupons/drafts`

| Method/path | Required action | Request/behavior |
|---|---|---|
| `GET` base or `GET /:publicRef` | `finance.coupon.read` | Bounded list/detail. |
| `POST` base | `finance.coupon.create` | Body is the existing `toCouponDraftDto()` shape; requires `Idempotency-Key`. |
| `PUT /:publicRef` | `finance.coupon.edit` | Full replacement candidate; current `If-Match` and idempotency key required; maker-only while `DRAFT`. |
| `POST /:publicRef/submit` | `finance.coupon.create` or `finance.coupon.edit` | Empty body; existing maker submits. |
| `POST /:publicRef/resubmit` | `finance.coupon.edit` | Existing maker resubmits a corrected payload after a reviewer request. |
| `POST /:publicRef/review` | `finance.coupon.review` | Same decision/reason shape as pricing. |
| `POST /:publicRef/approve` | `finance.coupon.approve` | Inactive approval or rejection; no redemption enablement. |
| `POST /:publicRef/pause` | `finance.coupon.pause` | Records `PAUSED_INACTIVE`; no active coupon is represented by this source. |

Success DTO:

```json
{
  "status": "success",
  "draft": {
    "publicRef": "FPR-<32 uppercase hex characters>",
    "kind": "pricing",
    "status": "DRAFT",
    "activationState": "INACTIVE",
    "version": 1,
    "revision": 1,
    "payload": {},
    "reviewReason": null,
    "approvalReason": null,
    "createdAt": "<ISO-8601>",
    "updatedAt": "<ISO-8601>"
  }
}
```

`ETag` format is `"fin-<publicRef>-r<revision>"`. Mutations require that exact current ETag and an `Idempotency-Key` of 16–128 bounded characters. A repeated key and identical payload returns the original response; reuse with a different payload is `409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`.

Common errors: `401 ADMIN_SESSION_REQUIRED`; `403 PLATFORM_FINANCE_GRANT_REQUIRED`/maker-checker denial; `404 NOT_FOUND`; `409 VERSION_CONFLICT`, invalid transition, or duplicate code; `412 ETAG_RESOURCE_MISMATCH`; `428 IF_MATCH_REQUIRED`; `503 FINANCE_RUNTIME_BLOCKED`/storage unavailable. Payload validation failures use `400` with stable domain codes. Unknown runtime failures are generic `503` and do not expose database details.

## Persistence / authorization proposal

`proposals/FIN-CTRL-02-runtime-storage.sql` is review-only and outside migration discovery. It proposes append-only versions and audit records, persistent idempotency response records, `SERIALIZABLE` transaction handling, FORCE RLS, a non-login `howdi_finance_owner`, and server-verified Admin session + active global grant + fresh MFA checks. It has direct-connection/privilege guards and transition/audit guards. It has **not** been parsed or executed against the target database; no owner approval or target was provided. The runtime role and source-table RLS/grants must be confirmed against the exact disposable DB before any execution. The owner checklist and actor-context spoofing analysis are in `FIN-CTRL-02-DATABASE-OWNER-SECURITY-HANDOFF-20261128.md`.

RLS treats pricing/coupon policy records as **platform-global** and excludes tenant scope. The API rejects client-supplied tenant/organisation identifiers. Org-owned merchant collections and their settlement rights are outside these APIs.

Security review caveat: the proposal uses transaction-local session/action settings and then revalidates the referenced Admin session, fresh MFA, active staff status and exact global grant inside PostgreSQL. A custom PostgreSQL setting is not itself cryptographically authenticated. Before any DB execution, the database owner must verify that the restricted runtime credential is only usable by the trusted backend process and decide whether the deployment threat model additionally requires a signed actor-context mechanism.

## Coupon budget fixture

`backend/finance-coupon-fixture-reservations.cjs` is not imported by `server.js`. It requires explicit fixture mode, a verified-disposable boolean, and `moneyDisabled=true`; only synthetic references are accepted. Its synchronous in-memory model exercises idempotent budget reservation, account/order limits, duplicate/replay handling and one-way fixture redemption. It does not test PostgreSQL locking or multi-process concurrency and does not create an eligible or payable coupon.

## Integration instructions

1. Do not connect F07/F08 while either Admin MFA #140 or database/identity gate #142 is unresolved.
2. After both gates and DB-owner authorization: review the SQL against the exact disposable target/role and tests, then implement the guarded schema as an approved migration separately.
3. Wire `createFinanceDraftStore({ pool })` and `createFinanceAdminDraftRoutes(...)` only behind verified Admin session resolution and the existing `adminStaffInst.routeGate`; keep the explicit environment/target guard.
4. Add route dispatch in `backend/server.js` only after review. Add route-level no-store before gate errors as well as module responses.
5. Connect F07/F08 using existing `toCouponDraftDto()` / `toChargePolicyDraftDto()`, ETag and idempotency contracts; preserve local-only messaging on blocked/unavailable states.
6. Run real restricted-role PostgreSQL tests for RLS, role inheritance, cross-staff isolation, maker/checker transitions, concurrent idempotency and append-only audit. Then run authenticated F07/F08 browser acceptance. Mock tests below are not a substitute.

## Test evidence and blockers

Focused mocked/source suite command:

```powershell
node --test backend/tests/finance-admin-draft-routes.test.cjs backend/tests/finance-draft-store.test.cjs backend/tests/finance-coupon-fixture-reservations.test.cjs backend/tests/finance-workflow-persistence.test.cjs backend/tests/finance-charge-coupon-domain.test.cjs backend/tests/finance-admin-preview-service.test.cjs
```

The original commit's 43-test count in this document was stale: the exact command includes the workflow persistence tests added before commit and current log records **44 passed, 0 failed** at `evidence/fin-ctrl-02-focused-tests-20261128.log`. The pre-correction broader Admin route-policy batch was **96 passed, 1 failed**. The failing assertion in `backend/tests/admin-runtime-incidents.test.cjs` expects `/api/admin/runtime-incidents` to classify as `audit.read`; direct source evaluation returned `unclassified` on both the pinned base and candidate before correction. The route module is GET-only and independently checks named staff plus `audit.read`. A narrow GET-only `audit.read`, staff-only, platform-only rule has now been added; no test was suppressed and other methods remain default-deny. After that correction, the broader route-policy batch is **97 passed, 0 failed**, and the focused incident test is **9 passed, 0 failed**. Exact logs are in `evidence/admin-route-policy-regressions-20261128.log` and `evidence/admin-runtime-incidents-20261128.log`. Syntax checks and `git diff --check` pass. No full Admin suite or production build was run.

Tests validate route/action mapping, default-deny/MFA/scope gates, DTO internal-ID omission, transaction-local authorization, serializable transaction behavior, idempotent replay/conflict, rollback/fatal connection destruction, persisted maker/checker identity restoration, preview contract regressions, and fixture-only reservation limits. They do **not** validate PostgreSQL/RLS behavior or real Admin MFA.

Unresolved: exact database variant and role/grants; DB-owner signoff for schema and fixture; runtime Admin MFA #140; restricted PostgreSQL acceptance under #142; cross-process/database coupon reservation acceptance; F07/F08 frontend API wiring; final Founder acceptance. No payment, tax, tax-rate, payout, publication or coupon activation is authorized by this candidate.
