# Issue #144 functional PASS/FAIL/BLOCKED matrix

| Requirement | Current verdict | Evidence / exact limitation |
|---|---|---|
| Candidate source registration and protected route consumers | **PASS — source** | Routes are registered under the native Learn module; focused source tests pass. This does not establish server availability. |
| Customer production build | **PASS — local build** | Vite built 463 modules. Existing large-chunk advisory remains. |
| Mounted React screen rendering | **PASS — synthetic visual only** | 11 final routes, 0 React page errors. Synthetic session and intercepted read-only responses; no backend call/write. 45 screenshot files are in the gallery, including supplemental images not rerun in the final bounded browser batch. |
| CA07 Guardian crash | **PASS — targeted local fix** | Reproduced `useEffect is not defined`, imported the hook, and recaptured the screen. Current route shows the no-linked-child state. |
| Role/source tenant privacy invariants in focused tests | **PASS — source tests** | 25/25 focused tests include session-scoped School Space isolation, guest isolation and no internal IDs in public queries. Not a current-candidate PG acceptance. |
| Institution application → organization approval → school tenant grant | **BLOCKED** | Backend contracts/Admin reviewer exist but no current candidate authenticated full handoff. Candidate schema readiness is held. |
| Admin/principal bootstrap and year/class/subject setup | **BLOCKED — current backend** | Frontend/API consumer present; forwarded UX fixes are tested at source level. Current candidate DB write journey not run. |
| Admissions create/decision and enrollment | **BLOCKED — current backend** | CA05 supports office-entered records and authorized decisions. Public application link/form is explicitly absent. |
| Staff/teacher invitation, login and assigned-class actions | **BLOCKED — current role acceptance** | Source contracts exist; no current disposable teacher account journey. |
| Student invite, guardian confirmation, student login/dashboard | **BLOCKED — current role acceptance** | The mounted synthetic admin is correctly denied from the student view. No authorized student account used. |
| Guardian login, linked-child view and consent withdrawal | **BLOCKED — current role acceptance** | Screen routes and API consumer exist; capture intentionally shows the no-child empty state. |
| Academic timetable/attendance/notes/homework/exam/result writes | **BLOCKED — current backend** | Consumers and contracts exist; current candidate PostgreSQL schema is held. PR #137's 6/6 local PG journeys were on its older base, not this candidate. |
| School-owned certificate request/review/issue/verify/download | **NOT IMPLEMENTED** | EDU020 explicitly disables request submission, approval and download; no school-certificate API found. |
| Learn course certificate | **PARTIAL** | L06/L08 use Learn certificate endpoints; not equivalent to an institution-issued certificate and not tested here with an authenticated account. |
| School custom domain request, DNS/TLS and tenant host routing | **NOT IMPLEMENTED** | No UI/API route found. Proposal only; no domain/DNS change was made. |
| Fee collection/online payment | **DISABLED / NOT IMPLEMENTED** | Fees are records only; `MONEY_DISABLED=true`; no collection, settlement or refund test/action. |
| Hosted Khammam pilot readiness | **BLOCKED / NO-GO** | No hosted deployment, real school/role accounts, current disposable PG journey, or Founder visual acceptance for proposal screens. |

**Current FAIL count:** none recorded by the final synthetic capture's React page-error monitor. That monitor does not collect console/network errors and does not test server writes. The Guardian runtime defect was found and corrected; it is no longer a failing route in the final capture.
