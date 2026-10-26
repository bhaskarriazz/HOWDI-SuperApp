# ADM-SEC-002 Batch 3a — central Admin route policy (local, unpushed)

`backend/admin-route-policy.cjs` classifies every Admin API path; `adminStaff.routeGate` enforces it after session verification
(central `/api/admin` guard, the R2 app-route guard, and the six Vibe admin routes).

- **Unclassified → 403 `UNCLASSIFIED_ROUTE`** for every session (a valid session alone is no longer enough).
- **Money (V19 MONEY families + `/api/hpay/v164a|b` alternates + any path naming refund/payout/settlement/escrow/chargeback/wallet/ledger):**
  all non-read calls → 403 `MONEY_DISABLED` for every session, founder and shared included. Reads need `finance.read`; shared sessions denied.
- **Domain actions:** 18 new non-money catalogue actions (`catalog.*`, `orders.manage`, `users.manage`, `vendors.review`, `works.*`, `learn.*`,
  `rides.*`, `roles.review`, `verification.review`, `platform.config.*`, `org.admin`, `vibes.admin.*`); `*.read` for GET/HEAD, management for writes.
- **Tenant isolation:** `organization_id` / `tenant_id` / `org_id` query values are scope-checked (malformed → 400 `BAD_SCOPE`). No org given = platform scope,
  which org-scoped grants never satisfy.
- **Compatibility:** shared sessions still pass classified non-money routes until `HOWDI_ADMIN_REQUIRE_STAFF=1` (guard then rejects them).
- Test: `backend/tests/adm-routes-pg/run.cjs` (48). Regressions: authz 78, staff 62, actor 25, ADM-S0 68, gates.

## Known limits / open items
- Org roles cannot reach platform-level routes (no platform scope for them); needs a founder decision (`scope:'platform'` invite option).
- Body-borne `organization_id` is not scope-checked by the gate (query only); handlers remain responsible. Org validation (policy 5) and MFA recovery (policy 6) are next.
- Other `/api/v1/vibes/admin/*` routes outside the six S0 routes are not yet session-guarded.
