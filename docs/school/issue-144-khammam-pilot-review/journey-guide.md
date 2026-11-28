# Khammam pilot walkthrough

This is a source/runtime review guide, not an authenticated demo recording. The gallery is from the actual Customer React app with a **synthetic admin session and intercepted read-only APIs**. It contains no real student records and performs no writes.

## Role journeys

| Journey | Existing path / implementation | Current verdict |
|---|---|---|
| Institution applicant → review → approved school tenant | Backend organization application/verification APIs and Admin `OrgReview` exist. A school tenant/member grant is server-controlled. The Customer school application/review handoff was not exercised in the current candidate. | **BLOCKED** — no current authenticated disposable account; candidate schema gate is held. No school auto-approval claim. |
| Principal/admin bootstrap | Learn → Campus & school → CA04/CA09; EDU004/005/006; `SchoolScreens.jsx`, `SchoolMore.jsx`, `schoolApi.js`. | Source tests/build **PASS**; synthetic visuals available; current candidate PostgreSQL writes **BLOCKED**. |
| Admissions | CA04 → CA05; `GET/POST /api/v8/school/admissions`, `/admissions/:code/decide`. | Office can record walk-in/phone/paper applications and use server-authorized decisions. Public school discovery/application link is explicitly not built. Current authenticated create/decision **BLOCKED**. |
| Staff / teacher | CA09 and SC01 assignments; CA03/INS003/STU007; invite contracts. | One-time invite codes, membership and teacher class/subject assignment consumers exist. Teacher access is scoped to assigned classes. No current-candidate teacher login journey: **BLOCKED**. |
| Student | SC01 invitation → guardian claim → student's own code → CA08/CA01/CA02. | Student activation depends on guardian confirmation; no school-issued password. CA08 is mounted. Screenshot uses admin fixture and correctly shows the “another role” denial. Real student login/dashboard: **BLOCKED**. |
| Guardian | CA07 → child-specific record/consent; `GET /me/children`, `POST guardian-links consent`. | Guardian screen and consent actions are server-backed and scoped to linked child/permissions. Mounted synthetic no-linked-child state; real guardian login/consent **BLOCKED**. |
| Timetable / attendance / teaching | EDU004/005/006 → INS003, CA03, SC02, STU007, EDU016. | Year-scoped timetable/catalog, attendance, notes, assignments and submission consumers are present. Forward-ported fixes reject invalid year/section/subject, prevent duplicate saves and keep ambiguous teacher-year mappings fail-closed. Current candidate authenticated reads/writes **BLOCKED**. |
| Exams / results | SC03, EDU018, CA08 report card; assessment create/marks/review/approve/publish APIs. | Backend/source contract has multi-person result review and role-checked visibility. Current capture is synthetic/empty; current-candidate role-separated acceptance **BLOCKED**. |
| School certificate | EDU020. | **NOT IMPLEMENTED** — this screen explicitly says the school certificate API is not connected. Preview text stays local; submit, approval and download are disabled. |
| Learn course certificate | L06/L08. | Separate HOWDI Learn certificate flow; ledger marks it partial. It does not prove school-issued certificates. |

## Recommended demo sequence (after backend gate is cleared)

1. Use disposable account A to submit the school organisation application. Show pending/review/needs-information/approved states only when returned by the service.
2. Sign in as the granted school administrator. Verify the tenant and role, create/activate an academic year, add classes/sections/subjects, and assign staff.
3. Record a school-office admission, decide it through the authorized workflow, assign a section, and generate one-time guardian/student invitation codes. Never readmit from a public link that is not implemented.
4. Sign in as teacher and verify only the assigned class/section is visible. Set the timetable, mark attendance, publish notes/homework, and follow the assessment workflow with independent reviewer/approver accounts.
5. Sign in as guardian, claim the child link, inspect only that child's consented data, then withdraw a permission and re-check access.
6. Claim the student's own account only after guardian confirmation. Verify the student dashboard, timetable, homework submission, published results and report card.
7. Stop at the school-certificate gate: EDU020 has no issuance API. Show L08 only as a separate Learn certificate feature.
8. Test account logout/switch, School A/B isolation, expired invites and direct routes. Fees remain records only.

**Current status:** steps 1–6 are not an available hosted demonstration today because the candidate disposable schema gate is held. The ordered flow above is a test plan, not a claim that a pilot account was created or data were saved.

## Evidence tags

- **Source-backed:** route/DTO calls found in current Customer/backend source.
- **Locally source-tested:** 25 focused tests against the candidate tree.
- **Mounted synthetic:** screenshot produced by Playwright against the actual React route, with API responses intercepted and no write operation.
- **Legacy local integration evidence:** PR #137 reports 6/6 authenticated disposable PostgreSQL browser journeys on its earlier `aa30ca8` base. Those results do not verify this candidate or hosted runtime.
- **Current authenticated/hosted:** none for this Issue #144 candidate.
