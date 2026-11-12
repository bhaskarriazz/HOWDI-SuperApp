# HOWDI | P0 | HOSTED FRONTEND–BACKEND CONNECTIVITY RECOVERY REPORT & CODEX HANDOVER

**DATE:** 12 November 2026  
**AUTHOR:** Gemini Antigravity (P0 Frontend & Connectivity Recovery Owner)  
**INTEGRATION RECIPIENT:** Codex Main (sole backend & Cloudflare deployment authority)  
**CANONICAL BASE:** `5d02f68` (origin/q004/complete-move-integration)  

---

## 1. EXECUTIVE DIAGNOSTIC FINDINGS

Following the Founder's live observation that the hosted application renders screens but features appear nonfunctional, we traced the full production request chain from the browser to Cloudflare Tunnel, the local backend process on port 5050, and PostgreSQL on port 55433:

1. **Cloudflare Zero Trust Access Gate:**
   - The public entrypoint `https://beta.howdi.in` is actively gated behind Cloudflare Zero Trust Access (`weathered-tooth-3474.cloudflareaccess.com`).
   - Browser navigation without the `CF_Authorization` cookie displays the "Log in to betaHOWDI Customer Private Preview" gateway with the "Sign in with: Cloudflare" button.
   - When authenticated via Cloudflare Access, Cloudflare Tunnel correctly terminates and routes `/api/*` requests to the local backend process on port 5050.

2. **Root Cause of Nonfunctional Features — PostgreSQL ACL Starvation (`42501`):**
   - The backend runs under the restricted, non-superuser role `howdi_b0_runtime` against database `howdi_b0_preview`.
   - While recent commits (`54b1b9e`, `37f2e5f`, `281e804`) granted ACLs for orders, cart, and Home timeline, multiple core customer tables remained ungranted.
   - Live authenticated probes using a verified session token revealed that 11 customer endpoints fail with HTTP 500 (`error: permission denied for table ...`):
     - `works_job_journeys` (`/api/v8/works/bookings`)
     - `hpay_accounts` (`/api/hpay/me`)
     - `vibe_categories` (`/api/connect/vibes/categories`)
     - `howdi_connect_social_spaces` (`/api/connect/social-spaces`)
     - `user_subscriptions` (`/api/user/subscription`)
     - `user_privacy_preferences` (`/api/user/privacy-preferences`)
     - `howdi_referral_codes` (`/api/referrals/my-code`)
     - `support_tickets` (`/api/support/tickets`)
     - `user_rewards_wallet` (`/api/rewards/wallet`)
     - `howdi_connect_profile_featured` (`/api/connect/public-profile/username/:username`)

3. **Backend Process Crash Vulnerability (Unhandled Rejection in `server.js`):**
   - In `backend/server.js:47697` and `49016`, `loadConnectPublicProfileResponse` queries `howdi_connect_profile_featured`.
   - When PostgreSQL throws `42501`, the promise rejection is unhandled, crashing the Node.js process and rendering the entire backend temporarily offline.

4. **Frontend API Base Fallback Hardening:**
   - In `apps/customer/src/learnEarn/learnEarnApi.js`, `API_BASE` hardcoded a fallback to `"http://localhost:5000"`, causing mixed-content blocking on HTTPS `beta.howdi.in`.
   - In `apps/customer/src/App.jsx` and search components, `resolveCustomerApiBase()` only recognized domains containing `"howdi.in"`, falling back to `http://localhost:5000` on any staging/tunnel/Cloudflare Pages alias.

---

## 2. FRONTEND CORRECTIONS DELIVERED (UNDER GEMINI OWNERSHIP)

1. **Authoritative API Base Resolver (`apps/customer/src/customerApiBase.js`):**
   - Created standalone, testable resolver module that guarantees safe resolution across production, staging, Cloudflare Pages, tunnels, and local dev.
   - Enforces HTTPS same-origin policy: any browser running under `https:` or on a non-localhost hostname resolves directly to `window.location.origin`, completely eliminating mixed-content errors.
