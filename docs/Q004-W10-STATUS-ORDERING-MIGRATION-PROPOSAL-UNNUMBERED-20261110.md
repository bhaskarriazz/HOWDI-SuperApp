# Q-004 W10 status-ordering migration proposal (unnumbered)

Status: implementation proposal only; SQL not executed.

Migration `0034` and `0035` are occupied, while Referral/School Video claim `0036`. W10 therefore has no assigned migration number. This artifact must not be promoted to a numbered migration until the canonical ledger is reconciled.

## Additive schema

The owner-operated migration should, in one transaction with bounded `lock_timeout` and `statement_timeout`, add:

```sql
ALTER TABLE works_workers
  ADD COLUMN status_version bigint NOT NULL DEFAULT 0
  CHECK (status_version >= 0);

CREATE TABLE howdi_v8_works_status_idempotency (
  worker_id bigint NOT NULL REFERENCES works_workers(id),
  request_key varchar(80) NOT NULL,
  request_hash char(64) NOT NULL,
  response_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (worker_id, request_key)
);
CREATE INDEX howdi_v8_works_status_idempotency_created_idx
  ON howdi_v8_works_status_idempotency (created_at);
```

Before mutation, the migration must reject incompatible existing columns, constraints, relation kinds, ownership, indexes, or populated data. It must preserve all existing `works_worker_availability_events` rows and every current `status_version` value. It must not rewrite or delete history.

## Serving-role contract

The owner/bootstrap role performs the DDL. The restricted serving role receives only the minimum DML needed by the route: `SELECT`, `INSERT`, `UPDATE` on `works_workers`, `works_worker_availability_events`, and the idempotency table; no `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `REFERENCES`, `TRIGGER`, ownership, grant option, schema `CREATE`, or role-escalation path. Exact table/column ACLs and effective membership must be attested before listener activation.

## Rollback and acceptance

Rollback is metadata-only and must refuse to drop either populated object or remove `status_version` after writes exist. A failed install must roll back atomically. Acceptance requires fresh and matching-existing PG16 fixtures, concurrent bootstrap serialization, live-row preservation, stale-version rejection, exact-key replay/conflict, cross-account denial, failed-transaction rollback, restart/readiness attestation, and proof that the serving role cannot perform DDL. Runtime execution is not authorized in this candidate.
