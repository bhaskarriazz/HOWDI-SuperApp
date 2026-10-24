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
