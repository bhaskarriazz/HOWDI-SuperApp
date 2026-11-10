# Q-004 Beta pilot backend route/off-state inventory

Source snapshot: W10 R2 `2b5cd3ffa8335f22a74a37a2b36cc21e34d86e8e`; evidence HEAD `7c3014a58f6eeadb65eafda2e7a6eeedc900ced9`.

This is a source/contract inventory only. It is not authenticated HTTP, PostgreSQL, integration, or release acceptance.

| Area | Source evidence | Pilot state and off-state contract |
|---|---|---|
| Work W10 | `backend/works-v8.cjs:460` (`POST /api/v8/works/worker/status`); `backend/server.js:21885-21907` | Worker status is implemented behind the Works preview gate. Without `HOWDI_WORKS_PREVIEW=1`, `HOWDI_PREVIEW_SANDBOX=1`, non-production `NODE_ENV`, and a database name ending `_preview`, the server keeps Works routes unavailable (`WORKS_PREVIEW_DISABLED`). PG16/runtime acceptance remains pending. |
| Rides/Move | `backend/rides-v8.cjs:110`; `backend/server.js:21842` | Rides routes fail closed with `404 PREVIEW_DISABLED` unless the dedicated preview/sandbox conditions are met. Money/payout paths remain separately disabled. |
| Learn / customer V8 | `backend/v8-customer-gate.cjs:19-40`; `backend/server.js:21921-21953` | Learn/roles and related customer V8 paths return `404 V8_CUSTOMER_PREVIEW_DISABLED` outside the non-production preview gate. This inventory does not claim live Learn acceptance. |
| School | `backend/school/` route modules and server wiring | Source exists, but no authenticated pilot acceptance is claimed here; availability depends on the current server/module readiness and owner-controlled integration gates. |
| Organisation | `backend/org/` route modules | Tenant/RBAC routes are source-present but remain subject to Q-004/Q-007 security and integration gates; no cross-tenant runtime acceptance is inferred. |
| Shop / HPay | `backend/admin-route-policy.cjs:5,66`; `backend/security-sr02.cjs:78-80`; `backend/server.js` payment gate wiring | Money-affecting writes are refused under `MONEY_DISABLED`; provider activation and live payment calls remain blocked. Read-only catalog behavior must be accepted separately. |
| Spark | `backend/spark-gateway.cjs` | Provider availability/configuration is not treated as live integration acceptance in this source-only table; safe fallback and provider credentials remain separate gates. |
| Contact | No accepted secure Contact route was established in this work package | Remains unimplemented/blocked rather than represented as a fabricated API. |

## Release interpretation

- **Source implemented:** route modules and fail-closed preview/payment gates exist where listed.
- **Tested here:** only the targeted W10 handler contract suite (see receipt); no PG16 or authenticated HTTP run.
- **Independently verified:** CW2 verified the W10 malformed replay-version source correction; this sprint adds the missing invalid-version matrix.
- **Integration accepted / deployed:** neither. Q-004 remains NO-GO, Q-005/Q-007 remain HOLD, and `MONEY_DISABLED=true`.

## Runtime blockers

1. Disposable PostgreSQL 16 fixture is stopped and no runtime authorization was granted for this sprint.
2. Legacy availability writer in protected `backend/server.js` and the availability-history schema/migration remain unresolved acceptance dependencies.
3. Full authenticated cross-account, tenant, and provider tests require separate runtime/ownership approvals.
