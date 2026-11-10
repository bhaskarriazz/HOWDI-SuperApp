# Q-004 W10 legacy-writer release and history proposal

Status: design only; no protected source or SQL execution.

## Exact protected release request

Current `backend/server.js` blob: `ca66973cb4a84e35ec1bf4d424e590da0b82a83a`.

Request a narrowly scoped release to Codex Main for lines **28579–28614**, the `PUT /api/worker/works/availability` handler. Retain all adjacent session authentication, active-job locking, input validation, radius handling, response shape and error handling outside this range. The request does not include unrelated `server.js` routes or the schema bootstrap at lines 13659–13668.

The released region must be based on the exact blob above, preserve the route and response contract, and be independently reviewed before merge. If the owner cannot release it, the safe temporary correction is to fence this route with a generic unavailable response; leaving the writer active while it bypasses W10 versions is not acceptable.

## Recommended final implementation

Prefer bringing the legacy writer into the authoritative protocol rather than permanently fencing a still-used route:

1. Lock the worker row and read `status_version`, current account/worker eligibility and current status.
2. Increment `status_version` in the same update that writes availability fields.
3. Close the prior open event and insert one new event carrying the resulting version.
4. Commit worker row, event history and any request record atomically; rollback on every failure.
5. Keep the existing endpoint's authentication, active-job restriction and response envelope.

This route has no client expected-version contract today. It therefore acts as a server-owned transition that always advances the version; delayed W10 requests carrying the previous version then fail CAS with `409 STALE_STATUS`. A temporary fence is safer than an unfenced bypass if the migration or source lease is not ready.

## History schema boundary

No migration number is selected. The owner-operated additive proposal is:

```sql
ALTER TABLE works_worker_availability_events
  ADD COLUMN resulting_status_version bigint;
ALTER TABLE works_worker_availability_events
  ADD CONSTRAINT works_worker_availability_events_version_ck
  CHECK (resulting_status_version IS NULL OR resulting_status_version >= 0);
```

Existing rows remain unchanged with NULL version. New W10 and corrected legacy-writer events must write the committed worker version. The event version, worker `status_version`, and idempotency response version must match. Rollback must refuse to drop the column after any populated value exists.

## Required decisions and acceptance

- Founder/source-owner release for the exact `server.js` region.
- Canonical migration allocation after the 0036 conflict is resolved.
- Whether a temporary fence is required before the migration is available.
- PG16 tests for concurrent legacy/W10 writes, stale CAS, event/version equality, rollback, replay and cross-account authorization.

No PostgreSQL, migration, merge, deployment or payment action is authorized by this proposal.
