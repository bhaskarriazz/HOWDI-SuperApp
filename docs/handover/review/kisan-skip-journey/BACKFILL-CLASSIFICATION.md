# Historical persona grants — read-only classification (NOT EXECUTED)

Status: classification done; no writes; no backfill executed. Founder decisions below are still needed before any execution.
Method: one read-only transaction (BEGIN READ ONLY ... ROLLBACK) against PostgreSQL 54330, db b1_legacy1. Per-user rows: evidence-final-run/backfill-classification.csv (user ids and role codes only; no phone numbers or names).
Snapshot: taken during the closure run; the Kisan count rose by one during the run, so re-run the query before any execution.

## Database state at snapshot
- users 218; user_onboarding rows 129 (users with a primary persona); user_personas 232; user_roles 226; user_persona_grants 0.
- Roles: CUSTOMER (217 active primary), LEARNER (8 non-primary). No STUDENT primary persona exists.

## Classification (rules from the plan; grant rows = 0 for every user)
| Class | Primary persona | Users | Meaning | Proposed action |
|---|---|---|---|---|
| A | any | 0 | grant row exists and matches | none |
| B | STUDENT with LEARNER row | 0 | derivable grant | none (no rows) |
| C | PERSONAL | 17 | CUSTOMER from signup cannot be told apart from a persona grant | do not grant, do not revoke; founder decision |
| E | WORKER | 8 | non-granting persona holding LEARNER with no grant record | report only; founder decision |
| F | KISAN | 97 (96 at first count) | Kisan journey created only the signup CUSTOMER row; no extra role | confirmed: no Kisan role row created by the journey |
| N | WORKER (4), TEACHER (4) | 8 | non-granting persona, CUSTOMER only | none |
Orphan grants (D): 0, grants table is empty.

## Proposed transformations
- None executed.
- Class B needs no insert (zero rows). The grant backfill therefore changes nothing for the current data unless new class B rows appear.
- No user_roles insert or delete is proposed. No role, membership, status, password or session changes.

## Rollback
- Nothing was written, so no rollback is needed for this step.
- Before any future execution: snapshot user_roles, user_persona_grants, user_personas and user_onboarding (CREATE TABLE ... AS SELECT), then verify after the run that the user_roles count is unchanged.

## Verification evidence
- Read-only transaction; ROLLBACK issued; no change in row counts before and after (users 218, user_roles 226, grants 0).

## Founder decisions still needed (not decided here)
1. Class C (17 PERSONAL users): keep as is, or review each account.
2. Class E (8 WORKER users holding LEARNER): report to ops, or remove in a separate, approved item. Not removed here.
3. Confirm class B may be granted automatically if future data produces it.
