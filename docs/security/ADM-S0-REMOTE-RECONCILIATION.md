# ADM-S0 vs origin/claude/sec-c1-vibe-admin-auth (d43bfc3) — reconciled by behaviour

Both fix the same defect: six `/api/v1/vibes/admin/*` commerce routes accepted any non-empty `x-howdi-admin-token`.

| | ADM-S0 (kept, in this candidate) | remote d43bfc3 (NOT merged) |
|---|---|---|
| Authority | `getAdminSessionFromRequest` (persisted `howdi_admin_sessions`) via `requireVibeAdminSessionS0` | same authority via `vibeAdminAuthorizedV151` |
| Denied request | 401 `ADMIN_SESSION_REQUIRED` + `ADMIN_ROUTE_DENIED` audit row | 401 "Admin token required." (no audit) |
| On success | sets `req.adminSession` | none |
| Evidence | 68 real-PostgreSQL behavioural checks (`backend/tests/adm-s0-pg`): presence-only tokens, expired/forged sessions, valid session, customer bearer, each of the six routes | one static source-text test (`vibe-admin-auth.test.cjs`) that asserts the helper name appears in the source |

Result: identical access decision, ADM-S0 additionally audits denials and is proven end-to-end. Merging d43bfc3 would conflict on the same
six handlers and its static test would fail against ADM-S0 (it greps for `vibeAdminAuthorizedV151`), so it is intentionally not merged.
Founder action: close or supersede that remote branch. If a source-level guard is wanted, add a behaviour test, not a name-match.
