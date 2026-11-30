# HOWDI Issue #148 — School role flow continuation

## Source and scope

- Branch: `cw2/all-role-after-login-studio-20261128`
- Base: `ef198fbba47295ec2dba960909f3fe00bdc99187`
- Review entry: `/founder-role-studio.html`
- Scope: School after-login dashboard routing, School-only synthetic fixture interactions, and a reproducible CA08 homework navigation defect.
- This is an isolated review-studio change. It does not modify the production host/router, backend, database, navigation, or authentication.

## What changed

- The role atlas now opens Student `CA08`, Guardian `CA07`, School Admin/Principal `CA04`, and School Teacher `CA03` directly in the existing Learn/School module.
- The mounted CA08 screen had a reproducible runtime error: its Homework “Submit” action invoked an undefined `go` callback. `StudentDay` now receives the existing route callback from CA01 and CA08.
- A shared page-memory fixture store now lets the synthetic principal, teacher, student and guardian views observe a small fictional school walkthrough. Refresh resets all fixture actions.
- The fixture adapter models existing `/api/v8/school/*` DTOs but makes no fetch requests. It limits fixture actions by demo role: principal can publish a fictional notice and edit timetable, teacher can mark attendance and draft a notice, student can submit homework, guardian is read-only. Other mutations are refused. These are local state transitions, not School records.
- Test banner and status evidence now distinguish the local fixture from account/server persistence.

## Supported source-backed flows

| Role/screen | Existing API contract | Mounted demonstration | Persistence |
|---|---|---|---|
| Principal `CA04` | `GET /api/v8/org/spaces`, `GET /api/v8/school/overview` | Overview, linked Students/Attendance/Results/Notices actions; `SC04` can add a local synthetic notice | None; fixture memory only |
| Principal timetable | `GET /classes`, `/roles`, `/timetable`; `POST /timetable` | Local timetable edit is allowed only in principal fixture | None; fixture memory only |
| Teacher `CA03` | `GET /api/v8/org/spaces`; links to existing attendance, homework, notes and timetable screens | `SC02` roll call updates the same in-memory fixture; `SC04` draft only; source permission presentation remains intact | None; fixture memory only |
| Student `CA08` | `GET /api/v8/org/spaces`, `/school/me/today`; `POST /homework/:code/submit` | Attendance, Saturday timetable, homework, published sample marks, notes and notices render; homework submission now opens and changes to “Submitted · awaiting review” | None; fixture memory only; reset on browser refresh |
| Guardian `CA07` | `GET /api/v8/org/spaces`, `/me/children`, `/me/children/:code` | Fictional linked child and consent-limited attendance, homework, results, notices, and TEST-ONLY fee record | None; read-only fixture |

All amounts, names, marks, attendance, timetable slots, homework and notices in the demonstration are fictional. No notification, messaging, fee collection, payment, student account, membership, or role grant is created.

## Verification

- `node --test src/role-studio/roleStudio.test.mjs`: **9 passed, 0 failed**. Includes fixture write boundaries and synthetic role-denial checks.
- `node tests/role-studio-school.browser.mjs`: **PASS · SYNTHETIC-MOUNTED ONLY**. Principal notice, teacher attendance, student homework submission, guardian read-only view, dock order and refresh reset exercised. **8/8** viewport/theme overflow checks passed at 390, 768, 1280 and 1440 px in Light/Dark. **0** network API requests, **0** browser errors.
- `npm run build`: **passed** (473 modules). Vite reports existing large-chunk warnings; build output includes the pre-existing `main` and shell stylesheet bundles.
- Browser evidence: `apps/customer/evidence/role-studio/school-browser-verification.json` and the three School PNG files named therein.

## Functional limits and integration blockers

- **Not authenticated acceptance:** no HOWDI login/session, authorized disposable School tenant, PostgreSQL fixture, or server-backed action was used.
- The component contracts already exist in `apps/customer/src/v8/zen/learn/schoolApi.js`; this handoff does not establish that deployed endpoints authorize or persist the demonstrated actions.
- Real principal/teacher/student/guardian membership, class assignment, guardian consent, student privacy, homework submission/review, attendance, timetable and notice persistence require a Codex/Antigravity authenticated disposable-environment run.
- Results in CA08 are a clearly synthetic published sample. Real published marks must come from the student's authorized server response.
- Fee information is records-only. `MONEY_DISABLED=true` remains in force.
- Other role entries continue to use their existing mounted source screens or explicit Source Only/Protected states. This commit does not claim that every Issue #148 role workflow is complete.

## Changed files

- `apps/customer/src/role-studio/fixtureApi.mjs`
- `apps/customer/src/role-studio/main.jsx`
- `apps/customer/src/role-studio/roleAtlas.mjs`
- `apps/customer/src/role-studio/roleStudio.test.mjs`
- `apps/customer/src/v8/zen/learn/SchoolScreens.jsx`
- `apps/customer/src/v8/zen/learn/ZenLearn.jsx`
- `apps/customer/tests/role-studio-school.browser.mjs`
- `apps/customer/evidence/role-studio/school-browser-verification.json`
- `apps/customer/evidence/role-studio/school-ca04-principal-1440-light.png`
- `apps/customer/evidence/role-studio/school-ca08-student-390-light-before-submit.png`
- `apps/customer/evidence/role-studio/school-ca08-student-390-dark-submitted.png`

`MONEY_DISABLED=true` is unchanged. No protected merge, push, migration or deployment was performed.
