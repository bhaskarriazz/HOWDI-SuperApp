# HPAY Razorpay and Cashfree Sandbox Implementation

Status: isolated source candidate; provider sandbox and PostgreSQL runtime acceptance are still blocked. This document and `backend/sql/phase3-sandbox-payment-providers.sql` do not authorize DDL, gateway calls, real charges, deployment, or production activation.

## Existing finance architecture reconciled

| Existing source | Current role | Provider integration gap |
| --- | --- | --- |
| `backend/hpay-financial-sandbox.cjs` | In-memory, synthetic ledger/control rehearsals for wallet, membership, Shop orders, Boost and tips. | Not a persistent provider ledger; no merchant gateway calls. |
| `backend/hpay-reconciliation-sandbox.cjs` and `backend/hpay-sandbox-routes.cjs` | Preset admin-side reconciliation rehearsal; explicitly reports no provider calls or financial persistence. | Not Customer checkout and not evidence of real provider reconciliation. |
| `backend/q011-dispute-refund-sandbox.cjs`, Q-011 subscription/payout/commission modules | Synthetic review/state rehearsals; no provider disbursement or actual refund. | Keep review separate from execution; no payouts, subscriptions, settlement, or Turbo routing added here. |
| `backend/sandbox-payment-providers.cjs` | Existing isolated provider-checkout seam with production money guard, synthetic catalogue, Customer-session ownership and disposable DB gate. | Extended in this candidate with Cashfree payment evidence/recovery and provider refunds; still requires approved schema and real sandbox tests. |

The new adapter is intentionally separate from the synthetic HPay rehearsal and does not wire an HPay, Shop, Work, Move, Learn, subscription, or other domain fulfillment path.

## Implemented candidate

The existing guarded `/api/v8/sandbox/checkout/provider-orders` adapter now supports Razorpay Test and Cashfree Sandbox order creation, payment reconciliation, signed webhook reconciliation, and sandbox refund creation/status reconciliation. Prices remain server-derived from the synthetic catalogue. Caller identity comes from the authenticated HOWDI Customer session. All DTOs identify sandbox/non-real-money behavior; the adapter does not fulfill domain orders or alter HPay.

Cashfree is pinned to API version `2026-01-01`. Order creation sends a stable UUID idempotency key and server expiry; an uncertain create is recovered by provider GET rather than a second create. Paid status requires a matching successful payment record with exact order, amount, and currency. Cashfree webhook signature validation uses the timestamp and original raw body bytes.

Refunds require a locally verified paid sandbox order with a provider payment ID. Partial amounts are reserved under an order lock; the provider request uses its idempotency key; pending/uncertain amounts remain reserved; an uncertain operation is reconciled by provider lookup and never retried automatically. Refund DTOs omit account and provider identifiers. No domain fulfillment, customer refund promise, real-money refund, payout, or settlement is triggered.

Cashfree `TERMINATION_REQUESTED` is retained as `uncertain` with checkout hidden until a provider lookup returns a terminal state. A confirmed `TERMINATED` response maps to `cancelled`; it is not mislabeled as a payment failure. This candidate does not issue provider cancellation requests or expose a cancellation API. Razorpay cancellation remains unsupported pending a verified provider contract.

## Current execution guards

The candidate remains disabled unless all existing preview gates pass: non-production Node mode, `MONEY_DISABLED=true`, `HOWDI_PREVIEW_SANDBOX=1`, `HOWDI_SANDBOX_CHECKOUT=1`, provider-specific sandbox enablement, owner-installed schema markers and exact runtime grants, and a database accepted by `databaseAllowed`. Persistent `howdi_b0_preview` and `howdi_b0_runtime` are rejected. The SQL is an owner-run proposal for a newly verified disposable database only; it is not a numbered migration and has not been applied.

Required protected sandbox configuration names are `HOWDI_RAZORPAY_TEST_KEY_ID`, `HOWDI_RAZORPAY_TEST_KEY_SECRET`, `HOWDI_RAZORPAY_TEST_WEBHOOK_SECRET`, `HOWDI_CASHFREE_SANDBOX_CLIENT_ID`, `HOWDI_CASHFREE_SANDBOX_CLIENT_SECRET`, `HOWDI_CASHFREE_SANDBOX_WEBHOOK_SECRET`, and a provider-approved `HOWDI_CASHFREE_SANDBOX_TEST_PHONE`. No values are stored in this source. Load them only through the approved secret store in an isolated test environment.

## Database-owner review: NOT READY TO EXECUTE

The current SQL creates four tables owned by `howdi_b0_dba`. It revokes PUBLIC and runtime-role rights, then grants `howdi_b0_runtime` table-level `SELECT, INSERT`, plus column-limited `UPDATE` on order/refund state and provider-reference fields. It grants no runtime `DELETE`, `TRUNCATE`, or schema creation. The SQL preflight currently requires the connected role to be database owner `howdi_b0_dba`, a login-enabled restricted `howdi_b0_runtime`, absent target objects, and one of the disposable-name patterns. Those conditions are not verified for any named target.

