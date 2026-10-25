# Targeted security and compatibility corrections — evidence (25 Oct 2026)

Local commits (not pushed): 9119853 (P0-1, P0-2), a51131a (P0-3), 9425a27 (P1-5, P1-6); P1-7 design and this file in the following docs commit.

## Results (targeted only)
| Item | Evidence |
|---|---|
| P0-1 suspended never reactivated | org-pg 32 SEC1–SEC6 6/6; school-pg 10 R5; shared guard `org-join.cjs` used by respondInvitation and addMembershipDirect |
| P0-2 recipient proof | org-pg 32 (wrong recipient, e-mail fail-closed, expired, revoked, cross-tenant, concurrent duplicate) ; school-pg 10 R1–R6 6/6; org-pg 29 11/11 |
| P0-3 account status | account-status 7/7; sr01-closeout 84; rides-driver 50; works-worker-me 19; customer-bridge 95; spark-gateway 72; k5a-pg all pass; k5b-pg 6 scripts pass (11/42/29/39/40/44); unit suites pass. Three stale fixtures/assertions that relied on fail-open were updated. See ACCOUNT-STATUS.md |
| P0-4 migration 0033 | fresh `_preview` DB: bootstrap, up to 0033, down to 0032 (policy reverts to shared-only branch), up again; policy hash identical before and after. FORCE RLS on all tenant tables (5 reference/ledger tables have none by design); app role not super/bypassrls, no CREATE on schema. org-pg 02 isolation 13/13, 19 3/3, 26 8/8, 27 8/8, 28 18/18, 29 11/11, 31 2/2; 01 17/17 and 05 4/4 on their pinned chain |
| P1-5 vendor | vendor-activation 7/7 (VA1–VA7); stage2b 08 20/20 (registration still never activates vendors) |
| P1-6 teacher | teacher-bridge 2/2 (TB1–TB7); v8-customer 02 66/66, 11 87/87, 12 35/35 |
| P1-7 invitations | INVITATION-MODEL.md (design only) |
| P1-8 preserve School/Store | school-pg all 10 files 53/53; org-pg 10-screens 8, 12-store 4, 21-shop-orders 5, all pass |

## Compatibility
Additive only. No data converted, no table dropped, no migration beyond 0033. Rollback: code revert; 0033 down verified.
Behaviour changes to note: School invitations without a bound mobile number are unclaimable until re-issued; e-mail-bound invitations fail closed; accounts with blank/NULL/DEACTIVATED/DELETION_PENDING status no longer pass former deny-lists.

## Not done / limits
- The admin decision routes (vendor application, V8 role app) are covered by unit/DB-level and wiring tests, not an end-to-end admin session.
- Vendor is not yet linked to a Store organisation; Teacher institute scope unchanged (F26).
- D8/F19 store role-count drift in org-pg 10-screens appears only with every migration pinned.

## Remaining founder decisions
F22 NULL/blank status handling (run mirror query first); F23 dual-write invitations; F24 verified e-mail channel; F25 re-issue vs bulk-bind open School invitations; F26 auto-create/link a Store organisation on vendor approval; F19 store role list; plus earlier F1–F21 unchanged. No legacy migration approved.

---

## Founder review round (Haiku 5.5 session, 25 Oct 2026) — verification and acceptance evidence

### Commits (local, not pushed; branch `integration/batch-c-candidate-20261021`)
| SHA | Content |
|---|---|
| 9119853 | P0-1/P0-2 invitations: suspended never reactivated; recipient proof |
| a51131a | P0-3 account-status vocabulary, fail-closed, mirror sync |
| 9425a27 | P1-5 vendor approval creates seller profile; P1-6 teacher approval ensures runtime profile |
| 718528a | invitation model design + this evidence |
| 863f135 | teacher approval refused when legacy profile suspended/rejected (fail closed); admin-session E2E |

Working tree: clean. Only untracked item is a local `backend/node_modules` symlink, deliberately not committed. 0 commits ahead of tracked remote state is not claimed; nothing pushed.

