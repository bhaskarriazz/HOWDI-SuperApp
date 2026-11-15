# Founder delivery ledger — proposal only

No SQL in this document has been executed. A separately reviewed migration is required.

Proposed owner-created tables:

- `howdi_founder_delivery_attempts`: request id, token hash fingerprint, authorized actor reference, recipient binding hash, idempotency key, state (`sending`, `accepted`, `rejected`, `uncertain`), provider code/opaque receipt, timestamps, and immutable hash-chain fields.
- `howdi_founder_delivery_events`: append-only transition events referencing the attempt, previous-event hash, event hash, actor reference, transition, sanitized code and timestamp.

Constraints: unique `(request_id, token_hash_fingerprint)`, unique idempotency key, no plaintext token/email/message body, and no UPDATE/DELETE for runtime roles. The owner transaction must claim before provider send and finalize or mark `uncertain` after provider response. Runtime access should be limited to INSERT/SELECT/UPDATE of its own state transition procedure; direct table mutation and DDL remain denied.

Required approval: owner-controlled migration, RLS/role grants, hash-chain key storage, retention policy, and rollback procedure. Until approved and applied, delivery remains `SECURE_DELIVERY_UNAVAILABLE`.
