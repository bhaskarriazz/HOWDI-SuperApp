# Q-011 — Owner-scoped entitlement binding contract

**Status:** source-only contract increment; no serving route mounted.
**Base:** `6b11cfb2ee9e6ee51d917b11f6b529df2ce23442`
**Money control:** `MONEY_DISABLED=true`; no provider request or entitlement write was made.

## Verified source boundary

- `GET /api/v8/subscriptions/plans` and the legacy self-read endpoints `GET /api/subscription/user/me` / `GET /api/memberships/user/me` remain read-only. The canonical plan identifiers are `HOWDI_MEMBER`, `HOWDI_PLUS`, and `HOWDI_PREMIUM`. Paid prices are not finalized; purchase remains unavailable.
- Membership mutation paths are currently fail-closed with `503 MONEY_DISABLED`; the Q-004 contract intercepts them before parsing the body or issuing SQL. No browser callback can activate a plan.
- `user_subscriptions` has conflicting historical definitions (BIGINT `plan_id` versus UUID `plan_code`) and `subscription_billing_history` also has conflicting BIGINT/UUID subscription identity definitions. The currently reviewed customer runtime grants for these membership tables are read-only. `user_memberships` is a second legacy model. These contracts cannot safely be combined by guessing a migration or writing into either model.
- The Razorpay/Cashfree provider-order module is scoped to synthetic Shop/catalog orders. Its persisted records have no verified HOWDI membership/Boost domain reference. Its provider verification does not itself create a domain entitlement.
- Existing Boost APIs retain the owner-scoped request and Admin review flow. An Admin `approved` result means review approved only: `promotion_active:false`, paid delivery unavailable, no budget reservation and no charge.
- Q-011 is HOWDI-owned monetization. NG51 merchant storefront and NG52 organisation-owned gateway collections must not be routed through HOWDI's merchant account by inference.

## Additive source work in this increment

`backend/q011-entitlement-binding-contract.cjs` is an **unmounted policy seam**, not a route or database adapter. It checks the server-internal binding facts a future reviewed transaction must compare: authenticated owner, domain reference, provider/order/payment/event linkage, signed-event evidence marker, unique-event status, server-approved immutable quote, amount/currency, final payment state, explicit no-refund/no-dispute/no-prior-binding evidence, and membership plan/catalog/billing-cycle/period. For Boost it also requires a separately approved budget record. It returns a decision only; it never inserts, updates, grants, charges, refunds, or delivers.

Callers must load these records inside an owner-scoped database transaction. They must not pass request-body payment evidence. The predicate is not an authentication mechanism and is not sufficient by itself to authorize an entitlement. A future implementation still requires database constraints/privileges, lock-and-idempotency behavior, event verification, and post-commit audit evidence.

For Boost, a valid payment before Admin review returns `pending_moderation` with `HOLD_FUNDS; KEEP_DELIVERY_DISABLED`; rejection returns `refund_required` for reconciliation; only an independent Admin moderation decision **and** a separately approved budget record can make the budget eligible for reservation. The current Admin Boost schema does not provide an approved budget record, so this seam will fail closed against today's stored Boost rows. Delivery remains behind an additional policy gate. No delivery worker is included.

## CW2 API contract now

These are the existing endpoints and truthful current states; CW2 should not display simulated purchase success.

| Endpoint | Current response/meaning |
|---|---|
| `GET /api/v8/subscriptions/plans` | `200`, canonical catalog, `billing_available:false`, `purchase_enabled:false` for non-free plans / informational only. |
| `GET /api/subscription/user/me` or `GET /api/memberships/user/me` | Authenticated self-read only; `membership`/`subscription` may be `null`; `billing_available:false`; no internal user or subscription IDs should be used as public references. |
| `POST /api/memberships/subscribe`, `POST /api/membership/subscribe`, `PUT /api/subscription/user/me`, `POST /api/memberships/renewal`, and cancellation writes | `503 {status:"error",code:"MONEY_DISABLED",message:"Subscription changes are disabled in this preview. No payment or access change was made."}` from the current canonical private contract. No request is persisted. |
| `GET /api/v8/boost/eligibility` | Authenticated eligibility; `payments.available:false`. |
| `POST /api/v8/boost/requests` | Creates a moderation request only (`201`, `pending`); no payment or delivery. |
| `GET /api/v8/boost/requests[/{BST-ref}]` | Owner-only request status. `approved` is review-only; `promotion_active:false`, `paid_promotion:"not_available"`. |
| `GET /api/admin/boosts` and review actions | Existing Admin-authorized queue and review remain authoritative. Preserve route policy and audit. Approval is not a payment or delivery grant. |
| `/api/v8/sandbox/checkout/provider-orders` | Existing isolated synthetic Shop checkout only; not an entitlement or Boost payment API. |

### Reuse contract when persistence is approved

Keep the existing resource paths and authentication model; do not add a second billing API:

