# School and Student after-login implementation

This is a narrow continuation on the Issue #144 CW2 branch. It adds a post-login destination selector for authorized school memberships and captures the existing CA04/CA08 screens in the Customer React application. It does not change School screen design, backend code, migration state, global navigation, or payments.

## Source and routing

- Branch: `cw2/khammam-school-desktop-144-20261128`
- Implementation parent at capture: `7b113d6749dbac1be9c57afd90f8cdb73a52c3de`
- New route helper: `apps/customer/src/v8/zen/learn/schoolPostLogin.mjs`
- Login-bound routing: `apps/customer/src/App.jsx`
- Focused coverage: `apps/customer/tests/school-post-login-routing.test.mjs`
- Existing School UI: `apps/customer/src/v8/zen/learn/SchoolScreens.jsx`
- Existing School membership and permission gate: `apps/customer/src/v8/zen/learn/SchoolShared.jsx`, `apps/customer/src/v8/zen/learn/schoolApi.js`

After a successful sign-in, the Customer app reads the signed-in account's `GET /api/v8/org/spaces` DTO. A single unambiguous active `school` membership maps `owner`, `principal` or `school_admin` to the existing CA04 School console, and `student` to existing CA08 Student Today. Unsupported roles, multiple schools, ambiguous role rows, malformed data, an unavailable request, a selected sign-in return destination, or a changed session boundary leave the user at canonical personalized Home. This selects a destination only; `SchoolGate` and each School API continue to enforce the current session, tenant, role and permissions.

## Function and evidence matrix

| Experience | Existing screen and API | Visible behavior in mounted React | Evidence and limit |
|---|---|---|---|
| Principal / School Admin after login | CA04; `GET /api/v8/school/overview` | School overview, attendance summary, records-only fee summary, student count, quick links to students, attendance, results and notices, setup/admissions/fees | Synthetic fixture screenshots. `SC04` Notice Composer visual approval remains withheld; its presence as a navigation target is not approval of that screen. |
| Student after login | CA08; `GET /api/v8/school/me/today` | Today, timetable, subjects, attendance, homework, results, notes/exam prep and notices when returned by the API | Synthetic fixture screenshots. The test notice and assessment are explicitly identified as synthetic. |
| Homework | Same CA08 response; `STU002` destination; backend submit route exists | Per-item Submit opens the existing assignment flow with the assignment prefilled. Its form sends the existing submit request. The checkbox is only a temporary on-screen reminder and does not save. | A synthetic 403 was rendered honestly after `POST /api/v8/school/homework/HW-SYN-001/submit`; no success was shown. The navigation callback defect is fixed. Authenticated submission remains unverified. |
| Published results | CA08 response | Renders results included by the existing student-day contract | Screenshots use a synthetic published-result fixture; no real student result was read. |
| Error, access and membership changes | Existing SchoolGate and API authorization | Existing loading, unavailable, retry, signed-out and role-denied branches remain in place; role routing is gated on current session membership | Source and focused synthetic tests only. No real account/session acceptance was run. |

### API/source contract

- `GET /api/v8/org/spaces` returns active spaces/roles for the bearer-authenticated account in `backend/org/org-routes-v8.cjs`.
- `GET /api/v8/school/overview` and `GET /api/v8/school/me/today` are existing routes in `backend/school/school-routes-v8.cjs`.
- The School route derives identity from the HOWDI customer session. `X-HOWDI-Space` only selects a tenant; membership, role and permissions are re-derived server-side for each request.
- Repository PostgreSQL tests cover tenant and role behavior, including the student day response in `backend/tests/school-pg/05-fees-portals.test.cjs`. Those backend tests were not run against a database for this delivery.

## Browser galleries

- [All after-login galleries](index.html)
- [School Admin / Principal](school-admin/index.html)
- [Student](student/index.html)
- [Capture and request manifest](manifest.json)

The galleries contain 44 captures: both roles, Light and Dark, widths 390, 768, 1024, 1280, 1366, 1440 and 1920, plus middle/bottom scroll captures at 390 and 1440. The app was exercised through the existing Welcome → Login → password form flow in Chromium. Login, membership, overview and student-day responses were intercepted synthetic fixtures. No real HOWDI credentials, backend data, or student information were used. The browser assertions found zero page errors, missing required sections, horizontal overflow reports, or accepted non-auth writes.

## Verification and current blockers

- Focused Customer tests after the targeted homework navigation/copy correction: 28 passed, 0 failed, across post-login routing and existing School journey/session suites.
- Customer production build: passed (464 modules transformed). Existing large main-chunk advisory remains.
- Real authenticated runtime: **BLOCKED**. The local School API health check was unavailable and no authorized disposable database/test accounts were supplied for this execution. Do not treat the intercepted screenshots as backend acceptance.
- Approved pilot account journeys for principal, guardian, teacher and student; tenant isolation; saved writes; and published results remain to be verified against an approved disposable PostgreSQL environment.
- School custom-domain setup is not implemented; the walkthrough remains a proposal. School certificate issuance (EDU020) is not implemented. Online fee collection remains disabled; fee screens are records-only.
- Mobile School UI was previously accepted by Founder; the corrected desktop screenshots are review evidence, not a new visual acceptance. Desktop acceptance remains pending Founder review.

No database, payment, deployment, merge, or protected branch action was performed. `MONEY_DISABLED=true` remains in force.
