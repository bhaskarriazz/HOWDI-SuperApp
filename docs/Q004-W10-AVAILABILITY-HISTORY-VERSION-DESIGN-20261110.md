# Q-004 W10 availability-history version design

No migration number is selected. Existing `0034`/`0035` remain occupied and `0036` remains disputed.

## Proposed additive contract

Add a nullable `resulting_status_version bigint` to `works_worker_availability_events`, preserving all existing rows byte-for-byte. Every new W10 event writes the committed worker `status_version`; the idempotency record stores the same resulting version. A check constraint enforces non-negative values when present. Existing legacy rows remain NULL and are never rewritten.

The event insert, worker CAS and idempotency insert must commit together. A future protected legacy-writer correction must either increment the same worker version under lock and populate this column, or be fenced while the new route is enabled. No migration is created here.

## Acceptance assertions

For each accepted transition, exactly one open event is closed, one new event is inserted with the resulting version, and the idempotency response version equals the event version and worker version. Stale requests, duplicate keys, rollback/failure injection and cross-account requests create no new event. Historical NULL-version rows remain unchanged. Runtime PostgreSQL/concurrency acceptance is still pending.