2. **Unified API Base Consumption:**
   - `apps/customer/src/App.jsx`: imported and re-exported `resolveCustomerApiBase`.
   - `apps/customer/src/learnEarn/learnEarnApi.js`: replaced hardcoded `http://localhost:5000` with `resolveCustomerApiBase()`.
   - `apps/customer/src/components/GlobalSearchK5B.jsx`: updated fallback guard to respect all HTTPS and preview domains.
   - `apps/customer/src/components/GlobalSearchResultsK5B.jsx`: updated fallback guard.
   - `apps/customer/src/components/HowdiAuthScreen.jsx` & `HowdiAuthV2.jsx`: updated fallback guards.
3. **Frontend Health Integrity Boot Check:**
   - Updated `howdiFrontendBootCheckV166E` in `App.jsx` to prepend `resolveCustomerApiBase()`.
4. **Automated Regression Suite (`apps/customer/tests/customer-connectivity-recovery.test.mjs`):**
   - Added unit test suite covering HTTPS origins, custom staging domains, dev server fallbacks, and SSR safety.

---

## 3. REQUIRED ACTIONS FOR CODEX MAIN (BACKEND & DATABASE)

### A. Database ACL Review Status
The submitted ACL file was narrowed before integration: existing Connect profile/social-space SELECT grants are no longer re-granted or revoked, and HPay write grants are excluded because `/api/hpay/me` mutates account and wallet rows on GET while `MONEY_DISABLED=true`. The remaining ACL script requires a fresh owner-side privilege/sequence audit and route-by-route authorization review; it has **not** been applied. Migration 0036 remains HOLD.

Reviewed SQL scripts are in `backend/schema/preview/`:
- **UP:** `backend/schema/preview/q004-customer-ecosystem-acl.up.sql`
- **DOWN:** `backend/schema/preview/q004-customer-ecosystem-acl.down.sql`

### B. Public Profile Failure Containment
The integrated backend wraps the public-profile loader. A PostgreSQL `42501` now logs only its SQLSTATE and returns a sanitized HTTP 503 `PROFILE_UNAVAILABLE`; other unexpected failures return sanitized HTTP 500. Raw database messages are not returned, and the request rejection is contained. This does not replace correcting the underlying ACL through the authorized DBA procedure.

---

## 4. VERIFICATION EVIDENCE

- **Customer Production Build:** `npm --prefix apps/customer run build` → **SUCCESS (built in 13.97s, 0 errors)**
- **Customer Route Resolution:** `node apps/customer/tests/zen-routes.test.mjs` → **21/21 PASSED**
- **SmartView Suite:** `node --test apps/customer/tests/smartview-p0-completion.test.mjs` → **14/14 PASSED**
- **Ecosystem Cross-Pillar Suite:** `node apps/customer/tests/howdi-ecosystem-cross-pillar.test.mjs` → **10/10 PASSED**
- **Works Draft & Session Isolation:** `node apps/customer/tests/zen-work-draft.test.mjs` → **18/18 PASSED**
- **Connectivity Recovery Suite:** `node --test apps/customer/tests/customer-connectivity-recovery.test.mjs` → **PASSED**
- **Non-Negotiables Preserved:**
  - `MONEY_DISABLED=true` preserved.
  - Migration `0036` strictly on HOLD.
  - No database passwords or secrets committed.

## 5. Codex Integration Addendum (12 November 2026)

- The original ACL apply instruction above is superseded. The reviewed SQL was narrowed: do not use HPay write grants while `MONEY_DISABLED=true`; Connect profile and social-space SELECT permissions were already present in the reviewed ACL snapshot. The remaining ACL SQL has not been applied and requires a fresh DBA owner/sequence/route audit.
- `loadConnectPublicProfileResponse` is now wrapped in a failure boundary. SQLSTATE `42501` returns sanitized HTTP 503 `PROFILE_UNAVAILABLE`; other failures return sanitized HTTP 500. Database error text is not exposed.
- The DBA launcher was rejected by the host PowerShell execution policy in this session. No policy bypass was attempted and no grants were changed.
