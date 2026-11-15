# Founder delivery CLI wiring — review packet

The hardened CLI remains fail-closed. Final wiring is:

1. Owner-authorized resolver reads request/staff/token-hash state and independent approval.
2. `createRecoveryDelivery` claims the durable ledger before provider send.
3. Approved server-side Gmail transport loads credentials from the protected secret store and sends only to the resolver-bound mailbox.
4. Provider acceptance or uncertainty finalizes the ledger; unresolved states cannot be resent automatically.
5. Only after provider and ledger verification may the recovery CLI remove `SECURE_DELIVERY_UNAVAILABLE`.

No browser identity, caller-supplied recipient, plaintext token, provider response body, or legacy fallback is accepted. Final wiring must be reviewed with the ledger migration and provider configuration together.

## Required disposable-database tests (not yet executed)

- Two concurrent claims for one request: exactly one `claimed`, one `duplicate`.
- Existing `accepted`/`uncertain` claim: no second authorization.
- Delete, reorder, or edit an event: `verify_chain` returns false.
- Caller-supplied actor/auth mismatch: `AUTHORIZATION_DENIED`.
- Runtime role direct table INSERT/UPDATE/DELETE and owner-function EXECUTE: denied.
- Rollback-only transaction: no rows remain after rollback.

The packet is not assigned migration `0036`; schema execution requires DB-owner approval and a disposable target with `pgcrypto` available for SHA-256 hashing.
