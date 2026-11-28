# Q-011 Backend Continuation — 28 November 2026

**Branch:** `codex/q011-backend-continuation-20261128`
**Base:** `a56d5eb71ccd30ba1fd7ff5973443d9922915c6e`
**Scope:** source-only hardening of the existing ephemeral Q-011 rehearsal; no provider or database execution.

## Existing implementation retained

| Area | Existing source contract | Current boundary |
| --- | --- | --- |
| Membership catalog | `GET /api/v8/subscriptions/plans`, `GET /api/memberships/plans`, `GET /api/membership/plans`; `GET /api/subscription/user/me` and `/api/memberships/user/me` are account-scoped. | Server reads only canonical `HOWDI_MEMBER`, `HOWDI_PLUS`, `HOWDI_PREMIUM`; billing is unavailable, paid prices are not finalized, no role/organisation entitlement follows purchase. Subscription writes return `503 MONEY_DISABLED`. |
| Razorpay/Cashfree orders | `POST/GET /api/v8/sandbox/checkout/provider-orders`; `GET /.../provider-orders/{SCP-ref}`; `POST /.../{SCP-ref}/verify`; provider callbacks at `/api/v8/sandbox/checkout/providers/{razorpay|cashfree}/webhook`. | Customer-session-owned, synthetic catalogue orders only. Requires non-production preview gates, `MONEY_DISABLED=true`, provider-specific sandbox configuration and the unapplied owner-reviewed schema. This order model is not linked to membership or Boost fulfillment. |
| Sandbox refunds | `POST/GET /.../{SCP-ref}/refunds`; `POST /.../{SCP-ref}/refunds/{SFR-ref}/reconcile`. | Applies only to confirmed paid sandbox provider orders. Refund amount is capped and idempotent; uncertain outcomes remain reserved for reconciliation. No live refunds, payouts or settlements. |
| Boost | `GET /api/v8/boost/eligibility`, owner-scoped `POST/GET /api/v8/boost/requests`, resubmit/withdraw; existing Admin Boost review. | Moderation request and review exist. Approved means **Approved — Not Active**. No payment binding, budget debit, paid delivery, or impression claim is enabled. |
| Q-011 lifecycle rehearsals | `backend/q011-subscription-lifecycle-sandbox.cjs`, `backend/q011-creator-monetization-sandbox.cjs`, and their aggregate reports. | Process-local synthetic records only: no persistence, provider call, real entitlement, payout, balance change or sponsored delivery. Their HMAC fixture events are not provider webhooks or authenticated API authorization. |

`HOWDI_PRIME`, `HOWDI_SUPER`, and plain `Prime`/`Super` are not catalog identifiers or aliases. The canonical catalog remains unchanged; the rehearsal rejects these values. An alias, plan rename, or additional tier requires a founder-approved compatibility/product decision and reviewed persistence plan first.

## Source changes in this continuation

- Synthetic subscription cancellation now requires the owning synthetic customer reference. A mismatched owner receives the same `NOT_FOUND` result; the record remains unchanged.
- Subscription, Boost moderation, and tip rehearsal event IDs are bound to their canonical signed payloads. An identical replay is idempotent; reusing an event ID with different signed content returns `EVENT_ID_CONFLICT` instead of being mislabeled as a duplicate.
- Tests cover Account A/B intent key collision, cross-account cancellation denial, cross-intent event replay, cross-campaign moderation replay, and cross-tip event replay. The test catalog also confirms proposed Prime/Super labels do not silently map to a paid tier.

These are test/rehearsal boundary corrections. They do not add an HTTP endpoint or persistent financial behavior.

## CW2 and Antigravity integration contract

- Continue consuming the existing authenticated, read-only plans endpoint. Use `plan_code` values returned by the server; do not hardcode alias mapping, paid prices, `active` state, or purchase availability.
- Display membership changes as unavailable while the API returns `billing_available: false`; a write remains `503 MONEY_DISABLED`.
- Treat a Boost request status of `approved` as approved for review only. Keep the existing not-active/no-charge copy until a separately approved payment-to-campaign and delivery contract exists.
- Do not wire the generic synthetic Shop order API to memberships, Boosts, tips or role grants. No request body or client callback can grant a paid entitlement.

## Focused verification

Run the Q-011 membership catalog contract, subscription lifecycle sandbox, creator monetization sandbox, provider adapter mock tests, and the payment database-context unit tests individually. They are source/mock tests. Do not invoke `*-pg` scripts or `backend/tests/v8-customer-pg/*` from this handoff without exact disposable database approval. No PostgreSQL SQL, provider API request, migration, or DDL was executed for this change.

## Gap and dependency register

| Gap | Exact missing source/approval | State |
| --- | --- | --- |
| Final canonical paid prices, taxes, billing cycles, catalog version/effective-date policy | Founder product/finance decision; provider price mapping | HOLD; canonical rows remain non-purchasable. |
| Prime/Super compatibility | Decide if these are display labels, future aliases, or new tiers; approve mapping without changing historical identifiers | OPEN; no alias or plan created. |
| Persistent membership purchase/renewal/cancel/expiry and entitlement revocation | Reviewed schema/transaction design for subscription-to-provider state, owner-bound idempotency, signed event ledger and account-scoped entitlements | NOT IMPLEMENTED; no unapproved migration. |
| Paid Boost intent, budget accounting and sponsored-delivery authorization | Persistent provider-to-Boost binding, moderation-before-delivery policy, budget reservation/release and audience/frequency controls | NOT IMPLEMENTED; current Admin review remains intact and no delivery occurs. |
| Subscription/Boost provider reconciliation, refunds and chargebacks | Domain-bound provider records and approved event/reconciliation contracts; the current adapter covers sandbox checkout-order refunds only | NOT IMPLEMENTED for these domains. |
| PostgreSQL/RLS acceptance | Authorized fresh disposable target, owner/runtime role and reviewed SQL grants | BLOCKED; no DB tests run. |
| Razorpay/Cashfree provider-backed acceptance | Protected sandbox credentials/secrets, approved synthetic provider identity and isolated HTTPS webhook callback host | BLOCKED; current tests use mocked `fetch`, no gateway calls made. |
| Production/real payments | Separate activation and release approvals | DISABLED; `MONEY_DISABLED=true` preserved. |

No Turbo routing, wallet deposits, payout, settlement, real transaction, migration, protected merge or deployment is part of this checkpoint.
