# HPAY Sandbox Security Handoff — 26 November 2026

## Checkpoint

- Accepted source-security checkpoint: `12c651517507c8be50c404227efc727999ee2476`
- This handoff records only the follow-up startup privilege check, pooled-connection discard behavior, and handover-location alignment.
- Detailed design, SQL proposal, provider uncertainty matrix, and acceptance dependencies: [`docs/HPAY-RAZORPAY-CASHFREE-SANDBOX-IMPLEMENTATION.md`](../../HPAY-RAZORPAY-CASHFREE-SANDBOX-IMPLEMENTATION.md).

## Follow-up changes

- Startup readiness verifies `EXECUTE` for `howdi_sandbox_payment_authorize_actor_context()` and `howdi_sandbox_payment_authorize_webhook_context()`; a missing function or privilege keeps the adapter unavailable.
- Checked-out `pg` clients are released with the failure when a connection/protocol error is observed or classified, causing `pg-pool` to discard the client. If `ROLLBACK` itself fails, the client is also discarded because its transaction state is unknown. Recoverable statement errors with a successful rollback do not force connection churn.
- This repository receipt is stored under `docs/handover/`, consistent with other HOWDI handoff artifacts. The detailed design document remains at its existing source-document location.

## Verification

Focused tests: 8/8 database-context tests and 17/17 provider/wiring tests passed. They cover startup privilege readiness, actor/webhook transaction boundaries, fatal connection/protocol errors, and rollback failure. These are unit/source checks only. No PostgreSQL DDL or provider request was executed.

## Holds

- All six proposed payment tables remain unapplied.
- PostgreSQL acceptance requires an explicitly approved fresh disposable database and owner/runtime role verification.
- Razorpay/Cashfree sandbox requests require protected test credentials and an approved isolated HTTPS callback host.
- `MONEY_DISABLED=true`; no production migrations, merges, deployment, or real-money activation.
