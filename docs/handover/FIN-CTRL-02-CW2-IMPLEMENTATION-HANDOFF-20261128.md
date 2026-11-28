# FIN-CTRL-02 CW2 implementation handoff

**Branch:** `cw2/fin-ctrl-02-admin-20261128`

**Frontend base:** `1201a620c1e5976a6600147e3bb458a70ea73806`

**Prior CW2 implementation commit:** `6c15cc6eedd0fc51599d396cfa21f5c6c600fdf6`

**Codex contract source:** `codex/fin-ctrl-02-charges-coupons-20261128` at `b0d028f211b635233edbf3245037413c09a44337`

## Scope and result

This is an Admin-only F07/F08 reconciliation against Codex's source-level Finance charge and coupon DTOs. The work keeps F01–F06 intact and only changes CW2-owned Finance screen, logic, local styling, and focused test files. It does not change the shared Admin shell, backend, schema, provider adapter, route, or any production setting.

F07 and F08 now show a contract-shaped proposal preview labelled **not sent**. The serializer is local code for review and is not connected to fetch, XHR, or any API client. Local proposals remain in mounted React state and disappear on refresh/unmount. No saved record, issued coupon, policy version, server audit entry, or successful approval is represented.

## Codex source reconciliation

Codex's current branch contains `backend/finance-charge-coupon-domain.cjs`, an in-memory validation/preview and maker-checker domain module. It does not contain HTTP CRUD routes, database persistence, coupon redemption, charge activation, provider calls, or ledger posting.

The UI permission gate recognizes only the explicit `finance.pricing.*` and `finance.coupon.*` action strings when returned with global scope. The Codex authz catalog marks these Finance actions global-only. Role names alone do not grant access. The source authorization service requires an active named staff session, fresh MFA step-up (five-minute window), a fresh global grant lookup, and another session/grant check. The draft/review/approval workflow requires distinct staff identities; the approval result is `APPROVED_INACTIVE`, never active.

- **Coupon proposal:** uses Codex's top-level `discount`, `funding`, `eligibility`, `limits`, `stacking`, `startsAt`, `endsAt`, `timezone`, `version`, `status`, `approvalState`, `scopeRef`, and `notes` shape. It uses integer paise and basis points, exact fee-waiver codes, mandatory budget and per-order limits, public opaque references, INR, canonical membership plans, and valid timezone-aware UTC instants.
- **Charge proposal:** uses exact Codex categories, `FIXED`/`PERCENTAGE`/`TIERED`, integer paise/basis points, contiguous tiers, calculation bases, scope, charge bearer, merchant/settlement-owner references, tax/provider/legal references, effective instants, version, and notes.
- **Validation cross-check:** representative frontend-generated coupon and charge drafts were passed to the exact Codex source validator at the SHA above. Both were accepted as `DRAFT` with `activationEligible: false`. This is DTO compatibility evidence, not authenticated API or database acceptance.

### Semantic contract confirmation still needed

The Codex source accepts `eligibility.verticals` as opaque public references and compares a value with the transaction's `vertical`; it does not define a canonical catalog or mapping from the F07's more specific choices (for example `SHOP_VENDOR`, `RIDE`, or `LEARN_CLASS`) to transaction verticals. CW2 currently normalizes those choices for a local preview (`SHOP`, `MOVE`, `LEARN`, etc.). Codex must confirm this taxonomy and any domain eligibility semantics before an API consumes the DTO. The editor keeps the draft unsent, so this mapping cannot affect pricing or eligibility today.

## Feature behavior and unavailable operations

- F07: local create/edit/discard, field validation, local code batches, search/filter, review and comparison placeholder. `LOCAL-…` codes are not reserved or redeemable. Fee waivers are restricted to Codex's allowlist. Server eligibility, funding authority, usage counts and atomic budget checks are unavailable.
- F08: local fixed/percentage/tiered proposals, amount bounds, scope, ownership, legal/provider references, tax state, and effective window. Unknown provider cost remains unavailable; no zero cost is substituted. The UI does not allow a user to declare a reference verified.
- Compare-to-server, submit-for-review, approve, schedule, pause, expire, revoke, retire, and financial mutations remain disabled/unavailable. No existing transaction can be changed retroactively.

## Required Codex APIs before live integration

The source branch supplies permission definitions and domain validation helpers but no mounted route or durable workflow. Codex must provide and document protected read/create/update/version/compare routes; independent review and approval with fresh MFA; audit history; scheduling and pause/expiry/revocation; coupon budget and usage reads; server-context eligibility evaluation; and atomic, idempotent redemption. Server authority must resolve the staff grant, funding/merchant/legal/provider references, customer/order/catalog/partner data, coupon limits, and settlement ownership. Frontend fields and local validation cannot authorize any of these actions.

## Verification

- Focused Node tests: **19 passed, 0 failed** (`finance-management-logic.test.mjs`, `finance-control-studio.test.mjs`).
- Direct Codex validator cross-check: coupon and charge DTO examples accepted as non-activating drafts.
- Mounted Vite/Chromium run: **21 checks passed, 0 page errors**; 18 React screenshots cover F07/F08 at 390, 768, 1280, and 1440 pixels in Light and Dark, plus local edit/review states. All intercepted API calls were synthetic staff identity/authz reads; no coupon or pricing API call occurred. This is synthetic component evidence, not authenticated Finance acceptance.
- Admin Vite production build: **passed**.
- Source safety scan and `git diff --check`: passed. No finance API write, storage persistence, payment, or activation code was added.

Evidence gallery: `/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128/index.html`

Browser receipt: `/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128/verification.json`

SHA-256 manifest: `/workspace/shared/HOWDI-FIN-CTRL-02-evidence-20261128/SHA256SUMS.txt`

`MONEY_DISABLED=true` remains required; migrations `0036` and `0045` remain on HOLD. No merge, deployment, database mutation, payment, settlement, or production configuration change was performed.
