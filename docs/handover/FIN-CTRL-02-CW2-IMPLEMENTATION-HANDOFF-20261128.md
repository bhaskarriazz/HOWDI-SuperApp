# FIN-CTRL-02 CW2 implementation handoff

**Branch:** `cw2/fin-ctrl-02-admin-20261128`

**Base:** `1201a620c1e5976a6600147e3bb458a70ea73806`

**Scope:** Admin-only Finance coupon and charge screens. No API, schema, shared shell, or payment changes.

## Implementation

- `FinanceControlStudio.jsx` keeps F01–F06 and adds separate F07/F08 screen navigation. Coupon and charge draft arrays live only in the mounted Finance Studio React state.
- `FinanceManagement.jsx` implements the F07/F08 form, validation display, local create/edit/discard, code batches, search/filter, local review and comparison states. It has no API client or network calls.
- `finance-management-logic.mjs` defines exact global permission evaluation, form validation, local code generation, and explicitly non-persistent draft records.
- `finance-management.css` uses the existing Admin CSS variables and is imported only by the new Finance management component.

The existing Admin route remains `/finance-pricing`, gated by `finance.pricing.read`. The host passes its verified `grants` array into `FinanceControlStudio`; F07 additionally requires a global `finance.coupon.read` grant. Draft controls require the exact global create/edit or pricing draft grant. No staff role title creates permissions. Reviewer and approval permissions are displayed independently, but protected review/approval actions remain disabled because no corresponding workflow API is available.

## Local behavior and boundaries

F07 supports fixed, percentage and fee-waiver proposal fields, caps, minimums, validity/time zone, usage limits, stacking proposal, funding owner, customer and membership criteria, business/product/partner/location/payment scopes, exclusions, batch draft codes, local editing, filtering, comparison, and validation. `LOCAL-…` batch codes are not issued or redeemable. Usage, eligibility, redemption, budget and audit figures remain unavailable.

F08 supports charge category/method and amount inputs, bounds, currency, calculation basis, business/service/location/partner scope, legal entity, responsible party, tax/legal and provider references, and effective dates. Local version and timestamps are explicitly marked local; server author, reviewer, approver, policy version, history and effective configuration remain unavailable.

All session proposals disappear when the component is unmounted or refreshed. No localStorage, sessionStorage, HTTP write, or fabricated server confirmation is used. Review, approve, schedule, pause, expire, revoke, and retire controls remain unavailable. No existing transaction can be changed retroactively.

## API inventory and blockers

- `backend/finance-admin-preview-service.cjs` is a server-side preview service requiring a verified MFA staff session and global `finance.pricing.read`; it is not a coupon/charge CRUD or approval API, and this frontend does not call it.
- Existing creator membership coupon routes under `/api/connect/membership-coupons` manage creator-owned membership coupons, not global HOWDI Finance policy. They are not reused here.
- The `commerce_coupons` lookup is part of commerce pricing/redemption flow; the inspected branch has no global Finance Admin coupon-policy CRUD, review/approval, usage report, atomic budget/redemption management, or charge-policy version API to consume.
- `/api/admin/v165c/finance` is a generic finance queue endpoint, not a versioned pricing/coupon policy API. It is not used.

Before live Finance management, Codex must provide protected, default-deny, correctly scoped DTOs and routes for policy/coupon read, create, edit, compare/version, review, independent checker approval, schedule, pause/expire/revoke/retire, audit history, coupon usage/budget reporting, eligibility evaluation and atomic idempotent redemption. Server validation must enforce active staff session/MFA, exact grant scopes, maker/checker separation, authoritative account/order/location/product/membership/partner/merchant records, discount funding, limits, tax/legal profiles, provider contract rates, and settlement boundaries. No client-supplied grant, membership, price, redemption count or authority is trusted.

## Verification

- Focused Node tests: 16 passed, 0 failed (`finance-management-logic.test.mjs`, `finance-control-studio.test.mjs`).
- Mounted React/Vite Chromium verification: 21 checks passed, 0 page errors; 32 synthetic requests were limited to staff identity/authz loading, with zero coupon/pricing API calls.
- Screenshots: F07/F08 at 390, 768, 1280 and 1440px in Light and Dark, plus local edit/review screenshots. Synthetic evidence only; no authenticated Finance acceptance.
- Admin production build: passed with Vite 8.2.2.

Evidence gallery: `/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128/index.html`

Browser receipt: `/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128/verification.json`

SHA-256 manifest: `/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128/SHA256SUMS.txt`

Financial operations remain disabled. Keep `MONEY_DISABLED=true`; migrations `0036` and `0045` remain on HOLD. No protected merge, database mutation, payment, settlement, or deployment was performed.
