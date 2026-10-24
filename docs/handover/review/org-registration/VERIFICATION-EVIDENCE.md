# Organisation verification — evidence (local)

Not pushed, merged or deployed. Disposable `_preview` databases only.

## Implemented
- Migration 0029: organisation details (legal name, registration type and number, address; category = organisation type),
  representative contact verification (fresh code to the applicant's own phone, purpose `org_contact`), evidence of authority
  (PDF/JPG/PNG/WEBP up to 4 MB, file signature checked, SHA-256 recorded, private store, never changed or removed), admin review
  records (decision, controlled reason code, four-point checklist, reviewer, time; immutable), resubmission after a correction request.
- Approval is refused unless details, a verified contact, at least one evidence document and all four reviewer checks
  (details, identity, contact, authority) are present. Only a supervisor can approve (reviewers cannot).
- Applicant view: details, documents (metadata), the latest decision with a plain reason (no reviewer identity), and next steps.
- Rejection is final for that application; a new application is possible. Correction -> update details, add documents,
  verify the phone again, resubmit (revision recorded).
- Admin API: the organisation record includes the application (details, representative handle and contact time, documents
  with type, size and SHA-256, the review history); documents open only for a named reviewer or supervisor, are checked
  against their SHA-256, and every opening is audited.
- Tenant isolation and no privilege escalation: row-level security on every new table; an applicant can change a tenant only by
  resubmitting (policy + trigger + column grants), never its status, type or owner; approval grants no role; the first Owner is
  still created only at handover, for the verified representative.

## Targeted tests
- `backend/tests/org-pg/27-verification.test.cjs`: 8/8.
- Organisation suite: 173 tests — 168 pass, 0 fail, 5 skipped (same skips as before this work). School suite: 47/47.
- Live server smoke: contact code issued through the real phone-code path; an application without details is refused.

## Open (stabilisation)
- Browser: the registration screen with details, documents and resubmission is not browser-tested. The earlier
  `org-register.browser.cjs` and `org-onboarding.browser.cjs` must be updated for the new required fields.
- Admin screens for reviewing applications are not built (Admin API only).
- An admin who is also the applicant cannot be detected yet (admin and customer identities are separate).
- Real screen-reader test pending.
