# Q-011 Customer Monetization Frontend Handoff

**Owner:** CW2
**Branch:** `cw2/q011-customer-membership-frontend-20261128`
**Base:** `92d4c98ddaf2a59d49faa3274495fab0da572fe4`
**Money gate:** `MONEY_DISABLED=true`
**State:** isolated frontend implementation; integration and authenticated acceptance remain pending.

## Implemented

- The global membership comparison consumes the server's read-only plan catalog and renders only the canonical `HOWDI_MEMBER`, `HOWDI_PLUS`, and `HOWDI_PREMIUM` entries returned by the API. Prices and benefits are not invented. Missing canonical entries are called out rather than replaced with a fallback plan.
- The member, Plus, and Premium catalog is visually separated from Creator fan memberships. Catalog descriptions and benefits are informational; they do not grant access.
- Checkout is an unavailable state. Selecting a plan only opens the availability explanation. A development-only test fixture can display pending, success, failure, and receipt *examples*, each labelled synthetic and explicitly not a transaction. It is excluded from production builds, has no user-facing action, and no action reaches a payment provider.
- The account membership screen reads the existing subscription record and billing activity. It does not equate a record status with an entitlement. It does not call an absent entitlement API or infer a free/default plan when no row is returned.
- Renewal, cancellation, upgrade, downgrade, payment method, invoices, and receipts are shown as unavailable because no enabled customer billing/mutation contract exists.
- Boost retains the actual customer-to-Admin moderation request workflow. The budget is disabled; duration is labelled a review-request preference, not a delivery schedule. The creative card is a preview, approved requests remain inactive, and no reach or impression estimate is shown.
- Boost audience, goal, location, and interest choices start empty. Unsubmitted audience text is keyed to the account/session boundary; account changes cannot reuse the previous account's in-memory form draft. No form draft is written to local or server storage.

## API and capability matrix

| Capability | Existing contract | Frontend behavior | Status |
|---|---|---|---|
| Global plan catalog | `GET /api/memberships/plans` | Shows returned canonical plan names, catalog state, listed benefits, and price state | Read-only; synthetic UI evidence only |
| Membership record/history | Authenticated `GET /api/subscription/user/me` | Shows only returned record/activity fields; handles no record and request errors | Read-only; record is not entitlement proof |
| Checkout/payment status | No customer checkout/provider contract; mutation routes return `503 MONEY_DISABLED` | Checkout unavailable; fixture-only payment-state illustrations are not user actions | Blocked |
| Entitlement verification | No verified paid-entitlement endpoint in the inspected contract | No paid access granted or represented | Blocked |
| Upgrade/downgrade/cancel/renew | Mutations disabled; no approved active billing contract | Controls disabled with a clear unavailable explanation | Blocked |
| Billing profile, payment methods, invoice/receipt download | Not provided by the read-only account endpoint | No save/download affordances | Blocked |
| Boost request/review | Authenticated customer bridge `/api/v8/boost/requests` and existing own list/detail/status/resubmit/withdraw routes | Customer may submit an actual moderation request; server response drives status | Supported review flow only; paid delivery remains blocked |
| Boost budget, paid launch, delivery, reach/impressions | No approved price, charge, delivery, or measurement contract | Price remains unannounced; controls disabled; no delivery estimates | Blocked |
| Creator fan memberships | Separate CreatorV2 area; no changes in this patch | Explicitly distinguished from global membership | Separate system; not implemented here |

## Changed source and evidence

- `apps/customer/src/v8/zen/spark/PlusScreens.jsx`
- `apps/customer/src/v8/zen/spark/BoostScreens.jsx`
- `apps/customer/src/v8/zen/spark/bridge/BridgeParts.jsx`
- `apps/customer/src/v8/zen/spark/bridge/bridgeClient.mjs`
- `apps/customer/src/v8/zen/spark/bridge/boostDraftStore.mjs`
- `apps/customer/src/v8/zen/spark/spark.css`
- `apps/customer/tests/zen-bridge-client.test.mjs`
- `apps/customer/tests/q011-boost-draft-session.test.mjs`
- `apps/customer/evidence/q011-monetization-20261128/*`

CreatorV2, the shared shell, backend, and payment code are unchanged.

## Evidence limits and verification

The screenshots in `evidence/q011-monetization-20261128/` show the actual React Spark membership and Boost components in an isolated Vite harness at 390px Light, 1440px Dark, 390px Dark, and 768px Light. The harness uses synthetic API fixtures. These are component-level visual evidence only: they are not the authenticated Customer shell, live backend acceptance, or Founder visual approval.

The browser interaction evidence includes selecting a catalog plan and reaching the disabled checkout availability state. No payment request is made. The fixture-only pending/success/failure/receipt states do not create or imply a payment.

See `evidence/q011-monetization-20261128/verification.json` for viewport, test, build, and synthetic/authenticated status. Existing six-pillar navigation was not edited.

## Antigravity integration notes

- Keep the existing Spark P01–P06 routes and B01–B08 review routes; mount these changes into the existing Spark host only.
- Provide current `ctx.user`, `ctx.sessionBoundary`, `ctx.authEpoch`, `ctx.isLiveInstance`, `ctx.isCurrentBoundary`, and `ctx.api` values. Boost writes must continue through the current `sessionRequests` guard.
- Preserve `MONEY_DISABLED=true`. Do not expose purchase, cancellation, renewal, payment-method, invoice-download, paid delivery, or reach/measurement actions until their backend/provider contracts and authorization gates are separately accepted.
- Before describing any tier as active, obtain a dedicated authenticated entitlement contract and verify it for the current session. `/api/subscription/user/me` is a read-only account record only.
- Real authenticated checks, integration shell screenshots, provider behavior, and founder visual acceptance are outstanding.
