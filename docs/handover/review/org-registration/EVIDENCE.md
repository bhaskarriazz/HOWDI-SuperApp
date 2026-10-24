# Organisation registration, membership and permissions — evidence (local checkpoint)

Status kept separate. Not pushed, merged or deployed. No production migration. Test databases only (disposable `_preview` databases on the local PostgreSQL 54330).

## Implementation (done)
- Migration 0028: `howdi_org_tenant_representatives` (one representative per application: position, explicit authority declaration,
  verification pending / verified / rejected). Forced row-level security; no delete path.
- Routes: `POST /api/v8/org/applications` (applicant = the session; the body never names a person), `GET /api/v8/org/applications` (own only).
  Limit: 3 open applications per person (advisory lock, no race).
- Admin approval marks the representative verified; rejection marks it rejected. Handover refuses an unverified representative
  (`REPRESENTATIVE_NOT_VERIFIED`). The first Owner membership is still created only at handover, for the representative.
- Permission fixes: a non-owner cannot invite or change an owner (`OWNER_ONLY`); the last active owner cannot be suspended or ended
  (`LAST_OWNER`); module and POS routes ignore any `userId` / `user_id` in the body (people only by @handle).
- App: ORG001 "Register an organisation" (type, name, position, declaration; shared lifecycle; unknown result = "could not confirm";
  never replayed) and "Your applications" with plain statuses. Onboarding: Organisation is selectable; it saves the ORGANISATION persona
  (DRAFT, grants nothing) and opens registration. Kisan restore no longer overrides a launch deep link.

## Testing (exact results)
- Org backend suite (`backend/tests/org-pg`, includes new 26-registration): 165 tests — 160 pass, 0 fail, 5 skipped.
  The 5 skips are the same as the baseline before this work (baseline: 157 tests, 152 pass, 0 fail, 5 skipped). Log: org-pg-suite.log.
- School suite (applies every migration, including 0028): 47 tests — 47 pass, 0 fail, 0 skipped. Log: school-pg-suite.log.
- Browser, organisation registration (`org-register.browser.cjs`): 12 pass, 0 fail. org-register.json.
- Browser, organisation from onboarding (`org-onboarding.browser.cjs`): 8 pass, 0 fail. org-onboarding.json.
- Regression after the Organisation changes (one run each): passwordless Kisan journey 23/23, add-password 12/12, signup resume 8/8,
  keyboard journey 29/29, Kisan Home states 14/14, role-access 17/17, role selection 14/14.
- UNCONFIRMED at commit time: restore-states suite and backend onboarding-persona suite (the run was still in progress; no result recorded).
- Updated test expectations (behaviour changed on purpose): role-access A7, keyboard K5 and role selection now expect Organisation
  to be selectable; events test 24 names the check-in attendee by @handle (a raw id is now ignored).

## Security
- Applicant identity from the session only; representative rows protected by row-level security (tested: another account cannot read
  or create one; the applicant cannot mark their own declaration verified).
- No email-domain shortcut anywhere. No role is granted by applying or by choosing the Organisation persona (tested in the database).
- The 13 historical security gates remain open; none was bypassed or closed by this work.

## Visual approval
- ORG001 registration section is a Zen V2 proposal; visual approval pending.

## Accessibility
- Real screen-reader test: PENDING (not available in this environment).

## Founder decisions
- Representative verification evidence beyond the declaration (documents, manual checks) is not stored yet; approval currently relies on
  the admin's review outside the system. Decide what evidence the admin must record.
