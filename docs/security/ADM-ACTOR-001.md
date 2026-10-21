# ADM-ACTOR-001 — server-derived Admin audit actor (Phase 1)

**Boundary:** `admNormaliseBody` in `backend/server.js`, applied inside `getBody()` (via `k5eNormaliseBody`) whenever the request carries a verified admin session (`req.adminSession`, set by the central `/api/admin/*` guard, the R2 app-route guard and ADM-S0 `requireVibeAdminSessionS0`). It deletes client actor fields (`actor, actorId, actor_id, actorName, adminId, admin_id, adminName, adminUser, adminUsername, performedBy, actedBy` and snake-case variants, case-insensitive) and sets `body.actor = admin:<session username>#<first 8 hex of session id>`.

**Covered:** every Admin handler that reads its body with `getBody(req)` behind a verified session — all ~90 `clean(body.actor)||'HOWDI Admin'` / `body.actor||'ADMIN'` sites (teachers, Learn-Earn programs/opportunities/AI studio, returns & QC, finance exceptions, HPay exception notes, etc.) without editing each. Unauthorized requests were already rejected before any handler ran (401 `ADMIN_SESSION_REQUIRED`).

**Proven (`backend/tests/adm-actor-pg`, 25 checks; fails 5/25 without the change):** routes `POST /api/admin/learn-earn/teachers/:id/kyc/verify` and `/review` — no session, unknown/revoked/expired/presence-only token, customer bearer → 401 with no mutation; valid session + spoofed `actor/adminId/performedBy…` → audit row carries the session actor; two sessions → two actors; omitted actor → session actor (not "HOWDI Admin"); session revoked mid-use → 401; real login works.

**Limitations (stated, not hidden):**
1. Admin identity is still ONE shared env account. The actor identifies *that account + this session*, not an individual person. Individual attribution needs `howdi_staff` identities (see ADMIN-INTEGRATION-READINESS-REVIEW §3.3).
2. Historical rows keep their old values ("HOWDI Admin"/client strings); nothing was rewritten. New rows are distinguishable by the `admin:…#…` prefix.
3. Other client-supplied attribution fields are not touched: `assignedTo`, `approved_by`/`created_by`-style body fields, free-text `note`. Not authority fields, but unverified.
4. Handlers that do not read through `getBody` (ORG Admin v1, Works/Rides v8 admin) do not take an actor from the body (no `body.actor` use found); they were not changed.
5. No RBAC: any valid session can still call all 263 routes including 33 money-affecting ones. Those routes were NOT activated or altered; HPay/payout holds are unchanged.

**Dependencies for the next phase (need founder policy decisions):** staff table + individual logins/MFA; permission vocabulary and role set (maker/checker for money); tenant scope; replacing the shared env credential; per-route permission map for the 33 money routes.
