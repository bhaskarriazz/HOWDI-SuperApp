# Q-004 / Q-012-C — Worker status ordering design

## Confirmed current behavior

`backend/works-v8.cjs` authenticates the worker through `myWorker(vid)`, requires a verified worker for `online`, validates `online|busy|offline`, and then performs an unconditional update by worker ID. The update has no revision predicate, request key, row lock or server ordering token.

The existing `works_workers` bootstrap in `backend/server.js` owns `availability_status`, `availability`, and `availability_updated_at`. The existing `works_worker_availability_events` table is a history ledger but has no request-idempotency key or monotonic conflict contract.

## Reproducible negative fixture

`backend/tests/works-worker-status-ordering.test.cjs` contains a mocked source check and an opposite-arrival fixture: a newer Offline request is persisted first, then an older Online request overwrites it. This establishes the current last-writer-wins gap only; it is not PostgreSQL runtime evidence.

The same fixture now verifies payload-sensitive idempotency: an identical `(status, expected_version)` replay returns the stored response without another write or history event, while reusing the key with either a different status or a different expected version returns `409 IDEMPOTENCY_CONFLICT`.

## Smallest safe contract proposal

Add an owner-approved additive migration after migration-number reconciliation (do not assign `0036` here):

1. Add `status_version BIGINT NOT NULL DEFAULT 0 CHECK (status_version >= 0)` to `works_workers`.
2. Add `works_worker_status_requests(worker_id, request_key, request_hash, status, status_version, created_at)` with a unique `(worker_id, request_key)` and a bounded request-key length.
3. Keep `works_worker_availability_events` append-only and link each accepted transition to the resulting server version.

The serving transaction should lock the worker row, resolve the authenticated actor, check the idempotency key, compare `expected_version` to the current `status_version`, and either:

- return the stored result for an exact retry;
- return HTTP 409 with `{ code: 'STALE_STATUS', current: { status, version } }` for a stale or conflicting request; or
- update status, increment the server version, append the event and store the idempotency result atomically.

The client must send `{ status, expected_version, idempotency_key }`, retain the server version from `worker/me`, re-fetch on 409, and rebase the latest desired state. Clients must not use local timestamps as authority. This handles rapid toggles, offline queues, retries, multiple devices and re-login/session changes without last-writer-wins regression.

Concurrent tabs/devices share the same worker row version. Logout, token revocation and re-login do not transfer authority: the route resolves the current session user to its own worker row on every request. A 409 response is a conflict, not an implicit retry; W10 refreshes the authoritative `worker/me` version and submits only the latest user choice with a new idempotency key.

## Required source scope after approval

- `backend/works-v8.cjs` — transaction/CAS/idempotency route.
- The owner-controlled Works migration file using the next reconciled migration number.
- Gemini W10 client status-sync path only after frontend ownership clearance.
- Focused tests under `backend/tests/` and the W10 client test owner’s path.

Protected `backend/server.js` must not be changed in this proposal.

## PostgreSQL 16 acceptance

On a positively identified disposable PG16 fixture only: two concurrent transactions must produce one accepted version and one 409; exact-key retry must return the original result without a second event; a different payload with the same key must be rejected; stale offline replay must not alter the row; cross-account worker IDs must remain denied; rollback must preserve status/version/event state; and a fresh listener must refuse startup if the required schema is missing or mismatched.

## Acceptance split

Baseline evidence is the current mocked opposite-arrival reproduction. Post-correction acceptance must exercise the real `works-v8.cjs` route against PostgreSQL 16, inspect the committed `status_version` and availability-event rows, and capture HTTP 200/409 envelopes. The mocked CAS model is not a substitute for that runtime gate.

## Exact-file approval matrix

| Area | File | Status |
|---|---|---|
| Backend route transaction/CAS/idempotency | `backend/works-v8.cjs` | Requires Codex source lease |
| Additive schema and rollback | next reconciled Works migration (not `0036`) | Requires migration-number decision |
| Existing availability readers | `backend/works-v8.cjs`, related Works readers | Read-only impact review required |
| W10 refresh/409/rebase | Gemini-owned W10 client files | Requires Gemini exact-file release |
| Regression harness | `backend/tests/works-worker-status-ordering.test.cjs` | Design fixture committed; PG execution pending |

## Status

Design/test-first only. No schema, source, PostgreSQL, HTTP, migration, merge or deployment changes were executed.
