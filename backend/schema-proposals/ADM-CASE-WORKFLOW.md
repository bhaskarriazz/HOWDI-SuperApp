# ADM Cases & Support schema proposal (not an applied migration)

Status: **REVIEW REQUIRED — DO NOT EXECUTE**
Source: adapted from draft PR #59 (`codex/admin-build-001`), rebased in source only.
Scope: `howdi_admin_support_queue_v165c` case ownership and append-only case history.

This proposal adds the staff identity assignment column missing from the existing queue, plus a dedicated append-only case event table. The application returns `503 ADMIN_CASE_SCHEMA_NOT_READY` until the owner has reviewed and applied the schema and least-privilege grants. The application does not run DDL or grant permissions at startup or request time.

## Owner checks required before approval

The DB owner must identify and record the exact Admin database, cluster, owner role, application login role and baseline object/ACL state. Confirm that the existing `howdi_admin_support_queue_v165c`, `howdi_staff`, `howdi_admin_sessions`, and append-only `howdi_staff_audit` objects match this contract. Do not run this proposal against `howdi_b0_preview`, production, or either Wave 5 disposable database. Verify that the app login has no inherited table-owner, DDL, superuser, or RLS-bypass authority. If the target role, owner, table definition, grants, or trigger state differs, stop and re-review.

The SQL below is a review delta, not an executable migration. The exact database identity and grants are intentionally not inferred from this source proposal.

## Proposed DDL delta

```sql
BEGIN;

-- Owner preflight must be completed separately and captured with the approval.
-- This guard prevents accidental use of the known persistent preview target.
DO $guard$
BEGIN
  IF current_database() = 'howdi_b0_preview'
     OR current_database() IN (
       'cw2_q004_wave5_20261115_preview',
       'cw2_q004_wave5_org_20261115_preview'
     ) THEN
    RAISE EXCEPTION 'Refusing support-case schema change on protected database %', current_database();
  END IF;
END
$guard$;

ALTER TABLE public.howdi_admin_support_queue_v165c
  ADD COLUMN assigned_staff_id BIGINT;

ALTER TABLE public.howdi_admin_support_queue_v165c
  ADD CONSTRAINT howdi_admin_support_assigned_staff_fk
  FOREIGN KEY (assigned_staff_id) REFERENCES public.howdi_staff(id) ON DELETE RESTRICT;

CREATE TABLE public.howdi_admin_support_events_v165c (
  id BIGSERIAL PRIMARY KEY,
  support_case_id BIGINT NOT NULL REFERENCES public.howdi_admin_support_queue_v165c(id) ON DELETE RESTRICT,
  action VARCHAR(32) NOT NULL CHECK (action IN (
    'CASE_CREATED','CLAIMED','RELEASED','ASSIGNED','STATUS_CHANGED','PRIORITY_CHANGED','SLA_CHANGED','NOTE_ADDED','ESCALATION_RECORDED'
  )),
  actor_staff_id BIGINT NOT NULL REFERENCES public.howdi_staff(id) ON DELETE RESTRICT,
  actor_session_id UUID REFERENCES public.howdi_admin_sessions(id) ON DELETE SET NULL,
  from_status VARCHAR(24),
  to_status VARCHAR(24),
  from_assigned_staff_id BIGINT REFERENCES public.howdi_staff(id) ON DELETE RESTRICT,
  to_assigned_staff_id BIGINT REFERENCES public.howdi_staff(id) ON DELETE RESTRICT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX howdi_admin_support_events_case_idx
  ON public.howdi_admin_support_events_v165c(support_case_id, created_at DESC, id DESC);

CREATE FUNCTION public.howdi_admin_support_events_deny_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'howdi_admin_support_events_v165c is append-only';
END
$$;

CREATE TRIGGER howdi_admin_support_events_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.howdi_admin_support_events_v165c
  FOR EACH STATEMENT EXECUTE FUNCTION public.howdi_admin_support_events_deny_mutation();

COMMIT;
```

### Existing event-table constraint review delta (not executed)

If the event table already exists, the owner must inspect its exact `action` constraint first. The proposal applies only when the existing constraint is the expected generated name and definition; otherwise stop and prepare a separately reviewed delta. `admin-cases.cjs` keeps assignment, urgency and SLA writes unavailable until one action check accepts the new values and no narrower action check remains.

```sql
ALTER TABLE public.howdi_admin_support_events_v165c
  DROP CONSTRAINT IF EXISTS howdi_admin_support_events_v165c_action_check;
ALTER TABLE public.howdi_admin_support_events_v165c
  ADD CONSTRAINT howdi_admin_support_events_v165c_action_check CHECK (action IN (
    'CASE_CREATED','CLAIMED','RELEASED','ASSIGNED','STATUS_CHANGED',
    'PRIORITY_CHANGED','SLA_CHANGED','NOTE_ADDED','ESCALATION_RECORDED'
  ));
```

Rollback of this constraint extension requires confirming that no `ASSIGNED`, `PRIORITY_CHANGED`, or `SLA_CHANGED` event exists, then restoring the previously recorded exact constraint definition. Do not infer or execute rollback from this source proposal.

## Proposed least-privilege ACL delta (requires separate DB-owner approval)

After verifying the effective application login role, grant only:

- `howdi_admin_support_queue_v165c`: `SELECT`, `INSERT`, `UPDATE` (the case requester identity column remains unset by this API; no delete/truncate/DDL).
- `howdi_admin_support_events_v165c`: `SELECT`, `INSERT` only.
- `howdi_admin_support_events_v165c_id_seq`: `USAGE` only.
- Existing `howdi_staff`: `SELECT` only if the verified application role does not already have it.
- Existing `howdi_staff_audit`: `INSERT` only if the verified application role does not already have it.

Do not add or alter grants to wishlist, payment, HPay, role, or other tables. Do not grant `UPDATE`, `DELETE`, `TRUNCATE`, ownership, `CREATE`, `ALTER`, `SUPERUSER`, `CREATEDB`, `CREATEROLE`, `BYPASSRLS`, or memberships that imply those powers. Check inherited privileges before claiming the resulting role is least-privilege. Keep `howdi_staff_audit` and the case-event trigger append-only.

An owner-approved rollback must first capture before-state grants and verify no case workflow writes occurred after application. Rollback removes only the exact grants introduced by the approved change, drops only the event trigger/function/index/table created here, removes the FK, and drops `assigned_staff_id` only if it remains empty and was introduced by this change. If the column is in use, retain it and stop for review. No rollback SQL is authorized by this proposal.
