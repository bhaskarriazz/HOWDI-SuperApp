# Phase 1 — Isolated Kisan authorisation test

Scope: local only, disposable PostgreSQL (127.0.0.1:54330, b1_legacy1), synthetic phones, live backend :5000.
Not pushed, merged or deployed. Founder approval NOT claimed. 13 security gates remain open.

## Status (kept separate, as the founder requested)

| Stage | Status |
|---|---|
| Implementation complete (Phase 1 authorisation fix) | Yes — uncommitted at time of writing, see commit below |
| Runtime verified (backend tests) | Yes — kisan-grant 16/16, persona suite 21/21 |
| Security verified | Not yet — Phase 7 items 10–14 (cross-user access, OTP replay/expiry, brute force, suspension) are not tested |
| Visual verified | Not applicable to Phase 1 (no UI change) |
| Founder approved | No |

## Defect found and fixed

Before this change, persona grants were written into `user_roles` and never removed.
Selecting STUDENT (LEARNER) and then KISAN left LEARNER in place. The earlier suite (T11) accepted that.

Fix (backend/onboarding-personas.cjs):
- New table `user_persona_grants (user_id, role_id, persona, granted_at)`, PK (user_id, role_id). It records only the grant rows a persona actually inserted. Base CUSTOMER from signup is never recorded, so it is never revoked.
- Grants follow the PRIMARY persona only. A non-primary selection records the persona and grants nothing.
- On a primary change, rows granted by a different persona are deleted from `user_roles`, then the new persona's grant is applied.

## Schema diff (this change)

Added: `user_persona_grants` (see schema-user_persona_grants.txt).
No other schema change in this step.

## Isolated test (kisan-grant.cjs) — 16 pass, 0 fail

Every account here is freshly created. Nothing reuses the Student account.

| Check | Result |
|---|---|
| A0 fresh account has no persona, no primary, capability CUSTOMER only | PASS |
| B1 selecting KISAN as primary leaves CUSTOMER as the only capability | PASS |
| B2 no LEARNER / TEACHER / WORKER / VENDOR or other protected role granted | PASS |
| B3 persona KISAN, status PROFILE_CREATED, primary set | PASS |
| B4 Kisan profile row exists (domain record) | PASS |
| B5 no KISAN global role in `roles` (count 0) | PASS |
| B6 no grant rows recorded for KISAN | PASS |
| C1 STUDENT as primary grants LEARNER (baseline) | PASS |
| C2 STUDENT → KISAN revokes the LEARNER that STUDENT added | PASS |
| C3 after STUDENT → KISAN only CUSTOMER remains | PASS |
| C4 no LEARNER grant record left behind | PASS |
| D1 KISAN → WORKER grants no protected role | PASS |
| D2 STUDENT → PERSONAL removes LEARNER, keeps CUSTOMER | PASS |
| E1 STUDENT as a non-primary persona grants nothing | PASS |
| F1 injected role / roles / capabilities / status ignored for KISAN | PASS |
| G1 changing one account does not alter another | PASS |

Output: kisan-grant-test-output.txt (no OTP values).

## Persona suite after the fix — 21 pass, 0 fail

T10 and T11 now set `primary: true`. T11 requires exactly CUSTOMER after the Student → Kisan transition. This removes the caveat in persona-architecture/EVIDENCE.md.
Output: persona-architecture/backend-persona-test-output-rerun.txt

## Role behaviour (UI persistence path) — 14 pass, 0 fail

Output: roletest-output.txt

## State-transition table (verified)

| From (primary) | To (primary) | Capabilities before | Capabilities after | Grant rows |
|---|---|---|---|---|
| none | KISAN | CUSTOMER | CUSTOMER | none |
| none | STUDENT | CUSTOMER | CUSTOMER, LEARNER | LEARNER recorded |
| STUDENT | KISAN | CUSTOMER, LEARNER | CUSTOMER | LEARNER removed |
| KISAN | WORKER | CUSTOMER | CUSTOMER | none |
| STUDENT | PERSONAL | CUSTOMER, LEARNER | CUSTOMER | LEARNER removed |
| PERSONAL | STUDENT (non-primary) | CUSTOMER | CUSTOMER | none |

## Known limits (must be resolved before any non-disposable environment)

1. Accounts that received persona grants BEFORE this change have no grant-tracking rows. Their grants will not be revoked by a later transition. A one-off backfill is needed before any real environment. This disposable database contains such rows from earlier test runs. The founder's isolated proof uses fresh accounts only, as required.
2. Grants are changed only through the persona endpoint. Any other path that writes `user_roles` (for example admin tooling) is outside this change and is not covered.
3. The first persona selected on an account becomes its primary even without `primary: true`. This preserves the earlier behaviour for a new account.

## Not started (remaining Kisan phases)

Phase 2 (OTP-only journey screens: name, language, location, Kisan onboarding, Kisan Home), Phase 4 (location), Phase 5 (language), Phase 6 (Kisan Home), Phase 7 items 10–14 (cross-user profile access, OTP replay, expired OTP, brute force for passwordless users, suspension), Phase 8 (keyboard, screen reader, light/dark recaptures after persona wiring), and Phase 9 evidence beyond Phase 1.
