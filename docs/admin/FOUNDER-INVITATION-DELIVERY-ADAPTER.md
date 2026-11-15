# Founder invitation delivery adapter — isolated review handoff

**Base:** `7e148a299e622c16fc603701de8e73ef5d1050c4`  
**Status:** isolated R1-R4 contract implementation and mock tests only; not wired to recovery CLI, durable database ledger, Gmail credentials, or Admin runtime.

The R1 resolver is implemented in `backend/scripts/founder-recovery-context.cjs`. The R2-R4 fail-closed orchestration is implemented in `backend/scripts/founder-recovery-delivery.cjs`; it requires injected trusted context, durable ledger, and approved Gmail transport. Missing dependencies return safe failure codes and cannot mutate request state.

## Boundary and threat model

`backend/scripts/founder-invite-delivery-adapter.cjs` accepts only an already-created activation code in process memory. It cannot create a request, issue a token, mutate the staff record, create a session, or activate an account. `founder-recovery.cjs` remains fail-closed with `SECURE_DELIVERY_UNAVAILABLE` for `reissue_invite`.

The adapter requires a trusted `resolveContext` implementation to re-read authoritative state and prove: request 3 is the matching executed `reissue_invite`; staff identity is the existing Founder in `invited` state; the supplied token matches the stored hash; the PostgreSQL-derived eligibility decision and independent identity verification pass; the recipient mailbox matches the separately verified mailbox; the required separate authorization and audit chain are valid; and the invitation has more than zero and no more than 24 hours remaining. These checks are an interface contract, not an implemented database query. Caller/request-body booleans are not an acceptable resolver.

The only accepted activation origin is `https://admin.howdi.in`. The existing hash route is used (`#/activate?token=…`), so the token is not sent in an HTTP request or Referer header. The Admin UI now immediately replaces the address-bar/history fragment after copying the token into component memory, and clears the in-memory invite field after successful activation. The email necessarily carries the link to its intended recipient; the mail provider and operator environment must be configured not to log message bodies or URLs.

## Delivery, confirmation, retries, and replay

Before contacting a provider, `ledger.begin` must atomically write a tamper-evident audit event and persist a request-bound `sending` claim keyed to request ID plus the token hash fingerprint. It must return a fresh claim exactly once. A previously `sending`, accepted, or uncertain claim must not send again. A definite provider rejection may be retried only through an audited, explicit ledger transition for the same still-valid token; transport exceptions are ambiguous and become `uncertain`, requiring operator reconciliation. There is no automatic retry for ambiguous outcomes.

Provider `accepted: true` means **mail-provider acceptance**, not mailbox delivery. Record only a sanitized provider status and opaque receipt reference if supported. Confirmed delivery requires a provider delivery event or an independent mailbox check. If acceptance occurs but audit finalization fails, return `accepted_audit_pending`; never resend while the existing claim is unresolved.

The existing Admin activation endpoint atomically matches the hash, requires an unexpired invite and `invited` status, sets a password, and clears the invitation hash/expiry. That enforces single use at redemption. This adapter does not change that endpoint. The recipient must then complete the existing first-login MFA enrollment and verification flow before an Admin session is issued.

## Secrecy and audit controls

- Do not accept a destination email from a CLI argument, HTTP body, or caller-provided `to`; resolve it from the authoritative Founder record and compare it to the independently verified mailbox.
- Do not log, return, persist, or include activation codes, full links, email addresses, message bodies, provider response bodies, passwords, or MFA material. The database stores the existing token hash only.
- Restrict audit metadata to request ID, authorization/operator references, state transition, timestamp, sanitized provider code, and opaque provider receipt reference. Never include the token hash as a public audit field; ledger internals may use it solely for uniqueness/idempotency.
- Use a durable ledger with unique request/token-fingerprint constraints and append-only/tamper-evident audit semantics. An in-memory map is not production-safe.
- Provider credentials must be acquired from the approved secret store at runtime. Provider payload/debug logging must be disabled. No provider credential or mail sending was configured or exercised for this isolated work.

## Unmet production requirements

There is no existing backend email-provider integration in the inspected repository. A concrete provider/credential adapter, durable ledger implementation, trusted resolver, and reviewed database storage/audit contract are therefore still required before removing `SECURE_DELIVERY_UNAVAILABLE`. This package deliberately does not create schema or modify recovery state. It must receive separate review/authorization before wiring or execution.
