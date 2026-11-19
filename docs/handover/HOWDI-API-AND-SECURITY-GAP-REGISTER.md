# HOWDI API AND SECURITY GAP REGISTER
**Document ID:** `HOWDI-API-AND-SECURITY-GAP-REGISTER`  
**Date:** 27 October 2026 (IST)  
**Status:** Security & Architecture Audit (Read-Only)  
**Author:** Gemini Central Reconciliation Lead (Temporary Assignment 001)  
**Audience:** Founder, Claude Main, CW2, Codex Main, and ChatGPT Reviewer  

---

## 1. API Architecture & Surface Summary

The HOWDI backend is built as a modular raw Node.js `http` server using custom dispatchers, not Express. Routes are organized into four architectural patterns:

| Architectural Pattern | Implementation Site | Route Count / Surface |
| :--- | :--- | :--- |
| **Compatibility Adapter (`app.get/post/put/delete`)** | `backend/server.js:21440` (dispatcher `howdiDispatchAppRouteR2` at L21521) | **186** handler registrations |
| **Inline Pathname If-Chains** | `backend/server.js` (literal route matching) | ~**830** literal endpoint checks |
| **Table-Driven Prefixed Routers** | `school-routes-v8.cjs`, `org-routes-v8.cjs`, `org-admin-api-v1.cjs` | **127** declarative route tuples |
| **TOTAL ROUTE SURFACE** | Cross-Backend Union | **1,143 Unique Method+Path Pairs** across **260 Route Groups** |

### Test Coverage Analysis
- **Tested Route Groups:** **177 groups** (68.1%) have referencing test files under `backend/tests/` or `apps/customer/tests/`.
- **Untested Route Groups:** **83 groups** (31.9%) have zero mentions in any test suite across the repository (e.g. legacy `/api/teacher/*` ~100 routes, legacy `/api/admin/v8/rides/*` 9 routes, legacy finance admin writes).

---

## 2. Priority 0 / Priority 1 Security Defects

The audit identified five critical security vulnerabilities and architectural gaps that must be resolved prior to production release:

```
VULNERABILITY LEVEL: P0 (CRITICAL)
ID: DEP-010
Title: Session Helper Lacks Account Status & Revocation Check
Site: backend/server.js:9279 (getSessionUserFromRequest) and :21563 (orgViewer)
Risk:
  When a user session is validated, getSessionUserFromRequest verifies token validity
  and expiration, but does NOT verify `account_status === 'active'`.
  Suspended, banned, or pending-deletion users retain full authenticated access across
  authenticated customer routes.
  Furthermore, `orgViewer` performs zero account status verification.
Required Remediation:
  Inject strict `if (user.account_status !== 'active') return null;` into the global helper,
  and unify status checks across all pillar viewer functions.
```

```
VULNERABILITY LEVEL: P0 (CRITICAL)
ID: DEP-011
Title: Live Razorpay Purchase Path Enforced by Environment Variable, Not Code Gate
Site: backend/server.js:14091 (howdiRazorpayRequest), :39886–39940 (course-purchases routes)
Risk:
  Course purchase endpoints `POST /api/learning/course-purchases/:id/razorpay-order`
  and `/razorpay-verify` are gated solely by the presence of `RAZORPAY_KEY_ID` in `.env`.
  They are NOT protected by the platform S3 closure gate or a code-level kill switch.
  If test or production keys are present in the environment, unauthorized payment
  capture can be executed without Founder approval.
Required Remediation:
  Apply fail-closed code gate returning 503 `PAYMENT_PROVIDER_REQUIRED` unconditionally
  until formal payment contracts are signed off.
```

```
VULNERABILITY LEVEL: P0 (CRITICAL)
ID: DEP-012
Title: Arbitrary Internal Wallet Balance Credit Vulnerability
Site: backend/server.js:51296, 52461, 52510, 53491 (POST /api/wallet/credit)
Risk:
  Any authenticated customer can issue a POST request to `/api/wallet/credit` with an
  arbitrary amount, and the internal ledger will credit their account balance without
  requiring an upstream payment intent, bank transaction ID, or admin authorization.
Required Remediation:
  Completely lock or delete `/api/wallet/credit`, or restrict it exclusively to
  authenticated staff with verified maker-checker grants under `MONEY_DISABLED`.
```

```
VULNERABILITY LEVEL: P0 (CRITICAL)
ID: DEP-002
Title: Public Vendor Registration Lacks Phone Binding (Unmerged Security Fix)
Site: origin/claude/sec-h2-vendor-register-phone-binding (commit on 5f3af8c)
Risk:
  On the main integration baseline, public vendor registration allows creating vendor
  profiles without cryptographic verification that the caller owns the registered phone.
  A security fix was developed on `sec-h2-vendor-register-phone-binding`, but remains
  unmerged and absent from the candidate branch.
Required Remediation:
  Cherry-pick or port the phone binding check from `sec-h2` onto the master baseline.
```

