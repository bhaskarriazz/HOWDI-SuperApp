# K5-NG52 — Business-Owned Payment Gateway Source Audit

**Date:** 28 November 2026

**Review branch:** `codex/ng52-business-gateway-audit-20261128`

**Source base:** `codex/q011-entitlement-binding-contract-20261128` at `7195cc392bcce459691615a97c423318fbb31d9e`

**Scope:** Source inspection and proposed contracts only.

## Scope and evidence limits

This handoff inspects the pinned source tree and the NG52 material available in the current tracker/document records. It does not modify application code, mount routes, contact a provider, inspect or mutate a database, collect credentials, run a payment, or change `MONEY_DISABLED=true`. All statuses below describe source, not serving-runtime acceptance.

The active Master Tracker tabs inspected did not return rows for the literal `NG52`/`K5-NG52` labels. The available NG52-specific requirement source is the historical [HOWDI Product Studio Blueprint Reconciliation](https://docs.google.com/document/d/1JPkoAMUzUrWE7fAMnEmpwbxq3ELvgnT2/edit), last modified 28 October 2026. It records K5-NG52.1 as founder-decision-required and K5-NG52.2 as not verified. Treat it as reconciliation evidence, not proof of current runtime behavior. The founder’s current directive controls this audit.

## Summary

The repository contains tenant-scoped organisation ordering, POS recordkeeping, school fee records, platform-owned HPay records, and a guarded HOWDI-platform Razorpay/Cashfree sandbox adapter. It does **not** contain a verified business-owned provider-account connection and transaction lifecycle for NG52. HPay merchant rows are user-owned display/acceptance records, not verified organisation/vendor gateway credentials or provider account bindings. The business-owned gateway requirement is therefore **not implemented / runtime unverified**, despite adjacent source capability.

No implementation or migration is proposed in this branch. The minimum path is to settle legal/provider ownership decisions, map the existing vendor and organisation identities, review a compatible extension of HPay’s existing payment records, then build and test one selected business checkout lifecycle under a disposable environment. Do not create a second HPay ledger or provider backend.

## Existing-source gap matrix

| Domain / component | Verified source capability | Status for NG52 | Exact gap / dependency |
|---|---|---|---|
| Organisation identity and scope | Organisation routes require an authenticated viewer; selected organisation context is resolved server-side. Organisation DB helper sets transaction-local scope, tenant, user, and admin context (`backend/org/org-routes-v8.cjs`; `backend/org/org-db.cjs:5,26-27`). | Existing foundation; source only | A gateway connection resource and permission do not exist in this layer. New routes must derive tenant from the verified selected Space and use the same transaction/RLS boundary; never accept an arbitrary tenant ID as authority. Runtime RLS/role behavior was not tested here. |
| Organisation Shop / grocery orders | `/api/v8/org/shop/*` maps to `org-shop.cjs`; ordering is authenticated and tenant-scoped. Its source comment says there is no checkout/payment; responses expose `payment_processing: 'not_connected'` (`backend/org/org-routes-v8.cjs` around 98-103; `backend/org/org-shop.cjs:2-4,62`). | Order records only | Missing a payable-order/merchant binding, business provider connection, provider checkout session, verified status transition, refund mapping, and settlement reconciliation. Existing stock/order invariants must remain the source of obligation amount and ownership. |
| Organisation POS | `org-pos.cjs` provides counters, bill, tender labels, returns and cash-count records. It explicitly states “RECORDS ONLY”; `NOPAY` is `payment_processing: 'not_connected'` (`backend/org/org-pos.cjs:3,15`). `finalise` records an offline bill/tender, not a provider charge; return source is `not_issued` (around 251-335). | Recordkeeping, not gateway | Cash/UPI/card labels are not evidence of payment. No provider order/payment reference, verified capture, refund, or settlement link. Do not reinterpret historical finalised bills as gateway-paid. Existing `pos.view`, `pos.sell`, `pos.manage` permissions are not gateway permissions. |
| School / institute fees | Fee obligations/status and reports are tenant-scoped records. Source restricts statuses to `issued`, `paid_offline_recorded`, `waived` and labels collection as not connected (`backend/school/school-academics.cjs:8,16,325-357`; `backend/school/school-structure.cjs:190-209`). | Fee records only | No verified online payment/provider event/invoice-payment binding. A `paid_offline_recorded` status must not be treated as a provider-confirmed capture. Legal supplier, payer, fee/refund authority, and settlement beneficiary require institution-specific decisions. |
| HOWDI Shop checkout | Server requires session and the checkout route returns `409 SERVER_PRICING_REQUIRED` until an authoritative priced cart exists. Its payment-intent insert derives amount/currency and user from an owned open checkout, but response explicitly says actual charge/settlement requires HPay or an external provider (`backend/server.js:60573-60624`). | Platform Shop intent scaffold | This intent is user-owned and does not select a vendor/organisation-owned merchant account. It is not NG52 merchant checkout. Preserve the pricing and ownership checks; do not treat intent creation as payment. |
| HPay v164a payment/settlement records | Existing platform-oriented intent fields include `payer_user_id`, `module`, `reference_id`, amount/currency, source/provider reference, idempotency, status and metadata. Settlement records use `beneficiary_user_id/type`, module/reference, gross/fees/net/status/payout reference (`backend/server.js:61583-61620`). Payment-intent POST remains `409 SERVER_PRICING_REQUIRED` when no authoritative payable obligation is present (`61660-61665`). | Reusable records, but not sufficient for NG52 | No verified connection foreign key, tenant/vendor owner binding, provider-account identity, or evidence that settlement beneficiary equals the legal business/provider destination. A compatible extension may be possible after schema/data review; no second ledger should be created. |
| HPay v164b “merchant” | `howdi_hpay_merchants_v164b` is unique on `owner_user_id` and stores display name, verification/acceptance status, settlement metadata and risk (`backend/server.js:61735-61743`). The merchant POST upserts from the signed-in user (`61820-61829`). Payment-link/QR fixed amounts are rejected without a server-priced order (`61837-61840,61853-61855`). | Merchant profile scaffold, not BYO gateway | It is user-scoped, has no verified provider-account connection or tenant/vendor association, and `settlement_metadata` is not a secret-safe, verified destination contract. Do not equate this row with a connected Razorpay/Cashfree business account. |
| HPay webhooks | v164b accepts signed raw-body requests using `HPAY_WEBHOOK_SECRET`, records provider/event IDs idempotently (`backend/server.js:61923-61945`). | Generic HPay event intake only | Source shown does not bind an event to a tenant-specific connection version/account, compare a verified provider order’s amount/currency/account to the internal payable obligation, or reconcile a business settlement/fulfillment. Signature validity alone is not a captured-payment proof. |
| HPay refunds / settlement / payout | Generic refund and settlement/payout records/routes exist (`backend/server.js:61599-61620,61780-61809,61890-61920`; SR-02 closure map `backend/security-sr02.cjs:77-79`). | Adjacent platform records; no NG52 acceptance | No demonstrated business-connection-bound refund cap/authorization or provider reconciliation lifecycle. Do not activate or claim direct merchant settlement/payout. |
| Razorpay / Cashfree sandbox adapter | `backend/sandbox-payment-providers.cjs` requires preview/test flags, `MONEY_DISABLED=true`, protected actor context, synthetic orders, and an allowlisted disposable DB; its SQL uses owner-scoped RLS/FORCE RLS (`backend/sql/phase3-sandbox-payment-providers.sql:337-372`). | Platform sandbox only | Credentials are HOWDI test environment inputs, not per-tenant connected accounts. The adapter’s synthetic user order flow is not NG52. No calls were made in this audit. |
| Vendor / merchant operations | Vendor product/order endpoints are tied to the authenticated vendor profile and support fulfilment/order management in `backend/server.js` (search around `/api/vendor/products`, `/api/vendor/orders`, and `getVendorForUser`). | Commerce/fulfilment exists | Source inspection did not find a verified vendor-owned Razorpay/Cashfree account-connection model. Vendor payment lifecycle, provider account verification, event binding and settlement reconciliation remain missing/unverified. |

### Capability and status classification

- **Existing:** organisation membership/selected-Space and tenant-scope foundation; organisation grocery order records; POS bills and offline tender labels; school fee records; vendor catalogue/order fulfilment; platform HPay payment, refund, settlement and webhook record scaffolds; guarded platform sandbox adapters.
- **Not proven by these records:** a real customer charge, business-owned merchant account connected to HOWDI, provider-confirmed payment, business refund, direct provider settlement, or verified reconciliation.
- **NG52 state:** no business-owned gateway connection contract found in source; no mounted/verified NG52 lifecycle found. Historical tracker/document statuses are not upgraded by this audit.

## Ownership terms that must remain distinct

| Term | Meaning for the proposed flow | What it must not be confused with |
|---|---|---|
| Merchant of Record (MoR) | The legally responsible seller for the particular goods/services and any legally required invoice/refund obligations. Must be established from the transaction and legal entity records. | The HOWDI account, HPay brand, provider, cashier, or payment-method label. A role/profile alone does not establish MoR authority. |
| Settlement beneficiary | The verified legal/business recipient account to which the provider settles funds, under the provider’s approved product and agreement. | The provider itself, an HPay user wallet, or an unverified `settlement_metadata` JSON field. It may be the MoR but that relationship must be verified. |
| Payment provider | A processor/acquirer, such as an approved Razorpay or Cashfree product, which creates/authorizes/captures/refunds provider transactions under its terms. | The MoR, the settlement beneficiary, or HOWDI’s internal orchestration layer. Availability of a merchant account does not prove account-connect, marketplace, split, or submerchant capability. |
| Customer payment method | The buyer’s selected card, UPI, net-banking, wallet or other provider-supported instrument/token. | Merchant identity or authority. HOWDI must not store raw card credentials or treat a client-supplied payment-method label as successful payment. |

NG51/NG52 must preserve each school, institute, vendor or organisation’s separately authorized merchant ownership. Do not route those collections automatically through HOWDI’s Razorpay account. Do not assume provider product support for connected accounts, submerchants, splits or direct settlement; Finance/provider owners must verify that separately against the selected geography/product.

## Proposed NG52 API contract (design only; unmounted)

The following is a bounded proposal for review, **not an existing API**. Paths and response names may be adjusted to established route conventions after owner decisions. No credentials are included in client DTOs.

### Principal and scope resolution

- **Organisation:** require an active authenticated account, a server-resolved selected Space, active membership, organization account status, and a separately approved gateway-management capability. Tenant scope is taken from the verified context and enforced through existing tenant transaction/RLS helpers; ignore body/query tenant IDs for authority.
- **Vendor:** require an active authenticated account, resolve the owner’s active vendor profile server-side (the existing `getVendorForUser` pattern), and verify approved vendor state plus a dedicated approved gateway permission.
- **School/institute:** use the existing organisation tenant and school membership/permission model; require an approved finance/fee-management capability. Do not infer that School Accountant or general role membership authorizes connecting an account or refunding.
- The exact capability names and eligible role grants are **Founder/Finance/Admin decisions**. No new grant is implied by this document.

### Proposed routes and public DTOs

| Proposed operation | Purpose / contract |
|---|---|
| `GET /api/v8/org/gateway-settings` and corresponding vendor/school scope | Return connection `ref`, provider, owner kind, display label, verification/connection state, enabled transaction capabilities, last verified time, and redacted account suffix only if permitted. Never return key/secret/token, internal IDs, or unverified permissions. Missing connection returns a typed `not_connected` state. |
| `POST /api/v8/org/gateway-connections` and corresponding owner route | Begin provider connection using a provider-approved hosted authorization flow if the chosen provider product supports it, or register a secret-vault reference provisioned out of band. Request contains provider and owner-scoped configuration choice, not a plaintext secret. Return opaque `connection_ref`, `pending_verification`, and an expiring provider action URL where supported. If the supported provider flow is unknown/unavailable, fail closed with `PROVIDER_CONNECTION_UNAVAILABLE`; do not invent it. |
| `POST /api/v8/org/gateway-connections/:ref/verify` | Server-side verification/reverification of the exact connection version and provider account. Return verified/failed/pending without credentials. Only approved operations roles; immutable audit record. |
| `DELETE /api/v8/org/gateway-connections/:ref` (or explicit disable) | Revoke/disable new payment initiation for that exact owner and version. Existing pending/uncertain transactions remain reconciled; deletion must not erase financial history or turn an uncertain provider charge into failure. |
| `POST /api/v8/org/payment-intents` (consumer order scoped) | Body supplies only opaque payable order reference and approved payment method selection. Server resolves the order, seller/MoR, verified connection/version, currency and amount from authoritative records, then binds an idempotent existing HPay intent to owner + order + connection version. It returns a pending provider session/action, never `paid` from browser input. |
| `GET /api/v8/org/payment-intents/:ref` and analogous vendor/school route | Return owner-authorized transaction state, amount/currency and timestamps. `succeeded` is exposed only after provider and internal obligation binding are verified; account/tenant mismatch is indistinguishable from absence where needed. |
| `POST /api/v8/payment-webhooks/:provider` | Provider-to-server endpoint, no user session. Use provider-specific raw-body signature verification and lookup by provider account/connection version; enforce event ID uniqueness/idempotency. Confirm provider transaction/order/account, amount and currency against the HPay intent and domain payable record before a single transaction advances payment state and domain fulfillment. Preserve unrecognized, stale, mismatched or out-of-order events for quarantine/reconciliation, not success. |
| `POST /api/v8/org/payment-intents/:ref/refunds` | Owner-scoped refund request against a provider-confirmed capture only. Check active authority, remaining refundable amount (`captured - successful refunds - pending refunds`), reason, idempotency and provider/account binding; return `requested`/`pending` until provider confirmation. No arbitrary amount or refund of offline tender. |
| `GET /api/v8/org/settlements` and corresponding owner route | Read-only tenant/vendor-scoped settlement and reconciliation rows derived from provider reports/events, showing gross/fee/net, currency, provider settlement reference, destination label, status and discrepancy. No payout initiation in this proposal. |

### Common response/error rules

Response DTOs use opaque public references only (`connection_ref`, `order_ref`, `payment_ref`, `refund_ref`, `settlement_ref`); no database sequence or UUID. Client never decides `owner`, `tenant`, MoR, amount, currency, provider account or entitlement/status. Suggested errors: `401 SIGN_IN_REQUIRED`, `403 GATEWAY_PERMISSION_REQUIRED`, `404 RESOURCE_NOT_FOUND` (no cross-tenant existence leak), `409 STATE_CONFLICT` / `IDEMPOTENCY_CONFLICT`, `422 ORDER_NOT_PAYABLE` / `CONNECTION_NOT_VERIFIED`, `503 PROVIDER_CONNECTION_UNAVAILABLE` / `PAYMENT_RECONCILIATION_REQUIRED`. These codes are proposed, not source API evidence.

Every mutation must persist an audit event including authenticated actor and authority, owner scope, opaque reference, prior/new state, idempotency reference, provider event/reference where appropriate, and request correlation metadata. Secret values and full provider payloads with sensitive fields must not be logged. Existing HPay ledger/payment-intent records should remain authoritative if a reviewed backward-compatible extension is feasible; avoid duplicating the ledger.

## Consolidated gap list

1. **Owner model:** existing HPay merchant is `owner_user_id` based. NG52 needs a verified mapping to an organisation tenant, school/institute, or vendor profile, including legal entity and authorized operator membership. There is no source evidence that these scopes are interchangeable.
2. **Gateway connection:** no tenant/vendor scoped provider account, connection version, verification/revocation lifecycle, secret-vault reference, or capability snapshot was found.
3. **Order binding:** current org grocery/POS/School records are unpaid/offline/record-only; no confirmed payable obligation is bound to an NG52 merchant and existing HPay intent.
4. **Provider routing:** sandbox adapters use HOWDI-owned test credentials. No verified business-owned credential or connected-account selection path exists.
5. **Payment confirmation:** generic signed webhook storage is not enough: connection-scoped event ownership and provider-order/account/amount/currency reconciliation are absent in the inspected HPay route.
6. **Refunds:** source has generic refund records/closed conditions, but no verified tenant-authorized refund lifecycle bound to an NG52 provider account and captured amount.
7. **Settlement/reconciliation:** HPay settlement/payout records exist, but no source evidence binds provider settlement reports and beneficiary destination to a business-owned gateway connection/tenant. No business payout is authorized.
8. **Security acceptance:** no live Account A/B plus Tenant A/B NG52 test, RLS/grants review for a gateway connection record, signed raw-body business webhook test, or provider-backed business refund/settlement test was run.

## Minimal implementation sequence and dependencies

| Step | Work | Dependency / gate |
|---|---|---|
| 0 | Decide the launch scope and legal/operational ownership: first entity type/domain; MoR for each flow; settlement beneficiary; whether customer funds settle directly to each business; allowed provider/payment methods and regions; who may connect, verify, disable and refund; refund/chargeback and audit responsibilities. | Founder, Finance, Legal and provider account owners. No implementation should infer these answers. |
| 1 | Read-only map current vendor-profile, organization tenant, school fee, order and HPay references; check whether current DB has existing compatible connection/provider fields and live data before schema proposal. | Authorized DB owner supplies identity-verified read-only access. No database access was used for this source audit. |
| 2 | Design one additive, backward-compatible extension to existing HPay financial records: owner-scope discriminator + scoped owner reference, verified gateway connection/version reference, provider transaction/event/refund references, uniqueness/idempotency, audit and access policy. Reconcile actual DDL and RLS/grants before proposing migration. | Source/schema owner review; DB owner review; no migration until separately authorized. Do not create a second HPay ledger. |
| 3 | Confirm official Razorpay/Cashfree product capability for the chosen business model (hosted account connection vs business-held keys; submerchant/connected-account, webhook, refund and settlement support) using official provider docs and account owner permissions. | Provider owners; secure sandbox configuration; product/legal/region fit. This audit made no provider request and makes no capability claim. |
| 4 | Implement one bounded provider-neutral NG52 adapter against an authoritative domain payable order, initially only the Founder-selected domain. Preserve old payment routes and closed `MONEY_DISABLED` behavior. | Reviewed schema, permissions, approved owner/role grants, test secrets in protected store, disposable DB, isolated webhook host. |
| 5 | Add owner/tenant/provider event RLS and least-privilege service-role design; test A/B and Tenant A/B isolation, replay, mismatch, revocation race, refund caps, idempotency and out-of-order callbacks with real PostgreSQL/provider sandbox. | Approved disposable PostgreSQL and business sandbox accounts; independent security review. |
| 6 | Only after separate release approval, explicitly enable the selected business flow with monitoring, support and rollback. Keep HOWDI platform money gate and business gateway feature flags distinct. | Founder/Finance release authorization. `MONEY_DISABLED=true` remains mandatory until then. |

### Required founder/provider decisions

- Which first NG52 domain is in scope: school fees, organisation grocery, vendor Shop, or another approved flow?
- Who is MoR and legal invoice/refund issuer for each selected flow?
- Is the intended settlement direct to each business’s own provider account, or does an approved provider product support a different lawful arrangement? No HOWDI-held funds are assumed.
- Which provider products and regions/accounts are approved for connected businesses? Availability and marketplace/split capability remain unverified.
- Which named organization/vendor roles can connect/reverify/revoke, view payment/settlement, and request refunds? Existing POS/org roles do not imply these rights.
- What are refund, chargeback, reconciliation, dispute, invoice and retention policies, and who owns each action/audit queue?
- May one legal entity connect multiple provider accounts or have multiple tenants? How are legal entity records and seller tax identity verified?
- Who provisions/rotates provider secrets and webhook secrets in the secret manager, and what is the independent review/incident process?

Until these decisions, DB ownership evidence, provider product confirmation, reviewed schema/RLS, and authorized runtime acceptance exist, NG52 remains **design/source gap identified — not implemented, not activated, not runtime accepted**.

## Integration guidance

- **Antigravity:** reconcile this contract only after founder/finance answers are recorded; use existing org selected-Space and HPay record architecture. Do not cherry-pick this document as proof of completed feature code.
- **CW2:** no frontend work is required by this audit. If later assigned, consume proposed opaque DTOs and typed states; render `not_connected`, `pending_verification`, `unavailable`, `pending`, and verified final statuses without simulating payment success. Do not expose secrets or derive payment state from browser callbacks.
- **Q-011:** the acknowledged membership persistence proposal at `de54b24949548c283de3729d89fa88b0affe6acb` remains a documentation checkpoint and is not changed by this NG52 work. HPay NG52 merchant payments remain separate from Q-011 HOWDI membership monetization.

## Review verification

- Inspected the pinned Git source and the identified source files/routes only.
- No tests were run because this branch adds documentation only and does not change executable source.
- No SQL, provider request, credential access, runtime configuration, database read/write, or payment action was performed.
- `MONEY_DISABLED=true` remains unchanged.

## Phase 1 proposed decision baseline — 28 November 2026

This is accepted as a **planning specification only**. It does not select an institution, approve a provider, authorize code that activates payment, authorize a database change, or establish legal/provider eligibility.

### Baseline usable for specification

- Phase 1 scope is one verified School/Institute in Khammam, Telangana; INR; full payment against the server-authoritative existing `issued` fee and its outstanding payable amount. Partial payments, installments and EMI are out of scope.
- The institution is the intended MoR and settlement beneficiary, subject to Legal/provider confirmation. Settlement is intended directly to its own verified, approved merchant account. HOWDI must not automatically collect institutional fees into its own Razorpay account. HPay is the orchestration/history/reconciliation layer; Q-011 consumer memberships remain separate.
- Keep provider-neutral while evaluating official Razorpay and Cashfree products. No connected-account, direct-settlement, payment-method, webhook or refund capability is assumed until confirmed for the actual product, account, region and agreement.
- Institution Owner/Admin may manage connection/revocation; authorized Finance may manage fees, view payment history/reconciliation, and request refunds. Refund execution requires separate approval and audit. Parents/guardians may pay only when the existing student-fee relationship or explicitly authorized payer relationship verifies that right.
- The server derives user, tenant, fee, outstanding amount, currency and merchant binding from authenticated and persisted records. No client-supplied user, tenant, amount or merchant value establishes authority. Only verified provider confirmation matching fee, amount, currency, institution account and payment reference may mark a fee paid. Preserve existing offline and waived states; pending, failed, duplicate, late or disputed events do not mark paid.
- Fee edits while a payment is unresolved must enter a controlled conflict/reconciliation path. Refunds/chargebacks require verified provider state, authorized approval, idempotency and audit.

### Exact remaining approvals / evidence before implementation acceptance

1. **Founder + institution owner:** Select the exact Khammam institution and verify its legal entity, tenant, authorized owner/finance operators, and student/payer relationship records. The proposed “one verified institution” is not yet an identified account or acceptance fixture.
2. **Legal + provider account owner:** Confirm the institution’s MoR status and that the selected provider agreement/account supports direct settlement to that institution for the chosen flow and region. Confirm allowed payment methods, webhook verification, refund/chargeback behavior and reconciliation evidence. No product capability is assumed by the baseline.
3. **Founder/Finance:** Name/approve the exact role grants and who gives the separate refund approval. Decide the operational resolution when a fee changes during a pending or uncertain payment (for example, which obligation version remains payable and who reconciles any provider-side result); the baseline requires control but does not choose that procedure.
4. **Database owner:** Provide authorized read-only schema evidence that current School fee rows contain the authoritative fee reference, amount/currency, tenant, student and payer relationship needed for the flow. Review the required compatibility, tenant isolation/RLS, least-privilege grants, idempotency and audit design. Any DDL/grant execution remains a separate approval gate.
5. **Provider owner + infrastructure owner:** After provider selection, approve protected sandbox credential provisioning, provider-specific callback/signing configuration and isolated HTTPS callback endpoint for later sandbox acceptance. No credentials or gateway requests are authorized by this baseline.

Until those gates are satisfied, this baseline can guide contract design only; implementation acceptance and provider-backed payment acceptance remain blocked. `MONEY_DISABLED=true` remains mandatory, with no migration, charge, activation, merge or deployment authorized by this addendum.