### Admin-session E2E (new, real server, preview database)
`backend/tests/approval-admin-e2e.test.cjs` — 3/3.
- Vendor: seller route closed before approval (403); approved vendor reaches `/api/vendor/kyc` (200); profile defaults pending/not_connected/offline/active; duplicate approval leaves exactly one profile; rejected applicant gets no seller access; suspended applicant gets no session at all (401) and no profile is created.
- Teacher: teaching runtime refuses before approval (403); approval opens it (200), profile APPROVED/VERIFIED; duplicate decision refused (409). A suspended legacy profile: approval refused (409 `TEACHER_PROFILE_BLOCKED`), decision rolled back, no active TEACHER role granted, runtime still refuses (403).
- **Defect found and fixed in this round (863f135):** before, a teacher approval against a SUSPENDED legacy profile granted an active TEACHER role, so the teacher workspace opened. Grading was still blocked by the legacy APPROVED check, but the workspace was not. Now fail closed.

### Account-status mirror query (read-only, `b1_legacy1`, `SET default_transaction_read_only=on`)
| Check | Result |
|---|---|
| users total | 499 |
| NULL / blank account_status | 0 |
| NULL is_active | 0 |
| non-canonical status values | 0 |
| statuses present | ACTIVE 485 (is_active true), SUSPENDED 10 (is_active true), DEACTIVATED 4 (is_active true) |
| identity_master mismatch | 14 |
| identity_accounts mismatch | 14 |

All 14 mismatches are the same pattern: users says SUSPENDED (10) or DEACTIVATED (4), mirrors still say ACTIVE. Authorisation never reads the mirrors, so no access is decided by them. Effect of the new code on the users table: the 4 DEACTIVATED accounts can no longer act (the old customer deny-list did not block DEACTIVATED). The 10 SUSPENDED accounts were already blocked by the old lists and remain blocked.

**Proposed remediation (not executed; needs approval, F22):** a single transaction that calls `mirrorStatus` for each of the 14 user ids so the mirrors match users. It writes only identity_master and identity_accounts, not users. Run it only after the founder approves; there is no automatic conversion of accounts.