```
VULNERABILITY LEVEL: P1 (HIGH)
ID: DEP-013
Title: Negative Regex Enumeration on Connect Private GET Endpoints
Site: backend/server.js:9435–9444 (K5E_PRIVATE_GET_RE)
Risk:
  Connect route authorization uses negative regular expression matching to classify
  private endpoints. Any newly introduced private GET endpoint is public/guest-readable
  by default unless the regex pattern in server.js is manually updated.
Required Remediation:
  Invert authorization model to default-deny (fail-closed), requiring explicit public
  route declarations.
```

---

## 3. The 13 Mandatory Platform Security Gates

Per `docs/handover/HOWDI-SECURITY-GATES.md`, all **13 Platform Security Gates remain OPEN** due to missing baseline definitions and formal closure criteria:

| Gate Candidate | Description / Candidate Area | Current Enforcement Status | Release Blocker |
| :---: | :--- | :--- | :--- |
| **GATE-01** | Unauthenticated Public Route Boundaries | Pass (adm-routes-pg 48/48, k5e leak crawl 328 routes) | Open — formal criteria missing |
| **GATE-02** | Customer Session & Token Isolation (SHA-256) | Pass (security-sr04 56/56) | Open — criteria missing |
| **GATE-03** | Phone OTP-4 Rate Limiting & Cooldowns | Pass (otp4-unit 7/7, sr02 throttle) | Open — criteria missing |
| **GATE-04** | Role Separation (Staff vs Customer vs Org) | Pass (adm-authz 78/78, adm-s0 68/68) | Open — criteria missing |
| **GATE-05** | Maker-Checker Dual Authorization | Pass (adm-actor 25/25) | Open — criteria missing |
| **GATE-06** | Consented Time-Limited Support Access | Pass (adm-support-access-pg 42/42) | Open — criteria missing |
| **GATE-07** | S3 Financial Off-Switch (`MONEY_DISABLED`) | Pass (s3-closure-gate 14/14, 6 stages locked) | Open — criteria missing |
| **GATE-08** | Sensitive Identity Data Masking (No internal IDs) | Pass (public `@username` policy enforced) | Open — criteria missing |
| **GATE-09** | Adult-Only Content & Sports Verification | Partial (sports-v8 checks age; self-declaration only) | Open — criteria missing |
| **GATE-10** | Minors & Guardian Consent Isolation | Blocked (School guardian links exist; no sign-off) | Open — criteria missing |
| **GATE-11** | External AI Provider Data Egress Containment | Pass (Spark gateway mock mode fail-closed 72/72) | Open — criteria missing |
| **GATE-12** | Database Tenant RLS & Multi-Space Isolation | Pass (org-pg 01–06 50 capabilities) | Open — criteria missing |
| **GATE-13** | Audit Trail Immutability & Write-Only Append | Partial (Admin audit logs append-only; hard DELETEs exist) | Open — criteria missing |

---

## 4. Admin Database DDL & Shared Pool Security

Reconciliation of `ADMIN-MIGRATION-CONTRACT-REV2-FINAL.md` against live source identified critical DDL and privilege constraints:

### Audited DDL Count: 99+ Statements
- The earlier contract claimed 68 DDL statements across 37 tables.
- Comprehensive audit revealed **99+ DDL statements** when including:
  - `backend/admin-support-access.cjs`: 8 DDL statements (omitted from REV2).
  - `backend/customer-bridge.cjs`: 11 DDL statements (omitted from REV2).
  - Recovery and bootstrap scripts: 12 DDL statements.

### Dynamic Runtime DDL Risks
Two backend modules execute dynamic DDL inside application runtime loops:
1. `backend/admin-reviewer-link.cjs`: Iterates over tables creating triggers dynamically.
2. `backend/admin-moderation.cjs`: Iterates over columns adding alter table statements dynamically.
- **Risk:** Fails under unprivileged database pool roles that lack `ALTER TABLE` / `CREATE TRIGGER` permissions in production.
- **Remediation:** Convert all runtime DDL into static SQL migration scripts executed exclusively during deployment maintenance windows.

### Soft-Delete Identity Policy
- Hard `DELETE` operations exist in legacy user tables.
- A proposed soft-delete policy (`deleted_at`, `is_active`) for core identity tables (`users`, `user_roles`, `user_profiles`) is pending Founder sign-off.
- **Constraint:** Admin migrations must NOT execute irreversible drop or cascade operations on shared PostgreSQL pools prior to Founder approval.
