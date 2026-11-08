# Q-004-F2 HPay and payment-adapter security review

## Scope and provenance

This isolated candidate is based on `4079595b3a3be2abbfa211414aef11bae9db8628`.
No PostgreSQL, provider, backend-server or authenticated-HTTP execution was performed.

The reviewed tree does **not** contain `backend/hpay-cashfree-v8.cjs` (or another
Cashfree-specific adapter module). A Cashfree implementation cannot therefore be
claimed as present or runtime-verified at this baseline.

## Route contract matrix

| Route | Source | Authentication/signature | Replay/idempotency | Status |
|---|---|---|---|---|
| HPay provider webhook | `backend/server.js` around lines 60964-60995 | `x-hpay-signature`; HMAC-SHA256 over `req.rawBody` using `HPAY_WEBHOOK_SECRET`; provider event id required | Unique `(provider, provider_event_id)` insert with `ON CONFLICT DO NOTHING`; duplicate returns existing row | Source reviewed; no runtime/provider call |
| Generic learning/payment adapter | `backend/server.js` around lines 40881-40958 | `x-howdi-payment-provider`, `x-howdi-provider-signature`; canonical HOWDI HMAC using `HOWDI_PAYMENT_ADAPTER_SECRET`; provider must equal configured `HOWDI_PAYMENT_PROVIDER` | `learning_payment_provider_events` locked by provider/event id; checkout, purchase and payment rows locked in one transaction | Source reviewed; no runtime/provider call |
| Legacy order provider event | `backend/server.js` around lines 36104-36135 | Same generic HOWDI adapter signature helper | Route is disabled by the Shop closure policy in the current baseline; no settlement activation is enabled | Source reviewed; no runtime/provider call |

The generic HOWDI HMAC is not asserted to be Cashfree's native signature contract.
Cashfree-specific headers, timestamp tolerance and provider replay semantics require
the missing adapter source and provider documentation before any enablement decision.

## Corrections in this candidate

- HPay webhook internal failures now return only `Unable to process webhook`; raw
  exception messages are not serialized.
- Generic adapter processing failures no longer include `detail:error.message`.
- Diagnostics are fixed categories (`duplicate`, `serialization`, `deadlock`,
  `internal`) and never include exception text, SQL, tokens or credentials.
- HPay, generic adapter and legacy order-provider event routes use a 256 KiB
  route-specific request-body ceiling. Other routes retain the existing 12 MiB
  parser ceiling.
- Malformed JSON continues to fail through the existing deterministic generic
  `Invalid request body` path before a payment handler executes.

## Remaining blockers

1. Obtain and review the intended Cashfree adapter source before documenting or
   testing Cashfree-native signature/timestamp/replay behavior.
2. Run disposable PostgreSQL and authenticated-HTTP tests under a separately
   authorized, positively identified fixture.
3. Keep `MONEY_DISABLED` unchanged; this source-only candidate does not enable
   routing, provider calls or settlement execution.