### Verification of the rest of the acceptance list
- **Suspension enforcement:** org-pg 32 SEC1–SEC6 6/6 and school-pg 10 R5 pass on the committed code (the join guard and invitation code are unchanged since 9119853). Same-role and different-role reactivation both refused; the explicit audited route is the only way back.
- **Tenant isolation:** org-pg 02 13/13 on the full migration chain; SEC5 confirms another organisation cannot list, revoke or claim an invitation (claim lands in the invitation's own organisation).
- **Invitation replay:** SEC2 and SEC6 — a replayed acceptance finds nothing open (404); two concurrent claims create one membership and one acceptance event.
- **Rollback compatibility:** migration 0033 up → down to 0032 → up, policy hash identical before and after (see earlier run); org-pg 05 rollback 4/4 on its pinned chain.
- **Preserved flows:** school-pg all 10 files 53/53; org-pg 10-screens 8/8, 12-store 4/4, 21-shop-orders 5/5; v8-customer 02 66/66, 11 87/87, 12 35/35; stage2b 08 20/20; the teacher-bridge suite 2/2 after the wiring test was updated to the fail-closed behaviour.
- The verifications above were run on the code as committed at the time of each run. Nothing in the org kernel changed after 9119853, and the only later code change is 863f135, which touches approval only.

### Blockers and limits
- Local Postgres stopped once during this round and was restarted with the project script; no data was lost (disposable databases only).
- The E2E uses the shared admin login and synthetic users; it does not cover named staff MFA sessions.
- Vendor is not linked to a Store organisation (F26 approved in principle; linking not implemented here).
- Store role-count drift in org-pg 10-screens (D8/F19) appears only with every migration pinned; F19 stays pending.

### Founder decisions — status after this review
- F22 (NULL/blank status): fail-closed kept; **0 NULL/blank rows in the test database**; 14 mirror mismatches submitted above with proposed remediation. Awaiting approval to run it.
- F23 (dual-write): approved in principle; **not activated**. Waiting for compatibility, rollback and isolation review.
- F24 (verified e-mail): approved as a future capability; e-mail invitations stay unclaimable.
- F25 (School invitations): re-issue with verified numbers preferred; no bulk update performed.
- F26 (Vendor-to-Store): approved as explicit linking with ownership verification and audit; not implemented, no automatic Store creation.
- F19 (Store role matrix): kept pending; complete matrix to be submitted for founder review (not yet produced).

Implementation is complete locally. Independent founder acceptance is pending.

---

## Founder review round 2 — final verification index (HEAD 24ff719 for regressions; docs at this commit)

### Commits (local, branch `integration/batch-c-candidate-20261021`, nothing pushed)
| SHA | Content |
|---|---|
| 9119853 | P0-1/P0-2 invitations: suspended never reactivated; recipient proof |
| a51131a | P0-3 account-status vocabulary, fail-closed |
| 9425a27 | P1-5 vendor seller profile on approval; P1-6 teacher runtime profile on approval |
| 718528a | invitation model design + first evidence |
| 863f135 | teacher approval refused when legacy profile suspended/rejected; admin-session E2E |
| 31fcdb8 | founder-review verification evidence |
| 24ff719 | teacher suspension closes the workspace; no self-resubmit out of a suspension; E2E AS |

### Regression on HEAD (targeted, run in this round)
| Suite | Result |
|---|---|
| unit (account-status, teacher-bridge, vendor-activation, sr01, global-search-k5b, k5a-home, works-v8-policy, works-worker-identity) | 65 pass, 0 fail |
| admin-session approval E2E (vendor, teacher, suspension bypass) | 4 pass, 0 fail |
| org-pg 01 migrations/privileges | 17 / 0 |
| org-pg 02 isolation, 19, 26, 27, 28, 29, 31 | 13, 3, 8, 8, 18, 11, 2 — all pass |
| org-pg 32 invitation security | 6 / 0 |
| org-pg 10-screens, 12-store, 21-shop-orders | 8, 4, 5 — all pass |
| school-pg (all 10 files) | 53 / 0 |
| v8-customer-pg 02, 11, 12 | 66, 87, 35 — all pass |
| stage2b-pg 08 vendor registration | 20 / 0 |
| migration 0033 up → down 0032 → up (fresh database, second run) | policy hash identical (`5a8a93b7…`) before and after |
| k5a-pg, k5b-pg, spark-gateway-pg, sr01-closeout, rides-driver, customer-bridge, works-worker-me | passed earlier in round 1 on P0-3 code; not re-run on HEAD (no change to those modules since) |

Failures in this run: none. Known, not failures: stage2b prints a pre-existing NOTE (a repeat vendor application records a second application row; approval still required); org-pg 10-screens R1 shows store role-count drift only when every migration is pinned (D8/F19).

### Teacher approval/retry paths (verification item 2)
Every route that can produce usable teacher access, and its status:
| Path | Suspended / rejected legacy profile |
|---|---|
| V8 role application decide (`approve`) | refused, 409 `TEACHER_PROFILE_BLOCKED`, rolled back (E2E AT) |
| Legacy staff `approve` (`/api/admin/learn-earn/teachers/:id/review|approve`) | accepted only from SUBMITTED / UNDER_REVIEW / CHANGES_REQUIRED; a SUSPENDED profile is refused with 400 (existing rule) |
| Teacher self-submit (`/api/teacher/profile/submit`) | **was a retry path; now refused with 409 `TEACHER_PROFILE_SUSPENDED`** (E2E AS) |
| Workspace gate (`isTeacher`, `/api/v8/learn/teach`) | **was role-only; now also excludes SUSPENDED and REJECTED profiles** (E2E AS) |
| Practice verification (`learn-teach-v8`) | requires an APPROVED profile (unchanged) |
| Staff suspend after approval | closes the workspace immediately (E2E AS) |
Residual: a REJECTED profile can be resubmitted by the applicant (rejection is a reapplication path, so the profile returns to SUBMITTED and needs a new staff approval). It gives no access until approved, so it is not an access bypass, but founder should confirm this is intended.

### Mirror mismatches — indirect consumers (verification item 3)
- Only one code path reads the mirror columns: the admin user detail view (`server.js` ~29137). It displays them and makes no access decision. Its effect after remediation: it shows the true status.
- No authorisation path reads `identity_master` or `identity_accounts` status (grep over all backend `.cjs` and `server.js`; the only other occurrences are writes in `signup-flow.cjs` (new ACTIVE mirror rows at signup, correct for new accounts) and the lifecycle `mirrorStatus` sync).
- Limit: the scan is text-based over the repository; it cannot see ad-hoc queries run outside the code.
- Result: no current authorisation impact from the 14 mismatches.

### MFA coverage (verification item 4)
See `MFA-COVERAGE-PLAN.md`. Summary: shared-credential admin access is allowed by default (MFA enforced only with `HOWDI_ADMIN_REQUIRE_STAFF=1`); named-staff MFA has no end-to-end test. Separate plan, not implemented.

### Decisions and their status
| ID | Status |
|---|---|
| F22 mirror remediation | HOLD. Proposal with exact tables, read-only before/after for 14 ids, transactional SQL, rollback in `F22-MIRROR-REMEDIATION-PROPOSAL.md`. No writes. Needs production evidence first. |
| F19 Store roles | Matrix submitted in `F19-STORE-ROLE-PERMISSION-MATRIX.md` for approval. Gaps: no finance/payout capability, no cross-channel order or customer-support capability. Not implemented. |
| F23 dual-write | Not activated. |
| F24 verified e-mail | Future; e-mail invitations unclaimable. |
| F25 School invitations | Re-issue with verified numbers; no bulk update. |
| F26 Vendor-to-Store | Approved in principle; not implemented. |

### Acceptance checklist (remaining, for founder)
- [ ] Founder accepts the teacher fix commits 863f135 and 24ff719, and decides whether REJECTED resubmission is intended.
- [ ] Founder approves or amends F19 matrix (section A), gaps (B), sensitive controls (C).
- [ ] F22: production read-only count of the same mismatch; written approval of the exact SQL; then execution as a separate, approved step.
- [ ] MFA: production config check (`HOWDI_ADMIN_REQUIRE_STAFF`); approve steps 1–5 of the MFA plan.
- [ ] Visual approval for any new screen remains pending (no new screens in this round).
- [ ] No push, merge, deployment, or legacy migration has occurred or is authorised.

### Unresolved risks
1. Shared admin credential is the default path; no MFA unless the flag is set.
2. The 14 mirror mismatches exist in the test database; production state unknown.
3. Teacher REJECTED resubmission semantics awaiting decision.
4. Store capability gaps (finance/payouts, support) unaddressed until F19 is decided.
5. Evidence is from the local preview environment and synthetic data; production has not been exercised.

---

## Founder decision round 3 — evidence index (final for this round)

### Commits in this round (local, branch `integration/batch-c-candidate-20261021`, nothing pushed)
| SHA | Content |
|---|---|
| 863f135 | teacher approval refused for suspended/rejected legacy profile; admin-session E2E |
| 24ff719 | workspace closes for suspended teacher; no self-resubmit out of suspension; E2E AS |
| 1ef3ee9 | round-2 docs (F19 matrix, F22 proposal, MFA plan, index) |
| 31fcdb8 | round-2 verification evidence |
| cd211f2 | one teaching-access rule at the dispatcher and in the workspace; REJECTED may reapply (approval still mandatory); MFA negative tests MF1–MF3 |
| 64898c8 | round-3 docs: TEACHER-FINAL-SECURITY-EVIDENCE, F19-CAPABILITY-PROPOSAL, F22-PRODUCTION-READONLY-PROCEDURE, MFA-SECURITY-DESIGN |

Working tree: clean except the untracked local `backend/node_modules` symlink (not committed by design).

### Test results on cd211f2 (code HEAD; docs at 64898c8)
| Suite | Result |
|---|---|
| unit (account-status 7, teacher-bridge 2+TB3b, vendor-activation 7, sr01, global-search-k5b, k5a-home, works-v8-policy, works-worker-identity) | 65 pass / 0 fail |
| approval-admin-e2e (vendor AV, teacher AT, suspension AS, rejection AR, API-level AS2) | 6 pass / 0 fail |
| admin-mfa-enforcement (MF1 shared credential, MF2 no MFA, MF3 revoked/expired/deactivated) | 3 pass / 0 fail |
| security-batch1 | 12 pass / 0 fail |
| v8-customer-pg 02 / 11 / 12 (learn, authoring, work) | 66 / 87 / 35 — all pass |
| Earlier on this code path (round 2, before cd211f2): org-pg 01, 02, 10, 12, 19, 21, 26, 27, 28, 29, 31, 32; school-pg 53; stage2b-08 20 | all pass (not re-run after cd211f2; cd211f2 changes only teacher routes, learn-v8, teacher-gate and the dispatcher teacher gate) |
| migration 0033 up → down 0032 → up (second fresh database) | policy hash identical |

Failures in these runs: none. Limits: the org and school suites were not re-run after cd211f2; that change does not touch org or school code, but a full re-run on the release candidate is still required.

### Teacher final security (item 5) — see TEACHER-FINAL-SECURITY-EVIDENCE.md
- Verified paths: V8 approval (refuses suspended; allows only a new approval for rejected), duplicate decisions (refused, one profile), staff suspend/reject (closes every gated route at once), self-submit (refuses suspended), retained role row (refused), workspace gate, every `/api/teacher/*` teaching route (central gate), practice verification, public teacher search (APPROVED only).
- Findings fixed: the suspended-teacher workspace bypass; the self-resubmit out of suspension; the legacy teaching APIs that checked profile existence only; the rejected teacher's retained-role path back into the workspace; the inability to reapply after rejection.
- Open: Connect not gated (founder decision); earnings statements closed to suspended teachers (confirm); a TEACHER role row with no profile still accepted by the workspace (compatibility; confirm whether to close).

### F22 (item 3)
HOLD. No production access. The production read-only procedure is `F22-PRODUCTION-READONLY-PROCEDURE.md` (session settings, counts-only checks, stop conditions, retained evidence, two-person rule). The local 14-account result does not authorise any production correction.

### F19 (item 2)
Organisation-role / platform-admin separation approved in principle. Capability definitions for Finance, payouts, order operations and customer support are in `F19-CAPABILITY-PROPOSAL.md`, with sensitivity, holders, controls and thresholds for founder decision. Nothing implemented; the complete matrix is not approved.

### MFA (item 4)
`MFA-SECURITY-DESIGN.md` — fail-closed design: named identity mandatory, enforcement as default (inverted), step-up for sensitive actions, expiry and revocation, recovery codes, sealed break-glass, audit, and a negative-test matrix. Currently tested: MF1–MF3 (with the flag set explicitly). Not yet tested: the default-inversion test, config-missing enforcement, TOTP replay, recovery reuse, lockout, step-up expiry, break-glass. Production default remains as it is today (shared access allowed) until founder approval.

### Acceptance checklist (for founder)
- [ ] Accept cd211f2 teacher access rule and the commits 863f135, 24ff719 (teacher).
- [ ] Decide: Connect visibility for suspended/rejected teachers.
- [ ] Decide: earnings statements for suspended teachers.
- [ ] Decide: close the "TEACHER role without profile" case after a production data check.
- [ ] Approve or amend F19 capability definitions and thresholds (`F19-CAPABILITY-PROPOSAL.md`).
- [ ] Approve F22 production read-only procedure (no execution until separately authorised).
- [ ] Approve MFA design; decide the break-glass holders; approve preview rollout.
- [ ] Full org and school re-run on the release candidate.
- [ ] Production configuration check for `HOWDI_ADMIN_REQUIRE_STAFF` (no change made).
- [ ] No push, merge, deployment, production migration, or database remediation has occurred or is authorised.

### Unresolved risks
1. Shared-credential administration remains the production default until the MFA design is approved and enacted.
2. Connect remains reachable by suspended/rejected teachers (public presence) until decided.
3. Store finance, payout and support capabilities are not implemented; the risk stays until F19 is decided.
4. The 14 mirror mismatches exist in the test database; production state unknown; no production check performed.
5. Org and school suites not re-run after the last teacher-only change.

## Founder decision round 4 — evidence index (local only; not pushed; stop for founder review)

Base commit: `7c7873b`. Round-4 changes are local and uncommitted at the time of writing (see the commit list below once made). Nothing was pushed, merged, deployed, migrated in production, or run against production data.

### Item 1 — MFA (named staff)
- Corrected in this round: `admin-staff.cjs` login cleared `failed_attempts` and `locked_until` on every successful **password** step, before the second factor. A holder of the password could therefore reset the MFA failure counter by signing in again and never reach the lockout. Fixed: only a verified second factor resets the counter. Test CT6 covers it.
- Default enforcement: with no flag set, shared sign-in is refused (`SHARED_LOGIN_DISABLED`) and shared tokens are refused. `HOWDI_ADMIN_SHARED_ALLOWED=1` works only when `NODE_ENV` is not `production`.
- New test file `tests/admin-mfa-controls.test.cjs` (CT1–CT9) and updated `tests/admin-mfa-enforcement.test.cjs` (MF1–MF3, no staff flag set, default enforcement). **12 of 12 pass.**
- Lockout survives session renewal: the lock lives in `howdi_staff`, and login no longer clears it. Survival across a process restart follows from the same storage; it was not separately tested by restarting the server.
- Break-glass: founder requester, second active founder approver with fresh MFA, different person, reason ≥10 characters, all actions audited, sessions revoked, no password change, no MFA skip (CT9).
- Step-up: sensitive administrative actions refused with `STEP_UP_REQUIRED` unless MFA verified within five minutes; reads are not step-up gated (CT8).
- **Open:** the staff-policy harnesses fail under default enforcement, as expected, because their fixtures sign in through the shared credential: `sr05-pg` 31 passed / 3 failed; `adm-staff-pg` 2 passed / 4 failed; `adm-recovery-pg` 5 passed / 30 failed. They have not been converted to staff sessions. Their failures are not masked. `sr04-pg` passes 62/62.
- **Open:** the 21 shared-admin harnesses carry `HOWDI_ADMIN_SHARED_ALLOWED: '1'`. They are syntax-checked; most were run only through the suites listed below, not individually.

### Item 2 — Teacher authorisation (fail closed)
- `teacher-gate.cjs`: a TEACHER role with **no** legacy profile now refuses teaching (`TEACHER_NOT_APPROVED` at the dispatcher; `isTeacher` in the V8 workspace). Only APPROVED passes. Role rows are not deleted.
- Fixtures updated: `v8-customer-pg/11` and `12` now create APPROVED profiles; test 12's profile-required assertion now expects `TEACHER_ROLE_REQUIRED` or `TEACHER_PROFILE_REQUIRED` (fail-closed refusal), with the profile temporarily SUBMITTED for that check.
- `tests/teacher-access.test.cjs` (TA1–TA7): **5 of 5 pass** with `teacher-bridge` (incl. TB1–TB7).

### Item 3 — Teacher Connect
- Audit findings: public teacher discovery in `global-search-k5b.cjs` requires `application_status='APPROVED'` in SQL and in the result filter (`teacherOk`). SUSPENDED and REJECTED profiles do not appear (TA7).
- The "suggested teachers" list in `/api/teacher/connect` filters APPROVED.
- `/api/teacher/connect*` is the teacher's own personal Connect, reachable by any authenticated user, including SUSPENDED and REJECTED. It is not a Teacher badge and not teaching access. This preserves ordinary personal Connect, as directed.
- No teaching-enquiry endpoint exists in the codebase. Learner messaging is governed by Connect preferences. Enquiries from suspended teachers therefore cannot arrive through a teacher route, but the generic messaging path was not separately audited.
- Not audited: front-end Connect badge rendering. There is no separate backend badge derivation.

### Item 4 — Historical earnings for suspended teachers
- `GET /api/teacher/earnings/statement` and `GET /api/teacher/earnings/statement-cases` are open to a **SUSPENDED** teacher only (`HISTORICAL_STATEMENT_READ`). Verified read-only (no INSERT/UPDATE in the handler). All other teaching and earnings routes, all POST routes and the earnings summary stay refused (TA4).
- Residual risk: the statement's batch-level fields (`payout_batches.batch_number`, `payment_reference`) belong to a batch that may contain other teachers' settlements. They are not stripped for suspended teachers. **Founder decision needed.**

### Regression (exact counts, this round)
| Suite | Result |
|---|---|
| Organisation `tests/org-pg/run.cjs` (fresh `org_r4_preview`) | 218 tests: 213 pass, 0 fail, 5 skipped |
| School `tests/school-pg/run.cjs` (fresh `school_r4_preview`) | 53 / 53 pass |
| V8 Learn + customer `tests/v8-customer-pg/run.cjs` (01–16, all) | 16 suites pass; 765 assertions, 0 fail |
| Vendor/Store `tests/stage2b-pg/run.cjs` (01–08) | all pass (exit 0); Store is covered by `org-pg/12-store` in the Organisation run |
| Teacher + Vendor + Approval + MFA node tests | 30 / 30 pass |
| MFA controls and enforcement | 12 / 12 pass |
| Migration 0033 up / down / up (fresh `mig0033_r4_preview`) | applies, reverts, reapplies; `howdi_org` policy hash `e812df74ccb1f66159b6e9cc1e81d8eb` identical after up, down and up again |
| Staff-policy harnesses under default enforcement | sr05 31/34; adm-staff 2/6; adm-recovery 5/35; sr04 62/62 (see Item 1) |
| `apps/` | 0 changed files |

Test-environment limits: local PostgreSQL 16 on 127.0.0.1:54330, dropped and recreated per suite; Postgres stopped several times and was restarted (no data impact). A local, non-superuser `howdi_migrator` role was created on this disposable cluster for the migration run. Not production. The `org-pg` run skipped 5 tests, which the suite gates on environment variables that were not set.

### Items 5 and 6 — F19 and F22 (unchanged)
- F19: design review only. Nothing implemented. See `F19-CAPABILITY-PROPOSAL.md`.
- F22: HOLD. No production query, remediation or conversion. See `F22-PRODUCTION-READONLY-PROCEDURE.md`.

### Founder decisions still open
1. Whether suspended teachers' statements should show batch-level payment references (Item 4 residual risk).
2. Whether to convert the staff-policy harnesses to staff sessions now, or accept them as a known open item before a candidate branch is cut.
3. The 21-harness shared-admin override: accept as test-only (current), or move to staff sessions.
4. Confirm break-glass holders and the two-founder rule (`MFA-SECURITY-DESIGN.md`).

### Commits (local, not pushed)
Recorded after commit; see the final report.

## Round 4 — founder conditional-acceptance response (local only; not pushed)

This section supersedes the round 4 index above where they differ. Founder decisions: provisional acceptance of the fail-closed Teacher rule; personal Connect preserved; suspended earnings limited to teacher-owned data; staff-policy harnesses corrected with named-staff sessions; break-glass limited to two designated custodians; F19 and F22 remain on HOLD.

### What changed in this response
- **Teacher Connect (decision 2).** `/api/teacher/connect` now returns `teacher: null` unless the profile is APPROVED. The feed shows posts only from APPROVED teachers (previously a suspended teacher's posts stayed publicly visible in the teacher feed; this was a defect found in review). Teacher post and group creation return `403 TEACHER_NOT_APPROVED` unless APPROVED. Personal Connect (profile, follows, messages) is unchanged. No frontend calls `/api/teacher/connect`, so the `null` shape cannot break a screen that exists in this repository.
- **Suspended earnings (decision 3).** For SUSPENDED teachers only, the statement's `settlements` array drops `batch_number`, `batch_status`, `payment_reference` and `batch_paid_at`. Settlement-level fields that belong to the teacher's own HPay account remain. APPROVED teachers' statements are unchanged; this decision is scoped to suspended teachers, as directed.
- **Break-glass custodians (decision 5).** New table `howdi_break_glass_custodians` (designation, expiry up to 180 days, revocation, audit). Break-glass needs a requester who is an active custodian, and a different active custodian approving with a fresh MFA session. Founders designate and revoke custodians with a fresh step-up. An expired designation is closed and audited before renewal. No custodian exists until a founder designates one: **the custodian assignments are not made and are submitted for founder approval below.**
- **Staff-policy harnesses (decision 4).** `sr05-pg`, `adm-staff-pg` and `adm-recovery-pg` no longer use the shared credential and are not overridden. The first founder is seeded directly in the test database, with activation hashes stored as the server stores them and the founder's non-money grants from the authorisation catalogue. Everything after that uses named-staff sign-in and MFA. Default enforcement is in force. The `adm-staff` lockout section asserts the five-failure lock and then simulates the 15-minute expiry for that section only.
- **Verification (decision 1 prerequisite).** `tests/admin-override-and-restart.test.cjs` boots the real server with `NODE_ENV=production` plus the shared override: the shared login is refused (OV1). It also locks a person, restarts the server, and confirms the lock is still in force (OV2).

### Exact results (current tree)
| Suite | Result |
|---|---|
| MFA controls + enforcement (CT1–CT10, MF1–MF3) | 13/13 |
| Production override and restart persistence (OV1–OV2) | 2/2 |
| Teacher access (5 test cases: TA1–TA7 gate and discovery; TA8–TA9 source wiring) + teacher bridge (TB1–TB7) | pass |
| Vendor activation, vendor phone binding, approval E2E | pass; the combined node set (above, plus the two override tests) is 35/35 |
| sr05 (corrected to named-staff bootstrap) | 60/60 |
| adm-staff (corrected) | 63/63 |
| adm-recovery (corrected) | 56/56 |
| sr04-remediation | 62/62 |
| Organisation `tests/org-pg` | 218 tests: 213 pass, 0 fail, 5 skipped |
| School `tests/school-pg` | 53/53 |
| V8 customer suites 01–16 | 16/16 suites, same counts as before (765 assertions) |
| Migration 0033 up/down/up | applied; policy hash unchanged (previous run) |
| `stage2b-pg` 04-connect-ownership-flags | **3 of 12 FAIL; the same failure occurs at base commit 7c7873b, so it predates this round.** Not fixed in this round. |

### Previously failing tests
- `sr05` 3 failing → now 60 passing.
- `adm-staff` 4 failing → now 63 passing.
- `adm-recovery` 30 failing → now 56 passing.
- `stage2b` 04 (3 checks) → pre-existing at 7c7873b; not resolved here.

### Requested verifications — status
1. **Production rejection of the shared-admin override:** verified on the real server (OV1).
2. **MFA lockout persistence across restart:** verified on the real server (OV2). The lock is in the database.
3. **Frontend Teacher badge visibility:** **code reading only, not rendered.** The Connect home (`ConnectHomeV2.jsx`) draws no Teacher badges (comment roles are explicitly omitted). Teacher search results come from the server APPROVED filter (`global-search-k5b.cjs`). The account screen's "Teacher / Mentor" entry is a persona choice, not an approved indicator. A browser check has not been run.
4. **All previously failing tests:** see above. `stage2b` 04 remains failing and is pre-existing.

### Limits and risks
- Break-glass custodian assignments are not made. The mechanism exists; the people must be named by the founder.
- No custodian can be designated through the API until a founder session exists. The first founder is created by an operator database step: **there is no sanctioned operator path to create the first founder under default enforcement.** `scripts/founder-recovery.cjs` only acts on an existing founder. This needs a decision.
- The 60/63/56 counts are not the old counts. Those harnesses were restructured, and the new assertions are the same intent with named-staff sessions.
- Staff-policy tests use a simulated lock expiry for one section. The lock itself is tested by CT6 and OV2.
- Statement settlement rows: batch fields are removed only for suspended teachers. Approved teachers' statements still include batch references. Founder to confirm that scope.
- Teacher Connect `null` teacher shape has no in-repository caller; a future screen must handle `null`.
- Wiring tests TA8–TA9 assert source text. The runtime behaviour of the Connect and statement changes is not exercised over HTTP.
- No teaching-enquiry endpoint exists.
- Migration 0033 policy hash was measured in the previous round and is not repeated here.

### Founder approval requested
- Custodian assignments: two named staff members, each with an enrolled authenticator, plus a designating founder. The founder names them; the mechanism then issues the designations with expiry (default 90 days).
- Decide the first-founder operator path.
- Decide whether approved teachers' statements should also drop batch-level payment references.
- Decide the stage2b 04 failure: investigate now, or accept as pre-existing and out of scope.

### Commits
See the final report and the Drive tracker rows (commit SHAs are recorded there, not in this file, to avoid a self-referencing commit).
