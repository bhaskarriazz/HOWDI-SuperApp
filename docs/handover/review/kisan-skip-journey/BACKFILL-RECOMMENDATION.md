# Historical persona grants — recommendation for founder review (NO BACKFILL EXECUTED)

Evidence: one read-only transaction (BEGIN READ ONLY ... ROLLBACK) on the local disposable database b1_legacy1, 24 Oct 2026.
Script: queries in this file's evidence section; no rows were changed.

## Personal accounts (classification class C — earlier count 17; now 23 because test runs created more synthetic accounts)
Evidence:
- For every PERSONAL account, the CUSTOMER role was created in the same second as the account itself (difference 0 s).
- Across the whole database, all 300 CUSTOMER roles were created within 5 seconds of signup (300 of 300).
- All of these accounts carry synthetic test names (e.g. "Asha Kumar", "Add Password Test", "Isolated Test").
Conclusion: CUSTOMER comes from signup, not from the Personal persona. Nothing is missing.
Recommendation: NO backfill. Record these as "signup-origin role, no grant record needed". A future primary-persona change must never
revoke CUSTOMER (already true: only roles listed in user_persona_grants are revoked).

## Workers holding LEARNER (classification class E — 8 accounts)
Evidence:
- Each of the 8 accounts holds persona rows for WORKER, SELLER, TEACHER, PERSONAL, STUDENT and KISAN, all created in the same second:
  the pattern of the automated persona-switching tests, not of people.
- All 8 LEARNER roles belong to accounts that also chose STUDENT (8 of 8). No LEARNER exists without a STUDENT persona.
- No grant record exists for them (user_persona_grants is empty).
Conclusion: LEARNER came from the STUDENT choice made during the test run; the primary persona later ended as WORKER. These are
synthetic test accounts in a disposable database.
Recommendation: NO automatic backfill and NO automatic removal. For this test data, take no action. For any real environment, run the
same read-only classification first; a LEARNER held by an account whose primary persona is not STUDENT and that has no grant record
should be listed for manual review, and removed only through a separate, approved item.

## Founder decisions requested
1. Accept "no backfill" for signup-origin CUSTOMER roles (Personal).
2. Accept "report only, manual review" for LEARNER roles without a grant record (Workers).
3. Confirm that the read-only classification must be re-run against any real database before a decision there.
