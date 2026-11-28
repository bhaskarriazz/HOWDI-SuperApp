# School and Learn screen matrix — Issue #144

Authority: `docs/consolidation/04-visual-acceptance-ledger.csv` (current candidate). The visual column records the ledger decision, not a new Founder approval. “Mounted” means the component is registered under the native Learn application. Current authenticated candidate behavior is **BLOCKED** by the held disposable schema gate unless explicitly marked preview/unavailable.

| ID | Screen / audience | Visual approval | Implementation and contract | Test / runtime verdict |
|---|---|---|---|---|
| L01 | Learn home | Approved frame; not re-reviewed | Learn profile/course APIs | Mounted; synthetic empty gallery only; current auth blocked |
| L02 | Learning path | Preview only | No backend claim | Not pilot acceptance |
| L03 | Lesson | Approved frame; not re-reviewed | Lesson/course and completion APIs | Mounted; current authenticated test blocked |
| L04 | Course | Approved frame; not re-reviewed | Course/enrolment APIs; paid access gated | Mounted; current auth blocked; payments disabled |
| L05 | Show your work | Approved frame; not re-reviewed | Learn work API | Mounted; current auth blocked |
| L06 | Skill Passport | Approved frame; partial | Learn profile/certificates APIs | Partial; current auth blocked |
| L07 | Ready to sell / Earn | Preview only | No backend claim | Not pilot acceptance |
| L08 | Learn certificate | Approved frame; partial | Learn certificates API | Distinct from school-issued certificate; current auth blocked |
| L09 | Live class | Preview only | No real-time session contract | Not implemented |
| CAHUB | Campus & school | **Proposal; visual acceptance pending** | GET `/api/v8/org/spaces` | Synthetic screenshot; not current authenticated acceptance |
| CA01 | Campus today | Approved frame; ledger says functional, not re-reviewed | GET school `/me/today`, `/me/classes` | Mounted; current auth blocked |
| CA02 | Exam notes | Approved frame; ledger says functional, not re-reviewed | GET `/notes`, `/homework` | Mounted; current auth blocked |
| CA03 | Teaching tools | Approved frame; partial | Links to SC01–SC04 | Mounted; current auth blocked |
| CA04 | School console | Approved frame; ledger says functional, not re-reviewed | Overview, notices, admissions | Synthetic screenshot; current auth blocked |
| CA05 | Admissions | Approved frame; ledger says functional, not re-reviewed | GET/POST admissions; authorized decision | Office-recorded applications; public application page/link absent |
| CA06 | Fees | Approved frame; ledger says functional, not re-reviewed | Fee records/read and manual status record | Records only; no online collection; current auth blocked |
| CA07 | Guardian school today | Approved frame; ledger says functional, not re-reviewed | Children and consent endpoints | Synthetic no-child state; missing `useEffect` import fixed; real guardian flow blocked |
| CA08 | Student today | Approved frame; ledger says functional, not re-reviewed | Today/report card/homework submission | Synthetic admin correctly denied by role; real student flow blocked |
| CA09 | School setup | Approved frame; ledger says functional, not re-reviewed | Years/classes/sections/subjects and setup | Current candidate writes blocked |
| CAD1 | Desktop console | Approved frame; ledger says functional, not re-reviewed | Overview/fees/reports | Synthetic screenshot; current auth blocked |
| EDU001 | Institute landing | Ledger lists unavailable-state title; current source has overview and setup links | Overview + setup destinations | Source route mounted; auth blocked; ledger/source status needs reconciliation |
| EDU004 | Academic year setup | **Proposal; visual acceptance pending** | GET/POST years; activate | Forward-ported validation; 25 focused tests pass; current PostgreSQL blocked |
| EDU005 | Subject catalog | **Proposal; visual acceptance pending** | GET/POST subjects and teacher assignments | Forward-ported validation; current PostgreSQL blocked |
| EDU006 | Class/section setup | **Proposal; visual acceptance pending** | GET/POST classes and sections | Forward-ported year scoping/validation; current PostgreSQL blocked |
| EDU016 | Homework/assignments | **Proposal; visual acceptance pending** | Homework/submissions/review API | Source consumer; current authenticated test blocked |
| EDU018 | Report cards | **Proposal; visual acceptance pending** | Student/guardian report card APIs | Source consumer; current authenticated test blocked |
| EDU020 | School certificates/exit | Unavailable state | No school certificate API | **Not implemented**; preview copy only, submit/approve/download disabled |
| ENR001 | Enrollment type | Unavailable child routes to CA05 | Admissions API | No public application form |
| ENR003 | Sibling enrollment | Unavailable child routes to CA05 | Admissions API only | No automatic sibling matching |
| ENR005 | Guardian consent | Unavailable child links to CA07 | Existing linked-child consent only | New-admission consent not implemented |
| ENR006 | Minor invitation | Unavailable child links to SC01 | Student invite plus guardian confirmation | No second invite system |
| ENR008 | Hybrid enrollment | Unavailable child routes to CA05 | Admissions API | Separate hybrid-delivery fields absent |
| ENR009 | Offline enrollment | Unavailable child routes to CA05 | Staff-recorded admissions | Public form absent |
| ENR011 | Scholarship/discount | Unavailable | No applicable school finance workflow | Not implemented; no money action |
| ENR013 | Document submission | Unavailable | No school enrollment-document workflow | Not implemented |
| ENR014 | Batch assignment | Unavailable child routes to CA09 | Existing class/section setup | Separate batch workflow absent |
| ENR016 | Doubt resolution | Unavailable | No school-specific API | Not implemented |
| ENR018 | Cancellation/refund | Unavailable | No school cancellation/refund API | Not implemented; no money action |
| INS003 | Timetable builder | **Proposal; visual acceptance pending** | GET/POST timetable | Forward-ported year/section behavior; current PostgreSQL blocked |
| INS005 | Staff attendance | Unavailable child routes to SC02 | Attendance API | No separate staff-attendance workflow |
| INS006 | Transport | Unavailable state; safe preview | No dispatch/tracking contract | Not implemented; no location or vehicle call |
| INS007 | Student records | **Proposal; visual acceptance pending** | GET roster/details | Source consumer; current auth blocked |
| INS008 | Reports | **Proposal; visual acceptance pending** | GET reports by kind | Date-filter correction forward-ported; current PostgreSQL blocked |
| SC01 | Students/invitations | **Proposal; visual acceptance pending** | Roster, invite, guardian, import APIs | Source consumer; current authenticated writes blocked |
| SC02 | Attendance | **Proposal; visual acceptance pending** | GET/POST attendance | Source consumer; current authenticated writes blocked |
| SC03 | Results | **Proposal; visual acceptance pending** | Assessment/marks/review/approve/publish | Synthetic empty route capture; current role acceptance blocked |
| SC04 | Notice composer | **Visual approval withheld** (PR #88) | Notices API exists | Do not present as approved design |
| SC05 | Join with a code | **Proposal; visual acceptance pending** | Invite preview/claim APIs | Source consumer; current authenticated claim blocked |
| SCX00 | More school screens index | Preview index | No independent API | Navigation/availability labels only |
| STU002 | Assignment submission | **Proposal; visual acceptance pending** | Homework submit API | Source consumer; current student auth blocked |
| STU007 | Study notes and exam prep | **Proposal; visual acceptance pending** | GET/POST notes/withdraw | Forward-ported year-safe behavior; current PostgreSQL blocked |

## Interpretation

- “Approved frame” does not certify current integration, all controls, responsive behavior, or authenticated backend acceptance. The ledger itself marks the approved CA/L frames “not re-reviewed.”
- API source and a mounted screen do not establish runtime availability. Current candidate database/schema readiness is held.
- School certificate issuance is missing; Learn L08 cannot substitute for EDU020.
- SC04 remains visually withheld even though the CA04 navigation entry may be shown.
