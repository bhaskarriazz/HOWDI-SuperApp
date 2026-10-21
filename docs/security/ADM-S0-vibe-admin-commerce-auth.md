# ADM-S0 — Vibe Admin commerce routes: verified admin-session authentication
Founder-approved local P0 correction (21 Oct 2026). Local only; not pushed, merged or deployed.

## Defect
Six routes under `/api/v1/vibes/admin/commerce*` checked only that an `x-howdi-admin-token` header was present; any non-empty value was accepted (writes included). They sit outside the `/api/admin/*` central gate.

## Fix
One helper, `requireVibeAdminSessionS0(req,res)`, reuses the existing persisted admin-session authority (`getAdminSessionFromRequest` → `howdi_admin_sessions`, the same check as `/api/admin/*`). Missing, unknown, expired and revoked tokens are rejected before any query or body read; any error resolving the session denies; with no admin credentials configured no session can exist, so every call is denied. Denials write an `ADMIN_ROUTE_DENIED` row to `howdi_admin_security_audit` without the presented token. No new token mechanism, no env-token fallback.

| # | Method + route | Before | After |
|---|---|---|---|
| 1 | POST `/api/v1/vibes/admin/commerce/cart-abandonment-scan` (writes cart sessions) | header presence | valid admin session |
| 2 | GET `…/commerce-integrity/dashboard` | header presence | valid admin session |
| 3 | POST `…/commerce-integrity/scan` (writes runs/cases) | header presence | valid admin session |
| 4 | PATCH `…/commerce-integrity/cases/:id` (writes case + audit) | header presence | valid admin session |
| 5 | GET `…/commerce-integrity/health` | header presence | valid admin session |
| 6 | POST `…/commerce/reconcile-orders` (rebuilds attribution rollups) | header presence | valid admin session |

Authorization remains "any valid admin session" (single admin identity) until the platform RBAC batch. This change is not RBAC.

## Tests
`backend/tests/adm-s0-pg/` boots the real `server.js` on a disposable PostgreSQL with synthetic credentials and checks all six routes × {no header, arbitrary token, "undefined", well-formed never-issued token, customer Bearer, whitespace token, expired, revoked, valid token in the wrong header}, DB-fingerprint non-mutation for rejected requests, valid-session acceptance, no token material in audit rows, sibling gates unchanged, and a production/no-credentials mode.
Run: `ADM_S0_PG_URL=postgresql://…/disposable node backend/tests/adm-s0-pg/run.cjs` (add `ADM_S0_NO_AUTH_CONFIG=1` for the no-credentials mode).
