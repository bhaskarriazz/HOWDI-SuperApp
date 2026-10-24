# Historical persona grants: backfill and reconciliation plan (PLAN ONLY, NOT EXECUTED)

Status: OPEN. Nothing in this plan has been run against any database. No destructive cleanup is part of it.

## Why this exists
`user_persona_grants` only started recording at commit 81986e2. Accounts that chose a persona before that have
`user_personas` / `user_onboarding` rows but may have no grant record, so a later change of primary persona cannot tell which
`user_roles` rows the persona added and which were already there.

## Facts the plan relies on (from the code, not from data)
- RULES (backend/onboarding-personas.cjs): PERSONAL grants CUSTOMER; STUDENT grants LEARNER; WORKER, SELLER, TEACHER, KISAN,
  ORGANISATION grant nothing. KISAN is a persona with no global role.
- A grant row is written only when the insert into `user_roles` actually added the row (`ON CONFLICT DO NOTHING ... RETURNING`).
  A role that was already there (for example CUSTOMER from signup) is never recorded, so it is never revoked.
- Changing the primary persona deletes only `user_roles` rows listed in `user_persona_grants` for a different persona.

## Classification (read-only)
For every user with a `user_onboarding.primary_persona`, classify by comparing `user_personas`, `user_roles` and `user_persona_grants`:

| Class | Condition | Action in the backfill |
|---|---|---|
| A. Consistent | grant row exists and matches persona | none |
| B. Derivable | no grant row; persona is PERSONAL or STUDENT; the matching role row exists; the role is not a base role that signup gave | propose a grant row (persona, role) for founder review |
| C. Ambiguous | role row exists but its origin is unknown (for example CUSTOMER with PERSONAL, which signup may have given) | **do not grant, do not revoke**; list for founder decision |
| D. Orphan grant | grant row exists but the role row is gone | report only |
| E. Non-granting persona with a role | persona grants nothing (WORKER, SELLER, TEACHER, KISAN, ORGANISATION) but a role row exists | **report only** (possible manual or earlier grant) |
| F. Kisan | primary_persona KISAN | confirm no role row was created by the Kisan journey; report |

Ambiguous-role handling (class C) is the default for anything not clearly derivable. Nothing is granted or revoked on a guess.

## Steps (when, and only when, founder approves execution)
1. Snapshot: `CREATE TABLE backfill_snapshot_<date> AS SELECT * FROM user_roles; ... user_persona_grants; user_personas; user_onboarding;`
2. Dry run: run the classification queries and write the candidate lists (class B, C, D, E, F) to CSV. Founder reviews counts and samples.
3. Execute only class B, in one transaction, idempotent: `INSERT INTO user_persona_grants ... ON CONFLICT (user_id, role_id) DO NOTHING`.
   No `user_roles` insert and no delete in this step.
4. Verify: re-run classification; class B must be zero; class A count must equal the previous A plus B; no `user_roles` row count change.
5. Rollback: `DELETE FROM user_persona_grants WHERE granted_at >= '<run start>'` (grant rows only; roles untouched).

## Out of scope for this item
- No deletion of `user_roles` rows.
- No change to any account status, password or session.
- No change to Kisan or Organisation access; both stay closed until their own approvals.

## Founder decisions needed before any execution
1. Confirm class B may be granted automatically, or each row needs approval.
2. Decide the outcome for class C (keep as is, or review each account).
3. Decide whether class E rows (roles without a grant rule) are reported to ops or removed in a later, separate item.
