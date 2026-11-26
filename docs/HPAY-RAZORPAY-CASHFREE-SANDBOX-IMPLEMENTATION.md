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

## Database-owner review: REVISED PROPOSAL — NOT APPROVED/NOT EXECUTED

The unapplied `backend/sql/phase3-sandbox-payment-providers.sql` contains a revised owner-run proposal. It must not be executed until a DB owner approves the exact target, DDL hash and rollback. It creates four payment data tables and two protected context tables. All six use `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. The runtime role is rejected if it owns the tables, has superuser/`BYPASSRLS`/database-creation/role-creation/replication powers, is a member of `howdi_b0_dba`, or has `CREATE` on `public`. The database owner is also rejected if superuser or `BYPASSRLS`.

`backend/sandbox-payment-db-context.cjs` signs actor and webhook scopes. The server derives actor identity only from the active Customer session. Each transaction begins, sets HMAC-signed context using transaction-local `set_config(..., true)`, and calls an owner-controlled authorization function. Startup readiness now checks runtime `EXECUTE` privileges for both authorization functions as well as scope helpers. A random nonce is inserted once and bound to `txid_current()` and `pg_backend_pid()`; RLS checks the signature, 60-second issue window, nonce, transaction and connection. A later transaction cannot replay that context. Aborted transactions roll back the nonce and associated data writes. Expired nonce rows are retained one day and removable only through the owner-only cleanup function. Checked-out PostgreSQL clients are discarded on connection/protocol errors or failed rollback; ordinary statement errors with successful rollback may reuse the connection.

The 32-byte signing key is supplied through `HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET` (64 hex characters); optional key ID is `HOWDI_SANDBOX_DB_ACTOR_KEY_ID` (default `sandbox-v1`). Provision it through the protected secret store and insert a matching protected DB key row only by the authorized owner on the approved disposable target. Runtime has no key/nonce table privileges. PostgreSQL bind-parameter/statement logging for `set_config` context must be verified redacted/disabled before acceptance; context signatures and key values must not enter logs. The SQL installs `pgcrypto` in `public` when required and pins each security-definer function to `pg_catalog, public, pg_temp`; HMAC comparison is constant-time.

Data policy contract:

- `orders`: actor scope reads/writes only `user_id = verified actor`. A separate signed webhook scope can read exactly one `(provider, provider_order_id)` row; webhook writes open a new actor-bound transaction using the matched row's owner.
- `events`, `refunds` and `refund_events`: actor-only policies. Both event tables include `user_id` and composite owner-bound foreign keys to their order/refund. Provider/event uniqueness remains atomic for replay detection.
- `howdi_b0_dba` has an explicit maintenance policy. Runtime keeps only required `SELECT`/`INSERT` and exact-column `UPDATE`, with no `DELETE`, `TRUNCATE`, DDL, key/nonce access or maintenance function execution. Runtime event tables are append-only.
- Readiness fails unless ownership, forced RLS, policies, function ownership/search paths, protected key availability, role membership and exact grants pass. None of these policies has been tested on a PostgreSQL server yet.

### Target, owner, and rollback guards

No exact database name/OID or execution authorization is approved for this feature. The DB owner must name a fresh disposable database, confirm absence, and record cluster ID, endpoint, database OID, owner identity, actual serving pool role, baseline schema, `pgcrypto` version/schema, marker absence, role membership and parameter-log configuration. `howdi_b0_dba` and `howdi_b0_runtime` are proposal assumptions, not approvals. Confirm owner privileges, protected key provisioning and cleanup scope. The SQL's disposable-name allowlist is only a secondary guard and does not replace exact target authorization.

Rollback plan for the revised disposable-only packet: abort the DDL transaction before COMMIT on any preflight or test failure. After committed test setup, first verify exact approved cluster/database identity, OID, owner, all six table OIDs and marker comments, all ten function signatures/owners, and absence of non-test dependencies or remaining test rows. Under the approved DB-owner connection, drop only the packet objects (no `CASCADE`) in dependency order: refund events, refunds, provider events, provider orders, context nonces, actor keys; then drop only the packet functions by exact signature: `howdi_sandbox_payment_actor_context_ready()`, `howdi_sandbox_payment_webhook_scope(text,text)`, `howdi_sandbox_payment_actor_id()`, `howdi_sandbox_payment_actor_context_valid()`, `howdi_sandbox_payment_authorize_actor_context()`, `howdi_sandbox_payment_authorize_webhook_context()`, `howdi_sandbox_payment_actor_payload_valid()`, `howdi_sandbox_payment_webhook_payload_valid()`, `howdi_sandbox_payment_constant_time_equal(bytea,bytea)`, and `howdi_sandbox_payment_cleanup_context_nonces()`. Verify their absence and preserve the receipt. `pgcrypto` is left installed by default. Drop it only if the preflight receipt proves it was absent before this packet, this packet installed it, and no other dependent object exists; never use `CASCADE`. Do not drop the database or alter any unrelated object without separate authorization.

### Required PostgreSQL acceptance plan

On the exact owner-approved disposable target only:

1. Account A and B create orders. Under signed A context, direct runtime `SELECT` returns only A rows; under B, only B. A cannot read, update or insert event/refund rows against B order IDs. Repeat over authenticated HTTP.
2. Missing, malformed, expired, mismatched, consumed or cross-transaction actor signatures fail closed. A forged webhook scope reveals nothing; a signed webhook scope can select one provider/order row but cannot write without actor context.
3. Run concurrent same-key order claims; same-key/different-payload conflict; identical webhook replay; changed event payload conflict; delayed/out-of-order transitions cannot move paid/final state backwards.
4. Run concurrent partial refunds and prove reserved total never exceeds confirmed paid amount. Verify uncertain refunds stay reserved, no automatic retry, and transaction aborts leave no partial rows.
5. As runtime, prove no mutation of user IDs, amount, request hash, events or protected keys/nonces; no `DELETE`/`TRUNCATE`, maintenance call or `SET ROLE howdi_b0_dba`.
6. Verify nonce consumption/rollback, owner cleanup, exact object OIDs/markers and guarded rollback. Fixtures remain synthetic; no provider API is needed for these DB tests.

## Turbo boundary

Turbo is not implemented or activated by this candidate. Proposed boundary only:

`HOWDI domain request -> Turbo orchestration -> explicitly selected approved provider -> verified provider state -> domain-owned fulfillment`

Turbo requires a separate product and routing-policy approval. It must not hold value, transfer funds, claim payment-aggregator status, or automatically fail over after an uncertain attempt. Reconciliation of the original provider attempt must happen first. Provider selection, marketplace/split settlement, subscriptions and payouts are outside this candidate.

## Acceptance still required

1. DB owner identifies and authorizes an absent fresh disposable database, exact cluster/database OID, owner, pool role, baseline and cleanup scope; reviews the revised SQL/grant hash; then runs SQL acceptance.
2. Authorized provider operator provisions sandbox-only credentials and webhook secrets through the protected secret store. Confirm provider-approved Cashfree test phone and an isolated HTTPS callback origin.
3. Run (a) SQL Account A/B and privilege tests, (b) provider sandbox HTTP scenarios, then (c) authenticated backend lifecycle tests as separate evidence classes. Record only redacted provider references/status and timestamps.
4. Keep `MONEY_DISABLED=true`; no persistent schema, live provider configuration, marketplace/split settlement, deployment or real money movement.

### Protected sandbox configuration request

| Provider | Required item | Purpose | Owner and secure method | Status |
| --- | --- | --- | --- | --- |
| Razorpay | Test Key ID + Test Key Secret | Test-mode authenticated create/fetch/refund calls | Merchant operator provisions in approved secret store | Not available here |
| Razorpay | Test webhook signing secret | Raw-body webhook verification | Same store, distinct from API secret | Not available here |
| Cashfree | Sandbox Client ID + Client Secret | Sandbox Orders/Payments/Refund APIs | Merchant operator provisions in approved secret store | Not available here |
| Cashfree | Sandbox webhook secret | Timestamp + original raw-body verification | Protected secret store | Not available here |
| Cashfree | Provider-approved sandbox phone | Synthetic Customer data in Cashfree order request | Founder/operator confirms a test identity; do not use customer PII | Not confirmed |
| Both | Isolated HTTPS callback host | Provider callback registration at `/api/v8/sandbox/checkout/providers/razorpay/webhook` and `/api/v8/sandbox/checkout/providers/cashfree/webhook` | Antigravity/infra owner supplies a non-production public TLS host and registers sandbox callbacks | Not available |
| Database | Fresh disposable database, cluster ID, endpoint, DB OID, owner and actual runtime role | Isolated DDL and RLS tests | Authorized DB owner identifies and separately approves exact target and cleanup | Not approved |
| Database/backend | Actor HMAC key + key ID + matching owner-only DB key row | Sign transaction-local account/webhook context | Protected secret store + parameterized owner insertion only on approved disposable DB | Not provisioned |

Flags remain isolated: `NODE_ENV=development|test`, `MONEY_DISABLED=true`, `HOWDI_PREVIEW_SANDBOX=1`, `HOWDI_SANDBOX_CHECKOUT=1`, provider-specific sandbox flags, and the protected context key. They do not enable production payment routes.

### Provider uncertainty and recovery matrix

| Condition | Fail-closed behavior | Retry / recovery |
| --- | --- | --- |
| Razorpay Create Order response lost before provider ID is saved | Mark local order `uncertain`; do not return checkout or guess an ID | No automatic second create. Reconcile unique receipt/order evidence with merchant provider records; source currently has no automated lookup by receipt |
| Razorpay known 400/401/403/404/422 rejection | Treat as definite rejection and mark failed | A new user operation may start after correcting input/config; no retry of an uncertain operation |
| Provider 408/409/429/5xx, transport failure or malformed response | Treat as uncertain because request may have been accepted | Reconcile the same operation; never create another attempt automatically |
| Cashfree create response lost | Deterministic order ID is stored before request; mark uncertain | GET the same order and its payments; verify order, exact amount/currency and successful payment before changing state |
| Cashfree termination requested | No HOWDI cancellation route exists yet | Cashfree supports a terminate PATCH, but `TERMINATION_REQUESTED` is not final and an active successful transaction can prevent termination. Poll GET to a definitive state; no blind retry |
| Razorpay order cancellation | No order-cancellation route is implemented or included in reviewed Create/Fetch endpoints | Do not substitute refund for cancellation; remain pending provider contract |
| Duplicate/delayed webhook | Unique provider event ID, payload hash and monotonic transition checks | Identical replay is idempotent; changed contents conflict; no fulfillment is wired here |
| Order/amount/currency/account mismatch or multiple successful payments | Keep operation blocked for reconciliation | Manual resolution only; no fulfillment or retry |
| Refund response uncertain | Keep refund amount reserved in `uncertain` | Provider lookup/reconcile using stable refund ID; no automatic second refund |
| Concurrent refund or over-cap amount | Order lock and atomic reserved-amount cap | Reject above confirmed paid amount; retry only if existing operation has a definite terminal failure |

## Explicitly unimplemented or unverified

- No actual Razorpay or Cashfree sandbox API call has been made. The current adapter tests use mocked fetch responses only; test credentials, webhook secrets, and the approved disposable database are not present in this execution environment.
- Razorpay order creation with a lost response is unresolved when no provider order ID was durably received. This candidate does not guess an ID, retry order creation, or mark the order payable. The order remains blocked for manual provider reconciliation.
- No provider cancellation route is exposed by HOWDI. Cashfree documents an order-termination PATCH, but it is asynchronous/conditional and not implemented here; `TERMINATION_REQUESTED` still requires GET reconciliation. Razorpay order cancellation is not in the reviewed Create/Fetch Orders contract. Local expiry is not provider cancellation.
- Cashfree merchant-side payment/order reconciliation reports and marketplace/split settlement capabilities have not been tested. Razorpay and Cashfree merchant account/KYC status supplied by the Founder does not itself prove those products or sandbox credentials are enabled.
- No Turbo orchestration, subscription billing, payout, dispute, chargeback, domain fulfillment, production schema, or live-money path is implemented.

Repository handover receipt: `docs/handover/hpay-sandbox-security-20261126/README.md`.