**Critical unresolved isolation defect:** the tables have no RLS, while the application role can select all rows directly. API routes derive `user_id` from the verified HOWDI session and parameterize owner filters, but that is only API-layer isolation; it does not constrain a direct query using the runtime DB credential. Do not execute the current SQL or count it as database acceptance.

Required revision before DB-owner execution: enable and `FORCE ROW LEVEL SECURITY` on all four tables; ensure the runtime role is not owner, superuser, or `BYPASSRLS`; bind every transaction to a verified session actor with a short-lived, signed actor context validated by a fixed-search-path owner-controlled function; and include `user_id` plus owner-bound constraints on both event tables so their RLS policies do not depend on an unscoped event reference. Direct table access must be denied or RLS-constrained, with only the exact required column grants retained. The signing key must be protected from the runtime SQL role and logs. This is a design requirement, not implemented SQL; the route/connection transaction changes and policy SQL need review before the proposal can be executed.

### Target, owner, and rollback guards

No database name, cluster/OID, or owner authorization is currently approved for this feature. The DB owner must identify a fresh disposable database, confirm absence, provide its exact cluster/database OID and owner role, and verify that the app runtime role has no inherited owner, superuser, `BYPASSRLS`, `CREATEDB`, or `CREATEROLE` privilege. The current script assumes `howdi_b0_dba`; do not treat that assumption as owner approval. Confirm the baseline schema, `pgcrypto` version/availability, marker absence, and cleanup permission before revised DDL.

Rollback plan for the revised disposable-only packet: abort the DDL transaction before COMMIT on any preflight or test failure. After committed test setup, first verify exact approved cluster/database identity, OID, owner, all four object OIDs and marker comments, and absence of non-test dependencies or remaining test rows. As that database owner, drop only `howdi_sandbox_provider_refund_events`, `howdi_sandbox_provider_refunds`, `howdi_sandbox_provider_events`, and `howdi_sandbox_provider_orders`, in that order and without `CASCADE`; then verify absence and preserve the receipt. Do not drop the database or alter any other object without separate authorization.

### Required PostgreSQL acceptance plan

On the owner-approved disposable target only: run two concurrent creates with the same `(user_id, idempotency_key)` and confirm one provider order; reject same-key/different-payload replay; run concurrent partial refunds and prove the reserved total never exceeds the verified capture; replay and reorder payment/refund events; test Account A/B direct SQL and authenticated HTTP isolation under RLS; revoke/restore provider approval/config and confirm fail-closed behavior; inject transaction aborts and prove no partial order/refund/event writes; test runtime inability to mutate approvals or protected columns; and verify guarded rollback. All provider IDs and data must be synthetic.

## Turbo boundary

Turbo is not implemented or activated by this candidate. Proposed boundary only:

`HOWDI domain request -> Turbo orchestration -> explicitly selected approved provider -> verified provider state -> domain-owned fulfillment`

Turbo requires a separate product and routing-policy approval. It must not hold value, transfer funds, claim payment-aggregator status, or automatically fail over after an uncertain attempt. Reconciliation of the original provider attempt must happen first. Provider selection, marketplace/split settlement, subscriptions and payouts are outside this candidate.

## Acceptance still required

1. Authorized DB owner confirms an absent fresh disposable database, owner, role, baseline schema, and cleanup scope; reviews and separately approves the SQL/grants; then executes account-isolation, idempotency/concurrency, transaction rollback, direct-privilege, and cleanup tests there.
2. Authorized operator provisions separate Razorpay Test and Cashfree Sandbox credentials and webhook secrets in the approved protected secret store, without exposing values. Confirm the configured Cashfree test phone is provider-approved.
3. Execute provider sandbox success/failure/cancel/pending, signature rejection, replay/out-of-order callback, amount mismatch, refund and uncertain-outcome reconciliation tests. Capture only redacted provider response identifiers/status and operation timestamps.
4. Obtain independent review of the runtime role's row-access boundary. The current proposal grants table-level SELECT/INSERT with API-level `user_id` filtering; it does not enable RLS. Do not describe it as database RLS.
5. Keep `MONEY_DISABLED=true`; any later live provider configuration, persistent schema, marketplace settlement, production release or money movement needs separate authorization.

## Explicitly unimplemented or unverified

- No actual Razorpay or Cashfree sandbox API call has been made. The current adapter tests use mocked fetch responses only; test credentials, webhook secrets, and the approved disposable database are not present in this execution environment.
- Razorpay order creation with a lost response is unresolved when no provider order ID was durably received. This candidate does not guess an ID, retry order creation, or mark the order payable. The order remains blocked for manual provider reconciliation.
- No provider cancellation route is exposed. Cashfree order termination and Razorpay order cancellation need provider-specific reviewed semantics and a confirmed response contract before implementing cancellation; local expiry is not treated as provider cancellation.
- Cashfree merchant-side payment/order reconciliation reports and marketplace/split settlement capabilities have not been tested. Razorpay and Cashfree merchant account/KYC status supplied by the Founder does not itself prove those products or sandbox credentials are enabled.
- No Turbo orchestration, subscription billing, payout, dispute, chargeback, domain fulfillment, production schema, or live-money path is implemented.
