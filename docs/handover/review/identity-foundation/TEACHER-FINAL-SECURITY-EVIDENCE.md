# Teacher access — final security evidence (founder round 3)

Commits: 863f135 (approval refuses suspended/rejected legacy profile), 24ff719 (workspace closes; no self-resubmit out of suspension), cd211f2 (one teaching-access rule at the dispatcher and in the workspace; REJECTED may reapply; MFA negative tests). Founder conditions are taken from round 3, item 1.

## The rule (single definition: `backend/teacher-gate.cjs`)
- A TEACHER role row is necessary but never sufficient.
- If a legacy teacher profile exists, it must be `APPROVED`. SUSPENDED, REJECTED, DRAFT, SUBMITTED, UNDER_REVIEW and CHANGES_REQUIRED all refuse teaching.
- Applicant surfaces stay open (`/api/teacher/onboarding`, `/api/teacher/profile`, `/api/teacher/portal`, `/api/teacher/connect`) so an applicant can resubmit.

## Every path that can produce or use teaching access
| # | Path | Control now | Test |
|---|---|---|---|
| 1 | V8 role application: staff `approve` | Bridge refuses SUSPENDED (409 `TEACHER_PROFILE_BLOCKED`, rolled back). REJECTED may be promoted only by this new approval. | approval-admin-e2e AT, AR; teacher-bridge TB3, TB3b |
| 2 | V8 role application: duplicate approval | Second decide refused (409 `INVALID_STATE`); one profile | AT |
| 3 | V8 application: a rejected teacher reapplies | Allowed only when the legacy profile is REJECTED (new draft; approved application kept as history). Still no access until approval. | AR |
| 4 | Legacy staff `approve` (`/api/admin/learn-earn/teachers/:id/approve`) | Accepted only from SUBMITTED / UNDER_REVIEW / CHANGES_REQUIRED; SUSPENDED and REJECTED refused with 400 | code review (server.js ~35880); not re-tested in this round |
| 5 | Legacy staff `suspend` / `reject` | Suspend closes every gated route at once (AS, AS2) | AS, AS2, AR |
| 6 | Teacher self-submit (`/api/teacher/profile/submit`) | SUSPENDED refused (409 `TEACHER_PROFILE_SUSPENDED`); REJECTED may resubmit to SUBMITTED, which grants nothing | AS, AS2 |
| 7 | Retained TEACHER role row after suspension/rejection | `isTeacher` and the dispatcher gate both refuse | AS, AS2, AR |
| 8 | V8 workspace `/api/v8/learn/teach` | `isTeacher` (role AND profile not refused) | AS, AR, AS2 |
| 9 | Legacy `/api/teacher/*` teaching routes (classes, batches, courses, earnings, messages, learners, schedule, assessments, governance, performance, practice-proof, ai-studio, compensation, today) | Central gate before the handlers: 403 `TEACHER_NOT_APPROVED` for any authenticated user whose profile is not APPROVED | AR (classes, batches, courses, earnings, messages), AS2 (classes, batches, courses, earnings, messages, POST courses) |
| 10 | Practice verification (`learn-teach-v8` ~243) | Requires an APPROVED profile (unchanged) | v8c 12 (35/35) |
| 11 | Public teacher search (global-search-k5b `teacherOk`, LEARN_TEACHER_WHERE) | APPROVED only (unchanged) | k5b-pg learn teachers (44/44) |
| 12 | Connect (`/api/teacher/connect/*`) | **Not gated** — public teacher presence is a founder decision (see below) | none |

## Findings and fixes in this round
| Finding | Fix | Commit |
|---|---|---|
| Suspended teacher kept the workspace through the retained TEACHER role | isTeacher also refuses on the profile | 24ff719 |
| Suspended teacher could resubmit and move to SUBMITTED | self-submit refuses SUSPENDED | 24ff719 |
| Legacy `/api/teacher/*` teaching APIs checked only that a profile existed, not its status | central dispatcher gate | cd211f2 |
| Rejected teacher's retained role would have restored access on resubmission (SUBMITTED is not refused by the older rule) | isTeacher uses "profile exists and is APPROVED" | cd211f2 |
| Rejected teacher could not reapply (V8 forbids editing an approved application) | reopen as a new draft only when the legacy profile is REJECTED | cd211f2 |
| Rejected teacher's V8 approval was refused (bridge) | REJECTED promotable only by a new staff approval; SUSPENDED still refused | cd211f2 |

## Duplicate decisions and history
- A second V8 approval is refused (409). Exactly one profile exists per user (UNIQUE user_id).
- Rejection and suspension remain in `learning_teacher_verification_events` (the legacy trail) and `howdi_v8_role_app_events` (the V8 trail). Re-approval does not erase them. AR asserts the legacy trail has at least one entry after reapproval.
- Limit: the test asserts `>= 1` and `>= 0` respectively; it does not check the exact event sequence. Recommend a follow-up assertion on event order.

## Open decisions for the founder
1. **Connect:** should a suspended or rejected teacher's public Connect presence stay visible? Currently not gated.
2. **Earnings:** a suspended teacher can no longer see earnings statements (fail closed). Confirm whether statements should remain readable for accounting.
3. **Role without a profile:** a TEACHER role row with no legacy profile is still accepted by `isTeacher` (compatibility with existing test fixtures). The legacy handlers still require a profile. Confirm whether to make this fail closed after a data check in production.

## Regression on HEAD cd211f2
See the evidence index section "Round 3" in CORRECTIONS-EVIDENCE.md for exact counts.

## Round 4 status (local, not pushed)
- Fail closed: a TEACHER role with no legacy profile no longer grants teaching (`teacher-gate.cjs`). Covered by `tests/teacher-access.test.cjs` TA2 and V8 suites 11, 12.
- Connect: public discovery APPROVED-only (TA7); personal Connect unchanged; no teaching-enquiry endpoint exists.
- Suspended earnings: read-only `GET /api/teacher/earnings/statement` and `/statement-cases` (TA4). Open: batch-level payment references may include other teachers' data.
- Open decisions: see `CORRECTIONS-EVIDENCE.md`, round 4 section.

## Round 4 — founder response (local only)
- Connect: teacher identity is null and teacher posts/groups are refused unless APPROVED; a suspended teacher's posts no longer appear in the teacher feed (defect found in review and fixed).
- Suspended statements: batch-level settlement references removed for suspended teachers only.
- Wiring tests TA8–TA9 assert source text; runtime HTTP coverage of these paths is not yet in a test.
- Frontend badge visibility verified by code reading only.