- `POST /api/memberships/subscribe` takes `{plan_code, provider, billing_cycle, idempotency_key}` and is to create an **owner-scoped pending purchase intent**, not an active entitlement. Return `202` with `intent_ref`, the same canonical `plan_code`, a server quote reference, provider checkout state, and `access:"NOT_ACTIVE"` only after the intent and provider order are durably bound in the approved transaction. This path currently returns the `503` above.
- `POST /api/memberships/renewal` retains its existing `auto_renew:boolean` preference meaning. It is not a charge request. `auto_renew:true` must stay unavailable until a supported provider mandate/token, renewal consent, retry/grace policy, and reconciliation worker are approved; no recurring capability is inferred from a one-time order.
- `POST /api/memberships/cancel` can be implemented only as an owner-scoped, idempotent cancellation request after schema review. Desired behavior is `CANCEL_AT_PERIOD_END` using the persisted period end; it must not immediately remove already-paid access, and cannot succeed if the actual expiry/effective end cannot be read and locked. It currently returns `503`.
- Expiry is a server-side time/worker transition, not a frontend timer or request. Resource authorization must deny access once the authoritative end time has passed even if a cleanup worker is delayed. An expiry worker and transition audit are not present in this delivery.
- Keep `GET /api/v8/boost/requests[/{BST-ref}]` as the owner's status source and existing Admin review as the moderation source. Any eventual payment intent belongs under the existing Boost request resource, bound to its owner and opaque request reference. There is no mounted payment-intent endpoint now. Payment success alone must never authorize delivery.

Recommended failure responses after a future route is separately approved: `401 SIGN_IN_REQUIRED`; `404 NOT_FOUND` for a foreign opaque reference; `409 IDEMPOTENCY_CONFLICT` for same key/different immutable request; `402 PAYMENT_FAILED` only after provider reconciliation confirms failure; `202 PROVIDER_OUTCOME_UNCERTAIN` for a nonterminal/provider-timeout result; `503 MONEY_DISABLED` or `SUBSCRIPTION_PERSISTENCE_UNAVAILABLE` with an explicit no-change statement. A timeout/uncertain result must reuse the same order and idempotency key; do not create a second charge.

## Normalized future UI states (contract proposal; not live endpoints)

The frontend should render these as domain states only after the persistence/provider work is approved and mounted. An `intent_ref` is an opaque public reference; never expose database IDs, provider secrets, event payloads, or account identifiers.

```json
{
  "status": "success",
  "subscription": {
    "intent_ref": "SUB-<opaque>",
    "plan_code": "HOWDI_PLUS",
    "state": "PENDING_PAYMENT",
    "access": "NOT_ACTIVE",
    "period_start": null,
    "period_end": null,
    "renewal_state": "NOT_CONFIGURED"
  },
  "payment": { "state": "PENDING", "provider": "razorpay_test" },
  "billing_available": true
}
```

- `202 PENDING_PAYMENT`: provider order is durably attached to the authenticated owner, plan, approved server quote and idempotency key. **No membership access is granted.**
- `202 PROVIDER_OUTCOME_UNCERTAIN`: do not create a second order; retain pending status and reconcile the same provider order.
- `402 PAYMENT_FAILED` / `PAYMENT_CANCELLED`: no entitlement; allow retry only through a new server-authorized idempotency key after reconciliation confirms the prior order is terminal.
- `200 CANCEL_AT_PERIOD_END`: only after the server reads/locks the current owner subscription and stores cancellation against its actual period end. Entitlement stays active only through that end. This is not implemented because existing schemas do not agree on the required period/cancellation fields.
- `200 EXPIRED`: server time and persisted period end determine access revocation; client time is not authoritative.
- `503 MONEY_DISABLED` / `SUBSCRIPTION_PERSISTENCE_UNAVAILABLE`: no order, subscription, entitlement or cancellation state changed.
- `401 SIGN_IN_REQUIRED`, `404 NOT_FOUND` for another owner's opaque reference, and `409 IDEMPOTENCY_CONFLICT` / stale version remain expected security and concurrency responses.

For Boost, preserve the current request/review API. A future domain-scoped payment intent may bind only to the authenticated request owner and exact `BST-` request reference. Payment-before-review must remain held with **zero delivery**; `rejected` after capture requires a separately authorized refund/reconciliation workflow. Only Admin-approved, non-self-reviewed requests may proceed to a separately authorized budget reservation; sponsored delivery requires an additional moderation, disclosure, audience, date and spend authorization gate.

## Persistent design gates before route implementation

1. Database owner approves one canonical subscription identity/schema after reconciling the two `user_subscriptions` definitions, `user_memberships`, billing history, current historical rows and retention. Do not add a parallel subscription architecture.
2. Database owner reviews owner binding, RLS/transaction actor context, non-owner runtime role, least-privilege grants, idempotency uniqueness, immutable provider-event linkage, refund/dispute state and rollback. Current source grants do not authorize these writes.
3. Product/Finance approves the paid price, currency, billing cycle, tax display, renewal semantics, cancellation effective time, grace period, expiry behavior and refund policy for each existing plan. `Prime`/`Super` remain unapproved and excluded.
4. Provider owner provisions only sandbox credentials/secrets through the approved secret store; webhook HTTPS host, provider product permissions, webhook events and test identity must be confirmed. No provider calls occurred in this increment.
5. Admin/Finance approves Boost funding/hold/refund policy, independent moderation authority, budget reservation/release, placement disclosure and delivery authorization. No money or Boost delivery worker is enabled.
6. After those decisions, implement and test a single transaction that locks the owner intent and provider order, validates exact provider/order/payment/event/amount/currency/plan binding, inserts audit/ledger evidence, transitions entitlement idempotently, and commits before the API reports active. Reconcile provider uncertainty before retry; never grant from browser-return data.

## Test evidence

The new `backend/tests/q011-entitlement-binding-contract.test.cjs` suite exercises canonical-plan allowlisting, missing verification records, Account A/B mismatch, domain/order/event mismatch, replay, pending/failed/cancelled/refunded states, amount mismatch, membership period and active-state conflicts, Boost moderation hold/rejection/independent reviewer, and duplicate budget/delivery prevention. It is pure Node test coverage; it is **not** PostgreSQL, provider sandbox, authenticated API or E2E acceptance.
